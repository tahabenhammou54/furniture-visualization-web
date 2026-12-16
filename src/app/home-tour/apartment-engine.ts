import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { floorTexture } from './floor-materials';
import { ApartmentDesign, ApartmentSpec, AptDetected, AptFurniture, AptOpening, AptRoom, AptWall, FloorId, FurnitureId, FurnitureModel } from '../models/apartment.model';
import { buildFurniture } from './apartment-fixtures';
import { familyOf, pieceOf } from './apartment-catalog';
import { buildModel } from './furniture-model';
import { loadVisitor, simpleVisitor, STRIDE, Visitor } from './apartment-visitor';

/**
 * Renders an ApartmentSpec with three.js and lets the user redesign it.
 *
 * The spec (rooms, walls, openings) is fixed; the design on top of it (furniture + each room's paint and
 * floor) is editable, with undo/redo. Everything is derived from spec + design, no randomness.
 * Views:
 *  - dollhouse: orbit from above; outside walls facing the camera hide, walls can be cut low
 *  - plan: straight down, walls cut low, room labels (optionally the uploaded plan laid over the floor)
 *  - room: first person at eye height; drag to look, WASD / arrows to walk, click the floor to walk there
 */
export type AptView = 'dollhouse' | 'plan' | 'room';
export type TimeOfDay = 'day' | 'golden';

export interface EngineOptions {
  ambientOcclusion?: boolean;
  /**
   * Where the picture quality starts: 0 = everything, 1 = no contact shading and lighter shadows, 2 = also fewer
   * pixels. Left out, phones start at 1 and the rest at 0. It steps down by itself when frames come slowly.
   */
  quality?: 0 | 1 | 2;
  onRoomClick?: (roomId: string) => void;
  onRoomChange?: (roomId: string | null) => void;
  onSelect?: (piece: AptFurniture | null) => void;
  /** A piece was clicked while not editing (e.g. to open the editor on it). */
  onPieceClick?: (pieceId: string) => void;
  onChange?: (design: ApartmentDesign) => void;
  onMessage?: (text: string) => void;
}

interface RoomFinish { wallColor: string; floor: FloorId; floorColor: string }
interface Snapshot { furniture: AptFurniture[]; finishes: [string, RoomFinish][]; style?: { preset: string; palette: string } }
interface Box2 { x0: number; z0: number; x1: number; z1: number }
interface PlaceOptions { size?: [number, number, number]; color?: string; yaw?: number; y?: number; near?: [number, number]; room?: string; model?: string; name?: string }
/** A floor-standing piece someone walks around: its centre, the cos / sin of its turn, half width and depth, and how high it stands. */
interface Obstacle { id: string; x: number; z: number; c: number; s: number; hw: number; hd: number; top: number }

const WALL_TOP = '#4b4944';
const OUTSIDE_FACE = '#e7e3da';
const CUT_HEIGHT = 1.15;
const EYE = 1.6;
/** How close a walker's centre comes to furniture (m). */
const BODY = 0.2;
/** Seats slide under tables: these pairs may overlap. */
const SEATS = new Set<FurnitureId>(['chair', 'stool', 'bench', 'ottoman']);
const TABLES = new Set<FurnitureId>(['dining-table', 'round-table', 'desk', 'kitchen-island', 'coffee-table', 'kitchen-counter']);
const SKY: Record<TimeOfDay, { bg: string; sun: number; sunI: number; hemiI: number; hemi: number; dir: [number, number, number] }> = {
  day: { bg: '#efede6', sun: 0xfff1e0, sunI: 2.0, hemiI: 1.0, hemi: 0xfffaf2, dir: [0.35, 1.0, 0.25] },
  golden: { bg: '#f2e8d9', sun: 0xffc994, sunI: 2.3, hemiI: 0.8, hemi: 0xfff1e2, dir: [0.95, 0.38, 0.3] },
};

/** A phone: a finger is the main pointer and the screen is small. */
const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  && Math.min(window.screen?.width ?? 9999, window.screen?.height ?? 9999) < 820;
/** Shadow map size for each quality level. */
const SHADOW_MAP = [4096, 2048, 1024] as const;

