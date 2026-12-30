import { Component, OnDestroy, ViewChild, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  sparklesOutline, flashOutline, arrowBackOutline, chevronForwardOutline, chevronBackOutline, checkmarkOutline,
  homeOutline, informationCircleOutline, starOutline, tvOutline, bedOutline, flameOutline, waterOutline,
  restaurantOutline, enterOutline, shirtOutline, briefcaseOutline, laptopOutline, libraryOutline,
  gameControllerOutline, cafeOutline, ellipsisHorizontalOutline, createOutline, sunnyOutline, partlySunnyOutline,
  moonOutline, contrastOutline, optionsOutline, alertCircleOutline,
} from 'ionicons/icons';
import { GenerationService } from '../services/generation.service';
import { AuthService } from '../services/auth.service';
import { AuthModalService } from '../services/auth-modal.service';
import { ToastService } from '../services/toast.service';
import { GenerateResponse, BuildRoomApiRequest, RoomAnalysis } from '../models/generation.model';
import { RoomStyle, RoomType, ROOM_TYPE_OPTIONS, PaletteChoice, NO_PALETTE, buildPalettePrompt } from '../models/build-room.model';
import {
  EMPTY_SKETCH, SketchFidelity, SketchState, composeSketch, describeLayout, renderItemReference,
} from '../models/sketch.model';
import { StyleSelectorComponent } from '../components/style-selector/style-selector.component';
import { ResultActionsComponent } from '../components/result-actions/result-actions.component';
import { UpgradeNoteComponent } from '../components/upgrade-note/upgrade-note.component';
import { AiLoaderComponent } from '../components/ai-loader/ai-loader.component';
import { PalettePickerComponent } from '../components/palette-picker/palette-picker.component';
import { SketchComposerComponent } from '../components/sketch-composer/sketch-composer.component';
import { resizeImage } from '../utils/image.utils';
import { TranslatePipe } from '../pipes/translate.pipe';

type Lighting = 'keep' | 'daylight' | 'golden' | 'evening';

interface SketchStep { id: 'sketch' | 'type' | 'style' | 'finish' | 'result'; labelKey: string; required: boolean; }

/**
 * Sketch & Place: the user pastes furniture photos onto a photo of their room, arranges them, and the AI
 * renders the pieces where they were put. It was a mode of Interior Design until December 2026; the render
 * still goes through the build-room endpoint (`fromSketch`), which stores it in the history as a sketch.
 */
@Component({
  selector: 'app-sketch',
  standalone: true,
  imports: [
    CommonModule, FormsModule, IonContent, IonIcon,
    StyleSelectorComponent, UpgradeNoteComponent, ResultActionsComponent, PalettePickerComponent, SketchComposerComponent,
    AiLoaderComponent, TranslatePipe,
  ],
  templateUrl: './sketch.page.html',
  // the wizard chrome is the Interior Design one
  styleUrls: ['../build-room/build-room.page.scss', './sketch.page.scss'],
})
export class SketchPage implements OnDestroy {
  @ViewChild(IonContent, { static: false }) private content!: IonContent;

  readonly roomTypeOptions = ROOM_TYPE_OPTIONS;
  readonly lightingOptions: { id: Lighting; icon: string }[] = [
    { id: 'keep', icon: 'contrast-outline' },
    { id: 'daylight', icon: 'sunny-outline' },
    { id: 'golden', icon: 'partly-sunny-outline' },
    { id: 'evening', icon: 'moon-outline' },
  ];
  readonly fidelityOptions: SketchFidelity[] = ['exact', 'balanced', 'creative'];

  readonly steps: SketchStep[] = [
    { id: 'sketch', labelKey: 'sketchpage.step_sketch', required: true },
    { id: 'type',   labelKey: 'build.room_type',        required: true },
    { id: 'style',  labelKey: 'build.interior_style',   required: true },
    { id: 'finish', labelKey: 'sketchpage.step_finish', required: false },
    { id: 'result', labelKey: 'sketchpage.step_result', required: false },
  ];

  // ── Wizard ───────────────────────────────────────────────
  currentStep   = signal<number>(0);
  maxReached    = signal<number>(0);
  stepDirection = signal<'forward' | 'back'>('forward');

  // ── Choices ──────────────────────────────────────────────
  sketch           = signal<SketchState>(EMPTY_SKETCH);
  selectedRoomType = signal<RoomType | null>(null);
  roomTypeTouched  = signal(false);
  selectedStyle    = signal<RoomStyle | null>(null);
  autoComplete     = signal<boolean>(true);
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

  private ownedUrls = new Set<string>();

  // ── Derived ──────────────────────────────────────────────
  roomFile       = computed<File | null>(() => this.sketch().bg?.file ?? null);
  roomPreviewUrl = computed<string>(() => this.sketch().bg?.url ?? '');
  pieceCount     = computed(() => this.sketch().items.length);

