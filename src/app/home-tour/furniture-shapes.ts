import * as THREE from 'three';
import { PHONE } from './stage-look';

/**
 * The shapes furniture is made of, for the catalog pieces (furniture-kit.ts) and the ones read off photos
 * (furniture-model.ts): boards with eased edges, stuffed cushions, turned legs, bent tubes, mitred frames, leaves.
 *
 * Nothing in a real room has a knife edge or a dead flat face, and it is the light on the eased edge that tells the
 * eye what it is looking at. The edges here are cheap: normals are worked out, not guessed from many small triangles,
 * so a rounded board costs 108 triangles. All geometry is loose (not indexed), in metres, with position, normal, uv.
 */
export type P3 = [number, number, number];

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Repeatable chance: the same seed always gives the same row of numbers from 0 to 1. */
export function rand(seed: number): () => number {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** How many sides something round of this radius gets. A phone's screen shows fewer. */
export function around(r: number): number {
  const n = r < 0.006 ? 6 : r < 0.014 ? 8 : r < 0.03 ? 12 : r < 0.08 ? 20 : r < 0.25 ? 32 : 48;
  return PHONE ? Math.max(6, Math.round(n * 0.35) * 2) : n;
}

/** Collects loose triangles; each is turned to face the way its normals point. */
class Sheet {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];

  tri(a: P3, b: P3, c: P3, na: P3, nb: P3, nc: P3, ua: number[] = ZERO2, ub: number[] = ZERO2, uc: number[] = ZERO2): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (x * x + y * y + z * z < 1e-18) return; // no area
    const back = x * (na[0] + nb[0] + nc[0]) + y * (na[1] + nb[1] + nc[1]) + z * (na[2] + nb[2] + nc[2]) < 0;
    if (back) { this.pos.push(...a, ...c, ...b); this.nor.push(...na, ...nc, ...nb); this.uv.push(...ua, ...uc, ...ub); }
    else { this.pos.push(...a, ...b, ...c); this.nor.push(...na, ...nb, ...nc); this.uv.push(...ua, ...ub, ...uc); }
  }

  quad(a: P3, b: P3, c: P3, d: P3, na: P3, nb = na, nc = na, nd = na, ua?: number[], ub?: number[], uc?: number[], ud?: number[]): void {
    this.tri(a, b, c, na, nb, nc, ua, ub, uc);
    this.tri(a, c, d, na, nc, nd, ua, uc, ud);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}
const ZERO2 = [0, 0];
const unit = (v: P3): P3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// ─────────────────────────────────────────────────────────────
// Boards and cushions
// ─────────────────────────────────────────────────────────────

/** Coordinates across one side of a rounded block: steps through each rounded edge, even ones between. */
function edgeSteps(half: number, r: number, round: number, inner: number): number[] {
  const out: number[] = [];
  for (let k = round; k >= 1; k--) out.push(-(half - r) - r * Math.tan((k / round) * (Math.PI / 4)));
  for (let k = 0; k <= inner; k++) out.push(-(half - r) + (2 * (half - r) * k) / inner);
  for (let k = 1; k <= round; k++) out.push(half - r + r * Math.tan((k / round) * (Math.PI / 4)));
  return out;
}

/** A board or block with eased edges, centred on the origin. Its faces stay perfectly flat. `nx`: cuts along x, for one that gets bent. */
export function blockGeometry(w: number, h: number, d: number, r = 0.003, nx = 1): THREE.BufferGeometry {
  const min = Math.min(w, h, d), rad = Math.min(r, min / 2 - 0.0002);
  if (rad < 0.0008 && nx === 1) return new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const half = [w / 2, h / 2, d / 2], rr = Math.max(0.0002, rad), round = rr > 0.03 ? 3 : rr > 0.008 ? 2 : 1;
  const lines = half.map((v, i) => edgeSteps(v, rr, round, i === 0 ? nx : 1));
  const s = new Sheet();
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [0, 1, 2].filter((i) => i !== axis), lu = lines[u], lv = lines[v];
    for (const sign of [-1, 1]) {
      const at = lu.map((cu) => lv.map((cv) => {
        const p: P3 = [0, 0, 0];
        p[axis] = sign * half[axis]; p[u] = cu; p[v] = cv;
        const q = p.map((c, k) => clamp(c, -(half[k] - rr), half[k] - rr)) as P3, n = unit(sub(p, q));
        return { p: [q[0] + n[0] * rr, q[1] + n[1] * rr, q[2] + n[2] * rr] as P3, n };
      }));
      for (let i = 0; i < lu.length - 1; i++) for (let j = 0; j < lv.length - 1; j++) {
        const a = at[i][j], b = at[i + 1][j], c = at[i + 1][j + 1], e = at[i][j + 1];
        s.quad(a.p, b.p, c.p, e.p, a.n, b.n, c.n, e.n);
      }
    }
  }
  return s.geometry();
}

