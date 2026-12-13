import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  arrowBackOutline, mapOutline, imagesOutline, closeOutline, sparklesOutline, trashOutline, cubeOutline,
  alertCircleOutline, checkmarkCircle, timeOutline, lockClosedOutline,
} from 'ionicons/icons';
import { ApartmentService } from '../services/apartment.service';
import { ToastService } from '../services/toast.service';
import { Apartment } from '../models/apartment.model';

const MAX_PHOTOS = 12;
const MAX_BYTES = 20 * 1024 * 1024;
const STAGES: Record<string, string> = {
  'reading-plan': 'Reading the floor plan…',
  'reading-photos': 'Matching photos to rooms…',
  building: 'Building the 3D apartment…',
};

/**
 * "Demo three.js" (internal): upload a floor plan + room photos, get the whole apartment in 3D.
 * Strings are English only while this is an internal demo.
 */
@Component({
  selector: 'app-demo-threejs',
  standalone: true,
  imports: [CommonModule, FormsModule, IonContent, IonIcon],
  templateUrl: './demo-threejs.page.html',
  styleUrls: ['./demo-threejs.page.scss'],
})
export class DemoThreejsPage implements OnInit, OnDestroy {
  allowed = signal<boolean | null>(null);
  apartments = signal<Apartment[]>([]);
  loading = signal(true);

  plan = signal<File | null>(null);
  planUrl = signal('');
  photos = signal<{ file: File; url: string }[]>([]);
  name = signal('');
  area = signal<number | null>(null);
  busy = signal(false);
  job = signal<Apartment | null>(null);
  dragOver = signal<'plan' | 'photos' | null>(null);

  private poll: ReturnType<typeof setInterval> | null = null;

  constructor(private apartmentsApi: ApartmentService, private router: Router, private toast: ToastService) {
    addIcons({
      arrowBackOutline, mapOutline, imagesOutline, closeOutline, sparklesOutline, trashOutline, cubeOutline,
      alertCircleOutline, checkmarkCircle, timeOutline, lockClosedOutline,
    });
  }

  async ngOnInit() {
    try {
      const { allowed } = await firstValueFrom(this.apartmentsApi.access());
      this.allowed.set(allowed);
      if (allowed) await this.refresh();
    } catch {
      this.allowed.set(false);
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy() {
    this.stopPoll();
    this.clearForm();
  }

  async refresh() {
    try {
      this.apartments.set(await firstValueFrom(this.apartmentsApi.list()));
    } catch {
      /* list stays as is */
    }
  }

  stageLabel(a: Apartment | null): string {
    return (a?.stage && STAGES[a.stage]) || 'Working…';
  }

  // ── files ──
  onPlan(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    if (!this.checkFile(f)) return;
    if (this.planUrl()) URL.revokeObjectURL(this.planUrl());
    this.plan.set(f);
    this.planUrl.set(URL.createObjectURL(f));
    if (!this.name()) this.name.set(f.name.replace(/\.[^.]+$/, '').slice(0, 60));
  }

  onPhotos(files: FileList | null) {
    const list = [...this.photos()];
    for (const f of Array.from(files ?? [])) {
      if (list.length >= MAX_PHOTOS) { this.toast.warning(`Up to ${MAX_PHOTOS} photos.`); break; }
      if (this.checkFile(f)) list.push({ file: f, url: URL.createObjectURL(f) });
    }
    this.photos.set(list);
  }

  removePhoto(i: number) {
    const list = [...this.photos()];
    URL.revokeObjectURL(list[i].url);
    list.splice(i, 1);
    this.photos.set(list);
  }

  drop(e: DragEvent, kind: 'plan' | 'photos') {
    e.preventDefault();
    this.dragOver.set(null);
    if (kind === 'plan') this.onPlan(e.dataTransfer?.files ?? null);
    else this.onPhotos(e.dataTransfer?.files ?? null);
  }

  private checkFile(f: File): boolean {
    if (!/^image\//.test(f.type) && !/\.(heic|heif)$/i.test(f.name)) { this.toast.warning(`${f.name} is not an image.`); return false; }
    if (f.size > MAX_BYTES) { this.toast.warning(`${f.name} is larger than 20 MB.`); return false; }
    return true;
  }

  private clearForm() {
    if (this.planUrl()) URL.revokeObjectURL(this.planUrl());
    this.photos().forEach((p) => URL.revokeObjectURL(p.url));
    this.plan.set(null);
    this.planUrl.set('');
    this.photos.set([]);
    this.name.set('');
    this.area.set(null);
  }

  // ── build ──
  async build() {
    const plan = this.plan();
    if (!plan || this.busy()) return;
    this.busy.set(true);
    try {
      const apt = await firstValueFrom(
        this.apartmentsApi.create(plan, this.photos().map((p) => p.file), this.name().trim() || 'My apartment', this.area()),
      );
      if (apt.cached) this.toast.success('Same plan and photos as before: opening the apartment already built.');
      this.clearForm();
      if (apt.status === 'ready') { this.open(apt); return; }
      this.job.set(apt);
      this.startPoll(apt._id);
    } catch (e) {
      const msg = e instanceof HttpErrorResponse ? e.error?.message ?? e.message : String(e);
      this.toast.error(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      this.busy.set(false);
    }
  }

  private startPoll(id: string) {
    this.stopPoll();
    this.poll = setInterval(async () => {
      try {
        const a = await firstValueFrom(this.apartmentsApi.get(id));
        this.job.set(a);
        if (a.status === 'ready') { this.stopPoll(); this.open(a); }
        if (a.status === 'failed') { this.stopPoll(); this.refresh(); }
      } catch {
        /* try again next tick */
      }
    }, 2500);
  }

  private stopPoll() {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }

  dismissJob() {
    this.job.set(null);
    this.refresh();
  }

  open(a: Apartment) {
    this.router.navigate(['/tabs/demo-threejs', a._id]);
  }

  async remove(a: Apartment, e: Event) {
    e.stopPropagation();
    if (!confirm(`Delete "${a.name}"?`)) return;
    try {
      await firstValueFrom(this.apartmentsApi.remove(a._id));
      this.apartments.set(this.apartments().filter((x) => x._id !== a._id));
    } catch {
      this.toast.error('Could not delete it. Try again.');
    }
  }

  goBack() {
    this.router.navigate(['/tabs/home']);
  }
}
