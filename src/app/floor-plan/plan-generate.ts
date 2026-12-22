// Floor Plan Maker, "generate with AI": turns the brief the server returns into a plan. The text model only
// says which rooms there are (as rectangles), which of them a door joins, which walls get a window and which
// wall each piece of furniture stands against. Everything that needs exact geometry is worked out here: the
// place of each door on the wall two rooms share, windows spread over the outside walls, and furniture set
// flush to its wall, moved along it until it is clear of doors and of the pieces already there.
import { OpeningKind, Plan, PlanFloor, PlanItem, PlanOpening, PlanRoom, newFloor, newPlan, repairPlan, uid } from './plan-model';
import { OPENING, SYMBOL } from './plan-symbols';

export type BriefSide = 'N' | 'E' | 'S' | 'W';
/** A room measured to the middle of its walls, in centimetres: x to the right, y downwards. */
export interface BriefRoom { name: string; type: string; x: number; y: number; w: number; d: number }
/** A door between rooms `a` and `b`; `b` -1 is the outside and `side` then names the wall of `a`. */
export interface BriefDoor { a: number; b: number; kind: OpeningKind; side?: BriefSide; at?: number; w?: number }
export interface BriefWindow { room: number; side: BriefSide; kind: OpeningKind; at?: number; w?: number }
export interface BriefItem { room: number; sym: string; wall: BriefSide | 'C'; at: number; at2: number; rot: number }
export interface BriefFloor { name: string; rooms: BriefRoom[]; doors: BriefDoor[]; windows: BriefWindow[]; items: BriefItem[] }
export interface PlanBrief { title: string; floors: BriefFloor[] }

const SIDES: BriefSide[] = ['N', 'E', 'S', 'W'];
const OPPOSITE: Record<BriefSide, BriefSide> = { N: 'S', S: 'N', E: 'W', W: 'E' };
export const FLOOR_COLOR: Record<string, string> = {
  living: '#f3eee2', kitchen: '#e3ebe4', dining: '#e9e2d0', bedroom: '#f0e2d8', bathroom: '#dfe8ee', toilet: '#dfe8ee', hall: '#ece6f0',
  office: '#f4f1d6', storage: '#dcdfe2', laundry: '#c9d6df', garage: '#dcdfe2', balcony: '#cfd8c4',
};
/** Pieces that may be made narrower to fit a short wall. */
const STRETCHY = new Set(['wardrobe', 'counter', 'tv-unit', 'bookshelf', 'dresser', 'desk', 'closet', 'bench', 'rug']);
const BEDS = new Set(['bed-double', 'bed-king', 'bed-single']);

type Span = [number, number];
interface Box { x0: number; y0: number; x1: number; y1: number }

/** One wall of a room: where it lies and from where to where it runs. */
function wallOf(r: BriefRoom, s: BriefSide): { at: number; lo: number; hi: number } {
  if (s === 'N') return { at: r.y, lo: r.x, hi: r.x + r.w };
  if (s === 'S') return { at: r.y + r.d, lo: r.x, hi: r.x + r.w };
  if (s === 'W') return { at: r.x, lo: r.y, hi: r.y + r.d };
  return { at: r.x + r.w, lo: r.y, hi: r.y + r.d };
}

function cut(list: Span[], lo: number, hi: number): Span[] {
  const out: Span[] = [];
  for (const [a, b] of list) {
    if (hi <= a || lo >= b) { out.push([a, b]); continue; }
    if (lo > a) out.push([a, lo]);
    if (hi < b) out.push([hi, b]);
  }
  return out;
}

