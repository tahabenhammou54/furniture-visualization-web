import { Component, computed, effect, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  sparklesOutline,
  flashOutline,
  arrowBackOutline,
  chevronForwardOutline,
  chevronBackOutline,
  checkmarkOutline,
  businessOutline,
  cameraOutline,
  diamondOutline,
  homeOutline,
  storefrontOutline,
  albumsOutline,
  cubeOutline,
  leafOutline,
  informationCircleOutline,
} from 'ionicons/icons';
import { GenerationService } from '../services/generation.service';
import { AuthService } from '../services/auth.service';
import { AuthModalService } from '../services/auth-modal.service';
import { ToastService } from '../services/toast.service';
import { GenerateResponse, PresetRoom, BuildRoomApiRequest } from '../models/generation.model';
import { RoomStyle, PaletteChoice, NO_PALETTE, buildPalettePrompt } from '../models/build-room.model';
import { PalettePickerComponent } from '../components/palette-picker/palette-picker.component';
import { PhotoPickerComponent } from '../components/photo-picker/photo-picker.component';
import { ExteriorGalleryComponent } from '../components/exterior-gallery/exterior-gallery.component';
import { StyleSelectorComponent } from '../components/style-selector/style-selector.component';
import { ResultActionsComponent } from '../components/result-actions/result-actions.component';
import { UpgradeNoteComponent } from '../components/upgrade-note/upgrade-note.component';
import { AiLoaderComponent } from '../components/ai-loader/ai-loader.component';
import { resizeImage, urlToFile } from '../utils/image.utils';
import { TranslatePipe } from '../pipes/translate.pipe';

type PhotoInputMode = 'upload' | 'gallery';

export type BuildingType = 'villa' | 'house' | 'apartment' | 'commercial' | 'townhouse' | 'modern_complex' | 'garden';

export interface BuildingTypeOption {
  id: BuildingType;
  label: string;
  icon: string;
}

export const BUILDING_TYPE_OPTIONS: BuildingTypeOption[] = [
  { id: 'villa',          label: 'Villa',           icon: 'diamond-outline' },
  { id: 'house',          label: 'House',           icon: 'home-outline' },
  { id: 'apartment',      label: 'Apartment',       icon: 'business-outline' },
  { id: 'commercial',     label: 'Commercial',      icon: 'storefront-outline' },
  { id: 'townhouse',      label: 'Townhouse',       icon: 'albums-outline' },
  { id: 'modern_complex', label: 'Modern Complex',  icon: 'cube-outline' },
  { id: 'garden',         label: 'Garden',          icon: 'leaf-outline' },
];

export interface WizardStep { id: string; labelKey: string; required: boolean; }

@Component({
  selector: 'app-exterior-design',
  standalone: true,
  imports: [
    CommonModule, FormsModule, IonContent, IonIcon,
    PhotoPickerComponent, ExteriorGalleryComponent, StyleSelectorComponent,
    UpgradeNoteComponent, ResultActionsComponent, AiLoaderComponent, TranslatePipe, PalettePickerComponent,
  ],
  templateUrl: './exterior-design.page.html',
  styleUrls: ['./exterior-design.page.scss'],
})
export class ExteriorDesignPage {
  @ViewChild(IonContent, { static: false }) private content!: IonContent;

  readonly buildingTypeOptions = BUILDING_TYPE_OPTIONS;

  readonly steps: WizardStep[] = [
    { id: 'photo',     labelKey: 'exterior.photo',          required: true },
    { id: 'building',  labelKey: 'exterior.building_type',  required: true  },
    { id: 'style',     labelKey: 'exterior.style',          required: true  },
    { id: 'palette',   labelKey: 'palette.title',           required: false },
    { id: 'result',    labelKey: 'exterior.your_design',    required: false },
  ];

  // ── Wizard state ─────────────────────────────────────────
  currentStep   = signal<number>(0);
  stepDirection = signal<'forward' | 'back'>('forward');

  // ── Form state ───────────────────────────────────────────
  selectedBuildingType   = signal<BuildingType | null>(null);
  photoInputMode         = signal<PhotoInputMode>('upload');
  // Each input mode keeps its own photo, so switching tabs never loses work.
  uploadFile             = signal<File | null>(null);
  presetFile             = signal<File | null>(null);
  photoFile              = computed<File | null>(() => this.photoInputMode() === 'upload' ? this.uploadFile() : this.presetFile());
  selectedPhotoId        = signal<string | null>(null);
  isFetchingPhoto        = signal<boolean>(false);
  selectedStyle          = signal<RoomStyle | null>(null);
  palette                = signal<PaletteChoice>(NO_PALETTE);

