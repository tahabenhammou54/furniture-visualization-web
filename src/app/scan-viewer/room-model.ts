import * as THREE from 'three';
import { Opening, OpeningType, ScanScene } from '../models/scan.model';

/**
 * Clean, editable 3D model of a scanned room (the "3D model" view): real walls with thickness,
 * doors and windows cut into them, skirting boards, floor and ceiling, all with PBR materials.
 * Built from the wall planes the worker fitted (`scene.room.walls`), falling back to the bounds.
 */

export const WALL_T = 0.12;
const SKIRT_H = 0.08;
const CASING = 0.07;
const CUT_H = 0.1;

export const OPENING_DEFAULTS: Record<OpeningType, { width: number; height: number; sill: number }> = {
  door: { width: 0.85, height: 2.05, sill: 0 },
  window: { width: 1.2, height: 1.3, sill: 0.9 },
  'glass-door': { width: 1.6, height: 2.15, sill: 0 },
};

export const isDoorLike = (t: OpeningType) => t !== 'window';

export interface WallInfo {
  index: number;
  a: THREE.Vector2;     // start corner (x, z)
  b: THREE.Vector2;     // end corner
  len: number;
  dir: THREE.Vector2;   // unit a → b
  nIn: THREE.Vector2;   // unit normal pointing into the room
  ext0: number;         // how far the wall body extends past each corner (closes convex corners)
  ext1: number;
  group: THREE.Group;   // local frame: x along the wall, y up, z into the room; interior face at z = 0
  full: THREE.Group;
  cut: THREE.Group;
  isCut: boolean;
}

// ─────────────────────────────────────────────────────────────
// Room polygon
// ─────────────────────────────────────────────────────────────

function signedArea(p: THREE.Vector2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i].x * q.y - q.x * p[i].y;
  }
  return a / 2;
}

function lineIntersect(p1: THREE.Vector2, d1: THREE.Vector2, p2: THREE.Vector2, d2: THREE.Vector2): THREE.Vector2 | null {
  const den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < 0.25) return null; // nearly parallel: not a corner
  const t = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den;
  return p1.clone().addScaledVector(d1, t);
}

/** Counter-clockwise (in x/z) floor polygon of the room. */
export function roomPolygon(room: ScanScene['room']): THREE.Vector2[] {
  const [x0, , z0] = room.boundsMin;
  const [x1, , z1] = room.boundsMax;
  const rect = [new THREE.Vector2(x0, z0), new THREE.Vector2(x0, z1), new THREE.Vector2(x1, z1), new THREE.Vector2(x1, z0)];
  const fallback = () => (signedArea(rect) < 0 ? rect.reverse() : rect);

  const c = new THREE.Vector2((x0 + x1) / 2, (z0 + z1) / 2);
  const lines = (room.walls ?? [])
    .filter((w) => w?.start && w?.end)
    .map((w) => {
      const a = new THREE.Vector2(w.start[0], w.start[1]);
      const b = new THREE.Vector2(w.end[0], w.end[1]);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      return { p: a, d: b.clone().sub(a).normalize(), len: a.distanceTo(b), ang: Math.atan2(mid.y - c.y, mid.x - c.x) };
    })
    .filter((l) => l.len > 0.3 && Number.isFinite(l.ang))
    .sort((p, q) => p.ang - q.ang);
  if (lines.length < 3) return fallback();

  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l1 = lines[i], l2 = lines[(i + 1) % lines.length];
    const p = lineIntersect(l1.p, l1.d, l2.p, l2.d);
    if (!p) return fallback();
    pts.push(p);
  }
  // sanity: corners near the bounds, sensible area
  const slack = 0.6;
  if (pts.some((p) => p.x < x0 - slack || p.x > x1 + slack || p.y < z0 - slack || p.y > z1 + slack)) return fallback();
  const area = Math.abs(signedArea(pts));
  if (area < 0.5 * (x1 - x0) * (z1 - z0) * 0.5 || area < 1) return fallback();
  if (signedArea(pts) < 0) pts.reverse();
  return pts;
}

