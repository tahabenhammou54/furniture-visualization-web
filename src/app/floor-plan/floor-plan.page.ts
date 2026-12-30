import { Component, ElementRef, HostListener, OnDestroy, ViewChild, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  addOutline, arrowBackOutline, arrowDownOutline, arrowRedoOutline, arrowUndoOutline, arrowUpOutline, cameraOutline, chatbubbleEllipsesOutline,
  checkmarkOutline, chevronDownOutline, chevronUpOutline, closeOutline, cloudDoneOutline, cloudUploadOutline, codeSlashOutline, colorPaletteOutline,
  copyOutline, createOutline, cubeOutline, documentOutline, downloadOutline, eyeOutline, folderOpenOutline, gitCommitOutline, gridOutline,
  helpCircleOutline, homeOutline, imageOutline, imagesOutline, layersOutline, lockClosedOutline, lockOpenOutline, micOutline, optionsOutline, printOutline, reorderFourOutline, refreshOutline,
  removeOutline, resizeOutline, saveOutline, scanOutline, searchOutline, sendOutline, settingsOutline, shapesOutline, shareSocialOutline,
  sparklesOutline, stopOutline, sunnyOutline, swapHorizontalOutline, swapVerticalOutline, textOutline, trashOutline,
} from 'ionicons/icons';
import { AuthService } from '../services/auth.service';
import { AuthModalService } from '../services/auth-modal.service';
import { ToastService } from '../services/toast.service';
import { I18nService } from '../services/i18n.service';
import { CopilotTurn, DEFAULT_SETTINGS, FloorPlanService, PlanDraft, PlanImportQuota, PlanImportState, PlanSettings, SavedPlan } from '../services/floor-plan.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { UpgradeNoteComponent } from '../components/upgrade-note/upgrade-note.component';
import { CAN_PRINT, saveFile } from '../home-tour/platform';
import {
  ITEM_COLORS, Plan, PlanFloor, PlanItem, PlanNote, PlanOpening, PlanRoom, PlanWall, Pt, ROOM_COLORS, UNIT_LABEL, Units, add, addCorner,
  attach, bbox, clampOpening, clockwise, dist, dot, edgeOf, flatMap, floorArea, fmtArea, fmtLen, fmtLenUnit, hitItem, inPoly, isPlan, itemCorners,
  keepOpenings, mirrorRoom, mul, nearestHost, newFloor, newPlan, openingCorners, openingFrame, parseLen, polyArea, pushEdge, removeCorner,
  repairPlan, resizeRoom, rotate, rotateRoom, roomShape, round1, safeColor, segDist, setEdgeLength, signedArea, snapCorner, snapEdge,
  snapItem, snapRoom, sub, uid,
} from './plan-model';
import { CATEGORIES, OPENING, OPENINGS, PlanTool, SYMBOL, SymbolCat, TILES, Tile } from './plan-symbols';
import { MONO_INK, PRINT_INK, RenderOpt, SCREEN_INK, floorBounds, renderFloor, sheetSvg } from './plan-render';
import { PAPERS, fileName, floorDxf, printSheet, svgToPng } from './plan-export';
import { examplePlan } from './plan-example';
import { planFromBrief, storeyFromBrief } from './plan-generate';
import { ApplyOutcome, applyOps, buildScene, newRefs, problemsOf } from './plan-copilot';
import { PlanReading, alignFloor, floorFromReading } from './plan-import';
import type { PlanStage, WallMode } from './plan-3d';

type Sel =
  | { t: 'room'; id: string }
  | { t: 'edge'; id: string; i: number }
  | { t: 'corner'; id: string; i: number }
  | { t: 'item'; id: string }
  | { t: 'opening'; id: string }
  | { t: 'wall'; id: string }
  | { t: 'note'; id: string }
  | { t: 'bg' };

type Drag =
  | { k: 'pan'; cx: number; cy: number; vx: number; vy: number }
  | { k: 'room'; id: string; p0: Pt; pts: Pt[]; riders: { o: { x: number; y: number; x2?: number; y2?: number }; x: number; y: number; x2?: number; y2?: number }[] }
  | { k: 'corner'; id: string; i: number }
  | { k: 'edge'; id: string; i: number; p0: Pt; pts: Pt[] }
  | { k: 'room-rot'; id: string; pts: Pt[]; c: Pt; a0: number }
  | { k: 'item'; id: string; dx: number; dy: number }
  | { k: 'item-size'; id: string; i: number; start: PlanItem }
  | { k: 'item-rot'; id: string }
  | { k: 'opening'; id: string }
  | { k: 'wall'; id: string; p0: Pt; a: Pt; b: Pt }
  | { k: 'wall-end'; id: string; end: 'a' | 'b'; fresh?: boolean }
  | { k: 'note'; id: string; p0: Pt; start: PlanNote }
  | { k: 'note-end'; id: string; end: 1 | 2; fresh?: boolean }
  | { k: 'bg'; p0: Pt; x: number; y: number }
  | { k: 'bg-size' };

interface Handle { x: number; y: number; kind: 'corner' | 'edge' | 'rotate' | 'size' | 'end'; i: number; on?: boolean }
interface Field { key: string; label: string; type: 'text' | 'len' | 'deg' | 'num' | 'check' | 'select' | 'area'; value: string | boolean; options?: { v: string; label: string }[]; hint?: string }
interface Act { id: string; icon: string; label: string; on?: boolean; danger?: boolean; off?: boolean }
type Dialog = 'edit' | 'project' | 'settings' | 'floors' | 'export' | 'plans' | 'help' | 'ai' | 'import' | null;
interface Thumb { box: string; paths: { k: string; d: string }[] }
/** The longest message the copilot takes: room for a whole home described storey by storey. */
const CHAT_MAX = 4000;
/**
 * One line of the chat with the copilot. An answer that changed the plan remembers the state it left (`after`),
 * so it can be undone from the chat while nothing else has changed since, and what it did in the model's own
 * words (`did`), so the next message can build on it.
 */
interface ChatMsg { who: 'me' | 'ai'; text: string; done?: number; failed?: number; after?: string; did?: string; undone?: boolean; error?: boolean }
/** The edits that reshape the plan: after them the whole drawing is put back in view. */
const RESHAPING = ['add_room', 'move_room', 'move_wall', 'remove_room', 'add_floor', 'remove_floor', 'show_floor'];

const LINE_TOOLS = ['dim', 'line', 'dashed', 'dotted', 'arrow'];

/**
 * Floor Plan Maker: draw a home to scale. Rooms, walls, doors, windows, stairs, furniture and notes on one or
 * more floors, with automatic dimensions and areas, a 3D view and PNG / SVG / PDF / DXF export. Drawing needs
 * no account (the plan is kept on the device); saving to the account does.
 */
@Component({
  selector: 'app-floor-plan',
  standalone: true,
  imports: [CommonModule, FormsModule, IonContent, IonIcon, TranslatePipe, UpgradeNoteComponent],
  templateUrl: './floor-plan.page.html',
  styleUrls: ['./floor-plan.page.scss'],
})
export class FloorPlanPage implements OnDestroy {
  @ViewChild('stage') private stageRef?: ElementRef<SVGSVGElement>;
  @ViewChild('stageBox') private boxRef?: ElementRef<HTMLElement>;
  @ViewChild('host3d') private host3d?: ElementRef<HTMLElement>;
  @ViewChild('bgFile') private bgFile?: ElementRef<HTMLInputElement>;
  @ViewChild('importFile') private importFile?: ElementRef<HTMLInputElement>;
  @ViewChild('chatLog') private chatLog?: ElementRef<HTMLElement>;
  @ViewChild('chatInput') private chatInput?: ElementRef<HTMLTextAreaElement>;

  readonly categories = CATEGORIES;
  readonly roomColors = ROOM_COLORS;
  readonly itemColors = ITEM_COLORS;
  readonly unitsList: Units[] = ['cm', 'm', 'mm', 'ft', 'in'];
  readonly unitLabel = UNIT_LABEL;
  readonly papers = Object.keys(PAPERS);
  readonly scales = [0, 20, 25, 50, 75, 100, 150, 200];
  readonly imageSizes = [1024, 1600, 2048, 3200, 4096];
  /** PDF export prints to PDF, which the phone app's web view cannot do. */
  readonly canPrint = CAN_PRINT;
  readonly canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';

