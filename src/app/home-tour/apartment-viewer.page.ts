import { AfterViewInit, Component, computed, effect, ElementRef, NgZone, OnDestroy, signal, untracked, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  arrowBackOutline, cubeOutline, mapOutline, enterOutline, layersOutline, downloadOutline, cloudUploadOutline,
  refreshOutline, cameraOutline, informationCircleOutline, warningOutline, eyeOutline, eyeOffOutline, sunnyOutline,
  partlySunnyOutline, addOutline, removeOutline, expandOutline, contractOutline, helpOutline, closeOutline,
  arrowUndoOutline, arrowRedoOutline, trashOutline, copyOutline, colorPaletteOutline, bookmarkOutline, scanOutline,
  reorderTwoOutline, locateOutline, brushOutline, returnUpBackOutline, returnUpForwardOutline,
  walkOutline, gitCompareOutline, imagesOutline, imageOutline, checkmarkOutline, bedOutline, cutOutline, footstepsOutline,
  flagOutline, arrowUpOutline, arrowDownOutline, arrowForwardOutline, chevronUpOutline, chevronDownOutline, leafOutline, sparklesOutline,
} from 'ionicons/icons';
import { ApartmentService } from '../services/apartment.service';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { Apartment, ApartmentDesign, ApartmentMedia, ApartmentSpec, AptDetected, AptFurniture, AptRoom, FloorId, FurnitureId } from '../models/apartment.model';
import { accentDesign, paletteOf, PALETTES, presetOf, PRESETS, styleDesign, StyleExtra, StylePreset } from './apartment-styles';
import { ApartmentEngine, AptView, TimeOfDay } from './apartment-engine';
import { APT_CATALOG, CATEGORIES, CatalogPiece, familyOf, FLOORS, isFrame, isScreen, PIECE_COLORS, pieceOf, WALL_PAINTS } from './apartment-catalog';
import { renderThumbs } from './piece-thumbs';
import { isExample } from './examples';
import { CAN_FULLSCREEN, CAN_UPGRADE, saveFile, TOUCH } from './platform';
import { WalkStickComponent } from './walk-stick.component';

interface SavedVersion { name: string; savedAt: string; design: ApartmentDesign }
/** The pieces the plan draws in one room, by kind; `missing` are the ones not standing where they are drawn. */
interface PlanRoom { id: string; name: string; kinds: { kind: FurnitureId; name: string; total: number; missing: AptDetected[] }[] }

@Component({
  selector: 'app-apartment-viewer',
  standalone: true,
  imports: [CommonModule, FormsModule, IonContent, IonIcon, WalkStickComponent],
  templateUrl: './apartment-viewer.page.html',
  styleUrls: ['./apartment-viewer.page.scss'],
})
export class ApartmentViewerPage implements AfterViewInit, OnDestroy {
  @ViewChild('stage') stage!: ElementRef<HTMLDivElement>;
  @ViewChild('stage2') stage2!: ElementRef<HTMLDivElement>;
  @ViewChild('root') root!: ElementRef<HTMLDivElement>;

  readonly presets = PRESETS;
  readonly palettes = PALETTES;

  readonly categories = CATEGORIES;
  readonly pieceColors = PIECE_COLORS;
  readonly wallPaints = WALL_PAINTS;
  readonly floors = FLOORS;