const hits = (a: Box, b: Box): boolean => a.x0 < b.x1 - 1 && a.x1 > b.x0 + 1 && a.y0 < b.y1 - 1 && a.y1 > b.y0 + 1;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function buildFloor(plan: Plan, brief: BriefFloor): PlanFloor {
  const floor = newFloor(brief.name), half = plan.snap / 2, rs = brief.rooms;

  // rooms: the inside outline is half a partition in from the middle of the walls
  const rooms: PlanRoom[] = rs.map((r) => ({
    id: uid(), name: r.name, color: FLOOR_COLOR[r.type] ?? '#ffffff',
    pts: [{ x: r.x + half, y: r.y + half }, { x: r.x + r.w - half, y: r.y + half }, { x: r.x + r.w - half, y: r.y + r.d - half }, { x: r.x + half, y: r.y + r.d - half }],
  }));
  floor.rooms = rooms;

  /** The stretches of a wall with another room behind them. */
  const shared = (i: number, s: BriefSide): { j: number; lo: number; hi: number }[] => {
    const w = wallOf(rs[i], s), out: { j: number; lo: number; hi: number }[] = [];
    rs.forEach((o, j) => {
      if (j === i) return;
      const q = wallOf(o, OPPOSITE[s]);
      if (Math.abs(q.at - w.at) > 1) return;
      const lo = Math.max(w.lo, q.lo), hi = Math.min(w.hi, q.hi);
      if (hi - lo > 0) out.push({ j, lo, hi });
    });
    return out;
  };
  /** The stretches of a wall that face the outside. */
  const outside = (i: number, s: BriefSide): Span[] => {
    const w = wallOf(rs[i], s);
    let list: Span[] = [[w.lo, w.hi]];
    for (const n of shared(i, s)) list = cut(list, n.lo, n.hi);
    return list;
  };

  // what already stands on each wall, and the floor to keep clear in front of each door
  const taken = new Map<string, Span[]>(), zones: Box[] = [], glazing: { room: number; side: BriefSide; lo: number; hi: number; sill: number }[] = [];
  const take = (i: number, s: BriefSide, lo: number, hi: number) => { const k = i + s; taken.set(k, [...(taken.get(k) ?? []), [lo, hi]]); };
  const clear = (i: number, s: BriefSide, list: Span[]): Span[] => { for (const [lo, hi] of taken.get(i + s) ?? []) list = cut(list, lo - 15, hi + 15); return list; };

  /** Puts an opening on wall `s` of room `i`, centred at `c` along that wall. */
  const open = (i: number, s: BriefSide, c: number, o: Partial<PlanOpening> & { kind: OpeningKind; w: number }): void => {
    const r = rs[i], len = (s === 'N' || s === 'S' ? r.w : r.d) - plan.snap, def = OPENING[o.kind];
    const from = s === 'N' ? c - (r.x + half) : s === 'E' ? c - (r.y + half) : s === 'S' ? r.x + r.w - half - c : r.y + r.d - half - c;
    const t = clamp(from / len, o.w / 2 / len, 1 - o.w / 2 / len);
    floor.openings.push({ id: uid(), room: rooms[i].id, edge: SIDES.indexOf(s), t, h: def.h, sill: def.sill, ...o });
    take(i, s, c - o.w / 2, c + o.w / 2);
  };
  const keepClear = (s: BriefSide, at: number, c: number, w: number): void => {
    const reach = Math.min(w, 90) + half;
    zones.push(s === 'N' || s === 'S' ? { x0: c - w / 2, x1: c + w / 2, y0: at - reach, y1: at + reach } : { y0: c - w / 2, y1: c + w / 2, x0: at - reach, x1: at + reach });
  };

  // ── doors ──
  for (const d of brief.doors) {
    const def = OPENING[d.kind] ?? OPENING['door'], kind: OpeningKind = OPENING[d.kind] ? d.kind : 'door';
    const centred = kind !== 'door' && kind !== 'pocket-door';
    if (d.b >= 0) {
      if (!rs[d.a] || !rs[d.b]) continue;
      // the longest stretch the two rooms share
      let best: { s: BriefSide; lo: number; hi: number } | null = null;
      for (const s of SIDES) for (const n of shared(d.a, s)) if (n.j === d.b && (!best || n.hi - n.lo > best.hi - best.lo)) best = { s, lo: n.lo, hi: n.hi };
      if (!best) continue;
      const room = best.hi - best.lo - 24;
      if (room < 60) continue;
      const w = Math.min(d.w ?? (kind === 'opening' ? Math.max(def.w, Math.min(160, room * 0.5)) : def.w), room);
      const lo = best.lo + 12 + w / 2, hi = best.hi - 12 - w / 2;
      const c = clamp(d.at !== undefined ? best.lo + d.at * (best.hi - best.lo) : centred ? (lo + hi) / 2 : lo + 8, lo, hi);
      // the leaf swings into the room, not into the corridor; into the bigger space when the room is tiny
      const area = (i: number) => rs[i].w * rs[i].d, passage = (i: number) => rs[i].type === 'hall';
      const small = (i: number) => area(i) < 35000;
      let host = d.a, other = d.b, s = best.s;
      const swap = passage(d.a) !== passage(d.b) ? passage(d.a) && !small(d.b) || passage(d.b) && small(d.a) : area(d.b) > area(d.a);
      if (swap) { host = d.b; other = d.a; s = OPPOSITE[s]; }
      const wall = wallOf(rs[host], s);
      open(host, s, c, { kind, w, flip: (s === 'N' || s === 'E') === c > (wall.lo + wall.hi) / 2 });
      take(other, OPPOSITE[s], c - w / 2, c + w / 2);
      keepClear(s, wall.at, c, w);
      continue;
    }
    if (!rs[d.a]) continue;
    // a door to the outside: on the wall asked for when it faces outside, otherwise on the longest outside wall
    let pick: { s: BriefSide; lo: number; hi: number } | null = null;
    for (const s of d.side ? [d.side, ...SIDES] : SIDES) {
      for (const [lo, hi] of clear(d.a, s, outside(d.a, s))) if (hi - lo >= 110 && (!pick || hi - lo > pick.hi - pick.lo)) pick = { s, lo, hi };
      if (pick && s === d.side) break;
    }
    if (!pick) continue;
    const w = Math.min(d.w ?? (kind === 'door' ? 95 : def.w), pick.hi - pick.lo - 40);
    const wall = wallOf(rs[d.a], pick.s), lo = pick.lo + 20 + w / 2, hi = pick.hi - 20 - w / 2;
    const c = clamp(d.at !== undefined ? wall.lo + d.at * (wall.hi - wall.lo) : (lo + hi) / 2, lo, hi);
    open(d.a, pick.s, c, { kind, w, flip: (pick.s === 'N' || pick.s === 'E') === c > (wall.lo + wall.hi) / 2 });
    keepClear(pick.s, wall.at, c, w);
  }

  // ── windows: each one in the middle of the longest outside stretch still free ──
  for (const win of brief.windows) {
    const r = rs[win.room];
    if (!r) continue;
    const kind: OpeningKind = OPENING[win.kind] ? win.kind : 'window', def = OPENING[kind], wet = r.type === 'bathroom' || r.type === 'toilet';
    const wall = wallOf(r, win.side), free = clear(win.room, win.side, outside(win.room, win.side)).filter(([lo, hi]) => hi - lo >= 80);
    if (!free.length) continue;
    const want = win.at !== undefined ? wall.lo + win.at * (wall.hi - wall.lo) : null;
    const mid = (sp: Span) => (sp[0] + sp[1]) / 2;
    const span = free.reduce((a, b) => (want !== null ? (Math.abs(mid(b) - want) < Math.abs(mid(a) - want) ? b : a) : b[1] - b[0] > a[1] - a[0] ? b : a));
    const w = Math.min(win.w ?? (wet ? 60 : def.w), span[1] - span[0] - 40);
    const c = clamp(want ?? mid(span), span[0] + 20 + w / 2, span[1] - 20 - w / 2);
    const high = wet && kind === 'window' && w <= 80;
    open(win.room, win.side, c, { kind, w, ...(high ? { h: 60, sill: 150 } : {}) });
    glazing.push({ room: win.room, side: win.side, lo: c - w / 2, hi: c + w / 2, sill: high ? 150 : def.sill });
    if (def.sill === 0) keepClear(win.side, wall.at, c, w);
  }

  // ── furniture ──
  const placed: { room: number; box: Box; item: PlanItem; wall: BriefSide | 'C' }[] = [];
  const place = (it: BriefItem): boolean => {
    const sym = SYMBOL[it.sym], r = rs[it.room];
    if (!sym || !r) return false;
    const inner: Box = { x0: r.x + half + 2, y0: r.y + half + 2, x1: r.x + r.w - half - 2, y1: r.y + r.d - half - 2 };
    const rw = inner.x1 - inner.x0, rd = inner.y1 - inner.y0;
    let w = sym.w, d = sym.d, wall = it.wall, rot = wall === 'N' ? 0 : wall === 'E' ? 90 : wall === 'S' ? 180 : wall === 'W' ? 270 : it.rot;
    const others = placed.filter((p) => p.room === it.room);

    // a chair belongs in front of the desk, facing it
    const desk = it.sym === 'office-chair' ? others.find((p) => p.item.sym === 'desk') : undefined;
    let cx = inner.x0 + it.at * rw, cy = inner.y0 + (wall === 'C' ? it.at2 : it.at) * rd;
    if (desk) {
      const back = desk.item.rot === 0 ? [0, -1] : desk.item.rot === 90 ? [1, 0] : desk.item.rot === 180 ? [0, 1] : [-1, 0];
      cx = desk.item.x - back[0] * (desk.item.d / 2 + 20);
      cy = desk.item.y - back[1] * (desk.item.d / 2 + 20);
      rot = (desk.item.rot + 180) % 360;
      wall = 'C';
    }
    const turned = rot === 90 || rot === 270;
    // along the wall the piece stands against (or across the room for a free one) there must be room for it
    const run = wall === 'C' ? (turned ? rd : rw) : wall === 'N' || wall === 'S' ? rw : rd, deep = wall === 'C' ? (turned ? rw : rd) : wall === 'N' || wall === 'S' ? rd : rw;
    if (w > run) { if (!STRETCHY.has(it.sym) || run < sym.w * 0.55) return false; w = Math.floor(run / 5) * 5; }
    if (d > deep) { if (!sym.under) return false; d = deep; }
    if (sym.under) { w = Math.min(w, run - 40); d = Math.min(d, deep - 40); if (w < 80 || d < 60) return false; }
    const bw = turned ? d : w, bd = turned ? w : d;

    // a nightstand goes right beside the bed that stands on the same wall
    if (it.sym === 'nightstand' && wall !== 'C') {
      const bed = others.find((p) => BEDS.has(p.item.sym) && p.wall === wall);
      if (bed) {
        const horizontal = wall === 'N' || wall === 'S', lo = horizontal ? bed.box.x0 : bed.box.y0, hi = horizontal ? bed.box.x1 : bed.box.y1, at = horizontal ? cx : cy;
        const beside = at < (lo + hi) / 2 ? lo - bw / 2 - 3 : hi + bw / 2 + 3;
        if (horizontal) cx = beside; else cy = beside;
      }
    }
    if (wall === 'N') cy = inner.y0 + bd / 2; else if (wall === 'S') cy = inner.y1 - bd / 2; else if (wall === 'W') cx = inner.x0 + bw / 2; else if (wall === 'E') cx = inner.x1 - bw / 2;
    cx = clamp(cx, inner.x0 + bw / 2, inner.x1 - bw / 2);
    cy = clamp(cy, inner.y0 + bd / 2, inner.y1 - bd / 2);

    const boxAt = (x: number, y: number): Box => ({ x0: x - bw / 2, y0: y - bd / 2, x1: x + bw / 2, y1: y + bd / 2 });
    const free = (x: number, y: number): boolean => {
      if (x - bw / 2 < inner.x0 - 0.5 || x + bw / 2 > inner.x1 + 0.5 || y - bd / 2 < inner.y0 - 0.5 || y + bd / 2 > inner.y1 + 0.5) return false;
      if (sym.under) return true;
      const b = boxAt(x, y);
      if (!desk && others.some((p) => !SYMBOL[p.item.sym]?.under && hits(b, p.box))) return false;
      if (zones.some((z) => hits(b, z))) return false;
      // nothing tall in front of a window
      if (wall !== 'C') {
        const lo = wall === 'N' || wall === 'S' ? b.x0 : b.y0, hi = wall === 'N' || wall === 'S' ? b.x1 : b.y1;
        if (glazing.some((g) => g.room === it.room && g.side === wall && g.sill < sym.h - 5 && lo < g.hi - 1 && hi > g.lo + 1)) return false;
      }
      return true;
    };
    // the nearest free spot: along the wall for a piece against one, anywhere close for a free one
    let spot: [number, number] | null = null;
    if (free(cx, cy)) spot = [cx, cy];
    else if (wall === 'C') {
      for (let ring = 10; ring <= 200 && !spot; ring += 10) {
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
    if (!spot) return false;
    const item: PlanItem = { id: uid(), sym: it.sym, x: Math.round(spot[0]), y: Math.round(spot[1]), w, d, h: sym.h, rot };
    floor.items.push(item);
    placed.push({ room: it.room, box: boxAt(item.x, item.y), item, wall });
    return true;
  };
  for (const it of brief.items) {
    // stairs that find no place the way they were asked are tried turned a quarter: a storey without them is of no use
    if (!place(it) && it.sym === 'stairs') {
      const rot = it.wall === 'N' ? 0 : it.wall === 'E' ? 90 : it.wall === 'S' ? 180 : it.wall === 'W' ? 270 : it.rot;
      place({ ...it, wall: 'C', rot: (rot + 90) % 360 });
    }
  }
  return floor;
}

/**
 * One more storey from a brief, for a plan that is already drawn (the copilot's "add a floor with these
 * rooms"): set on top, with its corner on the corner of the storey below.
 */
export function storeyFromBrief(plan: Plan, brief: BriefFloor): PlanFloor {
  const floor = buildFloor(plan, brief), below = [...plan.floors].reverse().find((f) => f.rooms.length), top = plan.floors[plan.floors.length - 1];
  if (top) floor.height = top.height;
  if (!below) return floor;
  const xs: number[] = [], ys: number[] = [];
  for (const r of below.rooms) for (const p of r.pts) { xs.push(p.x); ys.push(p.y); }
  const dx = Math.min(...xs) - plan.snap / 2, dy = Math.min(...ys) - plan.snap / 2;
  for (const r of floor.rooms) r.pts = r.pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  for (const i of floor.items) { i.x += dx; i.y += dy; }
  return floor;
}

/** The brief as a plan the editor can open. `title` is used when the brief has none. */
export function planFromBrief(brief: PlanBrief, title: string): Plan {
  const plan = newPlan(brief.title || title, brief.floors[0]?.name || '');
  plan.floors = brief.floors.map((f) => buildFloor(plan, f));
  return repairPlan(plan);
}