export class ApartmentEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer | null = null;
  private shell = new THREE.Group();          // floors, walls, ceilings: rebuilt when a finish changes
  private ceilingGroup = new THREE.Group();
  private furnitureGroup = new THREE.Group();
  private floorMeshes: THREE.Mesh[] = [];
  private solidMeshes: THREE.Mesh[] = [];
  private wallMeshes: { mesh: THREE.Object3D; outward: THREE.Vector3 | null; center: THREE.Vector3 }[] = [];
  private doorLeaves: THREE.Object3D[] = [];
  private overlay: THREE.Mesh | null = null;
  private builtCut = false;
  private matCache = new Map<string, THREE.Material>();
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private resizeObs: ResizeObserver;
  private labels: HTMLDivElement;
  private anim: { from: [THREE.Vector3, THREE.Vector3]; to: [THREE.Vector3, THREE.Vector3]; t0: number; dur: number } | null = null;
  private disposed = false;
  private lastT = performance.now();
  /** Picture quality in use (see EngineOptions.quality) and the frame times it is judged by. */
  private quality: 0 | 1 | 2 = 0;
  private pace = { n: 0, slow: 0, sum: 0, skip: 1500 };

  // design state
  private furniture: AptFurniture[];
  private finishes = new Map<string, RoomFinish>();
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private selectedId: string | null = null;
  private selBox = new THREE.BoxHelper(new THREE.Object3D(), 0x174d3c);
  private nextId = 1;

  // interaction
  private down: { x: number; y: number; lx: number; ly: number; moved: boolean } | null = null;
  private drag: { id: string; dx: number; dz: number; start: [number, number]; yaw0: number; valid: boolean; why: string } | null = null;
  // uploaded artwork (key → data URL), the style last applied, comparison leader, visitor avatar
  private art = new Map<string, string>();
  private artTex = new Map<string, THREE.Texture>();
  private styleRef: { preset: string; palette: string } | undefined;
  private leader: ApartmentEngine | null = null;
  private avatar: Visitor | null = null;
  private av = { x: 0, z: 0, yaw: 0, phase: 0, swing: 0, gait: 0, dist: 2, path: [] as [number, number][] };
  /** First person: the way to the spot that was tapped, and the pace along it. */
  private fpPath: [number, number][] = [];
  private fpSpeed = 0;
  /** Recipes for pieces read off the user's photos (see AptFurniture.model). */
  private models: Record<string, FurnitureModel>;
  private tick = 0;
  private doorZones: { x: number; z: number; ax: number; az: number; half: number }[] | null = null;
  private obsTick = -1;
  private obs: Obstacle[] = [];
  avatarOn = false;
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private cut = false;

  view: AptView = 'dollhouse';
  activeRoom: string | null = null;
  editing = false;
  lowWalls = false;
  time: TimeOfDay = 'day';

  constructor(private container: HTMLElement, private spec: ApartmentSpec, private options: EngineOptions = {}, design?: ApartmentDesign | null) {
    this.models = spec.models ?? {};
    this.furniture = structuredClone(design?.furniture ?? spec.furniture);
    for (const r of spec.rooms) {
      const d = design?.rooms?.find((x) => x.id === r.id);
      this.finishes.set(r.id, { wallColor: d?.wallColor ?? r.wallColor, floor: d?.floor ?? r.floor, floorColor: d?.floorColor ?? r.floorColor });
    }
    this.time = design?.time ?? 'day';
    for (const [k, v] of Object.entries(design?.art ?? {})) this.art.set(k, v);
    this.styleRef = design?.style;

    this.quality = options.quality ?? (PHONE ? 1 : 0);
    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.style.outline = 'none';

    this.labels = document.createElement('div');
    Object.assign(this.labels.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden' });
    container.appendChild(this.labels);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(45, container.clientWidth / Math.max(1, container.clientHeight), 0.05, 200);
    this.camera.rotation.order = 'YXZ';
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    this.selBox.visible = false;
    (this.selBox.material as THREE.LineBasicMaterial).depthTest = false;
    this.selBox.renderOrder = 5;
    this.scene.add(this.shell, this.furnitureGroup, this.selBox);
    this.buildShell();
    this.buildAllFurniture();
    this.buildLights();
    this.buildLabels();
    this.setView('dollhouse', true);

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ─────────────────────────────────────────────────────────
  // Shell: floors, walls, openings, ceilings
  // ─────────────────────────────────────────────────────────

  private buildShell(): void {
    this.shell.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.shell.clear();
    this.floorMeshes = [];
    this.solidMeshes = [];
    this.wallMeshes = [];
    this.doorLeaves = [];
    const H = this.spec.wallHeight;
    const Hc = this.wallTop();
    this.builtCut = this.cut;
    for (const room of this.spec.rooms) this.buildFloor(room);

    const solidMat = this.cached('solid', () => this.clip(new THREE.MeshStandardMaterial({ color: '#d9d5cc', roughness: 0.9 })));
    const topMat = this.cached('wall-top', () => this.clip(new THREE.MeshStandardMaterial({ color: WALL_TOP, roughness: 0.9 })));
    for (const [x0, z0, x1, z1] of this.spec.solids) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, Hc, z1 - z0), [solidMat, solidMat, topMat, solidMat, solidMat, solidMat]);
      m.position.set((x0 + x1) / 2, Hc / 2, (z0 + z1) / 2);
      m.castShadow = m.receiveShadow = true;
      this.shell.add(m);
      this.solidMeshes.push(m);
    }
    const byWall = new Map<string, AptOpening[]>();
    for (const o of this.spec.openings) byWall.set(o.wall, [...(byWall.get(o.wall) ?? []), o]);
    for (const w of this.spec.walls) this.buildWall(w, (byWall.get(w.id) ?? []).sort((a, b) => a.t - b.t));

    this.ceilingGroup = new THREE.Group();
    const ceilMat = this.cached('ceiling', () => new THREE.MeshStandardMaterial({ color: '#f7f6f2', roughness: 0.95, side: THREE.BackSide }));
    for (const room of this.spec.rooms) {
      for (const [x0, z0, x1, z1] of room.rects) {
        const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), ceilMat);
        c.rotation.x = -Math.PI / 2;
        c.position.set((x0 + x1) / 2, H, (z0 + z1) / 2);
        this.ceilingGroup.add(c);
      }
    }
    this.ceilingGroup.visible = this.view === 'room';
    this.shell.add(this.ceilingGroup);
  }

  /** Height the walls are built to: full, or cut low for the plan and low-wall views. */
  private wallTop(): number {
    return this.cut ? Math.min(CUT_HEIGHT, this.spec.wallHeight) : this.spec.wallHeight;
  }

  private buildFloor(room: AptRoom): void {
    const fin = this.finishes.get(room.id)!;
    const tex = floorTexture(fin.floor);
    for (const [x0, z0, x1, z1] of room.rects) {
      const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
      let mat: THREE.Material;
      if (tex) {
        // world-space UVs so the pattern runs on across the room's rectangles
        const uv = geo.attributes['uv'] as THREE.BufferAttribute;
        const pos = geo.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + (x0 + x1) / 2) / tex.tileM, (-pos.getY(i) + (z0 + z1) / 2) / tex.tileM);
        mat = this.cached(`floor:${fin.floor}`, () => new THREE.MeshStandardMaterial({ map: tex.texture, roughness: tex.roughness }));
      } else {
        mat = this.cached(`floorc:${fin.floorColor}`, () => new THREE.MeshStandardMaterial({ color: fin.floorColor, roughness: 0.6 }));
      }
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
      m.receiveShadow = true;
      m.userData['room'] = room.id;
      this.shell.add(m);
      this.floorMeshes.push(m);
    }
  }

  private wallMat(hex: string): THREE.Material {
    return this.cached(`wall:${hex}`, () => this.clip(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.92 })));
  }

  private buildWall(w: AptWall, openings: AptOpening[]): void {
    const H = this.wallTop();
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const dir = new THREE.Vector3((w.b[0] - w.a[0]) / len, 0, (w.b[1] - w.a[1]) / len);
    const normal = new THREE.Vector3(dir.z, 0, dir.x); // X-running → +Z, Z-running → +X
    const T = w.thickness;
    // across the wall (v along normal): interior walls are centred, exterior walls grow outwards
    const v0 = w.rooms[0] === null ? -T : w.rooms[1] === null ? 0 : -T / 2;
    const v1 = v0 + T;
    const roomColor = (id: string | null) => (id ? this.finishes.get(id)?.wallColor ?? '#f4f1ea' : OUTSIDE_FACE);
    const negMat = this.wallMat(roomColor(w.rooms[0]));
    const posMat = this.wallMat(roomColor(w.rooms[1]));
    const topMat = this.cached('wall-top', () => this.clip(new THREE.MeshStandardMaterial({ color: WALL_TOP, roughness: 0.9 })));
    const endMat = this.wallMat('#efece6');

    const group = new THREE.Group();
    group.userData['outsidePos'] = w.rooms[1] === null;
    // local frame: x along the wall from a, z along the normal → BoxGeometry's +z face looks at rooms[1]
    const piece = (u0: number, u1: number, y0: number, y1: number) => {
      y0 = Math.min(y0, H); y1 = Math.min(y1, H);
      if (u1 - u0 < 0.005 || y1 - y0 < 0.005) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(u1 - u0, y1 - y0, v1 - v0), [endMat, endMat, topMat, topMat, posMat, negMat]);
      m.position.set((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    };
    let u = -w.extend[0];
    for (const o of openings) {
      const s = o.t - o.width / 2, e = o.t + o.width / 2;
      piece(u, s, 0, H);
      if (o.sill > 0) piece(s, e, 0, o.sill);
      piece(s, e, Math.min(H, o.sill + o.height), H);
      // cut walls: openings are cut too, and windows that start above the cut are just wall
      if (o.sill < H - 0.08) this.buildOpening(group, { ...o, height: Math.min(o.height, H - o.sill) }, v0, v1, o.sill + o.height > H);
      u = e;
    }
    piece(u, len + w.extend[1], 0, H);

    // local → world: x → dir, z → normal. For Z-running walls that basis is mirrored (negative scale);
    // three.js flips the face winding of mirrored objects itself.
    const m4 = new THREE.Matrix4().makeBasis(dir, new THREE.Vector3(0, 1, 0), normal);
    m4.setPosition(w.a[0], 0, w.a[1]);
    group.applyMatrix4(m4);
    this.shell.add(group);

    const outward = w.exterior ? normal.clone().multiplyScalar(w.rooms[0] === null ? -1 : 1) : null;
    this.wallMeshes.push({ mesh: group, outward, center: new THREE.Vector3((w.a[0] + w.b[0]) / 2, H / 2, (w.a[1] + w.b[1]) / 2) });
  }

  /** Door leaf / glass / frames inside an opening, in the wall's local frame. */
  private buildOpening(group: THREE.Group, o: AptOpening, v0: number, v1: number, cut = false): void {
    const s = o.t - o.width / 2, e = o.t + o.width / 2;
    const frameMat = this.cached('frame', () => this.clip(new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.5 })));
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y + h / 2, z);
      mesh.castShadow = true;
      group.add(mesh);
    };
    const vm = (v0 + v1) / 2, T = v1 - v0;
    const f = 0.045;
    if (o.type === 'window') {
      const glass = this.cached('glass', () => this.clip(new THREE.MeshPhysicalMaterial({ color: '#cfe3ea', roughness: 0.04, transmission: 0.92, transparent: true, opacity: 0.28 })));
      const dark = this.cached('winframe', () => this.clip(new THREE.MeshStandardMaterial({ color: '#3a3b3c', roughness: 0.45, metalness: 0.4 })));
      add(o.width, 0.02, T + 0.04, o.t, o.sill - 0.02, vm, frameMat);
      add(o.width, o.height, 0.012, o.t, o.sill, vm, glass);
      add(f, o.height, 0.06, s + f / 2, o.sill, vm, dark);
      add(f, o.height, 0.06, e - f / 2, o.sill, vm, dark);
      if (!cut) add(o.width, f, 0.06, o.t, o.sill + o.height - f, vm, dark);
      add(o.width, f, 0.06, o.t, o.sill, vm, dark);
      const mullions = Math.max(0, Math.round(o.width / 1.1) - 1);
      for (let i = 1; i <= mullions; i++) add(0.035, o.height, 0.05, s + (o.width / (mullions + 1)) * i, o.sill, vm, dark);
      return;
    }
    const post = o.height + (cut ? 0 : 0.05), top = cut ? 0 : 0.02;
    add(0.05, post, T + 0.03, s - 0.025, 0, vm, frameMat);
    add(0.05, post, T + 0.03, e + 0.025, 0, vm, frameMat);
    if (!cut) add(o.width + 0.1, 0.05, T + 0.03, o.t, o.height, vm, frameMat);
    if (o.type === 'opening') return;
    const leafMat = this.cached(o.entrance ? 'leaf-entrance' : 'leaf', () =>
      this.clip(new THREE.MeshStandardMaterial({ color: o.entrance ? '#3f4a44' : '#f7f6f2', roughness: 0.55 })));
    if (o.type === 'sliding') {
      const half = o.width / 2 + 0.03;
      add(half, o.height - top, 0.03, s + half / 2, 0, vm - 0.02, leafMat);
      add(half, o.height - top, 0.03, e - half / 2, 0, vm + 0.02, leafMat);
      return;
    }
    // hinged door, left a little open so rooms read as connected
    const leaf = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(o.width - 0.02, o.height - top, 0.04), leafMat);
    panel.position.set((o.width - 0.02) / 2, (o.height - top) / 2, 0);
    panel.castShadow = true;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), this.cached('knob', () => new THREE.MeshStandardMaterial({ color: '#b9b4a8', metalness: 0.8, roughness: 0.3 })));
    knob.position.set(o.width - 0.1, 1.0, 0.04);
    leaf.add(panel);
    if (o.height > 1.1) leaf.add(knob);
    panel.userData['leaf'] = true;
    this.doorLeaves.push(panel);
    // swings into the +normal side, except when that side is outside (front doors open inwards)
    const intoPos = !(group.userData['outsidePos'] as boolean);
    leaf.position.set(s + 0.01, 0, intoPos ? v1 : v0);
    leaf.rotation.y = (intoPos ? -1 : 1) * Math.PI * 0.42;
    group.add(leaf);
  }

  private buildLights(): void {
    this.hemi = new THREE.HemisphereLight(0xfffaf2, 0xcfc4b6, 1.0);
    this.sun = new THREE.DirectionalLight(0xfff1e0, 2.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(SHADOW_MAP[this.quality]);
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 4;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.setTime(this.time, false);
  }

  setTime(t: TimeOfDay, record = true): void {
    this.time = t;
    const s = SKY[t];
    const [x0, z0, x1, z1] = this.spec.bounds;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const span = Math.max(x1 - x0, z1 - z0, 4);
    this.scene.background = new THREE.Color(s.bg);
    this.sun.color.set(s.sun);
    this.sun.intensity = s.sunI;
    this.hemi.color.set(s.hemi);
    this.hemi.intensity = s.hemiI;
    const d = new THREE.Vector3(...s.dir).normalize().multiplyScalar(span + 8);
    this.sun.position.set(cx + d.x, d.y, cz + d.z);
    this.sun.target.position.set(cx, 0, cz);
    const half = span * 0.75 + 2;
    Object.assign(this.sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 0.5, far: span * 2 + 30 });
    this.sun.shadow.camera.updateProjectionMatrix();
    if (record) this.emitChange();
  }

  // ─────────────────────────────────────────────────────────
  // Furniture + design editing
  // ─────────────────────────────────────────────────────────

  private buildAllFurniture(): void {
    for (const c of this.furnitureGroup.children) freePiece(c);
    this.furnitureGroup.clear();
    for (const f of this.furniture) this.furnitureGroup.add(this.makePiece(f));
    this.refreshSelection();
  }

  /** The recipes changed (furniture was read from the photos after the tour was opened). */
  setModels(models: Record<string, FurnitureModel> | undefined): void {
    this.models = models ?? {};
    this.buildAllFurniture();
  }

  private makePiece(f: AptFurniture): THREE.Group {
    // a piece read off the user's photo is built from its recipe; anything else (or a recipe that fails) from the catalog
    const recipe = f.model ? this.models[f.model] : undefined;
    const g = (recipe && buildModel(recipe, f.size, f.color)) || buildFurniture(f.kind, f.size, f.color);
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = f.yaw;
    g.userData['id'] = f.id;
    g.visible = !(this.cut && f.y > CUT_HEIGHT - 0.3); // wall-hung pieces would float above cut walls
    if (f.art && f.kind === 'picture-frame' && this.art.has(f.art)) {
      // the uploaded image, just in front of the frame's own canvas
      const [w, h, d] = f.size;
      const fw = Math.min(0.05, w * 0.08);
      const img = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * fw, h - 2 * fw), new THREE.MeshStandardMaterial({ map: this.artTexture(f.art), roughness: 0.85 }));
      img.position.set(0, h / 2, Math.max(0.02, Math.min(0.04, d)) / 2 + 0.003);
      g.add(img);
    }
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !o.userData['noShadow']; o.receiveShadow = true; } });
    return g;
  }

  private artTexture(key: string): THREE.Texture {
    let t = this.artTex.get(key);
    if (!t) {
      t = new THREE.TextureLoader().load(this.art.get(key)!);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.artTex.set(key, t);
    }
    return t;
  }

  private pieceObject(id: string | null): THREE.Object3D | undefined {
    return id ? this.furnitureGroup.children.find((c) => c.userData['id'] === id) : undefined;
  }

  private refreshSelection(): void {
    const obj = this.pieceObject(this.selectedId);
    this.selBox.visible = !!obj && this.editing;
    if (obj) this.selBox.setFromObject(obj);
  }

  get selected(): AptFurniture | null {
    return this.furniture.find((f) => f.id === this.selectedId) ?? null;
  }

  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  setEditing(on: boolean): void {
    this.editing = on;
    if (!on) this.select(null);
    this.refreshSelection();
  }

  select(id: string | null): void {
    this.selectedId = id;
    this.refreshSelection();
    this.options.onSelect?.(this.selected ? { ...this.selected } : null);
  }

  private snapshot(): Snapshot {
    return { furniture: structuredClone(this.furniture), finishes: structuredClone([...this.finishes.entries()]), style: this.styleRef };
  }

  /** Call before changing the design: makes the change undoable. */
  private record(): void {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }

  private restore(s: Snapshot): void {
    this.furniture = structuredClone(s.furniture);
    this.finishes = new Map(structuredClone(s.finishes));
    this.styleRef = s.style;
    this.buildShell();
    this.buildAllFurniture();
    if (!this.selected) this.select(null); else this.select(this.selectedId);
    this.emitChange();
  }

  undo(): void {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(this.snapshot());
    this.restore(s);
  }

  redo(): void {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(this.snapshot());
    this.restore(s);
  }

  /** Back to the apartment as it was built. */
  resetDesign(): void {
    this.record();
    this.furniture = structuredClone(this.spec.furniture);
    this.styleRef = undefined;
    for (const r of this.spec.rooms) this.finishes.set(r.id, { wallColor: r.wallColor, floor: r.floor, floorColor: r.floorColor });
    this.buildShell();
    this.buildAllFurniture();
    this.select(null);
    this.emitChange();
  }

  /** Replaces the design (undoable). `extras` are finishing pieces of a style, added wherever they fit. */
  loadDesign(d: ApartmentDesign, extras: { room: string; kind: FurnitureId; color: string }[] = []): void {
    this.record();
    for (const [k, v] of Object.entries(d.art ?? {})) this.art.set(k, v);
    this.styleRef = d.style;
    this.furniture = structuredClone(d.furniture);
    for (const r of d.rooms ?? []) if (this.finishes.has(r.id)) this.finishes.set(r.id, { wallColor: r.wallColor, floor: r.floor, floorColor: r.floorColor });
    if (d.time) this.setTime(d.time, false);
    for (const e of extras) {
      const f = this.place(e.kind, e.room, e.color ? { color: e.color } : {});
      if (f) this.furniture.push(f);
    }
    this.buildShell();
    this.buildAllFurniture();
    this.select(null);
    this.emitChange();
  }

  /** The style preset + palette last applied, if the design still comes from one. */
  get style(): { preset: string; palette: string } | undefined { return this.styleRef; }

  design(): ApartmentDesign {
    const used = new Set(this.furniture.map((f) => f.art).filter((k): k is string => !!k));
    const art: Record<string, string> = {};
    for (const k of used) if (this.art.has(k)) art[k] = this.art.get(k)!;
    return {
      furniture: structuredClone(this.furniture),
      rooms: [...this.finishes.entries()].map(([id, f]) => ({ id, ...f })),
      time: this.time,
      ...(used.size ? { art } : {}),
      ...(this.styleRef ? { style: this.styleRef } : {}),
    };
  }

  private emitChange(): void {
    this.options.onChange?.(this.design());
  }

  roomFinish(roomId: string): RoomFinish | null {
    return this.finishes.get(roomId) ?? null;
  }

  setWallColor(roomId: string, hex: string): void {
    const f = this.finishes.get(roomId);
    if (!f || f.wallColor === hex) return;
    this.record();
    f.wallColor = hex;
    this.buildShell();
    this.emitChange();
  }

  setFloor(roomId: string, floor: FloorId, swatch: string): void {
    const f = this.finishes.get(roomId);
    if (!f || f.floor === floor) return;
    this.record();
    f.floor = floor;
    f.floorColor = swatch;
    this.buildShell();
    this.emitChange();
  }

  private replacePiece(f: AptFurniture): void {
    const old = this.pieceObject(f.id);
    if (old) { freePiece(old); this.furnitureGroup.remove(old); }
    this.furnitureGroup.add(this.makePiece(f));
    this.refreshSelection();
  }

  /**
   * Applies `change` to the selected piece if the result is a valid placement. Changes that leave the piece
   * where it is (`placed` false: a colour) always go through, and so does a change to a piece that already
   * sat too tight for the same reason (pieces drawn on the plan can).
   */
  private editSelected(change: (f: AptFurniture) => void, placed = true, refusal?: string): boolean {
    const cur = this.selected;
    if (!cur) return false;
    const next = structuredClone(cur);
    change(next);
    const why = placed ? this.invalid(next) : '';
    if (why && why !== this.invalid(cur)) { this.options.onMessage?.(refusal ?? why); return false; }
    this.record();
    Object.assign(cur, next);
    this.replacePiece(cur);
    this.options.onSelect?.({ ...cur });
    this.emitChange();
    return true;
  }

  rotateSelected(deg: number): void {
    this.editSelected((f) => { f.yaw = Math.round((f.yaw + THREE.MathUtils.degToRad(deg)) * 1000) / 1000; });
  }

  scaleSelected(factor: number): void {
    this.editSelected((f) => {
      // between 0.6× and 1.6× of the piece's natural size (wider when it was drawn bigger on the plan), keeping its proportions
      const recipe = f.model ? this.models[f.model] : undefined;
      const base = recipe?.size ?? pieceOf(f.kind)?.size ?? f.size;
      const now = f.size[0] / base[0];
      const k = THREE.MathUtils.clamp(now * factor, Math.min(0.6, now), Math.max(1.6, now)) / now;
      // rugs, art and mirrors grow in their plane; a piece built from a photo grows evenly; the rest gains half as much height
      const h = f.kind === 'rug' ? f.size[1] : recipe ? f.size[1] * k : f.size[1] * Math.sqrt(k);
      f.size = [round3(f.size[0] * k), round3(h), round3(f.size[2] * k)];
    });
  }

  colorSelected(hex: string): void {
    this.editSelected((f) => { f.color = hex; }, false);
  }

  replaceSelected(kind: FurnitureId): void {
    const p = pieceOf(kind);
    if (!p) return;
    this.editSelected((f) => { f.kind = kind; f.size = [...p.size]; f.color = p.color; delete f.model; delete f.name; });
  }

  /**
   * Adds a piece found on the plan or in a photo. A plan piece goes where the plan draws it (or as near as it
   * fits); a photo piece into the room being visited, or else the room its photo shows.
   */
  addDetected(d: AptDetected): void {
    const kind = pieceOf(d.kind) ? d.kind : null;
    if (!kind) return;
    const base = { size: [...d.size] as [number, number, number], color: d.color, model: d.model, name: d.name || undefined };
    if (!d.at) {
      this.addPiece(kind, { ...base, room: (this.view === 'room' && this.activeRoom) || d.room || undefined });
      return;
    }
    const at = d.at;
    const near = (f: AptFurniture) => familyOf(f.kind) === familyOf(kind) && Math.hypot(f.x - at.x, f.z - at.z) < 0.35;
    const there = this.furniture.find(near);
    if (there) {
      this.select(there.id);
      this.options.onMessage?.('That piece is already where the plan draws it.');
      return;
    }
    // as the home was built: in the look its room's photo shows, standing on whatever the plan stands it on
    const built = this.spec.furniture.find(near);
    const room = built?.room ?? d.room ?? this.roomAt(at.x, at.z)?.id;
    const f: AptFurniture = built
      ? { ...structuredClone(built), id: this.newId() }
      : { id: this.newId(), room: room ?? '', kind, x: at.x, z: at.z, y: pieceOf(kind)?.layer === 'top' ? this.topUnder(at.x, at.z) : 0, yaw: at.yaw, size: base.size, color: base.color, fromPhoto: false };
    // exactly where it is drawn (drawn pieces may touch their neighbours), unless something else stands there now
    if (room && this.roomAt(f.x, f.z) && !this.spotTaken(f)) {
      this.record();
      this.furniture.push(f);
      this.furnitureGroup.add(this.makePiece(f));
      this.select(f.id);
      this.emitChange();
    } else this.addPiece(f.kind, { size: f.size, color: f.color, yaw: f.yaw, y: f.y, near: [f.x, f.z], room, model: f.model, name: f.name });
  }

  /** Does another floor-standing piece stand in the middle of this one's place (or this one in the middle of its)? */
  private spotTaken(f: AptFurniture): boolean {
    if (pieceOf(f.kind)?.layer) return false;
    const b = this.footprint(f);
    return this.furniture.some((g) => {
      if (g.id === f.id || pieceOf(g.kind)?.layer) return false;
      if ((SEATS.has(f.kind) && TABLES.has(g.kind)) || (SEATS.has(g.kind) && TABLES.has(f.kind))) return false;
      const o = this.footprint(g);
      return (g.x > b.x0 && g.x < b.x1 && g.z > b.z0 && g.z < b.z1) || (f.x > o.x0 && f.x < o.x1 && f.z > o.z0 && f.z < o.z1);
    });
  }

  /** Is the piece the plan draws at this spot standing there now? (Photo pieces have no spot: false.) */
  hasDetected(d: AptDetected): boolean {
    const at = d.at;
    return !!at && this.furniture.some((f) => familyOf(f.kind) === familyOf(d.kind) && Math.hypot(f.x - at.x, f.z - at.z) < 0.35);
  }

  /**
   * Gives the selected piece the look of one read off a photo: its shape, colour and proportions. It keeps the
   * width it has now when that is close to the real piece's, and takes the real size otherwise (a corner sofa
   * is not shrunk into the place of a loveseat).
   */
  applyDetected(d: AptDetected): void {
    const recipe = d.model ? this.models[d.model] : undefined;
    if (!recipe || !pieceOf(d.kind)) return;
    this.editSelected((f) => {
      const fit = f.size[0] / d.size[0];
      const k = fit > 0.8 && fit < 1.25 ? fit : 1;
      f.kind = d.kind;
      f.model = d.model;
      f.name = d.name || undefined;
      f.color = d.color;
      f.size = [round3(d.size[0] * k), round3(d.size[1] * k), round3(d.size[2] * k)];
    }, true, 'That piece is too big for this spot. Make room for it, or add it from the Furniture tab.');
  }

  /** Height of the top of whatever stands at (x, z), for a piece that goes on it. */
  private topUnder(x: number, z: number): number {
    let top = 0;
    for (const g of this.furniture) {
      if (pieceOf(g.kind)?.layer) continue;
      const b = this.footprint(g);
      if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) top = Math.max(top, g.y + g.size[1]);
    }
    return round3(top);
  }

  deleteSelected(): void {
    const cur = this.selected;
    if (!cur) return;
    this.record();
    this.furniture = this.furniture.filter((f) => f.id !== cur.id);
    this.buildAllFurniture();
    this.select(null);
    this.emitChange();
  }

  duplicateSelected(): void {
    const cur = this.selected;
    if (!cur) return;
    this.addPiece(cur.kind, { size: [...cur.size] as [number, number, number], color: cur.color, yaw: cur.yaw, y: cur.y, near: [cur.x, cur.z], room: cur.room, model: cur.model, name: cur.name });
  }

  /** Adds a piece at the nearest free spot to `near` (default: the active room / what the camera looks at). */
  addPiece(kind: FurnitureId, opts: PlaceOptions = {}): void {
    const room = this.spec.rooms.find((r) => r.id === (opts.room ?? this.activeRoom)) ?? this.roomAt(this.controls.target.x, this.controls.target.z) ?? this.spec.rooms[0];
    const f = this.place(kind, room.id, opts);
    if (!f) { this.options.onMessage?.('No free space here. Remove a piece or choose a smaller one.'); return; }
    this.record();
    this.furniture.push(f);
    this.furnitureGroup.add(this.makePiece(f));
    this.select(f.id);
    this.emitChange();
  }

  /** A new piece at the free spot nearest to `near` (default: the middle of the room), or null when none fits. Not added yet. */
  private place(kind: FurnitureId, roomId: string, opts: PlaceOptions = {}): AptFurniture | null {
    const p = pieceOf(kind);
    const room = this.spec.rooms.find((r) => r.id === roomId);
    if (!p || !room) return null;
    const size = opts.size ?? ([...p.size] as [number, number, number]);
    const look = { ...(opts.model ? { model: opts.model } : {}), ...(opts.name ? { name: opts.name } : {}) };
    if (p.layer === 'wall') {
      const spot = this.wallSpot(room, size[0], size[2], opts.near);
      if (!spot) return null;
      return { id: this.newId(), room: room.id, kind, x: spot.x, z: spot.z, y: opts.y ?? 1.05, yaw: spot.yaw, size, color: opts.color ?? p.color, fromPhoto: false, ...look };
    }
    const big = mainRect(room.rects);
    const [nx, nz] = opts.near ?? [(big[0] + big[2]) / 2, (big[1] + big[3]) / 2];
    const f: AptFurniture = { id: this.newId(), room: room.id, kind, x: nx, z: nz, y: opts.y ?? 0, yaw: opts.yaw ?? 0, size, color: opts.color ?? p.color, fromPhoto: false, ...look };
    // spiral outwards in 10 cm steps until it fits (inside this room)
    for (let r = 0; r <= 40; r++) {
      for (let a = 0; a < (r === 0 ? 1 : 16); a++) {
        f.x = round3(nx + Math.cos((a / 16) * Math.PI * 2) * r * 0.1);
        f.z = round3(nz + Math.sin((a / 16) * Math.PI * 2) * r * 0.1);
        if (!this.invalid(f) && this.roomAt(f.x, f.z)?.id === room.id) return f;
      }
    }
    return null;
  }

  private newId(): string {
    return `user-${Date.now().toString(36)}-${this.nextId++}`;
  }

  // ─────────────────────────────────────────────────────────
  // Walls: hanging pieces and uploaded artwork
  // ─────────────────────────────────────────────────────────

  /** Where a wall-hung piece sits at distance `t` along wall `w`, on `roomId`'s side, facing into the room. */
  private onWall(w: AptWall, t: number, roomId: string, depth: number): { x: number; z: number; yaw: number } {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
    const dx = (w.b[0] - w.a[0]) / len, dz = (w.b[1] - w.a[1]) / len;
    const s = w.rooms[1] === roomId ? 1 : -1;
    const nx = dz * s, nz = dx * s; // the wall's normal (see buildWall), pointing into the room
    const off = (w.rooms[0] !== null && w.rooms[1] !== null ? w.thickness / 2 : 0) + depth / 2 + 0.004;
    return { x: round3(w.a[0] + dx * t + nx * off), z: round3(w.a[1] + dz * t + nz * off), yaw: Math.atan2(nx, nz) };
  }

  /** A free stretch of wall in `room` for a piece `width` wide, nearest to `near` (default: the room's middle). */
  private wallSpot(room: AptRoom, width: number, depth: number, near?: [number, number]): { x: number; z: number; yaw: number } | null {
    const big = mainRect(room.rects);
    const [rx, rz] = near ?? [(big[0] + big[2]) / 2, (big[1] + big[3]) / 2];
    const hung = this.furniture.filter((g) => { const l = pieceOf(g.kind)?.layer; return l === 'wall' || g.kind === 'tv' || g.size[1] > 1.5; });
    let best: { x: number; z: number; yaw: number } | null = null, bestD = Infinity;
    for (const w of this.spec.walls) {
      if (!w.rooms.includes(room.id)) continue;
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      const openings = this.spec.openings.filter((o) => o.wall === w.id);
      for (let t = width / 2 + 0.15; t <= len - width / 2 - 0.15 + 1e-6; t += 0.1) {
        if (openings.some((o) => Math.abs(t - o.t) < (o.width + width) / 2 + 0.12)) continue;
        const p = this.onWall(w, t, room.id, depth);
        if (hung.some((g) => Math.hypot(g.x - p.x, g.z - p.z) < (g.size[0] + width) / 2 + 0.1)) continue;
        const d = Math.hypot(p.x - rx, p.z - rz);
        if (d < bestD - 1e-6) { bestD = d; best = p; }
      }
    }
    return best;
  }

  /** Moves a wall-hung piece onto the nearest wall of the room it is over, facing into the room. */
  private snapToWall(f: AptFurniture): void {
    const room = this.roomAt(f.x, f.z) ?? this.spec.rooms.find((r) => r.id === f.room);
    if (!room) return;
    let best: { w: AptWall; t: number; len: number } | null = null, bestD = Infinity;
    for (const w of this.spec.walls) {
      if (!w.rooms.includes(room.id)) continue;
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
      const dx = (w.b[0] - w.a[0]) / len, dz = (w.b[1] - w.a[1]) / len;
      const t = THREE.MathUtils.clamp((f.x - w.a[0]) * dx + (f.z - w.a[1]) * dz, 0, len);
      const d = Math.hypot(f.x - (w.a[0] + dx * t), f.z - (w.a[1] + dz * t));
      if (d < bestD) { bestD = d; best = { w, t, len }; }
    }
    if (!best) return;
    const half = Math.min(f.size[0] / 2, best.len / 2);
    const t = Math.round(THREE.MathUtils.clamp(best.t, half, best.len - half) * 40) / 40;
    const p = this.onWall(best.w, t, room.id, f.size[2]);
    f.x = p.x; f.z = p.z; f.yaw = p.yaw; f.room = room.id;
  }

  /**
   * Hangs an uploaded image: on the selected artwork if there is one, else as a new frame on a free wall
   * of the room in view. `aspect` is the image's width / height.
   */
  addArtwork(image: string, aspect: number): void {
    const key = `art-${Date.now().toString(36)}-${this.nextId++}`;
    this.art.set(key, image);
    const a = THREE.MathUtils.clamp(aspect || 1, 0.45, 2.4);
    const cur = this.selected;
    if (cur && cur.kind === 'picture-frame') {
      this.editSelected((f) => {
        const w = Math.min(f.size[0], 1.3 * a);
        f.art = key;
        f.size = [round3(w), round3(w / a), f.size[2]];
      });
      return;
    }
    const h = a >= 1 ? Math.min(0.8, 1.2 / a) : 0.95;
    const size: [number, number, number] = [round3(h * a), round3(h), 0.03];
    const room = this.spec.rooms.find((r) => r.id === this.activeRoom) ?? this.roomAt(this.controls.target.x, this.controls.target.z) ?? this.spec.rooms[0];
    // in a room: the wall being looked at; from above: wherever is nearest the room's middle
    const near: [number, number] | undefined = this.view === 'room'
      ? [this.controls.target.x - Math.sin(this.yaw) * 3, this.controls.target.z - Math.cos(this.yaw) * 3] : undefined;
    const f = this.place('picture-frame', room.id, { size, near, y: round3(1.5 - h / 2) });
    if (!f) { this.options.onMessage?.('No free wall in this room. Remove a piece from a wall first.'); return; }
    f.art = key;
    this.record();
    this.furniture.push(f);
    this.furnitureGroup.add(this.makePiece(f));
    this.select(f.id);
    this.emitChange();
  }

  private roomAt(x: number, z: number): AptRoom | undefined {
    return this.spec.rooms.find((r) => r.rects.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1));
  }

  private footprint(f: AptFurniture): Box2 {
    const c = Math.abs(Math.cos(f.yaw)), s = Math.abs(Math.sin(f.yaw));
    const hw = (f.size[0] * c + f.size[2] * s) / 2, hd = (f.size[0] * s + f.size[2] * c) / 2;
    return { x0: f.x - hw, z0: f.z - hd, x1: f.x + hw, z1: f.z + hd };
  }

  /** Why this placement is not allowed, or '' when it is fine. */
  private invalid(f: AptFurniture): string {
    const layer = pieceOf(f.kind)?.layer;
    const b = this.footprint(f);
    const eps = 0.03;
    const corners: [number, number][] = [[b.x0 + eps, b.z0 + eps], [b.x1 - eps, b.z0 + eps], [b.x1 - eps, b.z1 - eps], [b.x0 + eps, b.z1 - eps], [f.x, f.z]];
    if (!corners.every(([x, z]) => this.roomAt(x, z))) return 'Keep the piece inside the room.';
    if (layer === 'wall' || layer === 'top') return '';
    // walls: a wall's centre line may not run through the piece (rugs may slide under doorways)
    if (layer !== 'rug') {
      for (const w of this.spec.walls) {
        const wx0 = Math.min(w.a[0], w.b[0]), wx1 = Math.max(w.a[0], w.b[0]), wz0 = Math.min(w.a[1], w.b[1]), wz1 = Math.max(w.a[1], w.b[1]);
        if (wx0 < b.x1 - eps && wx1 > b.x0 + eps && wz0 < b.z1 - eps && wz1 > b.z0 + eps) return 'A wall is in the way.';
      }
      // doorways stay clear
      for (const o of this.spec.openings) {
        if (o.type === 'window') continue;
        const w = this.spec.walls.find((x) => x.id === o.wall);
        if (!w) continue;
        const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
        const ox = w.a[0] + ((w.b[0] - w.a[0]) / len) * o.t, oz = w.a[1] + ((w.b[1] - w.a[1]) / len) * o.t;
        const horiz = Math.abs(w.a[1] - w.b[1]) < 1e-6;
        const hx = horiz ? o.width / 2 : 0.45, hz = horiz ? 0.45 : o.width / 2;
        if (ox - hx < b.x1 && ox + hx > b.x0 && oz - hz < b.z1 && oz + hz > b.z0) return 'Leave the doorway clear.';
      }
      for (const g of this.furniture) {
        if (g.id === f.id) continue;
        if (pieceOf(g.kind)?.layer) continue;
        if ((SEATS.has(f.kind) && TABLES.has(g.kind)) || (SEATS.has(g.kind) && TABLES.has(f.kind))) continue;
        const o = this.footprint(g);
        if (o.x0 < b.x1 - eps && o.x1 > b.x0 + eps && o.z0 < b.z1 - eps && o.z1 > b.z0 + eps) return 'Another piece is in the way.';
      }
    }
    return '';
  }

  // ─────────────────────────────────────────────────────────
  // Views
  // ─────────────────────────────────────────────────────────

  setView(view: AptView, instant = false, roomId?: string): void {
    this.view = view;
    this.fpPath = [];
    this.av.path = [];
    const [x0, z0, x1, z1] = this.spec.bounds;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const span = Math.max(x1 - x0, z1 - z0, 4);
    // an upright phone screen is narrow: stand further back so the home still fits across it, and look
    // through a wider lens indoors
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    const tall = aspect < 1;
    const fit = (span / (2 * Math.tan(THREE.MathUtils.degToRad(45 / 2)))) * 1.15 / (tall ? Math.max(aspect * 1.3, 0.5) : 1);
    this.ceilingGroup.visible = view === 'room';
    this.controls.enabled = view !== 'room';
    this.applyCut();
    let pos: THREE.Vector3, target: THREE.Vector3;
    if (view === 'room') {
      const cam = this.spec.cameras.find((c) => c.room === (roomId ?? this.activeRoom)) ?? this.spec.cameras[0];
      this.setActiveRoom(cam?.room ?? null);
      // the room's viewpoint, or the free spot nearest to it when a piece stands there now
      const [sx, sz] = this.freeSpot(cam.position[0], cam.position[2]) ?? [cam.position[0], cam.position[2]];
      pos = new THREE.Vector3(sx, EYE, sz);
      target = new THREE.Vector3(...cam.target);
      this.camera.fov = tall ? 78 : 62;
      if (this.avatarOn) {
        // the visitor stands where the room's camera would; the camera goes behind them
        this.yaw = Math.atan2(-(target.x - pos.x), -(target.z - pos.z));
        this.pitch = -0.08;
        this.placeVisitor(pos.x, pos.z);
        const c = this.thirdPerson(1);
        pos = c.pos; target = c.look;
      }
    } else if (view === 'plan') {
      this.setActiveRoom(null);
      this.camera.fov = 30;
      const d = (Math.max(span, tall ? (x1 - x0) / aspect : 0) / (2 * Math.tan(THREE.MathUtils.degToRad(15)))) * 1.15;
      pos = new THREE.Vector3(cx, d, cz + 0.001);
      target = new THREE.Vector3(cx, 0, cz);
      this.controls.minDistance = 2;
      this.controls.maxDistance = d * 2;
    } else {
      this.setActiveRoom(null);
      this.camera.fov = 45;
      pos = new THREE.Vector3(cx + fit * 0.45, fit * 0.85, cz + fit * 0.65);
      target = new THREE.Vector3(cx, 0, cz);
      this.controls.minDistance = 2;
      this.controls.maxDistance = fit * 3;
    }
    this.camera.updateProjectionMatrix();
    this.syncAvatar();
    this.flyTo(pos, target, instant ? 0 : 900);
  }

  enterRoom(roomId: string): void {
    this.setView('room', false, roomId);
  }

  /** Dollhouse / plan: dolly towards the target. Room: narrow or widen the lens. */
  zoom(factor: number): void {
    if (this.view === 'room') {
      this.camera.fov = THREE.MathUtils.clamp(this.camera.fov / factor, 30, 85);
      this.camera.updateProjectionMatrix();
      return;
    }
    const off = this.camera.position.clone().sub(this.controls.target);
    const len = THREE.MathUtils.clamp(off.length() / factor, this.controls.minDistance, this.controls.maxDistance);
    this.flyTo(this.controls.target.clone().add(off.setLength(len)), this.controls.target.clone(), 250);
  }

  resetView(): void {
    this.setView(this.view, false, this.activeRoom ?? undefined);
  }

  setLowWalls(on: boolean): void {
    this.lowWalls = on;
    this.applyCut();
  }

  private applyCut(): void {
    const on = this.view === 'plan' || (this.view === 'dollhouse' && this.lowWalls);
    this.cut = on;
    if (this.builtCut === on) return;
    this.buildShell();
    for (const f of this.furniture) {
      const o = this.pieceObject(f.id);
      if (o) o.visible = !(on && f.y > CUT_HEIGHT - 0.3);
    }
  }

  setPlanOverlay(image: string | null, opacity = 0.55): void {
    if (this.overlay) {
      this.scene.remove(this.overlay);
      this.overlay.geometry.dispose();
      (this.overlay.material as THREE.MeshBasicMaterial).map?.dispose();
      (this.overlay.material as THREE.Material).dispose();
      this.overlay = null;
    }
    if (!image) return;
    const { width, height, offsetX, offsetZ } = this.spec.plan;
    const s = this.spec.scale.metersPerPx;
    const tex = new THREE.TextureLoader().load(image);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width * s, height * s), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((width * s) / 2 - offsetX, 0.012, (height * s) / 2 - offsetZ);
    m.renderOrder = 2;
    this.overlay = m;
    this.scene.add(m);
  }

  setFurnitureVisible(v: boolean): void {
    this.furnitureGroup.visible = v;
  }

  snapshotImage(): string {
    const sel = this.selBox.visible;
    this.selBox.visible = false;
    this.render();
    const url = this.renderer.domElement.toDataURL('image/jpeg', 0.92);
    this.selBox.visible = sel;
    return url;
  }

  private setActiveRoom(id: string | null): void {
    if (this.activeRoom === id) return;
    this.activeRoom = id;
    this.options.onRoomChange?.(id);
  }

  private clip<T extends THREE.Material>(m: T): T {
    return m;
  }

  private cached<T extends THREE.Material>(key: string, make: () => T): T {
    let m = this.matCache.get(key) as T | undefined;
    if (!m) { m = make(); this.matCache.set(key, m); }
    return m;
  }

  private flyTo(pos: THREE.Vector3, target: THREE.Vector3, ms: number): void {
    if (ms <= 0) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.camera.lookAt(target);
      this.syncLook();
      this.anim = null;
      return;
    }
    this.anim = { from: [this.camera.position.clone(), this.controls.target.clone()], to: [pos, target], t0: performance.now(), dur: ms };
  }

  /** First-person yaw / pitch from where the camera looks now. */
  private syncLook(): void {
    if (this.avatarOn && this.view === 'room') return; // the visitor's heading drives the camera, not the other way round
    const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = e.y;
    this.pitch = e.x;
  }

  // ─────────────────────────────────────────────────────────
  // Plan labels
  // ─────────────────────────────────────────────────────────

  private buildLabels(): void {
    for (const r of this.spec.rooms) {
      if (r.area < 2.5) continue;
      const big = mainRect(r.rects);
      const el = document.createElement('div');
      el.dataset['x'] = String((big[0] + big[2]) / 2);
      el.dataset['z'] = String((big[1] + big[3]) / 2);
      el.innerHTML = `<b>${escapeHtml(r.name)}</b><span>${(big[2] - big[0]).toFixed(2)} × ${(big[3] - big[1]).toFixed(2)} m</span>`;
      Object.assign(el.style, {
        position: 'absolute', transform: 'translate(-50%, -50%)', textAlign: 'center', font: '600 12px Inter, system-ui, sans-serif',
        color: '#212922', background: 'rgba(255,254,250,.86)', padding: '4px 8px', borderRadius: '8px', whiteSpace: 'nowrap', lineHeight: '1.25',
      });
      (el.lastElementChild as HTMLElement).style.cssText = 'display:block;font-weight:500;font-size:11px;color:#6b6f68';
      this.labels.appendChild(el);
    }
  }

  private updateLabels(): void {
    const show = this.view === 'plan' && !this.anim;
    this.labels.style.display = show ? 'block' : 'none';
    if (!show) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const v = new THREE.Vector3();
    for (const el of Array.from(this.labels.children) as HTMLElement[]) {
      v.set(Number(el.dataset['x']), 0, Number(el.dataset['z'])).project(this.camera);
      el.style.left = `${((v.x + 1) / 2) * w}px`;
      el.style.top = `${((1 - v.y) / 2) * h}px`;
    }
  }

  // ─────────────────────────────────────────────────────────
  // Walking (room view)
  // ─────────────────────────────────────────────────────────

  /** Is (x, z) floor someone could stand on? Inside a room and not inside a wall, except in a doorway. Furniture aside. */
  private standable(x: number, z: number): boolean {
    if (!this.roomAt(x, z)) return false;
    for (const w of this.spec.walls) {
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
      const len = Math.hypot(dx, dz) || 1;
      const t = THREE.MathUtils.clamp(((x - w.a[0]) * dx + (z - w.a[1]) * dz) / len, 0, len);
      const d = Math.hypot(x - (w.a[0] + (dx / len) * t), z - (w.a[1] + (dz / len) * t));
      if (d > 0.24) continue;
      const door = this.spec.openings.some((o) => o.wall === w.id && o.type !== 'window' && !o.entrance && Math.abs(t - o.t) < o.width / 2 - 0.12);
      if (!door) return false;
    }
    return true;
  }

  /** Each doorway: its middle, the direction of its wall, and how far from the middle someone can pass. */
  private doorways(): { x: number; z: number; ax: number; az: number; half: number }[] {
    if (this.doorZones) return this.doorZones;
    const zones: { x: number; z: number; ax: number; az: number; half: number }[] = [];
    for (const o of this.spec.openings) {
      const w = this.spec.walls.find((x) => x.id === o.wall);
      if (!w || o.type === 'window' || o.entrance) continue;
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
      const ax = (w.b[0] - w.a[0]) / len, az = (w.b[1] - w.a[1]) / len;
      zones.push({ x: w.a[0] + ax * o.t, z: w.a[1] + az * o.t, ax, az, half: Math.max(0, o.width / 2 - 0.12 - BODY) });
    }
    return (this.doorZones = zones);
  }

  /**
   * The pieces that stand on the floor (rugs, wall art and what sits on other pieces are no obstacle). Read
   * once a frame. A door is always a way through: where furniture seals a doorway off (a wardrobe the plan
   * draws where a door had to be assumed), the pieces across it are left out, so no room is ever shut.
   */
  private obstacles(): Obstacle[] {
    if (this.obsTick === this.tick) return this.obs;
    this.obsTick = this.tick;
    let list: Obstacle[] = !this.furnitureGroup.visible ? [] : this.furniture
      .filter((f) => !pieceOf(f.kind)?.layer && f.y < 0.4 && f.size[1] > 0.1)
      .map((f) => ({ id: f.id, x: f.x, z: f.z, c: Math.cos(f.yaw), s: Math.sin(f.yaw), hw: f.size[0] / 2, hd: f.size[2] / 2, top: f.y + f.size[1] }));
    for (const d of this.doorways()) {
      // the ways across this doorway: straight through, at each distance `u` from its middle
      const across = (u: number) => {
        const hit = new Set<Obstacle>();
        for (let v = -0.5; v <= 0.5 + 1e-6; v += 0.1) {
          const x = d.x + d.ax * u + d.az * v, z = d.z + d.az * u + d.ax * v;
          for (const o of list) if (within(o, x, z, BODY)) hit.add(o);
        }
        return hit;
      };
      let open = false;
      for (let u = -d.half; u <= d.half + 1e-6 && !open; u += 0.1) open = !across(u).size;
      if (!open) { const sealed = across(0); list = list.filter((o) => !sealed.has(o)); }
    }
    return (this.obs = list);
  }

  /** The pieces within `r` of (x, z): those lower than `minTop` and those in `skip` aside. */
  private blockers(x: number, z: number, r = BODY, minTop = 0, skip?: Set<string>): string[] {
    const out: string[] = [];
    for (const o of this.obstacles()) if (o.top >= minTop && !skip?.has(o.id) && within(o, x, z, r)) out.push(o.id);
    return out;
  }

  /** Can someone stand at (x, z)? On the floor, clear of walls and of furniture. */
  private canStand(x: number, z: number): boolean {
    return this.standable(x, z) && !this.blockers(x, z).length;
  }

  /**
   * The test for one step of a walk that starts at (x, z). Whoever already stands inside a piece (it was moved
   * onto them, or the room opens there) may walk out of it: that piece does not stop them, any other does.
   */
  private stepTest(x: number, z: number): (x: number, z: number) => boolean {
    const inside = this.blockers(x, z);
    const skip = inside.length ? new Set(inside) : undefined;
    return (nx, nz) => this.standable(nx, nz) && !this.blockers(nx, nz, BODY, 0, skip).length;
  }

  /** The free spot nearest to (x, z) within a short step, in the same room; null when there is none. */
  private freeSpot(x: number, z: number): [number, number] | null {
    if (this.canStand(x, z)) return [x, z];
    const room = this.roomAt(x, z)?.id;
    for (let r = 1; r <= 8; r++) {
      for (let a = 0; a < 16; a++) {
        const nx = x + Math.cos((a / 16) * Math.PI * 2) * r * 0.1, nz = z + Math.sin((a / 16) * Math.PI * 2) * r * 0.1;
        if (this.canStand(nx, nz) && this.roomAt(nx, nz)?.id === room) return [nx, nz];
      }
    }
    return null;
  }

  /**
   * A way to walk from (ax, az) to (bx, bz) around walls and furniture, through doorways: the points to pass
   * after the start, ending at the goal. Null when there is no way through. Shortest path over a 10 cm grid
   * (A*), then straightened wherever the straight line is clear.
   */
  private route(ax: number, az: number, bx: number, bz: number): [number, number][] | null {
    const free = this.stepTest(ax, az);
    const clear = (x0: number, z0: number, x1: number, z1: number) => {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.05));
      for (let i = 1; i <= n; i++) if (!free(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n)) return false;
      return true;
    };
    if (clear(ax, az, bx, bz)) return [[bx, bz]];

    const G = 0.1;
    const [x0, z0, x1, z1] = this.spec.bounds;
    const W = Math.ceil((x1 - x0) / G) + 1, H = Math.ceil((z1 - z0) / G) + 1;
    if (W * H > 400000) return null;
    const state = new Int8Array(W * H); // 0 not looked at yet · 1 free · 2 blocked
    const ok = (i: number, j: number) => {
      if (i < 0 || j < 0 || i >= W || j >= H) return false;
      const k = j * W + i;
      if (!state[k]) state[k] = free(x0 + i * G, z0 + j * G) ? 1 : 2;
      return state[k] === 1;
    };
    const cellOf = (x: number, z: number): [number, number] => [THREE.MathUtils.clamp(Math.round((x - x0) / G), 0, W - 1), THREE.MathUtils.clamp(Math.round((z - z0) / G), 0, H - 1)];
    // the free grid point nearest to a position (the position itself is free, its grid point may just not be)
    const nearest = (x: number, z: number): number => {
      const [ci, cj] = cellOf(x, z);
      let best = -1, bestD = Infinity;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const i = ci + di, j = cj + dj;
        if (!ok(i, j)) continue;
        const d = Math.hypot(x0 + i * G - x, z0 + j * G - z);
        if (d < bestD && clear(x, z, x0 + i * G, z0 + j * G)) { bestD = d; best = j * W + i; }
      }
      return best;
    };
    const start = nearest(ax, az), goal = nearest(bx, bz);
    if (start < 0 || goal < 0) return null;
    const gi = goal % W, gj = Math.floor(goal / W);

    const cost = new Float32Array(W * H).fill(Infinity);
    const from = new Int32Array(W * H).fill(-1);
    const closed = new Uint8Array(W * H);
    // a binary heap of [estimated total, cell]
    const heap: [number, number][] = [];
    const push = (f: number, k: number) => {
      heap.push([f, k]);
      for (let c = heap.length - 1; c > 0;) {
        const up = (c - 1) >> 1;
        if (heap[up][0] <= heap[c][0]) break;
        [heap[up], heap[c]] = [heap[c], heap[up]];
        c = up;
      }
    };
    const pop = (): number => {
      const top = heap[0][1], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let c = 0; ;) {
          const l = c * 2 + 1, r = l + 1;
          let m = c;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === c) break;
          [heap[m], heap[c]] = [heap[c], heap[m]];
          c = m;
        }
      }
      return top;
    };
    const estimate = (i: number, j: number) => { const dx = Math.abs(i - gi), dz = Math.abs(j - gj); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
    cost[start] = 0;
    push(estimate(start % W, Math.floor(start / W)), start);
    let found = false;
    while (heap.length) {
      const k = pop();
      if (closed[k]) continue;
      closed[k] = 1;
      if (k === goal) { found = true; break; }
      const i = k % W, j = Math.floor(k / W);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj;
        if (!ok(ni, nj)) continue;
        if (di && dj && !(ok(i + di, j) && ok(i, j + dj))) continue; // no squeezing between two corners
        const nk = nj * W + ni;
        const c = cost[k] + (di && dj ? 1.4142 : 1);
        if (closed[nk] || c >= cost[nk]) continue;
        cost[nk] = c;
        from[nk] = k;
        push(c + estimate(ni, nj), nk);
      }
    }
    if (!found) return null;

    const cells: [number, number][] = [];
    for (let k = goal; k >= 0; k = from[k]) cells.push([x0 + (k % W) * G, z0 + Math.floor(k / W) * G]);
    cells.reverse();
    const pts: [number, number][] = [[ax, az], ...cells, [bx, bz]];
    // straighten: from each point go straight to the furthest one in clear sight
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length - 1;) {
      let j = i + 1;
      while (j + 1 < pts.length && clear(pts[i][0], pts[i][1], pts[j + 1][0], pts[j + 1][1])) j++;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }

  private walk(dt: number): void {
    if (this.avatarOn) { this.walkAvatar(dt); return; }
    const k = this.keys;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
    if (turn) this.yaw += turn * dt * 1.8;
    const p = this.camera.position;
    if (f || s) {
      this.fpPath = [];
      const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3.2 : 1.7) * dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const mx = (fx * f + -fz * s) * speed, mz = (fz * f + fx * s) * speed;
      const free = this.stepTest(p.x, p.z);
      // slide along walls and furniture: try the full step, then each axis on its own
      if (free(p.x + mx, p.z + mz)) { p.x += mx; p.z += mz; }
      else if (free(p.x + mx, p.z)) p.x += mx;
      else if (free(p.x, p.z + mz)) p.z += mz;
      this.setActiveRoom(this.roomAt(p.x, p.z)?.id ?? this.activeRoom);
    } else if (this.fpPath.length) {
      // walking to the spot that was tapped, the view turning into the direction of travel
      const [tx, tz] = this.fpPath[0];
      const dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz);
      if (dist < 0.04) this.fpPath.shift();
      else {
        const pace = this.fpPath.length > 1 ? 2.6 : Math.min(2.6, 0.5 + dist * 2.4); // slows into the last stretch
        this.fpSpeed += (pace - this.fpSpeed) * Math.min(1, dt * 5);
        const step = Math.min(dist, Math.max(0.2, this.fpSpeed) * dt);
        const nx = p.x + (dx / dist) * step, nz = p.z + (dz / dist) * step;
        if (this.stepTest(p.x, p.z)(nx, nz)) {
          p.x = nx; p.z = nz;
          if (!this.down) this.yaw += angleDelta(Math.atan2(-dx, -dz), this.yaw) * Math.min(1, dt * 4.5);
          this.setActiveRoom(this.roomAt(p.x, p.z)?.id ?? this.activeRoom);
        } else this.fpPath = []; // something was put in the way
      }
    }
    if (!this.fpPath.length) this.fpSpeed = 0;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.controls.target.copy(this.camera.position).add(new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)));
  }

  // ─────────────────────────────────────────────────────────
  // Visitor (third person) and comparison
  // ─────────────────────────────────────────────────────────

  /** Shows a visitor walking the apartment, seen from behind, instead of the first-person camera. */
  setAvatar(on: boolean): void {
    this.avatarOn = on;
    if (on && !this.avatar) {
      // a plain figure at once, replaced by the real character when its file has loaded
      const standIn = simpleVisitor();
      this.avatar = standIn;
      this.scene.add(standIn.root);
      loadVisitor().then((v) => {
        if (this.disposed) return;
        this.scene.remove(standIn.root);
        this.avatar = v;
        this.scene.add(v.root);
        this.syncAvatar();
      }).catch(() => undefined);
    }
    if (this.view === 'room') {
      if (this.anim) {
        // still gliding into the room: arrive first, so the visitor starts inside it and not where the glide happens to be
        this.camera.position.copy(this.anim.to[0]);
        this.controls.target.copy(this.anim.to[1]);
        this.camera.lookAt(this.anim.to[1]);
        this.anim = null;
      }
      if (on) {
        // step out of the camera: the visitor takes its place
        const p = this.camera.position;
        this.syncLookNow();
        this.pitch = Math.max(this.pitch, -0.3);
        this.placeVisitor(p.x, p.z);
      } else {
        // back into the visitor's eyes
        this.anim = null;
        this.camera.position.set(this.av.x, EYE, this.av.z);
      }
    }
    this.syncAvatar();
  }

  /** Stands the visitor a couple of steps in front of (x, z) along the view, so the camera has room behind them. */
  private placeVisitor(x: number, z: number): void {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const t = [1.8, 1.5, 1.2, 0.9, 0.6, 0.3].find((d) => this.canStand(x + fx * d, z + fz * d)) ?? 0;
    this.av.x = x + fx * t; this.av.z = z + fz * t;
    this.av.yaw = this.yaw + Math.PI;
    this.av.path = [];
    this.av.dist = Math.max(0.3, t);
  }

  private syncLookNow(): void {
    const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = e.y;
    this.pitch = e.x;
  }

  private syncAvatar(): void {
    if (!this.avatar) return;
    this.avatar.root.visible = this.avatarOn && this.view === 'room';
    this.avatar.root.position.set(this.av.x, 0, this.av.z);
    this.avatar.root.rotation.y = this.av.yaw;
  }

  /** Camera behind the visitor, pulled in where a wall or a tall piece is closer than the usual distance. */
  private thirdPerson(blend: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const bx = Math.sin(this.yaw), bz = Math.cos(this.yaw);
    let d = 0.3;
    for (let t = 0.45; t <= 2.4 + 1e-6; t += 0.15) {
      const x = this.av.x + bx * t, z = this.av.z + bz * t;
      // the camera looks over sofas and tables; wardrobes and fridges stop it like walls do
      if (!this.standable(x, z) || this.blockers(x, z, 0.12, 1.35).length) break;
      d = t;
    }
    this.av.dist += (d - this.av.dist) * blend;
    const dist = this.av.dist;
    const y = THREE.MathUtils.clamp(1.5 + dist * 0.22 - Math.sin(this.pitch) * dist * 0.7, 0.5, this.spec.wallHeight - 0.12);
    return {
      pos: new THREE.Vector3(this.av.x + bx * dist, y, this.av.z + bz * dist),
      look: new THREE.Vector3(this.av.x - bx * 0.6, 1.3 + Math.sin(this.pitch) * 1.2, this.av.z - bz * 0.6),
    };
  }

  private walkAvatar(dt: number): void {
    const k = this.keys, av = this.av;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
    if (turn) this.yaw += turn * dt * 1.8;
    let mx = 0, mz = 0;
    if (f || s) {
      av.path = [];
      const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3.0 : 1.5) * dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      mx = (fx * f + -fz * s) * speed; mz = (fz * f + fx * s) * speed;
    } else if (av.path.length) {
      // the way to the spot that was tapped: one point after the other
      let dx = av.path[0][0] - av.x, dz = av.path[0][1] - av.z, dist = Math.hypot(dx, dz);
      if (dist < 0.06) {
        av.path.shift();
        if (av.path.length) { dx = av.path[0][0] - av.x; dz = av.path[0][1] - av.z; dist = Math.hypot(dx, dz); }
      }
      if (av.path.length && dist > 1e-4) {
        const step = Math.min(dist, 1.5 * dt);
        mx = (dx / dist) * step; mz = (dz / dist) * step;
        this.yaw += angleDelta(Math.atan2(-dx, -dz), this.yaw) * Math.min(1, dt * 2.2); // the camera swings in behind
      }
    }
    let moved = 0;
    if (mx || mz) {
      const x0 = av.x, z0 = av.z;
      const free = this.stepTest(av.x, av.z);
      // slide along walls and furniture: try the full step, then each axis on its own
      if (free(av.x + mx, av.z + mz)) { av.x += mx; av.z += mz; }
      else if (free(av.x + mx, av.z)) av.x += mx;
      else if (free(av.x, av.z + mz)) av.z += mz;
      moved = Math.hypot(av.x - x0, av.z - z0);
      if (!moved) av.path = [];
      else {
        av.yaw += angleDelta(Math.atan2(av.x - x0, av.z - z0), av.yaw) * Math.min(1, dt * 12);
        av.phase += (moved / STRIDE) * Math.PI * 2;
        this.setActiveRoom(this.roomAt(av.x, av.z)?.id ?? this.activeRoom);
      }
    }
    av.swing += ((moved ? 1 : 0) - av.swing) * Math.min(1, dt * 9);
    if (moved && dt > 0) av.gait += (moved / dt / 1.5 - av.gait) * Math.min(1, dt * 6); // 1 at walking pace
    if (this.avatar) {
      this.avatar.pose(av.phase, av.swing * Math.max(0.6, av.gait), performance.now() / 1000);
      this.avatar.root.position.set(av.x, 0, av.z);
      this.avatar.root.rotation.y = av.yaw;
      this.avatar.root.visible = av.dist > 0.42; // too close to see past
    }
    const c = this.thirdPerson(Math.min(1, dt * 8));
    this.camera.position.copy(c.pos);
    this.camera.lookAt(c.look);
    this.controls.target.set(av.x, 1.2, av.z);
  }

  /** Shows the same camera, view, walls and light as `leader` (the other half of a comparison); null to stop. */
  follow(leader: ApartmentEngine | null): void {
    this.leader = leader;
    this.controls.enabled = !leader && this.view !== 'room';
  }

  private mirror(l: ApartmentEngine): void {
    if (this.view !== l.view || this.lowWalls !== l.lowWalls) {
      this.view = l.view;
      this.lowWalls = l.lowWalls;
      this.ceilingGroup.visible = l.view === 'room';
      this.applyCut();
    }
    if (this.time !== l.time) this.setTime(l.time, false);
    this.camera.position.copy(l.camera.position);
    this.camera.quaternion.copy(l.camera.quaternion);
    this.controls.target.copy(l.controls.target);
    if (this.camera.fov !== l.camera.fov) { this.camera.fov = l.camera.fov; this.camera.updateProjectionMatrix(); }
  }

  // ─────────────────────────────────────────────────────────
  // Loop
  // ─────────────────────────────────────────────────────────

  private frame(): void {
    if (this.disposed) return;
    const now = performance.now();
    this.paceCheck(now - this.lastT);
    const dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    this.tick++;
    if (this.leader) this.mirror(this.leader);
    else if (this.anim) {
      const k = Math.min(1, (now - this.anim.t0) / this.anim.dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.camera.position.lerpVectors(this.anim.from[0], this.anim.to[0], e);
      this.controls.target.lerpVectors(this.anim.from[1], this.anim.to[1], e);
      this.camera.lookAt(this.controls.target);
      if (k >= 1) { this.anim = null; this.syncLook(); }
    } else if (this.view === 'room') {
      this.walk(dt);
    } else {
      this.controls.update();
    }
    // outside walls between the camera and the apartment hide in the dollhouse view
    const tmp = new THREE.Vector3();
    for (const w of this.wallMeshes) {
      if (!w.outward || this.view !== 'dollhouse' || this.cut) { w.mesh.visible = true; continue; }
      tmp.subVectors(this.camera.position, w.center).setY(0).normalize();
      w.mesh.visible = tmp.dot(w.outward) < 0.25;
    }
    // a door leaf right beside the camera would fill the view: hide it while that close
    const lp = new THREE.Vector3();
    for (const panel of this.doorLeaves) {
      const leaf = panel.parent!;
      if (this.view !== 'room') { leaf.visible = true; continue; }
      panel.getWorldPosition(lp);
      leaf.visible = Math.hypot(lp.x - this.camera.position.x, lp.z - this.camera.position.z) > 1.25;
    }
    if (this.selBox.visible) this.selBox.update();
    this.updateLabels();
    this.render();
  }

  private render(): void {
    if (this.options.ambientOcclusion !== false) this.ensureComposer();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private pixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, this.quality === 2 ? 1.25 : 2);
  }

  /**
   * Watches how long frames take and steps the picture quality down when the device cannot keep up: most
   * frames of a stretch (48 frames, or 2.5 seconds on a very slow device) slower than about 24 a second.
   * The first second and a half after a change is left out, and so are long gaps (a hidden tab, a paused
   * app); one hitch in a smooth stretch changes nothing.
   */
  private paceCheck(ms: number): void {
    if (this.quality === 2 || this.leader || ms <= 0 || ms > 1500) return;
    const p = this.pace;
    if (p.skip > 0) { p.skip -= ms; return; }
    p.sum += ms;
    p.n++;
    if (ms > 42) p.slow++;
    if (p.n < 48 && p.sum < 2500) return;
    const slow = p.slow > p.n / 2;
    p.n = 0; p.slow = 0; p.sum = 0;
    if (slow) this.setQuality((this.quality + 1) as 1 | 2);
  }

  /** Changes the picture quality (see EngineOptions.quality): shadows, contact shading and pixel count. */
  setQuality(q: 0 | 1 | 2): void {
    if (q === this.quality) return;
    this.quality = q;
    this.pace = { n: 0, slow: 0, sum: 0, skip: 1500 };
    this.renderer.setPixelRatio(this.pixelRatio());
    this.sun.shadow.mapSize.setScalar(SHADOW_MAP[q]);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.composer?.dispose();
    this.composer = null;
    this.resize();
  }

  private ensureComposer(): void {
    if (this.composer) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    // some phone GPUs cannot draw into half-float targets: plain 8-bit colour there
    const ext = this.renderer.extensions;
    const float = ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float');
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: float ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: 4 });
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.quality === 0) try {
      const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
      const ao = new GTAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.5, scale: 1.1, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      ao.blendIntensity = 0.8;
      const [x0, z0, x1, z1] = this.spec.bounds;
      ao.setSceneClipBox(new THREE.Box3(new THREE.Vector3(x0 - 1, -0.5, z0 - 1), new THREE.Vector3(x1 + 1, this.spec.wallHeight + 0.5, z1 + 1)));
      composer.addPass(ao);
    } catch {
      /* no AO on this GPU */
    }
    composer.addPass(new OutputPass());
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(Math.max(1, this.container.clientWidth), Math.max(1, this.container.clientHeight));
    this.composer = composer;
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  }

  // ─────────────────────────────────────────────────────────
  // Pointer + keys
  // ─────────────────────────────────────────────────────────

  private ray(e: PointerEvent): THREE.Raycaster {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    return ray;
  }

  private floorPoint(ray: THREE.Raycaster): THREE.Vector3 | null {
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  }

  /** The walls and blocks that can be seen right now (outside walls facing the camera hide in the 3D view). */
  private wallsInView(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [...this.solidMeshes];
    for (const w of this.wallMeshes) if (w.mesh.visible) out.push(w.mesh);
    return out;
  }

  /**
   * The piece under the pointer, or null. Only what can be seen can be picked: a wall, a door or another
   * piece in front hides what is behind it (window glass does not), and hidden pieces are not there at all.
   */
  private pieceUnder(ray: THREE.Raycaster): string | null {
    const targets = [...this.furnitureGroup.children.filter((c) => c.visible), ...this.wallsInView()];
    for (const hit of ray.intersectObjects(targets, true)) {
      if (!shown(hit.object)) continue;
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData['id']) o = o.parent;
      if (o) return o.userData['id'] as string;
      if (!seeThrough(hit.object)) return null;
    }
    return null;
  }

  /** Is there a wall between the camera and a point `distance` along the ray? */
  private behindWall(ray: THREE.Raycaster, distance: number): boolean {
    return ray.intersectObjects(this.wallsInView(), true).some((h) => h.distance < distance - 0.02 && shown(h.object) && !seeThrough(h.object));
  }

  private onDown = (e: PointerEvent) => {
    if (this.leader) return;
    this.renderer.domElement.focus();
    this.down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    if (!this.editing || !this.furnitureGroup.visible) return;
    const ray = this.ray(e);
    const id = this.pieceUnder(ray);
    if (!id) return;
    this.select(id);
    const f = this.selected!;
    const p = this.floorPoint(ray);
    if (!p) return;
    this.drag = { id, dx: f.x - p.x, dz: f.z - p.z, start: [f.x, f.z], yaw0: f.yaw, valid: true, why: '' };
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private onMove = (e: PointerEvent) => {
    if (!this.down || this.leader) return;
    const dx = e.clientX - this.down.x, dy = e.clientY - this.down.y;
    // how far the pointer went since the last event (movementX is not filled in for fingers everywhere)
    const mx = e.clientX - this.down.lx, my = e.clientY - this.down.ly;
    this.down.lx = e.clientX; this.down.ly = e.clientY;
    // a finger wobbles more than a mouse: a tap may wander a little further before it counts as a drag
    if (!this.down.moved && Math.hypot(dx, dy) > (e.pointerType === 'mouse' ? 5 : 10)) this.down.moved = true;
    if (this.drag) {
      const p = this.floorPoint(this.ray(e));
      const f = this.furniture.find((x) => x.id === this.drag!.id);
      if (!p || !f) return;
      f.x = Math.round((p.x + this.drag.dx) * 40) / 40; // 2.5 cm steps
      f.z = Math.round((p.z + this.drag.dz) * 40) / 40;
      if (pieceOf(f.kind)?.layer === 'wall') this.snapToWall(f); // art and mirrors slide along the walls
      this.drag.why = this.invalid(f);
      this.drag.valid = !this.drag.why;
      const obj = this.pieceObject(f.id);
      if (obj) { obj.position.set(f.x, f.y, f.z); obj.rotation.y = f.yaw; }
      (this.selBox.material as THREE.LineBasicMaterial).color.set(this.drag.valid ? 0x174d3c : 0xc0392b);
      return;
    }
    if (this.view === 'room' && !this.anim && this.down.moved) {
      this.yaw -= mx * 0.0045;
      this.pitch = THREE.MathUtils.clamp(this.pitch - my * 0.0045, -1.2, 1.2);
    }
  };

  private onUp = (e: PointerEvent) => {
    const down = this.down;
    this.down = null;
    if (this.drag) {
      const d = this.drag;
      this.drag = null;
      this.controls.enabled = this.view !== 'room';
      (this.selBox.material as THREE.LineBasicMaterial).color.set(0x174d3c);
      const f = this.furniture.find((x) => x.id === d.id);
      if (!f) return;
      const end: [number, number] = [f.x, f.z], endYaw = f.yaw;
      [f.x, f.z] = d.start;
      f.yaw = d.yaw0;
      if (end[0] !== d.start[0] || end[1] !== d.start[1]) {
        if (d.valid) {
          this.record();
          [f.x, f.z] = end;
          f.yaw = endYaw;
          f.room = this.roomAt(f.x, f.z)?.id ?? f.room;
          this.emitChange();
        } else this.options.onMessage?.(d.why);
      }
      const obj = this.pieceObject(f.id);
      if (obj) { obj.position.set(f.x, f.y, f.z); obj.rotation.y = f.yaw; }
      this.refreshSelection();
      this.options.onSelect?.({ ...f });
      return;
    }
    if (!down || down.moved) return;
    // a click (no drag)
    const ray = this.ray(e);
    if (this.editing) { if (!this.pieceUnder(ray)) this.select(null); return; }
    const piece = this.furnitureGroup.visible && this.options.onPieceClick ? this.pieceUnder(ray) : null;
    if (piece) { this.options.onPieceClick!(piece); return; }
    const hit = ray.intersectObjects(this.floorMeshes, false)[0];
    const room = hit?.object.userData['room'] as string | undefined;
    if (!room) return;
    if (this.view === 'room') {
      // walk to the spot that was tapped, around the furniture and through the doorways
      if (this.behindWall(ray, hit.distance)) return;
      const to = this.freeSpot(hit.point.x, hit.point.z);
      if (!to) { this.options.onMessage?.('No standing room here.'); return; }
      const [fx, fz] = this.avatarOn ? [this.av.x, this.av.z] : [this.camera.position.x, this.camera.position.z];
      if (Math.hypot(to[0] - fx, to[1] - fz) < 0.2) return;
      const path = this.route(fx, fz, to[0], to[1]);
      if (!path) { this.options.onMessage?.('There is no way through to that spot.'); return; }
      if (this.avatarOn) this.av.path = path;
      else this.fpPath = path;
    } else this.options.onRoomClick?.(room);
  };

  private onWheel = (e: WheelEvent) => {
    if (this.view !== 'room' || this.leader) return;
    e.preventDefault();
    this.zoom(e.deltaY < 0 ? 1.08 : 1 / 1.08);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.leader) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') { e.preventDefault(); this.redo(); return; }
    if (this.editing && this.selected) {
      if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); this.deleteSelected(); return; }
      if (e.code === 'KeyR') { this.rotateSelected(e.shiftKey ? -15 : 15); return; }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') { e.preventDefault(); this.duplicateSelected(); return; }
    }
    if (e.code === 'Escape') { this.select(null); return; }
    this.keys.add(e.code);
    if (this.view === 'room' && e.code.startsWith('Arrow')) e.preventDefault();
  };

  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObs.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onUp);
    el.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.setPlanOverlay(null);
    this.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of this.matCache.values()) m.dispose();
    for (const t of this.artTex.values()) t.dispose();
    this.composer?.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // phones allow few WebGL contexts: give this one back now
    this.labels.remove();
    el.remove();
  }
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** Frees a piece's geometry, unless it is shared with every other piece built from the same recipe. */
function freePiece(o: THREE.Object3D): void {
  if (o.userData['sharedGeometry']) return;
  o.traverse((c) => (c as THREE.Mesh).geometry?.dispose());
}