  isResultStep     = computed(() => this.currentStep() === this.steps.length - 1);
  isLastWizardStep = computed(() => this.currentStep() === this.steps.length - 2);
  progressPercent  = computed(() => (this.currentStep() / (this.steps.length - 1)) * 100);

  canPass = (i: number): boolean => {
    switch (this.steps[i]?.id) {
      case 'sketch': return !!this.sketch().bg && this.pieceCount() > 0;
      case 'type': return this.selectedRoomType() !== null;
      case 'style': return this.selectedStyle() !== null;
      default: return true;
    }
  };

  /** Whether the user has put something into an optional step (Continue vs Skip). */
  hasValue = (i: number): boolean =>
    this.steps[i]?.id !== 'finish' || this.palette().kind !== 'none' || this.lighting() !== 'keep' || !!this.notes().trim();

  canGoNext = computed(() => this.canPass(this.currentStep()));

  /** Message under the nav when the user can't continue yet. */
  blockReason = computed<string | null>(() => {
    const i = this.currentStep();
    if (this.canPass(i)) return null;
    if (this.steps[i].id !== 'sketch') return 'wizard.required_hint';
    return this.sketch().bg ? 'sketchpage.need_piece' : 'sketchpage.need_room';
  });

  canGenerate = computed(() =>
    this.steps.slice(0, -1).every((_, i) => this.canPass(i)) && !this.isGenerating() && !this.isPreparing()
  );

  constructor(
    private generation: GenerationService,
    public auth: AuthService,
    private toast: ToastService,
    private router: Router,
    private authModal: AuthModalService,
  ) {
    addIcons({
      sparklesOutline, flashOutline, arrowBackOutline, chevronForwardOutline, chevronBackOutline, checkmarkOutline,
      homeOutline, informationCircleOutline, starOutline, tvOutline, bedOutline, flameOutline, waterOutline,
      restaurantOutline, enterOutline, shirtOutline, briefcaseOutline, laptopOutline, libraryOutline,
      gameControllerOutline, cafeOutline, ellipsisHorizontalOutline, createOutline, sunnyOutline, partlySunnyOutline,
      moonOutline, contrastOutline, optionsOutline, alertCircleOutline,
    });

    // Read each new room photo once: the detected room type pre-fills step 2.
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

  /** "New sketch": a clean slate. */
  onNewSketch(): void {
    this.generationResult.set(null);
    this.sketch.set(EMPTY_SKETCH);
    this.selectedRoomType.set(null);
    this.roomTypeTouched.set(false);
    this.selectedStyle.set(null);
    this.autoComplete.set(true);
    this.palette.set(NO_PALETTE);
    this.lighting.set('keep');
    this.fidelity.set('exact');
    this.notes.set('');
    this.analysis.set(null);
    this.analyzedFile = null;
    this.maxReached.set(0);
    this.ownedUrls.forEach((u) => URL.revokeObjectURL(u));
    this.ownedUrls.clear();
    this.stepDirection.set('back');
    this.currentStep.set(0);
    this.content?.scrollToTop(300);
  }

  /** Back to the composer with the sketch as it is, to move pieces and render again. */
  onEditSketch(): void {
    this.generationResult.set(null);
    this.stepDirection.set('back');
    this.currentStep.set(0);
    this.content?.scrollToTop(300);
  }

  // ── Sketch ───────────────────────────────────────────────
  onSketchChange(s: SketchState): void { this.sketch.set(s); }
  trackUrls(urls: string[]): void { urls.forEach((u) => this.ownedUrls.add(u)); }
  sketchThumb(assetId: string): string { return this.sketch().assets.find((a) => a.id === assetId)?.url ?? ''; }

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
      if (known && !this.roomTypeTouched() && res.confidence >= 0.5) this.selectedRoomType.set(res.roomType as RoomType);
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
  onStyleSelected(style: RoomStyle): void { this.selectedStyle.set(style); }
  onPaletteChange(p: PaletteChoice): void { this.palette.set(p); }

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
    const s = this.sketch();
    if (!s.bg) return;

    this.isPreparing.set(true);
    this.isGenerating.set(true);
    this.generationResult.set(null);

    try {
      const roomImage = await composeSketch(s, 1600);
      const sketchBackground = await this.shrink(s.bg.file, 1600);
      const refs = await Promise.all(s.items.map((it) => renderItemReference(s, it, 1024)));
      const furnitureFiles = refs.filter((f): f is File => !!f);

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
        fromSketch: true,
        sketchBackground,
        sketchLayout: JSON.stringify(describeLayout(s)),
        fidelity: this.fidelity(),
        lighting: this.lighting(),
      };
      this.isPreparing.set(false);

      this.generation.buildRoom(req).subscribe({
        next: (res) => {
          this.generationResult.set(res);
          this.sliderPos.set(50);
          this.isGenerating.set(false);
          this.toast.success('Your sketch is rendered!');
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