export function polygonArea(p: THREE.Vector2[]): number {
  return Math.abs(signedArea(p));
}

export function polygonCentroid(p: THREE.Vector2[]): THREE.Vector2 {
  const c = new THREE.Vector2();
  p.forEach((q) => c.add(q));
  return c.multiplyScalar(1 / Math.max(1, p.length));
}

export function pointInPolygon(pt: THREE.Vector2, poly: THREE.Vector2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function distToPolygonEdge(pt: THREE.Vector2, poly: THREE.Vector2[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ab = b.clone().sub(a);
    const t = THREE.MathUtils.clamp(pt.clone().sub(a).dot(ab) / Math.max(ab.lengthSq(), 1e-9), 0, 1);
    best = Math.min(best, a.clone().addScaledVector(ab, t).distanceTo(pt));
  }
  return best;
}

// ─────────────────────────────────────────────────────────────
// Openings
// ─────────────────────────────────────────────────────────────

/** Clamps an opening so it fits its wall (mutates and returns it). */
export function clampOpening(o: Opening, wallLen: number, wallH: number): Opening {
  o.width = THREE.MathUtils.clamp(o.width || 0.8, 0.3, Math.max(0.3, wallLen - 0.1));
  const maxH = wallH - 0.08;
  if (isDoorLike(o.type)) {
    o.sill = 0;
    o.height = THREE.MathUtils.clamp(o.height || 2, 0.5, maxH);
  } else {
    o.height = THREE.MathUtils.clamp(o.height || 1.2, 0.2, maxH - 0.05);
    o.sill = THREE.MathUtils.clamp(o.sill ?? 0.9, 0.05, maxH - o.height);
  }
  o.t = THREE.MathUtils.clamp(o.t, o.width / 2 + 0.05, Math.max(o.width / 2 + 0.05, wallLen - o.width / 2 - 0.05));
  return o;
}

export function openingsOverlap(a: Opening, b: Opening, gap = 0.04): boolean {
  return a.wall === b.wall && Math.abs(a.t - b.t) < (a.width + b.width) / 2 + gap;
}

// ─────────────────────────────────────────────────────────────
// Materials
// ─────────────────────────────────────────────────────────────

interface Mats {
  wall: THREE.MeshStandardMaterial;
  cap: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  door: THREE.MeshStandardMaterial;
  handle: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
}

function makeMats(): Mats {
  return {
    wall: new THREE.MeshStandardMaterial({ color: '#efebe4', roughness: 0.92 }),
    cap: new THREE.MeshStandardMaterial({ color: '#3a3c3b', roughness: 0.9 }),
    trim: new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 0.35 }),
    frame: new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.38 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#dfeef5', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false,
      envMapIntensity: 1.6, side: THREE.DoubleSide,
    }),
    door: new THREE.MeshStandardMaterial({ color: '#e4dfd6', roughness: 0.38 }),
    handle: new THREE.MeshStandardMaterial({ color: '#c8c8c8', roughness: 0.25, metalness: 1 }),
    floor: new THREE.MeshStandardMaterial({ color: '#b9a88f', roughness: 0.75 }),
    ceiling: new THREE.MeshStandardMaterial({ color: '#f7f6f3', roughness: 1 }),
  };
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, cast = false): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
}

/** Box from min/max corners in the wall's local frame. */
function boxMM(m: THREE.Material, u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, cast = false): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(Math.max(1e-3, u1 - u0), Math.max(1e-3, v1 - v0), Math.max(1e-3, z1 - z0)), m, (u0 + u1) / 2, (v0 + v1) / 2, (z0 + z1) / 2, cast);
}

function looksLikeWood(hex: string): boolean {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(hex).getHSL(hsl);
  return hsl.h > 0.02 && hsl.h < 0.14 && hsl.s > 0.25 && hsl.l > 0.12 && hsl.l < 0.75;
}

