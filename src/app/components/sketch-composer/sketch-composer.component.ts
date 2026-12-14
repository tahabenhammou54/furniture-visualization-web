import {
  AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, NgZone, OnDestroy, Output,
  ViewChild, computed, inject, signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  addOutline, removeOutline, arrowUndoOutline, arrowRedoOutline, imageOutline, imagesOutline, cloudUploadOutline,
  gridOutline, magnetOutline, scanOutline, copyOutline, trashOutline, lockClosedOutline, lockOpenOutline,
  swapHorizontalOutline, cropOutline, refreshOutline, closeOutline, layersOutline, chevronUpOutline,
  chevronDownOutline, colorWandOutline, checkmark, cubeOutline, expandOutline, eyeOutline, sparklesOutline,
} from 'ionicons/icons';
import { PhotoPickerComponent } from '../photo-picker/photo-picker.component';
import { RoomGalleryComponent } from '../room-gallery/room-gallery.component';
import { PRESET_FURNITURE, PresetFurniture } from '../../models/build-room.model';
import { PresetRoom } from '../../models/generation.model';
import {
  DEFAULT_ASPECT, SketchAsset, SketchItem, SketchState, fullSize, heightFor, loadImage,
  removePlainBackground, uid,
} from '../../models/sketch.model';
import { GenerationService } from '../../services/generation.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { urlToFile } from '../../utils/image.utils';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { firstValueFrom } from 'rxjs';

type Gesture = 'move' | 'scale' | 'rotate' | 'crop-l' | 'crop-r' | 'crop-t' | 'crop-b';
type Drawer = null | 'catalogue' | 'rooms';

interface Guide { axis: 'x' | 'y'; at: number; }

export const SKETCH_MAX_ITEMS = 8;
const HISTORY_LIMIT = 60;
const SNAP = 1.2; // % of the canvas

/**
 * Layout editor for Sketch mode: paste furniture photos onto a room photo,
 * arrange them, and hand the layout to the AI.
 *
 * State lives in the parent (`state` / `stateChange`) so it survives wizard
 * navigation. Object URLs inside the state are owned by the parent page.
 */
@Component({
  selector: 'app-sketch-composer',
  standalone: true,
  imports: [CommonModule, FormsModule, IonIcon, PhotoPickerComponent, RoomGalleryComponent, TranslatePipe],
  templateUrl: './sketch-composer.component.html',
  styleUrls: ['./sketch-composer.component.scss'],
})
export class SketchComposerComponent implements AfterViewInit, OnDestroy {
  private zone = inject(NgZone);
  private generation = inject(GenerationService);
  private auth = inject(AuthService);
  private toast = inject(ToastService);

  @Input() set state(v: SketchState) {
    if (v === this.lastEmitted) return;
    this.bg.set(v.bg);
    this.assets.set(v.assets);
    this.items.set(v.items);
  }
  @Output() stateChange = new EventEmitter<SketchState>();
  /** Object URLs created here; the page owns them and revokes them when it is destroyed. */
  @Output() urlsCreated = new EventEmitter<string[]>();

  @ViewChild('viewport') private viewportRef?: ElementRef<HTMLDivElement>;
  @ViewChild('canvas') private canvasRef?: ElementRef<HTMLDivElement>;
  @ViewChild('bgPicker') private bgPicker?: PhotoPickerComponent;
  @ViewChild('itemPicker') private itemPicker?: PhotoPickerComponent;

  readonly maxItems = SKETCH_MAX_ITEMS;
  readonly catalogue = PRESET_FURNITURE;
  readonly catalogueFilters = ['all', 'seating', 'tables', 'beds', 'storage', 'lighting', 'decor'] as const;

  bg = signal<SketchState['bg']>(null);
  assets = signal<SketchAsset[]>([]);
  items = signal<SketchItem[]>([]);

  selectedId = signal<string | null>(null);
  cropMode = signal(false);
  snapOn = signal(true);
  gridOn = signal(false);
  zoom = signal(1);
  fitWidth = signal(0);
  guides = signal<Guide[]>([]);
  activeGesture = signal<Gesture | null>(null);
  drawer = signal<Drawer>(null);
  catalogueFilter = signal<string>('all');
  busy = signal<string | null>(null); // id of the item being processed (cut-out)
  loadingCatalogueId = signal<string | null>(null);
  pickerBusy = signal(false);