  plan: Plan;
  readonly rev = signal(0);
  readonly floorIndex = signal(0);
  readonly sel = signal<Sel | null>(null);
  readonly view = signal({ x: -400, y: -300, k: 1 });
  readonly size = signal({ w: 800, h: 600 });
  readonly tool = signal<PlanTool | null>(null);
  /** corners of the room being drawn with the draw tool, and where the pointer is */
  readonly draft = signal<Pt[]>([]);
  readonly cursor = signal<Pt | null>(null);
  readonly dialog = signal<Dialog>(null);
  readonly mode = signal<'2d' | '3d'>('2d');
  readonly below = signal(true);
  /** 3D: how the walls are shown, so the rooms can be seen from outside the model (see WallMode). */
  readonly walls = signal<WallMode>('open');
  readonly wallModes: WallMode[] = ['open', 'cut', 'glass', 'full'];
  readonly sunset = signal(false);
  readonly finishes = signal(true);
  readonly names = signal(false);
  readonly category = signal<SymbolCat>('structure');
  readonly query = signal('');
  readonly libOpen = signal(false);
  readonly colorOpen = signal(false);
  readonly busy = signal<string | null>(null);
  // generate with AI
  readonly aiPrompt = signal('');
  readonly aiFurnish = signal(true);
  readonly aiLeft = signal<number | null>(null);
  readonly aiError = signal('');
  readonly aiExamples = ['fp.ai.ex1', 'fp.ai.ex2', 'fp.ai.ex5', 'fp.ai.ex3', 'fp.ai.ex4'];
  // import a plan from a picture
  readonly impFile = signal<File | null>(null);
  readonly impPreview = signal('');
  readonly impArea = signal('');
  readonly impKeep = signal(true);
  readonly impAs = signal<'new' | 'floor'>('new');
  readonly impError = signal('');
  readonly impQuota = signal<PlanImportQuota | null>(null);
  readonly impSeconds = signal(0);
  /** How long the reading has been running, as m:ss. */
  readonly impClock = computed(() => `${Math.floor(this.impSeconds() / 60)}:${String(this.impSeconds() % 60).padStart(2, '0')}`);
  /** The bar under the button: full at about three minutes, never quite there before the reading is. */
  readonly impProgress = computed(() => Math.min(96, Math.round((this.impSeconds() / 180) * 100)));
  private impRun = 0;
  private impTick: ReturnType<typeof setInterval> | null = null;
  private impPoll: ReturnType<typeof setTimeout> | null = null;
  // the copilot: a chat that changes the plan step by step
  readonly chatOpen = signal(false);
  readonly chat = signal<ChatMsg[]>([]);
  readonly chatText = signal('');
  readonly chatLeft = signal<number | null>(null);
  /** The longest message the copilot takes: room for a whole home described storey by storey. */
  readonly chatMax = CHAT_MAX;
  private refs = newRefs();
  /**
   * Speaking instead of typing uses the browser's own speech recognition, where it has one. Inside the phone
   * app there is none to rely on: the keyboard's dictation key does that job there.
   */
  private readonly speech: any = typeof window === 'undefined' || (window as any).Capacitor?.isNativePlatform?.() ? null : (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
  readonly canSpeak = !!this.speech;
  readonly hearing = signal(false);
  private recog: any = null;
  /** Listening goes on until the user stops it: the browser ends a session at a pause or after a while, and a new one starts. */
  private micWanted = false;
  private micStarted = 0;
  private micQuickEnds = 0;
  readonly planId = signal<string | null>(null);
  /** The plan left on this device last time: offered on the start screen, not opened by itself. */
  readonly resume = signal<PlanDraft | null>(null);
  readonly dirty = signal(false);
  readonly saved = signal<SavedPlan[] | null>(null);
  readonly settings = signal<PlanSettings>({ ...DEFAULT_SETTINGS });
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);
  readonly thumbs = new Map<string, Thumb>();

  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private last = '';
  private images = new Map<string, string>();
  private imageIds = new Map<string, string>();
  private drag: Drag | null = null;
  private dragMoved = false;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; mx: number; my: number; view: { x: number; y: number; k: number } } | null = null;
  private clip: { t: Sel['t']; data: string } | null = null;
  private stage3d: PlanStage | null = null;
  private observer: ResizeObserver | null = null;
  private draftTimer: ReturnType<typeof setTimeout> | null = null;
  private fitted = false;
  private numbers = 1;

  constructor(
    public auth: AuthService,
    private authModal: AuthModalService,
    private toast: ToastService,
    private i18n: I18nService,
    private store: FloorPlanService,
    private sanitizer: DomSanitizer,
    private router: Router,
  ) {
    addIcons({
      addOutline, arrowBackOutline, arrowDownOutline, arrowRedoOutline, arrowUndoOutline, arrowUpOutline, cameraOutline, chatbubbleEllipsesOutline,
      checkmarkOutline, chevronDownOutline, chevronUpOutline, closeOutline, cloudDoneOutline, cloudUploadOutline, codeSlashOutline, colorPaletteOutline,
      copyOutline, createOutline, cubeOutline, documentOutline, downloadOutline, eyeOutline, folderOpenOutline, gitCommitOutline, gridOutline,
      helpCircleOutline, homeOutline, imageOutline, imagesOutline, layersOutline, lockClosedOutline, lockOpenOutline, micOutline, optionsOutline, printOutline, reorderFourOutline, refreshOutline,
      removeOutline, resizeOutline, saveOutline, scanOutline, searchOutline, sendOutline, settingsOutline, shapesOutline, shareSocialOutline,
      sparklesOutline, stopOutline, sunnyOutline, swapHorizontalOutline, swapVerticalOutline, textOutline, trashOutline,
    });
    for (const t of TILES) {
      const [w, h] = t.box, [ox, oy] = t.origin ?? [0, 0], side = Math.max(w, h) * 1.16;
      this.thumbs.set(t.key, { box: `${ox - (side - w) / 2} ${oy - (side - h) / 2} ${side} ${side}`, paths: t.shapes.map((s) => ({ k: s[0], d: s.slice(1) })) });
    }
    this.settings.set(this.store.loadSettings());
    // every visit opens on an empty sheet; the last plan waits behind "Continue" on the start screen
    const draft = this.store.loadDraft();
    const kept = draft?.plan.floors.some((f) => f.rooms.length || f.items.length || f.walls.length || f.notes.length || f.bg);
    this.resume.set(kept ? draft : null);
    this.plan = newPlan(this.tr('fp.new_title'), this.tr('fp.floor_ground'));
    this.loadSaved();
    this.last = this.pack();
  }

  /** Back on the page: refresh the saved plans the start screen lists. */
  ionViewWillEnter(): void {
    if (this.empty()) this.loadSaved();
  }

  ionViewDidEnter(): void {
    const box = this.boxRef?.nativeElement;
    if (!box) return;
    if (!this.observer) {
      this.observer = new ResizeObserver(() => this.measure());
      this.observer.observe(box);
    }
    this.measure();
  }

  ngOnDestroy(): void {
    this.stopMic();
    this.impRun++;
    this.endImport();
    if (this.impPreview()) URL.revokeObjectURL(this.impPreview());
    this.observer?.disconnect();
    this.endDrag();
    this.stage3d?.dispose();
    if (this.draftTimer) { clearTimeout(this.draftTimer); this.saveDraft(); }
  }

  private measure(): void {
    const box = this.boxRef?.nativeElement;
    if (!box || !box.clientWidth) return;
    this.size.set({ w: box.clientWidth, h: box.clientHeight });
    if (!this.fitted) { this.fitted = true; this.fit(); }
  }

  tr(key: string): string { return this.i18n.t(key); }

  // ── the plan and its history ────────────────────────────────────────────────────────────────────────

  floor(): PlanFloor { return this.plan.floors[Math.min(this.floorIndex(), this.plan.floors.length - 1)]; }

  /** The plan as text for the undo history; pictures are kept aside so each step stays small. */
  private pack(): string {
    return JSON.stringify(this.plan, (k, v) => {
      if (k !== 'src' || typeof v !== 'string' || v.length < 200) return v;
      let id = this.imageIds.get(v);
      if (!id) { id = '@img' + this.imageIds.size; this.imageIds.set(v, id); this.images.set(id, v); }
      return id;
    });
  }

  private unpack(s: string): Plan {
    return JSON.parse(s, (k, v) => (k === 'src' && typeof v === 'string' && this.images.has(v) ? this.images.get(v) : v));
  }

  /** Call after every finished change: records an undo step and keeps the draft on the device. */
  private commit(): void {
    const now = this.pack();
    this.rev.update((v) => v + 1);
    if (now === this.last) return;
    this.undoStack.push(this.last);
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = [];
    this.last = now;
    this.dirty.set(true);
    this.resume.set(null); // the new work now takes the draft's place on the device
    this.syncHistory();
    this.queueDraft();
    if (this.mode() === '3d') this.refresh3d(true);
  }

  private syncHistory(): void {
    this.canUndo.set(this.undoStack.length > 0);
    this.canRedo.set(this.redoStack.length > 0);
  }

  private queueDraft(): void {
    if (this.draftTimer) clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => { this.draftTimer = null; this.saveDraft(); }, 500);
  }

  private saveDraft(): void {
    if (this.store.saveDraft({ id: this.planId(), plan: this.plan, dirty: this.dirty() })) return;
    // no room left on the device: keep the drawing and drop the pictures
    const light = JSON.parse(JSON.stringify(this.plan, (k, v) => (k === 'bg' ? undefined : v))) as Plan;
    this.store.saveDraft({ id: this.planId(), plan: light, dirty: this.dirty() });
  }

  private restore(s: string): void {
    this.plan = this.unpack(s);
    this.last = s;
    if (this.floorIndex() >= this.plan.floors.length) this.floorIndex.set(this.plan.floors.length - 1);
    if (!this.selObject()) this.sel.set(null);
    this.rev.update((v) => v + 1);
    this.dirty.set(true);
    this.syncHistory();
    this.queueDraft();
    if (this.mode() === '3d') this.refresh3d(true);
  }

  undo(): void {
    const s = this.undoStack.pop();
    if (s === undefined) return;
    this.redoStack.push(this.last);
    this.restore(s);
  }

  redo(): void {
    const s = this.redoStack.pop();
    if (s === undefined) return;
    this.undoStack.push(this.last);
    this.restore(s);
  }

  private load(plan: Plan, id: string | null, dirty = false): void {
    this.resume.set(null);
    this.plan = plan;
    // another plan on the sheet: the chat was about the one before
    this.chat.set([]);
    this.refs = newRefs();
    this.undoStack = [];
    this.redoStack = [];
    this.last = this.pack();
    this.floorIndex.set(0);
    this.sel.set(null);
    this.tool.set(null);
    this.draft.set([]);
    this.planId.set(id);
    this.dirty.set(dirty);
    this.syncHistory();
    this.rev.update((v) => v + 1);
    this.saveDraft();
    this.fit();
    if (this.mode() === '3d') this.refresh3d(false);
  }

  // ── what is drawn ───────────────────────────────────────────────────────────────────────────────────

  /** While the picture is selected it lies over the plan, so a plan read from it can be compared with it. */
  private readonly pictureOver = computed(() => this.sel()?.t === 'bg');

  private renderOpt(): RenderOpt {
    const s = this.settings(), i = this.floorIndex();
    return {
      units: s.units, dims: s.dims, labels: s.labels, names: s.names, items: s.items, notes: s.notes, font: s.font, ink: SCREEN_INK,
      ghost: s.ghost && i > 0 ? this.plan.floors[i - 1] : null, background: s.background, backgroundOver: this.pictureOver(),
    };
  }

  readonly markup = computed<SafeHtml>(() => {
    this.rev();
    // built only from numbers, validated colours and escaped text (see plan-render.ts)
    return this.sanitizer.bypassSecurityTrustHtml(renderFloor(this.plan, this.floor(), this.renderOpt()));
  });

  readonly viewBox = computed(() => {
    const v = this.view(), s = this.size();
    return `${v.x} ${v.y} ${s.w / v.k} ${s.h / v.k}`;
  });

  /** Grid squares get coarser as the drawing is zoomed out. */
  readonly gridStep = computed(() => (this.view().k > 0.9 ? [20, 100] : this.view().k > 0.22 ? [100, 500] : [500, 1000]));
  readonly empty = computed(() => { this.rev(); const f = this.floor(); return !f.rooms.length && !f.items.length && !f.walls.length && !f.notes.length && !f.bg; });
  readonly total = computed(() => { this.rev(); return fmtArea(floorArea(this.floor()), this.settings().units); });
  readonly roomCount = computed(() => { this.rev(); return this.floor().rooms.length; });
  readonly floors = computed(() => { this.rev(); return this.plan.floors.map((f, i) => ({ i, id: f.id, name: f.name, height: fmtLenUnit(f.height, this.settings().units), area: fmtArea(floorArea(f), this.settings().units) })); });

  readonly tiles = computed<Tile[]>(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return TILES.filter((t) => t.cat === this.category());
    return TILES.filter((t) => this.tr(t.name).toLowerCase().includes(q) || t.en.toLowerCase().includes(q));
  });

  /** A length in screen pixels, in plan centimetres. */
  px(n: number): number { return n / this.view().k; }

  private selObject(): PlanRoom | PlanItem | PlanOpening | PlanWall | PlanNote | PlanFloor['bg'] | null {
    const s = this.sel(), f = this.floor();
    if (!s) return null;
    switch (s.t) {
      case 'room': case 'edge': case 'corner': return f.rooms.find((r) => r.id === s.id) ?? null;
      case 'item': return f.items.find((i) => i.id === s.id) ?? null;
      case 'opening': return f.openings.find((o) => o.id === s.id) ?? null;
      case 'wall': return f.walls.find((w) => w.id === s.id) ?? null;
      case 'note': return f.notes.find((n) => n.id === s.id) ?? null;
      case 'bg': return f.bg ?? null;
    }
  }

  private selRoom(): PlanRoom | null {
    const s = this.sel();
    return s && (s.t === 'room' || s.t === 'edge' || s.t === 'corner') ? (this.floor().rooms.find((r) => r.id === s.id) ?? null) : null;
  }
  private selItem(): PlanItem | null { const s = this.sel(); return s?.t === 'item' ? (this.floor().items.find((i) => i.id === s.id) ?? null) : null; }
  private selOpening(): PlanOpening | null { const s = this.sel(); return s?.t === 'opening' ? (this.floor().openings.find((o) => o.id === s.id) ?? null) : null; }
  private selWall(): PlanWall | null { const s = this.sel(); return s?.t === 'wall' ? (this.floor().walls.find((w) => w.id === s.id) ?? null) : null; }
  private selNote(): PlanNote | null { const s = this.sel(); return s?.t === 'note' ? (this.floor().notes.find((n) => n.id === s.id) ?? null) : null; }

  /** The outline drawn around the selection. */
  readonly outline = computed<{ d: string; line?: boolean }[]>(() => {
    this.rev();
    const s = this.sel(), f = this.floor();
    if (!s) return [];
    const path = (pts: Pt[], close = true) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('') + (close ? 'z' : '');
    const room = this.selRoom();
    if (room) {
      const out = [{ d: path(room.pts) }];
      if (s.t === 'edge') { const e = edgeOf(room.pts, s.i); out.push({ d: path([e.a, e.b], false), line: true } as { d: string }); }
      return out;
    }
    const item = this.selItem();
    if (item) return [{ d: path(itemCorners(item)) }];
    const op = this.selOpening();
    if (op) { const fr = openingFrame(this.plan, f, op); return fr ? [{ d: path(openingCorners(fr, op.w)) }] : []; }
    const wall = this.selWall();
    if (wall) return [{ d: path([wall.a, wall.b], false), line: true }];
    const note = this.selNote();
    if (note) {
      if (note.kind === 'label' || note.kind === 'number') { const b = this.noteBox(note); return [{ d: path([{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }]) }]; }
      return [{ d: path([{ x: note.x, y: note.y }, { x: note.x2, y: note.y2 }], false), line: true }];
    }
    if (s.t === 'bg' && f.bg) { const b = f.bg; return [{ d: path([{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }]) }]; }
    return [];
  });

  readonly handles = computed<Handle[]>(() => {
    this.rev();
    const s = this.sel(), f = this.floor();
    if (!s || this.tool()) return [];
    const room = this.selRoom();
    if (room) {
      const out: Handle[] = [];
      if (!room.lockSize) {
        room.pts.forEach((p, i) => out.push({ x: p.x, y: p.y, kind: 'corner', i, on: s.t === 'corner' && s.i === i }));
        room.pts.forEach((_, i) => { const e = edgeOf(room.pts, i); if (e.len * this.view().k > 46) out.push({ x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2, kind: 'edge', i, on: s.t === 'edge' && s.i === i }); });
      }
      if (!room.lockPos) { const b = bbox(room.pts); out.push({ x: (b.x0 + b.x1) / 2, y: b.y1 + this.plan.wallThick + this.px(30), kind: 'rotate', i: 0 }); }
      return out;
    }
    const item = this.selItem();
    if (item) {
      const out: Handle[] = [];
      if (!item.lockSize) itemCorners(item).forEach((p, i) => out.push({ x: p.x, y: p.y, kind: 'size', i }));
      if (!item.lockPos) { const p = rotate({ x: item.x, y: item.y - item.d / 2 - this.px(26) }, { x: item.x, y: item.y }, item.rot); out.push({ x: p.x, y: p.y, kind: 'rotate', i: 0 }); }
      return out;
    }
    const wall = this.selWall();
    if (wall) return [{ x: wall.a.x, y: wall.a.y, kind: 'end', i: 0 }, { x: wall.b.x, y: wall.b.y, kind: 'end', i: 1 }];
    const note = this.selNote();
    if (note && note.kind !== 'label' && note.kind !== 'number') return [{ x: note.x, y: note.y, kind: 'end', i: 0 }, { x: note.x2, y: note.y2, kind: 'end', i: 1 }];
    if (s.t === 'bg' && f.bg) return [{ x: f.bg.x + f.bg.w, y: f.bg.y + f.bg.h, kind: 'size', i: 0 }];
    return [];
  });

  /** The room being drawn: its corners so far and the line to the pointer. */
  readonly draftPath = computed(() => {
    const pts = this.draft(), c = this.cursor();
    if (!pts.length) return '';
    return [...pts, ...(c ? [c] : [])].map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('');
  });
  readonly draftLength = computed(() => {
    const pts = this.draft(), c = this.cursor();
    if (!pts.length || !c) return null;
    const a = pts[pts.length - 1];
    return { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, text: fmtLenUnit(dist(a, c), this.settings().units) };
  });

  private noteBox(n: PlanNote): { x0: number; y0: number; x1: number; y1: number } {
    const size = (n.size ?? 18) * this.settings().font;
    if (n.kind === 'number') return { x0: n.x - size, y0: n.y - size, x1: n.x + size, y1: n.y + size };
    const lines = String(n.text ?? '').split('\n'), half = Math.max(size, Math.max(...lines.map((l) => l.length)) * size * 0.3);
    return { x0: n.x - half, y0: n.y - size * 0.75, x1: n.x + half, y1: n.y + (lines.length - 1) * size * 1.25 + size * 0.75 };
  }

  // ── the information bar: what is selected, with the numbers that can be typed ────────────────────────────

  readonly selTitle = computed(() => {
    this.rev();
    const s = this.sel();
    if (!s) return '';
    const room = this.selRoom();
    if (room) return s.t === 'edge' ? this.tr('fp.sel.wall') : s.t === 'corner' ? this.tr('fp.sel.corner') : (room.name || this.tr('fp.sel.room')) + ' · ' + fmtArea(polyArea(room.pts), this.settings().units);
    const item = this.selItem();
    if (item) return item.name || this.tr('fp.sym.' + item.sym);
    const op = this.selOpening();
    if (op) return this.tr('fp.sym.' + op.kind);
    if (s.t === 'wall') return this.tr('fp.sel.wall');
    const note = this.selNote();
    if (note) return this.tr('fp.sym.' + note.kind);
    return this.tr('fp.sym.background');
  });

  readonly fields = computed<Field[]>(() => this.buildFields(false));
  readonly formFields = computed<Field[]>(() => (this.dialog() === 'edit' ? this.buildFields(true) : []));

  private buildFields(full: boolean): Field[] {
    this.rev();
    const s = this.sel(), u = this.settings().units, L = (v: number) => fmtLenUnit(v, u);
    const F = (key: string, type: Field['type'], value: string | boolean, more: Partial<Field> = {}): Field => ({ key, label: this.tr('fp.f.' + key), type, value, ...more });
    if (!s) return [];
    const room = this.selRoom();
    if (room) {
      if (s.t === 'edge' && !full) return [F('length', 'len', L(edgeOf(room.pts, s.i).len))];
      if (s.t === 'corner' && !full) return [];
      const b = bbox(room.pts), out = [F('name', 'text', room.name), F('w', 'len', L(b.x1 - b.x0)), F('d', 'len', L(b.y1 - b.y0))];
      if (full) out.push(F('measure', 'check', !!room.measure), F('noTotal', 'check', !!room.noTotal), F('lockPos', 'check', !!room.lockPos), F('lockSize', 'check', !!room.lockSize), F('note', 'area', room.note ?? ''));
      return out;
    }
    const item = this.selItem();
    if (item) {
      const out = [F('w', 'len', L(item.w)), F('d', 'len', L(item.d)), F('rot', 'deg', String(Math.round(item.rot)))];
      if (full) out.unshift(F('name', 'text', item.name ?? '', { hint: this.tr('fp.sym.' + item.sym) }));
      if (full) out.push(F('h', 'len', L(item.h)), F('mirror', 'check', !!item.mirror), F('lockPos', 'check', !!item.lockPos), F('lockSize', 'check', !!item.lockSize), F('note', 'area', item.note ?? ''));
      return out;
    }
    const op = this.selOpening();
    if (op) {
      const out = [F('w', 'len', L(op.w)), F('h', 'len', L(op.h)), F('sill', 'len', L(op.sill))];
      if (full) {
        out.unshift(F('kind', 'select', op.kind, { options: OPENINGS.map((o) => ({ v: o.kind, label: this.tr('fp.sym.' + o.kind) })) }));
        out.push(F('flip', 'check', !!op.flip), F('out', 'check', !!op.out), F('note', 'area', op.note ?? ''));
      }
      return out;
    }
    const wall = this.selWall();
    if (wall) return [F('length', 'len', L(dist(wall.a, wall.b))), F('thick', 'len', L(wall.thick))];
    const note = this.selNote();
    if (note) {
      if (note.kind === 'label') return [F('text', full ? 'area' : 'text', note.text ?? ''), F('size', 'len', L(note.size ?? 18))];
      if (note.kind === 'number') return [F('text', 'text', note.text ?? ''), F('size', 'len', L(note.size ?? 18))];
      return [F('length', 'len', L(dist({ x: note.x, y: note.y }, { x: note.x2, y: note.y2 })))];
    }
    const bg = this.floor().bg;
    if (s.t === 'bg' && bg) return [F('w', 'len', L(bg.w), { hint: this.tr('fp.bg_hint') }), F('opacity', 'num', String(Math.round(bg.opacity * 100)))];
    return [];
  }

  setField(key: string, raw: string | boolean): void {
    const s = this.sel(), f = this.floor(), u = this.settings().units;
    if (!s) return;
    const len = (min: number, max: number): number | null => { const v = parseLen(String(raw), u); return v === null ? null : Math.min(max, Math.max(min, v)); };
    const text = String(raw).slice(0, 400), flag = raw === true;
    const room = this.selRoom(), item = this.selItem(), op = this.selOpening(), wall = this.selWall(), note = this.selNote();
    let v: number | null;
    if (room) {
      const b = bbox(room.pts);
      if (key === 'name') room.name = text.slice(0, 60);
      else if (key === 'note') room.note = text;
      else if (key === 'measure') room.measure = flag;
      else if (key === 'noTotal') room.noTotal = flag;
      else if (key === 'lockPos') room.lockPos = flag;
      else if (key === 'lockSize') room.lockSize = flag;
      else if (key === 'w' && (v = len(20, 20000)) !== null) keepOpenings(this.plan, f, room, () => resizeRoom(room, v!, b.y1 - b.y0), (p) => ({ x: b.x0 + ((p.x - b.x0) * v!) / (b.x1 - b.x0 || 1), y: p.y }));
      else if (key === 'd' && (v = len(20, 20000)) !== null) keepOpenings(this.plan, f, room, () => resizeRoom(room, b.x1 - b.x0, v!), (p) => ({ x: p.x, y: b.y0 + ((p.y - b.y0) * v!) / (b.y1 - b.y0 || 1) }));
      else if (key === 'length' && s.t === 'edge' && (v = len(5, 20000)) !== null) { setEdgeLength(room, s.i, v); f.openings.filter((o) => o.room === room.id).forEach((o) => clampOpening(this.plan, f, o)); }
    } else if (item) {
      if (key === 'name') item.name = text.slice(0, 60) || undefined;
      else if (key === 'note') item.note = text;
      else if (key === 'mirror') item.mirror = flag;
      else if (key === 'lockPos') item.lockPos = flag;
      else if (key === 'lockSize') item.lockSize = flag;
      else if (key === 'w' && (v = len(2, 5000)) !== null) item.w = v;
      else if (key === 'd' && (v = len(2, 5000)) !== null) item.d = v;
      else if (key === 'h' && (v = len(0, 1000)) !== null) item.h = v;
      else if (key === 'rot') { const a = parseFloat(String(raw)); if (isFinite(a)) item.rot = ((a % 360) + 360) % 360; }
    } else if (op) {
      if (key === 'note') op.note = text;
      else if (key === 'flip') op.flip = flag;
      else if (key === 'out') op.out = flag;
      else if (key === 'kind' && OPENING[text]) { const def = OPENING[text]; op.kind = def.kind; if ((def.sill > 0) !== (op.sill > 0)) { op.sill = def.sill; op.h = def.h; } }
      else if (key === 'w' && (v = len(20, 2000)) !== null) op.w = v;
      else if (key === 'h' && (v = len(10, 600)) !== null) op.h = v;
      else if (key === 'sill' && (v = len(0, 500)) !== null) op.sill = v;
      clampOpening(this.plan, f, op);
    } else if (wall) {
      if (key === 'thick' && (v = len(2, 100)) !== null) wall.thick = v;
      else if (key === 'length' && (v = len(5, 20000)) !== null) { const l = dist(wall.a, wall.b) || 1; wall.b = add(wall.a, mul(sub(wall.b, wall.a), v / l)); }
    } else if (note) {
      if (key === 'text') note.text = text;
      else if (key === 'size' && (v = len(4, 300)) !== null) note.size = v;
      else if (key === 'length' && (v = len(2, 20000)) !== null) { const a = { x: note.x, y: note.y }, l = dist(a, { x: note.x2, y: note.y2 }) || 1, b = add(a, mul(sub({ x: note.x2, y: note.y2 }, a), v / l)); note.x2 = b.x; note.y2 = b.y; }
    } else if (s.t === 'bg' && f.bg) {
      if (key === 'w' && (v = len(20, 50000)) !== null) { f.bg.h = (f.bg.h * v) / f.bg.w; f.bg.w = v; }
      else if (key === 'opacity') { const o = parseFloat(String(raw)); if (isFinite(o)) f.bg.opacity = Math.min(1, Math.max(0.05, o / 100)); }
    }
    this.commit();
  }

  fieldValue(ev: Event): string { return (ev.target as HTMLInputElement).value; }
  fieldChecked(ev: Event): boolean { return (ev.target as HTMLInputElement).checked; }

  // ── the action rail ─────────────────────────────────────────────────────────────────────────────────

  readonly actions = computed<Act[]>(() => {
    this.rev();
    const s = this.sel();
    const A = (id: string, icon: string, more: Partial<Act> = {}): Act => ({ id, icon, label: this.tr('fp.a.' + id), ...more });
    if (!s) return [A('copilot', 'chatbubble-ellipses-outline', { on: this.chatOpen() }), A('ai', 'sparkles-outline'), A('import', 'images-outline'), A('fit', 'scan-outline'), A('floors', 'layers-outline'), A('project', 'options-outline'), A('settings', 'settings-outline'), A('plans', 'folder-open-outline'), A('export', 'download-outline'), A('help', 'help-circle-outline')];
    const room = this.selRoom(), del = A('delete', 'trash-outline', { danger: true });
    if (room) {
      if (s.t === 'edge') return [A('corner', 'git-commit-outline'), A('room', 'shapes-outline'), A('measure', 'resize-outline', { on: !!room.measure })];
      if (s.t === 'corner') return [A('uncorner', 'trash-outline', { danger: true, off: room.pts.length <= 3 }), A('room', 'shapes-outline')];
      return [A('edit', 'create-outline'), A('clone', 'copy-outline'), A('mirror', 'swap-horizontal-outline'), A('rotate', 'refresh-outline'), A('measure', 'resize-outline', { on: !!room.measure }), A('color', 'color-palette-outline'),
        A('lockPos', room.lockPos ? 'lock-closed-outline' : 'lock-open-outline', { on: !!room.lockPos }), del];
    }
    const item = this.selItem();
    if (item) return [A('edit', 'create-outline'), A('clone', 'copy-outline'), A('mirror', 'swap-horizontal-outline'), A('rotate', 'refresh-outline'), A('color', 'color-palette-outline'), A('front', 'arrow-up-outline'), A('back', 'arrow-down-outline'),
      A('lockPos', item.lockPos ? 'lock-closed-outline' : 'lock-open-outline', { on: !!item.lockPos }), del];
    if (s.t === 'opening') return [A('edit', 'create-outline'), A('flip', 'swap-horizontal-outline'), A('side', 'swap-vertical-outline'), A('clone', 'copy-outline'), del];
    if (s.t === 'wall') return [A('clone', 'copy-outline'), del];
    if (s.t === 'note') return [A('edit', 'create-outline'), A('clone', 'copy-outline'), A('color', 'color-palette-outline'), del];
    return [A('lighter', 'remove-outline'), A('darker', 'add-outline'), del];
  });

  run(id: string): void {
    const f = this.floor(), s = this.sel(), room = this.selRoom(), item = this.selItem(), op = this.selOpening(), wall = this.selWall(), note = this.selNote();
    this.colorOpen.set(false);
    switch (id) {
      case 'fit': this.fit(); return;
      case 'floors': case 'project': case 'settings': case 'export': case 'help': this.dialog.set(id); return;
      case 'plans': this.openPlans(); return;
      case 'ai': this.openAi(); return;
      case 'import': this.openImport(); return;
      case 'copilot': this.toggleChat(); return;
      case 'edit': this.dialog.set('edit'); return;
      case 'color': this.colorOpen.set(true); return;
      case 'room': if (room) this.sel.set({ t: 'room', id: room.id }); return;
      case 'delete': this.remove(); return;
      case 'clone': this.clone(); return;
      case 'corner': if (room && s?.t === 'edge') { addCorner(this.plan, f, room, s.i); this.sel.set({ t: 'corner', id: room.id, i: s.i + 1 }); } break;
      case 'uncorner': if (room && s?.t === 'corner' && removeCorner(this.plan, f, room, s.i)) this.sel.set({ t: 'room', id: room.id }); break;
      case 'measure': if (room) room.measure = !room.measure; break;
      case 'lockPos': if (room) room.lockPos = !room.lockPos; else if (item) item.lockPos = !item.lockPos; break;
      case 'mirror': if (room) mirrorRoom(this.plan, f, room); else if (item) item.mirror = !item.mirror; break;
      case 'rotate':
        if (room) rotateRoom(room, 90);
        else if (item) item.rot = (item.rot + 90) % 360;
        break;
      case 'front': if (item) { f.items = f.items.filter((i) => i !== item); f.items.push(item); } break;
      case 'back': if (item) { f.items = f.items.filter((i) => i !== item); f.items.unshift(item); } break;
      case 'flip': if (op) op.flip = !op.flip; break;
      case 'side': if (op) op.out = !op.out; break;
      case 'lighter': if (f.bg) f.bg.opacity = Math.max(0.1, f.bg.opacity - 0.15); break;
      case 'darker': if (f.bg) f.bg.opacity = Math.min(1, f.bg.opacity + 0.15); break;
      default: return;
    }
    void wall; void note;
    this.commit();
  }

  /** Colours offered for the selection, and the one it has now. */
  readonly swatches = computed(() => (this.sel()?.t === 'room' ? ROOM_COLORS : ITEM_COLORS));
  readonly currentColor = computed(() => {
    this.rev();
    const room = this.selRoom(), item = this.selItem(), note = this.selNote();
    return room ? room.color : item ? (item.color ?? SYMBOL[item.sym]?.color ?? '#ffffff') : (note?.color ?? '');
  });

  setColor(c: string): void {
    const color = safeColor(c, '');
    const room = this.selRoom(), item = this.selItem(), note = this.selNote();
    if (!color) return;
    if (room) room.color = color; else if (item) item.color = color; else if (note) note.color = color;
    this.commit();
  }

  private remove(): void {
    const f = this.floor(), s = this.sel();
    if (!s) return;
    if (s.t === 'corner') { this.run('uncorner'); return; }
    if (s.t === 'room' || s.t === 'edge') { f.rooms = f.rooms.filter((r) => r.id !== s.id); f.openings = f.openings.filter((o) => o.room !== s.id); }
    else if (s.t === 'item') f.items = f.items.filter((i) => i.id !== s.id);
    else if (s.t === 'opening') f.openings = f.openings.filter((o) => o.id !== s.id);
    else if (s.t === 'wall') { f.walls = f.walls.filter((w) => w.id !== s.id); f.openings = f.openings.filter((o) => o.wall !== s.id); }
    else if (s.t === 'note') f.notes = f.notes.filter((n) => n.id !== s.id);
    else if (s.t === 'bg') delete f.bg;
    this.sel.set(null);
    this.commit();
  }

  private clone(by = 40): void {
    const f = this.floor(), s = this.sel();
    const room = this.selRoom(), item = this.selItem(), op = this.selOpening(), wall = this.selWall(), note = this.selNote();
    if (room && s?.t === 'room') {
      const b = bbox(room.pts), dx = b.x1 - b.x0 + this.plan.snap, copy: PlanRoom = { ...room, id: uid(), pts: room.pts.map((p) => ({ x: p.x + dx, y: p.y })) };
      f.rooms.push(copy);
      for (const o of f.openings.filter((x) => x.room === room.id)) f.openings.push({ ...o, id: uid(), room: copy.id });
      this.sel.set({ t: 'room', id: copy.id });
    } else if (item) {
      const copy = { ...item, id: uid(), x: item.x + by, y: item.y + by };
      f.items.push(copy);
      this.sel.set({ t: 'item', id: copy.id });
    } else if (op) {
      const fr = openingFrame(this.plan, f, op), copy = { ...op, id: uid(), t: op.t + (op.w + 20) / (fr?.len || 400) };
      if (copy.t > 1) copy.t = op.t - (op.w + 20) / (fr?.len || 400);
      f.openings.push(copy);
      clampOpening(this.plan, f, copy);
      this.sel.set({ t: 'opening', id: copy.id });
    } else if (wall) {
      const copy = { ...wall, id: uid(), a: { x: wall.a.x + by, y: wall.a.y + by }, b: { x: wall.b.x + by, y: wall.b.y + by } };
      f.walls.push(copy);
      this.sel.set({ t: 'wall', id: copy.id });
    } else if (note) {
      const copy = { ...note, id: uid(), x: note.x + by, y: note.y + by, x2: note.x2 + by, y2: note.y2 + by };
      if (copy.kind === 'number') copy.text = String(this.nextNumber());
      f.notes.push(copy);
      this.sel.set({ t: 'note', id: copy.id });
    } else return;
    this.commit();
  }

  private nextNumber(): number {
    const used = this.floor().notes.filter((n) => n.kind === 'number').map((n) => parseInt(n.text ?? '', 10)).filter((n) => isFinite(n));
    this.numbers = used.length ? Math.max(...used) + 1 : 1;
    return this.numbers;
  }

  // ── view ────────────────────────────────────────────────────────────────────────────────────────────

  fit(): void {
    const s = this.size(), set = this.settings();
    const b = floorBounds(this.plan, this.floor(), { dims: set.dims, font: set.font, background: set.background });
    const w = b.x1 - b.x0, h = b.y1 - b.y0, pad = 70;
    const k = Math.min(3, Math.max(0.04, Math.min((s.w - pad) / w, (s.h - pad) / h)));
    this.view.set({ k, x: (b.x0 + b.x1) / 2 - s.w / k / 2, y: (b.y0 + b.y1) / 2 - s.h / k / 2 });
  }

  zoom(factor: number, at?: { clientX: number; clientY: number }): void {
    const v = this.view(), s = this.size(), rect = this.stageRef?.nativeElement.getBoundingClientRect();
    const sx = at && rect ? at.clientX - rect.left : s.w / 2, sy = at && rect ? at.clientY - rect.top : s.h / 2;
    const k = Math.min(8, Math.max(0.03, v.k * factor));
    this.view.set({ k, x: v.x + sx / v.k - sx / k, y: v.y + sy / v.k - sy / k });
  }

  onWheel(ev: WheelEvent): void {
    ev.preventDefault();
    this.zoom(Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0016)), ev);
  }

  private world(ev: { clientX: number; clientY: number }): Pt {
    const r = this.stageRef!.nativeElement.getBoundingClientRect(), v = this.view();
    return { x: v.x + (ev.clientX - r.left) / v.k, y: v.y + (ev.clientY - r.top) / v.k };
  }

  private centre(): Pt {
    const v = this.view(), s = this.size();
    return this.snapPt({ x: v.x + s.w / v.k / 2, y: v.y + s.h / v.k / 2 });
  }

  private grid(): number { return this.settings().gridSnap > 0 ? this.settings().gridSnap : 0; }
  private snapN(v: number): number { const g = this.grid(); return g ? Math.round(v / g) * g : round1(v); }
  private snapPt(p: Pt): Pt { return { x: this.snapN(p.x), y: this.snapN(p.y) }; }

  // ── pointer: what is under it ───────────────────────────────────────────────────────────────────────

  private hit(p: Pt): { sel: Sel; drag: Drag | null } | null {
    const f = this.floor(), s = this.sel(), tol = this.px(8);
    // 1. the handles of what is already selected
    const h = this.handles().find((x) => dist(x, p) < this.px(12));
    if (h && s) {
      const room = this.selRoom(), item = this.selItem();
      if (room) {
        if (h.kind === 'corner') return { sel: { t: 'corner', id: room.id, i: h.i }, drag: { k: 'corner', id: room.id, i: h.i } };
        if (h.kind === 'edge') return { sel: { t: 'edge', id: room.id, i: h.i }, drag: { k: 'edge', id: room.id, i: h.i, p0: p, pts: room.pts.map((q) => ({ ...q })) } };
        const b = bbox(room.pts), c = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
        return { sel: { t: 'room', id: room.id }, drag: { k: 'room-rot', id: room.id, pts: room.pts.map((q) => ({ ...q })), c, a0: Math.atan2(p.y - c.y, p.x - c.x) } };
      }
      if (item) return { sel: s, drag: h.kind === 'size' ? { k: 'item-size', id: item.id, i: h.i, start: { ...item } } : { k: 'item-rot', id: item.id } };
      if (s.t === 'wall') return { sel: s, drag: { k: 'wall-end', id: s.id, end: h.i ? 'b' : 'a' } };
      if (s.t === 'note') return { sel: s, drag: { k: 'note-end', id: s.id, end: h.i ? 2 : 1 } };
      if (s.t === 'bg') return { sel: s, drag: { k: 'bg-size' } };
    }
    // 2. notes, then furniture, from the top down
    if (this.settings().notes) {
      for (let i = f.notes.length - 1; i >= 0; i--) {
        const n = f.notes[i];
        let on: boolean;
        if (n.kind === 'label' || n.kind === 'number') { const b = this.noteBox(n); on = p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1; }
        else on = segDist(p, { x: n.x, y: n.y }, { x: n.x2, y: n.y2 }).d < tol;
        if (on) return { sel: { t: 'note', id: n.id }, drag: { k: 'note', id: n.id, p0: p, start: { ...n } } };
      }
    }
    const items = this.settings().items ? f.items : [];
    const pick = (under: boolean): { sel: Sel; drag: Drag | null } | null => {
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        if (!!SYMBOL[it.sym]?.under !== under || !hitItem(it, p, Math.min(it.w, it.d) < 30 ? tol : 0)) continue;
        return { sel: { t: 'item', id: it.id }, drag: it.lockPos ? null : { k: 'item', id: it.id, dx: p.x - it.x, dy: p.y - it.y } };
      }
      return null;
    };
    const top = pick(false);
    if (top) return top;
    // 3. doors and windows, hand-drawn walls, then the walls of rooms
    for (let i = f.openings.length - 1; i >= 0; i--) {
      const o = f.openings[i], fr = openingFrame(this.plan, f, o);
      if (!fr) continue;
      const along = dot(sub(p, fr.c), fr.u), through = dot(sub(p, fr.c), fr.n);
      if (Math.abs(along) <= o.w / 2 + tol / 2 && through >= -tol && through <= fr.th + tol) return { sel: { t: 'opening', id: o.id }, drag: { k: 'opening', id: o.id } };
    }
    for (let i = f.walls.length - 1; i >= 0; i--) {
      const w = f.walls[i];
      if (segDist(p, w.a, w.b).d < w.thick / 2 + tol / 2) return { sel: { t: 'wall', id: w.id }, drag: { k: 'wall', id: w.id, p0: p, a: { ...w.a }, b: { ...w.b } } };
    }
    for (let r = f.rooms.length - 1; r >= 0; r--) {
      const room = f.rooms[r];
      for (let i = 0; i < room.pts.length; i++) {
        const e = edgeOf(room.pts, i), along = dot(sub(p, e.a), e.u), through = dot(sub(p, e.a), e.n);
        if (along < 0 || along > e.len || through < -tol * 0.6 || through > this.plan.wallThick) continue;
        return { sel: { t: 'edge', id: room.id, i }, drag: room.lockSize ? null : { k: 'edge', id: room.id, i, p0: p, pts: room.pts.map((q) => ({ ...q })) } };
      }
    }
    // 4. rugs and lawns, then the rooms themselves
    const low = pick(true);
    if (low && f.rooms.some((room) => inPoly(p, room.pts))) return low;
    for (let r = f.rooms.length - 1; r >= 0; r--) {
      const room = f.rooms[r];
      if (!inPoly(p, room.pts)) continue;
      return { sel: { t: 'room', id: room.id }, drag: room.lockPos ? null : this.roomDrag(room, p) };
    }
    if (low) return low;
    if (s?.t === 'bg' && f.bg && p.x >= f.bg.x && p.x <= f.bg.x + f.bg.w && p.y >= f.bg.y && p.y <= f.bg.y + f.bg.h) return { sel: s, drag: { k: 'bg', p0: p, x: f.bg.x, y: f.bg.y } };
    return null;
  }

  /** A room takes the furniture and the notes standing in it along when it is moved. */
  private roomDrag(room: PlanRoom, p: Pt): Drag {
    const f = this.floor();
    const riders = [
      ...f.items.filter((i) => !i.lockPos && inPoly({ x: i.x, y: i.y }, room.pts)),
      ...f.notes.filter((n) => inPoly({ x: n.x, y: n.y }, room.pts)),
      ...flatMap(f.walls.filter((w) => inPoly(w.a, room.pts) && inPoly(w.b, room.pts)), (w) => [w.a, w.b]),
    ].map((o) => ({ o, x: o.x, y: o.y, x2: (o as PlanNote).x2, y2: (o as PlanNote).y2 }));
    return { k: 'room', id: room.id, p0: p, pts: room.pts.map((q) => ({ ...q })), riders };
  }

  // ── pointer: down, move, up ─────────────────────────────────────────────────────────────────────────

  onDown(ev: PointerEvent): void {
    if (this.mode() !== '2d') return;
    this.colorOpen.set(false);
    this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (this.pointers.size === 2) { this.startPinch(); return; }
    if (this.pointers.size > 2) return;
    const p = this.world(ev), tool = this.tool();
    if (ev.button === 1 || ev.button === 2) { this.begin({ k: 'pan', cx: ev.clientX, cy: ev.clientY, vx: this.view().x, vy: this.view().y }); return; }
    if (tool === 'draw-room') { this.drawPoint(p); this.listen(); return; }
    if (tool) { this.toolDown(tool, p); return; }
    const h = this.hit(p);
    if (!h) {
      this.sel.set(null);
      this.begin({ k: 'pan', cx: ev.clientX, cy: ev.clientY, vx: this.view().x, vy: this.view().y });
      return;
    }
    this.sel.set(h.sel);
    if (h.drag) this.begin(h.drag); else this.listen();
  }

  onDouble(ev: MouseEvent): void {
    if (this.tool() === 'draw-room') { this.finishRoom(); return; }
    if (this.tool()) return;
    const h = this.hit(this.world(ev));
    if (!h || h.sel.t === 'bg' || h.sel.t === 'wall') return;
    this.sel.set(h.sel.t === 'edge' || h.sel.t === 'corner' ? { t: 'room', id: h.sel.id } : h.sel);
    this.dialog.set('edit');
  }

  /** While a room is being drawn, the line follows the pointer. */
  onHover(ev: PointerEvent): void {
    if (this.tool() !== 'draw-room' || !this.draft().length || this.drag) return;
    this.cursor.set(this.drawSnap(this.world(ev)));
  }

  private begin(d: Drag): void {
    this.drag = d;
    this.dragMoved = false;
    this.listen();
  }

  private listening = false;
  private readonly moveFn = (ev: PointerEvent) => this.onMove(ev);
  private readonly upFn = (ev: PointerEvent) => this.onUp(ev);

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('pointermove', this.moveFn);
    window.addEventListener('pointerup', this.upFn);
    window.addEventListener('pointercancel', this.upFn);
  }

  private endDrag(): void {
    this.drag = null;
    this.pinch = null;
    this.pointers.clear();
    if (!this.listening) return;
    this.listening = false;
    window.removeEventListener('pointermove', this.moveFn);
    window.removeEventListener('pointerup', this.upFn);
    window.removeEventListener('pointercancel', this.upFn);
  }

  private startPinch(): void {
    // a second finger turns whatever the first one started into a zoom
    if (this.drag && this.drag.k !== 'pan' && this.dragMoved) this.restoreQuiet();
    this.drag = null;
    const [a, b] = [...this.pointers.values()];
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, view: { ...this.view() } };
    this.listen();
  }

  /** Puts the plan back to the last recorded step without touching the history (an abandoned drag). */
  private restoreQuiet(): void {
    this.plan = this.unpack(this.last);
    this.rev.update((v) => v + 1);
  }

  private onMove(ev: PointerEvent): void {
    if (this.pointers.has(ev.pointerId)) this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()], rect = this.stageRef!.nativeElement.getBoundingClientRect(), v0 = this.pinch.view;
      const k = Math.min(8, Math.max(0.03, (v0.k * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.d));
      const mx = (a.x + b.x) / 2 - rect.left, my = (a.y + b.y) / 2 - rect.top, wx = v0.x + (this.pinch.mx - rect.left) / v0.k, wy = v0.y + (this.pinch.my - rect.top) / v0.k;
      this.view.set({ k, x: wx - mx / k, y: wy - my / k });
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (d.k === 'pan') {
      const v = this.view();
      if (Math.hypot(ev.clientX - d.cx, ev.clientY - d.cy) > 3) this.dragMoved = true;
      this.view.set({ k: v.k, x: d.vx - (ev.clientX - d.cx) / v.k, y: d.vy - (ev.clientY - d.cy) / v.k });
      return;
    }
    const p = this.world(ev), f = this.floor(), set = this.settings(), tol = this.px(9);
    this.dragMoved = true;
    switch (d.k) {
      case 'room': {
        const room = f.rooms.find((r) => r.id === d.id);
        if (!room) break;
        let dx = this.snapN(p.x - d.p0.x), dy = this.snapN(p.y - d.p0.y);
        room.pts = d.pts.map((q) => ({ x: q.x + dx, y: q.y + dy }));
        if (set.objectSnap) { const fix = snapRoom(this.plan, f, room, tol); dx += fix.x; dy += fix.y; room.pts = d.pts.map((q) => ({ x: round1(q.x + dx), y: round1(q.y + dy) })); }
        for (const r of d.riders) { r.o.x = r.x + dx; r.o.y = r.y + dy; if (r.x2 !== undefined && r.y2 !== undefined) { r.o.x2 = r.x2 + dx; r.o.y2 = r.y2 + dy; } }
        break;
      }
      case 'corner': {
        const room = f.rooms.find((r) => r.id === d.id);
        if (room) { room.pts[d.i] = snapCorner(room, d.i, p, set.objectSnap ? tol : 0, this.grid()); this.reclamp(room); }
        break;
      }
      case 'edge': {
        const room = f.rooms.find((r) => r.id === d.id);
        if (!room) break;
        room.pts = d.pts.map((q) => ({ ...q }));
        const e = edgeOf(room.pts, d.i);
        pushEdge(room, d.i, this.snapN(dot(sub(p, d.p0), e.n)));
        if (set.objectSnap) { const more = snapEdge(this.plan, f, room, d.i, tol); if (more) pushEdge(room, d.i, more); }
        this.reclamp(room);
        break;
      }
      case 'room-rot': {
        const room = f.rooms.find((r) => r.id === d.id);
        if (!room) break;
        let deg = ((Math.atan2(p.y - d.c.y, p.x - d.c.x) - d.a0) * 180) / Math.PI;
        deg = Math.abs(deg - Math.round(deg / 15) * 15) < 4 ? Math.round(deg / 15) * 15 : Math.round(deg);
        room.pts = d.pts.map((q) => { const r = rotate(q, d.c, deg); return { x: round1(r.x), y: round1(r.y) }; });
        break;
      }
      case 'item': {
        const item = f.items.find((i) => i.id === d.id);
        if (!item) break;
        item.x = this.snapN(p.x - d.dx); item.y = this.snapN(p.y - d.dy);
        if (set.objectSnap && !SYMBOL[item.sym]?.under) { const fix = snapItem(f, item, tol); item.x = round1(item.x + fix.x); item.y = round1(item.y + fix.y); }
        break;
      }
      case 'item-size': {
        const item = f.items.find((i) => i.id === d.id);
        if (!item) break;
        const corners = itemCorners(d.start), fixed = corners[(d.i + 2) % 4], v = rotate(p, fixed, -d.start.rot);
        const w = Math.max(4, this.snapN(Math.abs(v.x - fixed.x))), dd = Math.max(4, this.snapN(Math.abs(v.y - fixed.y)));
        const sign = [[-1, -1], [1, -1], [1, 1], [-1, 1]][d.i];
        const c = rotate({ x: fixed.x + (sign[0] * w) / 2, y: fixed.y + (sign[1] * dd) / 2 }, fixed, d.start.rot);
        item.w = w; item.d = dd; item.x = round1(c.x); item.y = round1(c.y);
        break;
      }
      case 'item-rot': {
        const item = f.items.find((i) => i.id === d.id);
        if (!item) break;
        let deg = (Math.atan2(p.y - item.y, p.x - item.x) * 180) / Math.PI + 90;
        deg = Math.abs(deg - Math.round(deg / 15) * 15) < 5 ? Math.round(deg / 15) * 15 : Math.round(deg);
        item.rot = ((deg % 360) + 360) % 360;
        break;
      }
      case 'opening': {
        const o = f.openings.find((x) => x.id === d.id), host = nearestHost(this.plan, f, p, Math.max(80, this.px(60)));
        if (o && host) {
          attach(this.plan, f, o, host);
          // snap the middle of the opening to round positions along the wall
          const fr = openingFrame(this.plan, f, o), g = this.grid();
          if (fr && g) { o.t = (Math.round((o.t * fr.len) / g) * g) / fr.len; clampOpening(this.plan, f, o); }
        }
        break;
      }
      case 'wall': {
        const w = f.walls.find((x) => x.id === d.id);
        if (w) { const dx = this.snapN(p.x - d.p0.x), dy = this.snapN(p.y - d.p0.y); w.a = { x: d.a.x + dx, y: d.a.y + dy }; w.b = { x: d.b.x + dx, y: d.b.y + dy }; }
        break;
      }
      case 'wall-end': {
        const w = f.walls.find((x) => x.id === d.id);
        if (w) w[d.end] = this.straight(d.end === 'a' ? w.b : w.a, p);
        break;
      }
      case 'note': {
        const n = f.notes.find((x) => x.id === d.id);
        if (n) { const dx = this.snapN(p.x - d.p0.x), dy = this.snapN(p.y - d.p0.y); n.x = d.start.x + dx; n.y = d.start.y + dy; n.x2 = d.start.x2 + dx; n.y2 = d.start.y2 + dy; }
        break;
      }
      case 'note-end': {
        const n = f.notes.find((x) => x.id === d.id);
        if (!n) break;
        if (d.end === 1) { const q = this.straight({ x: n.x2, y: n.y2 }, p); n.x = q.x; n.y = q.y; } else { const q = this.straight({ x: n.x, y: n.y }, p); n.x2 = q.x; n.y2 = q.y; }
        break;
      }
      case 'bg': if (f.bg) { f.bg.x = d.x + p.x - d.p0.x; f.bg.y = d.y + p.y - d.p0.y; } break;
      case 'bg-size': if (f.bg) { const w = Math.max(40, p.x - f.bg.x); f.bg.h = (f.bg.h * w) / f.bg.w; f.bg.w = w; } break;
    }
    this.rev.update((v) => v + 1);
  }

  private reclamp(room: PlanRoom): void {
    const f = this.floor();
    for (const o of f.openings) if (o.room === room.id) clampOpening(this.plan, f, o);
  }

  /** A point for the far end of a line: on the grid, and level or upright when it is nearly so. */
  private straight(from: Pt, p: Pt): Pt {
    const q = this.snapPt(p), tol = this.px(9);
    if (Math.abs(q.x - from.x) < tol) q.x = from.x;
    if (Math.abs(q.y - from.y) < tol) q.y = from.y;
    return q;
  }

  private onUp(ev: PointerEvent): void {
    this.pointers.delete(ev.pointerId);
    if (this.pinch) { if (this.pointers.size < 2) { this.pinch = null; if (!this.pointers.size) this.endDrag(); } return; }
    const d = this.drag, f = this.floor();
    if (d && this.dragMoved && d.k !== 'pan') {
      if (d.k === 'corner' || d.k === 'edge' || d.k === 'room-rot') {
        const room = f.rooms.find((r) => r.id === d.id);
        // a corner dragged across the room turns the outline inside out: put it the right way round again
        if (room && signedArea(room.pts) < 0) { keepOpenings(this.plan, f, room, () => { room.pts = clockwise(room.pts); }); this.sel.set({ t: 'room', id: room.id }); }
      }
      if (d.k === 'wall-end' && d.fresh) { const w = f.walls.find((x) => x.id === d.id); if (w && dist(w.a, w.b) < 10) { f.walls = f.walls.filter((x) => x !== w); this.sel.set(null); } }
      if (d.k === 'note-end' && d.fresh) { const n = f.notes.find((x) => x.id === d.id); if (n && dist({ x: n.x, y: n.y }, { x: n.x2, y: n.y2 }) < 6) { f.notes = f.notes.filter((x) => x !== n); this.sel.set(null); } }
      this.commit();
    } else if (d && !this.dragMoved && (d.k === 'wall-end' || d.k === 'note-end') && d.fresh) {
      // a click without a drag leaves nothing behind
      this.restoreQuiet();
      this.sel.set(null);
    }
    if (this.tool() !== 'draw-room' || !this.pointers.size) this.endDrag();
  }

  // ── tools: drawing rooms, walls, lines and labels ───────────────────────────────────────────────────────

  setTool(t: PlanTool | null): void {
    this.draft.set([]);
    this.cursor.set(null);
    if (t === 'background') { this.tool.set(null); this.bgFile?.nativeElement.click(); return; }
    this.tool.set(t);
    if (t) { this.sel.set(null); this.libOpen.set(false); }
  }

  private drawSnap(p: Pt): Pt {
    const pts = this.draft(), q = this.snapPt(p), tol = this.px(9);
    if (!pts.length) return q;
    for (const o of [pts[pts.length - 1], pts[0]]) {
      if (Math.abs(q.x - o.x) < tol) q.x = o.x;
      if (Math.abs(q.y - o.y) < tol) q.y = o.y;
    }
    return q;
  }

  private drawPoint(p: Pt): void {
    const pts = this.draft(), q = this.drawSnap(p);
    if (pts.length >= 3 && dist(q, pts[0]) < this.px(14)) { this.finishRoom(); return; }
    if (pts.length && dist(q, pts[pts.length - 1]) < 2) return;
    this.draft.set([...pts, q]);
    this.cursor.set(q);
  }

  finishRoom(): void {
    const pts = this.draft().filter((p, i, all) => !i || dist(p, all[i - 1]) > 2);
    this.draft.set([]);
    this.cursor.set(null);
    this.tool.set(null);
    if (pts.length < 3 || polyArea(pts) < 400) { if (pts.length) this.toast.error(this.tr('fp.t.room_small')); return; }
    const room: PlanRoom = { id: uid(), name: '', color: ROOM_COLORS[this.floor().rooms.length % 4], pts: clockwise(pts) };
    this.floor().rooms.push(room);
    this.sel.set({ t: 'room', id: room.id });
    this.commit();
  }

  private toolDown(tool: PlanTool, p: Pt): void {
    const f = this.floor(), q = this.snapPt(p);
    if (tool === 'draw-wall') {
      const w: PlanWall = { id: uid(), a: q, b: { ...q }, thick: this.plan.snap };
      f.walls.push(w);
      this.sel.set({ t: 'wall', id: w.id });
      this.begin({ k: 'wall-end', id: w.id, end: 'b', fresh: true });
      return;
    }
    if (tool === 'label' || tool === 'number') {
      const n: PlanNote = { id: uid(), kind: tool, x: q.x, y: q.y, x2: q.x, y2: q.y, text: tool === 'label' ? this.tr('fp.label_text') : String(this.nextNumber()), size: tool === 'label' ? 18 : 14 };
      f.notes.push(n);
      this.sel.set({ t: 'note', id: n.id });
      this.commit();
      if (tool === 'label') { this.tool.set(null); this.dialog.set('edit'); }
      return;
    }
    if (LINE_TOOLS.includes(tool)) {
      const n: PlanNote = { id: uid(), kind: tool as PlanNote['kind'], x: q.x, y: q.y, x2: q.x, y2: q.y };
      f.notes.push(n);
      this.sel.set({ t: 'note', id: n.id });
      this.tool.set(null);
      this.begin({ k: 'note-end', id: n.id, end: 2, fresh: true });
    }
  }

  // ── the library ─────────────────────────────────────────────────────────────────────────────────────

  /** Pressing a tile: a click adds the piece in the middle of the view, a mouse drag carries it onto the plan. */
  tileDown(ev: PointerEvent, t: Tile): void {
    if (ev.pointerType === 'touch' || ev.button !== 0 || t.tool || this.mode() !== '2d') return;
    ev.preventDefault();
    const sx = ev.clientX, sy = ev.clientY;
    const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); };
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - sx, e.clientY - sy) < 8) return;
      const rect = this.stageRef?.nativeElement.getBoundingClientRect();
      if (!rect || e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
      const p = this.world(e);
      if (t.opening && !nearestHost(this.plan, this.floor(), p, 140)) return;
      stop();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.place(t, p, true);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  }

  tileClick(t: Tile): void {
    if (this.mode() !== '2d') this.set3d(false);
    if (t.tool) { this.setTool(this.tool() === t.tool ? null : t.tool); return; }
    this.setTool(null);
    this.place(t, this.centre(), false);
    this.libOpen.set(false);
  }

  private place(t: Tile, p: Pt, dragging: boolean): void {
    const f = this.floor();
    if (t.room) {
      const c = this.snapPt(p), room: PlanRoom = { id: uid(), name: '', color: ROOM_COLORS[f.rooms.length % 4], pts: roomShape(t.room, c) };
      // a click drops the new room beside the others, not on top of them
      if (!dragging && f.rooms.length) {
        const all = bbox(flatMap(f.rooms, (r) => r.pts)), b = bbox(room.pts), dx = all.x1 + this.plan.snap - b.x0, dy = all.y0 - b.y0;
        room.pts = room.pts.map((q) => ({ x: q.x + dx, y: q.y + dy }));
      }
      f.rooms.push(room);
      this.sel.set({ t: 'room', id: room.id });
      if (dragging) this.begin({ k: 'room', id: room.id, p0: p, pts: room.pts.map((q) => ({ ...q })), riders: [] });
      else { this.commit(); this.fit(); }
      this.dragMoved = dragging;
      return;
    }
    if (t.opening) {
      const def = OPENING[t.opening], s = this.sel();
      let host = dragging ? nearestHost(this.plan, f, p, 140) : null;
      if (!host && s?.t === 'edge') host = { room: s.id, edge: s.i, t: 0.5, d: 0 };
      if (!host && s?.t === 'wall') host = { wall: s.id, t: 0.5, d: 0 };
      if (!host && s?.t === 'room') {
        const room = this.selRoom()!;
        let best = 0;
        room.pts.forEach((_, i) => { if (edgeOf(room.pts, i).len > edgeOf(room.pts, best).len) best = i; });
        host = { room: room.id, edge: best, t: 0.5, d: 0 };
      }
      if (!host) host = nearestHost(this.plan, f, p, 1e7);
      if (!host) { this.toast.error(this.tr('fp.t.need_wall')); return; }
      const o: PlanOpening = { id: uid(), kind: def.kind, t: host.t, w: def.w, h: def.h, sill: def.sill };
      f.openings.push(o);
      attach(this.plan, f, o, host);
      const fr = openingFrame(this.plan, f, o);
      if (fr && fr.len < o.w + 10) { o.w = Math.max(30, fr.len - 20); clampOpening(this.plan, f, o); }
      this.sel.set({ t: 'opening', id: o.id });
      if (dragging) this.begin({ k: 'opening', id: o.id }); else this.commit();
      this.dragMoved = dragging;
      return;
    }
    const sym = t.sym ? SYMBOL[t.sym] : null;
    if (!sym) return;
    const c = this.snapPt(p), item: PlanItem = { id: uid(), sym: sym.id, x: c.x, y: c.y, w: sym.w, d: sym.d, h: sym.h, rot: 0 };
    f.items.push(item);
    this.sel.set({ t: 'item', id: item.id });
    if (dragging) this.begin({ k: 'item', id: item.id, dx: 0, dy: 0 }); else this.commit();
    this.dragMoved = dragging;
  }

  thumb(t: Tile): Thumb { return this.thumbs.get(t.key)!; }

  /** The shortcuts on an empty sheet. */
  quick(key: string): void {
    const t = TILES.find((x) => x.key === key);
    if (t) this.tileClick(t);
  }

  // ── picture to trace ────────────────────────────────────────────────────────────────────────────────

  onBackground(ev: Event): void {
    const input = ev.target as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const c = this.centre(), w = 1000, h = (w * canvas.height) / canvas.width;
      this.floor().bg = { src: canvas.toDataURL('image/jpeg', 0.82), x: c.x - w / 2, y: c.y - h / 2, w, h, opacity: 0.55 };
      this.settings.update((s) => ({ ...s, background: true }));
      this.sel.set({ t: 'bg' });
      this.commit();
      this.fit();
      this.toast.success(this.tr('fp.t.bg_added'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); this.toast.error(this.tr('fp.t.bg_failed')); };
    img.src = url;
  }

  selectBackground(): void { if (this.floor().bg) { this.setTool(null); this.sel.set({ t: 'bg' }); } }

  // ── floors ──────────────────────────────────────────────────────────────────────────────────────────

  pickFloor(i: number): void {
    this.floorIndex.set(Math.min(this.plan.floors.length - 1, Math.max(0, i)));
    this.sel.set(null);
    this.setTool(null);
    this.rev.update((v) => v + 1);
    this.fit();
    if (this.mode() === '3d') this.refresh3d(false);
  }

  onFloorSelect(ev: Event): void { this.pickFloor(parseInt((ev.target as HTMLSelectElement).value, 10)); }

  addFloor(): void {
    const top = this.plan.floors[this.plan.floors.length - 1];
    this.plan.floors.push(newFloor(`${this.tr('fp.floor')} ${this.plan.floors.length}`, top?.height ?? 270));
    this.commit();
    this.pickFloor(this.plan.floors.length - 1);
  }

  cloneFloor(i: number): void {
    const src = this.plan.floors[i], copy = JSON.parse(JSON.stringify(src)) as PlanFloor, ids = new Map<string, string>();
    copy.id = uid();
    copy.name = `${src.name} (${this.tr('fp.copy')})`;
    for (const r of copy.rooms) { const id = uid(); ids.set(r.id, id); r.id = id; }
    for (const w of copy.walls) { const id = uid(); ids.set(w.id, id); w.id = id; }
    for (const o of copy.openings) { o.id = uid(); if (o.room) o.room = ids.get(o.room); if (o.wall) o.wall = ids.get(o.wall); }
    for (const it of copy.items) it.id = uid();
    for (const n of copy.notes) n.id = uid();
    this.plan.floors.splice(i + 1, 0, copy);
    this.commit();
    this.pickFloor(i + 1);
  }

  moveFloor(i: number, by: number): void {
    const j = i + by;
    if (j < 0 || j >= this.plan.floors.length) return;
    const current = this.floor();
    [this.plan.floors[i], this.plan.floors[j]] = [this.plan.floors[j], this.plan.floors[i]];
    this.floorIndex.set(this.plan.floors.indexOf(current));
    this.commit();
  }

  deleteFloor(i: number): void {
    if (this.plan.floors.length < 2) return;
    const f = this.plan.floors[i];
    if ((f.rooms.length || f.items.length) && !confirm(this.tr('fp.confirm_floor'))) return;
    this.plan.floors.splice(i, 1);
    this.commit();
    this.pickFloor(Math.min(this.floorIndex(), this.plan.floors.length - 1));
  }

  renameFloor(i: number, ev: Event): void { this.plan.floors[i].name = this.fieldValue(ev).slice(0, 40); this.commit(); }

  setFloorHeight(i: number, ev: Event): void {
    const v = parseLen(this.fieldValue(ev), this.settings().units);
    if (v !== null) this.plan.floors[i].height = Math.min(800, Math.max(180, v));
    this.commit();
  }

  // ── project and editor settings ─────────────────────────────────────────────────────────────────────

  setTitle(ev: Event): void { this.plan.title = this.fieldValue(ev).slice(0, 80); this.commit(); }

  setProject(key: 'address' | 'note' | 'wallThick' | 'snap' | 'wallColor', raw: string): void {
    if (key === 'address') this.plan.address = raw.slice(0, 120);
    else if (key === 'note') this.plan.note = raw.slice(0, 1000);
    else if (key === 'wallColor') this.plan.wallColor = safeColor(raw, '');
    else {
      const v = parseLen(raw, this.settings().units);
      if (v !== null && key === 'wallThick') this.plan.wallThick = Math.min(100, Math.max(5, v));
      if (v !== null && key === 'snap') this.plan.snap = Math.min(60, Math.max(2, Math.min(v, this.plan.wallThick)));
    }
    this.commit();
  }

  len(v: number): string { return fmtLenUnit(v, this.settings().units); }

  set<K extends keyof PlanSettings>(key: K, value: PlanSettings[K]): void {
    this.settings.update((s) => ({ ...s, [key]: value }));
    this.store.saveSettings(this.settings());
    this.rev.update((v) => v + 1);
  }

  setNumber(key: 'gridSnap' | 'step' | 'font' | 'imageSize' | 'scale', ev: Event): void {
    const v = parseFloat(this.fieldValue(ev));
    if (isFinite(v)) this.set(key, v);
  }

  // ── saving ──────────────────────────────────────────────────────────────────────────────────────────

  save(): void {
    if (!this.auth.token) { this.authModal.open(() => this.save()); return; }
    if (this.busy()) return;
    this.busy.set('save');
    const id = this.planId();
    (id ? this.store.update(id, this.plan) : this.store.create(this.plan)).subscribe({
      next: (r) => {
        this.busy.set(null);
        this.planId.set(r._id);
        this.dirty.set(false);
        this.saveDraft();
        this.loadSaved();
        this.toast.success(this.tr('fp.t.saved'));
      },
      error: (e) => {
        this.busy.set(null);
        // the plan was deleted from another device: save it as a new one
        if (id && e?.status === 404) { this.planId.set(null); this.save(); return; }
        const msg = e?.error?.message;
        this.toast.error((Array.isArray(msg) ? msg[0] : msg) || this.tr('fp.t.save_failed'));
      },
    });
  }

  openPlans(): void {
    this.dialog.set('plans');
    if (!this.auth.token) return;
    this.saved.set(null);
    this.loadSaved();
  }

  /** The plans saved to the account, newest first (none to list before signing in). */
  private loadSaved(): void {
    if (!this.auth.token) return;
    this.store.list().subscribe({
      next: (list) => this.saved.set([...list].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))),
      error: () => this.saved.set([]),
    });
  }

  /** The newest saved plans, shown on the start screen. */
  readonly recent = computed(() => (this.saved() ?? []).slice(0, 4));

  signIn(): void { this.authModal.open(() => this.openPlans()); }
  signInFromStart(): void { this.authModal.open(() => this.loadSaved()); }

  openSaved(p: SavedPlan): void {
    if (this.dirty() && !confirm(this.tr('fp.confirm_discard'))) return;
    this.busy.set('open');
    this.store.get(p._id).subscribe({
      next: (r) => {
        this.busy.set(null);
        if (!isPlan(r.data)) { this.toast.error(this.tr('fp.t.open_failed')); return; }
        this.dialog.set(null);
        this.load(repairPlan(r.data), r._id);
      },
      error: () => { this.busy.set(null); this.toast.error(this.tr('fp.t.open_failed')); },
    });
  }

  deleteSaved(p: SavedPlan): void {
    if (!confirm(this.tr('fp.confirm_delete'))) return;
    this.store.remove(p._id).subscribe({
      next: () => {
        this.saved.update((l) => (l ?? []).filter((x) => x._id !== p._id));
        if (this.planId() === p._id) { this.planId.set(null); this.dirty.set(true); this.saveDraft(); }
      },
      error: () => this.toast.error(this.tr('fp.t.delete_failed')),
    });
  }

  newPlan(): void {
    if (this.dirty() && !this.empty() && !confirm(this.tr('fp.confirm_discard'))) return;
    this.dialog.set(null);
    this.load(newPlan(this.tr('fp.new_title'), this.tr('fp.floor_ground')), null);
  }

  /** Reopens the plan left on this device last time. */
  resumeDraft(): void {
    const d = this.resume();
    if (d) this.load(d.plan, d.id, d.dirty);
  }

  loadExample(): void {
    if (!this.empty() && !confirm(this.tr('fp.confirm_discard'))) return;
    this.dialog.set(null);
    this.load(examplePlan({
      title: this.tr('fp.ex.title'), floor: this.tr('fp.floor_ground'), living: this.tr('fp.ex.living'), kitchen: this.tr('fp.ex.kitchen'), hall: this.tr('fp.ex.hall'),
      bath: this.tr('fp.ex.bath'), study: this.tr('fp.ex.study'), bedroom: this.tr('fp.ex.bedroom'),
    }), null, true);
  }

  // ── generate with AI ────────────────────────────────────────────────────────────────────────────────

  openAi(): void {
    this.aiError.set('');
    this.dialog.set('ai');
  }

  setAiPrompt(ev: Event): void { this.aiPrompt.set((ev.target as HTMLTextAreaElement).value); }
  useAiExample(key: string): void { this.aiPrompt.set(this.tr(key)); }

  /** Sends the description to the server, which asks the text model for a brief, and draws the brief. */
  generate(): void {
    const prompt = this.aiPrompt().trim();
    if (this.busy()) return;
    if (prompt.length < 8) { this.aiError.set(this.tr('fp.ai.short')); return; }
    if (!this.auth.token) { this.authModal.open(() => this.generate()); return; }
    if (!this.empty() && !confirm(this.tr('fp.ai.confirm'))) return;
    this.aiError.set('');
    this.busy.set('ai');
    this.store.generate(prompt, this.aiFurnish()).subscribe({
      next: (r) => {
        this.busy.set(null);
        let plan: Plan | null = null;
        try { plan = planFromBrief(r.brief, this.tr('fp.new_title')); } catch { plan = null; }
        if (!plan || !plan.floors.some((f) => f.rooms.length)) { this.aiError.set(this.tr('fp.ai.failed')); return; }
        this.aiLeft.set(r.left);
        this.dialog.set(null);
        this.load(plan, null, true);
        this.toast.success(this.tr('fp.ai.done'));
      },
      error: (e) => {
        this.busy.set(null);
        this.aiError.set(this.tr(e?.status === 402 ? 'fp.try_used' : e?.status === 403 ? 'fp.need_email' : e?.status === 429 ? 'fp.ai.limit' : e?.status === 400 ? 'fp.ai.short' : 'fp.ai.failed'));
      },
    });
  }

  // ── import a plan from a picture ────────────────────────────────────────────────────────────────────

  openImport(): void {
    this.impError.set('');
    if (this.empty()) this.impAs.set('new');
    this.dialog.set('import');
    if (this.auth.token && this.busy() !== 'import') this.store.importQuota().subscribe({ next: (q) => this.impQuota.set(q), error: () => undefined });
  }

  onImportPicture(ev: Event): void {
    const input = ev.target as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (!file || this.busy() === 'import') return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { this.impError.set(this.tr('fp.im.type')); return; }
    if (file.size > 20 * 1024 * 1024) { this.impError.set(this.tr('fp.im.big')); return; }
    if (this.impPreview()) URL.revokeObjectURL(this.impPreview());
    this.impFile.set(file);
    this.impPreview.set(URL.createObjectURL(file));
    this.impError.set('');
  }

  /**
   * Sends the picture to the server, which reads it as the 3D Home Tour reads a plan, then asks every few
   * seconds until the reading is there and draws it. The server keeps reading if the wait is given up: the
   * same picture sent again answers at once.
   */
  importPlan(): void {
    const file = this.impFile();
    if (this.busy()) return;
    if (!file) { this.impError.set(this.tr('fp.im.none')); return; }
    if (!this.auth.token) { this.authModal.open(() => this.importPlan()); return; }
    const asFloor = this.impAs() === 'floor' && !this.empty();
    if (!asFloor && !this.empty() && !confirm(this.tr('fp.im.confirm'))) return;
    const area = parseFloat(this.impArea().replace(',', '.')), keep = this.impKeep(), run = ++this.impRun;
    let dropped = 0;
    this.impError.set('');
    this.impSeconds.set(0);
    this.busy.set('import');
    this.impTick = setInterval(() => this.impSeconds.update((s) => s + 1), 1000);
    const fail = (key: string): void => {
      if (run !== this.impRun) return;
      this.endImport();
      this.impError.set(this.tr(key));
    };
    const take = (s: PlanImportState): void => {
      if (run !== this.impRun) return;
      if (s.status === 'reading') { ask(s.id); return; }
      const reading = s.reading;
      if (s.status === 'failed' || !reading) { fail(s.error === 'no-plan' ? 'fp.im.no_plan' : s.error === 'timeout' ? 'fp.im.timeout' : 'fp.im.failed'); return; }
      (keep ? this.pictureOf(file) : Promise.resolve(null)).then((picture) => { if (run === this.impRun) this.placeImport(reading, file, asFloor, picture); });
    };
    const ask = (id: string): void => {
      this.impPoll = setTimeout(() => {
        if (run !== this.impRun) return;
        if (this.impSeconds() > 9 * 60) { fail('fp.im.timeout'); return; }
        this.store.importState(id).subscribe({
          next: (s) => { dropped = 0; take(s); },
          // a dropped connection is asked again; an import that is not there any more is not
          error: (e) => { if (e?.status === 404 || e?.status === 401 || ++dropped > 6) fail('fp.im.failed'); else if (run === this.impRun) ask(id); },
        });
      }, 4000);
    };
    this.store.importPlan(file, isFinite(area) && area > 0 ? area : null).subscribe({
      next: (s) => {
        if (typeof s.left === 'number') { const left = s.left; this.impQuota.update((q) => (q ? { ...q, remaining: left } : q)); }
        take(s);
      },
      error: (e) => fail(
        // a free account that has used its imports is also taken to the plans page (the app does that for every 402)
        e?.status === 402 ? 'fp.im.limit_free' : e?.status === 403 ? 'fp.need_email' : e?.status === 429 ? 'fp.im.limit'
          : e?.status === 400 || e?.status === 415 ? 'fp.im.type' : e?.status === 413 ? 'fp.im.big' : 'fp.im.failed',
      ),
    });
  }

  /** Gives up the wait, not the reading: the server finishes it and hands it over when the same picture comes again. */
  stopImport(): void {
    if (this.busy() !== 'import') return;
    this.impRun++;
    this.endImport();
    this.impError.set(this.tr('fp.im.stopped'));
  }

  private endImport(): void {
    if (this.impTick) { clearInterval(this.impTick); this.impTick = null; }
    if (this.impPoll) { clearTimeout(this.impPoll); this.impPoll = null; }
    if (this.busy() === 'import') this.busy.set(null);
  }

  /** The picture as it is kept under the plan: at most 1600 pixels a side, on white. */
  private pictureOf(file: File): Promise<string | null> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.width, img.height)), canvas = document.createElement('canvas'), g = canvas.getContext('2d');
        canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
        URL.revokeObjectURL(url);
        if (!g || !canvas.width || !canvas.height) { resolve(null); return; }
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }

  /** Draws the reading: as a new plan, or as one more floor on top of the plan on the sheet. */
  private placeImport(reading: PlanReading, file: File, asFloor: boolean, picture: string | null): void {
    this.endImport();
    let plan: Plan | null = null, floor: PlanFloor | null = null;
    try {
      if (asFloor) {
        const top = this.plan.floors[this.plan.floors.length - 1];
        floor = floorFromReading(this.plan, reading, `${this.tr('fp.floor')} ${this.plan.floors.length}`, picture);
        if (top) { floor.height = top.height; alignFloor(floor, this.plan.floors[0]); }
      } else {
        const title = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 60);
        plan = newPlan(title || this.tr('fp.new_title'), this.tr('fp.floor_ground'));
        floor = floorFromReading(plan, reading, this.tr('fp.floor_ground'), picture);
        plan.floors = [floor];
      }
    } catch { floor = null; }
    if (!floor || !floor.rooms.length) { this.impError.set(this.tr('fp.im.no_plan')); return; }
    this.dialog.set(null);
    if (plan) this.load(plan, null, true);
    else { this.plan.floors.push(floor); this.commit(); this.pickFloor(this.plan.floors.length - 1); }
    if (floor.bg) this.settings.update((s) => ({ ...s, background: true }));
    this.toast.success(this.tr(reading.sizes === 'doors' || reading.sizes === 'default' ? 'fp.im.done_est' : floor.bg ? 'fp.im.done_pic' : 'fp.im.done'));
  }

  // ── the copilot: a chat that changes the plan ───────────────────────────────────────────────────────────

  toggleChat(on = !this.chatOpen()): void {
    if (!on) this.stopMic();
    this.chatOpen.set(on);
    this.libOpen.set(false);
    this.colorOpen.set(false);
    if (on) {
      this.dialog.set(null);
      this.scrollChat();
      // a keyboard that pops up by itself on a phone hides the sheet: only a mouse user gets the caret at once
      if (typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches) setTimeout(() => this.chatInput?.nativeElement.focus(), 80);
    }
    // the panel takes room from the sheet: put the drawing back in view once the layout has settled
    setTimeout(() => { this.measure(); if (this.mode() === '2d') this.fit(); }, 90);
  }

  /** First messages to try: a whole home on an empty sheet, small steps once there is a plan. */
  readonly chatIdeas = computed(() => {
    this.rev();
    return this.plan.floors.every((f) => !f.rooms.length) ? ['fp.co.s1', 'fp.co.s2', 'fp.co.s3'] : ['fp.co.s4', 'fp.co.s5', 'fp.co.s6'];
  });

  useChatIdea(key: string): void { this.chatText.set(this.tr(key)); this.sendChat(); }

  onChatKey(ev: KeyboardEvent): void {
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
    ev.preventDefault();
    this.sendChat();
  }

  /**
   * The microphone button: starts listening, or ends it. What is heard is written in the message box, to check
   * and send. It keeps listening until the button is pressed again, the message is sent or the chat is closed.
   */
  toggleMic(): void {
    if (this.hearing()) {
      this.micWanted = false;
      const rec = this.recog;
      // stop() still delivers the last words before the session ends
      if (rec) { try { rec.stop(); } catch { this.stopMic(); } } else this.hearing.set(false);
      return;
    }
    if (!this.speech || this.busy() === 'chat') return;
    this.micWanted = true;
    this.micQuickEnds = 0;
    if (this.micSession()) this.hearing.set(true);
    else { this.micWanted = false; this.toast.error(this.tr('fp.co.mic_error')); }
  }

  /** One listening session of the browser, added after what the message box already holds. */
  private micSession(): boolean {
    const rec = new this.speech(), before = this.chatText().trim();
    rec.lang = this.speechLang();
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;
    rec.onresult = (ev: any) => {
      if (this.recog !== rec) return;
      let said = '';
      for (let i = 0; i < ev.results.length; i++) said += ev.results[i][0].transcript;
      said = said.replace(/\s+/g, ' ').trim();
      if (said) this.micQuickEnds = 0;
      this.chatText.set(((before && said ? before + ' ' : before) + said).slice(0, CHAT_MAX));
    };
    rec.onerror = (ev: any) => {
      if (this.recog !== rec) return;
      // silence and our own stops are no reason to give up; anything else is
      if (ev.error === 'no-speech' || ev.error === 'aborted') return;
      this.micWanted = false;
      this.toast.error(this.tr(ev.error === 'not-allowed' || ev.error === 'service-not-allowed' ? 'fp.co.mic_denied' : 'fp.co.mic_error'));
    };
    rec.onend = () => {
      if (this.recog !== rec) return;
      this.recog = null;
      // the browser ended the session by itself (a pause, a time limit): listen again, unless it keeps ending at once
      if (this.micWanted && this.chatOpen() && this.busy() !== 'chat') {
        this.micQuickEnds = Date.now() - this.micStarted < 1500 ? this.micQuickEnds + 1 : 0;
        if (this.micQuickEnds < 5 && this.micSession()) return;
        if (this.micQuickEnds >= 5) this.toast.error(this.tr('fp.co.mic_error'));
      }
      this.micWanted = false;
      this.hearing.set(false);
    };
    try {
      rec.start();
      this.recog = rec;
      this.micStarted = Date.now();
      return true;
    } catch {
      return false;
    }
  }

  /** Stops listening at once and drops what was not written yet. */
  private stopMic(): void {
    this.micWanted = false;
    const rec = this.recog;
    this.recog = null;
    this.hearing.set(false);
    if (!rec) return;
    try { rec.abort(); } catch { /* already stopped */ }
  }

  /** The language to listen for: the app's language, in the browser's own regional form when they agree. */
  private speechLang(): string {
    const lang = this.i18n.currentLang(), own = typeof navigator !== 'undefined' ? navigator.language || '' : '';
    return own.toLowerCase().indexOf(lang + '-') === 0 ? own : lang === 'fr' ? 'fr-FR' : lang === 'ar' ? 'ar-SA' : 'en-US';
  }

  clearChat(): void {
    if (this.busy() === 'chat') return;
    this.chat.set([]);
    this.refs = newRefs();
  }

  /** Sends what was typed, with what is on the sheet, and carries out the edits that come back. */
  sendChat(): void {
    const text = this.chatText().trim().slice(0, CHAT_MAX);
    if (text.length < 2 || this.busy()) return;
    this.stopMic();
    if (!this.auth.token) { this.authModal.open(() => this.sendChat()); return; }
    const history: CopilotTurn[] = this.chat().filter((m) => !m.error).slice(-10).map((m) => ({
      role: m.who === 'me' ? 'user' as const : 'assistant' as const,
      text: (m.text + (m.undone ? ' [the user undid these changes]' : m.did ? ` [${m.did}]` : '')).slice(0, m.who === 'me' ? 2000 : 700),
    }));
    this.chat.update((l) => [...l, { who: 'me', text }]);
    this.chatText.set('');
    this.busy.set('chat');
    this.scrollChat();
    this.askCopilot(text, history, null, { who: 'ai', text: '', done: 0, failed: 0, did: '' }, false);
  }

  /**
   * One round with the copilot. When some edits of the first answer cannot be carried out, the ones that can
   * are kept and the model is told once what went wrong (`retry`), so it can put it right. `msg` gathers what
   * was done over both rounds; `reshaped` says the drawing changed size.
   */
  private askCopilot(text: string, history: CopilotTurn[], retry: { ops: string; problems: string[] } | null, msg: ChatMsg, reshaped: boolean): void {
    const s = this.sel(), scene = buildScene(this.plan, this.floorIndex(), s && s.t !== 'bg' ? s.id : null, this.refs);
    this.store.copilot(text, history, scene, retry).subscribe({
      next: (r) => {
        this.chatLeft.set(typeof r.left === 'number' ? r.left : null);
        if (r.brief) {
          // a whole new home: drawn like "generate", and one undo step like any other answer
          let plan: Plan | null = null;
          try { plan = planFromBrief(r.brief, this.tr('fp.new_title')); } catch { plan = null; }
          if (!plan || !plan.floors.some((f) => f.rooms.length)) { this.endChat({ who: 'ai', text: this.tr('fp.ai.failed'), error: true }, false, false); return; }
          this.plan = plan;
          this.refs = newRefs();
          this.floorIndex.set(0);
          this.sel.set(null);
          this.endChat({ who: 'ai', text: r.say || this.tr('fp.ai.done'), done: 1, did: 'drew a whole new home on the sheet' }, true, true);
          return;
        }
        if (r.storey) {
          // one more storey with its rooms, laid out by the generator on the outline of the floor below
          let floor: PlanFloor | null = null;
          try { floor = this.plan.floors.length < 8 ? storeyFromBrief(this.plan, r.storey.floor) : null; } catch { floor = null; }
          if (!floor || !floor.rooms.length) { this.endChat({ who: 'ai', text: this.tr('fp.ai.failed'), error: true }, false, false); return; }
          this.plan.floors.push(floor);
          this.floorIndex.set(this.plan.floors.length - 1);
          this.sel.set(null);
          this.endChat({ who: 'ai', text: r.say || this.tr('fp.co.ok'), done: 1, did: `drew a new storey "${floor.name}" with ${floor.rooms.length} rooms` }, true, true);
          return;
        }
        if (r.designFailed) { this.endChat({ who: 'ai', text: this.tr('fp.ai.failed'), error: true }, false, false); return; }
        const ops = Array.isArray(r.ops) ? r.ops : [];
        let out: ApplyOutcome;
        try { out = applyOps(this.plan, ops, this.refs, this.floorIndex()); } catch { out = { results: [], done: 0, failed: ops.length, floorIndex: this.floorIndex() }; }
        if (out.floorIndex !== this.floorIndex()) { this.floorIndex.set(out.floorIndex); this.sel.set(null); reshaped = true; }
        if (!this.selObject()) this.sel.set(null);
        this.rev.update((v) => v + 1);
        const did = out.results.filter((x) => x.ok).map((x) => x.op + (x.note ? `: ${x.note}` : '')).join('; ');
        msg = { ...msg, text: r.say || msg.text, done: (msg.done ?? 0) + out.done, failed: out.failed, did: [msg.did, did].filter(Boolean).join('; ').slice(0, 400) };
        reshaped = reshaped || out.results.some((x) => x.ok && RESHAPING.includes(x.op));
        if (out.failed && !retry) {
          this.askCopilot(text, history, { ops: JSON.stringify(ops).slice(0, 6000), problems: problemsOf(ops, out.results) }, msg, reshaped);
          return;
        }
        this.endChat({ ...msg, text: msg.text || this.tr(msg.done ? 'fp.co.ok' : 'fp.co.error') }, true, reshaped);
      },
      error: (e) => {
        // the second round failed: what the first one drew stands
        if (retry) { this.endChat({ ...msg, text: msg.text || this.tr('fp.co.error'), failed: retry.problems.length }, true, reshaped); return; }
        this.endChat({ who: 'ai', text: this.tr(e?.status === 402 ? 'fp.try_used' : e?.status === 403 ? 'fp.need_email' : e?.status === 429 ? 'fp.co.limit' : e?.status === 422 ? 'fp.co.blocked' : 'fp.co.error'), error: true }, false, false);
      },
    });
  }

  /** Ends a turn: the answer goes into the chat and what it changed becomes one undo step. */
  private endChat(msg: ChatMsg, changed: boolean, reshaped: boolean): void {
    this.busy.set(null);
    if (changed) {
      const was = this.last;
      this.commit();
      if (this.last !== was) msg.after = this.last;
      if (reshaped && this.mode() === '2d') this.fit();
    }
    this.chat.update((l) => [...l, msg]);
    this.scrollChat();
  }

  /** An answer can be undone from the chat while its changes are still the last thing done to the plan. */
  canUndoMsg(m: ChatMsg): boolean {
    this.rev();
    return !!m.after && !m.undone && m.after === this.last && this.busy() !== 'chat';
  }

  undoMsg(m: ChatMsg): void {
    if (!this.canUndoMsg(m)) return;
    this.undo();
    m.undone = true;
    this.chat.update((l) => [...l]);
    this.fit();
  }

  private scrollChat(): void {
    setTimeout(() => { const el = this.chatLog?.nativeElement; if (el) el.scrollTop = el.scrollHeight; }, 40);
  }

  // ── files ───────────────────────────────────────────────────────────────────────────────────────────

  private sheet(): { svg: string; w: number; h: number } {
    const s = this.settings();
    return sheetSvg(this.plan, this.floor(), {
      units: s.units, dims: s.dims, labels: s.labels, names: s.names, items: s.items, notes: s.notes, font: s.font, ink: s.mono ? MONO_INK : PRINT_INK,
      mono: s.mono, ghost: null, background: s.background && !s.mono, titleBlock: s.titleBlock, grid: s.exportGrid,
    }, new Date().toLocaleDateString());
  }

  private name(ext: string): string { return fileName(this.plan.title, this.plan.floors.length > 1 ? this.floor().name : '', ext); }

  async exportAs(kind: 'png' | 'svg' | 'pdf' | 'dxf' | 'json' | 'share'): Promise<void> {
    if (kind !== 'json' && this.empty()) { this.toast.error(this.tr('fp.t.nothing')); return; }
    try {
      this.busy.set('export');
      if (kind === 'json') await saveFile(new Blob([JSON.stringify({ app: 'homesketch-floor-plan', plan: this.plan })], { type: 'application/json' }), this.name('json'));
      else if (kind === 'dxf') await saveFile(new Blob([floorDxf(this.plan, this.floor(), this.settings().units)], { type: 'application/dxf' }), this.name('dxf'));
      else {
        const sheet = this.sheet(), s = this.settings();
        if (kind === 'svg') await saveFile(new Blob([sheet.svg], { type: 'image/svg+xml' }), this.name('svg'));
        else if (kind === 'pdf') printSheet(sheet.svg, sheet.w, sheet.h, { paper: s.paper, orientation: s.orientation, scale: s.scale, title: this.plan.title || 'Floor plan' });
        else {
          const png = await svgToPng(sheet.svg, sheet.w, sheet.h, s.imageSize);
          const file = new File([png], this.name('png'), { type: 'image/png' });
          if (kind === 'share' && this.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: this.plan.title });
          else await saveFile(png, this.name('png'));
        }
      }
    } catch (e) {
      // closing a share sheet is not a failure (the browser says AbortError, the phone app "Share canceled")
      if ((e as Error)?.name !== 'AbortError' && !/cancel/i.test(String((e as Error)?.message ?? ''))) this.toast.error(this.tr('fp.t.export_failed'));
    } finally { this.busy.set(null); }
  }

  pickImport(): void { this.importFile?.nativeElement.click(); }

  onImport(ev: Event): void {
    const input = ev.target as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (!file) return;
    file.text().then((text) => {
      const raw = JSON.parse(text), plan = raw?.plan ?? raw;
      if (!isPlan(plan)) throw new Error('not a plan');
      if (this.dirty() && !this.empty() && !confirm(this.tr('fp.confirm_discard'))) return;
      this.dialog.set(null);
      this.load(repairPlan(plan), null, true);
    }).catch(() => this.toast.error(this.tr('fp.t.import_failed')));
  }

  // ── 3D ──────────────────────────────────────────────────────────────────────────────────────────────

  async set3d(on: boolean): Promise<void> {
    this.setTool(null);
    this.colorOpen.set(false);
    this.mode.set(on ? '3d' : '2d');
    if (!on) return;
    try {
      if (!this.stage3d) {
        this.busy.set('3d');
        const m = await import('./plan-3d');
        // the host is shown by the mode change above; give the layout one frame to size it
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        if (this.host3d) this.stage3d = new m.PlanStage(this.host3d.nativeElement);
      }
      this.refresh3d(false);
    } catch { this.mode.set('2d'); this.toast.error(this.tr('fp.t.no_3d')); } finally { this.busy.set(null); }
  }

  private refresh3d(keepView: boolean): void {
    const host = this.host3d?.nativeElement;
    if (!this.stage3d || !host) return;
    const background = getComputedStyle(host).getPropertyValue('--hs-cloth').trim() || '#f2f1ec';
    this.stage3d.show(this.plan, this.floorIndex(), { below: this.below(), background, keepView, walls: this.walls(), sunset: this.sunset(), finishes: this.finishes(), names: this.names() });
  }

  view3d(kind: 'reset' | 'top' | 'below' | 'photo' | 'sunset' | 'finishes' | 'names'): void {
    if (!this.stage3d) return;
    if (kind === 'reset') this.stage3d.resetView();
    else if (kind === 'top') this.stage3d.topView();
    else if (kind === 'below') { this.below.update((v) => !v); this.refresh3d(false); }
    else if (kind === 'sunset') { this.sunset.update((v) => !v); this.refresh3d(true); }
    else if (kind === 'finishes') { this.finishes.update((v) => !v); this.refresh3d(true); }
    else if (kind === 'names') { this.names.update((v) => !v); this.refresh3d(true); }
    else fetch(this.stage3d.snapshot()).then((r) => r.blob()).then((b) => saveFile(b, this.name('png').replace('.png', '-3d.png'))).catch(() => this.toast.error(this.tr('fp.t.export_failed')));
  }

  /** 3D: shows the walls another way; the view stays where it is. */
  setWalls(mode: WallMode): void {
    if (this.walls() === mode) return;
    this.walls.set(mode);
    this.refresh3d(true);
  }

  // ── keyboard ────────────────────────────────────────────────────────────────────────────────────────

  @HostListener('document:keydown', ['$event'])
  onKey(ev: KeyboardEvent): void {
    const el = ev.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
    if (!this.stageRef?.nativeElement.isConnected || !this.boxRef?.nativeElement.offsetParent) return;
    const mod = ev.ctrlKey || ev.metaKey, key = ev.key.toLowerCase();
    if (ev.key === 'Escape') {
      if (this.dialog()) this.dialog.set(null); else if (this.colorOpen()) this.colorOpen.set(false); else if (this.tool()) this.setTool(null); else this.sel.set(null);
      return;
    }
    if (this.dialog() || this.mode() !== '2d') return;
    if (mod && key === 'z') { ev.preventDefault(); if (ev.shiftKey) this.redo(); else this.undo(); return; }
    if (mod && key === 'y') { ev.preventDefault(); this.redo(); return; }
    if (mod && key === 's') { ev.preventDefault(); this.save(); return; }
    if (this.tool() === 'draw-room') {
      if (ev.key === 'Enter') this.finishRoom();
      else if (ev.key === 'Backspace') this.draft.update((p) => p.slice(0, -1));
      return;
    }
    if (mod && key === 'd') { ev.preventDefault(); this.clone(); return; }
    if (mod && key === 'c') { this.copy(); return; }
    if (mod && key === 'v') { this.paste(); return; }
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); this.remove(); return; }
    if (key === '+' || key === '=') { this.zoom(1.25); return; }
    if (key === '-') { this.zoom(0.8); return; }
    if (key === '0' || key === 'f') { this.fit(); return; }
    if (key === 'r' && this.sel()) { this.run('rotate'); return; }
    if (key === 'm' && this.sel()) { this.run('mirror'); return; }
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const a = arrows[ev.key];
    if (a && this.sel()) { ev.preventDefault(); this.nudge(a[0], a[1], ev.shiftKey ? 10 : 1); }
  }

  private nudge(dx: number, dy: number, times: number): void {
    const f = this.floor(), s = this.sel(), step = Math.max(0.1, this.settings().step) * times, x = dx * step, y = dy * step;
    const room = this.selRoom(), item = this.selItem(), op = this.selOpening(), wall = this.selWall(), note = this.selNote();
    if (room && s?.t === 'room' && !room.lockPos) room.pts = room.pts.map((p) => ({ x: round1(p.x + x), y: round1(p.y + y) }));
    else if (room && s?.t === 'corner') { room.pts[s.i] = { x: round1(room.pts[s.i].x + x), y: round1(room.pts[s.i].y + y) }; this.reclamp(room); }
    else if (room && s?.t === 'edge') { const e = edgeOf(room.pts, s.i); pushEdge(room, s.i, dot({ x, y }, e.n)); this.reclamp(room); }
    else if (item && !item.lockPos) { item.x = round1(item.x + x); item.y = round1(item.y + y); }
    else if (op) { const fr = openingFrame(this.plan, f, op); if (fr) { op.t += dot({ x, y }, fr.u) / fr.len; clampOpening(this.plan, f, op); } }
    else if (wall) { wall.a = { x: wall.a.x + x, y: wall.a.y + y }; wall.b = { x: wall.b.x + x, y: wall.b.y + y }; }
    else if (note) { note.x += x; note.y += y; note.x2 += x; note.y2 += y; }
    else if (s?.t === 'bg' && f.bg) { f.bg.x += x; f.bg.y += y; }
    this.commit();
  }

  private copy(): void {
    const s = this.sel(), f = this.floor(), o = this.selObject();
    if (!s || !o || s.t === 'bg' || s.t === 'edge' || s.t === 'corner' || s.t === 'opening') return;
    const data = s.t === 'room' ? { room: o, openings: f.openings.filter((x) => x.room === s.id) } : o;
    this.clip = { t: s.t, data: JSON.stringify(data) };
  }

  private paste(): void {
    if (!this.clip) return;
    const f = this.floor(), c = this.centre(), data = JSON.parse(this.clip.data);
    if (this.clip.t === 'room') {
      const room = data.room as PlanRoom, b = bbox(room.pts), dx = c.x - (b.x0 + b.x1) / 2, dy = c.y - (b.y0 + b.y1) / 2, id = uid();
      f.rooms.push({ ...room, id, pts: room.pts.map((p) => ({ x: this.snapN(p.x + dx), y: this.snapN(p.y + dy) })) });
      for (const o of data.openings as PlanOpening[]) f.openings.push({ ...o, id: uid(), room: id });
      this.sel.set({ t: 'room', id });
    } else if (this.clip.t === 'item') { const it = { ...(data as PlanItem), id: uid(), x: c.x, y: c.y }; f.items.push(it); this.sel.set({ t: 'item', id: it.id }); }
    else if (this.clip.t === 'wall') { const w = data as PlanWall, m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }, d = sub(c, m), copy = { ...w, id: uid(), a: add(w.a, d), b: add(w.b, d) }; f.walls.push(copy); this.sel.set({ t: 'wall', id: copy.id }); }
    else if (this.clip.t === 'note') { const n = data as PlanNote, copy = { ...n, id: uid(), x: c.x, y: c.y, x2: c.x + n.x2 - n.x, y2: c.y + n.y2 - n.y }; f.notes.push(copy); this.sel.set({ t: 'note', id: copy.id }); }
    this.commit();
  }

  back(): void { this.router.navigateByUrl('/tabs/home'); }
  closeDialog(): void { if (this.busy() !== 'ai' && this.busy() !== 'import') this.dialog.set(null); }
  catName(c: SymbolCat): string { return this.tr('fp.cat.' + c); }
  trackField = (_: number, f: Field) => f.key;
}
