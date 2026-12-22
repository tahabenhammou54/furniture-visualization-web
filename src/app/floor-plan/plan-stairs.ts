// Floor Plan Maker: stairs in the 3D view. A flight is built from the floor it stands on up to the top of the
// floor above (its walls plus the slab), with risers of about 18 cm, wooden treads and a handrail on every side
// that is not against a wall. The floor above gets the stairwell: a hole through it with a guard rail round it,
// left open where the stairs arrive. Where the stairs are on the plan is worked out in plan-stair-geom.ts.
import * as THREE from 'three';
import { PlanItem } from './plan-model';
import { SWEEP, Turn, WallTest, Well, inFrame, legOf, onPlan } from './plan-stair-geom';
import { fuseParts } from '../home-tour/fuse-parts';

const M = 0.01;
const RISER = 0.18;          // m, the step height aimed for
const RAIL_H = 0.9;          // m, handrail over the nosing line
const GUARD_H = 0.95;        // m, guard rail round the stairwell

export interface StairMats { mass: THREE.Material; tread: THREE.Material; rail: THREE.Material }

/**
 * The stairs in the symbol's own frame (metres, centred on the item, y up, the symbol's +y is +z), for the caller
 * to place and turn like any other piece. `rise` is from this floor to the top of the floor above; nothing is
 * built above `cap` (the cut walls of a section model). `turn` makes the flight one half of stairs that turn back.
 */
export function buildStairs(item: PlanItem, rise: number, cap: number, mats: StairMats, wallAt: WallTest, turn?: Turn): THREE.Group {
  const g = new THREE.Group();
  const w = item.w * M, d = item.d * M;
  /** Is a side of the symbol's box (in its cm frame) against a wall? */
  const walled = (a: [number, number], b: [number, number]): boolean => wallAt(onPlan(item, a[0], a[1]), onPlan(item, b[0], b[1]));

  if (item.sym === 'stairs-spiral') {
    spiral(g, Math.min(w, d) / 2, rise, cap, mats);
  } else if (item.sym === 'stairs-l') {
    const s = legOf(item), sM = s * M, W = item.w, D = item.d;
    const L1 = d - sM, L2 = w - sM, n = Math.max(4, Math.round(rise / RISER)), r = rise / n;
    // one riser up to the landing; the rest shared by the two legs as their lengths are
    const n1 = Math.max(1, Math.min(n - 2, Math.round(((n - 1) * L1) / (L1 + L2)))), n2 = n - 1 - n1, landing = (n1 + 1) * r;
    const leg1 = flight(L1, sM, 0, n1, r, cap, mats, [!walled([0, D], [0, s]), !walled([s, D], [s, s])]);
    leg1.position.set(sM / 2 - w / 2, 0, d / 2);
    g.add(leg1);
    if (landing <= cap + 1e-3) {
      const top = box(sM, landing, sM, mats.mass);
      top.position.set(sM / 2 - w / 2, landing / 2, sM / 2 - d / 2);
      const board = box(sM + 0.02, 0.03, sM + 0.02, mats.tread);
      board.position.set(sM / 2 - w / 2, landing - 0.015 + 0.012, sM / 2 - d / 2);
      g.add(top, board);
      // the landing's own rails, flat, on its two outer sides
      const y = landing + RAIL_H;
      if (!walled([0, s], [0, 0])) rail(g, new THREE.Vector3(-w / 2 + 0.04, y, sM - d / 2), new THREE.Vector3(-w / 2 + 0.04, y, -d / 2 + 0.04), landing, mats.rail, cap);
      if (!walled([0, 0], [s, 0])) rail(g, new THREE.Vector3(-w / 2 + 0.04, y, -d / 2 + 0.04), new THREE.Vector3(sM - w / 2, y, -d / 2 + 0.04), landing, mats.rail, cap);
    }
    // the top leg climbs towards +x; its own left side is the outer edge of the L (the top of the box)
    const leg2 = flight(L2, sM, landing, n2, r, cap, mats, [!walled([s, 0], [W, 0]), !walled([s, s], [W, s])]);
    leg2.rotation.y = -Math.PI / 2;
    leg2.position.set(sM - w / 2, 0, sM / 2 - d / 2);
    g.add(leg2);
  } else if (turn) {
    const W = item.w, D = item.d, Ld = turn.landing * M, n = Math.max(4, Math.round(rise / RISER)), r = rise / n, nA = Math.round(n / 2), h = nA * r;
    const q = inFrame(item, turn.mate), inner = q.x >= 0 ? 1 : 0;       // the side of this flight the other one is on
    const rails: [boolean, boolean] = [!walled([0, D], [0, 0]), !walled([W, D], [W, 0])];
    if (turn.role === 'lower') {
      rails[inner] = false;                                              // the upper flight carries the rail between the two
      const leg = flight(d - Ld, w, 0, nA - 1, r, cap, mats, rails);
      leg.position.z = d / 2;
      g.add(leg);
      // the landing, across both flights at the far end
      if (h <= cap + 1e-3) {
        const mw = turn.mate.w * M, x0 = Math.min(-w / 2, q.x * M - mw / 2), x1 = Math.max(w / 2, q.x * M + mw / 2);
        const block = box(x1 - x0, h, Ld, mats.mass);
        block.position.set((x0 + x1) / 2, h / 2, -d / 2 + Ld / 2);
        const board = box(x1 - x0 + 0.01, 0.03, Ld + 0.02, mats.tread);
        board.position.set((x0 + x1) / 2, h + 0.012, -d / 2 + Ld / 2);
        g.add(block, board);
        const cm = (x: number): number => x / M + W / 2, y = h + RAIL_H, e = 0.04, L = turn.landing;
        if (!walled([cm(x0), 0], [cm(x1), 0])) rail(g, new THREE.Vector3(x0 + e, y, -d / 2 + e), new THREE.Vector3(x1 - e, y, -d / 2 + e), h, mats.rail, cap);
        if (!walled([cm(x0), 0], [cm(x0), L])) rail(g, new THREE.Vector3(x0 + e, y, -d / 2 + e), new THREE.Vector3(x0 + e, y, -d / 2 + Ld), h, mats.rail, cap);
        if (!walled([cm(x1), 0], [cm(x1), L])) rail(g, new THREE.Vector3(x1 - e, y, -d / 2 + e), new THREE.Vector3(x1 - e, y, -d / 2 + Ld), h, mats.rail, cap);
      }
    } else {
      // from the landing (at this flight's foot) back to the floor above, as a slab so the lower flight shows beside it
      const leg = flight(d - Ld, w, h, n - nA, r, cap, mats, rails, true);
      leg.position.z = d / 2 - Ld;
      g.add(leg);
    }
  } else {
    const n = Math.max(3, Math.round(rise / RISER));
    const leg = flight(d, w, 0, n, rise / n, cap, mats, [!walled([0, item.d], [0, 0]), !walled([item.w, item.d], [item.w, 0])]);
    leg.position.z = d / 2;
    g.add(leg);
  }
  g.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  fuseParts(g);
  return g;
}