export interface SoftOptions {
  /** Radius of the edges (m). */
  r?: number;
  /** How far the big faces swell, as a share of the thickness. */
  crown?: number;
  /** Depth of the creases in the big faces (m). */
  wrinkle?: number;
  seed?: number;
  /** Steps through each edge, and the longest stretch without a cut (m). */
  round?: number;
  cut?: number;
  /** Cloth that hangs: the lower part of the sides falls in folds this deep (m). */
  folds?: number;
}

const kept = new Map<string, THREE.BufferGeometry>();
/** Shapes that take long to work out are kept: a sofa has the same cushion three times over. Always hands out a copy. */
function keep(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = kept.get(key);
  if (!g) {
    if (kept.size > 240) kept.clear();
    kept.set(key, g = make());
  }
  return g.clone();
}

/** Loose triangles with normals smoothed over every point that corners share. */
function smooth(verts: number[], idx: number[]): THREE.BufferGeometry {
  const find = new Map<string, number>(), same = new Int32Array(verts.length / 3);
  for (let i = 0; i < same.length; i++) {
    const key = `${Math.round(verts[i * 3] * 5e4)},${Math.round(verts[i * 3 + 1] * 5e4)},${Math.round(verts[i * 3 + 2] * 5e4)}`;
    const f = find.get(key);
    if (f === undefined) { find.set(key, i); same[i] = i; } else same[i] = f;
  }
  const n = new Float32Array(verts.length), at = (i: number): P3 => [verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]];
  for (let t = 0; t < idx.length; t += 3) {
    const a = at(idx[t]), f = cross(sub(at(idx[t + 1]), a), sub(at(idx[t + 2]), a));
    for (let k = 0; k < 3; k++) { const v = same[idx[t + k]] * 3; n[v] += f[0]; n[v + 1] += f[1]; n[v + 2] += f[2]; }
  }
  const s = new Sheet(), nor = (i: number): P3 => { const v = same[i] * 3; return unit([n[v], n[v + 1], n[v + 2]]); };
  for (let t = 0; t < idx.length; t += 3) s.tri(at(idx[t]), at(idx[t + 1]), at(idx[t + 2]), nor(idx[t]), nor(idx[t + 1]), nor(idx[t + 2]));
  return s.geometry();
}

/** Slow swells in cloth, about -1 to 1. */
function creases(a: number, b: number, s: number): number {
  return 0.5 * Math.sin(a * 11 + s) * Math.sin(b * 8 + s * 1.7) + 0.32 * Math.sin(a * 19 - b * 13 + s * 2.3) + 0.18 * Math.sin(a * 7 + b * 29 + s * 0.6);
}

/**
 * A stuffed block, centred on the origin: generously rounded edges, and the two big faces swell towards the
 * middle the way a filled cushion, a mattress or a padded arm does.
 */
