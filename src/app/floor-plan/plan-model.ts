// Floor Plan Maker: the plan's data and the geometry behind it. Everything is in centimetres, y grows
// downwards (screen direction). A room is the INSIDE outline of its walls; the wall itself is drawn outside
// that outline, so two rooms placed `plan.snap` apart share one thin partition.

export interface Pt { x: number; y: number }

export interface PlanRoom {
  id: string;
  name: string;
  pts: Pt[];
  color: string;
  /** show the length of every wall inside the room */
  measure?: boolean;
  lockPos?: boolean;
  lockSize?: boolean;
  /** leave this room out of the floor's total area */
  noTotal?: boolean;
  note?: string;
}

/** A free-standing wall drawn by hand (a partition inside a room, a garden wall…). */
export interface PlanWall { id: string; a: Pt; b: Pt; thick: number }

export type OpeningKind =
  | 'door' | 'double-door' | 'sliding-door' | 'folding-door' | 'pocket-door' | 'garage-door' | 'opening'
  | 'window' | 'window-sliding' | 'window-fixed' | 'french-window';

export interface PlanOpening {
  id: string;
  kind: OpeningKind;
  /** host: a wall of a room (room + edge) or a free-standing wall */
  room?: string;
  edge?: number;
  wall?: string;
  /** centre of the opening along its host, 0..1 */
  t: number;
  w: number;
  h: number;
  /** height of the sill above the floor */
  sill: number;
  /** hinge on the other side */
  flip?: boolean;
  /** opens towards the outside of the room */
  out?: boolean;
  note?: string;
}

export interface PlanItem {
  id: string;
  sym: string;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  rot: number;
  mirror?: boolean;
  color?: string;
  name?: string;
  lockPos?: boolean;
  lockSize?: boolean;
  note?: string;
}

export type NoteKind = 'label' | 'number' | 'dim' | 'line' | 'dashed' | 'dotted' | 'arrow';

export interface PlanNote {
  id: string;
  kind: NoteKind;
  x: number;
  y: number;
  /** second point of a line, arrow or dimension */
  x2: number;
  y2: number;
  text?: string;
  size?: number;
  color?: string;
}

/** A picture to trace over (a scanned plan). */
/**
 * A picture on the sheet. One to trace lies under the plan. `ref` marks the picture a floor was read from: it is
 * shown only while it is selected, laid over the plan to compare the two, and never goes into an export.
 */
export interface PlanBackground { src: string; x: number; y: number; w: number; h: number; opacity: number; ref?: boolean }

export interface PlanFloor {
  id: string;
  name: string;
  height: number;
  rooms: PlanRoom[];
  walls: PlanWall[];
  openings: PlanOpening[];
  items: PlanItem[];
  notes: PlanNote[];
  bg?: PlanBackground;
}

export interface Plan {
  v: 1;
  title: string;
  address: string;
  note: string;
  /** thickness of outside walls */
  wallThick: number;
  /** thickness of the partition left between two rooms that snap together */
  snap: number;
  /** '' = the theme's wall colour */
  wallColor: string;
  floors: PlanFloor[];
}

export type Units = 'cm' | 'm' | 'mm' | 'ft' | 'in';

export const uid = (): string => Math.random().toString(36).slice(2, 10);

export const ROOM_COLORS = ['#f3eee2', '#e9e2d0', '#e3ebe4', '#dfe8ee', '#f0e2d8', '#ece6f0', '#f4f1d6', '#dcdfe2', '#ffffff', '#cfd8c4', '#c9d6df', '#e2c9b8'];
export const ITEM_COLORS = ['#ffffff', '#f3eee2', '#d9cbb3', '#b98e62', '#7a5236', '#9aa89a', '#6f8494', '#c98b5e', '#c56b4a', '#8e8680', '#3d4550', '#e8480c'];

export function newFloor(name: string, height = 270): PlanFloor {
  return { id: uid(), name, height, rooms: [], walls: [], openings: [], items: [], notes: [] };
}

export function newPlan(title: string, floorName: string): Plan {
  return { v: 1, title, address: '', note: '', wallThick: 30, snap: 10, wallColor: '', floors: [newFloor(floorName)] };
}

/** True when the value looks like a plan this version can open. */
export function isPlan(x: unknown): x is Plan {
  const p = x as Plan;
  return !!p && typeof p === 'object' && Array.isArray(p.floors) && p.floors.length > 0
    && p.floors.every((f) => f && Array.isArray(f.rooms) && Array.isArray(f.items) && Array.isArray(f.openings));
}

