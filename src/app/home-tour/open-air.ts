import * as THREE from 'three';
import { ApartmentSpec, AptOpening, AptRoom, AptStairs, AptWall, Rect } from '../models/apartment.model';

/**
 * What stands on a wall line of the spec:
 *  - inside: a wall between two rooms
 *  - facade: an outside wall, also when what lies outside is a balcony
 *  - railing: the open side of a balcony or terrace
 *  - edge: the open side of a patio or a porch, level with the garden: nothing stands there
 */
export type WallRole = 'inside' | 'facade' | 'railing' | 'edge';

export const RAIL_HEIGHT = 1.05;
/** Level with the garden: you walk off them onto the grass. */
const LEVEL = /patio|porch|yard|garden|carport|driveway|court|stoop|ground/i;
/** Open at the sides, with a roof over them. */
const COVERED = /cover|loggia|porch|carport|veranda|gazebo|pergola/i;

export const isOutdoor = (r: Pick<AptRoom, 'type'> | undefined): boolean => r?.type === 'balcony';
/** Nobody walks through a window, nor through a garage door. */
export const walkThrough = (o: AptOpening): boolean => o.type !== 'window' && o.type !== 'garage';

/** Which parts of a home are under the open sky, and what that makes of the walls around them. */
export class OpenAir {
  private readonly out = new Map<string, { level: boolean; covered: boolean }>();
  private readonly roles = new Map<string, WallRole>();

  constructor(spec: Pick<ApartmentSpec, 'rooms' | 'walls'>) {
    for (const r of spec.rooms) if (isOutdoor(r)) this.out.set(r.id, { level: LEVEL.test(r.name), covered: COVERED.test(r.name) });
    for (const w of spec.walls) this.roles.set(w.id, this.roleOf(w));
  }

  /** Is this side of a wall outdoors? (null = around the home) */
  outdoors(room: string | null | undefined): boolean { return !room || this.out.has(room); }
  /** A room with no wall around it and the sky (or just a porch roof) above. */
  room(id: string | null | undefined): boolean { return !!id && this.out.has(id); }
  /** No ceiling and no roof over it. */
  sky(id: string | null | undefined): boolean { return !!id && this.out.get(id)?.covered === false; }
  role(w: AptWall): WallRole { return this.roles.get(w.id) ?? this.roleOf(w); }
  /** A wall that reaches the ceiling: things hang on it, and it is in the way. */
  tall(w: AptWall): boolean { const r = this.role(w); return r === 'inside' || r === 'facade'; }
  /** The indoor side of an outside wall: 0 or 1 as in `rooms`, null for every other wall. */
  indoorSide(w: AptWall): 0 | 1 | null { return this.role(w) !== 'facade' ? null : this.outdoors(w.rooms[0]) ? 1 : 0; }

  private roleOf(w: AptWall): WallRole {
    const [a, b] = w.rooms, oa = this.outdoors(a), ob = this.outdoors(b);
    if (!oa && !ob) return 'inside';
    if (oa !== ob) return 'facade';
    // between a balcony and the outside, or between two of them
    return [a, b].every((r) => !r || this.out.get(r)!.level) ? 'edge' : 'railing';
  }
}

/** What is left of some rectangles once others are cut out of them. */
export function cutOut(rects: Rect[], holes: Rect[]): Rect[] {
  let left = rects;
  for (const [hx0, hz0, hx1, hz1] of holes) {
    left = left.reduce<Rect[]>((all, r) => {
      const [x0, z0, x1, z1] = r, a = Math.max(x0, hx0), b = Math.max(z0, hz0), c = Math.min(x1, hx1), d = Math.min(z1, hz1);
      if (c - a < 1e-6 || d - b < 1e-6) return [...all, r];
      return [...all, ...([[x0, z0, x1, b], [x0, d, x1, z1], [x0, b, a, d], [c, b, x1, d]] as Rect[]).filter((q) => q[2] - q[0] > 1e-6 && q[3] - q[1] > 1e-6)];
    }, []);
  }
  return left;
}

type Box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => THREE.Mesh;

/**
 * A balcony railing in the wall's own frame (x along it, z across it): a low kerb, steel posts, glass between
 * them and a handrail, with a gap at every door. `z` is the line it stands on.
 */
export function railing(box: Box, w: AptWall, len: number, openings: AptOpening[], z: number, H: number, m: { kerb: THREE.Material; steel: THREE.Material; glass: THREE.Material }): void {
  const top = Math.min(RAIL_HEIGHT, H), from = w.extend[0] > 0 ? -Math.abs(z) * 2 : 0, to = len + (w.extend[1] > 0 ? Math.abs(z) * 2 : 0);
  const run = (s: number, e: number) => {
    const L = e - s, mid = (s + e) / 2;
    if (L < 0.08) return;
    box(L, 0.1, 0.1, mid, 0, z, m.kerb);
    box(L, 0.04, 0.055, mid, top - 0.04, z, m.steel);
    box(L, 0.025, 0.03, mid, 0.14, z, m.steel);
    const n = Math.max(1, Math.round(L / 1.15)), step = (L - 0.04) / n;
    for (let i = 0; i <= n; i++) box(0.04, top - 0.14, 0.04, s + 0.02 + i * step, 0.1, z, m.steel);
    for (let i = 0; i < n; i++) box(step - 0.07, top - 0.24, 0.012, s + 0.02 + (i + 0.5) * step, 0.18, z, m.glass).castShadow = false;
  };
  let u = from;
  for (const o of openings.filter(walkThrough)) { run(u, o.t - o.width / 2); u = o.t + o.width / 2; }
  run(u, to);
}

