import { AfterViewChecked, Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  arrowBackOutline, flaskOutline, imagesOutline, mapOutline, cubeOutline, cloudUploadOutline, sparklesOutline, checkmarkCircle,
  checkmarkCircleOutline, closeCircleOutline, removeCircleOutline, refreshOutline, scanOutline, trashOutline, saveOutline,
  alertCircleOutline, arrowUndoOutline, cameraOutline, addOutline, openOutline, colorPaletteOutline, lockClosedOutline, syncOutline,
} from 'ionicons/icons';
import { ApartmentService } from '../services/apartment.service';
import { AuthService } from '../services/auth.service';
import { AuthModalService } from '../services/auth-modal.service';
import { ToastService } from '../services/toast.service';
import {
  FurnitureLabService, LabCheckEntry, LabPhoto, LabPhotoListItem, LabPiece, LabPlan, LabPlanEntry, LabSymbol, LabVerdict, PlanFront,
} from '../services/furniture-lab.service';
import { Apartment, FurnitureId, FurnitureModel } from '../models/apartment.model';
import { LabStage, resizeModel } from './lab-stage';

/** The sides a piece is shown from when the AI is asked which one the photo shows (degrees round the piece). */
const SIDES = [0, 45, 90, 135, 180, -135, -90, -45];
/** How many times "Improve" lets the AI correct a piece before it stops. */
const ROUNDS = 3;
const GOOD = 95;

const last = <T>(list: T[] | undefined): T | undefined => (list?.length ? list[list.length - 1] : undefined);

/** A symbol on the plan as the lab edits it: the reading, plus what the builder last made of it. */
interface EditSymbol extends LabSymbol {
  key: number;
  /** Not saved yet. */
  changed: boolean;
  /** Edited in a way that moves or turns the piece: where the builder last put it no longer holds. */
  stale: boolean;
}

/** Unit vector of each front on the plan image (x right, y down). */
const FRONT_VEC: Record<PlanFront, [number, number]> = {
  up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0],
  'up-left': [-0.707, -0.707], 'up-right': [0.707, -0.707], 'down-left': [-0.707, 0.707], 'down-right': [0.707, 0.707],
};
/** The 3 × 3 pad the front is picked on (null = the middle: no front). */
const FRONT_PAD: (PlanFront | null)[] = ['up-left', 'up', 'up-right', 'left', null, 'right', 'down-left', 'down', 'down-right'];
const FRONT_GLYPH: Record<string, string> = {
  'up-left': '↖', up: '↑', 'up-right': '↗', left: '←', right: '→', 'down-left': '↙', down: '↓', 'down-right': '↘',
};

/**
 * Furniture Lab: the test bench for the 3D Home Tour's furniture.
 *
 *  Photos      a room photo → the pieces the AI finds, each rebuilt in 3D exactly as the tour would build it and
 *              shown next to the photo from the same side. "Check" has the AI compare the two and score the
 *              match; "Improve" lets it correct the piece until the score stops rising; then a person says
 *              whether it matches. Accuracy is counted from those verdicts, and confirmed pieces can be
 *              written back to the tour.
 *  Floor plan  the furniture symbols read from a tour's plan, drawn over the plan with the way each one faces;
 *              a person corrects label, place and front, and the tour is rebuilt from the corrected reading.
 */
@Component({
  selector: 'app-furniture-lab',
  standalone: true,
  imports: [CommonModule, FormsModule, IonContent, IonIcon],
  templateUrl: './furniture-lab.page.html',
  styleUrls: ['./furniture-lab.page.scss'],
})
export class FurnitureLabPage implements OnInit, OnDestroy, AfterViewChecked {
  @ViewChild('stageCanvas') private stageCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('planSvg') private planSvg?: ElementRef<SVGSVGElement>;

  readonly frontPad = FRONT_PAD;
  readonly glyph = FRONT_GLYPH;
  readonly rounds = ROUNDS;

  // ── access ──
  loading = signal(true);
  state = signal<'ok' | 'signin' | 'closed'>('ok');
  tab = signal<'photos' | 'plan'>('photos');
  tours = signal<Apartment[]>([]);