  private past: SketchItem[][] = [];
  private future: SketchItem[][] = [];
  canUndo = signal(false);
  canRedo = signal(false);

  private lastEmitted: SketchState | null = null;
  private resizeObs?: ResizeObserver;

  aspect = computed(() => { const b = this.bg(); return b ? b.w / b.h : DEFAULT_ASPECT; });
  selected = computed(() => this.items().find((i) => i.id === this.selectedId()) ?? null);
  selectedIndex = computed(() => this.items().findIndex((i) => i.id === this.selectedId()));
  canvasWidth = computed(() => Math.max(120, this.fitWidth() * this.zoom()));
  filteredCatalogue = computed(() => {
    const f = this.catalogueFilter();
    return f === 'all' ? this.catalogue : this.catalogue.filter((p) => p.category === f);
  });
  assetUse = computed(() => {
    const m = new Map<string, number>();
    for (const it of this.items()) m.set(it.assetId, (m.get(it.assetId) ?? 0) + 1);
    return m;
  });

  constructor() {
    addIcons({
      addOutline, removeOutline, arrowUndoOutline, arrowRedoOutline, imageOutline, imagesOutline, cloudUploadOutline,
      gridOutline, magnetOutline, scanOutline, copyOutline, trashOutline, lockClosedOutline, lockOpenOutline,
      swapHorizontalOutline, cropOutline, refreshOutline, closeOutline, layersOutline, chevronUpOutline,
      chevronDownOutline, colorWandOutline, checkmark, cubeOutline, expandOutline, eyeOutline, sparklesOutline,
    });
  }

  ngAfterViewInit(): void {
    const vp = this.viewportRef?.nativeElement;
    if (!vp) return;
    this.resizeObs = new ResizeObserver(() => this.zone.run(() => this.measure()));
    this.resizeObs.observe(vp);
    this.measure();
  }

  ngOnDestroy(): void {
    this.resizeObs?.disconnect();
    this.detach?.();
  }

  /** Canvas width that fits the viewport (both width and a max height). */
  private measure(): void {
    const vp = this.viewportRef?.nativeElement;
    if (!vp) return;
    const pad = 36; // viewport padding (handles stick out of the canvas)
    const maxH = Math.min(window.innerHeight * 0.62, 640) - pad;
    this.fitWidth.set(Math.max(120, Math.min(vp.clientWidth - pad, maxH * this.aspect())));
  }

  // ── State plumbing ────────────────────────────────────────────────────────
  private emit(): void {
    const s: SketchState = { bg: this.bg(), assets: this.assets(), items: this.items() };
    this.lastEmitted = s;
    this.stateChange.emit(s);
  }

  /** Saves the current items for undo, then applies `fn`. */
  private change(fn: (items: SketchItem[]) => SketchItem[]): void {
    this.snapshot();
    this.items.set(fn(this.items()));
    this.emit();
  }

  private snapshot(): void {
    this.past.push(this.items());
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
    this.syncHistory();
  }

  private syncHistory(): void {
    this.canUndo.set(this.past.length > 0);
    this.canRedo.set(this.future.length > 0);
  }