/** Fills in what an older or hand-edited file may miss, so the editor never meets `undefined`. */
export function repairPlan(p: Plan): Plan {
  const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
  p.v = 1;
  p.title = String(p.title ?? '');
  p.address = String(p.address ?? '');
  p.note = String(p.note ?? '');
  p.wallThick = Math.min(100, Math.max(5, num(p.wallThick, 30)));
  p.snap = Math.min(60, Math.max(2, num(p.snap, 10)));
  p.wallColor = safeColor(p.wallColor, '');
  for (const f of p.floors) {
    f.id ||= uid();
    f.name = String(f.name ?? '');
    f.height = num(f.height, 270);
    f.walls ||= [];
    f.notes ||= [];
    f.rooms = f.rooms.filter((r) => Array.isArray(r.pts) && r.pts.length >= 3);
    for (const r of f.rooms) { r.id ||= uid(); r.color = safeColor(r.color, ROOM_COLORS[0]); r.name = String(r.name ?? ''); }
    for (const i of f.items) { i.id ||= uid(); i.rot = num(i.rot, 0); i.h = num(i.h, 60); if (i.color) i.color = safeColor(i.color, '#ffffff'); }
    f.openings = f.openings.filter((o) => (o.room && f.rooms.some((r) => r.id === o.room)) || (o.wall && f.walls.some((w) => w.id === o.wall)));
    if (f.bg && !/^data:image\/(png|jpeg|webp);base64,/.test(f.bg.src)) delete f.bg;
  }
  return p;
}

/** Colours go into SVG attributes, so only plain hex is accepted. */
export function safeColor(c: unknown, fallback: string): string {
  return typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : fallback;
}

// ── vectors ─────────────────────────────────────────────────────────────────────────────────────────────

export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const round1 = (v: number): number => Math.round(v * 10) / 10;
/** Array.flatMap, which the project's language level does not have yet. */
export const flatMap = <T, U>(list: T[], fn: (v: T, i: number) => U[]): U[] => ([] as U[]).concat(...list.map(fn));

export function rotate(p: Pt, c: Pt, deg: number): Pt {
  const r = (deg * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r), dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cs - dy * sn, y: c.y + dx * sn + dy * cs };
}

/** Signed area: positive when the outline runs clockwise on screen. */
export function signedArea(pts: Pt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) s += cross(pts[i], pts[(i + 1) % pts.length]);
  return s / 2;
}
export const polyArea = (pts: Pt[]): number => Math.abs(signedArea(pts));

/** Rooms are always stored clockwise on screen, so "outside" is the same side of every wall. */
export function clockwise(pts: Pt[]): Pt[] {
  return signedArea(pts) < 0 ? [...pts].reverse() : pts;
}

export interface Box { x0: number; y0: number; x1: number; y1: number }

export function bbox(pts: Pt[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x0, y0, x1, y1 };
}

export function inPoly(p: Pt, pts: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Distance from a point to a segment, with where along the segment (0..1) the nearest point is. */
export function segDist(p: Pt, a: Pt, b: Pt): { d: number; t: number } {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2)) : 0;
  return { d: dist(p, lerp(a, b, t)), t };
}

/** Where a room's name sits: the middle of the room, or of its widest part when the middle is outside (L, U). */
export function labelPoint(pts: Pt[]): Pt {
  const b = bbox(pts);
  let best: { p: Pt; w: number } | null = null;
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const y = b.y0 + (b.y1 - b.y0) * f;
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      if ((p.y > y) !== (q.y > y)) xs.push(p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x));
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const w = xs[i + 1] - xs[i];
      // the middle line wins unless another one is clearly wider
      if (!best || w > best.w * 1.25) best = { p: { x: (xs[i] + xs[i + 1]) / 2, y }, w };
    }
  }
  return best?.p ?? { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
}

export interface Edge { a: Pt; b: Pt; u: Pt; n: Pt; len: number }