  // ── photos ──
  history = signal<LabPhotoListItem[]>([]);
  photo = signal<LabPhoto | null>(null);
  reading = signal(false);
  readError = signal<string | null>(null);
  dragOver = signal(false);
  pickTour = signal<string>('');
  tourPhotos = signal<{ image: string; room: string | null }[]>([]);
  selectedId = signal<string | null>(null);
  showOriginal = signal(false);
  crops = signal<Record<string, string>>({});
  busy = signal<'check' | 'improve' | 'angle' | 'save' | 'apply' | null>(null);
  /** Pieces whose angle was found or set in this session ("hash|id"): Improve does not look for it again. */
  private angled = new Set<string>();
  progress = signal('');
  /** The recipe each piece's latest score was given for (as JSON): a later edit makes the score stale. */
  private scored: Record<string, string> = {};

  piece = computed<LabPiece | null>(() => this.photo()?.pieces.find((p) => p.id === this.selectedId()) ?? null);
  model = computed<FurnitureModel | null>(() => {
    const p = this.photo(), id = this.selectedId();
    if (!p || !id) return null;
    return (this.showOriginal() ? p.originals[id] : p.models[id]) ?? null;
  });
  lastCheck = computed<LabCheckEntry | null>(() => {
    const p = this.photo(), id = this.selectedId();
    return (p && id && last(p.checks[id])) || null;
  });
  edited = computed(() => {
    const p = this.photo(), id = this.selectedId();
    return !!p && !!id && JSON.stringify(p.models[id]) !== JSON.stringify(p.originals[id]);
  });
  /** Accuracy of the open photo, counted from what a person said (a "close" piece counts half). */
  accuracy = computed(() => {
    const p = this.photo();
    if (!p || !p.count) return null;
    const v = Object.values(p.verdicts).filter(Boolean) as LabVerdict[];
    const points = v.filter((x) => x === 'match').length + v.filter((x) => x === 'close').length * 0.5;
    return { judged: v.length, count: p.count, percent: v.length ? Math.round((points / v.length) * 100) : null, confirmed: v.filter((x) => x === 'match').length };
  });

  private stage: LabStage | null = null;
  private shown = '';

  // ── floor plan ──
  planTour = signal<string>('');
  plan = signal<LabPlan | null>(null);
  symbols = signal<EditSymbol[]>([]);
  planBusy = signal<'load' | 'save' | 'read' | null>(null);
  planError = signal<string | null>(null);
  selectedKey = signal<number | null>(null);
  drawMode = signal(false);
  draft = signal<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  private nextKey = 1;

  symbol = computed<EditSymbol | null>(() => this.symbols().find((s) => s.key === this.selectedKey()) ?? null);
  planDirty = computed(() => this.symbols().some((s) => s.changed) || (this.plan()?.symbols.length ?? 0) !== this.symbols().length);
  planStats = computed(() => {
    const list = this.symbols();
    return {
      total: list.length,
      confirmed: list.filter((s) => s.fixed).length,
      dropped: list.filter((s) => !s.stale && !s.placed).length,
      turned: list.filter((s) => this.disagrees(s)).length,
    };
  });

  constructor(
    private lab: FurnitureLabService,
    private apartments: ApartmentService,
    private auth: AuthService,
    private authModal: AuthModalService,
    private toast: ToastService,
    private router: Router,
    private route: ActivatedRoute,
  ) {
    addIcons({
      arrowBackOutline, flaskOutline, imagesOutline, mapOutline, cubeOutline, cloudUploadOutline, sparklesOutline, checkmarkCircle,
      checkmarkCircleOutline, closeCircleOutline, removeCircleOutline, refreshOutline, scanOutline, trashOutline, saveOutline,
      alertCircleOutline, arrowUndoOutline, cameraOutline, addOutline, openOutline, colorPaletteOutline, lockClosedOutline, syncOutline,
    });
  }

  async ngOnInit() {
    await this.start();
    this.loading.set(false);
  }

  ngOnDestroy() {
    this.stage?.dispose();
    this.stage = null;
  }

  /** The 3D bench exists only while a piece is open: (re)build it when its canvas appears, and show the current recipe. */
  ngAfterViewChecked() {
    const canvas = this.stageCanvas?.nativeElement;
    if (!canvas) {
      if (this.stage) { this.stage.dispose(); this.stage = null; this.shown = ''; }
      return;
    }
    if (!this.stage) {
      try {
        this.stage = new LabStage(canvas);
      } catch {
        return; // no WebGL: the page still lists pieces and scores
      }
      this.shown = '';
    }
    const piece = this.piece(), model = this.model();
    const key = piece ? this.keyOf(piece, model) : '';
    if (piece && key !== this.shown) this.draw(piece, model);
  }