let plankTex: THREE.CanvasTexture | null = null;
/** Light grey wood planks (2 m tile) to be tinted by the material colour. */
function plankTexture(): THREE.CanvasTexture {
  if (plankTex) return plankTex;
  const size = 1024, rows = 10;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  let seed = 9;
  const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const rowH = size / rows;
  for (let row = 0; row < rows; row++) {
    let x = -r() * size * 0.5;
    while (x < size) {
      const len = size * (0.35 + r() * 0.45);
      const k = 0.78 + r() * 0.16;
      ctx.fillStyle = `rgb(${(255 * k) | 0},${(255 * k) | 0},${(255 * k) | 0})`;
      ctx.fillRect(x, row * rowH, len, rowH);
      for (let gi = 0; gi < 7; gi++) {
        ctx.globalAlpha = 0.05 + r() * 0.06;
        ctx.fillStyle = r() > 0.5 ? '#000' : '#fff';
        ctx.fillRect(x, row * rowH + r() * rowH, len, 1 + r() * 2);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x, row * rowH, 2, rowH);
      x += len;
    }
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, row * rowH, size, 2);
  }
  plankTex = new THREE.CanvasTexture(c);
  plankTex.wrapS = plankTex.wrapT = THREE.RepeatWrapping;
  plankTex.colorSpace = THREE.SRGBColorSpace;
  plankTex.anisotropy = 8;
  return plankTex;
}

// ─────────────────────────────────────────────────────────────
// DesignRoom
// ─────────────────────────────────────────────────────────────

export class DesignRoom {
  readonly group = new THREE.Group();
  readonly poly: THREE.Vector2[];
  readonly walls: WallInfo[] = [];
  readonly height: number;
  private mats = makeMats();
  private floor: THREE.Mesh;
  private ceiling: THREE.Group;
  private openings: Opening[] = [];