/** Wall `i` of an outline: from corner i to corner i+1, with its direction and its outward normal. */
export function edgeOf(pts: Pt[], i: number): Edge {
  const a = pts[((i % pts.length) + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
  const len = dist(a, b) || 1e-6;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  return { a, b, u, n: { x: u.y, y: -u.x }, len };
}

/** The outline moved outwards by `d` (the outer face of the walls), with mitred corners. */
export function offsetPoly(pts: Pt[], d: number): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const e0 = edgeOf(pts, i - 1), e1 = edgeOf(pts, i);
    const p0 = add(e0.a, mul(e0.n, d)), p1 = add(e1.a, mul(e1.n, d));
    const den = cross(e0.u, e1.u);
    if (Math.abs(den) < 1e-6) { out.push(add(pts[i], mul(e1.n, d))); continue; }
    const t = cross(sub(p1, p0), e1.u) / den;
    const m = add(p0, mul(e0.u, t));
    // a very sharp corner would shoot far away: cut it short
    if (dist(m, pts[i]) > Math.abs(d) * 4) {
      const dir = sub(m, pts[i]), l = Math.hypot(dir.x, dir.y) || 1;
      out.push(add(pts[i], mul(dir, (Math.abs(d) * 4) / l)));
    } else out.push(m);
  }
  return out;
}

// ── walls shared between rooms ──────────────────────────────────────────────────────────────────────────

export interface Span { s0: number; s1: number; th: number; /** the room on the other side, where the wall is shared */ room?: string }

/**
 * Wall `i` of a room cut into stretches of one thickness: the outside-wall thickness where nothing is
 * behind it, and the gap to the neighbour where another room's wall runs parallel just behind.
 */
export function edgeSpans(plan: Plan, floor: PlanFloor, room: PlanRoom, i: number): Span[] {
  const e = edgeOf(room.pts, i);
  const cuts: Span[] = [];
  for (const other of floor.rooms) {
    if (other.id === room.id) continue;
    for (let j = 0; j < other.pts.length; j++) {
      const f = edgeOf(other.pts, j);
      if (dot(e.n, f.n) > -0.995) continue;
      const gap = dot(sub(f.a, e.a), e.n);
      if (gap < 0.5 || gap > plan.wallThick + 0.5) continue;
      const sa = dot(sub(f.a, e.a), e.u), sb = dot(sub(f.b, e.a), e.u);
      const s0 = Math.max(0, Math.min(sa, sb)), s1 = Math.min(e.len, Math.max(sa, sb));
      if (s1 - s0 > 1) cuts.push({ s0, s1, th: gap, room: other.id });
    }
  }
  cuts.sort((p, q) => p.s0 - q.s0);
  const spans: Span[] = [];
  let at = 0;
  for (const c of cuts) {
    if (c.s1 <= at) continue;
    const s0 = Math.max(at, c.s0);
    if (s0 - at > 0.5) spans.push({ s0: at, s1: s0, th: plan.wallThick });
    spans.push({ s0, s1: c.s1, th: c.th, room: c.room });
    at = c.s1;
  }
  if (e.len - at > 0.5 || !spans.length) spans.push({ s0: at, s1: e.len, th: plan.wallThick });
  return spans;
}

export function thickAt(plan: Plan, floor: PlanFloor, room: PlanRoom, i: number, s: number): number {
  const spans = edgeSpans(plan, floor, room, i);
  return (spans.find((p) => s >= p.s0 - 0.01 && s <= p.s1 + 0.01) ?? spans[0]).th;
}

// ── openings ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Where an opening sits: `c` is its centre on the inner face of the wall, `u` runs along the wall, `n`
 * points through the wall (outwards for a room), `th` is the wall thickness there, `len` the host's length.
 */
export interface Frame { c: Pt; u: Pt; n: Pt; th: number; len: number }

export function openingFrame(plan: Plan, floor: PlanFloor, o: PlanOpening): Frame | null {
  if (o.wall) {
    const w = floor.walls.find((x) => x.id === o.wall);
    if (!w) return null;
    const len = dist(w.a, w.b) || 1e-6;
    const u = { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len }, n = { x: u.y, y: -u.x };
    return { c: add(lerp(w.a, w.b, o.t), mul(n, -w.thick / 2)), u, n, th: w.thick, len };
  }
  const room = floor.rooms.find((r) => r.id === o.room);
  if (!room || o.edge === undefined) return null;
  const e = edgeOf(room.pts, o.edge);
  return { c: lerp(e.a, e.b, o.t), u: e.u, n: e.n, th: thickAt(plan, floor, room, o.edge, o.t * e.len), len: e.len };
}

