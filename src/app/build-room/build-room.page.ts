import { Component, OnDestroy, ViewChild, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  sparklesOutline, flashOutline, arrowBackOutline, chevronForwardOutline, chevronBackOutline, checkmarkOutline,
  homeOutline, addCircleOutline, informationCircleOutline, imageOutline, checkmarkCircleOutline, closeCircle,
  starOutline, tvOutline, bedOutline, flameOutline, waterOutline, restaurantOutline, enterOutline, shirtOutline,
  briefcaseOutline, laptopOutline, libraryOutline, gameControllerOutline, cafeOutline, ellipsisHorizontalOutline,
  scanOutline, createOutline, sunnyOutline, partlySunnyOutline, moonOutline, contrastOutline, optionsOutline,
  layersOutline, alertCircleOutline,
} from 'ionicons/icons';
import { GenerationService } from '../services/generation.service';
import { AuthService } from '../services/auth.service';
import { AuthModalService } from '../services/auth-modal.service';
import { ToastService } from '../services/toast.service';
import { GenerateResponse, PresetRoom, BuildRoomApiRequest, RoomAnalysis } from '../models/generation.model';
import {
  RoomStyle, RoomType, ROOM_TYPE_OPTIONS, SelectedFurnitureItem, PaletteChoice, NO_PALETTE, buildPalettePrompt,
} from '../models/build-room.model';
import {
  EMPTY_SKETCH, SketchFidelity, SketchState, composeSketch, describeLayout, renderItemReference,
} from '../models/sketch.model';
import { PhotoPickerComponent } from '../components/photo-picker/photo-picker.component';
import { RoomGalleryComponent } from '../components/room-gallery/room-gallery.component';
import { StyleSelectorComponent } from '../components/style-selector/style-selector.component';
import { FurnitureMultiUploadComponent } from '../components/furniture-multi-upload/furniture-multi-upload.component';
import { ResultActionsComponent } from '../components/result-actions/result-actions.component';
import { AiLoaderComponent } from '../components/ai-loader/ai-loader.component';
import { PalettePickerComponent } from '../components/palette-picker/palette-picker.component';
import { SketchComposerComponent } from '../components/sketch-composer/sketch-composer.component';
import { resizeImage, urlToFile } from '../utils/image.utils';
import { TranslatePipe } from '../pipes/translate.pipe';

type RoomInputMode = 'upload' | 'gallery' | 'sketch';
type Lighting = 'keep' | 'daylight' | 'golden' | 'evening';

export interface WizardStep { id: 'space' | 'type' | 'furniture' | 'style' | 'palette' | 'result'; labelKey: string; required: boolean; }

const MAX_FURNITURE = 5;

@Component({
  selector: 'app-build-room',
  standalone: true,
  imports: [
    CommonModule, FormsModule, IonContent, IonIcon,
    PhotoPickerComponent, RoomGalleryComponent, StyleSelectorComponent,
    FurnitureMultiUploadComponent, ResultActionsComponent, PalettePickerComponent, SketchComposerComponent,
    AiLoaderComponent, TranslatePipe,
  ],
  templateUrl: './build-room.page.html',
  styleUrls: ['./build-room.page.scss'],
})
export class BuildRoomPage implements OnDestroy {
  @ViewChild(IonContent, { static: false }) private content!: IonContent;

  readonly roomTypeOptions = ROOM_TYPE_OPTIONS;
  readonly maxFurniture = MAX_FURNITURE;
  readonly lightingOptions: { id: Lighting; icon: string }[] = [
    { id: 'keep', icon: 'contrast-outline' },
    { id: 'daylight', icon: 'sunny-outline' },
    { id: 'golden', icon: 'partly-sunny-outline' },
    { id: 'evening', icon: 'moon-outline' },
  ];
  readonly fidelityOptions: SketchFidelity[] = ['exact', 'balanced', 'creative'];

  readonly steps: WizardStep[] = [
    { id: 'space',     labelKey: 'build.room_space',      required: false },
    { id: 'type',      labelKey: 'build.room_type',       required: true  },
    { id: 'furniture', labelKey: 'build.furniture_items', required: false },
    { id: 'style',     labelKey: 'build.interior_style',  required: true  },
    { id: 'palette',   labelKey: 'palette.title',         required: false },
    { id: 'result',    labelKey: 'build.your_room',       required: false },
  ];

  // ── Wizard ───────────────────────────────────────────────
  currentStep   = signal<number>(0);
  maxReached    = signal<number>(0);
  stepDirection = signal<'forward' | 'back'>('forward');

  // ── Room (each input mode keeps its own work) ────────────
  roomInputMode  = signal<RoomInputMode>('upload');
  uploadFile     = signal<File | null>(null);
  presetFile     = signal<File | null>(null);
  selectedRoomId = signal<string | null>(null);
  isFetchingRoom = signal<boolean>(false);
  sketch         = signal<SketchState>(EMPTY_SKETCH);