export function softGeometry(w: number, h: number, d: number, o: SoftOptions = {}): THREE.BufferGeometry {
  return keep(`s${[w, h, d, o.r, o.crown, o.wrinkle, o.seed, o.round, o.cut, o.folds].map((v) => (v === undefined ? '' : Math.round(v * 1e4))).join(',')}`, () => {
    const dims = [w, h, d], min = Math.min(...dims), thin = dims.indexOf(min);
    const rad = clamp(o.r ?? min * 0.3, min * 0.05, min * 0.48), crown = o.crown ?? 0.14, seed = o.seed ?? 0;
    const half = dims.map((v) => v / 2), cut = (o.cut ?? 0.13) * (PHONE ? 1.6 : 1);
    const lines = half.map((v, i) => edgeSteps(v, rad, o.round ?? 3, i === thin ? (o.folds ? 3 : 1) : clamp(Math.round((v * 2) / cut), 2, 26)));
    const verts: number[] = [], idx: number[] = [];
    const [ta, tb] = [0, 1, 2].filter((k) => k !== thin);
    for (let axis = 0; axis < 3; axis++) {
      const [u, v] = [0, 1, 2].filter((i) => i !== axis);
      for (const sign of [-1, 1]) {
        const base = verts.length / 3, nu = lines[u].length, nv = lines[v].length;
        for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
          const p = [0, 0, 0];
          p[axis] = sign * half[axis]; p[u] = lines[u][i]; p[v] = lines[v][j];
          const q = p.map((c, k) => clamp(c, -(half[k] - rad), half[k] - rad));
          const n = unit([p[0] - q[0], p[1] - q[1], p[2] - q[2]]);
          const s = q.map((c, k) => c + n[k] * rad);
          const fa = s[ta] / half[ta], fb = s[tb] / half[tb], mid = (1 - fa * fa) * (1 - fb * fb);
          const up = s[thin] / half[thin];
          s[thin] *= (1 + crown * mid) / (1 + crown);
          if (o.wrinkle) s[thin] += up * o.wrinkle * creases(s[ta], s[tb], seed) * Math.min(1, mid * 5);
          if (o.folds) {
            // sideways, more the further down: cloth hanging over an edge
            const low = clamp((0.6 - up) / 1.6, 0, 1), run = (k: number) => Math.sin(s[k] * 21 + seed) * 0.6 + Math.sin(s[k] * 37 + seed * 2) * 0.4;
            const da = n[ta] * low * o.folds * run(tb), db = n[tb] * low * o.folds * run(ta);
            s[ta] += da; s[tb] += db;
          }
          verts.push(s[0], s[1], s[2]);
        }
        const flip = (sign > 0) === (axis === 1); // (u, v, axis) is right-handed for axis 0 and 2, left-handed for axis 1
        for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
          const A = base + i * nv + j, B = A + nv, C = B + 1, D = A + 1;
          if (flip) idx.push(A, C, B, A, D, C); else idx.push(A, B, C, A, C, D);
        }
      }
    }
    return smooth(verts, idx);
  });
}

/** A loose pillow standing upright, facing +Z, centred: thin at the seam, plump in the middle, its corners drawn out. */
export function pillowGeometry(w: number, h: number, t: number, seed = 0, wrinkle = 0.004): THREE.BufferGeometry {
  return keep(`p${[w, h, t, seed, wrinkle].map((v) => Math.round(v * 1e4)).join(',')}`, () => {
    const n = PHONE ? 8 : 12, verts: number[] = [], idx: number[] = [], pinch = 0.07;
    const line = Array.from({ length: n + 1 }, (_, i) => Math.sin((i / n - 0.5) * Math.PI));
    for (const side of [1, -1]) {
      const base = verts.length / 3;
      for (const u of line) for (const v of line) {
        const plump = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.4);
        verts.push((w / 2) * u * (1 - pinch * (1 - v * v)), (h / 2) * v * (1 - pinch * (1 - u * u)), side * ((t / 2) * plump + wrinkle * plump * creases(u * w * 1.6, v * h * 1.6, seed + side)));
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const A = base + i * (n + 1) + j, B = A + n + 1, C = B + 1, D = A + 1;
        if (side > 0) idx.push(A, B, C, A, C, D); else idx.push(A, C, B, A, D, C);
      }
    }
    return smooth(verts, idx);
  });
}
/** The seam of such a pillow. */
export function pillowSeam(w: number, h: number): P3[] {
  const n = 6, pinch = 0.07, out: P3[] = [], side = (k: number) => 1 - pinch * (1 - k * k);
  for (let i = 0; i < n; i++) { const k = (i / n) * 2 - 1; out.push([(w / 2) * k, (h / 2) * side(k), 0]); }
  for (let i = 0; i < n; i++) { const k = 1 - (i / n) * 2; out.push([(w / 2) * side(k), (h / 2) * k, 0]); }
  for (let i = 0; i < n; i++) { const k = 1 - (i / n) * 2; out.push([(w / 2) * k, -(h / 2) * side(k), 0]); }
  for (let i = 0; i < n; i++) { const k = (i / n) * 2 - 1; out.push([-(w / 2) * side(k), (h / 2) * k, 0]); }
  return out;
}

// ─────────────────────────────────────────────────────────────
// Turned, lofted and swept shapes
// ─────────────────────────────────────────────────────────────