/** The four corners of an opening's hole through the wall. */
export function openingCorners(f: Frame, w: number): Pt[] {
  const h = mul(f.u, w / 2), t = mul(f.n, f.th);
  return [sub(f.c, h), add(f.c, h), add(add(f.c, h), t), add(sub(f.c, h), t)];
}

export interface Host { room?: string; edge?: number; wall?: string; t: number; d: number }

/** The wall nearest to a point: where a door or window dropped there would go. */
export function nearestHost(plan: Plan, floor: PlanFloor, p: Pt, reach: number): Host | null {
  let best: Host | null = null;
  for (const r of floor.rooms) {
    for (let i = 0; i < r.pts.length; i++) {
      const e = edgeOf(r.pts, i);
      // the wall body is on the outer side of the line: measure from its middle
      const mid = mul(e.n, Math.min(plan.wallThick, 20) / 2);
      const h = segDist(p, add(e.a, mid), add(e.b, mid));
      if (h.d < reach && (!best || h.d < best.d)) best = { room: r.id, edge: i, t: h.t, d: h.d };
    }
  }
  for (const w of floor.walls) {
    const h = segDist(p, w.a, w.b);
    if (h.d < reach && (!best || h.d < best.d)) best = { wall: w.id, t: h.t, d: h.d };
  }
  return best;
}

/** Puts an opening on a host and keeps all of it on the wall. */
export function attach(plan: Plan, floor: PlanFloor, o: PlanOpening, h: Host): void {
  o.room = h.room; o.edge = h.edge; o.wall = h.wall; o.t = h.t;
  if (!o.wall) delete o.wall;
  if (!o.room) { delete o.room; delete o.edge; }
  clampOpening(plan, floor, o);
}

export function clampOpening(plan: Plan, floor: PlanFloor, o: PlanOpening): void {
  const f = openingFrame(plan, floor, o);
  if (!f) return;
  const half = Math.min(0.5, o.w / 2 / f.len);
  o.t = Math.min(1 - half, Math.max(half, o.t));
}

/** Openings remember a wall by its number, so they are put back by position after a room's corners change. */
export function keepOpenings(plan: Plan, floor: PlanFloor, room: PlanRoom, change: () => void, map: (p: Pt) => Pt = (p) => p): void {
  const mine = floor.openings.filter((o) => o.room === room.id);
  const where = mine.map((o) => openingFrame(plan, floor, o)?.c ?? null);
  change();
  mine.forEach((o, k) => {
    const p = where[k];
    if (!p) return;
    const q = map(p);
    let best: Host | null = null;
    for (let i = 0; i < room.pts.length; i++) {
      const e = edgeOf(room.pts, i), h = segDist(q, e.a, e.b);
      if (!best || h.d < best.d) best = { room: room.id, edge: i, t: h.t, d: h.d };
    }
    if (best) attach(plan, floor, o, best);
  });
}

// ── rooms ───────────────────────────────────────────────────────────────────────────────────────────────

export type RoomShape = 'rect' | 'l' | 'u' | 't';

/** The ready-made room outlines, centred on `c`. */
export function roomShape(shape: RoomShape, c: Pt): Pt[] {
  const P = (list: number[][], w: number, h: number): Pt[] => list.map(([x, y]) => ({ x: c.x + x - w / 2, y: c.y + y - h / 2 }));
  switch (shape) {
    case 'l': return P([[0, 0], [300, 0], [300, 220], [520, 220], [520, 460], [0, 460]], 520, 460);
    case 'u': return P([[0, 0], [200, 0], [200, 240], [420, 240], [420, 0], [620, 0], [620, 460], [0, 460]], 620, 460);
    case 't': return P([[0, 0], [620, 0], [620, 220], [420, 220], [420, 460], [200, 460], [200, 220], [0, 220]], 620, 460);
    default: return P([[0, 0], [400, 0], [400, 400], [0, 400]], 400, 400);
  }
}

export function addCorner(plan: Plan, floor: PlanFloor, room: PlanRoom, edge: number): void {
  const e = edgeOf(room.pts, edge);
  keepOpenings(plan, floor, room, () => room.pts.splice(edge + 1, 0, lerp(e.a, e.b, 0.5)));
}

export function removeCorner(plan: Plan, floor: PlanFloor, room: PlanRoom, corner: number): boolean {
  if (room.pts.length <= 3) return false;
  keepOpenings(plan, floor, room, () => room.pts.splice(corner, 1));
  return true;
}

