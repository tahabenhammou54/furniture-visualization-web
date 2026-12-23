import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildFurniture } from '../home-tour/apartment-fixtures';
import { fuseParts } from '../home-tour/fuse-parts';
import { floorTexture } from '../home-tour/floor-materials';
import { pieceOf } from '../home-tour/apartment-catalog';
import { PHONE, weakGraphics } from '../home-tour/stage-look';
import { withoutPictures } from '../home-tour/surfaces';
import { FloorId, FurnitureId } from '../models/apartment.model';
import { HOUSE_ROOMS, HOUSE_STYLES, HouseLevel, HouseStageOptions, HouseState, HouseStyle } from './house-types';

/**
 * The landing page's hero: a two-storey house that builds itself on the drafting sheet, then can be opened
 * floor by floor, restyled and switched to night.
 *
 * The house is put together from the same furniture the 3D Home Tour uses. Its build-up is a pure function
 * of one clock (`bt`): every part knows when it comes in, so replaying is setting the clock back to zero.
 * Everything is in metres, y up, the front of the house faces +z.
 */

// ── the house ───────────────────────────────────────────────────────────────────────────────────────────
const X0 = -4.8, X1 = 4.8, Z0 = -3.6, Z1 = 3.6;        // outer faces of the outside walls
const T = 0.24, TI = 0.12;                              // outside and inside wall thickness
const F0 = 0.25, H0 = 2.7, SLAB = 0.2;                  // ground floor level, its wall height, the slab above
const F1 = F0 + H0 + SLAB, H1 = 2.5;                    // first floor level and wall height
const EAVE = F1 + H1, RISE = 2.3, RIDGE = EAVE + RISE;
const OVER = 0.45, GOVER = 0.4;                         // roof overhang at the eaves and at the gables
const ALPHA = Math.atan(RISE / Z1), SIN = Math.sin(ALPHA), COS = Math.cos(ALPHA);
const EAVE_Y = EAVE - OVER * Math.tan(ALPHA), SLOPE = (Z1 + OVER) / COS;
const STAIR = { x0: 3.7, x1: 4.56, zBottom: 0.9, zTop: -3.3, steps: 16 };

// ── the build-up, in seconds ────────────────────────────────────────────────────────────────────────────
// The plan is traced on its own, quickly, line after line, as the site comes down, and is whole for a beat
// before the build starts: everything after it waits for the whole plan. The plan then goes into the build
// instead of going away: it rides up on the foundation, lies on the floor, and the walls rise out of its lines.
const PLAN_LINES = 10, LINE_GAP = 0.06, LINE_DUR = 0.2, PLAN_HOLD = 0.25;
const LINES_AT = 0.45;
const BUILD_AT = LINES_AT + (PLAN_LINES - 1) * LINE_GAP + LINE_DUR + PLAN_HOLD;
const S = BUILD_AT - 1.1;                                // how far the rest of the build moves back
const B = {
  plinth: 0, lines: LINES_AT, found: 1.1 + S, floor0: 1.4 + S, walls0: 1.85 + S, stairs: 2.55 + S, porch: 2.9 + S,
  slab1: 3.0 + S, floor1: 3.3 + S, walls1: 3.5 + S, rail: 4.25 + S, gables: 4.35 + S, deck: 4.5 + S, tiles: 4.85 + S, ridge: 5.95 + S,
  path: 2.2 + S, terrace: 2.6 + S, pool: 3.0 + S, pergola: 3.3 + S, fence: 3.5 + S, bushes: 4.0 + S, trees: 4.5 + S, lamps: 5.3 + S,
  end: 6.7 + S,
};
const PHASES: [number, string][] = [
  [0, 'Tracing the plan'], [B.found, 'Laying the floor'], [B.walls0, 'Raising the walls'],
  [B.slab1, 'Adding the first floor'], [B.deck, 'Tiling the roof'], [6.2 + S, 'Planting the garden'],
];

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const outCubic = (p: number) => 1 - Math.pow(1 - p, 3);
const inCubic = (p: number) => p * p * p;
const inOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const outBack = (p: number, s = 1.70158) => 1 + (s + 1) * Math.pow(p - 1, 3) + s * Math.pow(p - 1, 2);
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function rand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// ── interior looks ──────────────────────────────────────────────────────────────────────────────────────
type Role = 'sofa' | 'chair' | 'wood' | 'dark' | 'rug' | 'bed' | 'curtain' | 'plant' | 'lamp' | 'art' | 'white' | 'soft';
interface Look { wall: string; accent: string; wood: FloorId; tile: FloorId; c: Record<Role, string>; swap?: Partial<Record<FurnitureId, FurnitureId>> }
const LOOKS: Record<HouseStyle, Look> = {
  modern: {
    wall: '#f4f2ee', accent: '#2b4a68', wood: 'oak', tile: 'grey-tile',
    c: { sofa: '#2f4a66', chair: '#d9633a', wood: '#a77b52', dark: '#2b2f36', rug: '#dcd8cf', bed: '#8fa3b8', curtain: '#ebe7de', plant: '#4f7a4a', lamp: '#f0e6cf', art: '#e8480c', white: '#f1efea', soft: '#c9cfd6' },
  },
  japandi: {
    wall: '#f3eee4', accent: '#b9a98d', wood: 'light-wood', tile: 'marble',
    c: { sofa: '#cdbfa6', chair: '#7d8a6c', wood: '#c4a27a', dark: '#2f2c28', rug: '#e9dfcc', bed: '#efe8da', curtain: '#efe7d6', plant: '#6b8a5a', lamp: '#f2e8d2', art: '#7d8f7a', white: '#f4f1ea', soft: '#d8cdb8' },
    swap: { 'bean-bag': 'ottoman', 'rug-round': 'rug' },
  },
  boho: {
    wall: '#f6ead9', accent: '#c0643c', wood: 'walnut', tile: 'terracotta',
    c: { sofa: '#d9b98a', chair: '#b9502a', wood: '#8b5a35', dark: '#5a3d28', rug: '#c0643c', bed: '#f1e3cd', curtain: '#e7b77a', plant: '#4f7a4a', lamp: '#f0d9a8', art: '#c56b4a', white: '#f3ead9', soft: '#e7b77a' },
    swap: { 'office-chair': 'chair', plant: 'tree-plant' },
  },
  coastal: {
    wall: '#f5f8f8', accent: '#9fbccb', wood: 'light-wood', tile: 'marble',
    c: { sofa: '#e9e4da', chair: '#4f7a99', wood: '#d8c7a8', dark: '#3d5266', rug: '#a9c0cc', bed: '#dfe9ee', curtain: '#ffffff', plant: '#5f8a6a', lamp: '#f4f1ea', art: '#4f6272', white: '#f7f7f4', soft: '#bcd3dd' },
  },
};

// ── furniture ───────────────────────────────────────────────────────────────────────────────────────────
interface SlotOpts { size?: [number, number, number]; y?: number; wall?: string; always?: boolean }
/** floor (0 ground, 1 first), piece, x, z, turn in degrees (0 = front towards +z), colour role */
type SlotDef = [0 | 1, FurnitureId, number, number, number, Role, SlotOpts?];
const curtain = (lvl: 0 | 1, x: number, z: number, r: number, wall: string): SlotDef =>
  [lvl, 'curtain', x, z, r, 'curtain', { size: [0.55, lvl ? 2.2 : 2.35, 0.1], y: 0.04, wall, always: true }];

const SLOTS: SlotDef[] = [
  // ground · living
  [0, 'rug', -1.6, 2.25, 0, 'rug', { size: [3.3, 0.015, 2.3] }],
  [0, 'sofa-l', -2.6, 2.0, 90, 'sofa'],
  [0, 'coffee-table', -1.25, 2.55, 90, 'wood'],
  [0, 'books', -1.25, 2.4, 20, 'art', { y: 0.42 }],
  [0, 'armchair', -0.55, 0.7, -25, 'chair'],
  [0, 'tv-unit', 0.7, 2.5, -90, 'dark', { size: [1.7, 0.5, 0.42] }],
  [0, 'tv-wall', 0.91, 2.5, -90, 'dark', { y: 1.0, wall: 'g-entry', size: [1.3, 0.75, 0.05] }],
  [0, 'floor-lamp', -4.15, 3.0, 0, 'lamp'],
  [0, 'tree-plant', -4.05, -0.05, 0, 'plant'],
  [0, 'plant', 0.6, 1.25, 0, 'plant', { size: [0.45, 1.1, 0.45] }],
  // ground · kitchen
  [0, 'kitchen-counter', -3.05, -3.05, 0, 'white', { size: [3.0, 0.9, 0.62] }],
  [0, 'fridge', -1.15, -3.0, 0, 'soft'],
  [0, 'kitchen-island', -2.9, -1.55, 0, 'white', { size: [1.9, 0.92, 0.9] }],
  [0, 'bar-stool', -3.5, -0.85, 180, 'wood'],
  [0, 'bar-stool', -2.9, -0.85, 180, 'wood'],
  [0, 'bar-stool', -2.3, -0.85, 180, 'wood'],
  [0, 'plant-small', -2.25, -1.55, 0, 'plant', { y: 0.92 }],
  // ground · dining
  [0, 'rug', 1.5, -2.0, 0, 'rug', { size: [2.7, 0.015, 2.1] }],
  [0, 'dining-table', 1.5, -2.0, 0, 'wood', { size: [1.9, 0.75, 0.95] }],
  [0, 'chair', 0.85, -2.72, 0, 'wood'], [0, 'chair', 1.5, -2.72, 0, 'wood'], [0, 'chair', 2.15, -2.72, 0, 'wood'],
  [0, 'chair', 0.85, -1.28, 180, 'wood'], [0, 'chair', 1.5, -1.28, 180, 'wood'], [0, 'chair', 2.15, -1.28, 180, 'wood'],
  [0, 'vase', 1.5, -2.0, 0, 'white', { y: 0.75 }],
  [0, 'sideboard', 3.38, -1.6, -90, 'wood', { size: [1.5, 0.78, 0.42] }],
  [0, 'table-lamp', 3.38, -2.1, 0, 'lamp', { y: 0.78 }],
  [0, 'bookshelf', -0.3, -3.18, 0, 'wood'],
  // ground · entry and WC
  [0, 'rug', 2.15, 2.5, 0, 'soft', { size: [1.1, 0.012, 1.5] }],
  [0, 'console-table', 1.26, 2.55, 90, 'wood', { size: [1.1, 0.8, 0.32] }],
  [0, 'mirror-round', 1.085, 2.55, 90, 'dark', { y: 1.2, wall: 'g-entry' }],
  [0, 'vase', 1.26, 2.3, 0, 'white', { y: 0.8 }],
  [0, 'coat-rack', 3.0, 3.05, 0, 'dark'],
  [0, 'toilet', 4.05, 2.98, 180, 'white'],
  [0, 'vanity', 4.33, 1.95, -90, 'white', { size: [0.6, 0.85, 0.4] }],
  curtain(0, -3.95, 3.26, 180, 'g-S'), curtain(0, -0.65, 3.26, 180, 'g-S'),
  curtain(0, 0.25, -3.26, 0, 'g-N'), curtain(0, 2.75, -3.26, 0, 'g-N'),

  // first floor · bedroom
  [1, 'rug', -1.6, 1.55, 0, 'rug', { size: [2.8, 0.015, 1.9] }],
  [1, 'bed-double', -1.6, 0.66, 0, 'bed', { size: [1.8, 1.05, 2.1] }],
  [1, 'nightstand', -2.82, -0.2, 0, 'wood'], [1, 'nightstand', -0.38, -0.2, 0, 'wood'],
  [1, 'table-lamp', -2.82, -0.2, 0, 'lamp', { y: 0.55 }], [1, 'table-lamp', -0.38, -0.2, 0, 'lamp', { y: 0.55 }],
  [1, 'art-wide', -1.6, -0.42, 0, 'art', { y: 1.5, wall: 'u-mid' }],
  [1, 'wardrobe', -0.07, 2.35, -90, 'white', { size: [1.8, 2.1, 0.6] }],
  [1, 'dresser', -4.31, 1.8, 90, 'wood'],
  [1, 'plant-small', -4.3, 1.45, 0, 'plant', { y: 0.8 }],
  [1, 'armchair', -3.7, 2.75, 140, 'chair'],
  // first floor · bath
  [1, 'bathtub', -3.6, -2.96, 0, 'white'],
  [1, 'toilet', -2.1, -3.0, 0, 'white'],
  [1, 'vanity', -1.71, -2.0, -90, 'wood', { size: [1.0, 0.85, 0.48] }],
  [1, 'mirror', -1.48, -2.0, -90, 'dark', { y: 1.1, wall: 'u-bath', size: [0.7, 0.9, 0.03] }],
  [1, 'towel-rail', -4.5, -1.4, 90, 'white', { y: 0.75, wall: 'u-W' }],
  [1, 'bath-mat', -3.6, -2.2, 0, 'soft'],
  [1, 'laundry-basket', -4.2, -0.95, 0, 'wood'],
  // first floor · study
  [1, 'rug-round', 0.5, -1.9, 0, 'rug', { size: [1.7, 0.015, 1.7] }],
  [1, 'desk', 0.5, -3.0, 0, 'wood'],
  [1, 'office-chair', 0.5, -2.3, 180, 'dark'],
  [1, 'laptop', 0.35, -3.0, 0, 'soft', { y: 0.75 }],
  [1, 'table-lamp', 1.0, -3.12, 0, 'lamp', { y: 0.75, size: [0.24, 0.42, 0.24] }],
  [1, 'bookshelf', -1.16, -2.6, 90, 'wood'], [1, 'bookshelf', -1.16, -1.65, 90, 'wood'],
  [1, 'armchair', 1.75, -1.2, -140, 'chair'],
  [1, 'tree-plant', 2.0, -3.0, 0, 'plant', { size: [0.6, 1.6, 0.6] }],
  [1, 'picture-frame', 2.38, -1.9, -90, 'art', { y: 1.15, wall: 'u-hall' }],
  // first floor · kid's room
  [1, 'rug-round', 2.3, 2.1, 0, 'soft', { size: [1.5, 0.015, 1.5] }],
  [1, 'bed-single', 3.5, 2.85, 90, 'bed'],
  [1, 'desk', 0.68, 2.3, 90, 'white', { size: [1.1, 0.75, 0.55] }],
  [1, 'chair', 1.3, 2.3, -90, 'wood'],
  [1, 'books', 0.65, 2.0, 10, 'art', { y: 0.75 }],
  [1, 'bean-bag', 4.0, 1.65, 0, 'chair'],
  [1, 'wall-shelf', 0.47, 2.3, 90, 'wood', { y: 1.4, wall: 'u-bed' }],
  [1, 'art-set', 3.0, 1.18, 0, 'art', { y: 1.25, wall: 'u-kid', size: [1.3, 0.55, 0.03] }],
  // first floor · landing
  [1, 'rug', 3.1, -1.6, 0, 'rug', { size: [0.9, 0.012, 2.6] }],
  [1, 'plant', 2.95, -3.0, 0, 'plant'],
  [1, 'picture-frame', 2.54, -1.6, 90, 'art', { y: 1.15, wall: 'u-hall' }],
  [1, 'console-table', 2.8, 0.84, 180, 'wood'],
  [1, 'vase', 2.8, 0.84, 0, 'white', { y: 0.8 }],
  curtain(1, -3.65, 3.26, 180, 'u-S'), curtain(1, -0.95, 3.26, 180, 'u-S'),
  curtain(1, -4.46, 0.75, 90, 'u-W'), curtain(1, -4.46, 2.85, 90, 'u-W'),
];

