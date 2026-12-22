// Floor Plan Maker: a plan read from a picture (the server's `PlanReading`, see the API's floor-plan.import.ts)
// → a floor the editor can open and change. The server says what is on the picture and where; everything here
// is geometry: outlines, the wall left between rooms, which wall a door goes on.
import { FurnitureId } from '../models/apartment.model';
import { OpeningKind, Plan, PlanBackground, PlanFloor, PlanItem, PlanNote, PlanOpening, PlanRoom, Pt, attach, bbox, clockwise, nearestHost, newFloor, offsetPoly, polyArea, uid } from './plan-model';
import { FLOOR_COLOR } from './plan-generate';
import { OPENING, SYMBOL, SYMBOLS } from './plan-symbols';
import { settledStairs } from './plan-stair-geom';

/** Centimetres, y down, the top-left corner of the rooms at (0, 0). */
export interface PlanReading {
  /** Each room as rectangles that touch its neighbours: the wall between two rooms runs along the shared edge. */
  rooms: { name: string; type: string; rects: [number, number, number, number][] }[];
  openings: { kind: 'door' | 'sliding' | 'opening' | 'window' | 'garage'; x: number; y: number; w: number; along: 'x' | 'y'; entrance?: boolean }[];
  /** `kind` is one of the editor's own symbols (stairs, fireplace, hob…) or a Home Tour furniture kind. */
  items: { kind: string; x: number; y: number; w: number; d: number; rot: number; name?: string }[];
  /** The names of the areas of an open space that became one room, each where its area is. */
  labels?: { text: string; x: number; y: number }[];
  /** Where the whole picture lies on the sheet. */
  image: { x: number; y: number; w: number; h: number };
  sizes: 'overall' | 'printed' | 'area' | 'doors' | 'default';
  warnings: string[];
}

/** The reader's room types → the colours a generated plan gives its rooms. */
const TYPE_COLOR: Record<string, string> = {
  living: FLOOR_COLOR['living'], dining: FLOOR_COLOR['dining'], kitchen: FLOOR_COLOR['kitchen'], bedroom: FLOOR_COLOR['bedroom'],
  bathroom: FLOOR_COLOR['bathroom'], hallway: FLOOR_COLOR['hall'], closet: FLOOR_COLOR['storage'], laundry: FLOOR_COLOR['laundry'],
  office: FLOOR_COLOR['office'], balcony: FLOOR_COLOR['balcony'], garage: FLOOR_COLOR['garage'],
};
const OPENING_KIND: Record<string, OpeningKind> = { door: 'door', sliding: 'sliding-door', opening: 'opening', window: 'window', garage: 'garage-door' };

/** The editor's symbol for each kind of Home Tour furniture: the symbol with that name, else the first that is built as it. */
const SYMBOL_OF: Partial<Record<string, string>> = {};
for (const s of SYMBOLS) if (s.k3 && (!SYMBOL_OF[s.k3] || s.id === s.k3)) SYMBOL_OF[s.k3] = s.id;

/**
 * The outlines of a set of rectangles taken together: one outline for each separate piece, the biggest first.
 * A room is one rectangle, or two or three for an L or a U; several rooms open to each other come as all
 * their rectangles. Holes (a room all around a shaft) are left out: the editor's rooms have none.
 */
