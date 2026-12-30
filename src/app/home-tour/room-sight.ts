import { AptRoom, AptWall, ApartmentSpec } from '../models/apartment.model';
import { OpenAir } from './open-air';

interface Gate { rooms: [string | null, string | null]; ax: number; az: number; bx: number; bz: number }
interface Pane { room: string; x: number; z: number; nx: number; nz: number }
/** A slice of the circle around the eye: where it starts (radians) and how wide it is. */
type Slice = [from: number, width: number];

const TURN = Math.PI * 2;
const wrap = (a: number) => ((a % TURN) + TURN) % TURN;
/** How far (x, z) is from the line between two points. */
const distance = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
  return Math.hypot(x - ax - ux * t, z - az - uz * t);
};

/**
 * Which rooms can be seen from a spot in the home: its own, and those behind the doorways in view, through
 * doorway after doorway. What stands in the other rooms does not have to be drawn. It errs on the safe side:
 * a room that might just show is counted as seen, so nothing ever pops into view.
 */
export class RoomSight {
  private readonly gates: Gate[] = [];
  private readonly panes: Pane[] = [];
  /** Balconies and terraces: seen over their railing by whoever looks out on their side. */
  private readonly open: AptRoom[];

  constructor(spec: ApartmentSpec, air = new OpenAir(spec)) {
    this.open = spec.rooms.filter((r) => air.room(r.id));
    const walls = new Map(spec.walls.map((w) => [w.id, w]));
    for (const o of spec.openings) {
      const w = walls.get(o.wall);
      if (!w) continue;
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
      const dx = (w.b[0] - w.a[0]) / len, dz = (w.b[1] - w.a[1]) / len;
      const at = (t: number): [number, number] => [w.a[0] + dx * t, w.a[1] + dz * t];
      if (o.type === 'garage') continue; // shut
      const [r0, r1] = w.rooms, side = air.indoorSide(w);
      if (r0 && r1) {
        const [ax, az] = at(o.t - o.width / 2), [bx, bz] = at(o.t + o.width / 2);
        this.gates.push({ rooms: [r0, r1], ax, az, bx, bz });
      }
      if (side !== null) {
        const [x, z] = at(o.t), out = side === 0 ? 1 : -1; // the wall's normal (dz, dx) points at its second room
        this.panes.push({ room: w.rooms[side]!, x, z, nx: dz * out, nz: dx * out });
      }
    }
    spec.rooms.forEach((r, i) => { for (const q of spec.rooms.slice(i + 1)) this.openBorders(r, q, spec.walls); });
  }

  /** Where two rooms meet without a wall (a kitchen that is part of the living room), one looks into the other as through a wide doorway. */
  private openBorders(r: AptRoom, q: AptRoom, walls: AptWall[]): void {
    const STEP = 0.1, GAP = 0.35; // rooms may be drawn up to a wall's thickness apart
    for (const p of r.rects) for (const o of q.rects) for (const across of [0, 1]) {
      const along = 1 - across, lo = Math.max(p[along], o[along]), hi = Math.min(p[along + 2], o[along + 2]);
      if (hi - lo < STEP) continue;
      const sides = [[p[across + 2], o[across]], [p[across], o[across + 2]]].filter(([a, b]) => Math.abs(a - b) <= GAP);
      if (!sides.length) continue;
      const line = (sides[0][0] + sides[0][1]) / 2, spot = (t: number): [number, number] => (across === 0 ? [line, t] : [t, line]);
      const walled = (t: number) => { const [x, z] = spot(t); return walls.some((w) => distance(x, z, w.a[0], w.a[1], w.b[0], w.b[1]) < w.thickness / 2 + GAP / 2 && Math.abs(w.a[across] - w.b[across]) < Math.abs(w.a[along] - w.b[along])); };
      let from: number | null = null;
      for (let t = lo; ; t = Math.min(hi, t + STEP)) {
        const open = !walled(t);
        if (open && from === null) from = Math.max(lo, t - STEP);
        if (from !== null && (!open || t >= hi)) {
          const [ax, az] = spot(from), [bx, bz] = spot(t);
          this.gates.push({ rooms: [r.id, q.id], ax, az, bx, bz });
          from = null;
        }
        if (t >= hi) break;
      }
    }
  }

  /** The rooms seen from (x, z) in `room`, looking all around. */
  from(x: number, z: number, room: string): Set<string> {
    const seen = new Set<string>();
    this.look(x, z, room, [0, TURN], seen, [room]);
    // on a balcony: over the railing, into every window that faces this way, and onto the other balconies
    if (this.open.some((r) => seen.has(r.id))) {
      if (this.open.some((r) => r.id === room)) {
        for (const r of this.open) seen.add(r.id);
        for (const q of this.panes) if ((x - q.x) * q.nx + (z - q.z) * q.nz > 0) seen.add(q.room);
      }
    }
    // out of a window onto a balcony on that side of the home
    for (const p of this.panes) {
      if (!seen.has(p.room)) continue;
      for (const r of this.open) if (r.rects.some(([x0, z0, x1, z1]) => [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].some(([a, b]) => (a - p.x) * p.nx + (b - p.z) * p.nz > 0.1))) seen.add(r.id);
    }
    // out of one window and in through another: only where the two outside walls face each other
    for (const p of this.panes) {
      if (!seen.has(p.room)) continue;
      for (const q of this.panes) if ((q.x - p.x) * p.nx + (q.z - p.z) * p.nz > 0.1 && (p.x - q.x) * q.nx + (p.z - q.z) * q.nz > 0.1) seen.add(q.room);
    }
    return seen;
  }

  private look(x: number, z: number, room: string, slice: Slice, seen: Set<string>, path: string[]): void {
    seen.add(room);
    if (path.length > 8) return;
    for (const g of this.gates) {
      const next = g.rooms[0] === room ? g.rooms[1] : g.rooms[1] === room ? g.rooms[0] : null;
      if (!next || path.includes(next)) continue;
      const view = this.through(x, z, g, slice);
      if (view) this.look(x, z, next, view, seen, [...path, next]);
    }
  }

  /** What is left of a slice behind a doorway; all of it when standing in that doorway. */
  private through(x: number, z: number, g: Gate, slice: Slice): Slice | null {
    if (distance(x, z, g.ax, g.az, g.bx, g.bz) < 0.5) return slice;
    const a = Math.atan2(g.az - z, g.ax - x), b = Math.atan2(g.bz - z, g.bx - x), turn = wrap(b - a), spare = 0.05;
    const gate: Slice = turn < Math.PI ? [a - spare, turn + spare * 2] : [b - spare, TURN - turn + spare * 2];
    if (slice[1] >= TURN) return gate;
    const d = wrap(gate[0] - slice[0]), inside = d < slice[1], over = d + gate[1] - TURN;
    if (inside && over > 0) return slice;
    if (inside) return [slice[0] + d, Math.min(slice[1] - d, gate[1])];
    return over > 0 ? [slice[0], Math.min(over, slice[1])] : null;
  }
}
