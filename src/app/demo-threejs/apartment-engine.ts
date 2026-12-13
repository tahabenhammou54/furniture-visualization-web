import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { floorTexture } from '../scan-viewer/floor-materials';
import { ApartmentDesign, ApartmentSpec, AptFurniture, AptOpening, AptRoom, AptWall, FloorId, FurnitureId } from '../models/apartment.model';
import { buildFurniture } from './apartment-fixtures';
import { pieceOf } from './apartment-catalog';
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
interface PlaceOptions { size?: [number, number, number]; color?: string; yaw?: number; y?: number; near?: [number, number]; room?: string }

const WALL_TOP = '#4b4944';
const OUTSIDE_FACE = '#e7e3da';
const CUT_HEIGHT = 1.15;
const EYE = 1.6;
const SKY: Record<TimeOfDay, { bg: string; sun: number; sunI: number; hemiI: number; hemi: number; dir: [number, number, number] }> = {
  day: { bg: '#efede6', sun: 0xfff1e0, sunI: 2.0, hemiI: 1.0, hemi: 0xfffaf2, dir: [0.35, 1.0, 0.25] },
  golden: { bg: '#f2e8d9', sun: 0xffc994, sunI: 2.3, hemiI: 0.8, hemi: 0xfff1e2, dir: [0.95, 0.38, 0.3] },
};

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

  // design state
  private furniture: AptFurniture[];
  private finishes = new Map<string, RoomFinish>();
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private selectedId: string | null = null;
  private selBox = new THREE.BoxHelper(new THREE.Object3D(), 0x174d3c);
  private nextId = 1;

  // interaction
  private down: { x: number; y: number; moved: boolean } | null = null;
  private drag: { id: string; dx: number; dz: number; start: [number, number]; yaw0: number; valid: boolean; why: string } | null = null;
  // uploaded artwork (key → data URL), the style last applied, comparison leader, visitor avatar
  private art = new Map<string, string>();
  private artTex = new Map<string, THREE.Texture>();
  private styleRef: { preset: string; palette: string } | undefined;
  private leader: ApartmentEngine | null = null;
  private avatar: Visitor | null = null;
  private av = { x: 0, z: 0, yaw: 0, phase: 0, swing: 0, gait: 0, dist: 2, target: null as [number, number] | null };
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
    this.furniture = structuredClone(design?.furniture ?? spec.furniture);
    for (const r of spec.rooms) {
      const d = design?.rooms?.find((x) => x.id === r.id);
      this.finishes.set(r.id, { wallColor: d?.wallColor ?? r.wallColor, floor: d?.floor ?? r.floor, floorColor: d?.floorColor ?? r.floorColor });
    }
    this.time = design?.time ?? 'day';
    for (const [k, v] of Object.entries(design?.art ?? {})) this.art.set(k, v);
    this.styleRef = design?.style;

    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
    this.sun.shadow.mapSize.set(4096, 4096);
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
    this.furnitureGroup.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.furnitureGroup.clear();
    for (const f of this.furniture) this.furnitureGroup.add(this.makePiece(f));
    this.refreshSelection();
  }

  private makePiece(f: AptFurniture): THREE.Group {
    const g = buildFurniture(f.kind, f.size, f.color);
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
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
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
    if (old) { old.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.furnitureGroup.remove(old); }
    this.furnitureGroup.add(this.makePiece(f));
    this.refreshSelection();
  }

  /** Applies `change` to the selected piece if the result is a valid placement. */
  private editSelected(change: (f: AptFurniture) => void): boolean {
    const cur = this.selected;
    if (!cur) return false;
    const next = structuredClone(cur);
    change(next);
    const why = this.invalid(next);
    if (why) { this.options.onMessage?.(why); return false; }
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
      const base = pieceOf(f.kind)?.size ?? f.size;
      const k = THREE.MathUtils.clamp((f.size[0] / base[0]) * factor, 0.6, 1.6);
      // rugs, art and mirrors grow in their plane; everything else keeps its height in proportion
      f.size = [round3(base[0] * k), f.kind === 'rug' ? base[1] : round3(base[1] * (1 + (k - 1) * 0.5)), round3(base[2] * k)];
    });
  }

  colorSelected(hex: string): void {
    this.editSelected((f) => { f.color = hex; });
  }

  replaceSelected(kind: FurnitureId): void {
    const p = pieceOf(kind);
    if (!p) return;
    this.editSelected((f) => { f.kind = kind; f.size = [...p.size]; f.color = p.color; });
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
    this.addPiece(cur.kind, { size: [...cur.size] as [number, number, number], color: cur.color, yaw: cur.yaw, y: cur.y, near: [cur.x, cur.z], room: cur.room });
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
    if (p.layer === 'wall') {
      const spot = this.wallSpot(room, size[0], size[2], opts.near);
      if (!spot) return null;
      return { id: this.newId(), room: room.id, kind, x: spot.x, z: spot.z, y: opts.y ?? 1.05, yaw: spot.yaw, size, color: opts.color ?? p.color, fromPhoto: false };
    }
    const big = mainRect(room.rects);
    const [nx, nz] = opts.near ?? [(big[0] + big[2]) / 2, (big[1] + big[3]) / 2];
    const f: AptFurniture = { id: this.newId(), room: room.id, kind, x: nx, z: nz, y: opts.y ?? 0, yaw: opts.yaw ?? 0, size, color: opts.color ?? p.color, fromPhoto: false };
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
    const [x0, z0, x1, z1] = this.spec.bounds;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const span = Math.max(x1 - x0, z1 - z0, 4);
    const fit = (span / (2 * Math.tan(THREE.MathUtils.degToRad(45 / 2)))) * 1.15;
    this.ceilingGroup.visible = view === 'room';
    this.controls.enabled = view !== 'room';
    this.applyCut();
    let pos: THREE.Vector3, target: THREE.Vector3;
    if (view === 'room') {
      const cam = this.spec.cameras.find((c) => c.room === (roomId ?? this.activeRoom)) ?? this.spec.cameras[0];
      this.setActiveRoom(cam?.room ?? null);
      pos = new THREE.Vector3(cam.position[0], EYE, cam.position[2]);
      target = new THREE.Vector3(...cam.target);
      this.camera.fov = 62;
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
      const d = (span / (2 * Math.tan(THREE.MathUtils.degToRad(15)))) * 1.15;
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

  /** Can someone stand at (x, z)? Inside a room and not inside a wall, except in a doorway. */
  private canStand(x: number, z: number): boolean {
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

  private walk(dt: number): void {
    if (this.avatarOn) { this.walkAvatar(dt); return; }
    const k = this.keys;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
    if (turn) this.yaw += turn * dt * 1.8;
    if (f || s) {
      const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3.2 : 1.7) * dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const mx = (fx * f + -fz * s) * speed, mz = (fz * f + fx * s) * speed;
      const p = this.camera.position;
      // slide along walls: try the full step, then each axis on its own
      if (this.canStand(p.x + mx, p.z + mz)) { p.x += mx; p.z += mz; }
      else if (this.canStand(p.x + mx, p.z)) p.x += mx;
      else if (this.canStand(p.x, p.z + mz)) p.z += mz;
      this.setActiveRoom(this.roomAt(p.x, p.z)?.id ?? this.activeRoom);
    }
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
    this.av.target = null;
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

  /** Camera behind the visitor, pulled in where a wall is closer than the usual distance. */
  private thirdPerson(blend: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const bx = Math.sin(this.yaw), bz = Math.cos(this.yaw);
    let d = 0.3;
    for (let t = 0.45; t <= 2.4 + 1e-6; t += 0.15) {
      if (!this.canStand(this.av.x + bx * t, this.av.z + bz * t)) break;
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
      av.target = null;
      const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3.0 : 1.5) * dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      mx = (fx * f + -fz * s) * speed; mz = (fz * f + fx * s) * speed;
    } else if (av.target) {
      const dx = av.target[0] - av.x, dz = av.target[1] - av.z, dist = Math.hypot(dx, dz);
      if (dist < 0.06) av.target = null;
      else {
        const step = Math.min(dist, 1.5 * dt);
        mx = (dx / dist) * step; mz = (dz / dist) * step;
        this.yaw += angleDelta(Math.atan2(-dx, -dz), this.yaw) * Math.min(1, dt * 2.2); // the camera swings in behind
      }
    }
    let moved = 0;
    if (mx || mz) {
      const x0 = av.x, z0 = av.z;
      // slide along walls: try the full step, then each axis on its own
      if (this.canStand(av.x + mx, av.z + mz)) { av.x += mx; av.z += mz; }
      else if (this.canStand(av.x + mx, av.z)) av.x += mx;
      else if (this.canStand(av.x, av.z + mz)) av.z += mz;
      moved = Math.hypot(av.x - x0, av.z - z0);
      if (!moved) av.target = null;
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
    const dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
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

  private ensureComposer(): void {
    if (this.composer) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));
    try {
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

  private pieceUnder(ray: THREE.Raycaster): string | null {
    const hit = ray.intersectObjects(this.furnitureGroup.children, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData['id']) o = o.parent;
    return (o?.userData['id'] as string) ?? null;
  }

  private onDown = (e: PointerEvent) => {
    if (this.leader) return;
    this.renderer.domElement.focus();
    this.down = { x: e.clientX, y: e.clientY, moved: false };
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
    if (!this.down.moved && Math.hypot(dx, dy) > 5) this.down.moved = true;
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
      this.yaw -= e.movementX * 0.0045;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0045, -1.2, 1.2);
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
      // walk to the clicked spot, keeping the direction of travel as the view
      const to = new THREE.Vector3(hit.point.x, EYE, hit.point.z);
      if (!this.canStand(to.x, to.z)) { this.options.onMessage?.('No standing room here.'); return; }
      if (this.avatarOn) { this.av.target = [to.x, to.z]; return; }
      const dir = to.clone().sub(this.camera.position).setY(0);
      if (dir.length() < 0.2) return;
      this.flyTo(to, to.clone().add(dir.normalize()).setY(EYE - 0.15), Math.min(2200, 350 + dir.length() * 320));
      this.setActiveRoom(room);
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
    this.labels.remove();
    el.remove();
  }
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;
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