  constructor(room: ScanScene['room']) {
    this.height = Math.max(2.0, room.height || 2.5);
    this.poly = roomPolygon(room);
    const n = this.poly.length;

    // floor
    const floorShape = new THREE.Shape(this.poly.map((p) => new THREE.Vector2(p.x, -p.y)));
    const floorGeo = new THREE.ShapeGeometry(floorShape);
    floorGeo.rotateX(-Math.PI / 2);
    this.floor = mesh(floorGeo, this.mats.floor, 0, 0, 0);
    this.floor.name = 'floor';
    this.group.add(this.floor);

    // ceiling + a simple flush light fixture
    this.ceiling = new THREE.Group();
    const ceilGeo = new THREE.ShapeGeometry(new THREE.Shape(this.poly.map((p) => p.clone())));
    ceilGeo.rotateX(Math.PI / 2);
    const ceil = mesh(ceilGeo, this.mats.ceiling, 0, this.height, 0);
    ceil.receiveShadow = false;
    this.ceiling.add(ceil);
    const c = polygonCentroid(this.poly);
    const fixture = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.22, 0.05, 40),
      new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color('#fff3df'), emissiveIntensity: 0.75, roughness: 0.6 }),
    );
    fixture.position.set(c.x, this.height - 0.025, c.y);
    this.ceiling.add(fixture);
    this.group.add(this.ceiling);

    // walls
    for (let i = 0; i < n; i++) {
      const a = this.poly[i], b = this.poly[(i + 1) % n];
      const prev = this.poly[(i - 1 + n) % n], next = this.poly[(i + 2) % n];
      const dir = b.clone().sub(a).normalize();
      const dPrev = a.clone().sub(prev).normalize();
      const dNext = next.clone().sub(b).normalize();
      // convex (left turn for a CCW polygon) corners get closed by extending the wall body
      const ext0 = dPrev.x * dir.y - dPrev.y * dir.x > 0 ? WALL_T : 0;
      const ext1 = dir.x * dNext.y - dir.y * dNext.x > 0 ? WALL_T : 0;
      const group = new THREE.Group();
      group.position.set(a.x, 0, a.y);
      group.rotation.y = Math.atan2(-dir.y, dir.x);
      const full = new THREE.Group();
      const cut = new THREE.Group();
      cut.visible = false;
      group.add(full, cut);
      group.userData['wall'] = i;
      this.group.add(group);
      this.walls.push({
        index: i, a, b, len: a.distanceTo(b), dir, nIn: new THREE.Vector2(-dir.y, dir.x),
        ext0, ext1, group, full, cut, isCut: false,
      });
    }
    this.walls.forEach((w) => this.buildWall(w));
  }

  // ── openings ───────────────────────────────────────────────

  setOpenings(list: Opening[]): void {
    this.openings = list;
    this.walls.forEach((w) => this.buildWall(w));
  }

  rebuildWall(index: number): void {
    const w = this.walls[index];
    if (w) this.buildWall(w);
  }

  /** World pose of an opening's centre on the interior wall face. */
  openingPose(o: Opening): { position: THREE.Vector3; quaternion: THREE.Quaternion } | null {
    const w = this.walls[o.wall];
    if (!w) return null;
    w.group.updateMatrixWorld(true);
    const position = new THREE.Vector3(o.t, o.sill + o.height / 2, 0.02).applyMatrix4(w.group.matrixWorld);
    return { position, quaternion: w.group.getWorldQuaternion(new THREE.Quaternion()) };
  }

  /** Point in the wall's local frame (x along the wall, y up). */
  toWallLocal(index: number, world: THREE.Vector3): THREE.Vector3 {
    const w = this.walls[index];
    w.group.updateMatrixWorld(true);
    return w.group.worldToLocal(world.clone());
  }

  // ── surfaces ───────────────────────────────────────────────

  setWallColor(hex: string): void {
    this.mats.wall.color.set(hex);
  }

  /** `fallbackKind`: what the original floor is, when known (photo rooms); otherwise guessed from its colour. */
  setFloor(tex: { texture: THREE.Texture; tileM: number; roughness: number } | null, fallbackColor: string, fallbackKind?: string | null): void {
    const m = this.mats.floor;
    m.map?.dispose();
    if (tex) {
      const map = tex.texture.clone();
      map.needsUpdate = true;
      map.repeat.set(1 / tex.tileM, 1 / tex.tileM);
      m.map = map;
      m.color.set('#ffffff');
      m.roughness = tex.roughness;
    } else if (fallbackKind ? fallbackKind === 'wood' : looksLikeWood(fallbackColor)) {
      // the scanned floor is wood: neutral planks tinted with its real colour
      const map = plankTexture().clone();
      map.needsUpdate = true;
      map.repeat.set(1 / 2, 1 / 2);
      m.map = map;
      m.color.set(fallbackColor).multiplyScalar(1.25);
      m.roughness = 0.55;
    } else {
      m.map = null;
      m.color.set(fallbackColor);
      m.roughness = 0.75;
    }
    m.needsUpdate = true;
  }

  // ── view-dependent visibility ──────────────────────────────

  /**
   * Doll-house cutaway: walls between the camera and the room drop to a low cut so you can look
   * in from outside (like a floor planner); the ceiling only shows when you're inside.
   */
  updateVisibility(cam: THREE.Vector3, mode: 'orbit' | 'walk' | 'top'): void {
    const p = new THREE.Vector2(cam.x, cam.z);
    let anyCut = false;
    for (const w of this.walls) {
      const outside = p.clone().sub(w.a).dot(w.nIn) < -0.02;
      const cutIt = mode === 'orbit' && outside;
      if (cutIt !== w.isCut) {
        w.isCut = cutIt;
        w.full.visible = !cutIt;
        w.cut.visible = cutIt;
      }
      anyCut ||= cutIt;
    }
    this.ceiling.visible = mode !== 'top' && !anyCut && cam.y < this.height - 0.02 && pointInPolygon(p, this.poly);
  }

  pickTargets(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [this.floor];
    for (const w of this.walls) out.push(w.isCut ? w.cut : w.full);
    return out;
  }

  get floorMesh(): THREE.Mesh {
    return this.floor;
  }

  // ── building ───────────────────────────────────────────────

  private clearGroup(g: THREE.Group): void {
    for (const c of [...g.children]) {
      g.remove(c);
      c.traverse((o: any) => o.geometry?.dispose?.());
    }
  }

  private buildWall(w: WallInfo): void {
    this.clearGroup(w.full);
    this.clearGroup(w.cut);
    const H = this.height, T = WALL_T, L = w.len;
    const u0 = -w.ext0, u1 = L + w.ext1;

    // openings on this wall, left to right; overlapping ones are drawn but don't cut the wall
    const mine = this.openings.filter((o) => o.wall === w.index).sort((p, q) => p.t - q.t);
    const cutting: Opening[] = [];
    for (const o of mine) {
      if (!cutting.some((k) => openingsOverlap(k, o, 0.01))) cutting.push(o);
    }
    const doors = cutting.filter((o) => isDoorLike(o.type));
    const windows = cutting.filter((o) => !isDoorLike(o.type));

    // wall body: outline with notches for doors, holes for windows
    const shape = new THREE.Shape();
    shape.moveTo(u0, 0);
    for (const d of doors) {
      const a = d.t - d.width / 2, b = d.t + d.width / 2;
      shape.lineTo(a, 0);
      shape.lineTo(a, d.height);
      shape.lineTo(b, d.height);
      shape.lineTo(b, 0);
    }
    shape.lineTo(u1, 0);
    shape.lineTo(u1, H);
    shape.lineTo(u0, H);
    shape.closePath();
    for (const o of windows) {
      const a = o.t - o.width / 2, b = o.t + o.width / 2;
      const hole = new THREE.Path();
      hole.moveTo(a, o.sill);
      hole.lineTo(b, o.sill);
      hole.lineTo(b, o.sill + o.height);
      hole.lineTo(a, o.sill + o.height);
      hole.closePath();
      shape.holes.push(hole);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 1 });
    geo.translate(0, 0, -T);
    const body = mesh(geo, this.mats.wall, 0, 0, 0);
    body.name = 'wall';
    w.full.add(body);

    // dark cap on top (reads as the wall line in plan view)
    w.full.add(boxMM(this.mats.cap, u0, u1, H, H + 0.004, -T, 0));

    // skirting boards, interrupted by doors
    const gaps = doors.map((d) => [d.t - d.width / 2 - CASING, d.t + d.width / 2 + CASING] as [number, number]);
    for (const [s0, s1] of this.spans(0, L, gaps)) {
      if (s1 - s0 > 0.02) w.full.add(boxMM(this.mats.trim, s0, s1, 0, SKIRT_H, 0, 0.014));
    }

    // door & window models
    for (const o of mine) w.full.add(this.buildOpening(o));

    // low cut version for the doll-house view
    for (const [s0, s1] of this.spans(u0, u1, doors.map((d) => [d.t - d.width / 2, d.t + d.width / 2] as [number, number]))) {
      if (s1 - s0 < 0.01) continue;
      w.cut.add(boxMM(this.mats.wall, s0, s1, 0, CUT_H, -T, 0));
      w.cut.add(boxMM(this.mats.cap, s0, s1, CUT_H, CUT_H + 0.004, -T, 0));
    }
  }

  /** [from, to] minus the given gaps. */
  private spans(from: number, to: number, gaps: [number, number][]): [number, number][] {
    const out: [number, number][] = [];
    let s = from;
    for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (g0 > s) out.push([s, Math.min(g0, to)]);
      s = Math.max(s, g1);
    }
    if (s < to) out.push([s, to]);
    return out;
  }

  private buildOpening(o: Opening): THREE.Group {
    const g = new THREE.Group();
    g.userData['entry'] = { kind: 'opening', id: o.uid };
    const T = WALL_T, m = this.mats;
    const a = o.t - o.width / 2, b = o.t + o.width / 2, s = o.sill, top = o.sill + o.height;
    const c = CASING, ct = 0.016;

    // interior casing
    g.add(boxMM(m.trim, a - c, a, isDoorLike(o.type) ? 0 : s - c, top + c, 0, ct));
    g.add(boxMM(m.trim, b, b + c, isDoorLike(o.type) ? 0 : s - c, top + c, 0, ct));
    g.add(boxMM(m.trim, a - c, b + c, top, top + c, 0, ct));
    // exterior casing (visible in the doll-house view)
    g.add(boxMM(m.trim, a - 0.05, a, isDoorLike(o.type) ? 0 : s, top + 0.05, -T - ct, -T));
    g.add(boxMM(m.trim, b, b + 0.05, isDoorLike(o.type) ? 0 : s, top + 0.05, -T - ct, -T));
    g.add(boxMM(m.trim, a - 0.05, b + 0.05, top, top + 0.05, -T - ct, -T));

    if (o.type === 'door') {
      // jamb lining + slab with raised panels + lever handle
      const j = 0.02;
      g.add(boxMM(m.trim, a, a + j, 0, top, -T, 0), boxMM(m.trim, b - j, b, 0, top, -T, 0), boxMM(m.trim, a, b, top - j, top, -T, 0));
      const sa = a + j + 0.003, sb = b - j - 0.003, sh = top - j - 0.004;
      const zf = -0.012, zb = zf - 0.04;
      g.add(boxMM(m.door, sa, sb, 0.006, sh, zb, zf));
      const pw = sb - sa - 0.2;
      if (pw > 0.15) {
        g.add(boxMM(m.door, sa + 0.1, sb - 0.1, sh * 0.52, sh - 0.12, zf, zf + 0.006));
        g.add(boxMM(m.door, sa + 0.1, sb - 0.1, 0.14, sh * 0.46, zf, zf + 0.006));
      }
      const hx = sb - 0.07;
      const rose = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 24), m.handle, hx, 1.0, zf + 0.006);
      rose.rotation.x = Math.PI / 2;
      g.add(rose, boxMM(m.handle, hx - 0.12, hx + 0.01, 0.99, 1.01, zf + 0.03, zf + 0.05), boxMM(m.handle, hx - 0.008, hx + 0.008, 0.99, 1.01, zf + 0.01, zf + 0.04));
      return g;
    }

    // window / glass door: frame in the middle of the wall, mullion(s), glass, sill
    const f = 0.055, fz0 = -T / 2 - 0.035, fz1 = -T / 2 + 0.035;
    g.add(boxMM(m.frame, a, a + f, s, top, fz0, fz1), boxMM(m.frame, b - f, b, s, top, fz0, fz1));
    g.add(boxMM(m.frame, a, b, top - f, top, fz0, fz1), boxMM(m.frame, a, b, s, s + f, fz0, fz1));
    const panes = o.width > 0.95 ? Math.max(2, Math.round(o.width / 0.8)) : 1;
    for (let i = 1; i < panes; i++) {
      const x = a + (o.width * i) / panes;
      g.add(boxMM(m.frame, x - f * 0.45, x + f * 0.45, s + f, top - f, fz0, fz1));
    }
    if (o.type === 'glass-door') g.add(boxMM(m.frame, a + f, b - f, s + 0.18, s + 0.18 + f * 0.8, fz0, fz1));
    // reveals lined with trim so the wall cut looks finished
    g.add(boxMM(m.trim, a, b, top - 0.012, top, -T, 0), boxMM(m.trim, a, a + 0.012, s, top, -T, 0), boxMM(m.trim, b - 0.012, b, s, top, -T, 0));
    const glass = mesh(new THREE.PlaneGeometry(o.width - 2 * f, o.height - 2 * f), m.glass, o.t, s + o.height / 2, -T / 2);
    glass.receiveShadow = false;
    glass.renderOrder = 2;
    g.add(glass);
    if (o.type === 'window') {
      g.add(boxMM(m.trim, a - 0.04, b + 0.04, s - 0.03, s, -T / 2, 0.05));       // interior sill board
      g.add(boxMM(m.cap, a - 0.03, b + 0.03, s - 0.04, s - 0.01, -T - 0.05, -T / 2)); // exterior sill
    }
    return g;
  }

  dispose(): void {
    this.group.traverse((o: any) => o.geometry?.dispose?.());
    for (const m of Object.values(this.mats)) {
      (m as THREE.MeshStandardMaterial).map?.dispose();
      (m as THREE.Material).dispose();
    }
  }
}