  // ── Result ───────────────────────────────────────────────
  isGenerating     = signal<boolean>(false);
  generationResult = signal<GenerateResponse | null>(null);
  sliderPos        = signal<number>(50);

  // ── Computed ─────────────────────────────────────────────
  /** Garden mode (opened from the Garden card): the building type is fixed and its step is skipped. */
  garden = signal<boolean>(false);
  /** The steps the bar shows, each with its index in `steps`. */
  barSteps = computed(() => this.steps.map((s, i) => ({ ...s, i })).filter((s) => !(this.garden() && s.id === 'building')));

  isResultStep     = computed(() => this.currentStep() === this.steps.length - 1);
  isLastWizardStep = computed(() => this.currentStep() === this.steps.length - 2);

  progressPercent = computed(() => {
    const bar = this.barSteps(), at = Math.max(0, bar.findIndex((s) => s.i === this.currentStep()));
    return (at / (bar.length - 1)) * 100;
  });

  canGoNext = computed(() => {
    const s = this.currentStep();
    if (s === 0) return this.photoFile() !== null && !this.isFetchingPhoto();
    if (s === 1) return this.selectedBuildingType() !== null;
    if (s === 2) return this.selectedStyle() !== null;
    return true;
  });

  canGenerate = computed(() =>
    this.photoFile() !== null &&
    !this.isFetchingPhoto() &&
    this.selectedBuildingType() !== null &&
    this.selectedStyle() !== null &&
    !this.isGenerating()
  );

  photoPreviewUrl = signal<string>('');

  get userInitials(): string {
    const name = this.auth.currentUser?.name || '';
    return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
  }

  get userAvatar(): string | undefined {
    return this.auth.currentUser?.imageUrl;
  }

  constructor(
    private generation: GenerationService,
    public auth: AuthService,
    private toast: ToastService,
    private router: Router,
    private authModal: AuthModalService,
    route: ActivatedRoute,
  ) {
    addIcons({ sparklesOutline, flashOutline, arrowBackOutline, chevronForwardOutline, chevronBackOutline, checkmarkOutline, businessOutline, cameraOutline, diamondOutline, homeOutline, storefrontOutline, albumsOutline, cubeOutline, leafOutline, informationCircleOutline });

    // ?mode=garden comes from the Garden card; the same page instance is reused when switching cards
    route.queryParamMap.subscribe((q) => {
      const garden = q.get('mode') === 'garden';
      if (garden === this.garden()) return;
      this.garden.set(garden);
      this.selectedBuildingType.set(garden ? 'garden' : null);
      this.selectedStyle.set(null);
      this.generationResult.set(null);
      this.currentStep.set(0);
    });

    // Preview URL for the current photo; the previous one is revoked when it changes.
    effect((onCleanup) => {
      const f = this.photoFile();
      if (!f) { this.photoPreviewUrl.set(''); return; }
      const url = URL.createObjectURL(f);
      this.photoPreviewUrl.set(url);
      onCleanup(() => URL.revokeObjectURL(url));
    });
  }

  // ── Navigation ───────────────────────────────────────────
  goNext(): void {
    if (this.currentStep() < this.steps.length - 1 && this.canGoNext()) {
      this.stepDirection.set('forward');
      this.currentStep.update(s => (this.garden() && s === 0 ? 2 : s + 1));
      this.content?.scrollToTop(300);
    }
  }

  goBack(): void {
    if (this.currentStep() > 0) {
      this.stepDirection.set('back');
      this.currentStep.update(s => (this.garden() && s === 2 ? 0 : s - 1));
      this.content?.scrollToTop(300);
    }
  }

  goToStudio(): void { this.router.navigate(['/tabs/home']); }
  goToHistory(): void { this.router.navigate(['/tabs/history']); }

  goToStep(i: number): void {
    this.stepDirection.set('back');
    this.currentStep.set(i);
  }

  onNewDesign(): void {
    this.generationResult.set(null);
    this.uploadFile.set(null);
    this.presetFile.set(null);
    this.selectedPhotoId.set(null);
    this.selectedBuildingType.set(this.garden() ? 'garden' : null);
    this.selectedStyle.set(null);
    this.palette.set(NO_PALETTE);
    this.stepDirection.set('back');
    this.currentStep.set(0);
    this.content?.scrollToTop(300);
  }

  onGenerateAndAdvance(): void {
    if (!this.canGenerate()) return;
    if (!this.auth.token) { this.authModal.open(() => this.onGenerateAndAdvance()); return; }
    this.stepDirection.set('forward');
    this.currentStep.set(this.steps.length - 1);
    this.content?.scrollToTop(300);
    this.onGenerate();
  }

