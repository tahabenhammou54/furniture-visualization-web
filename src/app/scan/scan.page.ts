import { Component, computed, ElementRef, OnDestroy, OnInit, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  arrowBackOutline, videocamOutline, cloudUploadOutline, cubeOutline, walkOutline, sunnyOutline,
  phonePortraitOutline, alertCircleOutline, refreshOutline, trashOutline, checkmarkCircle, timeOutline,
  closeOutline, stopCircle, radioButtonOn, sparklesOutline, eyeOffOutline, imageOutline,
} from 'ionicons/icons';
import { ScanService } from '../services/scan.service';
import { AuthService } from '../services/auth.service';
import { AuthModalService } from '../services/auth-modal.service';
import { ToastService } from '../services/toast.service';
import { I18nService } from '../services/i18n.service';
import { Scan, ScanQuota } from '../models/scan.model';
import { TranslatePipe } from '../pipes/translate.pipe';

const MIN_SECONDS = 10;
const MAX_SECONDS = 180;
const MAX_BYTES = 600 * 1024 * 1024;

const STAGE_KEYS: Record<string, string> = {
  queued: 'scan.stage.queued',
  download: 'scan.stage.queued',
  frames: 'scan.stage.frames',
  reconstruct: 'scan.stage.reconstruct',
  segment: 'scan.stage.segment',
  train: 'scan.stage.train',
  layout: 'scan.stage.layout',
  export: 'scan.stage.export',
  // photo rooms
  reconstructing: 'scan.stage.photo',
  modeling: 'scan.stage.photo_models',
  building: 'scan.stage.layout',
};
const MAX_PHOTO_BYTES = 20 * 1024 * 1024;

@Component({
  selector: 'app-scan',
  standalone: true,
  imports: [CommonModule, FormsModule, IonContent, IonIcon, TranslatePipe],
  templateUrl: './scan.page.html',
  styleUrls: ['./scan.page.scss'],
})
export class ScanPage implements OnInit, OnDestroy {
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;
  @ViewChild('photoInput') photoInput!: ElementRef<HTMLInputElement>;
  @ViewChild('liveVideo') liveVideo?: ElementRef<HTMLVideoElement>;

  scans = signal<Scan[]>([]);
  quota = signal<ScanQuota | null>(null);
  loading = signal(true);

  // selected / recorded video
  videoFile = signal<Blob | null>(null);
  videoUrl = signal<string>('');
  videoDuration = signal<number>(0);
  videoError = signal<string>('');
  scanName = signal<string>('');
  uploading = signal(false);
  uploadProgress = signal(0);

  // selected room photo (photo → 3D room)
  photoFile = signal<File | null>(null);
  photoUrl = signal<string>('');
  photoBusy = signal(false);

  // recorder
  recording = signal(false);
  recorderOpen = signal(false);
  recordSeconds = signal(0);
  tipIndex = signal(0);
  readonly canRecord = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

  readonly recordTips = ['scan.rec_tip1', 'scan.rec_tip2', 'scan.rec_tip3', 'scan.rec_tip4'];

  hasActive = computed(() => this.scans().some((s) => s.status === 'queued' || s.status === 'processing'));
  canStart = computed(() => !!this.videoFile() && !this.videoError() && !this.uploading());

  private pollTimer: any = null;
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private recTimer: any = null;

  constructor(
    private scanService: ScanService,
    public auth: AuthService,
    private authModal: AuthModalService,
    private toast: ToastService,
    private router: Router,
    private i18n: I18nService,
  ) {
    addIcons({
      arrowBackOutline, videocamOutline, cloudUploadOutline, cubeOutline, walkOutline, sunnyOutline,
      phonePortraitOutline, alertCircleOutline, refreshOutline, trashOutline, checkmarkCircle, timeOutline,
      closeOutline, stopCircle, radioButtonOn, sparklesOutline, eyeOffOutline, imageOutline,
    });
  }

  ngOnInit(): void {
    this.refresh();
  }