/** Moves one wall in or out; the walls at its ends stretch with it. */
export function pushEdge(room: PlanRoom, edge: number, by: number): void {
  const e = edgeOf(room.pts, edge), n = room.pts.length, d = mul(e.n, by);
  room.pts[edge] = add(room.pts[edge], d);
  room.pts[(edge + 1) % n] = add(room.pts[(edge + 1) % n], d);
}

/** Sets a wall's length by moving the wall at its far end, so right angles stay right. */
export function setEdgeLength(room: PlanRoom, edge: number, length: number): void {
  const n = room.pts.length, e = edgeOf(room.pts, edge), next = edgeOf(room.pts, edge + 1);
  const d = mul(e.u, Math.max(5, length) - e.len);
  room.pts[(edge + 1) % n] = add(room.pts[(edge + 1) % n], d);
  // a far wall that runs along this one cannot be pushed sideways: only the corner moves then
  if (n > 3 && Math.abs(dot(e.u, next.u)) < 0.97) room.pts[(edge + 2) % n] = add(room.pts[(edge + 2) % n], d);
}

export function resizeRoom(room: PlanRoom, w: number, h: number): void {
  const b = bbox(room.pts), sx = Math.max(20, w) / Math.max(1, b.x1 - b.x0), sy = Math.max(20, h) / Math.max(1, b.y1 - b.y0);
  room.pts = room.pts.map((p) => ({ x: round1(b.x0 + (p.x - b.x0) * sx), y: round1(b.y0 + (p.y - b.y0) * sy) }));
}

export function rotateRoom(room: PlanRoom, deg: number): void {
  const b = bbox(room.pts), c = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  room.pts = room.pts.map((p) => { const q = rotate(p, c, deg); return { x: round1(q.x), y: round1(q.y) }; });
}

export function mirrorRoom(plan: Plan, floor: PlanFloor, room: PlanRoom): void {
  const b = bbox(room.pts), flip = (p: Pt): Pt => ({ x: b.x0 + b.x1 - p.x, y: p.y });
  keepOpenings(plan, floor, room, () => { room.pts = clockwise(room.pts.map(flip)); }, flip);
  for (const o of floor.openings) if (o.room === room.id) o.flip = !o.flip;
}

export function floorArea(floor: PlanFloor): number {
  return floor.rooms.reduce((s, r) => s + (r.noTotal ? 0 : polyArea(r.pts)), 0);
}

// ── snapping ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * How far to nudge a room being moved so its walls line up with the neighbours': either leaving the
 * partition gap between two facing walls, or putting two walls on one line.
 */
export function snapRoom(plan: Plan, floor: PlanFloor, room: PlanRoom, tol: number): Pt {
  const fix = { x: 0, y: 0 };
  let first: Pt | null = null;
  for (let pass = 0; pass < 2; pass++) {
    let best: { v: Pt; n: Pt; size: number } | null = null;
    for (let i = 0; i < room.pts.length; i++) {
      const e = edgeOf(room.pts, i);
      // the second pass only looks across the first correction, so it cannot undo it
      if (first && Math.abs(dot(e.n, first)) > 0.5) continue;
      const a = add(e.a, fix);
      for (const other of floor.rooms) {
        if (other.id === room.id) continue;
        for (let j = 0; j < other.pts.length; j++) {
          const f = edgeOf(other.pts, j), facing = dot(e.n, f.n);
          if (Math.abs(facing) < 0.995) continue;
          const gap = dot(sub(f.a, a), e.n);
          const sa = dot(sub(f.a, a), e.u), sb = dot(sub(f.b, a), e.u);
          const near = Math.min(sa, sb) < e.len + plan.wallThick * 2 && Math.max(sa, sb) > -plan.wallThick * 2;
          if (!near) continue;
          const want = facing < 0 ? gap - plan.snap : gap;
          if (Math.abs(want) < tol && (!best || Math.abs(want) < best.size)) best = { v: mul(e.n, want), n: e.n, size: Math.abs(want) };
        }
      }
    }
    if (!best) break;
    fix.x += best.v.x; fix.y += best.v.y;
    first = best.n;
  }
  return fix;
}