  private keyOf(piece: LabPiece, model: FurnitureModel | null): string {
    return `${this.photo()?.hash}|${piece.id}|${piece.view}|${piece.pitch}|${JSON.stringify(model)}`;
  }

  private async start() {
    if (!this.auth.token) { this.state.set('signin'); return; }
    const access = await firstValueFrom(this.lab.access()).catch(() => ({ allowed: false }));
    if (!access.allowed) { this.state.set('closed'); return; }
    this.state.set('ok');
    const [tours, history] = await Promise.all([
      firstValueFrom(this.apartments.list()).catch(() => [] as Apartment[]),
      firstValueFrom(this.lab.photos()).catch(() => [] as LabPhotoListItem[]),
    ]);
    this.tours.set(tours.filter((t) => t.status === 'ready'));
    this.history.set(history);
    const asked = this.route.snapshot.queryParamMap.get('tour');
    if (asked && this.tours().some((t) => t._id === asked)) {
      this.pickTour.set(asked);
      this.onPickTour();
    }
  }

  signIn() {
    this.authModal.open(async () => {
      this.loading.set(true);
      await this.start();
      this.loading.set(false);
    });
  }

  goBack() { this.router.navigate(['/tabs/home']); }
  openTour(id: string | undefined | null) { if (id) this.router.navigate(['/tabs/home-tour', id]); }
  private fail(e: unknown, fallback: string): string {
    const m = (e as HttpErrorResponse)?.error?.message;
    return (Array.isArray(m) ? m[0] : m) || fallback;
  }

  // ────────────────────────────────────────────────────────────
  // Photos
  // ────────────────────────────────────────────────────────────