  apt = signal<Apartment | null>(null);
  spec = signal<ApartmentSpec | null>(null);
  error = signal('');
  view = signal<AptView>('dollhouse');
  activeRoom = signal<string | null>(null);
  overlay = signal(false);
  /** The home is drawn once everything in it is loaded; until then the stage says so. */
  furnished = signal(false);
  furniture = signal(true);
  infoOpen = signal(false);
  helpOpen = signal(false);
  // report AI-made content (required by the app stores for anything an AI produced)
  reportOpen = signal(false);
  reportReason = signal('');
  reportDetails = signal('');
  reporting = signal(false);
  reported = signal(false);
  readonly reportReasons = [
    { value: 'sexual', label: 'Sexual or explicit content' },
    { value: 'violent', label: 'Violent or graphic content' },
    { value: 'hateful', label: 'Hateful or discriminatory' },
    { value: 'harassment', label: 'Harassment or bullying' },
    { value: 'illegal', label: 'Illegal or dangerous' },
    { value: 'other', label: 'Other offensive or wrong content' },
  ];
  rebuilding = signal(false);
  time = signal<TimeOfDay>('day');
  lowWalls = signal(false);
  fullscreen = signal(false);
  /** Fingers instead of a mouse and keys: the help and hints name touch gestures. */
  readonly touch = TOUCH;
  /** Walk-in view: whoever walks is in the garden, not in a room. */
  outside = signal(false);
  /** How far one press of a Move arrow takes the selected piece (m). */
  nudgeStep = signal(0.05);
  readonly nudgeSteps = [{ m: 0.01, name: '1 cm' }, { m: 0.05, name: '5 cm' }, { m: 0.25, name: '25 cm' }];
  /** The Move arrows, row by row: to the side and away as seen on screen; up and down for what hangs on a wall. */
  readonly moves = [
    { icon: 'chevron-up-outline', label: 'Higher', side: 0, away: 0, up: 1 },
    { icon: 'arrow-up-outline', label: 'Away', side: 0, away: 1, up: 0 },
    { icon: 'chevron-down-outline', label: 'Lower', side: 0, away: 0, up: -1 },
    { icon: 'arrow-back-outline', label: 'Left', side: -1, away: 0, up: 0 },
    { icon: 'arrow-down-outline', label: 'Nearer', side: 0, away: -1, up: 0 },
    { icon: 'arrow-forward-outline', label: 'Right', side: 1, away: 0, up: 0 },
  ];
  private nudgeTimer: ReturnType<typeof setTimeout> | null = null;
  readonly canFullscreen = CAN_FULLSCREEN;
  presenting = signal(false);
  /** A spec loaded from a JSON file replaces the server one locally (not saved). */
  localSpec = signal(false);
  /** An example home, open to everyone: says so, and leads to building one's own. */
  example = signal(false);
  readonly canUpgrade = CAN_UPGRADE;

  // redesign
  editing = signal(false);
  /** Redesign studio tab (a selected piece takes over the studio). */
  tab = signal<'style' | 'furniture' | 'finish' | 'versions'>('style');
  selected = signal<AptFurniture | null>(null);
  category = signal<(typeof CATEGORIES)[number]>('Seating');
  paintRoom = signal<string>('');
  canUndo = signal(false);
  canRedo = signal(false);
  saveState = signal<'' | 'saving' | 'saved'>('');
  versions = signal<SavedVersion[]>([]);
  versionName = signal('');
  // styles
  stylePreset = signal('');
  palette = signal('');
  // visitor, comparison, photos
  avatar = signal(false);
  compare = signal(false);
  compareChoice = signal('built');
  mediaOpen = signal(false);
  media = signal<ApartmentMedia | null>(null);
  mediaLoading = signal(false);
  zoomed = signal<string | null>(null);
  compareOptions = computed(() => [
    { id: 'built', label: 'As built', group: 'Apartment' },
    ...this.versions().map((v, i) => ({ id: `v:${i}`, label: v.name, group: 'Saved versions' })),
    ...PRESETS.map((p) => ({ id: `p:${p.id}`, label: p.name, group: 'Styles' })),
  ]);
  compareLabel = computed(() => this.compareOptions().find((o) => o.id === this.compareChoice())?.label ?? '');
  /** bumps when the design changes, so finish swatches re-read the engine */
  private designTick = signal(0);

  // furniture found on the plan and in the photos
  scanning = signal(false);
  /** The whole home is being read and built again. */
  rereading = signal(false);
  /** Pictures of the pieces found in the photos, by AptDetected.id. */
  thumbs = signal<Record<string, string>>({});
  /** Pictures of the catalogue's pieces by kind, made a category at a time. */
  catalogThumbs = signal<Record<string, string>>({});
  /** Everything found; undefined on a tour built before furniture was read. */
  found = computed(() => this.spec()?.detected);
  photoFinds = computed<AptDetected[]>(() => (this.found() ?? []).filter((d) => d.source === 'photo' && !!pieceOf(d.kind)));
  planFinds = computed<PlanRoom[]>(() => {
    this.designTick();
    const rooms: PlanRoom[] = [];
    for (const d of this.found() ?? []) {
      const piece = pieceOf(d.kind);
      if (d.source !== 'plan' || !piece) continue;
      const id = d.room ?? '';
      let room = rooms.find((r) => r.id === id);
      if (!room) rooms.push(room = { id, name: this.roomName(id) || 'Home', kinds: [] });
      let k = room.kinds.find((x) => x.kind === d.kind);
      if (!k) room.kinds.push(k = { kind: d.kind, name: piece.name, total: 0, missing: [] });
      k.total++;
      if (!this.engine?.hasDetected(d)) k.missing.push(d);
    }
    return rooms;
  });
  planCount = computed(() => this.planFinds().reduce((n, r) => n + r.kinds.reduce((m, k) => m + k.total, 0), 0));
  planMissing = computed(() => this.planFinds().reduce((n, r) => n + r.kinds.reduce((m, k) => m + k.missing.length, 0), 0));
  /** Looks from the photos that fit the selected piece (a sofa for a sofa). */
  looks = computed<AptDetected[]>(() => {
    const s = this.selected();
    return s ? this.photoFinds().filter((d) => !!d.model && d.model !== s.model && familyOf(d.kind) === familyOf(s.kind)) : [];
  });

