// Floor Plan Maker, the AI copilot: the editor's half of the chat. The server's text model never draws; it
// reads a description of the sheet (the scene, built here) and answers with small edits: "add a room against
// the east wall of r2", "a door between r1 and r3", "a sofa on the south wall of r1". This file carries those
// edits out on the plan, with the geometry worked out by code: rooms are set a partition apart and may not
// overlap, a door goes where two rooms really share a wall, furniture slides to the nearest free place. An edit
// that cannot be done leaves the plan as it was and says why, so the model can put it right in a second round.
import {
  Box, Edge, Plan, PlanFloor, PlanItem, PlanOpening, PlanRoom, Pt, ROOM_COLORS, bbox, clampOpening, dot, edgeOf, edgeSpans, inPoly, itemCorners,
  newFloor, openingFrame, polyArea, pushEdge, round1, safeColor, snapRoom, sub, uid,
} from './plan-model';
import { OPENING, PlanSymbol, SYMBOL, isWindow } from './plan-symbols';
import { FLOOR_COLOR } from './plan-generate';

export type Side = 'N' | 'E' | 'S' | 'W';
/** One edit, as the server returns it (already checked there; read defensively all the same). */
export interface CopilotOp { op: string; [key: string]: string | number | boolean | undefined }
export interface OpResult { op: string; ok: boolean; note: string }
export interface ApplyOutcome { results: OpResult[]; done: number; failed: number; floorIndex: number }

/**
 * Short names for the things on the sheet (r3, o12, i7, f2), kept for the whole chat so "r3" means the same
 * room from one message to the next.
 */
export interface CopilotRefs { ref: Map<string, string>; id: Map<string, string>; n: { [kind: string]: number } }
export const newRefs = (): CopilotRefs => ({ ref: new Map<string, string>(), id: new Map<string, string>(), n: { r: 0, o: 0, i: 0, f: 0 } });

function refOf(refs: CopilotRefs, kind: 'r' | 'o' | 'i' | 'f', id: string): string {
  let r = refs.ref.get(id);
  if (!r) { r = kind + ++refs.n[kind]; refs.ref.set(id, r); refs.id.set(r, id); }
  return r;
}

const MIN_ROOM = 60, MAX_FLOORS = 8, MAX_SCENE_ITEMS = 160;
const SIDES: Side[] = ['N', 'E', 'S', 'W'];
const NORMAL: Record<Side, Pt> = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };
const SIDE_ROT: Record<Side, number> = { N: 0, E: 90, S: 180, W: 270 };
const STRETCHY = new Set(['wardrobe', 'counter', 'tv-unit', 'bookshelf', 'dresser', 'desk', 'closet', 'bench', 'rug', 'shelf', 'drawers']);
const BEDS = new Set(['bed-double', 'bed-king', 'bed-single']);
/** What "remove all the furniture" leaves alone. */
const FIXED_CATS = new Set(['structure', 'annotation', 'electrical', 'safety']);

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const sideOf = (n: Pt): Side => (Math.abs(n.x) > Math.abs(n.y) ? (n.x > 0 ? 'E' : 'W') : n.y > 0 ? 'S' : 'N');
const isSide = (v: unknown): v is Side => v === 'N' || v === 'E' || v === 'S' || v === 'W';
const numOf = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) ? v : undefined);
const strOf = (v: unknown): string => (typeof v === 'string' ? v : '');
const rectPts = (x: number, y: number, w: number, d: number): Pt[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + d }, { x, y: y + d }];
const isRect = (pts: Pt[]): boolean => pts.length === 4 && pts.every((p, i) => { const q = pts[(i + 1) % 4]; return Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5; });
const boxHits = (a: Box, b: Box): boolean => a.x0 < b.x1 - 1 && a.x1 > b.x0 + 1 && a.y0 < b.y1 - 1 && a.y1 > b.y0 + 1;

/** An edge runs from its west (or north) end when it is not `reversed`: "at" is always counted from that end. */
const reversed = (e: Edge): boolean => e.u.x < -0.01 || (Math.abs(e.u.x) <= 0.01 && e.u.y < 0);
const along = (e: Edge, at: number): number => (reversed(e) ? 1 - at : at) * e.len;
const atOf = (e: Edge, s: number): number => { const t = clamp(s / e.len, 0, 1); return reversed(e) ? 1 - t : t; };

/** The room on the other side of the wall where a door or window sits; undefined when it faces the outside. */
function behind(plan: Plan, f: PlanFloor, o: PlanOpening): string | undefined {
  const host = o.room ? f.rooms.find((r) => r.id === o.room) : undefined;
  if (!host || o.edge === undefined) return undefined;
  const s = o.t * edgeOf(host.pts, o.edge).len;
  return edgeSpans(plan, f, host, o.edge).find((p) => s >= p.s0 - 0.01 && s <= p.s1 + 0.01)?.room;
}

/** The longest wall of a room that faces `side`, or -1. */
function edgeOn(room: PlanRoom, side: Side): number {
  let best = -1, len = 0;
  for (let i = 0; i < room.pts.length; i++) {
    const e = edgeOf(room.pts, i);
    if (dot(e.n, NORMAL[side]) > 0.7 && e.len > len) { best = i; len = e.len; }
  }
  return best;
}

// ── the scene: what the model is told about the sheet ───────────────────────────────────────────────────

export interface Scene {
  title: string; floor: string; selected: string; wall: number;
  floors: {
    id: string; name: string;
    rooms: { id: string; name: string; x: number; y: number; w: number; d: number; rect: boolean; area: number }[];
    openings: { id: string; kind: string; room: string; side: Side; at: number; w: number; to: string }[];
    items: { id: string; sym: string; room: string; x: number; y: number; w: number; d: number; rot: number }[];
  }[];
}