interface Slot {
  def: SlotDef;
  holder: THREE.Group;
  content: THREE.Group | null;
  style: HouseStyle | null;
  /** when in the furnishing of its floor it pops in (s) */
  delay: number;
  /** where the restyling wave reaches it (0 … 1 across the house) */
  sweep: number;
  popAt: number;
  scale: number;
}

type Out = 'N' | 'S' | 'E' | 'W';
interface Op { c: number; w: number; sill: number; h: number; type?: 'win' | 'front' | 'door' | 'open'; panes?: number }
interface Wall { id: string; lvl: 0 | 1; group: THREE.Group; extras: THREE.Group; cx: number; cz: number; build: number; down: number; applied: number }
interface Strip { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; kind: 'wood' | 'tile'; sweep: number; style: HouseStyle }
interface Tree { g: THREE.Group; build: number; seed: number; applied: number }
interface Step { t0: number; t1: number; fn: (p: number) => void; last: number }
interface FlockItem { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; t0: number }

/** Many copies of one shape that come in one after the other: roof tiles, fence pickets, deck boards. */
class Flock {
  readonly mesh: THREE.InstancedMesh;
  private last: Float32Array;
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private items: FlockItem[], private dur: number, private from: THREE.Vector3) {
    this.mesh = new THREE.InstancedMesh(geo, mat, items.length);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false; // the copies start with no size: a sphere measured then would hide them for good
    this.last = new Float32Array(items.length).fill(-1);
  }
  set(bt: number): boolean {
    let changed = false;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i], p = clamp01((bt - it.t0) / this.dur);
      if (p === this.last[i]) continue;
      this.last[i] = p;
      changed = true;
      const e = p <= 0 ? 0 : Math.max(0.0001, outBack(p, 1.4));
      this.v.copy(it.p).addScaledVector(this.from, 1 - outCubic(p));
      this.s.copy(it.s).multiplyScalar(e);
      this.mesh.setMatrixAt(i, this.m.compose(this.v, it.q, this.s));
    }
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
    return changed;
  }
}