/**
 * Turned on a lathe: `profile` lists [radius, height] from the bottom up (or round a hollow and back down inside).
 * Corners sharper than `crease` (radians) stay sharp, everything gentler is smooth. u runs round, v along the profile.
 */
export function latheGeometry(profile: number[][], seg?: number, crease = 0.6, sweep = Math.PI * 2, start = 0): THREE.BufferGeometry {
  const pts = profile.filter((p, i) => i === 0 || Math.hypot(p[0] - profile[i - 1][0], p[1] - profile[i - 1][1]) > 1e-5);
  const n = seg ?? around(Math.max(...pts.map((p) => p[0])));
  const dir = pts.slice(1).map((p, i) => Math.atan2(p[1] - pts[i][1], p[0] - pts[i][0]));
  const long = [0];
  for (let i = 1; i < pts.length; i++) long.push(long[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = long[long.length - 1] || 1;
  const turn = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const s = new Sheet();
  for (let i = 0; i < pts.length - 1; i++) {
    const own = dir[i];
    const before = i > 0 ? turn(dir[i - 1], own) : 9, after = i < dir.length - 1 ? turn(dir[i + 1], own) : 9;
    const a0 = Math.abs(before) < crease ? own + before / 2 : own, a1 = Math.abs(after) < crease ? own + after / 2 : own;
    for (let k = 0; k < n; k++) {
      const p = (r: number[], a: number): P3 => [Math.sin(a) * r[0], r[1], Math.cos(a) * r[0]];
      const nn = (t: number, a: number): P3 => [Math.sin(a) * Math.sin(t), -Math.cos(t), Math.cos(a) * Math.sin(t)];
      const f0 = start + (k / n) * sweep, f1 = start + ((k + 1) / n) * sweep;
      s.quad(p(pts[i], f0), p(pts[i], f1), p(pts[i + 1], f1), p(pts[i + 1], f0), nn(a0, f0), nn(a0, f1), nn(a1, f1), nn(a1, f0),
        [k / n, long[i] / total], [(k + 1) / n, long[i] / total], [(k + 1) / n, long[i + 1] / total], [k / n, long[i + 1] / total]);
    }
  }
  return s.geometry();
}

/** Upright cylinder or cone standing on y = 0, its rims eased by `e`. */
export function cylGeometry(top: number, bottom: number, h: number, e = 0.002, seg?: number): THREE.BufferGeometry {
  const k = Math.max(0, Math.min(e, h / 2 - 0.0002, Math.min(top, bottom) - 0.0002));
  if (k < 0.0006) return latheGeometry([[0, 0], [bottom, 0], [top, h], [0, h]], seg);
  if (k < 0.006) return latheGeometry([[0, 0], [bottom - k, 0], [bottom, k], [top, h - k], [top - k, h], [0, h]], seg);
  const arc = [0, 0.25, 0.5, 0.75, 1].map((t) => t * (Math.PI / 2));
  return latheGeometry([[0, 0], ...arc.map((a) => [bottom - k + Math.sin(a) * k, k - Math.cos(a) * k]), ...arc.map((a) => [top - k + Math.cos(a) * k, h - k + Math.sin(a) * k]), [0, h]], seg);
}

/** Points round a rectangle with rounded corners, `k` steps to a corner. */
export function outline(w: number, h: number, r: number, k = 3): [number, number][] {
  const rr = clamp(r, 0, Math.min(w, h) / 2), out: [number, number][] = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => {
    for (let i = 0; i <= k; i++) {
      const a = (q + i / k) * (Math.PI / 2);
      out.push([sx * (w / 2 - rr) + Math.cos(a) * rr, sy * (h / 2 - rr) + Math.sin(a) * rr]);
    }
  });
  return out;
}

export interface Loop { w: number; d: number; r: number; y: number; x?: number; z?: number }
/** A skin over rounded rectangles lying at different heights (a tub, a basin, a tray); the last one is filled in. */
export function loftGeometry(loops: Loop[], k = 5, crease = 0.6): THREE.BufferGeometry {
  const rings = loops.map((l) => outline(l.w, l.d, l.r, k).map(([x, z]) => [x + (l.x ?? 0), l.y, z + (l.z ?? 0)] as P3));
  const m = rings[0].length, s = new Sheet();
  const faces = rings.slice(1).map((r1, i) => r1.map((p, j) => {
    const r0 = rings[i], along = sub(r0[(j + 1) % m], r0[(j + m - 1) % m]), up = sub(p, r0[j]);
    return unit(cross(up, along));
  }));
  const blend = (a: P3, b: P3 | undefined): P3 => (b && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > Math.cos(crease) ? unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]) : a);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m; j++) {
    const q = (j + 1) % m, low = (x: number) => blend(faces[i][x], faces[i - 1]?.[x]), high = (x: number) => blend(faces[i][x], faces[i + 1]?.[x]);
    s.quad(rings[i][j], rings[i][q], rings[i + 1][q], rings[i + 1][j], low(j), low(q), high(q), high(j));
  }
  const last = rings[rings.length - 1], end = loops[loops.length - 1], c: P3 = [end.x ?? 0, end.y, end.z ?? 0];
  for (let j = 0; j < m; j++) s.tri(c, last[j], last[(j + 1) % m], [0, 1, 0], [0, 1, 0], [0, 1, 0]);
  return s.geometry();
}

