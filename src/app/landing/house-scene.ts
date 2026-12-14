/**
 * A tiny orthographic 3D renderer for the landing hero: a furnished house drawn as SVG line art.
 *
 * Everything is axis-aligned convex solids (boxes, a gable prism, octagonal prisms), so drawing
 * order can be solved exactly with separating axes, without a WebGL dependency on the landing page.
 * The scene is rebuilt every frame from a few parameters (rotation, cutaway amount, build-in amount,
 * style palette), which keeps the animation code trivial.
 */

type V3 = [number, number, number];

export type HouseStyle = 'modern' | 'japandi' | 'boho';
export type HouseView = 'exterior' | 'interior';

interface Palette {
  floor: string; wall: string; rug: string; sofa: string; soft: string; wood: string;
  accent: string; bed: string; plant: string; metal: string; tile: string;
}

export const HOUSE_STYLES: { id: HouseStyle; label: string }[] = [
  { id: 'modern', label: 'Modern' },
  { id: 'japandi', label: 'Japandi' },
  { id: 'boho', label: 'Boho' },
];

const PALETTES: Record<HouseStyle, Palette> = {
  modern: { floor: '#d6c09d', wall: '#fbfaf7', rug: '#e4e2db', sofa: '#1d3a57', soft: '#dfe6ec', wood: '#b08457', accent: '#e8480c', bed: '#fbfaf7', plant: '#5f7f5b', metal: '#3d5266', tile: '#e6ecf0' },
  japandi: { floor: '#e8dbc3', wall: '#f7f4ee', rug: '#efe7d6', sofa: '#cdbfa6', soft: '#e7dfcf', wood: '#c4a27a', accent: '#2f2c28', bed: '#f3efe6', plant: '#7d8f6c', metal: '#2f2c28', tile: '#ece7de' },
  boho: { floor: '#c49668', wall: '#f6eee2', rug: '#c0643c', sofa: '#e2c69e', soft: '#e7b77a', wood: '#8b5a35', accent: '#b9502a', bed: '#f1e3cd', plant: '#4f7a4a', metal: '#6b4a33', tile: '#e8dccb' },
};

const INK = '#0b1f33';
const EXT = { wall: '#fbfaf7', roof: '#12293f', gable: '#efede6', door: '#e8480c', glass: '#dfe6ec', flat: '#f2f1ec', poche: '#0b1f33' };

interface Face { pts: V3[]; n: V3; color: string; poche?: boolean }
interface Decal { n: V3; pts: V3[]; color: string; line?: [V3, V3] }
interface Solid {
  faces: Face[];
  min: V3; max: V3;
  opacity: number;
  stroke: number;
  decals?: Decal[];
  after?: Solid;            // drawn immediately after this solid (chimney on roof)
  order?: number;           // forced layer: lower first (floor slab)
}

interface Label { at: V3; tag: string; lift: number; opacity: number }

const W = 10, D = 7, H = 3.0, HR = 5.4, R = D / 2;     // main volume
const AX = -4.6, AY = 2.2, AH = 2.7;                    // annex x AX..0, y AY..D
const T = 0.2;                                          // wall thickness
const CX = 2.7, CY = 3.5, CZ = 0.9;                     // orbit centre

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const LIGHT = norm([-0.45, 0.8, 0.9]);

function shade(hex: string, n: V3): string {
  const k = n[2] > 0.9 ? 1 : 0.8 + 0.2 * Math.max(0, dot(n, LIGHT));
  const v = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.round(((v >> s) & 255) * k);
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}

function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
             color: string, opts: { top?: string; poche?: boolean; opacity?: number; stroke?: number } = {}): Solid {
  const f = (n: V3, pts: V3[], c = color, poche = false): Face => ({ n, pts, color: c, poche });
  return {
    min: [x0, y0, z0], max: [x1, y1, z1], opacity: opts.opacity ?? 1, stroke: opts.stroke ?? 1,
    faces: [
      f([0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], opts.top ?? color, !!opts.poche),
      f([-1, 0, 0], [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]),
      f([1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]),
      f([0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]),
      f([0, 1, 0], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]),
    ],
  };
}