export function outlines(rects: [number, number, number, number][]): Pt[][] {
  const xs = [...new Set(rects.reduce<number[]>((a, r) => a.concat(r[0], r[2]), []))].sort((a, b) => a - b);
  const ys = [...new Set(rects.reduce<number[]>((a, r) => a.concat(r[1], r[3]), []))].sort((a, b) => a - b);
  const nx = xs.length - 1, ny = ys.length - 1;
  if (nx < 1 || ny < 1) return [];
  const full: boolean[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    full.push(rects.some((r) => cx > r[0] && cx < r[2] && cy > r[1] && cy < r[3]));
  }
  const at = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nx && j < ny && full[j * nx + i];
  // every side of a full cell that faces an empty one, walked with the room on the right (clockwise on screen)
  const next = new Map<string, [number, number][]>();
  const edge = (a: [number, number], b: [number, number]): void => { const k = a.join(','); next.set(k, [...(next.get(k) ?? []), b]); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!at(i, j)) continue;
    if (!at(i, j - 1)) edge([i, j], [i + 1, j]);
    if (!at(i + 1, j)) edge([i + 1, j], [i + 1, j + 1]);
    if (!at(i, j + 1)) edge([i + 1, j + 1], [i, j + 1]);
    if (!at(i - 1, j)) edge([i, j + 1], [i, j]);
  }
  const loops: Pt[][] = [];
  for (const start of [...next.keys()]) {
    while (next.get(start)?.length) {
      const loop: [number, number][] = [];
      let p = start.split(',').map(Number) as [number, number], from: [number, number] | null = null;
      for (let guard = 0; guard < 100000; guard++) {
        const outs: [number, number][] = next.get(p.join(',')) ?? [];
        if (!outs.length) break;
        // where two corners of the room meet at one point, keep to the right: the outline stays one piece of room
        let pick = 0;
        if (outs.length > 1 && from) {
          const dx = p[0] - from[0], dy = p[1] - from[1];
          const turn = (q: [number, number]): number => { const ex = q[0] - p[0], ey = q[1] - p[1]; return dx * ey - dy * ex; };
          pick = outs.reduce((best, q, k) => (turn(q) > turn(outs[best]) ? k : best), 0);
        }
        const to = outs.splice(pick, 1)[0];
        loop.push(p);
        from = p;
        p = to;
        if (p.join(',') === start) break;
      }
      if (loop.length < 4) continue;
      // corners only: points along a straight side are dropped
      const pts = loop.map(([i, j]) => ({ x: xs[i], y: ys[j] }));
      const corners = pts.filter((q, k) => {
        const a = pts[(k - 1 + pts.length) % pts.length], b = pts[(k + 1) % pts.length];
        return Math.abs((q.x - a.x) * (b.y - q.y) - (q.y - a.y) * (b.x - q.x)) > 1e-6;
      });
      // a loop walked with the room on the right has a positive area on screen; a hole runs the other way
      let area = 0;
      for (let k = 0; k < corners.length; k++) { const a = corners[k], b = corners[(k + 1) % corners.length]; area += a.x * b.y - b.x * a.y; }
      if (corners.length >= 4 && area > 0) loops.push(corners);
    }
  }
  return loops.sort((a, b) => polyArea(b) - polyArea(a));
}

type Rect = [number, number, number, number];

/**
 * Walls that are meant to be one line, put on one line. The reader places each room by itself, so two rooms
 * along the same wall can end a few centimetres apart, which would draw as a step in that wall: edges within
 * `tol` of each other all move to the one the longest stretch of wall lies on.
 */
export function alignRects(rooms: Rect[][], tol = 16): Rect[][] {
  const settle = (axis: 0 | 1): Map<number, number> => {
    const weight = new Map<number, number>();
    for (const rects of rooms) for (const q of rects) for (const k of [axis, axis + 2]) weight.set(q[k], (weight.get(q[k]) ?? 0) + (axis ? q[2] - q[0] : q[3] - q[1]));
    const vals = [...weight.keys()].sort((a, b) => a - b), to = new Map<number, number>();
    for (let i = 0; i < vals.length;) {
      let j = i, best = vals[i];
      while (j + 1 < vals.length && vals[j + 1] - vals[i] <= tol) j++;
      for (let k = i; k <= j; k++) if ((weight.get(vals[k]) ?? 0) > (weight.get(best) ?? 0)) best = vals[k];
      for (let k = i; k <= j; k++) to.set(vals[k], best);
      i = j + 1;
    }
    return to;
  };
  const xs = settle(0), ys = settle(1);
  return rooms.map((rects) => rects.map((q): Rect => [xs.get(q[0]) ?? q[0], ys.get(q[1]) ?? q[1], xs.get(q[2]) ?? q[2], ys.get(q[3]) ?? q[3]]));
}

/**
 * The reading as one floor of `plan`. Rooms come touching each other: each is drawn half a partition smaller
 * all round, which leaves the plan's thin wall between two rooms. `picture` is the picture itself, kept where
 * the reading says it belongs so that it can be laid over the rooms to check them.
 */