/** `selected` is the id of the room, opening or piece picked on the sheet, if any. */
export function buildScene(plan: Plan, floorIndex: number, selected: string | null, refs: CopilotRefs): Scene {
  const floors = plan.floors.map((f) => {
    const rooms = f.rooms.map((r) => {
      const b = bbox(r.pts);
      return { id: refOf(refs, 'r', r.id), name: r.name, x: Math.round(b.x0), y: Math.round(b.y0), w: Math.round(b.x1 - b.x0), d: Math.round(b.y1 - b.y0), rect: isRect(r.pts), area: Math.round(polyArea(r.pts) / 1000) / 10 };
    });
    const openings: Scene['floors'][number]['openings'] = [];
    for (const o of f.openings) {
      const room = o.room ? f.rooms.find((r) => r.id === o.room) : undefined;
      if (!room || o.edge === undefined) continue;
      const e = edgeOf(room.pts, o.edge), other = behind(plan, f, o);
      openings.push({ id: refOf(refs, 'o', o.id), kind: o.kind, room: refOf(refs, 'r', room.id), side: sideOf(e.n), at: Math.round(atOf(e, o.t * e.len) * 100) / 100, w: Math.round(o.w), to: other ? refOf(refs, 'r', other) : 'outside' });
    }
    const items = f.items.slice(0, MAX_SCENE_ITEMS).map((i) => {
      const room = f.rooms.find((r) => inPoly({ x: i.x, y: i.y }, r.pts));
      return { id: refOf(refs, 'i', i.id), sym: i.sym, room: room ? refOf(refs, 'r', room.id) : '', x: Math.round(i.x), y: Math.round(i.y), w: Math.round(i.w), d: Math.round(i.d), rot: Math.round(i.rot) };
    });
    return { id: refOf(refs, 'f', f.id), name: f.name, rooms, openings, items };
  });
  const shown = plan.floors[Math.min(floorIndex, plan.floors.length - 1)];
  return { title: plan.title, floor: refOf(refs, 'f', shown.id), selected: selected ? (refs.ref.get(selected) ?? '') : '', wall: plan.snap, floors };
}

// ── carrying the edits out ──────────────────────────────────────────────────────────────────────────────

/** An edit that cannot be done as asked; the message is for the model. */
class Nope extends Error {
  constructor(public readonly why: string) { super(why); }
}

interface Ctx {
  plan: Plan; refs: CopilotRefs; floorId: string;
  /** what the answer made, by the id the model gave it (n1 → the real id) */
  made: Map<string, string>;
  /** doors that led outside until a room of this answer was put behind them, by the pair of rooms they now join */
  adopted: Map<string, string>;
}
const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const cur = (c: Ctx): PlanFloor => c.plan.floors.find((f) => f.id === c.floorId) ?? c.plan.floors[0];
const realId = (c: Ctx, ref: unknown): string => { const r = strOf(ref); return c.made.get(r) ?? c.refs.id.get(r) ?? ''; };
const label = (r: PlanRoom): string => `"${r.name || 'room'}"`;

function floorBy(c: Ctx, ref: unknown): PlanFloor {
  const id = realId(c, ref), f = c.plan.floors.find((x) => x.id === id);
  if (!f) throw new Nope(`there is no floor ${strOf(ref)}`);
  return f;
}
function roomBy(c: Ctx, ref: unknown): { f: PlanFloor; room: PlanRoom } {
  const id = realId(c, ref);
  for (const f of c.plan.floors) { const room = f.rooms.find((r) => r.id === id); if (room) return { f, room }; }
  throw new Nope(`there is no room ${strOf(ref)} on the sheet`);
}
function openingBy(c: Ctx, ref: unknown): { f: PlanFloor; o: PlanOpening } {
  const id = realId(c, ref);
  for (const f of c.plan.floors) { const o = f.openings.find((x) => x.id === id); if (o) return { f, o }; }
  throw new Nope(`there is no door or window ${strOf(ref)} on the sheet`);
}
function itemBy(c: Ctx, ref: unknown): { f: PlanFloor; item: PlanItem } {
  const id = realId(c, ref);
  for (const f of c.plan.floors) { const item = f.items.find((x) => x.id === id); if (item) return { f, item }; }
  throw new Nope(`there is no piece ${strOf(ref)} on the sheet`);
}

/** The plan as text, to put it back when an edit fails half-way. Pictures to trace stay where they are. */
const freeze = (plan: Plan): string => JSON.stringify(plan, (k, v) => (k === 'bg' ? undefined : v));
function thaw(plan: Plan, s: string): void {
  const bgs = new Map<string, PlanFloor['bg']>();
  for (const f of plan.floors) if (f.bg) bgs.set(f.id, f.bg);
  const old = JSON.parse(s) as Plan;
  for (const f of old.floors) { const bg = bgs.get(f.id); if (bg) f.bg = bg; }
  Object.assign(plan, old);
}

/** True when the insides of two rooms overlap (walls that touch do not count). */
function overlaps(a: Pt[], b: Pt[]): boolean {
  const A = bbox(a), B = bbox(b), x0 = Math.max(A.x0, B.x0), y0 = Math.max(A.y0, B.y0), x1 = Math.min(A.x1, B.x1), y1 = Math.min(A.y1, B.y1);
  if (x1 - x0 <= 1 || y1 - y0 <= 1) return false;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const p = { x: x0 + ((x1 - x0) * (i + 0.5)) / 5, y: y0 + ((y1 - y0) * (j + 0.5)) / 5 };
      if (inPoly(p, a) && inPoly(p, b)) return true;
    }
  }
  return false;
}
const blocker = (f: PlanFloor, pts: Pt[], except: PlanRoom[] = []): PlanRoom | null => f.rooms.find((r) => except.indexOf(r) < 0 && overlaps(pts, r.pts)) ?? null;

/** Where a room of w × d goes when it is set against one wall of a box. */
function beside(b: Box, side: Side, align: string, w: number, d: number, gap: number): Pt {
  const slide = (lo: number, hi: number, size: number) => (align === 'end' ? hi - size : align === 'center' ? (lo + hi) / 2 - size / 2 : lo);
  if (side === 'E') return { x: b.x1 + gap, y: slide(b.y0, b.y1, d) };
  if (side === 'W') return { x: b.x0 - gap - w, y: slide(b.y0, b.y1, d) };
  if (side === 'S') return { x: slide(b.x0, b.x1, w), y: b.y1 + gap };
  return { x: slide(b.x0, b.x1, w), y: b.y0 - gap - d };
}