  onFiles(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    if (!/^image\//.test(f.type) && !/\.(heic|heif)$/i.test(f.name)) { this.toast.warning('Choose an image file.'); return; }
    if (f.size > 20 * 1024 * 1024) { this.toast.warning('That image is over 20 MB.'); return; }
    this.read(() => this.lab.readFile(f));
  }

  onDrop(e: DragEvent) {
    e.preventDefault();
    this.dragOver.set(false);
    this.onFiles(e.dataTransfer?.files ?? null);
  }

  async onPickTour() {
    this.tourPhotos.set([]);
    const id = this.pickTour();
    if (!id) return;
    const media = await firstValueFrom(this.apartments.media(id)).catch(() => null);
    if (this.pickTour() === id) this.tourPhotos.set(media?.photos ?? []);
  }

  readTourPhoto(index: number) {
    const tour = this.pickTour();
    if (tour) this.read(() => this.lab.readTourPhoto(tour, index));
  }

  openPhoto(hash: string) {
    if (this.photo()?.hash === hash) return;
    this.read(() => this.lab.photo(hash));
  }

  /** Reads the open photo again from scratch (the stored reading, scores and verdicts are replaced). */
  readAgain() {
    const p = this.photo();
    if (!p || !confirm('Read this photo again? Its current pieces, scores and verdicts are replaced.')) return;
    if (p.source) this.read(() => this.lab.readTourPhoto(p.source!.id, p.source!.index, true));
    else this.toast.warning('Upload the photo again to read it from scratch.');
  }

  private async read(call: () => ReturnType<FurnitureLabService['photo']>) {
    if (this.reading()) return;
    this.reading.set(true);
    this.readError.set(null);
    try {
      this.setPhoto(await firstValueFrom(call()));
      this.refreshHistory();
    } catch (e) {
      this.readError.set(this.fail(e, 'The photo could not be read. Please try again.'));
    } finally {
      this.reading.set(false);
    }
  }

  private setPhoto(p: LabPhoto) {
    const same = this.photo()?.hash === p.hash;
    this.photo.set(p);
    if (!same) {
      this.scored = {};
      // the stored scores were given for the stored recipes
      for (const piece of p.pieces) if (p.checks[piece.id]?.length) this.scored[piece.id] = JSON.stringify(p.models[piece.id]);
      this.showOriginal.set(false);
      this.selectedId.set(p.pieces[0]?.id ?? null);
      this.makeCrops(p);
    }
  }

  private refreshHistory() {
    firstValueFrom(this.lab.photos()).then((h) => this.history.set(h), () => undefined);
  }

  async removePhoto(item: LabPhotoListItem, e: Event) {
    e.stopPropagation();
    if (!confirm(`Remove "${item.name}" from the lab?`)) return;
    await firstValueFrom(this.lab.remove(item.hash)).catch(() => undefined);
    if (this.photo()?.hash === item.hash) { this.photo.set(null); this.selectedId.set(null); }
    this.refreshHistory();
  }

  select(id: string) {
    this.selectedId.set(id);
    this.showOriginal.set(false);
  }

  /** The piece cut out of the photo (with a margin), to look at next to its 3D model. */
  private makeCrops(p: LabPhoto) {
    this.crops.set({});
    const img = new Image();
    img.onload = () => {
      const out: Record<string, string> = {};
      for (const piece of p.pieces) {
        if (!piece.box) continue;
        const [y0, x0, y1, x1] = piece.box.map((v, i) => (v / 1000) * (i % 2 === 0 ? img.naturalHeight : img.naturalWidth));
        const mx = (x1 - x0) * 0.15, my = (y1 - y0) * 0.15;
        const sx = Math.max(0, x0 - mx), sy = Math.max(0, y0 - my);
        const sw = Math.min(img.naturalWidth - sx, x1 - x0 + 2 * mx), sh = Math.min(img.naturalHeight - sy, y1 - y0 + 2 * my);
        if (sw < 20 || sh < 20) continue;
        const canvas = document.createElement('canvas');
        const k = Math.min(1, 900 / Math.max(sw, sh));
        canvas.width = Math.round(sw * k);
        canvas.height = Math.round(sh * k);
        canvas.getContext('2d')?.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        out[piece.id] = canvas.toDataURL('image/jpeg', 0.9);
      }
      if (this.photo()?.hash === p.hash) this.crops.set(out);
    };
    img.src = p.image;
  }

  /** A piece's box as CSS percentages over the photo. */
  boxStyle(piece: LabPiece): Record<string, string> | null {
    if (!piece.box) return null;
    const [y0, x0, y1, x1] = piece.box;
    return { left: `${x0 / 10}%`, top: `${y0 / 10}%`, width: `${(x1 - x0) / 10}%`, height: `${(y1 - y0) / 10}%` };
  }

  verdictOf(id: string): LabVerdict | null { return this.photo()?.verdicts[id] ?? null; }
  scoreOf(id: string): number | null { return last(this.photo()?.checks[id])?.overall ?? null; }
  /** The shown score belongs to an older version of the piece. */
  stale(id: string): boolean {
    const p = this.photo();
    return !!p && this.scored[id] !== undefined && this.scored[id] !== JSON.stringify(p.models[id]);
  }
  band(score: number | null): 'good' | 'mid' | 'low' | 'none' {
    return score === null ? 'none' : score >= 85 ? 'good' : score >= 60 ? 'mid' : 'low';
  }
  sameAngle() {
    const piece = this.piece();
    if (piece) this.stage?.lookFrom(piece.view, piece.pitch);
  }
  /** Shows the AI the model from eight sides and takes the one it says the photo shows. */
  private async findSide(piece: LabPiece, model: FurnitureModel): Promise<LabPiece> {
    if (!this.stage) throw new Error('This browser cannot draw 3D here, so the piece cannot be compared.');
    const hash = this.photo()!.hash;
    this.showOriginal.set(false);
    this.draw(piece, model);
    const sheet = await this.stage.sides(SIDES, piece.pitch);
    const res = await firstValueFrom(this.lab.angle(hash, piece.id, SIDES, sheet));
    const turned = { ...piece, view: res.view };
    this.photo.update((x) => (x && x.hash === hash ? { ...x, pieces: x.pieces.map((q) => (q.id === piece.id ? turned : q)) } : x));
    this.angled.add(`${hash}|${piece.id}`);
    if (this.scored[piece.id] !== undefined && res.view !== piece.view) this.scored[piece.id] = '';
    return turned;
  }

  async findAngle() {
    const piece = this.piece(), p = this.photo();
    if (!piece || !p || this.busy()) return;
    this.busy.set('angle');
    this.progress.set('Finding the side the photo shows…');
    try {
      const turned = await this.findSide(piece, p.models[piece.id]);
      this.toast.success(`The photo shows it from ${turned.view}° round.`);
    } catch (e) {
      this.toast.error(this.fail(e, (e as Error)?.message || 'The angle could not be found. Please try again.'));
    } finally {
      this.busy.set(null);
      this.progress.set('');
    }
  }

  /**
   * "The photo shows the piece from here": takes the side the model is turned to now as the photo's angle.
   * Checks compare from that side, so a wrong angle would cost points the model does not deserve to lose.
   */
  useThisAngle() {
    const piece = this.piece(), p = this.photo();
    if (!piece || !p || !this.stage || this.busy()) return;
    const { view, pitch } = this.stage.angles();
    this.photo.update((x) => (x && x.hash === p.hash ? { ...x, pieces: x.pieces.map((q) => (q.id === piece.id ? { ...q, view, pitch } : q)) } : x));
    this.angled.add(`${p.hash}|${piece.id}`);
    // a score given from the old side no longer says much
    if (this.scored[piece.id] !== undefined) this.scored[piece.id] = '';
    firstValueFrom(this.lab.save(p.hash, { views: { [piece.id]: { view, pitch } } }))
      .then(() => this.toast.success('Angle saved. Checks now compare from this side.'), (e) => this.toast.error(this.fail(e, 'The angle could not be saved.')));
  }

  /** The recipe could not be built, so the catalog shape of that kind of furniture is shown instead. */
  stageFallback = signal(false);
  private draw(piece: LabPiece, model: FurnitureModel | null) {
    if (!this.stage) return;
    this.shown = this.keyOf(piece, model);
    this.stage.show(model, piece.kind, piece.view, piece.pitch);
    const fallback = this.stage.fallback;
    if (fallback !== this.stageFallback()) queueMicrotask(() => this.stageFallback.set(fallback));
  }

  // ── checking and improving ──

  /** One check of the current recipe: its score is stored; the correction it proposes is returned. */
  private async checkOnce(piece: LabPiece, model: FurnitureModel) {
    if (!this.stage) throw new Error('This browser cannot draw 3D here, so the piece cannot be compared.');
    const hash = this.photo()!.hash;
    this.showOriginal.set(false);
    this.setModel(hash, piece.id, model);
    this.draw(piece, model);
    const render = await this.stage.snapshot(piece.view, piece.pitch);
    const res = await firstValueFrom(this.lab.check(hash, piece.id, model, render));
    this.scored[piece.id] = JSON.stringify(model);
    const entry: LabCheckEntry = { ...res.score, differences: res.differences, at: new Date().toISOString() };
    this.photo.update((p) => (p && p.hash === hash ? { ...p, checks: { ...p.checks, [piece.id]: [...(p.checks[piece.id] ?? []), entry] } } : p));
    return res;
  }

  async check() {
    const piece = this.piece(), p = this.photo();
    if (!piece || !p || this.busy()) return;
    this.busy.set('check');
    this.progress.set('Comparing the model with the photo…');
    try {
      await this.checkOnce(piece, p.models[piece.id]);
    } catch (e) {
      this.toast.error(this.fail(e, (e as Error)?.message || 'The check failed. Please try again.'));
    } finally {
      this.busy.set(null);
      this.progress.set('');
      this.refreshHistory();
    }
  }

  /**
   * Lets the AI correct the piece up to ROUNDS times: each round it compares the current model with the photo,
   * scores it and writes a better one. The best-scoring version is kept, so a round that makes things worse
   * changes nothing.
   */
  async improve() {
    let piece = this.piece();
    const p = this.photo();
    if (!piece || !p || this.busy()) return;
    this.busy.set('improve');
    const hash = p.hash;
    let current = p.models[piece.id];
    let best = { model: current, score: -1 };
    try {
      // scores only mean something when model and photo are seen from the same side
      if (!this.angled.has(`${hash}|${piece.id}`)) {
        this.progress.set('Finding the side the photo shows…');
        piece = await this.findSide(piece, current);
      }
      for (let round = 0; round <= ROUNDS; round++) {
        this.progress.set(round < ROUNDS ? `Round ${round + 1} of ${ROUNDS}: comparing with the photo…` : 'Scoring the last version…');
        const res = await this.checkOnce(piece, current);
        if (res.score.overall > best.score) best = { model: current, score: res.score.overall };
        if (res.score.overall >= GOOD || !res.model || !res.changed || round === ROUNDS) break;
        current = res.model;
      }
      // the last entry in the list must be the kept version's score
      this.setModel(hash, piece.id, best.model);
      if (JSON.stringify(best.model) !== this.scored[piece.id]) {
        this.progress.set('Keeping the best version…');
        await this.checkOnce(piece, best.model);
      }
      await this.persist(hash, { models: { [piece.id]: best.model } });
      this.toast.success(`Best version kept: ${best.score}/100.`);
    } catch (e) {
      this.toast.error(this.fail(e, (e as Error)?.message || 'Improving failed. Please try again.'));
    } finally {
      this.busy.set(null);
      this.progress.set('');
      this.refreshHistory();
    }
  }

  private setModel(hash: string, id: string, model: FurnitureModel) {
    this.photo.update((p) => (p && p.hash === hash ? { ...p, models: { ...p.models, [id]: model } } : p));
  }

  private async persist(hash: string, body: Parameters<FurnitureLabService['save']>[1]) {
    const saved = await firstValueFrom(this.lab.save(hash, body));
    // keep this session's check list (the server has the same entries) and take the stored recipes and verdicts
    this.photo.update((p) => (p && p.hash === hash ? { ...p, models: saved.models, verdicts: saved.verdicts } : p));
  }

  // ── a person's corrections ──

  /** Size typed in centimetres: axis 0 = width, 1 = height, 2 = depth. */
  setSize(axis: 0 | 1 | 2, cm: number | string) {
    const piece = this.piece(), p = this.photo();
    const value = Number(cm);
    if (!piece || !p || !Number.isFinite(value) || value < 2 || value > 450) return;
    const model = p.models[piece.id];
    const size = [...model.size] as [number, number, number];
    size[axis] = value / 100;
    this.commit(piece.id, resizeModel(model, size));
  }

  setColour(hex: string) {
    const piece = this.piece(), p = this.photo();
    if (!piece || !p || !/^#[0-9a-f]{6}$/i.test(hex)) return;
    this.commit(piece.id, { ...p.models[piece.id], main: hex.toLowerCase() });
  }

  revert() {
    const piece = this.piece(), p = this.photo();
    if (piece && p) this.commit(piece.id, p.originals[piece.id]);
  }

  private commit(id: string, model: FurnitureModel) {
    const hash = this.photo()!.hash;
    this.showOriginal.set(false);
    this.setModel(hash, id, model);
    this.persist(hash, { models: { [id]: model } }).catch((e) => this.toast.error(this.fail(e, 'That change could not be saved.')));
  }

  /** What a person says about the piece; tapping the same answer again clears it. */
  setVerdict(v: LabVerdict) {
    const piece = this.piece(), p = this.photo();
    if (!piece || !p) return;
    const next = p.verdicts[piece.id] === v ? null : v;
    this.photo.update((x) => (x ? { ...x, verdicts: { ...x.verdicts, [piece.id]: next } } : x));
    this.persist(p.hash, { verdicts: { [piece.id]: next } }).then(() => this.refreshHistory(), (e) => this.toast.error(this.fail(e, 'That could not be saved.')));
  }

  async applyToTour() {
    const p = this.photo();
    if (!p?.source || this.busy()) return;
    if (!confirm('Write these pieces into the tour and rebuild it? Pieces marked "Wrong" are left out.')) return;
    this.busy.set('apply');
    this.progress.set('Rebuilding the tour…');
    try {
      const res = await firstValueFrom(this.lab.apply(p.hash));
      this.toast.success(`${res.pieces} piece${res.pieces === 1 ? '' : 's'} written to the tour.`);
    } catch (e) {
      this.toast.error(this.fail(e, 'The tour could not be updated.'));
    } finally {
      this.busy.set(null);
      this.progress.set('');
    }
  }

  cm(metres: number | undefined): number { return Math.round((metres ?? 0) * 100); }

  // ────────────────────────────────────────────────────────────
  // Floor plan
  // ────────────────────────────────────────────────────────────

  openPlanTab() {
    this.tab.set('plan');
    if (!this.planTour() && this.tours().length) {
      this.planTour.set(this.pickTour() || this.tours()[0]._id);
      this.loadPlan();
    }
  }

  async loadPlan() {
    const id = this.planTour();
    if (!id) return;
    this.planBusy.set('load');
    this.planError.set(null);
    try {
      this.setPlan(await firstValueFrom(this.lab.plan(id)));
    } catch (e) {
      this.plan.set(null);
      this.symbols.set([]);
      this.planError.set(this.fail(e, 'The plan could not be loaded.'));
    } finally {
      this.planBusy.set(null);
    }
  }

  private setPlan(plan: LabPlan) {
    this.plan.set(plan);
    this.symbols.set(plan.symbols.filter((s) => s.box_2d).map((s) => ({ ...s, key: this.nextKey++, changed: false, stale: false })));
    this.selectedKey.set(null);
    this.drawMode.set(false);
    this.draft.set(null);
  }

  /** A symbol's box in plan pixels: [x, y, w, h]. */
  rect(s: LabSymbol): [number, number, number, number] {
    const plan = this.plan()!, [y0, x0, y1, x1] = s.box_2d!;
    return [(x0 / 1000) * plan.width, (y0 / 1000) * plan.height, ((x1 - x0) / 1000) * plan.width, ((y1 - y0) / 1000) * plan.height];
  }

  /** Arrow from a symbol's middle towards the front read from the plan: "x1,y1 x2,y2", or null when it has none. */
  frontArrow(s: LabSymbol): { x1: number; y1: number; x2: number; y2: number } | null {
    if (!s.front) return null;
    const [x, y, w, h] = this.rect(s), v = FRONT_VEC[s.front];
    const cx = x + w / 2, cy = y + h / 2, reach = Math.abs(v[0]) * w * 0.5 + Math.abs(v[1]) * h * 0.5 + this.unit() * 3;
    return { x1: cx, y1: cy, x2: cx + v[0] * reach, y2: cy + v[1] * reach };
  }

  /** The piece as the builder placed it, in plan pixels: its outline and an arrow out of its front. */
  placedShape(s: EditSymbol): { points: string; x1: number; y1: number; x2: number; y2: number } | null {
    const plan = this.plan();
    if (!plan || !s.placed || s.stale) return null;
    const { metersPerPx: k, offsetX, offsetZ } = plan.frame;
    const { x, z, yaw, size } = s.placed;
    const front = [Math.sin(yaw), Math.cos(yaw)], right = [Math.cos(yaw), -Math.sin(yaw)];
    const px = (wx: number, wz: number) => [(wx + offsetX) / k, (wz + offsetZ) / k];
    const corner = (a: number, b: number) => px(x + right[0] * a * size[0] / 2 + front[0] * b * size[2] / 2, z + right[1] * a * size[0] / 2 + front[1] * b * size[2] / 2);
    const points = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)].map((c) => c.map((v) => v.toFixed(1)).join(',')).join(' ');
    const [x1, y1] = px(x, z), [x2, y2] = px(x + front[0] * (size[2] / 2 + 0.28), z + front[1] * (size[2] / 2 + 0.28));
    return { points, x1, y1, x2, y2 };
  }