  rooms = computed<AptRoom[]>(() => (this.spec()?.rooms ?? []).filter((r) => r.type !== 'closet' || r.area >= 3));
  photoRooms = computed(() => (this.spec()?.rooms ?? []).filter((r) => r.fromPhoto).length);
  totalArea = computed(() => Math.round((this.spec()?.rooms ?? []).reduce((s, r) => s + r.area, 0) * 10) / 10);
  catalog = computed<CatalogPiece[]>(() => APT_CATALOG.filter((p) => p.category === this.category()));
  selectedPiece = computed(() => { const s = this.selected(); return s ? pieceOf(s.kind) : undefined; });
  alternatives = computed<CatalogPiece[]>(() => {
    const p = this.selectedPiece();
    return p ? APT_CATALOG.filter((x) => x.category === p.category && x.kind !== p.kind && x.layer === p.layer) : [];
  });
  finish = computed(() => { this.designTick(); return this.engine?.roomFinish(this.paintRoom()) ?? null; });
  scaleLabel = computed(() => {
    const s = this.spec()?.scale;
    if (!s) return '';
    return s.source === 'overall' ? 'from the plan\'s overall dimensions'
      : s.source === 'printed' ? `from ${s.samples} printed room size${s.samples > 1 ? 's' : ''}`
      : s.source === 'area' ? 'from the total area'
      : s.source === 'doors' ? 'estimated from door widths'
      : 'guessed (no sizes found)';
  });