/** The first free place against the target, trying the wall and the alignment asked for first. */
function besideFree(f: PlanFloor, target: PlanRoom, op: CopilotOp, w: number, d: number, gap: number, moving: PlanRoom | null): Pt {
  const sides = isSide(op['side']) ? [op['side']] : (['E', 'S', 'W', 'N'] as Side[]);
  const first = strOf(op['align']) || 'start', aligns = [first, 'start', 'end', 'center'].filter((a, i, all) => all.indexOf(a) === i);
  let inWay: PlanRoom | null = null;
  for (const side of sides) {
    for (const align of aligns) {
      const p = beside(bbox(target.pts), side, align, w, d, gap), hit = blocker(f, rectPts(p.x, p.y, w, d), moving ? [moving] : []);
      if (!hit) return { x: Math.round(p.x), y: Math.round(p.y) };
      inWay = inWay ?? hit;
    }
  }
  throw new Nope(`there is no free place for a ${w} x ${d} cm room against ${isSide(op['side']) ? `the ${op['side']} wall` : 'any wall'} of ${label(target)}: ${inWay ? label(inWay) : 'another room'} is in the way`);
}

/**
 * Tidies the walls of a room that was just placed: a wall closer to a neighbour than one partition (or a
 * little inside it) is pulled in, and a wall that stops a few centimetres short of, or past, the line of a
 * neighbour's wall is put on that line, so outside walls run straight.
 */
function trim(plan: Plan, f: PlanFloor, room: PlanRoom): void {
  for (let i = 0; i < room.pts.length; i++) {
    const e = edgeOf(room.pts, i), reach = plan.wallThick * 2;
    let need = 0, crowded = false, line = 0, off = 20;
    for (const other of f.rooms) {
      if (other === room) continue;
      for (let j = 0; j < other.pts.length; j++) {
        const o = edgeOf(other.pts, j), facing = dot(e.n, o.n);
        if (Math.abs(facing) < 0.995) continue;
        const gap = dot(sub(o.a, e.a), e.n), sa = dot(sub(o.a, e.a), e.u), sb = dot(sub(o.b, e.a), e.u), lo = Math.min(sa, sb), hi = Math.max(sa, sb);
        if (facing < 0) {
          if (gap < -40 || gap >= plan.snap + 25 || Math.min(e.len, hi) - Math.max(0, lo) < 5) continue;
          crowded = true;
          if (gap < plan.snap - 0.5) need = Math.min(need, gap - plan.snap);
        } else if (Math.abs(gap) >= 0.5 && Math.abs(gap) < off && lo < e.len + reach && hi > -reach) { off = Math.abs(gap); line = gap; }
      }
    }
    if (need < 0) pushEdge(room, i, need);
    else if (line && !crowded) pushEdge(room, i, line);
  }
  room.pts = room.pts.map((p) => ({ x: round1(p.x), y: round1(p.y) }));
}

/** The doors of a floor that lead outside. */
const outsideDoors = (plan: Plan, f: PlanFloor): PlanOpening[] => f.openings.filter((o) => !isWindow(o.kind) && !!o.room && !behind(plan, f, o));
/** Remembers which of those doors now lead into a room: the model's next "add a door between them" is already done. */
function adopt(c: Ctx, f: PlanFloor, was: PlanOpening[]): void {
  for (const o of was) {
    const other = f.openings.indexOf(o) >= 0 ? behind(c.plan, f, o) : undefined;
    if (other && o.room) c.adopted.set(pairKey(o.room, other), o.id);
  }
}

/** Takes out the windows that no longer face the outside because one of these rooms now stands behind them. */
function dropBlindWindows(plan: Plan, f: PlanFloor, rooms: PlanRoom[]): string {
  const gone = f.openings.filter((o) => {
    if (!isWindow(o.kind) || !o.room) return false;
    const other = behind(plan, f, o);
    return !!other && rooms.some((r) => r.id === other || r.id === o.room);
  });
  if (!gone.length) return '';
  f.openings = f.openings.filter((o) => gone.indexOf(o) < 0);
  return gone.length === 1 ? 'a window that no longer faced the outside was removed' : `${gone.length} windows that no longer faced the outside were removed`;
}

/** Moves a room with the furniture, notes and free walls standing in it. Doors and windows follow by themselves. */
function translate(f: PlanFloor, room: PlanRoom, dx: number, dy: number): void {
  if (!dx && !dy) return;
  for (const i of f.items) if (inPoly({ x: i.x, y: i.y }, room.pts)) { i.x = round1(i.x + dx); i.y = round1(i.y + dy); }
  for (const n of f.notes) if (inPoly({ x: n.x, y: n.y }, room.pts)) { n.x += dx; n.y += dy; n.x2 += dx; n.y2 += dy; }
  for (const w of f.walls) if (inPoly(w.a, room.pts) && inPoly(w.b, room.pts)) { w.a = { x: w.a.x + dx, y: w.a.y + dy }; w.b = { x: w.b.x + dx, y: w.b.y + dy }; }
  room.pts = room.pts.map((p) => ({ x: round1(p.x + dx), y: round1(p.y + dy) }));
}

/** Moves one wall of a room by `by` (outwards when positive): its doors and windows stay where they are in the world. */
function shiftWall(plan: Plan, f: PlanFloor, room: PlanRoom, i: number, by: number): void {
  const before = room.pts.map((p) => ({ ...p })), e = edgeOf(before, i);
  const mine = f.openings.filter((o) => o.room === room.id);
  const where = mine.map((o) => openingFrame(plan, f, o)?.c ?? null);
  // furniture standing at that wall goes with it; furniture the wall would run over is pushed in
  for (const it of f.items) {
    if (it.lockPos || !inPoly({ x: it.x, y: it.y }, before)) continue;
    const r = (it.rot * Math.PI) / 180, ax = { x: Math.cos(r), y: Math.sin(r) }, ay = { x: -Math.sin(r), y: Math.cos(r) };
    const reach = (Math.abs(dot(ax, e.n)) * it.w) / 2 + (Math.abs(dot(ay, e.n)) * it.d) / 2;
    const space = -dot(sub({ x: it.x, y: it.y }, e.a), e.n) - reach;
    const move = space < 15 ? by : by < 0 && space < -by ? by + space : 0;
    if (move) { it.x = round1(it.x + e.n.x * move); it.y = round1(it.y + e.n.y * move); }
  }
  pushEdge(room, i, by);
  room.pts = room.pts.map((p) => ({ x: round1(p.x), y: round1(p.y) }));
  mine.forEach((o, k) => {
    const c = where[k];
    if (!c || o.edge === undefined) return;
    const ne = edgeOf(room.pts, o.edge);
    o.t = clamp(dot(sub(c, ne.a), ne.u) / ne.len, 0, 1);
    if (o.w > ne.len - 10) o.w = Math.max(30, ne.len - 20);
    clampOpening(plan, f, o);
  });
}