  /** The builder turned the piece another way than the plan's symbol shows. */
  disagrees(s: EditSymbol): boolean {
    if (!s.front || !s.placed || s.stale) return false;
    const v = FRONT_VEC[s.front];
    return Math.sin(s.placed.yaw) * v[0] + Math.cos(s.placed.yaw) * v[1] < 0.5;
  }

  /**
   * The part of the plan image the home is on, with a margin: [x, y, w, h] in plan pixels. Plans often carry a
   * title block, a legend or wide white margins; the overlay zooms past them.
   */
  planView = computed<[number, number, number, number]>(() => {
    const plan = this.plan();
    if (!plan) return [0, 0, 1000, 1000];
    const { metersPerPx: k, offsetX, offsetZ } = plan.frame;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const room of plan.rooms) for (const r of room.rects) {
      x0 = Math.min(x0, (r[0] + offsetX) / k); y0 = Math.min(y0, (r[1] + offsetZ) / k);
      x1 = Math.max(x1, (r[2] + offsetX) / k); y1 = Math.max(y1, (r[3] + offsetZ) / k);
    }
    // symbols read outside every room must stay in sight: they are what a person has to fix
    for (const s of this.symbols()) {
      const [x, y, w, h] = this.rect(s);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h);
    }
    if (!Number.isFinite(x0) || x1 - x0 < 10 || y1 - y0 < 10) return [0, 0, plan.width, plan.height];
    const pad = Math.max(x1 - x0, y1 - y0) * 0.12;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(plan.width, x1 + pad); y1 = Math.min(plan.height, y1 + pad);
    return [x0, y0, x1 - x0, y1 - y0];
  });

  /** A length that looks the same on any plan size (about 1/200 of what is shown). */
  unit(): number { return Math.max(1, this.planView()[2] / 200); }

  selectSymbol(key: number, e?: Event) {
    e?.stopPropagation();
    if (this.drawMode()) return;
    this.selectedKey.set(this.selectedKey() === key ? null : key);
  }

  private patch(key: number, change: Partial<EditSymbol>) {
    this.symbols.update((list) => list.map((s) => (s.key === key ? { ...s, ...change, fixed: true, changed: true, stale: true } : s)));
  }

  setLabel(label: string) {
    const s = this.symbol();
    if (s) this.patch(s.key, { label, kind: label as FurnitureId });
  }

  setFront(front: PlanFront | null) {
    const s = this.symbol();
    if (s) this.patch(s.key, { front });
  }

  /** "This one is right as it is": keeps the reading and marks it checked. */
  confirmSymbol() {
    const s = this.symbol();
    if (!s) return;
    // a confirmed front is taken as given: the piece only turns when the builder had turned it another way
    this.symbols.update((list) => list.map((x) => (x.key === s.key ? { ...x, fixed: true, changed: x.changed || !x.fixed, stale: x.stale || this.disagrees(x) } : x)));
  }

  deleteSymbol() {
    const s = this.symbol();
    if (!s) return;
    this.symbols.update((list) => list.filter((x) => x.key !== s.key));
    this.selectedKey.set(null);
  }

  // ── drawing a missed piece ──
  private point(e: PointerEvent): { x: number; y: number } | null {
    const svg = this.planSvg?.nativeElement, plan = this.plan();
    if (!svg || !plan) return null;
    const r = svg.getBoundingClientRect(), [vx, vy, vw, vh] = this.planView();
    return { x: vx + ((e.clientX - r.left) / r.width) * vw, y: vy + ((e.clientY - r.top) / r.height) * vh };
  }

  onPlanDown(e: PointerEvent) {
    if (!this.drawMode()) { this.selectedKey.set(null); return; }
    const p = this.point(e);
    if (!p) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    this.draft.set({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  }

  onPlanMove(e: PointerEvent) {
    const d = this.draft(), p = this.point(e);
    if (d && p) this.draft.set({ ...d, x1: p.x, y1: p.y });
  }

  onPlanUp() {
    const d = this.draft(), plan = this.plan();
    this.draft.set(null);
    if (!d || !plan) return;
    const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
    if (x1 - x0 < plan.width * 0.01 || y1 - y0 < plan.height * 0.01) return; // a click, not a box
    const key = this.nextKey++;
    const box_2d = [y0 / plan.height, x0 / plan.width, y1 / plan.height, x1 / plan.width].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 1000));
    this.symbols.update((list) => [...list, { i: -1, key, label: 'armchair', kind: 'armchair', box_2d, front: null, fixed: true, placed: null, changed: true, stale: true }]);
    this.drawMode.set(false);
    this.selectedKey.set(key);
  }

  draftRect(): [number, number, number, number] | null {
    const d = this.draft();
    return d ? [Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0)] : null;
  }

  async savePlan() {
    const plan = this.plan();
    if (!plan || this.planBusy()) return;
    const furniture: LabPlanEntry[] = this.symbols().map((s) => ({ label: s.label, box_2d: s.box_2d!, front: s.front, ...(s.fixed ? { fixed: true } : {}) }));
    this.planBusy.set('save');
    try {
      this.setPlan(await firstValueFrom(this.lab.savePlan(plan.tour, furniture)));
      this.toast.success('Saved. The tour was rebuilt from the corrected plan.');
    } catch (e) {
      this.toast.error(this.fail(e, 'The corrections could not be saved.'));
    } finally {
      this.planBusy.set(null);
    }
  }

  async readPlanAgain() {
    const plan = this.plan();
    if (!plan || this.planBusy()) return;
    if (!confirm('Read the furniture on this plan again with the AI? Symbols you confirmed are kept; the tour is rebuilt.')) return;
    this.planBusy.set('read');
    try {
      this.setPlan(await firstValueFrom(this.lab.readPlan(plan.tour)));
      this.toast.success('The plan was read again.');
    } catch (e) {
      this.toast.error(this.fail(e, 'The plan could not be read. Please try again.'));
    } finally {
      this.planBusy.set(null);
    }
  }

  /** Confirms every symbol the builder placed the way the plan shows it, in one go. */
  confirmAgreeing() {
    this.symbols.update((list) => list.map((s) => (!s.fixed && s.placed && !this.disagrees(s) ? { ...s, fixed: true, changed: true } : s)));
  }
}