/**
 * The guard rail round a stairwell in the floor above, on the plan's own coordinates (metres), left open where
 * the stairs arrive and along walls.
 */
export function wellRail(well: Well, mat: THREE.Material, wallAt: WallTest, cap: number): THREE.Group {
  const g = new THREE.Group(), n = well.pts.length;
  for (let i = 0; i < n; i++) {
    if (well.open[i]) continue;
    const a = well.pts[i], b = well.pts[(i + 1) % n];
    if (wallAt(a, b)) continue;
    rail(g, new THREE.Vector3(a.x * M, GUARD_H, a.y * M), new THREE.Vector3(b.x * M, GUARD_H, b.y * M), 0, mat, cap, true);
  }
  fuseParts(g);
  return g;
}

// ── pieces ──────────────────────────────────────────────────────────────────────────────────────────────

function box(x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(x, y, z), mat);
}

/**
 * A straight run of `n` steps, each `r` high, `len` long and `width` wide, starting at height `base`: its front
 * is at z = 0 and it climbs towards -z, centred on x = 0. Under it the stairs are solid down to the floor.
 * `rails` says which of its two sides (-x, +x) get a handrail. With `slab` the run is a sloping slab that hangs
 * between its two ends (a flight that starts from a landing), open underneath.
 */
function flight(len: number, width: number, base: number, n: number, r: number, cap: number, mats: StairMats, rails: [boolean, boolean], slab = false): THREE.Group {
  const g = new THREE.Group();
  if (n < 1) return g;
  const t = len / n;
  // only the steps that stay under the cut
  let k = 0;
  while (k < n && base + (k + 1) * r <= cap + 1e-3) k++;
  if (k === 0) return g;

  // the stepped mass, as one extruded side profile: x along the run, y up
  const shape = new THREE.Shape(), under = slab ? 0.16 : 0;
  shape.moveTo(0, slab ? base - under : 0);
  for (let i = 0; i < k; i++) { shape.lineTo(i * t, base + (i + 1) * r); shape.lineTo((i + 1) * t, base + (i + 1) * r); }
  shape.lineTo(k * t, slab ? base + k * r - under : 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);          // profile x → -z, extrusion → +x
  geo.translate(-width / 2, 0, 0);
  g.add(new THREE.Mesh(geo, mats.mass));

  // oak treads with a little nosing over each riser
  for (let i = 0; i < k; i++) {
    const tread = box(width - 0.01, 0.03, t + 0.025, mats.tread);
    tread.position.set(0, base + (i + 1) * r + 0.012, -(i + 0.5) * t + 0.0125);
    g.add(tread);
  }

  // handrails: up the nosing line, with a baluster on every step
  const y0 = base + r + RAIL_H, y1 = base + n * r + RAIL_H;
  [-1, 1].forEach((side, s) => {
    if (!rails[s]) return;
    const x = side * (width / 2 - 0.035);
    rail(g, new THREE.Vector3(x, y0, -t / 2), new THREE.Vector3(x, y1, -len + t / 2), base, mats.rail, cap, false, (z) => base + Math.min(n, Math.max(1, Math.ceil(-z / t))) * r);
  });
  return g;
}