function prism(cx: number, cy: number, r: number, z0: number, z1: number, color: string, opacity = 1, sides = 8): Solid {
  const ring = (z: number): V3[] => Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z] as V3;
  });
  const lo = ring(z0), hi = ring(z1);
  const faces: Face[] = [{ n: [0, 0, 1], pts: hi, color }];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const a = ((i + 0.5) / sides) * Math.PI * 2 + Math.PI / sides;
    faces.push({ n: [Math.cos(a), Math.sin(a), 0], pts: [lo[i], lo[j], hi[j], hi[i]], color });
  }
  return { faces, min: [cx - r, cy - r, z0], max: [cx + r, cy + r, z1], opacity, stroke: 0.8 };
}

/** Rectangle on the outer face of a wall, `n` is the face normal. u runs along the wall. */
function opening(n: V3, plane: number, u0: number, u1: number, z0: number, z1: number, color: string, mullion = true): Decal {
  const along = n[0] !== 0 ? 1 : 0;           // walls facing ±x run along y
  const off = plane + 0.02 * (n[0] + n[1]);
  const P = (u: number, z: number): V3 => (along ? [off, u, z] : [u, off, z]);
  const m = (u0 + u1) / 2;
  return { n, color, pts: [P(u0, z0), P(u1, z0), P(u1, z1), P(u0, z1)], line: mullion ? [P(m, z0), P(m, z1)] : undefined };
}

export class HouseScene {
  yaw = (-128 * Math.PI) / 180;
  pitch = (31 * Math.PI) / 180;
  cut = 0;                // 0 exterior … 1 interior cutaway
  build = 0;              // 0 … 1 build-in on load
  style: HouseStyle = 'modern';
  readonly scale = 33;

  /** Direction from the scene toward the camera, in world space. */
  private cam(): V3 {
    const cp = Math.cos(this.pitch);
    return [-cp * Math.sin(this.yaw), -cp * Math.cos(this.yaw), Math.sin(this.pitch)];
  }

  project(p: V3): [number, number] {
    const dx = p[0] - CX, dy = p[1] - CY, dz = p[2] - CZ;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const X = dx * c - dy * s, Y = dx * s + dy * c;
    return [X * this.scale, -(Y * Math.sin(this.pitch) + dz * Math.cos(this.pitch)) * this.scale];
  }

  /** Screen angle (degrees) of world north (-y), for the compass. */
  northAngle(): number {
    const [x0, y0] = this.project([CX, CY, CZ]);
    const [x1, y1] = this.project([CX, CY - 1, CZ]);
    return (Math.atan2(x1 - x0, -(y1 - y0)) * 180) / Math.PI;
  }