/** The same for one wall being pushed: how much further to move it along its normal. */
export function snapEdge(plan: Plan, floor: PlanFloor, room: PlanRoom, edge: number, tol: number): number {
  const e = edgeOf(room.pts, edge);
  let best = 0, size = tol;
  for (const other of floor.rooms) {
    if (other.id === room.id) continue;
    for (let j = 0; j < other.pts.length; j++) {
      const f = edgeOf(other.pts, j), facing = dot(e.n, f.n);
      if (Math.abs(facing) < 0.995) continue;
      const gap = dot(sub(f.a, e.a), e.n), want = facing < 0 ? gap - plan.snap : gap;
      if (Math.abs(want) < size) { size = Math.abs(want); best = want; }
    }
  }
  return best;
}

/** Lines a corner being dragged up with its two neighbours (keeps walls square) and with the grid. */
export function snapCorner(room: PlanRoom, corner: number, p: Pt, tol: number, grid: number): Pt {
  const n = room.pts.length, prev = room.pts[(corner - 1 + n) % n], next = room.pts[(corner + 1) % n];
  const q = { ...p };
  let sx = false, sy = false;
  for (const o of [prev, next]) {
    if (!sx && Math.abs(q.x - o.x) < tol) { q.x = o.x; sx = true; }
    if (!sy && Math.abs(q.y - o.y) < tol) { q.y = o.y; sy = true; }
  }
  if (grid > 0) {
    if (!sx) q.x = Math.round(q.x / grid) * grid;
    if (!sy) q.y = Math.round(q.y / grid) * grid;
  }
  return q;
}

/** Slides a piece of furniture flat against a wall when it is dragged close to one. */
export function snapItem(floor: PlanFloor, item: PlanItem, tol: number): Pt {
  const r = (item.rot * Math.PI) / 180, ax = { x: Math.cos(r), y: Math.sin(r) }, ay = { x: -Math.sin(r), y: Math.cos(r) };
  const fix = { x: 0, y: 0 };
  let first: Pt | null = null;
  for (let pass = 0; pass < 2; pass++) {
    let best: { v: Pt; n: Pt; size: number } | null = null;
    const c = { x: item.x + fix.x, y: item.y + fix.y };
    const test = (a: Pt, u: Pt, inward: Pt, len: number) => {
      if (first && Math.abs(dot(inward, first)) > 0.5) return;
      const along = dot(sub(c, a), u);
      if (along < -5 || along > len + 5) return;
      const reach = Math.abs(dot(ax, inward)) * item.w / 2 + Math.abs(dot(ay, inward)) * item.d / 2;
      const want = reach - dot(sub(c, a), inward);
      if (Math.abs(want) < tol && (!best || Math.abs(want) < best.size)) best = { v: mul(inward, want), n: inward, size: Math.abs(want) };
    };
    for (const room of floor.rooms) {
      for (let i = 0; i < room.pts.length; i++) { const e = edgeOf(room.pts, i); test(e.a, e.u, mul(e.n, -1), e.len); }
    }
    for (const w of floor.walls) {
      const len = dist(w.a, w.b) || 1e-6, u = mul(sub(w.b, w.a), 1 / len), n = { x: u.y, y: -u.x };
      test(add(w.a, mul(n, w.thick / 2)), u, n, len);
      test(sub(w.a, mul(n, w.thick / 2)), u, mul(n, -1), len);
    }
    if (!best) break;
    const b: { v: Pt; n: Pt } = best;
    fix.x += b.v.x; fix.y += b.v.y;
    first = b.n;
  }
  return fix;
}

// ── items ───────────────────────────────────────────────────────────────────────────────────────────────

export function itemCorners(i: { x: number; y: number; w: number; d: number; rot: number }): Pt[] {
  const c = { x: i.x, y: i.y };
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => rotate({ x: i.x + (sx * i.w) / 2, y: i.y + (sy * i.d) / 2 }, c, i.rot));
}

export function hitItem(i: PlanItem, p: Pt, pad = 0): boolean {
  const q = rotate(p, { x: i.x, y: i.y }, -i.rot);
  return Math.abs(q.x - i.x) <= i.w / 2 + pad && Math.abs(q.y - i.y) <= i.d / 2 + pad;
}

// ── dimension chains ────────────────────────────────────────────────────────────────────────────────────

export interface Chain { side: 'top' | 'bottom' | 'left' | 'right'; stops: number[] }