// ── doors and windows ───────────────────────────────────────────────────────────────────────────────────

type Run = [number, number];
function cut(list: Run[], lo: number, hi: number): Run[] {
  const out: Run[] = [];
  for (const [a, b] of list) {
    if (hi <= a || lo >= b) { out.push([a, b]); continue; }
    if (lo > a) out.push([a, lo]);
    if (hi < b) out.push([hi, b]);
  }
  return out;
}

/**
 * The stretches of wall `i` of a room where one more door or window fits: the part shared with room `want`
 * (or facing the outside when `want` is null), less a margin at its ends and what the openings already in
 * that wall take, whichever of the two rooms they belong to.
 */
function freeRuns(plan: Plan, f: PlanFloor, room: PlanRoom, i: number, want: string | null, margin: number): Run[] {
  const e = edgeOf(room.pts, i);
  let runs: Run[] = edgeSpans(plan, f, room, i).filter((s) => (want ? s.room === want : !s.room)).map((s): Run => [s.s0 + margin, s.s1 - margin]);
  for (const o of f.openings) {
    const fr = openingFrame(plan, f, o);
    if (!fr || Math.abs(dot(fr.n, e.n)) < 0.99) continue;
    const through = dot(sub(fr.c, e.a), e.n);
    if (through < -1 || through > plan.wallThick + 1) continue;
    const s = dot(sub(fr.c, e.a), e.u);
    runs = cut(runs, s - o.w / 2 - 15, s + o.w / 2 + 15);
  }
  return runs.filter((r) => r[1] - r[0] > 0);
}

/** Puts an opening of the wanted width in the best free stretch among the given walls of a room. */
function openIn(plan: Plan, f: PlanFloor, room: PlanRoom, walls: { i: number; runs: Run[] }[], kind: string, width: number, least: number, at: number | undefined, centred: boolean): PlanOpening | null {
  let best: { i: number; run: Run } | null = null;
  for (const w of walls) for (const run of w.runs) if (!best || run[1] - run[0] > best.run[1] - best.run[0]) best = { i: w.i, run };
  if (!best || best.run[1] - best.run[0] < least) return null;
  const w = Math.min(width, best.run[1] - best.run[0]);
  let pick = best;
  let s: number;
  if (at !== undefined) {
    // the free stretch nearest to the place asked for, among those wide enough
    let off = Infinity;
    for (const wall of walls) {
      const target = along(edgeOf(room.pts, wall.i), at);
      for (const run of wall.runs) {
        if (run[1] - run[0] < w) continue;
        const d = Math.abs(clamp(target, run[0] + w / 2, run[1] - w / 2) - target);
        if (d < off) { off = d; pick = { i: wall.i, run }; }
      }
    }
    s = clamp(along(edgeOf(room.pts, pick.i), at), pick.run[0] + w / 2, pick.run[1] - w / 2);
  } else s = centred ? (pick.run[0] + pick.run[1]) / 2 : Math.min(pick.run[0] + w / 2 + 8, pick.run[1] - w / 2);
  const e = edgeOf(room.pts, pick.i), def = OPENING[kind];
  const o: PlanOpening = { id: uid(), kind: def.kind, room: room.id, edge: pick.i, t: s / e.len, w: Math.round(w), h: def.h, sill: def.sill, flip: s > e.len / 2 };
  f.openings.push(o);
  clampOpening(plan, f, o);
  return o;
}

const longest = (walls: { runs: Run[] }[]): number => Math.round(walls.reduce((m, w) => Math.max(m, ...w.runs.map((r) => r[1] - r[0])), 0));

// ── furniture ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * Finds the place for a piece in a room: flush against wall `wall` and centred at `at` along it, or standing
 * free at `at`, `at2` across the room, then moved to the nearest spot clear of other furniture, of the way
 * through doors and of windows it would stand in front of. Null when the room has no place for it.
 */