/**
 * A rail from `a` to `b` (the top of the rail) with posts at its ends and balusters in between, each standing on
 * `floorAt(z)` (or `floor`). A rail that would stand above `cap` is left out.
 */
function rail(g: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, floor: number, mat: THREE.Material, cap: number, flat = false, floorAt?: (z: number) => number): void {
  const len = a.distanceTo(b);
  if (len < 0.05) return;
  const dir = b.clone().sub(a).normalize();
  const foot = (p: THREE.Vector3): number => (floorAt ? floorAt(p.z) : floor);
  // a section model shows no rail at all rather than balusters standing in the air
  if (Math.max(a.y, b.y) > cap + 1e-3) return;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, len), mat);
  bar.position.copy(a).add(b).multiplyScalar(0.5);
  bar.lookAt(bar.position.clone().add(dir)); // no parent yet: its own frame is the stairs' frame
  g.add(bar);
  const count = Math.max(1, Math.round(len / (flat ? 0.11 : 0.14)));
  for (let i = 0; i <= count; i++) {
    const p = a.clone().addScaledVector(dir, (len * i) / count), y0 = foot(p), y1 = p.y;
    if (y1 - y0 < 0.05) continue;
    const post = i === 0 || i === count;
    const bal = new THREE.Mesh(new THREE.BoxGeometry(post ? 0.05 : 0.018, y1 - y0, post ? 0.05 : 0.018), mat);
    bal.position.set(p.x, (y0 + y1) / 2, p.z);
    g.add(bal);
  }
}

/**
 * A spiral staircase of radius `R` round a centre pole: wedge treads turning clockwise on the plan from the
 * bottom of its circle, with a rail along their outer ends.
 */
function spiral(g: THREE.Group, R: number, rise: number, cap: number, mats: StairMats): void {
  const n = Math.max(8, Math.round(rise / 0.19)), r = rise / n, step = SWEEP / n;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, Math.min(cap, rise + RAIL_H), 16), mats.rail);
  pole.position.y = Math.min(cap, rise + RAIL_H) / 2;
  g.add(pole);
  const path: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const y = (i + 1) * r;
    if (y > cap + 1e-3) break;
    // three.js measures cylinder angles from +z towards +x: from the bottom of the symbol turning towards its right
    const tread = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.04, 10, 1, false, i * step, step * 1.12), mats.tread);
    tread.position.y = y - 0.02;
    g.add(tread);
    const a = (i + 0.5) * step, p = new THREE.Vector3(Math.sin(a) * (R - 0.04), y + RAIL_H, Math.cos(a) * (R - 0.04));
    if (p.y <= cap) path.push(p);
    // no balusters standing in the air where the cut leaves the rail out
    const by = p.y - y;
    if (p.y <= cap && by > 0.05) {
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.018, by, 0.018), mats.rail);
      bal.position.set(p.x, y + by / 2, p.z);
      g.add(bal);
    }
  }
  if (path.length >= 2) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), path.length * 4, 0.022, 6), mats.rail));
}