/**
 * The measurements drawn around the plan. For each side: the corners of the outside walls that face that
 * side, in order, with the wall thickness at both ends. The renderer draws them as a chain of lengths.
 */
export function dimChains(plan: Plan, floor: PlanFloor): { chains: Chain[]; box: Box } | null {
  if (!floor.rooms.length) return null;
  const all = flatMap(floor.rooms, (r) => r.pts), b = bbox(all), T = plan.wallThick;
  const sides: { side: Chain['side']; n: Pt; horizontal: boolean }[] = [
    { side: 'top', n: { x: 0, y: -1 }, horizontal: true }, { side: 'bottom', n: { x: 0, y: 1 }, horizontal: true },
    { side: 'left', n: { x: -1, y: 0 }, horizontal: false }, { side: 'right', n: { x: 1, y: 0 }, horizontal: false },
  ];
  const chains: Chain[] = [];
  for (const s of sides) {
    const stops: number[] = [];
    for (const r of floor.rooms) {
      for (let i = 0; i < r.pts.length; i++) {
        const e = edgeOf(r.pts, i);
        if (dot(e.n, s.n) < 0.9) continue;
        // a wall with a neighbour right behind it is a partition, not an outside wall
        if (edgeSpans(plan, floor, r, i).every((p) => p.th < T - 0.5)) continue;
        stops.push(s.horizontal ? e.a.x : e.a.y, s.horizontal ? e.b.x : e.b.y);
      }
    }
    const lo = s.horizontal ? b.x0 : b.y0, hi = s.horizontal ? b.x1 : b.y1;
    stops.push(lo, hi);
    stops.sort((p, q) => p - q);
    const tidy: number[] = [lo - T];
    for (const v of stops) if (v - tidy[tidy.length - 1] > 1) tidy.push(v);
    tidy.push(hi + T);
    chains.push({ side: s.side, stops: tidy });
  }
  return { chains, box: { x0: b.x0 - T, y0: b.y0 - T, x1: b.x1 + T, y1: b.y1 + T } };
}

// ── numbers the user reads and types ────────────────────────────────────────────────────────────────────

export const UNIT_LABEL: Record<Units, string> = { cm: 'cm', m: 'm', mm: 'mm', ft: 'ft', in: 'in' };

/** A length as it is written on the drawing (no unit, like a real dimension line). */
export function fmtLen(cm: number, u: Units): string {
  switch (u) {
    case 'm': return (cm / 100).toFixed(2);
    case 'mm': return String(Math.round(cm * 10));
    case 'in': return `${Math.round((cm / 2.54) * 10) / 10}"`;
    case 'ft': {
      const inches = Math.round(cm / 2.54), ft = Math.floor(inches / 12), rest = inches - ft * 12;
      return rest ? `${ft}' ${rest}"` : `${ft}'`;
    }
    default: return String(Math.round(cm));
  }
}

/** The same with its unit, for panels and inputs. */
export function fmtLenUnit(cm: number, u: Units): string {
  return u === 'ft' || u === 'in' ? fmtLen(cm, u) : `${fmtLen(cm, u)} ${UNIT_LABEL[u]}`;
}

/** Reads what the user typed: a bare number is in the current unit; `4m`, `13' 2"`, `250 cm` also work. */
export function parseLen(text: string, u: Units): number | null {
  const s = String(text).trim().toLowerCase().replace(',', '.');
  const feet = /^(\d+(?:\.\d+)?)\s*(?:'|ft)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in)?)?$/.exec(s);
  if (feet) return (parseFloat(feet[1]) * 12 + parseFloat(feet[2] ?? '0')) * 2.54;
  const m = /^(-?\d+(?:\.\d+)?)\s*(mm|cm|m|in|")?$/.exec(s);
  if (!m) return null;
  const v = parseFloat(m[1]), unit = m[2] === '"' ? 'in' : (m[2] as Units | undefined) ?? u;
  const k = unit === 'm' ? 100 : unit === 'mm' ? 0.1 : unit === 'in' ? 2.54 : unit === 'ft' ? 30.48 : 1;
  const cm = v * k;
  return isFinite(cm) ? cm : null;
}

export function fmtArea(cm2: number, u: Units): string {
  if (u === 'ft' || u === 'in') return `${Math.round((cm2 / 929.0304) * 10) / 10} ft²`;
  return `${parseFloat((cm2 / 10000).toFixed(2))} m²`;
}