  // ── Choices ──────────────────────────────────────────────
  selectedRoomType = signal<RoomType | null>(null);
  roomTypeTouched  = signal(false);
  furnitureItems   = signal<SelectedFurnitureItem[]>([]);
  autoComplete     = signal<boolean>(true);
  selectedStyle    = signal<RoomStyle | null>(null);
  palette          = signal<PaletteChoice>(NO_PALETTE);
  lighting         = signal<Lighting>('keep');
  fidelity         = signal<SketchFidelity>('exact');
  notes            = signal<string>('');

  // ── Photo reading (room type detection) ──────────────────
  analysis    = signal<RoomAnalysis | null>(null);
  isAnalyzing = signal(false);
  private analyzedFile: File | null = null;

  // ── Result ───────────────────────────────────────────────
  isGenerating     = signal<boolean>(false);
  isPreparing      = signal<boolean>(false);
  generationResult = signal<GenerateResponse | null>(null);
  sliderPos        = signal<number>(50);
  roomPreviewUrl   = signal<string>('');

  private ownedUrls = new Set<string>();

  // ── Derived ──────────────────────────────────────────────
  /** The clean room photo for the active mode. */
  roomFile = computed<File | null>(() => {
    switch (this.roomInputMode()) {
      case 'upload': return this.uploadFile();
      case 'gallery': return this.presetFile();
      default: return this.sketch().bg?.file ?? null;
    }
  });

  isSketch      = computed(() => this.roomInputMode() === 'sketch');
  sketchPieces  = computed(() => this.sketch().items.length);
  usesSketch    = computed(() => this.isSketch() && this.sketchPieces() > 0);
  pieceCount    = computed(() => (this.usesSketch() ? this.sketchPieces() : this.furnitureItems().length));

  isResultStep     = computed(() => this.currentStep() === this.steps.length - 1);
  isLastWizardStep = computed(() => this.currentStep() === this.steps.length - 2);
  progressPercent  = computed(() => (this.currentStep() / (this.steps.length - 1)) * 100);

  /** Whether step i is complete enough to move past it. */
  canPass = (i: number): boolean => {
    switch (this.steps[i]?.id) {
      case 'space':
        if (this.isFetchingRoom()) return false;
        return !(this.usesSketch() && !this.sketch().bg); // a sketch needs its room photo
      case 'type': return this.selectedRoomType() !== null;
      case 'furniture': return this.pieceCount() > 0 || this.autoComplete();
      case 'style': return this.selectedStyle() !== null;
      default: return true;
    }
  };

  /** Whether the user has put something into an optional step (Continue vs Skip). */
  hasValue = (i: number): boolean => {
    switch (this.steps[i]?.id) {
      case 'space': return this.roomFile() !== null || this.sketchPieces() > 0;
      case 'furniture': return this.pieceCount() > 0;
      case 'palette': return this.palette().kind !== 'none';
      default: return true;
    }
  };

  canGoNext = computed(() => this.canPass(this.currentStep()));

  /** Message under the nav when the user can't continue yet. */
  blockReason = computed<string | null>(() => {
    const i = this.currentStep();
    if (this.canPass(i)) return null;
    switch (this.steps[i].id) {
      case 'space': return this.isFetchingRoom() ? 'build.loading_room' : 'sketch.need_room';
      case 'furniture': return 'build.need_piece';
      default: return 'wizard.required_hint';
    }
  });

  canGenerate = computed(() =>
    this.steps.slice(0, -1).every((_, i) => this.canPass(i)) && !this.isGenerating() && !this.isPreparing()
  );

  get userInitials(): string {
    const name = this.auth.currentUser?.name || '';
    return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
  }

  constructor(
    private generation: GenerationService,
    public auth: AuthService,
    private toast: ToastService,
    private router: Router,
    private authModal: AuthModalService,
  ) {
    addIcons({
      sparklesOutline, flashOutline, arrowBackOutline, chevronForwardOutline, chevronBackOutline, checkmarkOutline,
      homeOutline, addCircleOutline, informationCircleOutline, imageOutline, checkmarkCircleOutline, closeCircle,
      starOutline, tvOutline, bedOutline, flameOutline, waterOutline, restaurantOutline, enterOutline, shirtOutline,
      briefcaseOutline, laptopOutline, libraryOutline, gameControllerOutline, cafeOutline, ellipsisHorizontalOutline,
      scanOutline, createOutline, sunnyOutline, partlySunnyOutline, moonOutline, contrastOutline, optionsOutline,
      layersOutline, alertCircleOutline,
    });

    // Before/after preview URL for the active room photo (revoked when it changes).
    effect((onCleanup) => {
      const f = this.roomFile();
      const bg = this.sketch().bg;
      if (!f) { this.roomPreviewUrl.set(''); return; }
      if (bg && bg.file === f) { this.roomPreviewUrl.set(bg.url); return; } // owned by the sketch
      const url = URL.createObjectURL(f);
      this.roomPreviewUrl.set(url);
      onCleanup(() => URL.revokeObjectURL(url));
    });

    // Read each new room photo once: detected room type pre-fills step 2.
    effect(() => {
      const f = this.roomFile();
      if (f && f !== this.analyzedFile) this.analyzeRoom(f);
    });
  }