function placeIn(plan: Plan, f: PlanFloor, room: PlanRoom, sym: PlanSymbol, size: { w: number; d: number; h: number }, wall: Side | 'C', at: number, at2: number, rot0: number, skip: PlanItem | null): { x: number; y: number; w: number; d: number; rot: number } | null {
  const b = bbox(room.pts), inner: Box = { x0: b.x0 + 2, y0: b.y0 + 2, x1: b.x1 - 2, y1: b.y1 - 2 }, rw = inner.x1 - inner.x0, rd = inner.y1 - inner.y0;
  const square = isRect(room.pts);
  let w = size.w, d = size.d, rot = wall === 'C' ? ((Math.round(rot0 / 90) % 4) + 4) % 4 * 90 : SIDE_ROT[wall];
  const others = f.items.filter((i) => i !== skip && inPoly({ x: i.x, y: i.y }, room.pts)).map((i) => ({ item: i, box: bbox(itemCorners(i)) }));

  // the floor to keep clear in front of every door, and the windows a tall piece would block
  const zones: Box[] = [], glazing: { box: Box; sill: number }[] = [];
  for (const o of f.openings) {
    const fr = openingFrame(plan, f, o);
    if (!fr) continue;
    const h = { x: (fr.u.x * o.w) / 2, y: (fr.u.y * o.w) / 2 };
    const span = (inside: number, outside: number): Box => bbox([
      { x: fr.c.x - h.x - fr.n.x * inside, y: fr.c.y - h.y - fr.n.y * inside }, { x: fr.c.x + h.x + fr.n.x * outside, y: fr.c.y + h.y + fr.n.y * outside },
    ]);
    if (o.sill < 1) { const reach = Math.min(o.w, 90); zones.push(span(reach, fr.th + reach)); }
    else if (o.room === room.id) glazing.push({ box: span(40, fr.th), sill: o.sill });
  }

  // a chair belongs in front of the desk, facing it
  const desk = sym.id === 'office-chair' ? others.find((p) => p.item.sym === 'desk' || p.item.sym === 'desk-l') : undefined;
  let cx = inner.x0 + at * rw, cy = inner.y0 + (wall === 'C' ? at2 : at) * rd;
  if (desk) {
    const q = ((Math.round(desk.item.rot / 90) % 4) + 4) % 4, back = q === 0 ? [0, -1] : q === 1 ? [1, 0] : q === 2 ? [0, 1] : [-1, 0];
    cx = desk.item.x - back[0] * (desk.item.d / 2 + 20);
    cy = desk.item.y - back[1] * (desk.item.d / 2 + 20);
    rot = (q * 90 + 180) % 360;
    wall = 'C';
  }
  const turned = rot === 90 || rot === 270;
  // along the wall the piece stands against (or across the room for a free one) there must be room for it
  const run = wall === 'C' ? (turned ? rd : rw) : wall === 'N' || wall === 'S' ? rw : rd, deep = wall === 'C' ? (turned ? rw : rd) : wall === 'N' || wall === 'S' ? rd : rw;
  if (w > run) { if (!STRETCHY.has(sym.id) || run < size.w * 0.55) return null; w = Math.floor(run / 5) * 5; }
  if (d > deep) { if (!sym.under) return null; d = deep; }
  if (sym.under) { w = Math.min(w, run - 40); d = Math.min(d, deep - 40); if (w < 80 || d < 60) return null; }
  const bw = turned ? d : w, bd = turned ? w : d;

  // a nightstand goes right beside the bed that stands on the same wall
  if (sym.id === 'nightstand' && wall !== 'C') {
    const bed = others.find((p) => BEDS.has(p.item.sym) && Math.round(p.item.rot) === rot);
    if (bed) {
      const horizontal = wall === 'N' || wall === 'S', lo = horizontal ? bed.box.x0 : bed.box.y0, hi = horizontal ? bed.box.x1 : bed.box.y1, mine = horizontal ? cx : cy;
      const next = mine < (lo + hi) / 2 ? lo - bw / 2 - 3 : hi + bw / 2 + 3;
      if (horizontal) cx = next; else cy = next;
    }
  }
  if (wall === 'N') cy = inner.y0 + bd / 2; else if (wall === 'S') cy = inner.y1 - bd / 2; else if (wall === 'W') cx = inner.x0 + bw / 2; else if (wall === 'E') cx = inner.x1 - bw / 2;
  cx = clamp(cx, inner.x0 + bw / 2, inner.x1 - bw / 2);
  cy = clamp(cy, inner.y0 + bd / 2, inner.y1 - bd / 2);

  const boxAt = (x: number, y: number): Box => ({ x0: x - bw / 2, y0: y - bd / 2, x1: x + bw / 2, y1: y + bd / 2 });
  const free = (x: number, y: number): boolean => {
    const box = boxAt(x, y);
    if (box.x0 < inner.x0 - 0.5 || box.x1 > inner.x1 + 0.5 || box.y0 < inner.y0 - 0.5 || box.y1 > inner.y1 + 0.5) return false;
    // a room that is not a rectangle: all four corners must be inside it
    if (!square && ![[box.x0 + 3, box.y0 + 3], [box.x1 - 3, box.y0 + 3], [box.x1 - 3, box.y1 - 3], [box.x0 + 3, box.y1 - 3]].every(([px, py]) => inPoly({ x: px, y: py }, room.pts))) return false;
    if (sym.under) return true;
    if (!desk && others.some((p) => !SYMBOL[p.item.sym]?.under && boxHits(box, p.box))) return false;
    if (zones.some((z) => boxHits(box, z))) return false;
    return !glazing.some((g) => g.sill < size.h - 5 && boxHits(box, g.box));
  };
  // the nearest free spot: along the wall for a piece against one, anywhere close for a free one
  let spot: [number, number] | null = null;
  if (free(cx, cy)) spot = [cx, cy];
  else if (wall === 'C') {
    for (let ring = 10; ring <= 240 && !spot; ring += 10) {
      for (const [dx, dy] of [[ring, 0], [-ring, 0], [0, ring], [0, -ring], [ring, ring], [-ring, ring], [ring, -ring], [-ring, -ring]]) {
        if (free(cx + dx, cy + dy)) { spot = [cx + dx, cy + dy]; break; }
      }
    }
  } else {
    const horizontal = wall === 'N' || wall === 'S';
    for (let step = 5; step <= Math.max(rw, rd) && !spot; step += 5) {
      for (const s of [step, -step]) {
        const x = horizontal ? cx + s : cx, y = horizontal ? cy : cy + s;
        if (free(x, y)) { spot = [x, y]; break; }
      }
    }
  }
  return spot ? { x: Math.round(spot[0]), y: Math.round(spot[1]), w, d, rot } : null;
}

/** The wall a piece has its back against now, judged from the way it is turned; 'C' when it stands free. */
function wallNow(room: PlanRoom, item: PlanItem): Side | 'C' {
  const q = ((Math.round(item.rot / 90) % 4) + 4) % 4;
  if (Math.abs(item.rot - q * 90) > 2 && Math.abs(item.rot - 360) > 2) return 'C';
  const side = SIDES[q], b = bbox(room.pts);
  const gap = side === 'N' ? item.y - item.d / 2 - b.y0 : side === 'S' ? b.y1 - item.y - item.d / 2 : side === 'W' ? item.x - item.d / 2 - b.x0 : b.x1 - item.x - item.d / 2;
  return gap < 14 ? side : 'C';
}

// ── the ops ─────────────────────────────────────────────────────────────────────────────────────────────

