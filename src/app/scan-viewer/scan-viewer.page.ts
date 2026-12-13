import {
  Component, computed, ElementRef, HostListener, NgZone, OnDestroy, OnInit, signal, ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  arrowBackOutline, cubeOutline, walkOutline, gridOutline, handLeftOutline, resizeOutline, addOutline,
  colorPaletteOutline, trashOutline, refreshOutline, sparklesOutline, closeOutline, moveOutline,
  syncOutline, copyOutline, warningOutline, checkmarkOutline, cloudUploadOutline, imageOutline,
  arrowUndoOutline, arrowRedoOutline, chevronUpOutline, chevronDownOutline, chevronBackOutline,
  chevronForwardOutline, locateOutline, bedOutline, cafeOutline, squareOutline, ellipseOutline,
  desktopOutline, libraryOutline, tvOutline, leafOutline, bulbOutline, eyeOffOutline, downloadOutline,
  cloudDoneOutline, cloudOfflineOutline, enterOutline, browsersOutline, albumsOutline, fileTrayStackedOutline,
  reorderFourOutline, removeOutline, swapHorizontalOutline, cameraOutline,
} from 'ionicons/icons';
import { ScanService } from '../services/scan.service';
import { ToastService } from '../services/toast.service';
import { I18nService } from '../services/i18n.service';
import { AuthService } from '../services/auth.service';
import { FurnitureAsset, OpeningType, RenderMode, Scan, ScanEdits, ScanRenderResponse, ScanScene } from '../models/scan.model';
import { TranslatePipe } from '../pipes/translate.pipe';
import { EngineSelection, RoomEngine, Tool, ViewMode } from './room-engine';
import { CatalogItem, FURNITURE_CATALOG } from './procedural-furniture';
import { FLOOR_MATERIALS, WALL_COLORS } from './floor-materials';

type Panel = 'add' | 'surfaces' | 'removed' | null;

const RENDER_STYLES = [
  { id: '', key: 'scan.style.keep' },
  { id: 'modern contemporary', key: 'scan.style.modern' },
  { id: 'scandinavian', key: 'scan.style.scandi' },
  { id: 'japandi', key: 'scan.style.japandi' },
  { id: 'industrial loft', key: 'scan.style.industrial' },
  { id: 'bohemian', key: 'scan.style.boho' },
  { id: 'luxury classic', key: 'scan.style.luxury' },
  { id: 'warm minimalist', key: 'scan.style.minimal' },
];

const DEMO_EDITS_KEY = 'homesketch.demoScanEdits';
const RENDER_MODE_KEY = 'homesketch.scanRenderMode';

const OPENING_TYPES: { type: OpeningType; icon: string; key: string }[] = [
  { type: 'door', icon: 'enter-outline', key: 'scan.opening.door' },
  { type: 'window', icon: 'browsers-outline', key: 'scan.opening.window' },
  { type: 'glass-door', icon: 'albums-outline', key: 'scan.opening.glass-door' },
];

const ITEM_COLORS = ['#7d8a7a', '#b9ad99', '#c98b5e', '#e9e4da', '#3d3a37', '#4f6272', '#a77b52', '#d9b7a6'];

@Component({
  selector: 'app-scan-viewer',
  standalone: true,
  imports: [CommonModule, FormsModule, IonContent, IonIcon, TranslatePipe],
  templateUrl: './scan-viewer.page.html',
  styleUrls: ['./scan-viewer.page.scss'],
})
export class ScanViewerPage implements OnInit, OnDestroy {
  @ViewChild('stage', { static: true }) stage!: ElementRef<HTMLDivElement>;

  readonly catalog = FURNITURE_CATALOG;
  readonly floors = FLOOR_MATERIALS;
  readonly paints = WALL_COLORS;
  readonly styles = RENDER_STYLES;
  readonly itemColors = ITEM_COLORS;
  readonly openingTypes = OPENING_TYPES;
  readonly isTouch = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches;

  scan = signal<Scan | null>(null);
  loadError = signal<string>('');
  loadProgress = signal(0);
  ready = signal(false);

  viewMode = signal<ViewMode>('orbit');
  renderMode = signal<RenderMode>(this.savedRenderMode());
  /** Photo rooms: no splat scan to switch to. */
  modelOnly = signal(false);
  replacing = signal(false);
  tool = signal<Tool>('select');
  transformMode = signal<'translate' | 'rotate'>('translate');
  panel = signal<Panel>(null);
  selection = signal<EngineSelection | null>(null);
  measure = signal<number | null>(null);
  removed = signal<{ id: string; label: string }[]>([]);
  wallColor = signal<string | null>(null);
  floorMaterial = signal<string | null>(null);
  saveState = signal<'saved' | 'saving' | 'dirty' | 'error'>('saved');