  // ── Form handlers ────────────────────────────────────────
  selectBuildingType(type: BuildingType): void { this.selectedBuildingType.set(type); }

  setPhotoMode(mode: PhotoInputMode): void { this.photoInputMode.set(mode); }

  onPhotoSelected(file: File): void { this.uploadFile.set(file); }
  onPhotoRemoved(): void { this.uploadFile.set(null); }

  async onPresetPhotoSelected(item: PresetRoom): Promise<void> {
    if (this.selectedPhotoId() === item.id && this.presetFile()) return;
    this.selectedPhotoId.set(item.id);
    this.presetFile.set(null);
    this.isFetchingPhoto.set(true);
    try {
      const file = await urlToFile(item.fullUrl ?? item.thumbnailUrl, `${item.id}.jpg`);
      if (this.selectedPhotoId() === item.id) this.presetFile.set(file); // ignore stale responses
    } catch {
      if (this.selectedPhotoId() === item.id) this.selectedPhotoId.set(null);
      await this.toast.warning('Could not load preset photo.');
    } finally {
      this.isFetchingPhoto.set(false);
    }
  }

  onStyleSelected(style: RoomStyle): void { this.selectedStyle.set(style); }

  // ── Generate ─────────────────────────────────────────────
  async onGenerate(): Promise<void> {
    if (!this.canGenerate()) return;
    const style = this.selectedStyle()!;
    const buildingType = this.selectedBuildingType()!;
    const buildingLabel = this.buildingTypeOptions.find(o => o.id === buildingType)?.label ?? buildingType;

    this.isGenerating.set(true);
    this.generationResult.set(null);

    try {
      const colorNote = this._buildColorPalettePrompt();
      // A garden job leaves the house alone: the same brief as a façade redesign repaints the building.
      const focus = buildingType === 'garden'
        ? 'Garden and landscape redesign. Keep every building in the photo exactly as it is: same walls, cladding colour, roof, windows and doors. Redesign only the ground around it: planting, lawn, paths, paving, water, outdoor furniture and garden lighting.'
        : `Exterior architecture redesign of a ${buildingLabel}. Focus on façade, materials, landscaping, and curb appeal.`;
      const exteriorPromptContext = `${focus}${colorNote ? ' ' + colorNote : ''}`.trim();

      const req: BuildRoomApiRequest = {
        roomImage: this.photoFile() ? await this._compressPhoto(this.photoFile()!) : undefined,
        furnitureItems: [],
        roomType: 'outdoor',
        styleId: style.id,
        styleName: style.name,
        stylePrompt: style.prompt,
        autoComplete: true,
        prompt: exteriorPromptContext,
        userId: this.auth.currentUser?._id || 'anonymous',
      };

      this.generation.buildRoom(req).subscribe({
        next: (res) => {
          this.generationResult.set(res);
          this.sliderPos.set(50);
          this.isGenerating.set(false);
          this.toast.success('Exterior design ready!');
        },
        error: (err) => {
          const msg = err?.error?.message || 'Generation failed. Please try again.';
          this.toast.error(Array.isArray(msg) ? msg[0] : msg);
          this.isGenerating.set(false);
        },
      });
    } catch {
      this.toast.error('Failed to process image. Please try again.');
      this.isGenerating.set(false);
    }
  }

  onRegenerate(): void { this.generationResult.set(null); this.onGenerate(); }

  private _buildColorPalettePrompt(): string | undefined {
    return buildPalettePrompt(this.palette(), this.garden() || this.selectedBuildingType() === 'garden' ? 'garden' : 'exterior');
  }

  private async _compressPhoto(file: File): Promise<File> {
    const blob = await resizeImage(file, 1920, 1920, 0.85);
    return new File([blob], file.name, { type: blob.type });
  }

  startSliderDrag(e: MouseEvent | TouchEvent, el: HTMLElement): void {
    e.preventDefault();
    this.updateSlider(e, el);
    const onMove = (ev: MouseEvent | TouchEvent) => { ev.preventDefault(); this.updateSlider(ev, el); };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('touchmove', onMove as EventListener);
      document.removeEventListener('mouseup', onUp);
      document.removeEventListener('touchend', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('touchmove', onMove as EventListener, { passive: false });
    document.addEventListener('mouseup', onUp);
    document.addEventListener('touchend', onUp);
  }

  private updateSlider(e: MouseEvent | TouchEvent, el: HTMLElement): void {
    const rect = el.getBoundingClientRect();
    const clientX = 'touches' in e ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
    const pos = ((clientX - rect.left) / rect.width) * 100;
    this.sliderPos.set(Math.min(100, Math.max(0, pos)));
  }
}