const HANDLERS: { [op: string]: (c: Ctx, op: CopilotOp) => string } = {
  set_title(c, op) {
    c.plan.title = strOf(op['title']).slice(0, 80);
    return '';
  },

  add_floor(c, op) {
    const plan = c.plan;
    if (plan.floors.length >= MAX_FLOORS) throw new Nope(`a plan has at most ${MAX_FLOORS} floors`);
    const top = plan.floors[plan.floors.length - 1], floor = newFloor(strOf(op['name']).slice(0, 40) || `Floor ${plan.floors.length}`, top?.height ?? 270);
    if (op['copy']) {
      const src = floorBy(c, op['copy']), ids = new Map<string, string>();
      for (const r of src.rooms) { const id = uid(); ids.set(r.id, id); floor.rooms.push({ ...r, id, pts: r.pts.map((p) => ({ ...p })) }); }
      for (const w of src.walls) { const id = uid(); ids.set(w.id, id); floor.walls.push({ ...w, id, a: { ...w.a }, b: { ...w.b } }); }
      for (const o of src.openings) floor.openings.push({ ...o, id: uid(), room: o.room ? ids.get(o.room) : undefined, wall: o.wall ? ids.get(o.wall) : undefined });
    }
    plan.floors.push(floor);
    c.floorId = floor.id;
    if (op['id']) c.made.set(strOf(op['id']), floor.id);
    return `it is floor ${refOf(c.refs, 'f', floor.id)}`;
  },

  rename_floor(c, op) {
    floorBy(c, op['floor']).name = strOf(op['name']).slice(0, 40);
    return '';
  },

  remove_floor(c, op) {
    const f = floorBy(c, op['floor']), plan = c.plan;
    if (plan.floors.length < 2) throw new Nope('the only floor of a plan cannot be removed');
    const i = plan.floors.indexOf(f);
    plan.floors.splice(i, 1);
    if (c.floorId === f.id) c.floorId = plan.floors[Math.max(0, i - 1)].id;
    return '';
  },

  show_floor(c, op) {
    c.floorId = floorBy(c, op['floor']).id;
    return '';
  },

  add_room(c, op) {
    const plan = c.plan, w = numOf(op['w']), d = numOf(op['d']);
    if (!w || !d || w < MIN_ROOM || d < MIN_ROOM) throw new Nope('a room needs a width and a depth of at least 60 cm');
    const target = op['beside'] ? roomBy(c, op['beside']) : null;
    const f = target ? target.f : op['floor'] ? floorBy(c, op['floor']) : cur(c);
    const type = strOf(op['type']);
    const room: PlanRoom = { id: uid(), name: strOf(op['name']).slice(0, 60), color: FLOOR_COLOR[type] ?? ROOM_COLORS[f.rooms.length % 4], pts: [] };
    const x = numOf(op['x']), y = numOf(op['y']), doors = outsideDoors(plan, f);
    if (target) {
      const p = besideFree(f, target.room, op, w, d, plan.snap, null);
      room.pts = rectPts(p.x, p.y, w, d);
      f.rooms.push(room);
      trim(plan, f, room);
    } else if (x !== undefined && y !== undefined) {
      room.pts = rectPts(x, y, w, d);
      f.rooms.push(room);
      // a corner given a few centimetres off still lands a partition away from its neighbours
      const fix = snapRoom(plan, f, room, 30);
      room.pts = room.pts.map((p) => ({ x: round1(p.x + fix.x), y: round1(p.y + fix.y) }));
      trim(plan, f, room);
      const hit = blocker(f, room.pts, [room]);
      if (hit) {
        const hb = bbox(hit.pts);
        throw new Nope(`a ${w} x ${d} cm room at x ${x} y ${y} overlaps ${label(hit)}, which fills x ${Math.round(hb.x0)} to ${Math.round(hb.x1)}, y ${Math.round(hb.y0)} to ${Math.round(hb.y1)}`);
      }
    } else {
      const all = f.rooms.length ? bbox(([] as Pt[]).concat(...f.rooms.map((r) => r.pts))) : null;
      room.pts = all ? rectPts(Math.round(all.x1 + plan.snap), Math.round(all.y0), w, d) : rectPts(0, 0, w, d);
      f.rooms.push(room);
    }
    const b = bbox(room.pts);
    if (b.x1 - b.x0 < MIN_ROOM || b.y1 - b.y0 < MIN_ROOM) throw new Nope('there is not enough space left there for that room');
    if (op['id']) c.made.set(strOf(op['id']), room.id);
    c.floorId = f.id;
    adopt(c, f, doors);
    const blind = dropBlindWindows(plan, f, [room]);
    return `it is room ${refOf(c.refs, 'r', room.id)}${blind ? '; ' + blind : ''}`;
  },

  move_wall(c, op) {
    const { f, room } = roomBy(c, op['room']), plan = c.plan, side = op['side'];
    if (!isSide(side)) throw new Nope('name the wall to move: N, E, S or W');
    const i = edgeOn(room, side);
    if (i < 0) throw new Nope(`${label(room)} has no ${side} wall`);
    const b = bbox(room.pts), across = side === 'E' || side === 'W' ? b.x1 - b.x0 : b.y1 - b.y0;
    const size = numOf(op['size']), by = Math.round(size !== undefined ? size - across : (numOf(op['by']) ?? 0));
    if (!by) return 'it already has that size';
    if (across + by < MIN_ROOM) throw new Nope(`that would leave ${label(room)} only ${Math.round(across + by)} cm`);
    // a neighbour that lies entirely behind this wall gives or takes the space: the partition moves
    const e = edgeOf(room.pts, i), followers: { room: PlanRoom; j: number }[] = [];
    for (const other of f.rooms) {
      if (other === room || other.lockSize) continue;
      for (let j = 0; j < other.pts.length; j++) {
        const o = edgeOf(other.pts, j);
        if (dot(e.n, o.n) > -0.995) continue;
        const gap = dot(sub(o.a, e.a), e.n);
        if (gap < 0.5 || gap > plan.wallThick + 0.5) continue;
        const sa = dot(sub(o.a, e.a), e.u), sb = dot(sub(o.b, e.a), e.u), lo = Math.min(sa, sb), hi = Math.max(sa, sb);
        if (lo < -2 || hi > e.len + 2) continue;
        const ob = bbox(other.pts), left = (side === 'E' || side === 'W' ? ob.x1 - ob.x0 : ob.y1 - ob.y0) - by;
        if (left < MIN_ROOM) throw new Nope(`${label(other)} is behind that wall and would be left only ${Math.round(left)} cm: move the wall less, or remove or move that room first`);
        followers.push({ room: other, j });
      }
    }
    shiftWall(plan, f, room, i, by);
    for (const fl of followers) shiftWall(plan, f, fl.room, fl.j, -by);
    const moved = [room, ...followers.map((x) => x.room)];
    for (const m of moved) {
      const hit = blocker(f, m.pts, moved);
      if (hit) throw new Nope(`moving the ${side} wall of ${label(room)} by ${by} cm runs into ${label(hit)}, which is only partly behind that wall: resize or move that room first, or move another wall`);
    }
    return [followers.length ? `${followers.map((x) => label(x.room)).join(', ')} changed size with it` : '', dropBlindWindows(plan, f, moved)].filter(Boolean).join('; ');
  },

  move_room(c, op) {
    const { f, room } = roomBy(c, op['room']), plan = c.plan, b = bbox(room.pts), doors = outsideDoors(plan, f);
    let dx = numOf(op['dx']) ?? 0, dy = numOf(op['dy']) ?? 0;
    if (op['beside']) {
      const target = roomBy(c, op['beside']);
      if (target.f !== f) throw new Nope('the two rooms are on different floors');
      if (target.room === room) throw new Nope('a room cannot be placed beside itself');
      const p = besideFree(f, target.room, op, Math.round(b.x1 - b.x0), Math.round(b.y1 - b.y0), plan.snap, room);
      dx = p.x - b.x0; dy = p.y - b.y0;
    }
    translate(f, room, dx, dy);
    if (!op['beside']) { const fix = snapRoom(plan, f, room, 30); translate(f, room, fix.x, fix.y); }
    const hit = blocker(f, room.pts, [room]);
    if (hit) throw new Nope(`moved there, ${label(room)} overlaps ${label(hit)}`);
    adopt(c, f, doors);
    return dropBlindWindows(plan, f, [room]);
  },

  edit_room(c, op) {
    const { room } = roomBy(c, op['room']), type = strOf(op['type']), color = safeColor(op['color'], '');
    if (op['name']) room.name = strOf(op['name']).slice(0, 60);
    if (FLOOR_COLOR[type]) room.color = FLOOR_COLOR[type];
    if (color) room.color = color;
    return '';
  },

  remove_room(c, op) {
    const { f, room } = roomBy(c, op['room']), plan = c.plan;
    // the neighbours' doors into this room would open onto nothing
    const orphans = f.openings.filter((o) => o.room !== room.id && !isWindow(o.kind) && behind(plan, f, o) === room.id);
    f.items = f.items.filter((i) => !inPoly({ x: i.x, y: i.y }, room.pts));
    f.openings = f.openings.filter((o) => o.room !== room.id && orphans.indexOf(o) < 0);
    f.rooms = f.rooms.filter((r) => r !== room);
    return '';
  },

  add_door(c, op) {
    const { f, room } = roomBy(c, op['room']), plan = c.plan, kind = OPENING[strOf(op['kind'])] && !isWindow(OPENING[strOf(op['kind'])].kind) ? strOf(op['kind']) : 'door';
    const def = OPENING[kind], side = isSide(op['side']) ? op['side'] : null, at = numOf(op['at']), asked = numOf(op['w']);
    const edges = room.pts.map((_, i) => i);
    let made: PlanOpening | null;
    if (op['to'] && op['to'] !== 'outside') {
      const other = roomBy(c, op['to']);
      if (other.f !== f) throw new Nope('the two rooms are on different floors');
      // a door that led outside and now has the new room behind it already joins the two
      const key = pairKey(room.id, other.room.id), had = f.openings.find((o) => o.id === c.adopted.get(key));
      if (had) {
        c.adopted.delete(key);
        if (op['id']) c.made.set(strOf(op['id']), had.id);
        return `the door ${refOf(c.refs, 'o', had.id)} that led outside now joins them, so no second door was added`;
      }
      const walls = edges.map((i) => ({ i, runs: freeRuns(plan, f, room, i, other.room.id, 12) })).filter((w) => w.runs.length);
      if (!walls.length) {
        const touch = edges.some((i) => edgeSpans(plan, f, room, i).some((s) => s.room === other.room.id));
        throw new Nope(touch ? `the wall ${label(room)} and ${label(other.room)} share has no free stretch left for a door` : `${label(room)} and ${label(other.room)} do not share a wall, so no door can join them`);
      }
      const space = longest(walls);
      made = openIn(plan, f, room, walls, kind, asked ?? (kind === 'opening' ? Math.max(def.w, Math.min(160, space * 0.5)) : def.w), 60, at, kind !== 'door' && kind !== 'pocket-door');
      if (!made) throw new Nope(`only ${space} cm of free wall is shared by ${label(room)} and ${label(other.room)}: too little for a door`);
    } else {
      const walls = edges.filter((i) => !side || sideOf(edgeOf(room.pts, i).n) === side).map((i) => ({ i, runs: freeRuns(plan, f, room, i, null, 20) })).filter((w) => w.runs.length);
      made = walls.length ? openIn(plan, f, room, walls, kind, asked ?? (kind === 'door' ? 95 : def.w), 70, at, true) : null;
      if (!made) throw new Nope(side ? `the ${side} wall of ${label(room)} has no free stretch that faces the outside` : `no wall of ${label(room)} has a free stretch that faces the outside`);
    }
    if (op['id']) c.made.set(strOf(op['id']), made.id);
    return `it is ${refOf(c.refs, 'o', made.id)}`;
  },

  add_window(c, op) {
    const { f, room } = roomBy(c, op['room']), plan = c.plan, kind = OPENING[strOf(op['kind'])] && isWindow(OPENING[strOf(op['kind'])].kind) ? strOf(op['kind']) : 'window';
    const side = isSide(op['side']) ? op['side'] : null;
    const walls = room.pts.map((_, i) => i).filter((i) => !side || sideOf(edgeOf(room.pts, i).n) === side).map((i) => ({ i, runs: freeRuns(plan, f, room, i, null, 20) })).filter((w) => w.runs.length);
    const made = walls.length ? openIn(plan, f, room, walls, kind, numOf(op['w']) ?? OPENING[kind].w, 40, numOf(op['at']), true) : null;
    if (!made) throw new Nope(side ? `the ${side} wall of ${label(room)} has no free stretch that faces the outside, so it cannot take a window` : `no wall of ${label(room)} has a free stretch that faces the outside`);
    if (op['id']) c.made.set(strOf(op['id']), made.id);
    return `it is ${refOf(c.refs, 'o', made.id)}`;
  },

  edit_opening(c, op) {
    const { f, o } = openingBy(c, op['opening']), def = OPENING[strOf(op['kind'])], w = numOf(op['w']), at = numOf(op['at']);
    if (def) { if ((def.sill > 0) !== (o.sill > 0)) { o.sill = def.sill; o.h = def.h; } o.kind = def.kind; }
    if (w !== undefined) o.w = clamp(w, 30, 600);
    if (at !== undefined && o.room && o.edge !== undefined) {
      const room = f.rooms.find((r) => r.id === o.room);
      if (room) { const e = edgeOf(room.pts, o.edge); o.t = along(e, clamp(at, 0, 1)) / e.len; }
    }
    if (op['flip'] === true) o.flip = !o.flip;
    if (op['out'] === true) o.out = !o.out;
    const fr = openingFrame(c.plan, f, o);
    if (fr && o.w > fr.len - 10) o.w = Math.max(30, fr.len - 20);
    clampOpening(c.plan, f, o);
    return '';
  },

  remove_opening(c, op) {
    const { f, o } = openingBy(c, op['opening']);
    f.openings = f.openings.filter((x) => x !== o);
    return '';
  },

  add_item(c, op) {
    const sym = SYMBOL[strOf(op['sym'])];
    if (!sym) throw new Nope(`there is no piece called ${strOf(op['sym'])} in the library`);
    let f: PlanFloor, item: PlanItem;
    if (op['room']) {
      const where = roomBy(c, op['room']), wall = isSide(op['wall']) ? op['wall'] : 'C';
      f = where.f;
      const spot = placeIn(c.plan, f, where.room, sym, sym, wall, clamp(numOf(op['at']) ?? 0.5, 0, 1), clamp(numOf(op['at2']) ?? 0.5, 0, 1), numOf(op['rot']) ?? 0, null);
      if (!spot) throw new Nope(`${label(where.room)} has no free place for a ${sym.id} (${sym.w} x ${sym.d} cm)${wall === 'C' ? '' : ` on its ${wall} wall`}: try another wall, a smaller piece, or leave it out`);
      item = { id: uid(), sym: sym.id, x: spot.x, y: spot.y, w: spot.w, d: spot.d, h: sym.h, rot: spot.rot };
    } else {
      const x = numOf(op['x']), y = numOf(op['y']);
      if (x === undefined || y === undefined) throw new Nope('say which room the piece goes in');
      f = cur(c);
      item = { id: uid(), sym: sym.id, x, y, w: sym.w, d: sym.d, h: sym.h, rot: (((numOf(op['rot']) ?? 0) % 360) + 360) % 360 };
    }
    f.items.push(item);
    if (op['id']) c.made.set(strOf(op['id']), item.id);
    return `it is ${refOf(c.refs, 'i', item.id)}`;
  },

  move_item(c, op) {
    const { f, item } = itemBy(c, op['item']), dx = numOf(op['dx']), dy = numOf(op['dy']);
    if (dx !== undefined || dy !== undefined) { item.x = round1(item.x + (dx ?? 0)); item.y = round1(item.y + (dy ?? 0)); return ''; }
    const sym = SYMBOL[item.sym];
    const home = f.rooms.find((r) => inPoly({ x: item.x, y: item.y }, r.pts)) ?? null;
    const to = op['room'] ? roomBy(c, op['room']) : home ? { f, room: home } : null;
    if (!to || !sym) throw new Nope('say which room the piece goes to');
    const wall = isSide(op['wall']) ? op['wall'] : op['wall'] === 'C' || !home ? 'C' : wallNow(home, item);
    // where it stands now, as a place across the room, for what the op leaves unsaid
    const hb = home ? bbox(home.pts) : null, was = hb ? { x: clamp((item.x - hb.x0) / (hb.x1 - hb.x0 || 1), 0, 1), y: clamp((item.y - hb.y0) / (hb.y1 - hb.y0 || 1), 0, 1) } : { x: 0.5, y: 0.5 };
    const at = numOf(op['at']) ?? (wall === 'E' || wall === 'W' ? was.y : was.x), at2 = numOf(op['at2']) ?? was.y;
    const spot = placeIn(c.plan, to.f, to.room, sym, item, wall, clamp(at, 0, 1), clamp(at2, 0, 1), numOf(op['rot']) ?? item.rot, item);
    if (!spot) throw new Nope(`${label(to.room)} has no free place for it${wall === 'C' ? '' : ` on its ${wall} wall`}`);
    if (to.f !== f) { f.items = f.items.filter((i) => i !== item); to.f.items.push(item); }
    Object.assign(item, spot);
    return '';
  },

  edit_item(c, op) {
    const { item } = itemBy(c, op['item']), w = numOf(op['w']), d = numOf(op['d']), rot = numOf(op['rot']), color = safeColor(op['color'], '');
    if (w !== undefined) item.w = clamp(w, 5, 3000);
    if (d !== undefined) item.d = clamp(d, 5, 3000);
    if (rot !== undefined) item.rot = ((rot % 360) + 360) % 360;
    if (op['name']) item.name = strOf(op['name']).slice(0, 60);
    if (color) item.color = color;
    return '';
  },

  remove_item(c, op) {
    const { f, item } = itemBy(c, op['item']);
    f.items = f.items.filter((i) => i !== item);
    return '';
  },

  clear_items(c, op) {
    const furniture = (i: PlanItem): boolean => !FIXED_CATS.has(SYMBOL[i.sym]?.cat ?? '');
    if (op['room']) {
      const { f, room } = roomBy(c, op['room']);
      f.items = f.items.filter((i) => !(furniture(i) && inPoly({ x: i.x, y: i.y }, room.pts)));
    } else {
      const f = op['floor'] ? floorBy(c, op['floor']) : cur(c);
      f.items = f.items.filter((i) => !furniture(i));
    }
    return '';
  },
};