  // sizes for the selection editor (cm)
  sizeW = signal(0);
  sizeH = signal(0);
  sizeD = signal(0);
  sizeSill = signal(0);

  // photo → 3D
  assets = signal<FurnitureAsset[]>([]);
  addTab = signal<'catalog' | 'photo' | 'openings'>('catalog');
  photoFile = signal<File | null>(null);
  photoName = signal('');
  photoWidth = signal<number | null>(null);
  photoBusy = signal(false);

  // render
  renderOpen = signal(false);
  renderStyle = signal('');
  renderNotes = signal('');
  rendering = signal(false);
  renderResult = signal<ScanRenderResponse | null>(null);
  renderView = signal<string>('');
  sliderPos = signal(50);

  roomLabel = computed(() => {
    const r = this.scan()?.scene?.room;
    const area = this.area();
    return r ? `${r.width.toFixed(1)} × ${r.depth.toFixed(1)} m · ${r.height.toFixed(2)} m${area ? ` · ${area.toFixed(1)} m²` : ''}` : '';
  });
  area = signal(0);
  fitBad = computed(() => {
    const s = this.selection();
    return !!s && (s.conflicts.length > 0 || s.outside);
  });

  private engine: RoomEngine | null = null;
  private viewBlob: Blob | null = null;
  private saveTimer: any = null;
  private assetPoll: any = null;
  private scanId = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private scanService: ScanService,
    private toast: ToastService,
    private i18n: I18nService,
    public auth: AuthService,
    private zone: NgZone,
  ) {
    addIcons({
      arrowBackOutline, cubeOutline, walkOutline, gridOutline, handLeftOutline, resizeOutline, addOutline,
      colorPaletteOutline, trashOutline, refreshOutline, sparklesOutline, closeOutline, moveOutline,
      syncOutline, copyOutline, warningOutline, checkmarkOutline, cloudUploadOutline, imageOutline,
      arrowUndoOutline, arrowRedoOutline, chevronUpOutline, chevronDownOutline, chevronBackOutline,
      chevronForwardOutline, locateOutline, bedOutline, cafeOutline, squareOutline, ellipseOutline,
      desktopOutline, libraryOutline, tvOutline, leafOutline, bulbOutline, eyeOffOutline, downloadOutline,
      cloudDoneOutline, cloudOfflineOutline, enterOutline, browsersOutline, albumsOutline, fileTrayStackedOutline,
      reorderFourOutline, removeOutline, swapHorizontalOutline, cameraOutline,
    });
  }

  ngOnInit(): void {
    this.scanId = this.route.snapshot.paramMap.get('id') ?? '';
    if (this.isDemo) {
      this.loadDemo();
      return;
    }
    this.scanService.get(this.scanId).subscribe({
      next: (s) => {
        this.scan.set(s);
        if (s.status !== 'ready' || !s.scene) {
          this.loadError.set(this.i18n.t('scan.not_ready'));
          return;
        }
        this.initEngine(s);
      },
      error: () => this.loadError.set(this.i18n.t('scan.err_load')),
    });
    this.loadAssets();
  }

  get isDemo(): boolean {
    return this.scanId === 'demo';
  }

  /** Demo room shipped in assets/demo-scan (generated by the worker's tools/make_demo_scene.py),
   *  or any worker result via `?scene=<scene.json URL>` (printed by `modal run modal_app.py::test`).
   *  Works without an account or API; edits are kept in this browser only. */
  private async loadDemo(): Promise<void> {
    // Absolute URLs: Spark fetches inside a Web Worker, where relative paths don't resolve against <base href>.
    const sceneParam = this.route.snapshot.queryParamMap.get('scene');
    const sceneUrl = sceneParam ? new URL(sceneParam).href : new URL('assets/demo-scan/scene.json', document.baseURI).href;
    const base = sceneUrl.slice(0, sceneUrl.lastIndexOf('/') + 1);
    try {
      const scene: ScanScene = await (await fetch(sceneUrl)).json();
      const abs = (f: string | null) => (f ? new URL(f, base).href : null); // keeps already-absolute R2 URLs
      scene.surfaces = {
        rest: abs(scene.surfaces.rest), floor: abs(scene.surfaces.floor),
        walls: abs(scene.surfaces.walls), ceiling: abs(scene.surfaces.ceiling),
      };
      scene.objects = scene.objects.map((o) => ({ ...o, splat: abs(o.splat), fill: abs(o.fill) }));
      let edits: ScanEdits | null = null;
      try {
        edits = JSON.parse(localStorage.getItem(DEMO_EDITS_KEY) ?? 'null');
      } catch {
        edits = null;
      }
      const s: Scan = {
        _id: 'demo', name: this.i18n.t('scan.demo_name'), status: 'ready', stage: 'done', progress: 1,
        scene, edits, thumbnailUrl: null, error: null, userError: false, videoSize: 0,
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(), startedAt: null, finishedAt: null,
      };
      this.scan.set(s);
      this.initEngine(s);
    } catch {
      this.loadError.set(this.i18n.t('scan.err_load'));
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.assetPoll);
    if (this.saveState() === 'dirty' || this.saveState() === 'saving') this.flushSave();
    this.engine?.dispose();
    this.engine = null;
  }

  private initEngine(s: Scan): void {
    // three.js runs outside Angular's zone so the render loop doesn't trigger change detection.
    this.zone.runOutsideAngular(() => {
      this.engine = new RoomEngine(this.stage.nativeElement, s.scene!, s.edits, {
        selection: (sel) => this.zone.run(() => this.onSelection(sel)),
        changed: () => this.zone.run(() => this.onChanged()),
        measure: (d) => this.zone.run(() => this.measure.set(d)),
        progress: (l, t) => this.zone.run(() => this.loadProgress.set(t ? l / t : 1)),
        error: (m) => this.zone.run(() => this.toast.warning(m)),
      }, { renderMode: this.renderMode(), ambientOcclusion: !this.isTouch });
      this.area.set(this.engine.floorArea);
      const modelOnly = this.engine.modelOnly;
      this.zone.run(() => {
        this.modelOnly.set(modelOnly);
        if (modelOnly) this.renderMode.set('model');
      });
      this.engine.load().then(() =>
        this.zone.run(() => {
          this.ready.set(true);
          this.removed.set(this.engine?.removedObjects() ?? []);
          this.wallColor.set(this.engine?.currentWallColor ?? null);
          this.floorMaterial.set(this.engine?.currentFloorMaterial ?? null);
        }),
      );
    });
  }

  goBack(): void {
    this.router.navigate(['/tabs/scan']);
  }

  // ── Engine events ─────────────────────────────────────────
  private onSelection(sel: EngineSelection | null): void {
    const prev = this.selection();
    this.selection.set(sel);
    if (sel) {
      this.sizeW.set(Math.round(sel.size[0] * 100));
      this.sizeH.set(Math.round(sel.size[1] * 100));
      this.sizeD.set(Math.round(sel.size[2] * 100));
      this.sizeSill.set(Math.round((sel.sill ?? 0) * 100));
      const sameItem = prev && prev.kind === sel.kind && prev.id === sel.id;
      if (this.panel() !== null && this.isTouch && !sameItem) this.panel.set(null);
    }
    if (!sel || sel.kind === 'opening' || (prev && (prev.kind !== sel.kind || prev.id !== sel.id))) this.replacing.set(false);
  }

  private onChanged(): void {
    this.removed.set(this.engine?.removedObjects() ?? []);
    this.saveState.set('dirty');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushSave(), 1200);
  }

  private flushSave(): void {
    if (!this.engine) return;
    clearTimeout(this.saveTimer);
    if (this.isDemo) {
      try {
        localStorage.setItem(DEMO_EDITS_KEY, JSON.stringify(this.engine.getEdits()));
      } catch {
        /* private mode: demo edits just aren't kept */
      }
      this.saveState.set('saved');
      return;
    }
    this.saveState.set('saving');
    this.scanService.saveEdits(this.scanId, this.engine.getEdits()).subscribe({
      next: () => this.saveState.set(this.saveState() === 'saving' ? 'saved' : this.saveState()),
      error: () => this.saveState.set('error'),
    });
  }

  // ── Render mode ───────────────────────────────────────────
  private savedRenderMode(): RenderMode {
    try {
      return localStorage.getItem(RENDER_MODE_KEY) === 'scan' ? 'scan' : 'model';
    } catch {
      return 'model';
    }
  }

  setRenderMode(mode: RenderMode): void {
    if (mode === this.renderMode()) return;
    this.renderMode.set(mode);
    try {
      localStorage.setItem(RENDER_MODE_KEY, mode);
    } catch {
      /* not kept */
    }
    this.engine?.setRenderMode(mode, false);
  }

  // ── Toolbar ───────────────────────────────────────────────
  setView(mode: ViewMode): void {
    this.viewMode.set(mode);
    this.engine?.setViewMode(mode);
  }

  setTool(tool: Tool): void {
    this.tool.set(tool);
    this.engine?.setTool(tool);
    if (tool === 'measure') this.panel.set(null);
  }

  togglePanel(p: Panel): void {
    this.panel.set(this.panel() === p ? null : p);
    this.replacing.set(false);
    if (p === 'add') this.loadAssets();
  }

  /** Pick a catalog piece to swap the selected one for. */
  startReplace(): void {
    this.replacing.set(true);
    this.addTab.set('catalog');
    this.panel.set('add');
  }

  resetView(): void {
    this.viewMode.set('orbit');
    this.engine?.resetView();
  }

  // ── Selection actions ─────────────────────────────────────
  setTransform(mode: 'translate' | 'rotate'): void {
    this.transformMode.set(mode);
    this.engine?.setTransformMode(mode);
  }

  rotate(deg: number): void {
    this.engine?.rotateSelected((deg * Math.PI) / 180);
  }

  deleteSelected(): void {
    this.engine?.deleteSelected();
  }

  restoreSelected(): void {
    const s = this.selection();
    if (s?.kind === 'scanned') this.engine?.restoreObject(s.id);
  }

  restore(id: string): void {
    this.engine?.restoreObject(id);
  }

  emptyRoom(): void {
    this.engine?.emptyRoom();
  }

  deselect(): void {
    this.engine?.deselect();
  }

  applySize(): void {
    const w = this.sizeW(), h = this.sizeH(), d = this.sizeD();
    if (this.selection()?.kind === 'opening') {
      if (!w || !h) return;
      this.engine?.updateSelectedOpening({ width: w / 100, height: h / 100, sill: (this.sizeSill() || 0) / 100 });
      return;
    }
    if (!w || !h || !d) return;
    this.engine?.resizeSelected([w / 100, h / 100, d / 100]);
  }

  recolor(hex: string): void {
    this.engine?.recolorSelected(hex);
  }

  duplicate(): void {
    if (this.engine && !this.engine.duplicateSelected()) this.toast.warning(this.i18n.t('scan.no_wall_space'));
  }

  // ── Add furniture ─────────────────────────────────────────
  addCatalog(item: CatalogItem): void {
    if (this.replacing() && this.selection()) {
      void this.engine?.replaceSelected(item, this.i18n.t(item.nameKey));
      this.replacing.set(false);
      this.panel.set(null);
      return;
    }
    void this.engine?.addCatalogItem(item, this.i18n.t(item.nameKey));
    if (this.isTouch) this.panel.set(null);
  }

  addOpening(type: OpeningType): void {
    if (!this.engine) return;
    // doors & windows exist in the 3D model only
    this.setRenderMode('model');
    if (!this.engine.addOpening(type)) {
      this.toast.warning(this.i18n.t('scan.no_wall_space'));
      return;
    }
    if (this.isTouch) this.panel.set(null);
  }

  addAsset(a: FurnitureAsset): void {
    if (a.status !== 'ready' || !a.glbUrl) return;
    const size: [number, number, number] = [a.widthM, a.heightM ?? a.widthM, a.depthM ?? a.widthM];
    void this.engine?.addGlbItem(a._id, a.glbUrl, a.name, size);
    if (this.isTouch) this.panel.set(null);
  }

  private loadAssets(): void {
    if (!this.auth.token) return;
    this.scanService.listFurniture().subscribe({
      next: (list) => {
        this.assets.set(list);
        this.pollAssets();
      },
      error: () => {},
    });
  }

  private pollAssets(): void {
    clearTimeout(this.assetPoll);
    const pending = this.assets().filter((a) => a.status === 'processing');
    if (!pending.length) return;
    this.assetPoll = setTimeout(() => {
      pending.forEach((a) =>
        this.scanService.getFurniture(a._id).subscribe({
          next: (u) => {
            this.assets.update((l) => l.map((x) => (x._id === u._id ? u : x)).filter((x) => x.status !== 'failed'));
            if (u.status === 'ready') this.toast.success(this.i18n.t('scan.photo_ready').replace('{name}', u.name));
            if (u.status === 'failed') this.toast.error(u.error ?? this.i18n.t('scan.err_generic'));
            this.pollAssets();
          },
        }),
      );
    }, 5000);
  }

  onPhoto(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0] ?? null;
    this.photoFile.set(f);
    if (f && !this.photoName()) this.photoName.set(f.name.replace(/\.[^.]+$/, '').slice(0, 40));
  }

  createFromPhoto(): void {
    const f = this.photoFile(), w = this.photoWidth();
    if (!f || !w) return;
    this.photoBusy.set(true);
    this.scanService.createFurniture(f, this.photoName() || 'Furniture', w).subscribe({
      next: (a) => {
        this.photoBusy.set(false);
        this.assets.update((l) => [a, ...l]);
        this.photoFile.set(null);
        this.photoName.set('');
        this.photoWidth.set(null);
        this.toast.success(this.i18n.t('scan.photo_started'));
        this.pollAssets();
      },
      error: (e: HttpErrorResponse) => {
        this.photoBusy.set(false);
        if (e.status !== 402) this.toast.error(e.error?.message ?? this.i18n.t('scan.err_generic'));
      },
    });
  }

  // ── Surfaces ──────────────────────────────────────────────
  paint(hex: string | null): void {
    this.wallColor.set(hex);
    this.engine?.setWallColor(hex);
  }

  setFloor(id: string | null): void {
    this.floorMaterial.set(id);
    this.engine?.setFloorMaterial(id);
  }

  // ── Render ────────────────────────────────────────────────
  async openRender(): Promise<void> {
    if (!this.engine) return;
    if (this.isDemo) {
      this.toast.warning(this.i18n.t('scan.demo_render'));
      return;
    }
    const blob = await this.engine.captureView();
    if (this.renderView()) URL.revokeObjectURL(this.renderView());
    this.renderView.set(URL.createObjectURL(blob));
    this.viewBlob = blob;
    this.renderResult.set(null);
    this.renderOpen.set(true);
  }

  closeRender(): void {
    this.renderOpen.set(false);
  }

  doRender(): void {
    const blob = this.viewBlob;
    if (!blob) return;
    this.rendering.set(true);
    this.scanService.render(this.scanId, blob, this.renderStyle(), this.renderNotes()).subscribe({
      next: (r) => {
        this.renderResult.set(r);
        this.rendering.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.rendering.set(false);
        if (e.status !== 402) this.toast.error(e.error?.message ?? this.i18n.t('scan.err_generic'));
      },
    });
  }

  downloadRender(): void {
    const r = this.renderResult();
    if (!r) return;
    const a = document.createElement('a');
    a.href = r.firebaseUrl ?? r.imageUrl;
    a.download = `homesketch-${this.scan()?.name ?? 'room'}.jpg`;
    a.target = '_blank';
    a.click();
  }

  // ── Walk buttons (touch) ──────────────────────────────────
  walkMove(x: number, z: number): void {
    this.engine?.setWalkMove(x, z);
  }

  // ── Keyboard ──────────────────────────────────────────────
  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (this.selection()) {
        e.preventDefault();
        this.deleteSelected();
      }
    } else if (e.key === 'Escape') {
      this.deselect();
      this.panel.set(null);
      if (this.tool() === 'measure') this.setTool('select');
    } else if (e.key === 'r' || e.key === 'R') {
      if (this.selection() && this.selection()!.kind !== 'opening') this.rotate(e.shiftKey ? -15 : 15);
    } else if (e.key === 'm' || e.key === 'M') {
      this.setTool(this.tool() === 'measure' ? 'select' : 'measure');
    }
  }

  formatCm(m: number): string {
    return m >= 1 ? `${m.toFixed(2)} m` : `${Math.round(m * 100)} cm`;
  }

  labelKey(label: string): string {
    return `scan.obj.${label.replace(/\s+/g, '_')}`;
  }

  selTitle(sel: EngineSelection): string {
    if (sel.kind === 'opening') return this.i18n.t(`scan.opening.${sel.openingType}`);
    return sel.kind === 'scanned' ? this.tLabel(sel.label) : sel.label;
  }

  conflictNames(sel: EngineSelection): string {
    return sel.conflicts.map((c) => (sel.kind === 'opening' ? this.i18n.t(`scan.opening.${c}`) : this.tLabel(c))).join(', ');
  }

  tLabel(label: string): string {
    const key = this.labelKey(label);
    const v = this.i18n.t(key);
    return v === key ? label : v;
  }
}