  private solids(): { list: Solid[]; labels: Label[] } {
    const p = PALETTES[this.style];
    const t = this.cut, g = this.build;
    const c = this.cam();
    const ch = Math.hypot(c[0], c[1]) || 1;
    const facing = (n: V3) => (n[0] * c[0] + n[1] * c[1]) / ch > 0.12;
    const inside = t > 0.01;
    const list: Solid[] = [];
    const ease = (x: number) => x * x * (3 - 2 * x);
    const fade = 1 - Math.min(1, t * 2);                    // exterior details fade out first
    const grow = ease(Math.max(0, (t - 0.25) / 0.75));      // furniture grows in after the walls drop
    const CUT_H = 1.05;

    // floor slab: main + annex
    list.push({ ...box(0, 0, -0.25, W, D, 0, EXT.wall, { top: inside ? p.floor : EXT.flat }), order: -2 });
    list.push({ ...box(AX, AY, -0.25, 0, D, 0, EXT.wall, { top: inside ? p.floor : EXT.flat }), order: -2 });

    /** A wall segment. Perimeter walls keep full height at the back of the cutaway. */
    const wall = (x0: number, y0: number, x1: number, y1: number, h: number, out: V3 | null, decals: Decal[] = []) => {
      const front = out ? facing(out) : true;
      const target = out && !front ? h : CUT_H;
      const top = (h + (target - h) * ease(t)) * (0.15 + 0.85 * g);
      const s = box(x0, y0, 0, x1, y1, top, inside ? p.wall : EXT.wall, { top: EXT.poche, poche: true });
      if (out) {
        // the outer face keeps the exterior finish
        for (const f of s.faces) if (f.n[0] === out[0] && f.n[1] === out[1]) f.color = EXT.wall;
        s.decals = decals.filter(d => Math.max(...d.pts.map(q => q[2])) <= top + 0.01);
      }
      list.push(s);
    };

    const fy: V3 = [0, 1, 0], by: V3 = [0, -1, 0], rx: V3 = [1, 0, 0], lx: V3 = [-1, 0, 0];
    const glass = EXT.glass;
    const fd = fade > 0 ? fade : 0;
    const op = (d: Decal) => (fd > 0 ? d : null);
    const keep = (ds: (Decal | null)[]) => ds.filter((d): d is Decal => !!d);

    // main perimeter
    wall(0, 0, W, T, H, by, keep([op(opening(by, 0, 1.2, 2.8, 1.0, 2.3, glass)), op(opening(by, 0, 7.0, 8.6, 1.0, 2.3, glass))]));
    wall(0, D - T, W, D, H, fy, keep([
      op(opening(fy, D, 0.9, 2.5, 1.0, 2.4, glass)), op(opening(fy, D, 3.3, 4.9, 1.0, 2.4, glass)),
      op(opening(fy, D, 5.6, 6.7, 0, 2.3, EXT.door, false)), op(opening(fy, D, 7.6, 9.2, 1.0, 2.4, glass)),
    ]));
    wall(W - T, T, W, D - T, H, rx, keep([op(opening(rx, W, 1.0, 2.6, 1.0, 2.4, glass)), op(opening(rx, W, 4.4, 6.0, 1.0, 2.4, glass))]));
    wall(0, T, T, AY, H, lx);
    // shared wall main | annex (a partition), with a doorway
    wall(0, AY, T, 4.0, H, null);
    wall(0, 5.0, T, D - T, H, null);
    if (!inside) list.push(box(0, 4.0, 2.1, T, 5.0, H * (0.15 + 0.85 * g), EXT.wall));
    // annex perimeter
    wall(AX, AY, 0, AY + T, AH, by);
    wall(AX, AY + T, AX + T, D - T, AH, lx, keep([op(opening(lx, AX, 3.4, 5.6, 0.7, 2.1, glass))]));
    wall(AX, D - T, 0, D, AH, fy, keep([op(opening(fy, D, AX + 0.7, -0.7, 0.6, 2.1, glass))]));
    // partitions: living | bedroom + bath, bedroom | bath
    if (inside) {
      wall(6.0, T, 6.0 + T, 3.2, H, null);
      wall(6.0, 4.2, 6.0 + T, D - T, H, null);
      wall(6.0 + T, 4.2, 8.0, 4.2 + T, H, null);
      wall(8.9, 4.2, W - T, 4.2 + T, H, null);
    }

    // roofs + chimney: lift off and fade during the cutaway, drop in during the build
    const lift = t * 3.2 + (1 - g) * 2.5;
    const ro = (1 - Math.min(1, t * 1.7)) * g;
    if (ro > 0.02) {
      const z0 = H + lift, z1 = HR + lift;
      const a = norm([0, -(z1 - z0), R]), b = norm([0, z1 - z0, R]);
      const roof: Solid = {
        min: [0, 0, z0], max: [W, D, z1], opacity: ro, stroke: 1.1,
        faces: [
          { n: a, color: EXT.roof, pts: [[0, 0, z0], [W, 0, z0], [W, R, z1], [0, R, z1]] },
          { n: b, color: EXT.roof, pts: [[0, R, z1], [W, R, z1], [W, D, z0], [0, D, z0]] },
          { n: [-1, 0, 0], color: EXT.gable, pts: [[0, 0, z0], [0, R, z1], [0, D, z0]] },
          { n: [1, 0, 0], color: EXT.gable, pts: [[W, 0, z0], [W, D, z0], [W, R, z1]] },
        ],
        decals: [{ n: [1, 0, 0], color: glass, pts: Array.from({ length: 16 }, (_, i) => {
          const q = (i / 16) * Math.PI * 2; return [W + 0.02, R + 0.42 * Math.cos(q), z0 + 1.15 + 0.42 * Math.sin(q)] as V3;
        }) }, { n: [-1, 0, 0], color: glass, pts: Array.from({ length: 16 }, (_, i) => {
          const q = (i / 16) * Math.PI * 2; return [-0.02, R + 0.42 * Math.cos(q), z0 + 1.15 + 0.42 * Math.sin(q)] as V3;
        }) }],
      };
      roof.after = box(3.0, R - 0.4, z1 - 0.3, 3.9, R + 0.4, z1 + 0.9, EXT.wall, { opacity: ro, top: EXT.flat });
      list.push(roof);
      list.push(box(AX, AY, AH + lift * 0.9, 0, D, AH + 0.15 + lift * 0.9, EXT.flat, { opacity: ro }));
    }

    const labels: Label[] = [];
    if (fade > 0.02) {
      labels.push({ at: [W * 0.7, R, HR + lift], tag: 'A', lift: 1.0, opacity: fade * g });
      labels.push({ at: [AX / 2, (AY + D) / 2, AH + 0.15 + lift * 0.9], tag: 'B', lift: 1.6, opacity: fade * g });
      labels.push({ at: [6.15, D, 2.3], tag: 'C', lift: 1.9, opacity: fade * g });
    }

    if (grow > 0.01) {
      const z = (h: number) => 0.02 + h * grow;           // furniture rises out of the floor
      const fo = Math.min(1, grow * 1.5);
      const F = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: string, top?: string) =>
        list.push(box(x0, y0, 0.02 + z0 * grow, x1, y1, z(z1), col, { top, opacity: fo, stroke: 0.8 }));
      const P = (cx: number, cy: number, r: number, z0: number, z1: number, col: string) =>
        list.push(prism(cx, cy, r, 0.02 + z0 * grow, z(z1), col, fo));
      const rug = (x0: number, y0: number, x1: number, y1: number, col: string) =>
        list.push(box(x0, y0, 0, x1, y1, 0.02, col, { opacity: fo, stroke: 0.6 }));
      const plant = (x: number, y: number, h: number) => { P(x, y, 0.22, 0, 0.42, p.wood); P(x, y, 0.38, 0.42, h, p.plant); };

      // living
      rug(1.0, 1.7, 4.6, 3.9, p.rug);
      F(0.9, 0.35, 0, 4.1, 1.25, 0.42, p.sofa);                 // sofa seat
      F(0.9, 0.25, 0.42, 4.1, 0.55, 0.85, p.sofa);              // back
      F(0.9, 0.55, 0.42, 1.15, 1.25, 0.62, p.sofa);             // arms
      F(3.85, 0.55, 0.42, 4.1, 1.25, 0.62, p.sofa);
      F(1.5, 0.6, 0.42, 2.0, 0.75, 0.75, p.accent);             // cushion
      P(2.55, 2.75, 0.55, 0.3, 0.42, p.wood);                    // coffee table
      F(4.35, 1.9, 0, 5.15, 2.7, 0.45, p.soft);                  // armchair
      F(4.95, 1.9, 0.45, 5.15, 2.7, 0.85, p.soft);
      F(1.6, 4.7, 0, 3.8, 5.7, 0.75, p.wood, p.wood);            // dining table
      for (const [cx, cy] of [[2.1, 4.3], [3.3, 4.3], [2.1, 6.1], [3.3, 6.1]] as [number, number][]) F(cx - 0.2, cy - 0.2, 0, cx + 0.2, cy + 0.2, 0.46, p.metal);
      P(2.7, 5.2, 0.16, 0.75, 0.92, p.accent);                   // vase
      plant(0.6, 1.8, 1.5);
      plant(5.5, 6.3, 1.2);
      F(5.55, 0.42, 0, 5.62, 0.49, 1.4, p.metal);                 // floor lamp
      P(5.585, 0.455, 0.2, 1.4, 1.65, p.accent);
      // bedroom
      rug(6.6, 1.7, 9.4, 3.6, p.rug);
      F(7.0, 0.2, 0, 9.4, 0.38, 1.15, p.wood);                   // headboard
      F(7.0, 0.38, 0, 9.4, 2.6, 0.5, p.bed, p.bed);              // bed
      F(7.0, 1.5, 0.5, 9.4, 2.6, 0.56, p.accent);                // throw
      F(7.25, 0.5, 0.5, 8.05, 0.95, 0.66, p.soft);               // pillows
      F(8.35, 0.5, 0.5, 9.15, 0.95, 0.66, p.soft);
      F(6.35, 0.3, 0, 6.85, 0.75, 0.5, p.wood);                  // nightstands
      F(9.5, 0.3, 0, 9.78, 0.75, 0.5, p.wood);
      plant(6.65, 3.75, 1.0);
      // bath
      list.push(box(6.2, 4.4, 0, W - T, D - T, 0.02, p.tile, { opacity: fo, stroke: 0.6 }));
      F(8.2, 4.6, 0, 9.7, 6.7, 0.55, EXT.wall, p.tile);           // tub
      F(6.35, 6.2, 0, 7.5, 6.75, 0.85, p.wood, EXT.wall);         // vanity
      // studio annex
      rug(-3.9, 4.0, -1.0, 6.2, p.rug);
      F(-3.9, 2.45, 0, -1.6, 3.1, 0.75, p.wood, p.wood);          // desk
      F(-3.2, 2.5, 0.75, -2.6, 2.62, 1.1, INK);                   // monitor
      F(-3.0, 3.3, 0, -2.5, 3.8, 0.48, p.metal);                  // chair
      F(-4.35, 4.0, 0, -4.05, 6.0, 1.9, p.wood);                  // shelf
      F(-2.9, 5.6, 0, -0.6, 6.7, 0.42, p.soft);                   // daybed
      plant(-0.6, 2.85, 1.3);

      labels.push({ at: [2.5, 0.8, 0.85 * grow], tag: '1', lift: 2.2, opacity: grow });
      labels.push({ at: [8.2, 1.6, 0.56 * grow], tag: '2', lift: 1.5, opacity: grow });
      labels.push({ at: [8.95, 5.6, 0.55 * grow], tag: '3', lift: 1.3, opacity: grow });
      labels.push({ at: [-2.75, 2.8, 0.75 * grow], tag: '4', lift: 1.8, opacity: grow });
    }
    return { list, labels };
  }

  /** Back-to-front order: separating-axis tests between boxes, then a topological sort. */
  private sort(list: Solid[], c: V3): Solid[] {
    const n = list.length;
    const bb = list.map(s => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const f of s.faces) for (const q of f.pts) {
        const [x, y] = this.project(q);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      return [x0, y0, x1, y1];
    });
    const depth = list.map(s => dot([(s.min[0] + s.max[0]) / 2, (s.min[1] + s.max[1]) / 2, (s.min[2] + s.max[2]) / 2], c));
    const behind: number[][] = list.map(() => []);
    const indeg = new Array(n).fill(0);
    const e = 1e-6;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const A = list[i], B = list[j];
      if ((A.order ?? 0) !== (B.order ?? 0)) continue;
      const a = bb[i], b = bb[j];
      if (a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]) continue;
      let best = -1, front = 0;          // front: +1 → B in front of A
      for (let k = 0; k < 3; k++) {
        let s = 0;
        if (A.max[k] <= B.min[k] + e) s = c[k] > 0 ? 1 : -1;
        else if (B.max[k] <= A.min[k] + e) s = c[k] > 0 ? -1 : 1;
        if (s && Math.abs(c[k]) > best) { best = Math.abs(c[k]); front = s; }
      }
      if (!front) front = depth[j] > depth[i] ? 1 : -1;
      if (front > 0) { behind[i].push(j); indeg[j]++; } else { behind[j].push(i); indeg[i]++; }
    }
    const out: Solid[] = [];
    const done = new Array(n).fill(false);
    const byOrder = (i: number) => (list[i].order ?? 0) * 1e6 + depth[i];
    for (let step = 0; step < n; step++) {
      let pick = -1;
      for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (pick < 0 || byOrder(i) < byOrder(pick))) pick = i;
      if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || byOrder(i) < byOrder(pick))) pick = i;   // cycle: fall back to depth
      done[pick] = true;
      out.push(list[pick]);
      for (const j of behind[pick]) indeg[j]--;
    }
    return out;
  }

  private poly(pts: V3[]): string {
    return pts.map(q => { const [x, y] = this.project(q); return `${x.toFixed(1)},${y.toFixed(1)}`; }).join(' ');
  }

  /** Ground grid lines, faint. */
  grid(): string {
    let s = '';
    for (let i = -8; i <= 15; i++) {
      const [a, b] = this.project([i, -4, 0]), [c, d] = this.project([i, 11, 0]);
      s += `M${a.toFixed(1)} ${b.toFixed(1)}L${c.toFixed(1)} ${d.toFixed(1)}`;
    }
    for (let j = -4; j <= 11; j++) {
      const [a, b] = this.project([-8, j, 0]), [c, d] = this.project([15, j, 0]);
      s += `M${a.toFixed(1)} ${b.toFixed(1)}L${c.toFixed(1)} ${d.toFixed(1)}`;
    }
    return s;
  }

  /** Full SVG markup for the house and its callouts. */
  render(): { scene: string; labels: string } {
    const c = this.cam();
    const { list, labels } = this.solids();
    let svg = '';
    const draw = (s: Solid) => {
      const vis = s.faces.filter(f => dot(f.n, c) > 1e-4);
      if (!vis.length) return;
      const op = s.opacity < 0.999 ? ` opacity="${s.opacity.toFixed(3)}"` : '';
      svg += `<g${op} stroke="${INK}" stroke-width="${s.stroke}" stroke-linejoin="round">`;
      for (const f of vis) svg += `<polygon points="${this.poly(f.pts)}" fill="${f.poche ? f.color : shade(f.color, f.n)}"/>`;
      for (const d of s.decals ?? []) {
        if (dot(d.n, c) <= 1e-4) continue;
        svg += `<polygon points="${this.poly(d.pts)}" fill="${d.color}" stroke-width="0.9"/>`;
        if (d.line) svg += `<polyline points="${this.poly(d.line)}" fill="none" stroke-width="0.8"/>`;
      }
      svg += '</g>';
      if (s.after) draw(s.after);
    };
    for (const s of this.sort(list, c)) draw(s);

    let lab = '';
    for (const l of labels) {
      if (l.opacity < 0.02) continue;
      const [x, y] = this.project(l.at);
      const [, ty] = this.project([l.at[0], l.at[1], l.at[2] + l.lift]);
      lab += `<g opacity="${Math.min(1, l.opacity).toFixed(3)}">`
        + `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(ty + 10).toFixed(1)}" stroke="${INK}" stroke-width="0.9"/>`
        + `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#fbfaf7" stroke="#e8480c" stroke-width="1.5"/>`
        + `<circle cx="${x.toFixed(1)}" cy="${ty.toFixed(1)}" r="10" fill="#fbfaf7" stroke="${INK}"/>`
        + `<text class="cn" x="${x.toFixed(1)}" y="${(ty + 3.6).toFixed(1)}">${l.tag}</text></g>`;
    }
    return { scene: svg, labels: lab };
  }
}