  ngOnDestroy(): void {
    clearTimeout(this.pollTimer);
    this.stopStream();
    clearInterval(this.recTimer);
    if (this.videoUrl()) URL.revokeObjectURL(this.videoUrl());
    if (this.photoUrl()) URL.revokeObjectURL(this.photoUrl());
  }

  goBack(): void {
    this.router.navigate(['/tabs/home']);
  }

  // ── Data ──────────────────────────────────────────────────
  refresh(): void {
    if (!this.auth.token) {
      this.loading.set(false);
      return;
    }
    this.scanService.list().subscribe({
      next: (list) => {
        this.scans.set(list);
        this.loading.set(false);
        this.schedulePoll();
      },
      error: () => this.loading.set(false),
    });
    this.scanService.quota().subscribe({ next: (q) => this.quota.set(q), error: () => {} });
  }

  private schedulePoll(): void {
    clearTimeout(this.pollTimer);
    // photo rooms finish in ~20 s: poll them faster
    const photoActive = this.scans().some((s) => s.source === 'photo' && s.status === 'processing');
    if (this.hasActive()) this.pollTimer = setTimeout(() => this.refresh(), photoActive ? 2500 : 4000);
  }

  stageLabel(s: Scan): string {
    return STAGE_KEYS[s.stage ?? 'queued'] ?? 'scan.stage.queued';
  }

  open(s: Scan): void {
    if (s.status === 'ready') this.router.navigate(['/tabs/scan', s._id]);
  }

  retry(s: Scan, ev: Event): void {
    ev.stopPropagation();
    this.scanService.retry(s._id).subscribe({
      next: () => this.refresh(),
      error: (e: HttpErrorResponse) => this.toast.error(e.error?.message ?? this.i18n.t('scan.err_generic')),
    });
  }

  remove(s: Scan, ev: Event): void {
    ev.stopPropagation();
    if (!confirm(this.i18n.t('scan.confirm_delete'))) return;
    this.scanService.remove(s._id).subscribe({
      next: () => this.scans.update((l) => l.filter((x) => x._id !== s._id)),
      error: () => this.toast.error(this.i18n.t('scan.err_generic')),
    });
  }

  // ── Video selection ───────────────────────────────────────
  pickFile(): void {
    if (!this.requireAuth()) return;
    this.fileInput.nativeElement.value = '';
    this.fileInput.nativeElement.click();
  }

  onFile(ev: Event): void {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (file) this.setVideo(file);
  }

  private setVideo(blob: Blob): void {
    if (this.videoUrl()) URL.revokeObjectURL(this.videoUrl());
    this.videoError.set('');
    this.videoDuration.set(0);
    if (blob.size > MAX_BYTES) {
      this.videoError.set(this.i18n.t('scan.err_too_big'));
    }
    const url = URL.createObjectURL(blob);
    this.videoFile.set(blob);
    this.videoUrl.set(url);
    if (!this.scanName()) this.scanName.set(this.i18n.t('scan.default_name'));
  }

  onPreviewMeta(ev: Event): void {
    const d = (ev.target as HTMLVideoElement).duration;
    // MediaRecorder webm files can report Infinity until fully parsed — trust our own timer then.
    const duration = Number.isFinite(d) ? d : this.recordSeconds();
    this.videoDuration.set(duration);
    if (this.videoError()) return;
    if (duration && duration < MIN_SECONDS) this.videoError.set(this.i18n.t('scan.err_too_short'));
    else if (duration > MAX_SECONDS) this.videoError.set(this.i18n.t('scan.err_too_long'));
  }

  clearVideo(): void {
    if (this.videoUrl()) URL.revokeObjectURL(this.videoUrl());
    this.videoFile.set(null);
    this.videoUrl.set('');
    this.videoError.set('');
  }