/** Any smooth sheet: `fn` gives the point for u, v from 0 to 1. `closed`: u comes back round to where it began. */
export function skinGeometry(nu: number, nv: number, closed: boolean, fn: (u: number, v: number) => P3): THREE.BufferGeometry {
  const at = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (__, j) => fn((closed ? i % nu : i) / nu, j / nv)));
  const nor = at.map((col, i) => col.map((_, j) => {
    const i0 = i > 0 ? i - 1 : closed ? nu - 1 : 0, i1 = i < nu ? i + 1 : closed ? 1 : nu;
    let du = sub(at[i1][j], at[i0][j]);
    const dv = sub(at[i][Math.min(nv, j + 1)], at[i][Math.max(0, j - 1)]);
    if (Math.hypot(...du) < 1e-7) { const k = j === 0 ? 1 : j - 1; du = sub(at[i1][k], at[i0][k]); } // drawn together to a point
    return unit(cross(du, dv));
  }));
  const s = new Sheet();
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    s.quad(at[i][j], at[i + 1][j], at[i + 1][j + 1], at[i][j + 1], nor[i][j], nor[i + 1][j], nor[i + 1][j + 1], nor[i][j + 1],
      [i / nu, j / nv], [(i + 1) / nu, j / nv], [(i + 1) / nu, (j + 1) / nv], [i / nu, (j + 1) / nv]);
  }
  return s.geometry();
}

/** Cord sewn along a closed, flat line of points (piping, a rim). `n`: the way the flat of the loop faces. */
export function cordGeometry(line: P3[], r: number, n: P3, seg = 6): THREE.BufferGeometry {
  const s = new Sheet(), m = line.length;
  const side = line.map((_, i) => unit(cross(sub(line[(i + 1) % m], line[(i + m - 1) % m]), n)));
  const at = (i: number, k: number): { p: P3; n: P3 } => {
    const a = (k / seg) * Math.PI * 2, c = Math.cos(a), t = Math.sin(a), e = side[i];
    const q: P3 = [e[0] * c + n[0] * t, e[1] * c + n[1] * t, e[2] * c + n[2] * t];
    return { p: [line[i][0] + q[0] * r, line[i][1] + q[1] * r, line[i][2] + q[2] * r], n: q };
  };
  for (let i = 0; i < m; i++) for (let k = 0; k < seg; k++) {
    const a = at(i, k), b = at((i + 1) % m, k), c = at((i + 1) % m, k + 1), d = at(i, k + 1);
    s.quad(a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n);
  }
  return s.geometry();
}

/** A straight bar from `a` to `b`, thicker at one end if asked, with eased ends. */
export function rodGeometry(a: P3, b: P3, ra: number, rb = ra, seg?: number): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a), dir = new THREE.Vector3(...b).sub(va), len = dir.length();
  const e = Math.min(0.0015, Math.min(ra, rb) * 0.3);
  const g = latheGeometry([[0, 0], [ra - e, 0], [ra, e], [rb, len - e], [rb - e, len], [0, len]], seg ?? around(Math.max(ra, rb)));
  return g.applyMatrix4(new THREE.Matrix4().compose(va, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()), new THREE.Vector3(1, 1, 1)));
}