  ngOnDestroy(): void {
    this.ownedUrls.forEach((u) => URL.revokeObjectURL(u));
    this.ownedUrls.clear();
  }

  // ── Navigation ───────────────────────────────────────────
  goNext(): void {
    const i = this.currentStep();
    if (i >= this.steps.length - 1 || !this.canPass(i)) return;
    this.stepDirection.set('forward');
    this.currentStep.set(i + 1);
    this.maxReached.update((m) => Math.max(m, i + 1));
    this.content?.scrollToTop(300);
  }

  goBack(): void {
    if (this.currentStep() === 0) return;
    this.stepDirection.set('back');
    this.currentStep.update((s) => s - 1);
    this.content?.scrollToTop(300);
  }

  /** Header navigation: any visited step, as long as every step before it is satisfied. */
  canJumpTo(i: number): boolean {
    if (i === this.currentStep() || this.isGenerating()) return false;
    if (i === this.steps.length - 1) return !!this.generationResult();
    if (i > this.maxReached()) return false;
    for (let j = 0; j < i; j++) if (!this.canPass(j)) return false;
    return true;
  }

  goToStep(i: number): void {
    if (!this.canJumpTo(i)) return;
    this.stepDirection.set(i < this.currentStep() ? 'back' : 'forward');
    this.currentStep.set(i);
    this.content?.scrollToTop(300);
  }

  goToStudio(): void { this.router.navigate(['/tabs/home']); }
  goToHistory(): void { this.router.navigate(['/tabs/history']); }

  /** "New design": a clean slate — every step back to its default. */
  onNewDesign(): void {
    this.generationResult.set(null);
    this.uploadFile.set(null);
    this.presetFile.set(null);
    this.selectedRoomId.set(null);
    this.sketch.set(EMPTY_SKETCH);
    this.selectedRoomType.set(null);
    this.roomTypeTouched.set(false);
    this.furnitureItems.set([]);
    this.autoComplete.set(true);
    this.selectedStyle.set(null);
    this.palette.set(NO_PALETTE);
    this.lighting.set('keep');
    this.fidelity.set('exact');
    this.notes.set('');
    this.analysis.set(null);
    this.analyzedFile = null;
    this.maxReached.set(0);
    // Sketch images are no longer referenced by anything once the sketch is cleared.
    this.ownedUrls.forEach((u) => URL.revokeObjectURL(u));
    this.ownedUrls.clear();
    this.stepDirection.set('back');
    this.currentStep.set(0);
    this.content?.scrollToTop(300);
  }

  // ── Room ─────────────────────────────────────────────────
  setRoomMode(mode: RoomInputMode): void { this.roomInputMode.set(mode); }

  onRoomSelected(file: File): void { this.uploadFile.set(file); }
  onRoomRemoved(): void { this.uploadFile.set(null); }

  async onPresetRoomSelected(room: PresetRoom): Promise<void> {
    if (this.selectedRoomId() === room.id && this.presetFile()) return;
    this.selectedRoomId.set(room.id);
    this.presetFile.set(null);
    this.isFetchingRoom.set(true);
    try {
      const file = await urlToFile(room.fullUrl ?? room.thumbnailUrl, `${room.id}.jpg`);
      if (this.selectedRoomId() === room.id) this.presetFile.set(file); // ignore stale responses
    } catch {
      if (this.selectedRoomId() === room.id) this.selectedRoomId.set(null);
      await this.toast.warning('Could not load preset room.');
    } finally {
      this.isFetchingRoom.set(false);
    }
  }

  onSketchChange(s: SketchState): void { this.sketch.set(s); }
  trackUrls(urls: string[]): void { urls.forEach((u) => this.ownedUrls.add(u)); }

  private async analyzeRoom(file: File): Promise<void> {
    this.analyzedFile = file;
    this.isAnalyzing.set(true);
    try {
      const small = await resizeImage(file, 768, 768, 0.8);
      const res = await new Promise<RoomAnalysis | null>((resolve) =>
        this.generation.analyzeRoom(new File([small], 'room.jpg', { type: small.type || 'image/jpeg' }))
          .subscribe({ next: resolve, error: () => resolve(null) })
      );
      if (this.analyzedFile !== file || !res) return;
      this.analysis.set(res);
      const known = this.roomTypeOptions.some((o) => o.id === res.roomType);
      if (known && !this.roomTypeTouched() && res.confidence >= 0.5) {
        this.selectedRoomType.set(res.roomType as RoomType);
      }
    } finally {
      if (this.analyzedFile === file) this.isAnalyzing.set(false);
    }
  }