  async startScan(): Promise<void> {
    const file = this.videoFile();
    if (!file || !this.requireAuth()) return;
    this.uploading.set(true);
    this.uploadProgress.set(0);
    try {
      await this.scanService.uploadAndStart(file, this.scanName() || this.i18n.t('scan.default_name'), (p) =>
        this.uploadProgress.set(p),
      );
      this.toast.success(this.i18n.t('scan.started'));
      this.clearVideo();
      this.scanName.set('');
      this.refresh();
    } catch (e: any) {
      const msg = e instanceof HttpErrorResponse ? e.error?.message : e?.message;
      if (!(e instanceof HttpErrorResponse && e.status === 402)) this.toast.error(msg || this.i18n.t('scan.err_generic'));
    } finally {
      this.uploading.set(false);
    }
  }

  // ── Photo → 3D room ───────────────────────────────────────
  pickPhoto(): void {
    if (!this.requireAuth()) return;
    this.photoInput.nativeElement.value = '';
    this.photoInput.nativeElement.click();
  }

  onPhoto(ev: Event): void {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > MAX_PHOTO_BYTES) {
      this.toast.error(this.i18n.t('scan.err_too_big'));
      return;
    }
    if (this.photoUrl()) URL.revokeObjectURL(this.photoUrl());
    this.photoFile.set(file);
    this.photoUrl.set(URL.createObjectURL(file));
    if (!this.scanName()) this.scanName.set(this.i18n.t('scan.default_name'));
  }

  clearPhoto(): void {
    if (this.photoUrl()) URL.revokeObjectURL(this.photoUrl());
    this.photoFile.set(null);
    this.photoUrl.set('');
  }

  buildFromPhoto(): void {
    const file = this.photoFile();
    if (!file || !this.requireAuth() || this.photoBusy()) return;
    this.photoBusy.set(true);
    this.scanService.createFromPhoto(file, this.scanName() || this.i18n.t('scan.default_name')).subscribe({
      next: (scan) => {
        this.photoBusy.set(false);
        this.toast.success(this.i18n.t('scan.room_photo_started'));
        this.clearPhoto();
        this.scanName.set('');
        this.scans.update((l) => [scan, ...l.filter((x) => x._id !== scan._id)]);
        this.refresh();
      },
      error: (e: HttpErrorResponse) => {
        this.photoBusy.set(false);
        this.toast.error(e.error?.message ?? this.i18n.t('scan.err_generic'));
      },
    });
  }

  private requireAuth(): boolean {
    if (this.auth.token) return true;
    this.authModal.open(() => this.refresh());
    return false;
  }

  // ── In-browser recorder ───────────────────────────────────
  async openRecorder(): Promise<void> {
    if (!this.requireAuth()) return;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
      });
    } catch {
      this.toast.error(this.i18n.t('scan.err_camera'));
      return;
    }
    this.recorderOpen.set(true);
    setTimeout(() => {
      const v = this.liveVideo?.nativeElement;
      if (v && this.stream) {
        v.srcObject = this.stream;
        v.play().catch(() => {});
      }
    });
  }

  startRecording(): void {
    if (!this.stream) return;
    const types = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream, mimeType ? { mimeType, videoBitsPerSecond: 8_000_000 } : undefined);
    this.recorder.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.recorder.onstop = () => {
      const blob = new Blob(this.chunks, { type: this.recorder?.mimeType || mimeType || 'video/webm' });
      this.closeRecorder();
      this.setVideo(blob);
    };
    this.recorder.start(1000);
    this.recording.set(true);
    this.recordSeconds.set(0);
    this.tipIndex.set(0);
    this.recTimer = setInterval(() => {
      this.recordSeconds.update((s) => s + 1);
      if (this.recordSeconds() % 8 === 0) this.tipIndex.update((i) => (i + 1) % this.recordTips.length);
      if (this.recordSeconds() >= MAX_SECONDS - 2) this.stopRecording();
    }, 1000);
  }

  stopRecording(): void {
    clearInterval(this.recTimer);
    this.recording.set(false);
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }

  closeRecorder(): void {
    clearInterval(this.recTimer);
    if (this.recording()) {
      this.recording.set(false);
      if (this.recorder) {
        this.recorder.onstop = null;
        if (this.recorder.state !== 'inactive') this.recorder.stop();
      }
    }
    this.stopStream();
    this.recorderOpen.set(false);
  }

  private stopStream(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  formatTime(s: number): string {
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
}