  undo(): void {
    const prev = this.past.pop();
    if (!prev) return;
    this.future.push(this.items());
    this.items.set(prev);
    if (!prev.some((i) => i.id === this.selectedId())) this.selectedId.set(null);
    this.syncHistory();
    this.emit();
  }

  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.items());
    this.items.set(next);
    this.syncHistory();
    this.emit();
  }

  private patch(id: string, p: Partial<SketchItem>): void {
    this.items.update((list) => list.map((i) => (i.id === id ? { ...i, ...p } : i)));
  }

  // ── Background ────────────────────────────────────────────────────────────
  openBgPicker(): void { this.bgPicker?.openModal(); }

  async onBgFile(file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      this.urlsCreated.emit([url]);
      this.bg.set({ file, url, w: img.naturalWidth, h: img.naturalHeight });
      this.measure();
      this.emit();
    } catch {
      URL.revokeObjectURL(url);
      this.toast.error('Could not read that image.');
    }
  }

  async onPresetRoom(room: PresetRoom): Promise<void> {
    this.drawer.set(null);
    this.pickerBusy.set(true);
    try {
      const file = await urlToFile(room.fullUrl ?? room.thumbnailUrl, `${room.id}.jpg`);
      await this.onBgFile(file);
    } catch {
      this.toast.warning('Could not load preset room.');
    } finally {
      this.pickerBusy.set(false);
    }
  }

  // ── Furniture assets ──────────────────────────────────────────────────────
  openItemPicker(): void {
    if (this.items().length >= this.maxItems) { this.toast.warning(`Up to ${this.maxItems} pieces per sketch.`); return; }
    this.itemPicker?.openModal();
  }

  async onItemFile(file: File, name?: string): Promise<void> {
    const asset = await this.makeAsset(file, name ?? this.cleanName(file.name), false);
    if (!asset) return;
    this.assets.update((a) => [...a, asset]);
    const itemId = this.place(asset);
    // Cut the piece out right away so it sits on the room instead of a photo rectangle.
    if (itemId) this.queueCutout(itemId);
  }

  /** Auto cut-outs run one at a time so the busy spinner and the API stay sane. */
  private cutoutQueue: Promise<void> = Promise.resolve();
  private queueCutout(itemId: string): void {
    this.cutoutQueue = this.cutoutQueue.then(() => this.removeBackgroundFor(itemId, true)).catch(() => undefined);
  }

  async addFromCatalogue(p: PresetFurniture): Promise<void> {
    if (this.items().length >= this.maxItems) { this.toast.warning(`Up to ${this.maxItems} pieces per sketch.`); return; }
    this.loadingCatalogueId.set(p.id);
    try {
      const file = await urlToFile(p.fullUrl ?? p.thumbnailUrl, `${p.id}.jpg`);
      await this.onItemFile(file, p.name);
      this.drawer.set(null);
    } catch {
      this.toast.warning('Could not load that piece.');
    } finally {
      this.loadingCatalogueId.set(null);
    }
  }

  private async makeAsset(file: File, name: string, cutout: boolean): Promise<SketchAsset | null> {
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      this.urlsCreated.emit([url]);
      return { id: uid(), name, file, url, natW: img.naturalWidth, natH: img.naturalHeight, cutout };
    } catch {
      URL.revokeObjectURL(url);
      this.toast.error('Could not read that image.');
      return null;
    }
  }

  /** Drops an asset on the canvas, centred, a third of the width wide. */
  place(asset: SketchAsset): string | null {
    if (this.items().length >= this.maxItems) { this.toast.warning(`Up to ${this.maxItems} pieces per sketch.`); return null; }
    let w = 32;
    let h = heightFor(w, asset.natW, asset.natH, this.aspect());
    if (h > 70) { w *= 70 / h; h = 70; }
    const n = this.items().length;
    const item: SketchItem = {
      id: uid(), assetId: asset.id, name: asset.name,
      x: 50 - w / 2 + (n % 4) * 3, y: Math.min(96 - h, 55 - h / 2 + (n % 4) * 3), w, h,
      cropL: 0, cropR: 0, cropT: 0, cropB: 0, rotation: 0, rotY: 0, flipX: false, opacity: 1, locked: false,
    };
    this.change((list) => [...list, item]);
    this.selectedId.set(item.id);
    this.cropMode.set(false);
    return item.id;
  }

  removeAsset(assetId: string): void {
    this.change((list) => list.filter((i) => i.assetId !== assetId));
    this.assets.update((a) => a.filter((x) => x.id !== assetId));
    if (this.selected() && this.selected()!.assetId === assetId) this.selectedId.set(null);
    this.emit();
  }

  assetUrl(id: string): string { return this.assets().find((a) => a.id === id)?.url ?? ''; }
  isCutout(id: string): boolean { return !!this.assets().find((a) => a.id === id)?.cutout; }

  private cleanName(file: string): string {
    const base = file.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
    return /^(img|image|photo|pxl|dsc|screenshot)\b/i.test(base) || base.length < 2 ? 'Furniture piece' : base;
  }

  // ── Selection & item actions ──────────────────────────────────────────────
  select(id: string | null): void {
    if (id !== this.selectedId()) this.cropMode.set(false);
    this.selectedId.set(id);
  }

  remove(id = this.selectedId()): void {
    if (!id) return;
    this.change((list) => list.filter((i) => i.id !== id));
    this.selectedId.set(null);
  }

  duplicate(id = this.selectedId()): void {
    const it = this.items().find((i) => i.id === id);
    if (!it || this.items().length >= this.maxItems) return;
    const copy: SketchItem = { ...it, id: uid(), x: Math.min(it.x + 4, 100 - it.w), y: Math.min(it.y + 4, 100 - it.h), locked: false };
    this.change((list) => [...list, copy]);
    this.selectedId.set(copy.id);
  }

  toggleLock(): void {
    const it = this.selected();
    if (it) this.change((l) => l.map((i) => (i.id === it.id ? { ...i, locked: !i.locked } : i)));
  }

  flip(): void {
    const it = this.selected();
    if (it) this.change((l) => l.map((i) => (i.id === it.id ? { ...i, flipX: !i.flipX } : i)));
  }

  /** Moves the selected item in the stack. `to` = 'front' | 'back' | +1 | -1. */
  arrange(to: 'front' | 'back' | 1 | -1): void {
    const id = this.selectedId();
    if (!id) return;
    this.change((list) => {
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) return list;
      const next = [...list];
      const [it] = next.splice(i, 1);
      const j = to === 'front' ? next.length : to === 'back' ? 0 : Math.max(0, Math.min(next.length, i + to));
      next.splice(j, 0, it);
      return next;
    });
  }

  resetTransform(): void {
    const it = this.selected();
    if (!it) return;
    const asset = this.assets().find((a) => a.id === it.assetId);
    if (!asset) return;
    const h = heightFor(it.w, asset.natW, asset.natH, this.aspect());
    this.change((l) => l.map((i) => (i.id === it.id
      ? { ...i, h, cropL: 0, cropR: 0, cropT: 0, cropB: 0, rotation: 0, rotY: 0, flipX: false, opacity: 1 }
      : i)));
  }

  rename(value: string): void {
    const it = this.selected();
    if (it && value !== it.name) this.change((l) => l.map((i) => (i.id === it.id ? { ...i, name: value.slice(0, 60) } : i)));
  }

  /** Slider input: live update without a history entry per tick. */
  private sliderSnapshotTaken = false;
  sliderInput(prop: 'size' | 'rotation' | 'rotY' | 'opacity', raw: string | number): void {
    const it = this.selected();
    if (!it) return;
    if (!this.sliderSnapshotTaken) { this.snapshot(); this.sliderSnapshotTaken = true; }
    const v = +raw;
    if (prop === 'size') {
      const k = v / it.w;
      const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
      this.patch(it.id, { w: v, h: it.h * k, x: cx - v / 2, y: cy - (it.h * k) / 2 });
    } else {
      this.patch(it.id, { [prop]: v } as Partial<SketchItem>);
    }
  }
  sliderDone(): void { this.sliderSnapshotTaken = false; this.emit(); }

  async removeBackground(): Promise<void> {
    const it = this.selected();
    if (it) await this.removeBackgroundFor(it.id, false);
  }

  /** `silent`: automatic run after adding a piece — no warning if the photo can't be separated. */
  private async removeBackgroundFor(itemId: string, silent: boolean): Promise<void> {
    const it = this.items().find((i) => i.id === itemId);
    if (!it) return;
    const asset = this.assets().find((a) => a.id === it.assetId);
    if (!asset || asset.cutout) return;
    this.busy.set(it.id);
    try {
      let out: File | null = null;
      if (this.auth.token) {
        try {
          const blob = await firstValueFrom(this.generation.cutout(asset.file));
          if (blob && blob.size > 0 && blob.type.startsWith('image/')) {
            out = new File([blob], `${asset.name}-cutout.png`, { type: 'image/png' });
          }
        } catch { /* fall back to the local remover */ }
      }
      if (!out) out = await removePlainBackground(asset.file);
      if (!out) {
        if (!silent) this.toast.warning('Could not separate this piece from its background. Try a photo on a plain backdrop.');
        return;
      }
      if (!this.assets().some((a) => a.id === asset.id)) return; // removed while we worked
      const url = URL.createObjectURL(out);
      this.urlsCreated.emit([url]);
      // The cut-out is trimmed to the piece, so its proportions change:
      // keep each placed copy's width and base (feet stay put), refit the height, drop old crops.
      const img = await loadImage(url).catch(() => null);
      const natW = img?.naturalWidth || asset.natW;
      const natH = img?.naturalHeight || asset.natH;
      const updated: SketchAsset = { ...asset, file: out, url, natW, natH, cutout: true };
      this.assets.update((list) => list.map((a) => (a.id === asset.id ? updated : a)));
      this.change((l) => l.map((i) => {
        if (i.assetId !== asset.id) return i;
        const h = heightFor(i.w, natW, natH, this.aspect());
        return { ...i, y: i.y + i.h - h, h, cropL: 0, cropR: 0, cropT: 0, cropB: 0 };
      }));
    } finally {
      this.busy.set(null);
    }
  }

  // ── Zoom / view ───────────────────────────────────────────────────────────
  zoomBy(d: number): void { this.zoom.set(Math.max(0.5, Math.min(3, Math.round((this.zoom() + d) * 4) / 4))); }
  zoomFit(): void { this.zoom.set(1); }

  // ── Pointer gestures ──────────────────────────────────────────────────────
  private detach?: () => void;

  begin(e: PointerEvent, item: SketchItem, kind: Gesture): void {
    if (e.button !== undefined && e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    this.select(item.id);
    if (item.locked) return;
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const start = { ...item };
    const before = this.items();
    const px0 = e.clientX, py0 = e.clientY;
    const cxPx = rect.left + ((item.x + item.w / 2) / 100) * rect.width;
    const cyPx = rect.top + ((item.y + item.h / 2) / 100) * rect.height;
    const d0 = Math.hypot(px0 - cxPx, py0 - cyPx) || 1;
    const a0 = Math.atan2(py0 - cyPx, px0 - cxPx);
    const { fw, fh } = fullSize(item);
    let moved = false;
    this.activeGesture.set(kind);

    const onMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const dx = ((ev.clientX - px0) / rect.width) * 100;
      const dy = ((ev.clientY - py0) / rect.height) * 100;
      if (!moved && Math.abs(ev.clientX - px0) + Math.abs(ev.clientY - py0) < 2) return;
      moved = true;
      this.zone.run(() => {
        switch (kind) {
          case 'move': {
            let x = start.x + dx, y = start.y + dy;
            const g: Guide[] = [];
            if (this.snapOn() && !ev.altKey) ({ x, y } = this.snap(start, x, y, g));
            x = Math.max(-start.w * 0.6, Math.min(100 - start.w * 0.4, x));
            y = Math.max(-start.h * 0.6, Math.min(100 - start.h * 0.4, y));
            this.guides.set(g);
            this.patch(item.id, { x, y });
            break;
          }
          case 'scale': {
            const d = Math.hypot(ev.clientX - cxPx, ev.clientY - cyPx);
            const k = Math.max(0.08, Math.min(6, d / d0));
            const w = Math.max(4, Math.min(140, start.w * k));
            const kk = w / start.w;
            const h = start.h * kk;
            const cx = start.x + start.w / 2, cy = start.y + start.h / 2;
            this.patch(item.id, { w, h, x: cx - w / 2, y: cy - h / 2 });
            break;
          }
          case 'rotate': {
            let deg = start.rotation + ((Math.atan2(ev.clientY - cyPx, ev.clientX - cxPx) - a0) * 180) / Math.PI;
            deg = ((deg + 540) % 360) - 180;
            if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
            else for (const m of [-180, -90, 0, 90, 180]) if (Math.abs(deg - m) < 4) deg = m;
            this.patch(item.id, { rotation: deg });
            break;
          }
          default:
            this.patch(item.id, this.cropPatch(kind, start, fw, fh, dx, dy));
        }
      });
    };
    const onUp = () => {
      this.detach?.();
      this.zone.run(() => {
        this.activeGesture.set(null);
        this.guides.set([]);
        if (moved) {
          this.past.push(before);
          if (this.past.length > HISTORY_LIMIT) this.past.shift();
          this.future = [];
          this.syncHistory();
          this.emit();
        }
      });
    };
    this.zone.runOutsideAngular(() => {
      document.addEventListener('pointermove', onMove, { passive: false });
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onUp);
    });
    this.detach = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      this.detach = undefined;
    };
  }

  private cropPatch(kind: Gesture, s: SketchItem, fw: number, fh: number, dx: number, dy: number): Partial<SketchItem> {
    const MIN = 0.08;
    if (kind === 'crop-l') {
      const c = Math.max(0, Math.min(1 - s.cropR - MIN, s.cropL + dx / fw));
      return { cropL: c, x: s.x + (c - s.cropL) * fw, w: s.w - (c - s.cropL) * fw };
    }
    if (kind === 'crop-r') {
      const c = Math.max(0, Math.min(1 - s.cropL - MIN, s.cropR - dx / fw));
      return { cropR: c, w: s.w - (c - s.cropR) * fw };
    }
    if (kind === 'crop-t') {
      const c = Math.max(0, Math.min(1 - s.cropB - MIN, s.cropT + dy / fh));
      return { cropT: c, y: s.y + (c - s.cropT) * fh, h: s.h - (c - s.cropT) * fh };
    }
    const c = Math.max(0, Math.min(1 - s.cropT - MIN, s.cropB - dy / fh));
    return { cropB: c, h: s.h - (c - s.cropB) * fh };
  }

  /** Snaps an item's edges/centre to the canvas and other items. */
  private snap(it: SketchItem, x: number, y: number, guides: Guide[]): { x: number; y: number } {
    const xs = [0, 50, 100], ys = [0, 50, 100];
    for (const o of this.items()) {
      if (o.id === it.id) continue;
      xs.push(o.x, o.x + o.w / 2, o.x + o.w);
      ys.push(o.y, o.y + o.h / 2, o.y + o.h);
    }
    const best = (pos: number, size: number, lines: number[]) => {
      let bestD = SNAP, out: { v: number; at: number } | null = null;
      for (const off of [0, size / 2, size]) {
        for (const l of lines) {
          const d = Math.abs(pos + off - l);
          if (d < bestD) { bestD = d; out = { v: l - off, at: l }; }
        }
      }
      return out;
    };
    const bx = best(x, it.w, xs);
    const by = best(y, it.h, ys);
    if (bx) { x = bx.v; guides.push({ axis: 'x', at: bx.at }); }
    if (by) { y = by.v; guides.push({ axis: 'y', at: by.at }); }
    return { x, y };
  }

  // ── Rendering helpers ─────────────────────────────────────────────────────
  innerTransform(it: SketchItem): string {
    return `perspective(900px) rotateY(${it.rotY}deg) scaleX(${it.flipX ? -1 : 1})`;
  }
  imgStyle(it: SketchItem): Record<string, string> {
    const dw = Math.max(0.05, 1 - it.cropL - it.cropR), dh = Math.max(0.05, 1 - it.cropT - it.cropB);
    return {
      left: `${(-it.cropL / dw) * 100}%`,
      top: `${(-it.cropT / dh) * 100}%`,
      width: `${100 / dw}%`,
      height: `${100 / dh}%`,
    };
  }

  // ── Keyboard ──────────────────────────────────────────────────────────────
  @HostListener('keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.redo(); return; }
    const it = this.selected();
    if (!it) return;
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); this.duplicate(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.remove(); return; }
    if (e.key === 'Escape') { this.select(null); return; }
    if (e.key === ']') { this.arrange(1); return; }
    if (e.key === '[') { this.arrange(-1); return; }
    const step = e.shiftKey ? 5 : 0.5;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (d[e.key] && !it.locked) {
      e.preventDefault();
      this.change((l) => l.map((i) => (i.id === it.id ? { ...i, x: i.x + d[e.key][0], y: i.y + d[e.key][1] } : i)));
    }
  }

  trackById = (_: number, i: { id: string }) => i.id;
}