  isDetected(id: RoomType): boolean {
    const a = this.analysis();
    return !!a && a.roomType === id && this.roomFile() === this.analyzedFile;
  }

  // ── Choices ──────────────────────────────────────────────
  selectRoomType(type: RoomType): void { this.selectedRoomType.set(type); this.roomTypeTouched.set(true); }
  onFurnitureItemsChanged(items: SelectedFurnitureItem[]): void { this.furnitureItems.set(items); }
  onStyleSelected(style: RoomStyle): void { this.selectedStyle.set(style); }
  onPaletteChange(p: PaletteChoice): void { this.palette.set(p); }
  sketchThumb(assetId: string): string { return this.sketch().assets.find((a) => a.id === assetId)?.url ?? ''; }

  // ── Generate ─────────────────────────────────────────────
  onGenerateAndAdvance(): void {
    if (!this.canGenerate()) return;
    if (!this.auth.token) { this.authModal.open(() => this.onGenerateAndAdvance()); return; }
    this.stepDirection.set('forward');
    this.currentStep.set(this.steps.length - 1);
    this.maxReached.set(this.steps.length - 1);
    this.content?.scrollToTop(300);
    this.onGenerate();
  }

  async onGenerate(): Promise<void> {
    if (!this.canGenerate()) return;
    const style = this.selectedStyle()!;
    const roomType = this.selectedRoomType()!;

    this.isPreparing.set(true);
    this.isGenerating.set(true);
    this.generationResult.set(null);

    try {
      let roomImage: File | undefined;
      let sketchBackground: File | undefined;
      let sketchLayout: string | undefined;
      let furnitureFiles: File[];

      if (this.usesSketch()) {
        const s = this.sketch();
        roomImage = await composeSketch(s, 1600);
        sketchBackground = s.bg ? await this.shrink(s.bg.file, 1600) : undefined;
        const refs = await Promise.all(s.items.map((it) => renderItemReference(s, it, 1024)));
        furnitureFiles = refs.filter((f): f is File => !!f);
        sketchLayout = JSON.stringify(describeLayout(s));
      } else {
        const room = this.roomFile();
        roomImage = room ? await this.shrink(room, 1920) : undefined;
        furnitureFiles = await Promise.all(this.furnitureItems().map((it) => this.shrink(it.file, 1280)));
      }

      const note = this.notes().trim();
      const prompt = [buildPalettePrompt(this.palette()), note ? `CLIENT NOTES: ${note.slice(0, 500)}` : '']
        .filter(Boolean).join('\n') || undefined;

      const req: BuildRoomApiRequest = {
        roomImage,
        furnitureItems: furnitureFiles,
        roomType,
        styleId: style.id,
        styleName: style.name,
        stylePrompt: style.prompt,
        autoComplete: this.autoComplete(),
        prompt,
        userId: this.auth.currentUser?._id || 'anonymous',
        fromSketch: this.usesSketch() || undefined,
        sketchBackground,
        sketchLayout,
        fidelity: this.pieceCount() > 0 ? this.fidelity() : undefined,
        lighting: this.lighting(),
      };
      this.isPreparing.set(false);

      this.generation.buildRoom(req).subscribe({
        next: (res) => {
          this.generationResult.set(res);
          this.sliderPos.set(50);
          this.isGenerating.set(false);
          this.toast.success('Interior design ready!');
        },
        error: (err) => {
          const msg = err?.error?.message || 'Generation failed. Please try again.';
          this.toast.error(Array.isArray(msg) ? msg[0] : msg);
          this.isGenerating.set(false);
        },
      });
    } catch {
      this.toast.error('Failed to process images. Please try again.');
      this.isPreparing.set(false);
      this.isGenerating.set(false);
    }
  }

  onRegenerate(): void { this.generationResult.set(null); this.onGenerate(); }

  private async shrink(file: File, max: number): Promise<File> {
    const blob = await resizeImage(file, max, max, 0.88);
    const png = file.type === 'image/png';
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + (png ? '.png' : '.jpg'), { type: blob.type || file.type });
  }

  // ── Before / after slider ────────────────────────────────
  startSliderDrag(e: PointerEvent, el: HTMLElement): void {
    e.preventDefault();
    this.updateSlider(e, el);
    const onMove = (ev: PointerEvent) => { ev.preventDefault(); this.updateSlider(ev, el); };
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
    };
    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }

  private updateSlider(e: PointerEvent, el: HTMLElement): void {
    const rect = el.getBoundingClientRect();
    this.sliderPos.set(Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)));
  }
}