/** A bent tube through the points, its ends rounded off. */
export function tubeGeometry(raw: number[][], r: number, seg = around(r), steps = 5): THREE.BufferGeometry | null {
  const pts = raw.filter((p) => p.length >= 3).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  if (pts.length < 2) return null;
  if (pts.length === 2) return rodGeometry(pts[0].toArray() as P3, pts[1].toArray() as P3, r, r, seg);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), n = (pts.length - 1) * steps;
  const frames = curve.computeFrenetFrames(n, false), s = new Sheet();
  const ring = (i: number, k: number, bulge = 0): { p: P3; n: P3 } => {
    const a = (k / seg) * Math.PI * 2, c = curve.getPointAt(i / n);
    const v = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
    const tip = frames.tangents[i].clone().multiplyScalar(i === 0 ? -bulge : bulge);
    return { p: c.addScaledVector(v, bulge ? r * 0.6 : r).addScaledVector(tip, r * 0.45).toArray() as P3, n: bulge ? unit(v.add(tip).toArray() as P3) : v.toArray() as P3 };
  };
  const band = (A: ReturnType<typeof ring>[], B: ReturnType<typeof ring>[]) => { for (let k = 0; k < seg; k++) s.quad(A[k].p, A[k + 1].p, B[k + 1].p, B[k].p, A[k].n, A[k + 1].n, B[k + 1].n, B[k].n); };
  const rings = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: seg + 1 }, (__, k) => ring(i, k)));
  for (let i = 0; i < n; i++) band(rings[i], rings[i + 1]);
  for (const i of [0, n]) {
    const lip = Array.from({ length: seg + 1 }, (_, k) => ring(i, k, 1)), t = frames.tangents[i].clone().multiplyScalar(i === 0 ? -1 : 1), tn = t.toArray() as P3;
    band(rings[i], lip);
    const mid = curve.getPointAt(i / n).addScaledVector(t, r * 0.6).toArray() as P3;
    for (let k = 0; k < seg; k++) s.tri(mid, lip[k].p, lip[k + 1].p, tn, tn, tn);
  }
  return s.geometry();
}

// ─────────────────────────────────────────────────────────────
// Flat work: fronts, panels, frames
// ─────────────────────────────────────────────────────────────

/** Which way a stretch of a moulding runs: [how far in from the edge, how far forward]. */
export type Ring = [number, number];

/** One side of a mitred moulding: 0 top, 1 bottom, 2 left, 3 right. */
function mouldingSide(s: Sheet, w: number, h: number, rings: Ring[], side: number): void {
  const across = side < 2, o: P3 = side === 0 ? [0, 1, 0] : side === 1 ? [0, -1, 0] : side === 2 ? [-1, 0, 0] : [1, 0, 0];
  const at = ([i, z]: Ring, end: number): P3 => (across ? [end * (w / 2 - i), o[1] * (h / 2 - i), z] : [o[0] * (w / 2 - i), end * (h / 2 - i), z]);
  for (let k = 0; k < rings.length - 1; k++) {
    const di = rings[k + 1][0] - rings[k][0], dz = rings[k + 1][1] - rings[k][1], n = unit([o[0] * dz, o[1] * dz, di]);
    s.quad(at(rings[k], -1), at(rings[k], 1), at(rings[k + 1], 1), at(rings[k + 1], -1), n);
  }
}

/**
 * A panel facing +Z, centred on the origin: a moulding runs round it from the edge inwards and the middle is filled in.
 * A door with a bevelled edge, a framed cupboard front and a picture's mount are all this with other numbers.
 */
export function panelGeometry(w: number, h: number, rings: Ring[], filled = true): THREE.BufferGeometry {
  const s = new Sheet();
  for (let side = 0; side < 4; side++) mouldingSide(s, w, h, rings, side);
  if (filled) {
    const [i, z] = rings[rings.length - 1], x = w / 2 - i, y = h / 2 - i;
    s.quad([-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], [0, 0, 1], undefined, undefined, undefined, [0, 0], [1, 0], [1, 1], [0, 1]);
  }
  return s.geometry();
}
/** The same moulding as an open frame in two parts, across and upright, so that the grain runs along each bar. */
export function frameGeometry(w: number, h: number, rings: Ring[]): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const a = new Sheet(), b = new Sheet();
  for (let side = 0; side < 4; side++) mouldingSide(side < 2 ? a : b, w, h, rings, side);
  return [a.geometry(), b.geometry()];
}