/** Marks a material as one that can fade, and remembers how solid it is by itself. */
function seeThrough<M extends THREE.Material>(m: M): M {
  m.userData['solid'] = m.opacity;
  m.transparent = true;
  return m;
}
/** Glass is drawn after everything else: it does not write depth, so what stands behind it must be there already. */
function glassLast(root: THREE.Object3D, glass: THREE.Material): void {
  root.traverse((o) => { if ((o as THREE.Mesh).material === glass) o.renderOrder = 2; });
}
const std = (color: THREE.ColorRepresentation, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
function bx(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
function cy(rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 20): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
/** A lumpy ball: tree crowns and bushes. */
function blob(r: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 18, 13);
  const pos = g.attributes['position'] as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = 1 + 0.13 * Math.sin((v.x / r) * 3.1 + seed) * Math.sin((v.y / r) * 2.7 + seed * 1.3) + 0.09 * Math.sin((v.z / r) * 4.3 + seed * 0.7) * Math.sin((v.x / r) * 2.2 - seed);
    pos.setXYZ(i, v.x * k, v.y * k * 0.92, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}
function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Where something lies on the roof: `side` +1 front slope, -1 back; `s` metres up from the eave edge. */
function onSlope(side: 1 | -1, x: number, s: number, lift: number): THREE.Vector3 {
  return new THREE.Vector3(x, EAVE_Y + s * SIN + lift * COS, side * (Z1 + OVER - s * COS + lift * SIN));
}

const DAY = { bg: new THREE.Color('#fbfaf7'), sun: new THREE.Color('#fff1e0'), hemi: new THREE.Color('#fffaf2'), grid: new THREE.Color('#0b1f33') };
const NIGHT = { bg: new THREE.Color('#0b1f33'), sun: new THREE.Color('#9db4ff'), hemi: new THREE.Color('#5a6f9a'), grid: new THREE.Color('#dfe8f2') };

export class HouseStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1.3, 1, 260);
  private composer: EffectComposer | null = null;
  private hemi = new THREE.HemisphereLight(0xfffaf2, 0xcfc4b6, 0.95);
  private sun = new THREE.DirectionalLight(0xfff1e0, 2.3);
  private lamps: { light: THREE.PointLight; power: number; lvl: number }[] = [];
  private observer: ResizeObserver;
  private watcher: IntersectionObserver;
  private labels: HTMLDivElement;
  private tags: { el: HTMLButtonElement; lvl: 0 | 1; at: THREE.Vector3; shown: boolean }[] = [];

  private site = new THREE.Group();
  private g0 = new THREE.Group();
  private g1 = new THREE.Group();
  private roof = new THREE.Group();
  private furn: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  private walls: Wall[] = [];
  private strips: Strip[] = [];
  private slots: Slot[] = [];
  private trees: Tree[] = [];
  private flocks: Flock[] = [];
  private steps: Step[] = [];
  private ghosts: THREE.Object3D[] = [];
  private smoke: THREE.Mesh[] = [];
  private halos: THREE.Sprite[] = [];
  private grid!: THREE.ShaderMaterial;
  private sheet!: THREE.ShadowMaterial;
  private paints: THREE.MeshStandardMaterial[] = [];
  private accents: THREE.MeshStandardMaterial[] = [];
  private glasses: THREE.MeshStandardMaterial[] = [];
  private glows: THREE.MeshStandardMaterial[] = [];
  private water!: THREE.MeshStandardMaterial;
  private mats!: Record<'ext' | 'paint' | 'accent' | 'cap' | 'frame' | 'glass' | 'door' | 'trim' | 'steel' | 'stone' | 'concrete' | 'slab' | 'timber' | 'timberDark', THREE.MeshStandardMaterial>;

  // state
  private level: HouseLevel = 'exterior';
  private style: HouseStyle = 'modern';
  private night = false;
  private bt = 0;
  private roofK = 0;
  private upperK = 0;
  private nightK = 0;
  private treeK = 0;
  private fades = { roof: 1, upper: 1 };
  private furnT: [number, number] = [0, 0];
  private waveT = -1;
  private paintFrom = [new THREE.Color(), new THREE.Color()];
  private time = 0;
  private sent = '';

  // camera
  private yaw = -0.62; private pitch = 0.42; private dist = 36;
  private gYaw = -0.62; private gPitch = 0.42; private zoom = 1;
  private target = new THREE.Vector3(-0.2, 2.6, 0.5);
  private gTarget = new THREE.Vector3(-0.2, 2.6, 0.5);
  private focus: THREE.Vector3 | null = null;
  private fit = 36;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private idleUntil = 0;

  // running
  private reduced: boolean;
  private attract: boolean;
  private attractT = 0;
  private attractStep = 0;
  private ready = false;
  /** While the house is drawn once out of sight: every floor counts as open and furnished. */
  private priming = false;
  private onScreen = true;
  /** The house waits to be looked at: on a phone it starts below the first screen, and building it unseen would waste the show. */
  private seen = false;
  private disposed = false;
  private last = 0;
  private shadowDirty = true;
  private quality: 0 | 1 | 2;
  private pace = { n: 0, sum: 0 };
  /** Stops the clock: for screenshots and tests. */
  paused = false;
  /** Keeps the build-up where it is while everything else moves on. */
  private hold = false;

  get isReady(): boolean { return this.ready; }

  constructor(private host: HTMLElement, private opts: HouseStageOptions = {}) {
    this.reduced = !!opts.reduced;
    this.attract = !this.reduced;
    this.quality = PHONE ? 1 : 0;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (this.quality === 0 && weakGraphics(this.renderer.getContext())) this.quality = 1;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const el = this.renderer.domElement;
    el.style.cssText = 'display:block;position:relative;width:100%;height:100%;touch-action:pan-y;cursor:grab;outline:none;opacity:0;transition:opacity .5s ease';
    host.appendChild(el);

    this.labels = document.createElement('div');
    this.labels.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    host.appendChild(this.labels);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();
    this.scene.background = DAY.bg.clone();

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.quality === 0 ? 3072 : 2048);
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 4;
    this.sun.position.set(-13, 24, 17);
    this.sun.target.position.set(0, 1, 0.5);
    Object.assign(this.sun.shadow.camera, { left: -13.5, right: 13.5, top: 13.5, bottom: -13.5, near: 2, far: 70 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.scene.add(this.hemi, this.sun, this.sun.target, this.site, this.g0, this.g1, this.roof);

    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('dblclick', this.onDouble);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.watcher = new IntersectionObserver(([e]) => {
      this.onScreen = e.isIntersecting;
      if (e.intersectionRatio >= 0.3) this.seen = true;
      this.last = 0;
    }, { threshold: [0, 0.3] });
    this.watcher.observe(host);
    this.resize();
    void this.boot().catch(() => { if (!this.disposed) this.opts.onFail?.(); });
  }

  /**
   * Builds the house in slices, so the page stays responsive while it loads, and draws it once out of sight:
   * every shape, picture and shader is on the graphics card before the first frame anyone sees. The build-up
   * then runs without a stall, and so does opening a floor for the first time.
   */
  private async boot(): Promise<void> {
    const breathe = () => new Promise<void>((r) => setTimeout(r, 0));
    const parts = [
      () => { this.makeMaterials(); this.buildSheet(); this.buildSite(); },
      () => { this.buildGround(); this.buildUpper(); },
      () => { this.buildRoof(); this.buildLights(); this.buildSlots(); this.buildTags(); },
    ];
    for (const part of parts) {
      part();
      await breathe();
      if (this.disposed) return;
    }
    let since = performance.now();
    for (const slot of this.slots) {
      this.buildSlot(slot);
      if (performance.now() - since < 20) continue;
      await breathe();
      if (this.disposed) return;
      since = performance.now();
    }
    this.steps.sort((a, b) => a.t0 - b.t0);

    // everything in view once, floors furnished: programs are built beside the page where the browser can
    this.priming = true;
    this.bt = B.end;
    this.advance(0, false);
    this.ensureComposer();
    this.renderer.setRenderTarget(this.composer ? this.composer.readBuffer : null);
    let built: Promise<unknown>;
    try { built = this.renderer.compileAsync(this.scene, this.camera); } catch { built = Promise.resolve(); }
    this.renderer.setRenderTarget(null);
    await Promise.race([built.catch(() => undefined), new Promise((r) => setTimeout(r, 5000))]);
    if (this.disposed) return;
    this.shadowDirty = true;
    this.draw(); // out of sight: the canvas is still clear
    this.priming = false;
    for (const s of this.steps) s.last = -1;
    this.bt = this.reduced ? B.end : 0;
    this.advance(0, false);
    this.shadowDirty = true;
    this.draw();
    this.ready = true;
    this.renderer.domElement.style.opacity = '1';
    this.opts.onReady?.();
    this.renderer.setAnimationLoop(this.tick);
  }

  // ── what the page can ask for ─────────────────────────────────────────────────────────────────────────

  get state(): HouseState {
    const built = this.bt >= B.end;
    let phase = PHASES[0][1];
    for (const [t, name] of PHASES) if (this.bt >= t) phase = name;
    return { level: this.level, style: this.style, night: this.night, built, phase, progress: Math.round((Math.min(this.bt, B.end) / B.end) * 20) * 5 };
  }

  setLevel(level: HouseLevel, byUser = true): void {
    if (!this.ready) return;
    if (byUser) this.attract = false;
    if (this.bt < B.end) this.bt = B.end; // opening the house while it is still going up: finish it first
    if (level === this.level) return;
    this.level = level;
    this.focus = null;
    this.zoom = 1;
    this.aim();
  }

  setStyle(style: HouseStyle, byUser = true): void {
    if (byUser) this.attract = false;
    if (style === this.style || !this.ready) return;
    this.paintFrom[0].copy(this.paints[0].color);
    this.paintFrom[1].copy(this.accents[0].color);
    this.style = style;
    this.waveT = 0;
  }

  setNight(night: boolean, byUser = true): void {
    if (byUser) this.attract = false;
    this.night = night;
  }

  /** Takes the house down and builds it again. */
  replay(): void {
    if (!this.ready) return;
    this.attract = false;
    this.level = 'exterior';
    this.focus = null;
    this.zoom = 1;
    this.roofK = this.upperK = this.treeK = 0;
    this.furnT = [0, 0];
    this.bt = 0;
    this.aim();
  }

  /** Turns the view by hand (arrow keys). */
  turn(yaw: number, pitch: number): void {
    this.attract = false;
    this.gYaw += yaw;
    this.gPitch = THREE.MathUtils.clamp(this.gPitch + pitch, 0.1, 1.35);
    this.idleUntil = this.time + 5;
  }

  zoomBy(step: number): void {
    this.attract = false;
    this.zoom = THREE.MathUtils.clamp(this.zoom * (step > 0 ? 0.8 : 1.25), 0.45, 1.3);
    this.idleUntil = this.time + 4;
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    this.watcher.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onUp);
    el.removeEventListener('dblclick', this.onDouble);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) x.dispose();
    });
    this.scene.environment?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    el.remove();
    this.labels.remove();
  }

  /** For screenshots: jumps to a moment of the build-up and lets everything else come to rest. */
  settle(bt = B.end): void {
    this.attract = false;
    this.bt = bt;
    this.hold = true;
    const idle = this.idleUntil;
    this.idleUntil = Infinity;
    for (let i = 0; i < 460; i++) this.advance(1 / 30, false);
    this.hold = false;
    this.idleUntil = idle;
    this.yaw = this.gYaw; this.pitch = this.gPitch;
    this.place();
    this.shadowDirty = true;
    this.draw();
  }

  /** For screenshots: turns the view. */
  look(yaw: number, pitch?: number): void {
    this.attract = false;
    this.gYaw = this.yaw = yaw;
    if (pitch !== undefined) this.gPitch = this.pitch = pitch;
    this.idleUntil = Infinity;
  }

  // ── materials ─────────────────────────────────────────────────────────────────────────────────────────

  private makeMaterials(): void {
    const look = LOOKS[this.style];
    this.mats = {
      ext: std('#f6f3ec', 0.9), paint: std(look.wall, 0.92), accent: std(look.accent, 0.9), cap: std('#0b1f33', 0.85),
      frame: std('#1a2e42', 0.45, 0.3),
      glass: new THREE.MeshStandardMaterial({ color: '#cfe2ea', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.34, depthWrite: false, emissive: new THREE.Color('#ffc57a'), emissiveIntensity: 0 }),
      door: std('#e8480c', 0.5), trim: std('#f1eee8', 0.6), steel: std('#c9cbcc', 0.3, 0.9), stone: std('#dedad0', 0.85),
      concrete: std('#d6d2c9', 0.9), slab: std('#ebe7de', 0.9), timber: std('#b08457', 0.65), timberDark: std('#7d5c3e', 0.7),
    };
    this.paints.push(this.mats.paint);
    this.accents.push(this.mats.accent);
    this.glasses.push(this.mats.glass);
  }

  /**
   * Gives everything under `root` materials of its own, so the group can fade without taking the rest of the
   * house with it. They are see-through materials from the start (at full strength): a material that turns
   * see-through later has its shader rebuilt at that moment, which stalled the roof as it lifted.
   */
  private isolate(root: THREE.Object3D): Map<THREE.Material, THREE.Material> {
    const made = new Map<THREE.Material, THREE.Material>();
    const own = (m: THREE.Material) => { let c = made.get(m); if (!c) { c = seeThrough(m.clone()); made.set(m, c); } return c; };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    });
    const keep = (from: THREE.MeshStandardMaterial, list: THREE.MeshStandardMaterial[]) => { const c = made.get(from); if (c) list.push(c as THREE.MeshStandardMaterial); };
    keep(this.mats.paint, this.paints);
    keep(this.mats.accent, this.accents);
    keep(this.mats.glass, this.glasses);
    return made;
  }

  // ── the build-up ──────────────────────────────────────────────────────────────────────────────────────

  private step(t0: number, dur: number, fn: (p: number) => void): void {
    this.steps.push({ t0, t1: t0 + dur, fn, last: -1 });
  }
  private rise(o: THREE.Object3D, t0: number, dur = 0.5): void {
    this.step(t0, dur, (p) => { o.visible = p > 0; o.scale.y = Math.max(0.0001, outBack(p, 1.1)); });
  }
  private pop(o: THREE.Object3D, t0: number, dur = 0.5, over = 1.7): void {
    const s = o.scale.clone();
    this.step(t0, dur, (p) => { o.visible = p > 0; const e = Math.max(0.0001, outBack(p, over)); o.scale.set(s.x * e, s.y * e, s.z * e); });
  }
  private drop(o: THREE.Object3D, t0: number, dur = 0.5, h = 1.6): void {
    const y = o.position.y;
    this.step(t0, dur, (p) => { o.visible = p > 0; o.position.y = y + (1 - outCubic(p)) * h; });
  }
  private flock(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, items: FlockItem[], dur: number, from: THREE.Vector3): Flock {
    const f = new Flock(geo, mat, items, dur, from);
    this.flocks.push(f);
    parent.add(f.mesh);
    return f;
  }

  // ── the sheet the model stands on ─────────────────────────────────────────────────────────────────────

  private buildSheet(): void {
    this.sheet = new THREE.ShadowMaterial({ opacity: 0.2, depthWrite: false });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), this.sheet);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.345;
    shadow.receiveShadow = true;
    this.grid = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uColor: { value: DAY.grid.clone() }, uAlpha: { value: 0.16 } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying vec3 vW;
        float line(vec2 p, float cell){ vec2 q = p / cell; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); return 1.0 - min(min(g.x, g.y), 1.0); }
        void main(){ float a = line(vW.xz, 1.0) * 0.45 + line(vW.xz, 6.0); float d = length(vW.xz - vec2(0.0, 0.6));
          gl_FragColor = vec4(uColor, min(a, 1.0) * uAlpha * smoothstep(34.0, 11.0, d)); }`,
    });
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), this.grid);
    grid.rotation.x = -Math.PI / 2;
    grid.position.y = -0.348;
    grid.renderOrder = -2;
    shadow.renderOrder = -1;
    this.ghosts.push(grid);
    this.scene.add(grid, shadow);
  }

  // ── garden ────────────────────────────────────────────────────────────────────────────────────────────

  private buildSite(): void {
    const m = this.mats, site = this.site;
    const up = new THREE.Vector3(0, 1.2, 0);

    // the base: a slab of ground with a mown lawn on it
    const lawnTex = canvasTexture(256, 256, (ctx) => {
      const r = rand(9);
      for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#a9c18e' : '#9db783'; ctx.fillRect(i * 64, 0, 64, 256); }
      for (let i = 0; i < 2600; i++) { ctx.globalAlpha = 0.05 + r() * 0.1; ctx.fillStyle = r() > 0.5 ? '#5d7a4a' : '#d5e3b9'; ctx.fillRect(r() * 256, r() * 256, 1.5, 2 + r() * 3); }
    });
    lawnTex.wrapS = lawnTex.wrapT = THREE.RepeatWrapping;
    lawnTex.repeat.set(0.25, 0.25);
    lawnTex.anisotropy = 8;
    const shape = new THREE.Shape();
    const bw = 9.5, bd0 = -6.7, bd1 = 8.1, br = 1.6;
    shape.moveTo(-bw + br, bd0); shape.lineTo(bw - br, bd0); shape.quadraticCurveTo(bw, bd0, bw, bd0 + br);
    shape.lineTo(bw, bd1 - br); shape.quadraticCurveTo(bw, bd1, bw - br, bd1);
    shape.lineTo(-bw + br, bd1); shape.quadraticCurveTo(-bw, bd1, -bw, bd1 - br);
    shape.lineTo(-bw, bd0 + br); shape.quadraticCurveTo(-bw, bd0, -bw + br, bd0);
    const baseGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: false, curveSegments: 10 });
    baseGeo.rotateX(Math.PI / 2); // the shape's y becomes z, the slab hangs down from y = 0
    const base = new THREE.Mesh(baseGeo, [new THREE.MeshStandardMaterial({ map: lawnTex, roughness: 0.95 }), std('#ece9e1', 0.9)]);
    base.receiveShadow = base.castShadow = true;
    site.add(base);
    this.step(B.plinth, 0.7, (p) => { const e = Math.max(0.0001, outBack(p, 1.2)); base.scale.set(e, 1, e); base.visible = p > 0; });

    // the plan, traced on the ground before anything stands
    const ink = new THREE.MeshBasicMaterial({ color: '#e8480c', transparent: true });
    // the outside walls and the three partitions of the ground floor along their centre lines (the first seven:
    // a wall will stand on each), then the edge of the stairs and of the tiled floor
    const lines: [number, number, number, number][] = [
      [X0, Z1 - T / 2, X1, Z1 - T / 2], [X1 - T / 2, Z1, X1 - T / 2, Z0], [X1, Z0 + T / 2, X0, Z0 + T / 2], [X0 + T / 2, Z0, X0 + T / 2, Z1],
      [1.0, Z1, 1.0, 1.7], [3.3, Z1, 3.3, 1.5], [3.3, 1.5, X1, 1.5], [STAIR.x0, STAIR.zBottom, STAIR.x0, Z0], [-0.9, Z0, -0.9, -0.5], [X0, -0.5, -0.9, -0.5],
    ];
    const plan = new THREE.Group();
    site.add(plan);
    this.ghosts.push(plan);
    lines.forEach(([ax, az, bxx, bz], i) => {
      const len = Math.hypot(bxx - ax, bz - az), wide = i < 4 ? 0.1 : 0.06, wall = i < 4 ? T : i < 7 ? TI : wide;
      const pivot = new THREE.Group();
      pivot.position.set(ax, 0, az);
      pivot.rotation.y = -Math.atan2(bz - az, bxx - ax);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.012, wide), ink);
      bar.position.x = len / 2;
      pivot.add(bar);
      plan.add(pivot);
      this.step(B.lines + i * LINE_GAP, LINE_DUR, (p) => { pivot.visible = p > 0; pivot.scale.x = Math.max(0.0001, inOut(p)); });
      // as the foundation comes up, a line that a wall will stand on spreads to the footprint of that wall
      this.step(B.found, 0.6, (p) => { pivot.scale.z = lerp(1, wall / wide, inOut(p)); });
    });
    // the plan rides up on the foundation and stays drawn on the floor; the walls then rise out of its lines,
    // and what is left of it fades into the finished floor
    this.step(B.found, 0.45, (p) => { plan.position.y = 0.012 + F0 * (p > 0 ? outBack(p, 1.1) : 0) + 0.022 * p; });
    this.step(B.walls0 + 0.25, 0.9, (p) => { ink.opacity = 1 - inOut(p); plan.visible = p < 1; });

    // path from the gate to the door
    const stones: FlockItem[] = [];
    const r = rand(4);
    for (let i = 0; i < 6; i++) {
      stones.push({
        p: new THREE.Vector3(2.15 + (r() - 0.5) * 0.12, 0.03, 7.35 - i * 0.44),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (r() - 0.5) * 0.12, 0)),
        s: new THREE.Vector3(1.15 + r() * 0.15, 0.06, 0.34), t0: B.path + i * 0.07,
      });
    }
    this.flock(site, new THREE.BoxGeometry(1, 1, 1), m.stone, stones, 0.4, up);

    // timber terrace with a pergola, on the living room side
    const tx0 = -8.05, tx1 = -4.82, tz0 = -0.4, tz1 = 3.4;
    const frame = bx(tx1 - tx0 - 0.1, 0.14, tz1 - tz0 - 0.1, m.timberDark, (tx0 + tx1) / 2, 0.07, (tz0 + tz1) / 2);
    site.add(frame);
    this.rise(frame, B.terrace, 0.3);
    const boards: FlockItem[] = [];
    const nb = 19, bwid = (tz1 - tz0) / nb;
    for (let i = 0; i < nb; i++) {
      boards.push({ p: new THREE.Vector3((tx0 + tx1) / 2, 0.17, tz0 + bwid * (i + 0.5)), q: new THREE.Quaternion(), s: new THREE.Vector3(tx1 - tx0, 0.05, bwid - 0.02), t0: B.terrace + 0.15 + i * 0.028 });
    }
    this.flock(site, new THREE.BoxGeometry(1, 1, 1), m.timber, boards, 0.4, new THREE.Vector3(0, 0.9, 0));
    const pergola = new THREE.Group();
    for (const px of [tx0 + 0.15, tx1 - 0.2]) {
      for (const pz of [tz0 + 0.15, tz1 - 0.15]) pergola.add(bx(0.12, 2.45, 0.12, m.timber, px, 0.2 + 1.225, pz));
      pergola.add(bx(0.1, 0.18, tz1 - tz0 + 0.3, m.timber, px, 2.74, (tz0 + tz1) / 2));
    }
    for (let i = 0; i < 9; i++) pergola.add(bx(tx1 - tx0 + 0.3, 0.12, 0.05, m.timber, (tx0 + tx1) / 2 - 0.02, 2.89, tz0 + 0.2 + ((tz1 - tz0 - 0.4) / 8) * i));
    fuseParts(pergola);
    site.add(pergola);
    this.rise(pergola, B.pergola, 0.55);
    const lounge: [FurnitureId, number, number, number, string, [number, number, number]?][] = [
      ['sofa-3', -7.35, 1.5, 90, '#e6dfd2', [1.9, 0.75, 0.85]], ['coffee-table', -6.2, 1.5, 90, '#b08457', [0.9, 0.38, 0.55]],
      ['plant', -7.6, -0.05, 0, '#4f7a4a'], ['plant', -5.2, 3.0, 0, '#5f8a52', [0.45, 1.0, 0.45]],
    ];
    for (const [kind, x, z, rot, color, size] of lounge) {
      const g = this.piece(kind, size ?? pieceOf(kind)!.size, color);
      g.position.set(x, 0.2, z);
      g.rotation.y = THREE.MathUtils.degToRad(rot);
      site.add(g);
      this.pop(g, B.pergola + 0.5 + Math.abs(x + 6.5) * 0.08, 0.45);
    }

    // pool, loungers and a parasol
    const px0 = 5.75, px1 = 8.75, pz0 = -2.9, pz1 = 0.7;
    const pool = new THREE.Group();
    this.water = new THREE.MeshStandardMaterial({ color: '#63c6d9', roughness: 0.05, metalness: 0.15, emissive: new THREE.Color('#25b3d0'), emissiveIntensity: 0.05 });
    const water = bx(px1 - px0, 0.06, pz1 - pz0, this.water, (px0 + px1) / 2, 0.035, (pz0 + pz1) / 2);
    water.castShadow = false;
    pool.add(water);
    const cop = 0.32;
    pool.add(bx(px1 - px0 + 2 * cop, 0.1, cop, m.stone, (px0 + px1) / 2, 0.05, pz0 - cop / 2), bx(px1 - px0 + 2 * cop, 0.1, cop, m.stone, (px0 + px1) / 2, 0.05, pz1 + cop / 2));
    pool.add(bx(cop, 0.1, pz1 - pz0, m.stone, px0 - cop / 2, 0.05, (pz0 + pz1) / 2), bx(cop, 0.1, pz1 - pz0, m.stone, px1 + cop / 2, 0.05, (pz0 + pz1) / 2));
    site.add(pool);
    this.step(B.pool, 0.6, (p) => { pool.visible = p > 0; const e = Math.max(0.0001, outBack(p, 1.3)); pool.scale.set(e, 1, e); });
    pool.position.set((px0 + px1) / 2, 0, (pz0 + pz1) / 2);
    for (const c of pool.children) { c.position.x -= (px0 + px1) / 2; c.position.z -= (pz0 + pz1) / 2; }
    const cushion = std('#f4f1ea', 0.95);
    for (const lx of [6.4, 7.7]) {
      const lounger = new THREE.Group();
      lounger.add(bx(0.66, 0.08, 1.9, m.timber, 0, 0.26, 0), bx(0.6, 0.07, 1.25, cushion, 0, 0.335, 0.3));
      const back = bx(0.6, 0.07, 0.68, cushion, 0, 0.5, -0.56);
      back.rotation.x = 0.6;
      lounger.add(back);
      for (const [ax, az] of [[-0.28, -0.8], [0.28, -0.8], [-0.28, 0.8], [0.28, 0.8]]) lounger.add(bx(0.05, 0.24, 0.05, m.timber, ax, 0.12, az));
      fuseParts(lounger);
      lounger.position.set(lx, 0, 2.35);
      lounger.rotation.y = Math.PI;
      site.add(lounger);
      this.pop(lounger, B.pool + 0.9 + (lx - 6.4) * 0.12, 0.45);
    }
    const parasol = new THREE.Group();
    parasol.add(cy(0.025, 0.025, 2.3, m.steel, 0, 1.15, 0, 10));
    const shade = new THREE.Mesh(new THREE.ConeGeometry(1.25, 0.42, 8, 1, true), new THREE.MeshStandardMaterial({ color: '#e8480c', roughness: 0.8, side: THREE.DoubleSide }));
    shade.position.y = 2.2;
    shade.castShadow = true;
    parasol.add(shade);
    parasol.position.set(7.05, 0, 3.15);
    site.add(parasol);
    this.pop(parasol, B.pool + 1.3, 0.6, 2.2);

    // picket fence along the street, open at the gate
    const pickets: FlockItem[] = [];
    const rails = new THREE.Group();
    const fz = 7.55;
    const runs: [number, number][] = [[-8.9, 1.35], [2.95, 8.9]];
    let n = 0;
    for (const [a, b] of runs) {
      const count = Math.round((b - a) / 0.17);
      for (let i = 0; i <= count; i++, n++) {
        pickets.push({ p: new THREE.Vector3(a + ((b - a) / count) * i, 0.45, fz), q: new THREE.Quaternion(), s: new THREE.Vector3(0.075, 0.82, 0.03), t0: B.fence + n * 0.008 });
      }
      rails.add(bx(b - a, 0.05, 0.035, m.ext, (a + b) / 2, 0.3, fz - 0.03), bx(b - a, 0.05, 0.035, m.ext, (a + b) / 2, 0.68, fz - 0.03));
      for (const px of [a, b]) rails.add(bx(0.11, 1.0, 0.11, m.ext, px, 0.5, fz - 0.03));
    }
    fuseParts(rails);
    site.add(rails);
    this.rise(rails, B.fence, 0.4);
    this.flock(site, new THREE.BoxGeometry(1, 1, 1), m.ext, pickets, 0.35, new THREE.Vector3(0, 0.7, 0));
    // mailbox by the gate
    const mail = new THREE.Group();
    mail.add(bx(0.07, 1.0, 0.07, m.timberDark, 0, 0.5, 0), bx(0.24, 0.2, 0.4, m.door, 0, 1.08, 0));
    mail.position.set(3.25, 0, 7.15);
    site.add(mail);
    this.pop(mail, B.lamps + 0.3, 0.45, 2.4);

    // planter under the living room window, bushes, trees
    const leafA = std('#6f9a5c', 0.9), leafB = std('#5c8a4f', 0.9), leafC = std('#86aa6c', 0.9), leafO = std('#e2863f', 0.85), bark = std('#7a5a40', 0.9), pine = std('#4d7a57', 0.9);
    const planter = new THREE.Group();
    planter.add(bx(3.0, 0.32, 0.42, m.timber, 0, 0.16, 0));
    const pr = rand(21);
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(blob(0.2 + pr() * 0.08, i * 1.7), i % 3 === 1 ? leafC : leafA);
      b.position.set(-1.25 + i * 0.42, 0.42, (pr() - 0.5) * 0.08);
      b.castShadow = b.receiveShadow = true;
      planter.add(b);
    }
    const petal = std('#ffffff', 0.7), petalO = std('#f0692b', 0.7);
    for (let i = 0; i < 26; i++) planter.add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), i % 3 ? petal : petalO).translateX(-1.4 + pr() * 2.8).translateY(0.5 + pr() * 0.14).translateZ(0.05 + pr() * 0.16));
    fuseParts(planter);
    planter.position.set(-2.3, 0, Z1 + 0.26);
    site.add(planter);
    this.pop(planter, B.bushes, 0.5);

    const bushes: [number, number, number][] = [[4.25, 4.15, 0.55], [-4.3, 4.3, 0.5], [0.2, 4.1, 0.42], [-8.5, -3.2, 0.6], [5.2, -5.4, 0.55], [-2.2, -5.2, 0.5], [8.7, 4.2, 0.5]];
    bushes.forEach(([x, z, rad], i) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(blob(rad, i * 2.3), i % 2 ? leafB : leafA).translateY(rad * 0.75), new THREE.Mesh(blob(rad * 0.7, i * 3.1 + 1), leafC).translateX(rad * 0.75).translateY(rad * 0.5).translateZ(rad * 0.2));
      g.children.forEach((c) => { c.castShadow = c.receiveShadow = true; });
      g.position.set(x, 0, z);
      site.add(g);
      this.pop(g, B.bushes + 0.1 + i * 0.07, 0.5, 2.2);
    });

    const tree = (x: number, z: number, h: number, crown: THREE.Material, crown2: THREE.Material, seed: number, at: number) => {
      const g = new THREE.Group();
      g.add(cy(h * 0.035, h * 0.05, h * 0.5, bark, 0, h * 0.25, 0, 10));
      const rr = rand(seed);
      const parts: [number, number, number, number][] = [[0, h * 0.68, 0, h * 0.3], [h * 0.17, h * 0.56, h * 0.06, h * 0.21], [-h * 0.15, h * 0.6, -h * 0.08, h * 0.2], [h * 0.03, h * 0.85, -h * 0.04, h * 0.19]];
      parts.forEach(([ox, oy, oz, rad], i) => {
        const b = new THREE.Mesh(blob(rad, seed + i * 1.9), i % 2 ? crown2 : crown);
        b.position.set(ox + (rr() - 0.5) * 0.2, oy, oz + (rr() - 0.5) * 0.2);
        b.castShadow = b.receiveShadow = true;
        g.add(b);
      });
      g.position.set(x, 0, z);
      site.add(g);
      const t: Tree = { g, build: 0, seed, applied: -1 };
      this.trees.push(t);
      this.step(at, 0.75, (p) => { t.build = p <= 0 ? 0 : Math.max(0.0001, outBack(p, 2.6)); });
    };
    tree(-7.9, -5.0, 5.3, leafA, leafB, 3, B.trees);
    tree(8.0, -5.2, 4.6, leafB, leafC, 8, B.trees + 0.22);
    tree(-8.3, 6.4, 3.3, leafO, std('#ef9a4a', 0.85), 13, B.trees + 0.44);
    tree(7.9, 6.1, 4.2, leafC, leafA, 19, B.trees + 0.66);
    for (const [x, z, h, at] of [[0.6, -5.7, 3.6, 0.3], [-4.6, -5.6, 2.9, 0.5]] as [number, number, number, number][]) {
      const g = new THREE.Group();
      g.add(cy(0.09, 0.12, h * 0.25, bark, 0, h * 0.125, 0, 8));
      for (let i = 0; i < 3; i++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(h * (0.3 - i * 0.065), h * 0.42, 9), pine);
        cone.position.y = h * (0.36 + i * 0.22);
        cone.castShadow = cone.receiveShadow = true;
        g.add(cone);
      }
      g.position.set(x, 0, z);
      site.add(g);
      const t: Tree = { g, build: 0, seed: x * 3, applied: -1 };
      this.trees.push(t);
      this.step(B.trees + at, 0.7, (p) => { t.build = p <= 0 ? 0 : Math.max(0.0001, outBack(p, 2.4)); });
    }

    // lamps along the path
    const glowTex = canvasTexture(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    });
    const bulb = new THREE.MeshStandardMaterial({ color: '#fff4dc', roughness: 0.4, emissive: new THREE.Color('#ffc57a'), emissiveIntensity: 0.15 });
    this.glows.push(bulb);
    const halo = (x: number, y: number, z: number, size: number, color: string) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      s.position.set(x, y, z);
      s.scale.setScalar(size);
      s.renderOrder = 3;
      this.halos.push(s);
      this.ghosts.push(s);
      this.scene.add(s);
    };
    [[1.2, 5.2], [3.1, 6.6]].forEach(([x, z], i) => {
      const lamp = new THREE.Group();
      lamp.add(cy(0.03, 0.04, 0.85, m.frame, 0, 0.425, 0, 10), new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), bulb).translateY(0.92));
      lamp.position.set(x, 0, z);
      site.add(lamp);
      this.pop(lamp, B.lamps + i * 0.15, 0.45, 2.4);
      halo(x, 0.92, z, 2.2, '#ffc57a');
    });
    halo(2.15, F0 + 2.2, Z1 + 0.7, 2.6, '#ffc57a');
    halo((px0 + px1) / 2, 0.3, (pz0 + pz1) / 2, 6.5, '#2fb8d6');

    // chimney smoke
    const puff = new THREE.SphereGeometry(0.2, 12, 9);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(puff, new THREE.MeshBasicMaterial({ color: '#c3c9cf', transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false;
      s.renderOrder = 3;
      this.smoke.push(s);
      this.ghosts.push(s);
      this.scene.add(s);
    }
  }

  // ── walls, floors, stairs ─────────────────────────────────────────────────────────────────────────────

  /** A window, a door or a plain opening, built around its own middle and facing +z. */
  private opening(o: Op, t: number, outside: boolean): THREE.Group {
    const m = this.mats, g = new THREE.Group();
    const { w, h } = o, type = o.type ?? 'win';
    if (type === 'open') return g;
    if (type === 'door') {
      const fw = 0.045, fd = t + 0.03;
      g.add(bx(w, fw, fd, m.trim, 0, h - fw / 2, 0), bx(fw, h - fw, fd, m.trim, -w / 2 + fw / 2, (h - fw) / 2, 0), bx(fw, h - fw, fd, m.trim, w / 2 - fw / 2, (h - fw) / 2, 0));
      const hinge = new THREE.Group();
      hinge.position.set(-w / 2 + fw, 0, 0);
      hinge.rotation.y = -1.25;
      hinge.add(bx(w - 2 * fw, h - fw - 0.02, 0.035, m.trim, (w - 2 * fw) / 2, (h - fw) / 2, 0), bx(0.1, 0.02, 0.07, m.steel, w - 2 * fw - 0.08, h * 0.48, 0));
      g.add(hinge);
      return g;
    }
    const fw = 0.06, fd = 0.1;
    g.add(bx(w, fw, fd, m.frame, 0, h - fw / 2, 0), bx(fw, h - fw, fd, m.frame, -w / 2 + fw / 2, (h - fw) / 2, 0), bx(fw, h - fw, fd, m.frame, w / 2 - fw / 2, (h - fw) / 2, 0));
    if (type === 'front') {
      g.add(bx(w - 2 * fw, h - fw, 0.05, m.door, 0, (h - fw) / 2, 0.015));
      const slit = bx(0.13, h * 0.6, 0.06, m.glass, -w * 0.2, h * 0.52, 0.015);
      slit.castShadow = false;
      g.add(slit, bx(0.03, 0.26, 0.05, m.steel, w * 0.28, h * 0.48, 0.06));
      return g;
    }
    g.add(bx(w, fw, fd, m.frame, 0, fw / 2, 0));
    const n = o.panes ?? 1;
    for (let i = 1; i < n; i++) g.add(bx(0.045, h - 2 * fw, fd * 0.7, m.frame, -w / 2 + (w / n) * i, h / 2, 0));
    const pane = bx(w - 2 * fw, h - 2 * fw, 0.016, m.glass, 0, h / 2, 0);
    pane.castShadow = false;
    g.add(pane);
    if (outside && o.sill > 0.2) g.add(bx(w + 0.16, 0.05, 0.16, m.stone, 0, -0.025, t / 2 + 0.05));
    return g;
  }

  /**
   * A wall on one floor, with its openings. `out` is the side that looks outside (null for a wall between
   * rooms); `accent` paints one face of an inside wall in the look's accent colour (+1 the +z or +x face).
   */
  private wall(parent: THREE.Group, id: string, lvl: 0 | 1, x0: number, z0: number, x1: number, z1: number, out: Out | null, ops: Op[] = [], accent: -1 | 0 | 1 = 0): void {
    const m = this.mats, H = lvl ? H1 : H0;
    const alongX = x1 - x0 > z1 - z0;
    const group = new THREE.Group(), body = new THREE.Group(), extras = new THREE.Group();
    group.position.y = lvl ? F1 : F0;
    group.add(body, extras);
    const side = (positive: boolean) => {
      const outside = alongX ? (positive ? out === 'S' : out === 'N') : (positive ? out === 'E' : out === 'W');
      return outside ? m.ext : accent === (positive ? 1 : -1) ? m.accent : m.paint;
    };
    const pos = side(true), neg = side(false), end = out ? m.ext : m.paint;
    const u0 = alongX ? x0 : z0, u1 = alongX ? x1 : z1, t = alongX ? z1 - z0 : x1 - x0, mid = alongX ? (z0 + z1) / 2 : (x0 + x1) / 2;
    const stretch = (a: number, b: number, ya: number, yb: number) => {
      if (b - a < 0.005 || yb - ya < 0.005) return;
      const top = yb > H - 0.001 ? m.cap : end;
      const mm = alongX ? [end, end, top, end, pos, neg] : [pos, neg, top, end, end, end];
      body.add(bx(alongX ? b - a : t, yb - ya, alongX ? t : b - a, mm, alongX ? (a + b) / 2 : mid, (ya + yb) / 2, alongX ? mid : (a + b) / 2));
    };
    let cur = u0;
    for (const o of [...ops].sort((p, q) => p.c - q.c)) {
      const a = o.c - o.w / 2, b = o.c + o.w / 2;
      stretch(cur, a, 0, H);
      stretch(a, b, 0, o.sill);
      stretch(a, b, o.sill + o.h, H);
      cur = b;
      const og = this.opening(o, t, !!out);
      og.position.set(alongX ? o.c : mid, o.sill, alongX ? mid : o.c);
      og.rotation.y = out === 'N' ? Math.PI : out === 'E' ? Math.PI / 2 : out === 'W' ? -Math.PI / 2 : alongX ? 0 : Math.PI / 2;
      extras.add(og);
    }
    stretch(cur, u1, 0, H);
    fuseParts(body);
    fuseParts(extras);
    glassLast(extras, m.glass);
    parent.add(group);
    this.walls.push({ id, lvl, group, extras, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, build: 0, down: 0, applied: -1 });
  }

  /** Floor boards and tiles in strips: they are laid one after the other, and turn over when the look changes. */
  private floor(parent: THREE.Group, y: number, rects: [number, number, number, number, 'wood' | 'tile'][], t0: number): void {
    const look = LOOKS[this.style];
    let n = 0;
    for (const [x0, z0, x1, z1, kind] of rects) {
      const count = Math.max(1, Math.round((x1 - x0) / 0.62)), sw = (x1 - x0) / count;
      for (let i = 0; i < count; i++, n++) {
        const a = x0 + sw * i, cx = a + sw / 2, cz = (z0 + z1) / 2;
        const tex = floorTexture(kind === 'wood' ? look.wood : look.tile)!;
        const tile = kind === 'wood' ? 2 : 1.8;
        const geo = new THREE.BoxGeometry(sw - 0.004, 0.02, z1 - z0);
        const pos = geo.attributes['position'] as THREE.BufferAttribute, nor = geo.attributes['normal'] as THREE.BufferAttribute, uv = geo.attributes['uv'] as THREE.BufferAttribute;
        for (let k = 0; k < pos.count; k++) {
          const ny = nor.getY(k);
          if (Math.abs(ny) < 0.5) continue;
          // the underside carries the same boards mirrored, so a strip that has turned over looks exactly as before
          uv.setXY(k, (cx + (ny > 0 ? pos.getX(k) : -pos.getX(k))) / tile, (cz + pos.getZ(k)) / tile);
        }
        const mat = new THREE.MeshStandardMaterial({ map: tex.texture, roughness: tex.roughness, bumpMap: tex.texture, bumpScale: 0.5 });
        if (parent === this.g1) seeThrough(mat);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(cx, y + 0.01, cz);
        mesh.receiveShadow = true;
        parent.add(mesh);
        this.strips.push({ mesh, mat, kind, sweep: (cx - X0) / (X1 - X0), style: this.style });
        this.drop(mesh, t0 + n * 0.024, 0.4, 0.9);
      }
    }
  }

  private buildGround(): void {
    const m = this.mats, g = this.g0;
    const found = bx(X1 - X0 + 0.3, F0, Z1 - Z0 + 0.3, m.concrete, 0, F0 / 2, 0);
    found.position.y = 0;
    found.geometry.translate(0, F0 / 2, 0);
    g.add(found);
    this.rise(found, B.found, 0.45);

    this.floor(g, F0, [
      [X0 + T, Z0 + T, -0.9, -0.5, 'tile'], [X0 + T, -0.5, -0.9, Z1 - T, 'wood'], [-0.9, Z0 + T, 3.3, Z1 - T, 'wood'],
      [3.3, Z0 + T, X1 - T, 1.5, 'wood'], [3.3, 1.5, X1 - T, Z1 - T, 'tile'],
    ], B.floor0);

    this.wall(g, 'g-S', 0, X0, Z1 - T, X1, Z1, 'S', [{ c: -2.3, w: 3.0, sill: 0.3, h: 2.0, panes: 3 }, { c: 2.15, w: 1.0, sill: 0, h: 2.1, type: 'front' }, { c: 4.0, w: 0.6, sill: 1.5, h: 0.6 }]);
    this.wall(g, 'g-E', 0, X1 - T, Z0 + T, X1, Z1 - T, 'E', [{ c: -1.2, w: 0.9, sill: 1.3, h: 1.2 }]);
    this.wall(g, 'g-N', 0, X0, Z0, X1, Z0 + T, 'N', [{ c: -2.9, w: 1.8, sill: 1.15, h: 0.9, panes: 2 }, { c: 1.5, w: 2.2, sill: 0.5, h: 1.7, panes: 3 }]);
    this.wall(g, 'g-W', 0, X0, Z0 + T, X0 + T, Z1 - T, 'W', [{ c: -2.0, w: 1.2, sill: 1.15, h: 0.9 }, { c: 1.7, w: 2.4, sill: 0.02, h: 2.15, panes: 2 }]);
    this.wall(g, 'g-entry', 0, 1.0 - TI / 2, 1.7, 1.0 + TI / 2, Z1 - T, null, [], -1);
    this.wall(g, 'g-wc', 0, 3.3 - TI / 2, 1.5, 3.3 + TI / 2, Z1 - T, null, [{ c: 2.5, w: 0.8, sill: 0, h: 2.05, type: 'door' }]);
    this.wall(g, 'g-wc2', 0, 3.3 + TI / 2, 1.5 - TI / 2, X1 - T, 1.5 + TI / 2, null);
    this.walls.filter((w) => w.lvl === 0).forEach((w, i) => this.step(B.walls0 + i * 0.1, 0.55, (p) => { w.build = p <= 0 ? 0 : Math.max(0.0001, outBack(p, 1.15)); }));

    // stairs: open treads on two stringers, with a handrail
    const { x0, x1, zBottom, zTop, steps } = STAIR;
    const riser = (F1 - F0) / steps, going = (zBottom - zTop) / steps, sx = (x0 + x1) / 2;
    const treads: FlockItem[] = [];
    for (let i = 0; i < steps; i++) {
      treads.push({ p: new THREE.Vector3(sx, F0 + (i + 1) * riser - 0.025, zBottom - (i + 0.5) * going), q: new THREE.Quaternion(), s: new THREE.Vector3(x1 - x0 - 0.04, 0.05, going + 0.03), t0: B.stairs + i * 0.035 });
    }
    this.flock(g, new THREE.BoxGeometry(1, 1, 1), m.timber, treads, 0.35, new THREE.Vector3(0, 0.6, 0));
    const run = Math.hypot(zBottom - zTop, F1 - F0), tilt = Math.atan2(F1 - F0, zBottom - zTop);
    const stair = new THREE.Group();
    for (const px of [x0 + 0.03, x1 - 0.03]) {
      const s = bx(0.05, 0.26, run, m.trim, px, (F0 + F1) / 2 - 0.06, (zBottom + zTop) / 2);
      s.rotation.x = tilt;
      stair.add(s);
    }
    const rail = bx(0.05, 0.05, run, m.frame, x0 + 0.03, (F0 + F1) / 2 + 0.98, (zBottom + zTop) / 2);
    rail.rotation.x = tilt;
    stair.add(rail);
    for (let i = 0; i < steps; i += 2) stair.add(bx(0.03, 0.95, 0.03, m.frame, x0 + 0.03, F0 + (i + 1) * riser + 0.47, zBottom - (i + 0.5) * going));
    fuseParts(stair);
    g.add(stair);
    this.rise(stair, B.stairs + 0.25, 0.5);

    // porch: steps, a canopy on two posts
    const porch = new THREE.Group();
    porch.add(bx(2.1, F0, 1.0, m.stone, 2.15, F0 / 2, Z1 + 0.5), bx(2.1, F0 / 2, 0.36, m.stone, 2.15, F0 / 4, Z1 + 1.18));
    porch.add(bx(2.3, 0.12, 1.25, m.slab, 2.15, F0 + 2.42, Z1 + 0.62), bx(2.3, 0.05, 1.25, m.cap, 2.15, F0 + 2.505, Z1 + 0.62));
    for (const px of [1.15, 3.15]) porch.add(bx(0.1, 2.36, 0.1, m.timber, px, F0 + 1.18, Z1 + 1.12));
    fuseParts(porch);
    g.add(porch);
    this.rise(porch, B.porch, 0.5);
    g.add(this.furn[0]);
    this.furn[0].position.y = F0 + 0.02; // on the boards, which are 2 cm thick
  }

  private buildUpper(): void {
    const m = this.mats, g = this.g1;
    const slab = new THREE.Group();
    const y = F1 - SLAB / 2;
    slab.add(bx(STAIR.x0 - X0, SLAB, Z1 - Z0, m.slab, (X0 + STAIR.x0) / 2, y, 0), bx(X1 - STAIR.x0, SLAB, Z1 - 1.0, m.slab, (STAIR.x0 + X1) / 2, y, (1.0 + Z1) / 2));
    slab.add(bx(T, SLAB, 1.0 - Z0, m.slab, X1 - T / 2, y, (Z0 + 1.0) / 2), bx(X1 - T - STAIR.x0, SLAB, T, m.slab, (STAIR.x0 + X1 - T) / 2, y, Z0 + T / 2));
    fuseParts(slab);
    g.add(slab);
    this.drop(slab, B.slab1, 0.5, 1.8);

    this.wall(g, 'u-S', 1, X0, Z1 - T, X1, Z1, 'S', [{ c: -2.3, w: 2.4, sill: 0.8, h: 1.4, panes: 3 }, { c: 2.6, w: 1.6, sill: 0.9, h: 1.2, panes: 2 }]);
    this.wall(g, 'u-E', 1, X1 - T, Z0 + T, X1, Z1 - T, 'E', [{ c: -1.5, w: 1.0, sill: 1.0, h: 1.3 }, { c: 2.3, w: 1.0, sill: 0.9, h: 1.2 }]);
    this.wall(g, 'u-N', 1, X0, Z0, X1, Z0 + T, 'N', [{ c: -3.6, w: 1.0, sill: 1.3, h: 0.7 }, { c: 0.5, w: 1.8, sill: 0.9, h: 1.2, panes: 2 }]);
    this.wall(g, 'u-W', 1, X0, Z0 + T, X0 + T, Z1 - T, 'W', [{ c: 1.8, w: 1.8, sill: 0.9, h: 1.2, panes: 2 }]);
    this.wall(g, 'u-mid', 1, X0 + T, -0.5 - TI / 2, 2.46, -0.5 + TI / 2, null, [{ c: -3.6, w: 0.8, sill: 0, h: 2.05, type: 'door' }, { c: 1.3, w: 0.8, sill: 0, h: 2.05, type: 'door' }], 1);
    this.wall(g, 'u-bath', 1, -1.4 - TI / 2, Z0 + T, -1.4 + TI / 2, -0.5 - TI / 2, null);
    this.wall(g, 'u-bed', 1, 0.3 - TI / 2, -0.5 + TI / 2, 0.3 + TI / 2, Z1 - T, null, [{ c: 0.35, w: 0.8, sill: 0, h: 2.05, type: 'door' }]);
    this.wall(g, 'u-kid', 1, 0.3 + TI / 2, 1.1 - TI / 2, X1 - T, 1.1 + TI / 2, null, [{ c: 1.5, w: 0.8, sill: 0, h: 2.05, type: 'door' }]);
    this.wall(g, 'u-hall', 1, 2.46 - TI / 2, Z0 + T, 2.46 + TI / 2, -0.5 - TI / 2, null);
    this.walls.filter((w) => w.lvl === 1).forEach((w, i) => this.step(B.walls1 + i * 0.09, 0.55, (p) => { w.build = p <= 0 ? 0 : Math.max(0.0001, outBack(p, 1.15)); }));

    // railing round the stairwell
    const rail = new THREE.Group();
    const zA = -2.3, zB = 1.0;
    for (let z = zA; z <= zB + 0.001; z += 0.3) rail.add(bx(0.03, 0.95, 0.03, m.frame, STAIR.x0, F1 + 0.475, z));
    for (let x = STAIR.x0 + 0.29; x < X1 - T; x += 0.29) rail.add(bx(0.03, 0.95, 0.03, m.frame, x, F1 + 0.475, zB));
    rail.add(bx(0.05, 0.05, zB - zA + 0.05, m.frame, STAIR.x0, F1 + 0.97, (zA + zB) / 2), bx(X1 - T - STAIR.x0, 0.05, 0.05, m.frame, (STAIR.x0 + X1 - T) / 2, F1 + 0.97, zB));
    fuseParts(rail);
    rail.position.y = F1;
    rail.children.forEach((c) => { c.position.y -= F1; });
    g.add(rail);
    this.rise(rail, B.rail, 0.45);

    this.isolate(g);
    this.floor(g, F1, [
      [X0 + T, Z0 + T, -1.4, -0.5, 'tile'], [X0 + T, -0.5, -1.4, Z1 - T, 'wood'], [-1.4, Z0 + T, STAIR.x0, Z1 - T, 'wood'], [STAIR.x0, 1.0, X1 - T, Z1 - T, 'wood'],
    ], B.floor1);
    g.add(this.furn[1]);
    this.furn[1].position.y = F1 + 0.02;
  }

  // ── roof ──────────────────────────────────────────────────────────────────────────────────────────────

  private buildRoof(): void {
    const m = this.mats, roof = this.roof;
    const len = X1 - X0 + 2 * GOVER;

    // gable walls with a round window each
    const tri = new THREE.Shape();
    tri.moveTo(Z0, 0); tri.lineTo(Z1, 0); tri.lineTo(0, RISE); tri.closePath();
    for (const east of [true, false]) {
      const gable = new THREE.Group();
      const geo = new THREE.ExtrudeGeometry(tri, { depth: T, bevelEnabled: false });
      geo.rotateY(-Math.PI / 2); // the shape's x becomes z; the wall grows towards -x
      const wallMesh = new THREE.Mesh(geo, m.ext);
      wallMesh.castShadow = wallMesh.receiveShadow = true;
      gable.add(wallMesh);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 10, 36), m.frame);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(east ? 0.01 : -T - 0.01, 0.92, 0);
      const pane = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 36), m.glass);
      pane.rotation.z = Math.PI / 2;
      pane.position.copy(ring.position);
      gable.add(ring, pane);
      gable.position.set(east ? X1 : X0 + T, EAVE, 0);
      roof.add(gable);
      this.rise(gable, B.gables + (east ? 0 : 0.1), 0.5);
    }

    // the two slopes: a deck each, then tiles
    const deck = std('#efece5', 0.85);
    for (const side of [1, -1] as const) {
      const d = bx(len, 0.09, SLOPE, deck);
      d.position.copy(onSlope(side, 0, SLOPE / 2, 0));
      d.rotation.x = side * ALPHA;
      roof.add(d);
      this.drop(d, B.deck + (side > 0 ? 0 : 0.12), 0.5, 2.4);
    }
    const rows = 13, pitch = SLOPE / rows, cols = 24, cw = len / cols;
    const tiles: FlockItem[] = [];
    const tint: THREE.Color[] = [];
    const r = rand(77), navy = new THREE.Color('#1b3550');
    for (const side of [1, -1] as const) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(side * (ALPHA - 0.075), 0, 0));
      for (let row = 0; row < rows; row++) {
        const odd = row % 2 === 1, count = odd ? cols + 1 : cols;
        for (let c = 0; c < count; c++) {
          let x = X0 - GOVER + cw * (c + 0.5), w = cw - 0.014;
          if (odd) {
            x = X0 - GOVER + cw * c;
            if (c === 0 || c === cols) { w = cw / 2 - 0.007; x += c === 0 ? cw / 4 : -cw / 4; }
          }
          tiles.push({ p: onSlope(side, x, (row + 0.5) * pitch, 0.085), q, s: new THREE.Vector3(w, 0.035, pitch + 0.06), t0: B.tiles + row * 0.055 + (c / cols) * 0.3 + r() * 0.05 });
          tint.push(navy.clone().offsetHSL((r() - 0.5) * 0.012, (r() - 0.5) * 0.06, (r() - 0.5) * 0.028));
        }
      }
    }
    const tileFlock = this.flock(roof, new THREE.BoxGeometry(1, 1, 1), std('#ffffff', 0.55, 0.05), tiles, 0.36, new THREE.Vector3(0, 1.5, 0));
    tint.forEach((c, i) => tileFlock.mesh.setColorAt(i, c));
    const ridgeGeo = new THREE.CylinderGeometry(0.13, 0.13, 1, 12);
    ridgeGeo.rotateZ(Math.PI / 2);
    const ridge: FlockItem[] = [];
    for (let c = 0; c < cols; c++) ridge.push({ p: new THREE.Vector3(X0 - GOVER + cw * (c + 0.5), RIDGE + 0.06, 0), q: new THREE.Quaternion(), s: new THREE.Vector3(cw - 0.01, 1, 1), t0: B.ridge + c * 0.016 });
    this.flock(roof, ridgeGeo, std('#14283c', 0.5), ridge, 0.3, new THREE.Vector3(0, 0.9, 0));

    // chimney with two pots
    const chimney = new THREE.Group();
    chimney.add(bx(0.72, 2.0, 0.72, m.ext, 0, 1.0, 0), bx(0.9, 0.09, 0.9, m.cap, 0, 2.045, 0));
    const pot = std('#c8552a', 0.7);
    chimney.add(cy(0.1, 0.12, 0.32, pot, -0.16, 2.25, 0, 14), cy(0.1, 0.12, 0.32, pot, 0.16, 2.25, 0, 14));
    chimney.position.set(-2.6, 6.55, -1.4);
    roof.add(chimney);
    this.rise(chimney, B.tiles + 0.5, 0.5);

    // solar panels and a roof window on the front slope
    const solarTex = canvasTexture(128, 192, (ctx) => {
      ctx.fillStyle = '#0d2036'; ctx.fillRect(0, 0, 128, 192);
      ctx.strokeStyle = '#3b5878'; ctx.lineWidth = 1.5;
      for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo((128 / 6) * i, 0); ctx.lineTo((128 / 6) * i, 192); ctx.stroke(); }
      for (let j = 1; j < 10; j++) { ctx.beginPath(); ctx.moveTo(0, (192 / 10) * j); ctx.lineTo(128, (192 / 10) * j); ctx.stroke(); }
      ctx.strokeStyle = '#c9cfd6'; ctx.lineWidth = 6; ctx.strokeRect(0, 0, 128, 192);
    });
    const cell = new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.16, metalness: 0.55 });
    const dark = std('#14283c', 0.5);
    for (let i = 0; i < 4; i++) {
      const panel = bx(1.0, 0.04, 1.62, [dark, dark, cell, dark, dark, dark]);
      panel.position.copy(onSlope(1, 0.95 + i * 1.07, 2.55, 0.17));
      panel.rotation.x = ALPHA;
      roof.add(panel);
      this.pop(panel, B.ridge + 0.1 + i * 0.07, 0.45, 1.4);
    }
    const sky = new THREE.Group();
    sky.add(bx(1.0, 0.12, 1.3, m.frame));
    const pane = bx(0.84, 0.03, 1.14, m.glass, 0, 0.06, 0);
    pane.castShadow = false;
    sky.add(pane);
    sky.position.copy(onSlope(1, -2.5, 2.7, 0.13));
    sky.rotation.x = ALPHA;
    roof.add(sky);
    this.pop(sky, B.ridge, 0.45, 1.4);
    glassLast(roof, m.glass);
    this.isolate(roof);
  }

  // ── light ─────────────────────────────────────────────────────────────────────────────────────────────

  private buildLights(): void {
    const add = (x: number, y: number, z: number, power: number, lvl: number) => {
      const light = new THREE.PointLight('#ffd3a1', 0, 9, 2);
      light.position.set(x, y, z);
      this.scene.add(light);
      this.lamps.push({ light, power, lvl });
    };
    add(-2.2, F0 + 2.2, 1.3, 16, 0);
    add(1.6, F0 + 2.2, -1.8, 14, 0);
    add(-2.0, F1 + 2.0, 1.5, 14, 1);
    add(1.6, F1 + 2.0, -1.6, 12, 1);
    add(2.15, F0 + 2.1, Z1 + 0.8, 7, -1); // under the porch
  }

  // ── furniture ─────────────────────────────────────────────────────────────────────────────────────────

  /** One catalog piece, fused into a few meshes, with materials of its own (so it can be freed and faded by itself). */
  private piece(kind: FurnitureId, size: [number, number, number], color: string, fades = false): THREE.Group {
    const g = buildFurniture(kind, size, color);
    const flat = kind === 'rug' || kind === 'rug-round' || kind === 'bath-mat';
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !flat; o.receiveShadow = true; } });
    fuseParts(g);
    const made = new Map<THREE.Material, THREE.Material>();
    const own = (m: THREE.Material) => { let c = made.get(m); if (!c) { c = withoutPictures(m.clone()); if (fades) seeThrough(c); made.set(m, c); } return c; };
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    });
    return g;
  }

  private buildSlots(): void {
    const wallOf = (id: string) => this.walls.find((w) => w.id === id)!;
    const order = SLOTS.map((def, i) => ({ i, k: def[2] + def[3] * 0.6 })).sort((a, b) => a.k - b.k);
    const rank = new Map(order.map((o, n) => [o.i, n]));
    SLOTS.forEach((def, i) => {
      const [lvl, , x, z, rot, , o] = def;
      const holder = new THREE.Group();
      holder.position.set(x, o?.y ?? 0, z);
      holder.rotation.y = THREE.MathUtils.degToRad(rot);
      holder.visible = false;
      (o?.wall ? wallOf(o.wall).extras : this.furn[lvl]).add(holder);
      const slot: Slot = { def, holder, content: null, style: null, delay: 0.1 + (rank.get(i)! / SLOTS.length) * 0.9, sweep: (x - X0) / (X1 - X0), popAt: -1, scale: -1 };
      this.slots.push(slot);
    });
  }

  private buildSlot(slot: Slot): void {
    const look = LOOKS[this.style], [, base, , , , role, o] = slot.def;
    const kind = look.swap?.[base] ?? base;
    const size = kind === base && o?.size ? o.size : pieceOf(kind)?.size ?? o?.size ?? [0.5, 0.5, 0.5];
    if (slot.content) {
      slot.holder.remove(slot.content);
      slot.content.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
      });
    }
    slot.content = this.piece(kind, size, look.c[role], slot.def[0] === 1);
    slot.holder.add(slot.content);
    slot.style = this.style;
    slot.scale = -1;
    // a piece that joins a floor already lifted away takes that floor's fade
    if (slot.def[0] === 1 && this.fades.upper < 1) { const op = this.fades.upper; this.fades.upper = -1; this.fade(this.g1, op, 'upper'); }
  }

  // ── room tags ─────────────────────────────────────────────────────────────────────────────────────────

  private buildTags(): void {
    for (const lvl of [0, 1] as const) {
      for (const room of HOUSE_ROOMS[lvl ? 'upper' : 'ground']) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'h3-tag';
        el.innerHTML = `<i></i>${room.name}<em>${room.area} m²</em>`;
        el.setAttribute('aria-label', `Look closer at the ${room.name.toLowerCase()}`);
        el.tabIndex = -1;
        const at = new THREE.Vector3(room.at[0], (lvl ? F1 : F0) + 1.5, room.at[1]);
        el.addEventListener('click', () => {
          this.attract = false;
          const same = this.focus && this.focus.distanceTo(at) < 0.01;
          this.focus = same ? null : at.clone().setY(at.y - 0.9);
          this.zoom = same ? 1 : 0.52;
          this.idleUntil = this.time + 6;
          this.aim();
        });
        this.labels.appendChild(el);
        this.tags.push({ el, lvl, at, shown: false });
      }
    }
  }

  // ── view ──────────────────────────────────────────────────────────────────────────────────────────────

  /** Where the camera wants to be for what is shown. */
  private aim(): void {
    const inside = this.level !== 'exterior';
    if (this.focus) this.gTarget.copy(this.focus);
    else this.gTarget.set(inside ? 0 : -0.2, this.level === 'upper' ? F1 + 0.6 : this.level === 'ground' ? F0 + 0.6 : 2.5, inside ? 0 : 0.5);
    this.gPitch = inside ? 0.86 : 0.42;
  }

  private place(): void {
    const build = this.reduced ? 1 : inOut(clamp01(this.bt / (B.end - 0.3)));
    const inside = this.level !== 'exterior';
    // the build-up is watched from close by, swinging round; the view pulls back as the garden comes in
    // while the plan is traced, look down on the ground from a little further so the whole plan is in frame
    const tr = this.reduced || inside ? 0 : 1 - smooth(BUILD_AT - 0.3, BUILD_AT + 0.9, this.bt);
    const d = this.dist * lerp(0.74, 1, build) * (1 + tr * 0.1), yaw = this.yaw - (1 - build) * 1.5, pitch = this.pitch + (1 - build) * 0.2 + tr * 0.3;
    const drop = (1 - build) * (inside ? 0 : 0.9) + tr * 1.2;
    const cp = Math.cos(pitch);
    this.camera.position.set(this.target.x + Math.sin(yaw) * cp * d, this.target.y + Math.sin(pitch) * d - drop, this.target.z + Math.cos(yaw) * cp * d);
    this.camera.lookAt(this.target.x, this.target.y - drop, this.target.z);
  }

  private onDown = (e: PointerEvent) => {
    this.attract = false;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.renderer.domElement.style.cursor = 'grabbing';
    this.pinch = 0;
  };
  private onMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    if (this.pointers.size === 1) {
      this.gYaw -= (e.clientX - p.x) * 0.008;
      this.gPitch = THREE.MathUtils.clamp(this.gPitch + (e.clientY - p.y) * 0.005, 0.1, 1.35);
    }
    p.x = e.clientX; p.y = e.clientY;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()], gap = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch) this.zoom = THREE.MathUtils.clamp((this.zoom * this.pinch) / gap, 0.45, 1.3);
      this.pinch = gap;
    }
    this.idleUntil = this.time + 4;
  };
  private onUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    this.pinch = 0;
    if (!this.pointers.size) this.renderer.domElement.style.cursor = 'grab';
  };
  private onDouble = () => {
    this.focus = null;
    this.zoom = 1;
    this.aim();
  };

  // ── the frame ─────────────────────────────────────────────────────────────────────────────────────────

  private tick = (now: number) => {
    if (this.disposed || !this.ready || !this.onScreen || document.hidden) { this.last = 0; return; }
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
    const spent = this.last ? now - this.last : 0;
    this.last = now;
    if (!this.paused) this.advance(dt, true);
    this.draw();
    this.watch(spent);
  };

  /** Moves everything on by `dt` seconds. */
  private advance(dt: number, live: boolean): void {
    this.time += dt;
    let moved = false;

    // the build-up
    if (this.bt < B.end || this.steps[0].last < 0) {
      if (!this.hold && (this.seen || !live)) this.bt = Math.min(B.end, this.bt + dt);
      moved = true;
    }
    for (const s of this.steps) {
      const p = clamp01((this.bt - s.t0) / (s.t1 - s.t0));
      if (p !== s.last) { s.last = p; s.fn(p); moved = true; }
    }
    for (const f of this.flocks) if (f.set(this.bt)) moved = true;
    const built = this.bt >= B.end;

    // lids: the roof, then the first floor
    const to = (v: number, goal: number, rate: number) => (v < goal ? Math.min(goal, v + dt * rate) : Math.max(goal, v - dt * rate));
    const roofK = to(this.roofK, built && this.level !== 'exterior' ? 1 : 0, 1.15);
    const upperK = to(this.upperK, built && this.level === 'ground' ? 1 : 0, 1.15);
    if (roofK !== this.roofK || upperK !== this.upperK) moved = true;
    this.roofK = roofK; this.upperK = upperK;
    this.roof.position.y = inOut(roofK) * 3.4 + inOut(upperK) * 2.6;
    this.g1.position.y = inOut(upperK) * 2.6;
    this.fade(this.roof, 1 - smooth(0.25, 0.92, roofK), 'roof');
    this.fade(this.g1, 1 - smooth(0.25, 0.92, upperK), 'upper');

    // furnishing a floor when it opens
    const open = [this.level === 'ground', this.level !== 'exterior'], shut = [upperK <= 0.02, roofK <= 0.02];
    for (const lvl of [0, 1]) {
      if (built && open[lvl]) this.furnT[lvl] = Math.min(3, this.furnT[lvl] + dt);
      else if (shut[lvl]) this.furnT[lvl] = 0;
      this.furn[lvl].visible = this.priming || this.furnT[lvl] > 0;
    }

    // a new look sweeps across the house
    if (this.waveT >= 0) { this.wave(dt); moved = true; }
    let made = 0;
    for (const s of this.slots) {
      if (!s.content) continue;
      const always = !!s.def[6]?.always;
      let k = always ? smooth(0, 0.4, this.bt - (s.def[0] ? B.walls1 : B.walls0) - 0.9) : clamp01((this.furnT[s.def[0]] - s.delay) / 0.45);
      k = this.priming ? 1 : k <= 0 ? 0 : always ? k : outBack(k, 1.9);
      if (this.waveT >= 0) {
        const at = this.waveT - (0.05 + s.sweep * 0.7);
        if (s.style !== this.style) {
          if (at >= 0.16) { k = 0; if (made < 3) { this.buildSlot(s); s.popAt = Math.max(this.waveT, 0.05 + s.sweep * 0.7 + 0.42); made++; } }
          else if (at > 0) k *= 1 - inCubic(at / 0.16);
        } else if (s.popAt >= 0) k *= this.waveT < s.popAt ? 0 : outBack(clamp01((this.waveT - s.popAt) / 0.4), 1.9);
      }
      if (k !== s.scale) { s.scale = k; s.holder.visible = k > 0.001; s.holder.scale.setScalar(Math.max(0.001, k)); moved = true; }
    }

    // walls between the viewer and the rooms step down
    const active = !built || this.level === 'exterior' ? -1 : this.level === 'upper' ? 1 : 0;
    const lidOpen = active === 1 ? roofK > 0.45 : upperK > 0.45;
    const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
    for (const w of this.walls) {
      const side = w.cx * sx + w.cz * sz; // how far the wall stands towards the viewer
      const want = w.lvl === active && lidOpen && this.pitch < 1.2 && side > (w.down > 0.5 ? 0.35 : 0.9) ? 1 : 0;
      w.down = to(w.down, want, 3.2);
      const sy = w.build * lerp(1, 0.035, inOut(w.down));
      if (sy !== w.applied) {
        w.applied = sy;
        w.group.visible = sy > 0;
        w.group.scale.y = Math.max(0.0001, sy);
        w.extras.visible = w.down < 0.5;
        moved = true;
      }
    }

    // trees crouch while a floor is open, so they never stand in the way; a breath of wind otherwise
    this.treeK = to(this.treeK, active >= 0 ? 1 : 0, 1.6);
    for (const t of this.trees) {
      const s = t.build * lerp(1, 0.4, inOut(this.treeK));
      if (s !== t.applied) { t.applied = s; t.g.visible = s > 0; t.g.scale.setScalar(Math.max(0.0001, s)); moved = true; }
      if (!this.reduced) t.g.rotation.z = Math.sin(this.time * 0.9 + t.seed) * 0.012;
    }

    // day and night
    const nightK = to(this.nightK, this.night ? 1 : 0, 0.9);
    if (nightK !== this.nightK || this.sent === '') { this.nightK = nightK; this.light(); }
    // lamps indoors burn only while their floor lies open: under a closed roof they lit the edges of the tiles from below
    for (const l of this.lamps) l.light.intensity = l.power * inOut(this.nightK) * (l.lvl === 1 ? this.fades.upper * inOut(roofK) : l.lvl === 0 ? inOut(upperK) : 1);

    this.puff(built);
    this.orbit(dt, built);
    if (moved) this.shadowDirty = true;
    if (live) this.tour(dt, built);
    this.report();
  }

  /** Takes a new look across the house: floors turn over strip by strip, walls change colour, furniture is swapped. */
  private wave(dt: number): void {
    this.waveT += dt;
    const look = LOOKS[this.style], t = this.waveT;
    const k = inOut(clamp01(t / 0.9));
    const wall = new THREE.Color(look.wall), accent = new THREE.Color(look.accent);
    for (const p of this.paints) p.color.copy(this.paintFrom[0]).lerp(wall, k);
    for (const a of this.accents) a.color.copy(this.paintFrom[1]).lerp(accent, k);
    for (const s of this.strips) {
      const p = clamp01((t - s.sweep * 0.7) / 0.5);
      if (s.style !== this.style && p >= 0.5) {
        const tex = floorTexture(s.kind === 'wood' ? look.wood : look.tile)!;
        s.mat.map = s.mat.bumpMap = tex.texture;
        s.mat.roughness = tex.roughness;
        s.style = this.style;
      }
      s.mesh.rotation.z = p >= 1 || (p <= 0 && s.style === this.style) ? 0 : Math.PI * inOut(p);
    }
    if (t > 2.1 && this.slots.every((s) => !s.content || s.style === this.style)) {
      this.waveT = -1;
      for (const s of this.slots) s.popAt = -1;
      for (const s of this.strips) s.mesh.rotation.z = 0;
    }
  }

  /** Fades a part of the house out (and back) as it is lifted away. */
  private fade(root: THREE.Object3D, op: number, key: 'roof' | 'upper'): void {
    if (Math.abs(op - this.fades[key]) < 0.002) return;
    this.fades[key] = op;
    root.visible = op > 0.01;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.userData['cast'] === undefined) mesh.userData['cast'] = mesh.castShadow;
      mesh.castShadow = mesh.userData['cast'] && op > 0.6;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.opacity = (m.userData['solid'] ?? 1) * op;
    });
  }

  private light(): void {
    const k = inOut(this.nightK);
    (this.scene.background as THREE.Color).copy(DAY.bg).lerp(NIGHT.bg, k);
    this.sun.color.copy(DAY.sun).lerp(NIGHT.sun, k);
    this.sun.intensity = lerp(2.3, 0.42, k);
    this.hemi.color.copy(DAY.hemi).lerp(NIGHT.hemi, k);
    this.hemi.intensity = lerp(0.95, 0.3, k);
    this.scene.environmentIntensity = lerp(0.45, 0.16, k);
    (this.grid.uniforms['uColor'].value as THREE.Color).copy(DAY.grid).lerp(NIGHT.grid, k);
    this.grid.uniforms['uAlpha'].value = lerp(0.16, 0.13, k);
    this.sheet.opacity = lerp(0.2, 0.38, k);
    for (const g of this.glasses) g.emissiveIntensity = k * 3.4;
    for (const g of this.glows) g.emissiveIntensity = lerp(0.15, 3.2, k);
    this.water.emissiveIntensity = lerp(0.05, 1.1, k);
    for (const h of this.halos) (h.material as THREE.SpriteMaterial).opacity = k * 0.55;
  }

  private puff(built: boolean): void {
    const on = built && this.roofK < 0.05 && !this.reduced;
    this.smoke.forEach((s, i) => {
      s.visible = on;
      if (!on) return;
      const t = (this.time * 0.22 + i / this.smoke.length) % 1;
      s.position.set(-2.6 + t * 0.9 + Math.sin(t * 5 + i) * 0.12, 9.0 + t * 2.1, -1.4 + Math.cos(t * 4 + i * 2) * 0.1);
      s.scale.setScalar(0.5 + t * 1.7);
      (s.material as THREE.MeshBasicMaterial).opacity = Math.sin(Math.PI * t) * lerp(0.7, 0.3, this.nightK);
    });
  }

  private orbit(dt: number, built: boolean): void {
    if (built && !this.reduced && !this.pointers.size && this.time > this.idleUntil) this.gYaw += dt * (this.focus ? 0.05 : 0.11);
    const k = 1 - Math.exp(-dt * 6);
    this.yaw += (this.gYaw - this.yaw) * k;
    this.pitch += (this.gPitch - this.pitch) * k;
    this.target.lerp(this.gTarget, 1 - Math.exp(-dt * 4));
    const want = this.fit * (this.level === 'exterior' ? 1 : 0.66) * this.zoom;
    this.dist += (want - this.dist) * (1 - Math.exp(-dt * 4));
    this.place();
    this.tag();
  }

  /** Room names float over the floor that is open. */
  private tag(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight, v = new THREE.Vector3();
    for (const t of this.tags) {
      const on = (t.lvl === 1 ? this.level === 'upper' && this.roofK > 0.9 : this.level === 'ground' && this.upperK > 0.9) && this.furnT[t.lvl] > 0.5;
      if (on !== t.shown) { t.shown = on; t.el.classList.toggle('on', on); t.el.tabIndex = on ? 0 : -1; }
      if (!on) continue;
      v.copy(t.at).project(this.camera);
      t.el.style.transform = `translate(-50%,-50%) translate(${((v.x * 0.5 + 0.5) * w).toFixed(1)}px,${((-v.y * 0.5 + 0.5) * h).toFixed(1)}px)`;
    }
  }

  /** Until the visitor touches anything, the house shows by itself what it can do. */
  private tour(dt: number, built: boolean): void {
    if (!this.attract || !built) return;
    this.attractT += dt;
    const styles = HOUSE_STYLES.map((s) => s.id);
    const acts: [number, () => void][] = [
      [2.8, () => this.setLevel('upper', false)],
      [8.4, () => this.setLevel('ground', false)],
      [13.2, () => this.setStyle(styles[(styles.indexOf(this.style) + 1) % styles.length], false)],
      [18.6, () => this.setLevel('exterior', false)],
      [21.2, () => this.setNight(true, false)],
      [27.5, () => this.setNight(false, false)],
      [30, () => { this.attractT = 0; this.attractStep = 0; }],
    ];
    while (this.attractStep < acts.length && this.attractT >= acts[this.attractStep][0]) acts[this.attractStep++][1]();
  }

  private report(): void {
    if (!this.opts.onChange || !this.ready) return;
    const s = this.state, key = `${s.level}|${s.style}|${s.night}|${s.built}|${s.phase}|${s.progress}`;
    if (key === this.sent) return;
    this.sent = key;
    this.opts.onChange(s);
  }

  // ── picture ───────────────────────────────────────────────────────────────────────────────────────────

  private pixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, this.quality === 2 ? 1.25 : PHONE ? 1.75 : 2);
  }

  private ensureComposer(): void {
    if (this.composer) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const ext = this.renderer.extensions;
    const float = ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float');
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: float ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: 4 });
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    if (this.quality === 0) try {
      const ao = new GTAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.5, thickness: 1.5, scale: 1.15, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      ao.blendIntensity = 0.85;
      ao.setSceneClipBox(new THREE.Box3(new THREE.Vector3(-11, -0.5, -8.5), new THREE.Vector3(11, 14, 10)));
      // lines, glows and smoke are not solid: the contact shading must not see them
      const shade = ao.render.bind(ao);
      ao.render = (...args: Parameters<GTAOPass['render']>) => {
        const hidden = this.ghosts.filter((g) => g.visible);
        for (const g of hidden) g.visible = false;
        shade(...args);
        for (const g of hidden) g.visible = true;
      };
      composer.addPass(ao);
    } catch { /* no contact shading on this GPU */ }
    composer.addPass(new OutputPass());
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(w, h);
    this.composer = composer;
  }

  private draw(): void {
    if (this.shadowDirty) { this.renderer.shadowMap.needsUpdate = true; this.shadowDirty = false; }
    this.ensureComposer();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Slow frames: first drop the contact shading, then draw fewer pixels. */
  private watch(ms: number): void {
    if (!ms || this.quality === 2 || this.paused) return;
    this.pace.n++;
    this.pace.sum += ms;
    if (this.pace.n < 90) return;
    const mean = this.pace.sum / this.pace.n;
    this.pace = { n: 0, sum: 0 };
    if (mean < 30) return;
    this.quality = (this.quality + 1) as 1 | 2;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.sun.shadow.mapSize.setScalar(2048);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.composer?.dispose();
    this.composer = null;
    this.shadowDirty = true;
    this.resize();
  }

  private resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // far enough to hold the whole garden, however narrow the frame
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const first = this.fit === this.dist;
    this.fit = Math.max(8.6 / tan, 11.4 / (tan * this.camera.aspect));
    if (first) this.dist = this.fit;
    this.last = 0;
  }
}
