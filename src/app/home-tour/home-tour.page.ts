import { Component, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  arrowBackOutline, mapOutline, imagesOutline, closeOutline, sparklesOutline, trashOutline, cubeOutline,
  alertCircleOutline, checkmarkCircle, timeOutline,
} from 'ionicons/icons';
import { ApartmentService } from '../services/apartment.service';
import { AuthService } from '../services/auth.service';
import { AuthModalService } from '../services/auth-modal.service';
import { ToastService } from '../services/toast.service';
import { Apartment, TourQuota } from '../models/apartment.model';
import { EXAMPLE_HOMES } from './examples';
import { CAN_UPGRADE, TOUCH } from './platform';

/** Photos a tour may have until the server says how many the plan allows. */
const MAX_PHOTOS = 6;
const MAX_BYTES = 20 * 1024 * 1024;
const STAGES: Record<string, string> = {
  'reading-plan': 'Reading the floor plan…',
  'reading-photos': 'Matching photos to rooms…',
  'placing-furniture': 'Putting each piece where your photos show it…',
  building: 'Building your 3D home…',
};

/** 3D Home Tour: upload a floor plan + room photos, get the whole home in 3D. */
@Component({
  selector: 'app-home-tour',
  standalone: true,
  imports: [CommonModule, FormsModule, IonContent, IonIcon, TranslatePipe],
  templateUrl: './home-tour.page.html',
  styleUrls: ['./home-tour.page.scss'],
})
export class HomeTourPage implements OnInit, OnDestroy {
  quota = signal<TourQuota | null>(null);
  maxPhotos = computed(() => this.quota()?.maxPhotos ?? MAX_PHOTOS);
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
  readonly canUpgrade = CAN_UPGRADE;
  readonly touch = TOUCH;
  readonly examples = EXAMPLE_HOMES;
  /** Tours of one's own home come with a plan: everyone else sees the example homes and what a plan gives. */
  readonly signedIn = signal(false);
  readonly locked = computed(() => !this.signedIn() || (this.quota()?.plan === 'free' && !this.quota()!.limit));

  private poll: ReturnType<typeof setInterval> | null = null;

  constructor(
    private apartmentsApi: ApartmentService,
    private router: Router,
    private toast: ToastService,
    private auth: AuthService,
    private authModal: AuthModalService,
  ) {
    addIcons({
      arrowBackOutline, mapOutline, imagesOutline, closeOutline, sparklesOutline, trashOutline, cubeOutline,
      alertCircleOutline, checkmarkCircle, timeOutline,
    });
  }

  async ngOnInit() {
    await this.refresh();
    this.loading.set(false);
  }

  /**
   * Ionic keeps this page alive while a tour is open, so ngOnInit does not run again on the way back:
   * drop a build that has finished and list the tours afresh, so the form is ready for the next home.
   */
  ionViewWillEnter() {
    if (this.loading()) return; // first visit: ngOnInit is loading already
    if (this.job()?.status === 'ready') this.job.set(null);
    this.refresh();
  }

  ngOnDestroy() {
    this.stopPoll();
    this.clearForm();
  }

  async refresh() {
    this.signedIn.set(!!this.auth.token);
    if (!this.auth.token) return; // tours belong to an account: nothing to list before signing in
    await Promise.all([
      firstValueFrom(this.apartmentsApi.list()).then((l) => this.apartments.set(l), () => undefined),
      firstValueFrom(this.apartmentsApi.quota()).then((q) => this.quota.set(q), () => undefined),
    ]);
  }

  upgrade() {
    this.router.navigate(['/tabs/subscription']);
  }

  signIn() {
    this.authModal.open(() => this.refresh());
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
      if (list.length >= this.maxPhotos()) { this.toast.warning(`Up to ${this.maxPhotos()} photos.`); break; }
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
    // tours are kept with the account: sign in first, then carry on with the same plan and photos
    if (!this.auth.token) { this.authModal.open(async () => { await this.refresh(); this.build(); }); return; }
    // where there is no plans page to go to, say so here instead of asking the server for a refusal
    const q = this.quota();
    if (!CAN_UPGRADE && q && q.remaining <= 0) { this.toast.warning(q.days ? `Your 3D home tours are used. Each one comes back ${q.days} days after you made it.` : '3D tours of your own home come with a plan.'); return; }
    this.busy.set(true);
    try {
      const apt = await firstValueFrom(
        this.apartmentsApi.create(plan, this.photos().map((p) => p.file), this.name().trim() || 'My apartment', this.area()),
      );
      if (apt.cached) this.toast.success('Same plan and photos as before: opening the tour already built.');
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
        if (a.status === 'ready') { this.stopPoll(); this.job.set(null); this.refresh(); this.open(a); }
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
    this.router.navigate(['/tabs/home-tour', a._id]);
  }

  /** A furnished home that ships with the app. */
  openExample(id: string) {
    this.router.navigate(['/tabs/home-tour', id]);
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