/** Is (x, z) closer than `r` to the footprint of `o`? Measured in the piece's own frame, so turned pieces are exact. */
function within(o: Obstacle, x: number, z: number, r: number): boolean {
  const dx = x - o.x, dz = z - o.z;
  const qx = Math.max(0, Math.abs(dx * o.c - dz * o.s) - o.hw), qz = Math.max(0, Math.abs(dx * o.s + dz * o.c) - o.hd);
  return qx * qx + qz * qz < r * r;
}

/** Is the object drawn? (three.js picks hidden objects too.) */
function shown(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** Glass: what is behind it can be seen, and picked. */
function seeThrough(o: THREE.Object3D): boolean {
  const m = (o as THREE.Mesh).material;
  const one = Array.isArray(m) ? m[0] : m;
  return !!one && one.transparent && one.opacity < 0.6;
}
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Largest axis-aligned rectangle inside a room made of several rectangles (they are strips, so no single one is the room). */
function mainRect(rects: [number, number, number, number][]): [number, number, number, number] {
  const uniq = (v: number[]) => [...new Set(v.map((n) => Math.round(n * 1000) / 1000))].sort((a, b) => a - b);
  const xs = uniq(rects.map((r) => r[0]).concat(rects.map((r) => r[2])));
  const zs = uniq(rects.map((r) => r[1]).concat(rects.map((r) => r[3])));
  const e = 1e-4;
  const full = (i: number, j: number) => {
    const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
    return rects.some((r) => cx > r[0] - e && cx < r[2] + e && cz > r[1] - e && cz < r[3] + e);
  };
  const grid = xs.slice(0, -1).map((_, i) => zs.slice(0, -1).map((__, j) => full(i, j)));
  let best = rects[0], bestArea = 0;
  for (let i0 = 0; i0 < xs.length - 1; i0++) for (let j0 = 0; j0 < zs.length - 1; j0++) {
    for (let i1 = i0; i1 < xs.length - 1; i1++) {
      if (!grid[i1][j0]) break;
      for (let j1 = j0; j1 < zs.length - 1; j1++) {
        let ok = true;
        for (let i = i0; i <= i1 && ok; i++) ok = grid[i][j1];
        if (!ok) break;
        const area = (xs[i1 + 1] - xs[i0]) * (zs[j1 + 1] - zs[j0]);
        if (area > bestArea) { bestArea = area; best = [xs[i0], zs[j0], xs[i1 + 1], zs[j1 + 1]]; }
      }
    }
  }
  return best;
}

/** Shortest signed turn from angle `from` to angle `to`. */
function angleDelta(to: number, from: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