  private engine: ApartmentEngine | null = null;
  private engine2: ApartmentEngine | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private id = '';
  private destroyed = false;
  private onFs = () => this.fullscreen.set(!!document.fullscreenElement);

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApartmentService,
    private toast: ToastService,
    private zone: NgZone,
    private auth: AuthService,
  ) {
    addIcons({
      arrowBackOutline, cubeOutline, mapOutline, enterOutline, layersOutline, downloadOutline, cloudUploadOutline,
      refreshOutline, cameraOutline, informationCircleOutline, warningOutline, eyeOutline, eyeOffOutline, sunnyOutline,
      partlySunnyOutline, addOutline, removeOutline, expandOutline, contractOutline, helpOutline, closeOutline,
      arrowUndoOutline, arrowRedoOutline, trashOutline, copyOutline, colorPaletteOutline, bookmarkOutline, scanOutline,
      reorderTwoOutline, locateOutline, brushOutline, returnUpBackOutline, returnUpForwardOutline,
      walkOutline, gitCompareOutline, imagesOutline, imageOutline, checkmarkOutline, bedOutline, cutOutline, footstepsOutline,
      flagOutline, arrowUpOutline, arrowDownOutline, arrowForwardOutline, chevronUpOutline, chevronDownOutline, leafOutline, sparklesOutline,
    });
    // pictures of the catalogue's pieces, a category at a time, the first time it is shown
    effect(() => {
      const list = this.catalog();
      if (!this.editing() || this.tab() !== 'furniture') return;
      const have = untracked(this.catalogThumbs);
      const todo = list.filter((p) => !have[p.kind]);
      if (!todo.length) return;
      setTimeout(() => {
        if (this.destroyed) return;
        const made = renderThumbs(todo.map((p) => ({ id: p.kind, source: 'plan' as const, room: null, kind: p.kind, name: p.name, color: p.color, size: p.size, count: 1 })), {}, 120);
        this.catalogThumbs.update((t) => ({ ...t, ...made }));
      });
    });
    // pictures of the pieces found in the photos, made the first time the studio shows them
    effect(() => {
      const list = this.photoFinds();
      if (!this.editing() || !list.length) return;
      const models = this.spec()?.models ?? {};
      const have = untracked(this.thumbs);
      const todo = list.filter((d) => !have[d.id]);
      if (todo.length) setTimeout(() => { if (!this.destroyed) this.thumbs.update((t) => ({ ...t, ...renderThumbs(todo, models) })); });
    });
  }

  async ngAfterViewInit() {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    document.addEventListener('fullscreenchange', this.onFs);
    this.versions.set(this.readVersions());
    await this.load();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.nudgeStop();
    if (this.poll) clearInterval(this.poll);
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.flushSave(); }
    document.removeEventListener('fullscreenchange', this.onFs);
    this.engine2?.dispose();
    this.engine?.dispose();
  }

  /** An example home that ships with the app: nothing is read from the account and nothing is saved. */
  private async loadShowcase() {
    try {
      const spec = (await (await fetch(`assets/home-tour/${this.id}.json`)).json()) as ApartmentSpec;
      this.localSpec.set(true);
      this.apt.set({ _id: this.id, name: spec.name, status: 'ready', stage: null, progress: 1, error: null, photoCount: 0, areaM2: null, spec, created_at: '', updated_at: '' });
      this.show(spec, null);
    } catch {
      this.error.set('The example home could not be loaded.');
    }
  }

  mayBuild(): boolean {
    return !!this.auth.token && !this.auth.freeTries();
  }

  /** From an example home to one's own: the form for those who may build, the plans for the others. */
  buildMine() {
    if (this.mayBuild()) this.router.navigate(['/tabs/home-tour']);
    else this.auth.openPlans('PLAN_NEEDED');
  }

  private async load() {
    if (isExample(this.id)) { this.example.set(true); await this.loadShowcase(); return; }
    try {
      const a = await firstValueFrom(this.api.get(this.id));
      this.apt.set(a);
      if (a.status === 'processing') {
        this.poll ??= setInterval(() => this.load(), 2500);
        return;
      }
      if (this.poll) { clearInterval(this.poll); this.poll = null; }
      if (a.status === 'failed' || !a.spec) { this.error.set(a.error || 'This apartment could not be built.'); return; }
      this.show(a.spec, a.design ?? null);
      if (a.rereading) this.readAgain(true);
      else if (a.scanning) this.findFurniture(); // a reading started before the page was opened: wait for it
    } catch {
      this.error.set('Apartment not found.');
    }
  }

  private show(spec: ApartmentSpec, design: ApartmentDesign | null) {
    this.closeCompare();
    this.engine?.dispose();
    this.thumbs.set({});
    this.spec.set(spec);
    this.furnished.set(false);
    // engine callbacks fire from raw DOM events: run them in Angular's zone so the UI updates
    const inZone = <T>(fn: (v: T) => void) => (v: T) => this.zone.run(() => fn(v));
    this.engine = new ApartmentEngine(this.stage.nativeElement, spec, {
      onRoomClick: inZone((room) => this.enter(room)),
      onRoomChange: inZone((room) => { this.activeRoom.set(room); if (room) this.paintRoom.set(room); }),
      onSelect: inZone((p) => this.selected.set(p)),
      onPieceClick: inZone((id) => { if (!this.editing()) this.toggleEdit(); this.engine?.select(id); }),
      onChange: inZone((d) => this.onDesignChange(d)),
      onMessage: inZone((m) => this.toast.warning(m)),
      onOutsideChange: inZone((out) => this.outside.set(out)),
      onReady: () => this.zone.run(() => this.furnished.set(true)),
    }, design);
    this.engine.nudgeStep = this.nudgeStep();
    this.view.set('dollhouse');
    this.activeRoom.set(null);
    this.outside.set(false);
    this.selected.set(null);
    this.time.set(this.engine.time);
    this.paintRoom.set(this.rooms()[0]?.id ?? spec.rooms[0]?.id ?? '');
    this.engine.setFurnitureVisible(this.furniture());
    this.engine.setLowWalls(this.lowWalls());
    this.engine.setEditing(this.editing());
    this.engine.setAvatar(this.avatar());
    if (this.overlay()) this.engine.setPlanOverlay(this.apt()?.planImage ?? null);
    this.syncHistory();
  }

  // ── views ──
  setView(v: AptView) {
    if (!this.engine) return;
    if (v !== 'room' && this.avatar()) { this.avatar.set(false); this.engine.setAvatar(false); }
    if (v === 'room') { this.enter(this.activeRoom() ?? this.rooms()[0]?.id); return; }
    this.engine.setView(v);
    this.view.set(v);
  }

  enter(roomId: string | undefined) {
    if (!this.engine || !roomId) return;
    this.engine.enterRoom(roomId);
    this.view.set('room');
  }

  /** The walk-in view from the garden, in front of the entrance. */
  goOutside() {
    if (!this.engine) return;
    this.engine.goOutside();
    this.view.set('room');
  }

  /** The on-screen stick (touch screens). Called many times a second, outside Angular's zone. */
  onStick(to: [number, number]) { this.engine?.setStick(to[0], to[1]); }

  toggleOverlay() {
    const on = !this.overlay();
    this.overlay.set(on);
    this.engine?.setPlanOverlay(on ? this.apt()?.planImage ?? null : null);
    if (on && this.view() !== 'plan') this.setView('plan');
  }

  toggleFurniture() {
    this.furniture.set(!this.furniture());
    this.engine?.setFurnitureVisible(this.furniture());
  }

  toggleTime() {
    const t: TimeOfDay = this.time() === 'day' ? 'golden' : 'day';
    this.time.set(t);
    this.engine?.setTime(t);
  }

  toggleLowWalls() {
    this.lowWalls.set(!this.lowWalls());
    this.engine?.setLowWalls(this.lowWalls());
    if (this.lowWalls() && this.view() === 'room') this.setView('dollhouse');
  }

  /** Opens one of the rail's cards (closing the others), or closes it when it is already open. */
  pop(which: 'info' | 'help' | 'report') {
    const open = which === 'info' ? this.infoOpen : which === 'help' ? this.helpOpen : this.reportOpen;
    const on = !open();
    this.infoOpen.set(false); this.helpOpen.set(false); this.mediaOpen.set(false); this.reportOpen.set(false);
    open.set(on);
  }

  async sendReport() {
    if (!this.reportReason() || this.reporting()) return;
    this.reporting.set(true);
    try {
      await firstValueFrom(this.api.report(this.id, this.reportReason(), this.reportDetails().trim() || undefined, this.auth.currentUser?._id));
      this.reported.set(true);
      this.reportOpen.set(false);
      this.toast.success('Thanks. Our team will review this tour.');
    } catch {
      this.toast.error('Could not send the report. Please try again.');
    } finally {
      this.reporting.set(false);
    }
  }

  zoom(f: number) { this.engine?.zoom(f); }
  resetView() { this.engine?.resetView(); }

  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else this.root.nativeElement.requestFullscreen?.().catch(() => this.toast.warning('Full screen is not available here.'));
  }

  // ── redesign ──
  toggleEdit() {
    const on = !this.editing();
    this.editing.set(on);
    this.engine?.setEditing(on);
    if (on) { this.presenting.set(false); this.infoOpen.set(false); this.mediaOpen.set(false); this.closeCompare(); }
  }

  // ── style presets and palettes ──
  applyPreset(p: StylePreset) {
    if (!this.engine || !this.spec()) return;
    const pal = paletteOf(p.palette)!;
    const { design, extras } = styleDesign(this.spec()!, this.engine.design(), p, pal);
    this.engine.loadDesign(design, extras);
    this.toast.success(`${p.name} applied. Undo brings the old look back.`);
  }

  applyPalette(id: string) {
    const pal = paletteOf(id);
    if (!this.engine || !this.spec() || !pal) return;
    const preset = presetOf(this.stylePreset());
    if (preset) {
      const { design, extras } = styleDesign(this.spec()!, this.engine.design(), preset, pal);
      this.engine.loadDesign(design, extras);
    } else {
      this.engine.loadDesign({ ...accentDesign(this.engine.design(), pal), style: undefined });
      this.palette.set(id);
    }
  }

  swatches(p: StylePreset): string[] {
    return [p.wall, p.sofa, p.wood, paletteOf(p.palette)?.accent ?? p.storage];
  }

  // ── artwork ──
  async uploadArt(files: FileList | null) {
    const f = files?.[0];
    if (!f || !this.engine) return;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 720 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      this.engine.addArtwork(c.toDataURL('image/jpeg', 0.82), c.width / c.height);
    } catch {
      this.toast.error('That file is not an image we can read.');
    }
  }

  // ── visitor ──
  toggleAvatar() {
    const on = !this.avatar();
    this.avatar.set(on);
    this.engine?.setAvatar(on);
    if (on && this.view() !== 'room') this.setView('room');
  }

  // ── compare ──
  toggleCompare() {
    if (this.compare()) { this.closeCompare(); return; }
    if (this.editing()) this.toggleEdit();
    this.infoOpen.set(false); this.helpOpen.set(false); this.mediaOpen.set(false);
    this.compare.set(true);
    // the second stage gets its size on the next frame
    requestAnimationFrame(() => this.buildCompare());
  }

  setCompare(choice: string) {
    this.compareChoice.set(choice);
    this.buildCompare();
  }

  private buildCompare() {
    const spec = this.spec();
    if (!spec || !this.engine || !this.compare()) return;
    this.engine2?.dispose();
    const choice = this.compareChoice();
    let design: ApartmentDesign | null = null;
    let extras: StyleExtra[] = [];
    if (choice.startsWith('v:')) design = this.versions()[Number(choice.slice(2))]?.design ?? null;
    else if (choice.startsWith('p:')) {
      const p = presetOf(choice.slice(2))!;
      ({ design, extras } = styleDesign(spec, this.engine.design(), p, paletteOf(p.palette)!));
    }
    this.engine2 = new ApartmentEngine(this.stage2.nativeElement, spec, {}, design);
    if (extras.length && design) this.engine2.loadDesign(design, extras);
    this.engine2.setFurnitureVisible(this.furniture());
    this.engine2.follow(this.engine);
  }

  closeCompare() {
    this.engine2?.dispose();
    this.engine2 = null;
    this.compare.set(false);
  }

  /** Makes the compared layout the current one (undoable). */
  useCompared() {
    if (!this.engine || !this.engine2) return;
    this.engine.loadDesign(this.engine2.design());
    this.toast.success(`Now using "${this.compareLabel()}". Undo brings your layout back.`);
    this.closeCompare();
  }

  // ── photos and plan ──
  toggleMedia() {
    const on = !this.mediaOpen();
    this.mediaOpen.set(on);
    if (!on) return;
    this.infoOpen.set(false); this.helpOpen.set(false); this.reportOpen.set(false);
    if (this.media() || this.mediaLoading()) return;
    this.mediaLoading.set(true);
    this.api.media(this.id).subscribe({
      next: (m) => { this.media.set(m); this.mediaLoading.set(false); },
      error: () => { this.mediaLoading.set(false); this.media.set({ plan: this.apt()?.planImage ?? null, photos: [], photoCount: this.apt()?.photoCount ?? 0 }); },
    });
  }

  goToPhotoRoom(room: string | null) {
    if (!room) return;
    this.zoomed.set(null);
    this.mediaOpen.set(false);
    this.enter(room);
  }

  // ── furniture from the plan and the photos ──
  /**
   * For a tour built before furniture was read: reads the pieces drawn on the plan and shown in the photos.
   * The server works on it for a minute or so; this waits for the result.
   */
  async findFurniture() {
    if (this.scanning() || this.localSpec()) return;
    this.scanning.set(true);
    try {
      let a = await firstValueFrom(this.api.scan(this.id));
      const t0 = Date.now();
      while (a.scanning && Date.now() - t0 < 8 * 60_000) {
        await new Promise((r) => setTimeout(r, 3000));
        if (this.destroyed) return;
        a = await firstValueFrom(this.api.get(this.id));
      }
      if (a.scanning) { this.toast.warning('Still reading your plan and photos. Open the tour again in a few minutes.'); return; }
      if (a.scanError || !a.spec?.detected) { this.toast.error(a.scanError || 'We could not read the furniture right now. Please try again.'); return; }
      this.apt.set(a);
      this.spec.set(a.spec);
      this.engine?.setModels(a.spec.models);
      const n = a.spec.detected.length;
      if (n) this.toast.success(`Found ${n} piece${n > 1 ? 's' : ''} of furniture on your plan and in your photos.`);
      else this.toast.warning('No furniture was found on your plan or in your photos.');
    } catch (e: any) {
      this.toast.error(e?.error?.message || 'We could not read the furniture right now. Please try again.');
    } finally {
      this.scanning.set(false);
    }
  }

  /**
   * For a tour read by an earlier version: the server reads the stored plan and photos again, more exactly, and
   * builds the home anew. It takes some minutes; the tour stays open, and the new home replaces it when it is ready.
   */
  async readAgain(started = false) {
    if (this.rereading() || this.scanning() || this.localSpec()) return;
    if (!started && !confirm('Read your plan and photos again and rebuild the home? Walls, rooms and furniture are placed anew. Changes you made yourself to furniture, paint and floors are not carried over. It counts as one new tour.')) return;
    this.rereading.set(true);
    try {
      let a = started ? await firstValueFrom(this.api.get(this.id)) : await firstValueFrom(this.api.reread(this.id));
      const t0 = Date.now();
      while (a.rereading && Date.now() - t0 < 16 * 60_000) {
        await new Promise((r) => setTimeout(r, 4000));
        if (this.destroyed) return;
        a = await firstValueFrom(this.api.get(this.id)).catch(() => a); // one lost answer is no reason to stop waiting
      }
      if (a.rereading) { this.toast.warning('Still reading your plan and photos. Open the tour again in a few minutes.'); return; }
      if (a.scanError || !a.spec) { this.toast.error(a.scanError || 'We could not read this home again right now. Please try again.'); return; }
      // a change to the old home that is still waiting to be saved must not land on the new one
      if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
      this.apt.set(a);
      this.show(a.spec, a.design ?? null);
      this.toast.success('Your home was read again and rebuilt.');
    } catch (e: any) {
      this.toast.error(e?.error?.message || 'We could not read this home again right now. Please try again.');
    } finally {
      this.rereading.set(false);
    }
  }

  addFound(d: AptDetected | undefined) { if (d) this.engine?.addDetected(d); }
  useLook(d: AptDetected) { this.engine?.applyDetected(d); }
  kindName(kind: FurnitureId): string { return pieceOf(kind)?.name ?? 'Piece'; }
  /** Can this piece show an image of the user's: 'frame' (art), 'screen' (a TV) or ''. */
  imageOn(kind: FurnitureId): 'frame' | 'screen' | '' { return isFrame(kind) ? 'frame' : isScreen(kind) ? 'screen' : ''; }
  /** Where the piece goes, for the catalogue's small print. */
  placeNote(p: CatalogPiece): string {
    return p.layer === 'wall' ? 'on a wall' : p.layer === 'ceiling' ? 'from the ceiling' : p.layer === 'top' ? 'on a table or unit' : '';
  }

  /** Furnishes the home again as the plan draws it and the photos show it, keeping walls and floors. */
  async refurnish() {
    if (this.rebuilding() || !this.engine) return;
    if (!confirm('Furnish the home again from your plan and photos? The furniture you have now is replaced; wall colours and floors stay.')) return;
    this.rebuilding.set(true);
    try {
      const keep = this.engine.design();
      const a = await firstValueFrom(this.api.rebuild(this.id));
      this.apt.set(a);
      if (!a.spec) throw new Error('no spec');
      this.show(a.spec, { rooms: keep.rooms, time: keep.time, furniture: a.spec.furniture });
      this.onDesignChange(this.engine.design()); // the new furniture is now the saved design
      this.toast.success('Furnished from your plan and photos.');
    } catch {
      this.toast.error('That did not work. Please try again.');
    } finally {
      this.rebuilding.set(false);
    }
  }

  add(kind: FurnitureId) { this.engine?.addPiece(kind); }
  rotate(deg: number) { this.engine?.rotateSelected(deg); }

  // ── moving the selected piece a step at a time, along one axis ──
  setNudgeStep(m: number) {
    this.nudgeStep.set(m);
    if (this.engine) this.engine.nudgeStep = m;
  }
  nudge(side: number, away: number, up = 0, quiet = false): boolean {
    return !!this.engine?.nudgeSelected(side, away, up, this.nudgeStep(), quiet);
  }
  /** An arrow was pressed: one step now, then step after step for as long as it is held. */
  nudgeHold(ev: Event, side: number, away: number, up = 0) {
    ev.preventDefault();
    this.nudgeStop();
    if (!this.nudge(side, away, up)) return;
    const again = () => { this.nudgeTimer = this.nudge(side, away, up, true) ? setTimeout(again, 90) : null; };
    this.nudgeTimer = setTimeout(again, 380);
  }
  nudgeStop() {
    if (this.nudgeTimer) clearTimeout(this.nudgeTimer);
    this.nudgeTimer = null;
  }
  resize(f: number) { this.engine?.scaleSelected(f); }
  recolor(hex: string) { this.engine?.colorSelected(hex); }
  replace(kind: FurnitureId) { this.engine?.replaceSelected(kind); }
  duplicate() { this.engine?.duplicateSelected(); }
  removePiece() { this.engine?.deleteSelected(); }
  deselect() { this.engine?.select(null); }
  undo() { this.engine?.undo(); }
  redo() { this.engine?.redo(); }
  paint(hex: string) { this.engine?.setWallColor(this.paintRoom(), hex); }
  floor(id: FloorId, swatch: string) { this.engine?.setFloor(this.paintRoom(), id, swatch); }

  resetDesign() {
    if (!confirm('Put the apartment back to how it was built? You can undo this.')) return;
    this.engine?.resetDesign();
  }

  private syncHistory() {
    this.canUndo.set(!!this.engine?.canUndo);
    this.canRedo.set(!!this.engine?.canRedo);
    const style = this.engine?.style;
    this.stylePreset.set(style?.preset ?? '');
    if (style) this.palette.set(style.palette);
    this.designTick.update((n) => n + 1);
  }

  private pending: ApartmentDesign | null = null;
  private onDesignChange(d: ApartmentDesign) {
    this.syncHistory();
    if (this.localSpec()) return;
    this.pending = d;
    this.saveState.set('saving');
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushSave(), 1200);
  }

  private flushSave() {
    const d = this.pending;
    this.pending = null;
    this.saveTimer = null;
    if (!d) return;
    this.api.saveDesign(this.id, d).subscribe({
      next: () => this.saveState.set('saved'),
      error: () => { this.saveState.set(''); this.toast.error('Could not save the design. Check your connection.'); },
    });
  }

  // ── saved versions (this browser) ──
  private get versionsKey() { return `homesketch.apartment.versions.${this.id}`; }

  private readVersions(): SavedVersion[] {
    try { return JSON.parse(localStorage.getItem(this.versionsKey) ?? '[]'); } catch { return []; }
  }

  saveVersion() {
    if (!this.engine) return;
    const name = this.versionName().trim() || `Version ${this.versions().length + 1}`;
    const list = [{ name, savedAt: new Date().toISOString(), design: this.engine.design() }, ...this.versions()].slice(0, 20);
    try {
      localStorage.setItem(this.versionsKey, JSON.stringify(list));
      this.versions.set(list);
      this.versionName.set('');
      this.toast.success(`Saved "${name}".`);
    } catch {
      this.toast.error('Browser storage is unavailable.');
    }
  }

  openVersion(v: SavedVersion) { this.engine?.loadDesign(v.design); this.time.set(this.engine?.time ?? 'day'); }

  deleteVersion(v: SavedVersion) {
    const list = this.versions().filter((x) => x !== v);
    this.versions.set(list);
    try { localStorage.setItem(this.versionsKey, JSON.stringify(list)); } catch { /* ignore */ }
  }

  exportDesign() {
    if (!this.engine) return;
    const blob = new Blob([JSON.stringify({ apartment: this.spec()?.name, version: 1, design: this.engine.design() }, null, 2)], { type: 'application/json' });
    this.give(blob, `${slug(this.spec()?.name ?? 'apartment')}.layout.json`);
  }

  // ── files ──
  downloadJson() {
    const spec = this.spec();
    if (!spec) return;
    this.give(new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' }), `${slug(spec.name)}.apartment.json`);
  }

  /** Opens either a layout export (design) or a whole apartment JSON (spec). */
  async loadJson(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j?.design && Array.isArray(j.design.furniture)) {
        this.engine?.loadDesign(j.design as ApartmentDesign);
        this.time.set(this.engine?.time ?? 'day');
        this.toast.success('Layout opened.');
        return;
      }
      const spec = j as ApartmentSpec;
      if (spec?.version !== 1 || !Array.isArray(spec.rooms) || !Array.isArray(spec.walls)) throw new Error('bad');
      this.localSpec.set(true);
      this.show(spec, null);
      this.toast.success('Apartment opened from file (not saved).');
    } catch {
      this.toast.error('That file is not a layout or apartment exported from here.');
    }
  }

  async rebuild() {
    if (this.rebuilding()) return;
    if (!confirm('Rebuild the apartment from the stored plan reading? Your furniture changes are kept only where rooms stay the same.')) return;
    this.rebuilding.set(true);
    try {
      const a = await firstValueFrom(this.api.rebuild(this.id));
      this.apt.set(a);
      this.localSpec.set(false);
      if (a.spec) this.show(a.spec, null);
      this.toast.success('Rebuilt from the stored plan reading.');
    } catch {
      this.toast.error('Rebuild failed.');
    } finally {
      this.rebuilding.set(false);
    }
  }

  screenshot() {
    const url = this.engine?.snapshotImage();
    if (!url) return;
    fetch(url).then((r) => r.blob()).then((b) => this.give(b, `${slug(this.spec()?.name ?? 'apartment')}.jpg`, 'Photo saved.'));
  }

  roomName(id: string | null): string {
    return this.spec()?.rooms.find((r) => r.id === id)?.name ?? '';
  }

  cm(m: number): number { return Math.round(m * 100); }

  goBack() {
    this.router.navigate(['/tabs/home-tour']);
  }

  /** Downloads the file on the website; in the phone app it opens the share sheet (closing it is not an error). */
  private async give(blob: Blob, name: string, saved?: string) {
    try {
      const how = await saveFile(blob, name);
      if (saved && how === 'saved') this.toast.success(saved);
    } catch (e) {
      if (!/cancel/i.test(String((e as Error)?.message ?? e))) this.toast.error('Could not save the file.');
    }
  }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'apartment';