/**
 * Stairs up to the next floor: closed steps with a wooden tread each, a handrail on either side. Straight, or
 * (`turn`) up one half, over a landing at half height and back along the other. Cut off at the height `H`.
 */
export function buildStairs(s: AptStairs, full: number, H: number, m: { step: THREE.Material; tread: THREE.Material; steel: THREE.Material; dark: THREE.Material }): THREE.Group {
  const [x0, z0, x1, z1] = s.rect, alongX = s.up === 'left' || s.up === 'right';
  const run = alongX ? x1 - x0 : z1 - z0, wide = alongX ? z1 - z0 : x1 - x0;
  const inner = new THREE.Group();
  // built climbing towards -z in a box `wide` across and `run` deep around the origin
  const box: Box = (w, h, d, x, y, z, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    inner.add(mesh);
    return mesh;
  };
  const flight = (cx: number, w: number, zFrom: number, zTo: number, y0: number, y1: number) => {
    const n = Math.max(2, Math.round((y1 - y0) / 0.18)), rise = (y1 - y0) / n, going = (zTo - zFrom) / n, deep = Math.abs(going);
    for (let i = 0; i < n; i++) {
      const top = y0 + rise * (i + 1), z = zFrom + going * (i + 0.5);
      if (top > H) break;
      box(w, top - 0.03, deep, cx, 0, z, m.step);
      box(w, 0.03, deep + 0.025, cx, top - 0.03, z - Math.sign(going) * 0.0125, m.tread);
      if (i % 3 === 1) for (const side of [-1, 1]) {
        const h = Math.min(0.86, H - top);
        if (h > 0.05) box(0.025, h, 0.025, cx + side * (w / 2 - 0.04), top, z, m.steel);
      }
    }
    // the handrail ends where it reaches the ceiling (or the cut)
    const lift = rise / 2 + 0.87, share = Math.min(1 - 0.75 / n, (H - lift - y0) / (y1 - y0)), from = 0.75 / n;
    if (share - from < 0.15) return;
    const rail = Math.hypot(zTo - zFrom, y1 - y0) * (share - from), at = (from + share) / 2;
    for (const side of [-1, 1]) {
      const r = box(0.045, 0.045, rail, cx + side * (w / 2 - 0.04), 0, zFrom + (zTo - zFrom) * at, m.steel);
      r.position.y = y0 + (y1 - y0) * at + lift;
      r.rotation.x = -Math.atan2(y1 - y0, zTo - zFrom);
      if (going < 0) r.rotation.x = Math.atan2(y1 - y0, -(zTo - zFrom));
    }
  };
  if (s.below) {
    // down to the floor below: the opening in the floor, seen dark, with a railing on the three sides nobody steps off
    box(wide - 0.06, 0.006, run - 0.06, 0, 0, 0, m.dark).castShadow = false;
    const guard = (w: number, d: number, x: number, z: number) => {
      const n = Math.max(1, Math.round(Math.max(w, d) / 0.13));
      box(w, 0.05, d, x, 0.95, z, m.steel);
      box(w, 0.05, d, x, 0, z, m.step);
      for (let i = 0; i <= n; i++) box(0.016, 0.9, 0.016, x + (w > d ? (i / n - 0.5) * (w - 0.04) : 0), 0.05, z + (w > d ? 0 : (i / n - 0.5) * (d - 0.04)), m.steel);
    };
    if (H >= 1) { guard(0.04, run, -wide / 2 + 0.02, 0); guard(0.04, run, wide / 2 - 0.02, 0); guard(wide, 0.04, 0, run / 2 - 0.02); }
  } else if (s.turn && wide >= 1.3 && run >= 1.6) {
    const land = Math.min(wide / 2, run * 0.35), w = wide / 2 - 0.04, mid = full / 2, side = wide / 4 + 0.02;
    flight(-side, w, run / 2, -run / 2 + land, 0, mid);
    if (mid <= H) { box(wide, mid - 0.03, land, 0, 0, -run / 2 + land / 2, m.step); box(wide, 0.03, land, 0, mid - 0.03, -run / 2 + land / 2, m.tread); }
    flight(side, w, -run / 2 + land, run / 2, mid, full);
  } else flight(0, wide, run / 2, -run / 2, 0, full);
  inner.rotation.y = s.up === 'up' ? 0 : s.up === 'left' ? Math.PI / 2 : s.up === 'down' ? Math.PI : -Math.PI / 2;
  inner.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const out = new THREE.Group();
  out.add(inner);
  return out;
}