/** A sheet cut to an outline in the XY plane, `depth` thick (centred), its edges eased. */
export function cutGeometry(line: number[][], depth: number, bevel = 0.002): THREE.BufferGeometry {
  const pts = line.map(([x, y]) => new THREE.Vector2(x, y));
  if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
  const b = Math.min(bevel, depth / 2 - 0.0002);
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: Math.max(0.0004, depth - 2 * b), bevelEnabled: b > 0.0004, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1, curveSegments: 6 });
  geo.translate(0, 0, -depth / 2 + b);
  return geo;
}

// ─────────────────────────────────────────────────────────────
// Bending
// ─────────────────────────────────────────────────────────────

function reshape(g: THREE.BufferGeometry, fn: (p: THREE.Vector3, n: THREE.Vector3) => void): THREE.BufferGeometry {
  const pos = g.attributes['position'] as THREE.BufferAttribute, nor = g.attributes['normal'] as THREE.BufferAttribute;
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i);
    fn(p, n);
    pos.setXYZ(i, p.x, p.y, p.z); n.normalize(); nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}
/** Bends a board so that its two ends come forward by `by` (needs cuts along x). */
export function bowed(g: THREE.BufferGeometry, by: number, half: number): THREE.BufferGeometry {
  return reshape(g, (p, n) => { const t = p.x / half; p.z += by * t * t; n.x -= n.z * ((2 * by * t) / half); });
}
/** Lays a flat pad round a circle of radius `r` about the Y axis, its middle at the back (-Z), its +Z side inwards. */
export function wrapped(g: THREE.BufferGeometry, r: number): THREE.BufferGeometry {
  return reshape(g, (p, n) => {
    const a = p.x / r, s = Math.sin(a), c = Math.cos(a), out = r - p.z, nx = n.x * c - n.z * s, nz = n.x * s + n.z * c;
    p.set(s * out, p.y, -c * out); n.set(nx, n.y, nz);
  });
}
/** Narrows a block (centred, `h` tall) towards its foot. */
export function tapered(g: THREE.BufferGeometry, h: number, foot: number): THREE.BufferGeometry {
  return reshape(g, (p) => { const k = lerp(foot, 1, clamp(p.y / h + 0.5, 0, 1)); p.x *= k; p.z *= k; });
}

// ─────────────────────────────────────────────────────────────
// Leaves
// ─────────────────────────────────────────────────────────────

export interface LeafShape { rows?: number; /** Cut in from the edge, as on a monstera (0 to 1). */ notch?: number; /** Widest nearer the tip (above 1) or the stalk (below 1). */ belly?: number }

/** One leaf: a strip that tapers at both ends, cups across its width and droops along its length. */
export function leafGeometry(origin: THREE.Vector3, dir: THREE.Vector3, length: number, width: number, droop: number, roll: number, o: LeafShape = {}): THREE.BufferGeometry {
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(dir, up);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize().applyAxisAngle(dir, roll);
  const raise = new THREE.Vector3().crossVectors(side, dir).normalize(); // "up" as seen from the leaf
  const rows = o.rows ?? 7, verts: number[] = [], idx: number[] = [];
  const at = origin.clone(), heading = dir.clone(), step = length / (rows - 1);
  for (let i = 0; i < rows; i++) {
    const t = Math.pow(i / (rows - 1), o.belly ?? 1);
    let w = width * Math.pow(Math.sin(Math.PI * (0.06 + 0.94 * t) * 0.96), 0.7) * (1 - 0.25 * t);
    w *= 1 - 0.85 * Math.pow(t, 8); // down to a point
    if (o.notch && i % 2 === 1 && i < rows - 1) w *= 1 - o.notch;
    const cup = w * 0.22;
    const l = at.clone().addScaledVector(side, -w / 2).addScaledVector(raise, cup), r = at.clone().addScaledVector(side, w / 2).addScaledVector(raise, cup);
    verts.push(l.x, l.y, l.z, at.x, at.y, at.z, r.x, r.y, r.z);
    if (i < rows - 1) {
      const a = i * 3;
      idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
      heading.applyAxisAngle(side, -droop / (rows - 1));
      raise.applyAxisAngle(side, -droop / (rows - 1));
      at.addScaledVector(heading, step);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const loose = geo.toNonIndexed();
  loose.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(loose.attributes['position'].count * 2), 2));
  return loose;
}