export function floorFromReading(plan: Plan, reading: PlanReading, name: string, picture?: string | null): PlanFloor {
  const floor = newFloor(name), inset = plan.snap / 2;
  const rects = alignRects(reading.rooms.map((r) => r.rects));
  reading.rooms.forEach((r, n) => {
    // a strip a few centimetres wide is the reader rounding a wall, not a part of the room: it would leave a notch in the outline
    const wide = rects[n].filter((q) => Math.min(q[2] - q[0], q[3] - q[1]) >= 12);
    const loops = outlines(wide.length ? wide : rects[n]);
    loops.forEach((loop, k) => {
      const outer = clockwise(loop);
      let pts = offsetPoly(outer, -inset);
      if (polyArea(pts) >= polyArea(outer)) pts = offsetPoly(outer, inset); // the outline ran the other way round
      // slivers are not rooms (a cupboard 45 cm deep is one): under 35 cm either way, or a leftover beside the room itself.
      // Measured wall to wall, before the walls take their share: lining the walls up can already cost a closet 10 cm.
      const o = bbox(outer), b = bbox(pts), area = polyArea(outer);
      if (o.x1 - o.x0 < 35 || o.y1 - o.y0 < 35 || area < 2000 || (k > 0 && area < 10000) || b.x1 - b.x0 < 15 || b.y1 - b.y0 < 15) return;
      const room: PlanRoom = { id: uid(), name: r.name, pts: pts.map((p) => ({ x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2 })), color: TYPE_COLOR[r.type] ?? '#f3eee2' };
      floor.rooms.push(room);
    });
  });

  for (const o of reading.openings) {
    const kind = OPENING_KIND[o.kind] ?? 'door', def = OPENING[kind];
    const host = nearestHost(plan, floor, { x: o.x, y: o.y }, 45);
    if (!host) continue;
    // a wide swing door is a double door; the hole is never wider than its wall allows (attach sees to that)
    const w = Math.round(Math.min(600, Math.max(kind === 'window' ? 40 : 60, o.w)));
    const opening: PlanOpening = { id: uid(), kind: kind === 'door' && w > 125 ? 'double-door' : kind, t: host.t, w, h: def.h, sill: def.sill };
    attach(plan, floor, opening, host);
    floor.openings.push(opening);
  }

  for (const it of reading.items) {
    // the editor's own symbol when the reading names one (stairs, hob, king bed…), else its symbol for that Home Tour furniture
    const id = SYMBOL[it.kind] ? it.kind : SYMBOL_OF[it.kind as FurnitureId], sym = id ? SYMBOL[id] : undefined;
    if (!id || !sym) continue;
    const item: PlanItem = {
      id: uid(), sym: id, x: Math.round(it.x), y: Math.round(it.y),
      w: Math.round(Math.min(600, Math.max(15, it.w || sym.w))), d: Math.round(Math.min(600, Math.max(15, it.d || sym.d))), h: sym.h, rot: ((Math.round(it.rot) % 360) + 360) % 360,
    };
    if (it.name) item.name = String(it.name).slice(0, 40);
    floor.items.push(item);
  }

  // stairs the reading left through a wall or starting against one are put where they can be used
  for (const st of settledStairs(plan, floor)) {
    const item = floor.items.find((i) => i.id === st.id);
    if (item) Object.assign(item, { x: Math.round(st.x), y: Math.round(st.y), rot: st.rot });
  }

  for (const l of reading.labels ?? []) {
    const note: PlanNote = { id: uid(), kind: 'label', x: Math.round(l.x), y: Math.round(l.y), x2: Math.round(l.x), y2: Math.round(l.y), text: String(l.text).slice(0, 40), size: 16 };
    floor.notes.push(note);
  }

  if (picture && reading.image.w > 10 && reading.image.h > 10) {
    const bg: PlanBackground = { src: picture, x: reading.image.x, y: reading.image.y, w: reading.image.w, h: reading.image.h, opacity: 0.45, ref: true };
    floor.bg = bg;
  }
  return floor;
}

/** Moves a floor so that its top-left corner lies on that of another floor (a storey read from its own picture). */
export function alignFloor(floor: PlanFloor, onto: PlanFloor): void {
  const corner = (f: PlanFloor): Pt | null => {
    const pts = f.rooms.reduce<Pt[]>((a, r) => a.concat(r.pts), []);
    if (!pts.length) return null;
    const b = bbox(pts);
    return { x: b.x0, y: b.y0 };
  };
  const a = corner(floor), b = corner(onto);
  if (!a || !b) return;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const r of floor.rooms) r.pts = r.pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  for (const i of floor.items) { i.x += dx; i.y += dy; }
  if (floor.bg) { floor.bg.x += dx; floor.bg.y += dy; }
}