/**
 * Carries the copilot's edits out on the plan, in order. An edit that cannot be done leaves the plan as it
 * was before that edit and is reported with the reason; the others still count. `floorIndex` is the floor on
 * screen, and comes back changed when the edits moved to another floor.
 */
export function applyOps(plan: Plan, ops: CopilotOp[], refs: CopilotRefs, floorIndex: number, made: Map<string, string> = new Map<string, string>()): ApplyOutcome {
  const ctx: Ctx = { plan, refs, floorId: plan.floors[Math.min(floorIndex, plan.floors.length - 1)].id, made, adopted: new Map<string, string>() };
  const results: OpResult[] = [];
  for (const op of ops) {
    const run = op && typeof op.op === 'string' ? HANDLERS[op.op] : undefined;
    if (!run) { results.push({ op: String(op?.op), ok: false, note: 'the editor does not know this op' }); continue; }
    const before = freeze(plan), floorId = ctx.floorId;
    try {
      results.push({ op: op.op, ok: true, note: run(ctx, op) });
    } catch (error) {
      thaw(plan, before);
      ctx.floorId = floorId;
      results.push({ op: op.op, ok: false, note: error instanceof Nope ? error.why : 'the editor could not carry it out' });
    }
  }
  const index = plan.floors.findIndex((f) => f.id === ctx.floorId);
  return { results, done: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, floorIndex: index < 0 ? 0 : index };
}

/** The edits that failed, in words for the model's second round. */
export function problemsOf(ops: CopilotOp[], results: OpResult[]): string[] {
  const out: string[] = [];
  results.forEach((r, i) => { if (!r.ok) out.push(`${JSON.stringify(ops[i])}: ${r.note}`); });
  return out;
}
