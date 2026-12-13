import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SparkControls, SparkRenderer, SplatMesh } from '@sparkjsdev/spark';
import {
  ObjectEdit, Opening, OpeningType, PlacedItem, RenderMode, ScanEdits, ScanObject, ScanScene,
} from '../models/scan.model';
import { buildProcedural, catalogForLabel, CatalogItem } from './procedural-furniture';
import { floorTexture } from './floor-materials';
import {
  clampOpening, DesignRoom, distToPolygonEdge, isDoorLike, OPENING_DEFAULTS, openingsOverlap, pointInPolygon,
  polygonArea, polygonCentroid, WALL_T,
} from './room-model';

export type ViewMode = 'orbit' | 'walk' | 'top';
export type Tool = 'select' | 'measure';
export type SelKind = 'scanned' | 'added' | 'opening';

export interface EngineSelection {
  kind: SelKind;
  id: string;
  label: string;
  size: [number, number, number];
  hidden: boolean;
  moved: boolean;
  conflicts: string[];   // labels of things it overlaps
  outside: boolean;      // sticks out of the room
  color?: string;
  procedural?: boolean;  // colour can be changed
  openingType?: OpeningType;
  sill?: number;
}

export interface EngineEvents {
  selection(sel: EngineSelection | null): void;
  changed(): void;
  measure(distanceM: number | null): void;
  progress(loaded: number, total: number): void;
  error(message: string): void;
}

export interface EngineOptions {
  renderMode: RenderMode;
  /** Screen-space ambient occlusion (off on phones to keep the frame rate up). */
  ambientOcclusion: boolean;
}

interface ScannedEntry {
  obj: ScanObject;
  pivot: THREE.Group;
  mesh: SplatMesh | null;
  fill: SplatMesh | null;
  stand: THREE.Group | null;   // clean model shown in the 3D model view
  sampled: string;             // the object's real colour, sampled from its splats
  frontYaw: number;            // obj.yaw or obj.yaw + π: which way its front (+Z) faces
  outline: THREE.LineSegments;
  origin: THREE.Vector3;
  edit: ObjectEdit;
  standToken?: number;         // newest buildStandIn call (models load async)
}

interface PaintSnapshot {
  centers: Float32Array;
  scales: Float32Array;
  quats: Float32Array;
  opac: Float32Array;
  colors: Float32Array;
}

interface AddedEntry {
  item: PlacedItem;
  root: THREE.Group;
  model: THREE.Object3D | null;
  outline: THREE.LineSegments;
  shadow: THREE.Mesh;
}

/** Thin / wall-mounted things that shouldn't trigger "doesn't fit" warnings. */
const NO_COLLIDE = new Set(['rug', 'curtain', 'picture frame', 'mirror']);
const OUTLINE_OK = 0xe8983a;
const OUTLINE_BAD = 0xe5484d;
const DEFAULT_WALL = '#efebe4';
const DEFAULT_FLOOR = '#b9a88f';

let gltfLoader: GLTFLoader | null = null;
const glbCache = new Map<string, Promise<THREE.Group>>();

function hexToRaw(hex: string): THREE.Color {
  // Raw 0..1 sRGB values (splat colours are stored un-linearised, like the source photos).
  const v = parseInt(hex.replace('#', ''), 16);
  return new THREE.Color().setRGB(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, THREE.LinearSRGBColorSpace);
}

function makeOutline(size: [number, number, number]): THREE.LineSegments {
  const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0], size[1], size[2]));
  const mat = new THREE.LineBasicMaterial({ color: OUTLINE_OK, depthTest: false, transparent: true, opacity: 0.95 });
  const line = new THREE.LineSegments(geo, mat);
  line.renderOrder = 999;
  line.visible = false;
  return line;
}

let shadowTex: THREE.CanvasTexture | null = null;
function contactShadow(w: number, d: number): THREE.Mesh {
  if (!shadowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.008;
  m.scale.set(w * 1.25, d * 1.25, 1);
  return m;
}

function skyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#d9e1e8');
  g.addColorStop(1, '#f1eee9');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Median colour of a splat mesh (robust to highlights / shadows), as a sRGB hex string. */
function medianColor(mesh: SplatMesh | null | undefined, lift = 1.0): string | null {
  const packed: any = (mesh as any)?.packedSplats;
  if (!packed?.forEachSplat || !packed.numSplats) return null;
  const n = packed.numSplats as number;
  const stride = Math.max(1, Math.floor(n / 8000));
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  packed.forEachSplat((i: number, _c: unknown, _s: unknown, _q: unknown, a: number, col: THREE.Color) => {
    if (i % stride || a < 0.3) return;
    rs.push(col.r);
    gs.push(col.g);
    bs.push(col.b);
  });
  if (!rs.length) return null;
  const med = (v: number[]) => v.sort((p, q) => p - q)[Math.floor(v.length / 2)];
  const c = new THREE.Color().setRGB(
    Math.min(1, med(rs) * lift), Math.min(1, med(gs) * lift), Math.min(1, med(bs) * lift), THREE.SRGBColorSpace,
  );
  return `#${c.getHexString()}`;
}

/**
 * Brightness factor that brings a textured mesh's average colour to `targetHex` (luminance only,
 * so the texture keeps its hues). 1 when the texture can't be read.
 */
function textureGain(root: THREE.Object3D, targetHex: string): number {
  let img: CanvasImageSource | null = null;
  root.traverse((o: any) => {
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!img && m?.map?.image) img = m.map.image as CanvasImageSource;
  });
  if (!img) return 1;
  try {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    const ctx = cv.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, 32, 32);
    const d = ctx.getImageData(0, 0, 32, 32).data;
    // ignore near-black texels (unused atlas space)
    let sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      if (l > 8) { sum += l; n++; }
    }
    if (!n) return 1;
    const t = new THREE.Color(targetHex);
    const target = 255 * (0.2126 * t.r + 0.7152 * t.g + 0.0722 * t.b);
    // both are sRGB-encoded values; the material colour multiplies in linear space
    const ratio = target / (sum / n);
    return THREE.MathUtils.clamp(Math.pow(ratio, 2.2), 0.7, 4);
  } catch {
    return 1;
  }
}

function disposeTree(o: THREE.Object3D): void {
  o.traverse((x: any) => {
    x.geometry?.dispose?.();
    if (x.material && !Array.isArray(x.material)) x.material.dispose?.();
  });
}

/** 2D oriented rectangle overlap (separating axis test) on the XZ plane. */
function rectsOverlap(a: { c: THREE.Vector2; h: THREE.Vector2; yaw: number }, b: { c: THREE.Vector2; h: THREE.Vector2; yaw: number }, margin = -0.02): boolean {
  const axes = (yaw: number) => [new THREE.Vector2(Math.cos(yaw), -Math.sin(yaw)), new THREE.Vector2(Math.sin(yaw), Math.cos(yaw))];
  const A = axes(a.yaw), B = axes(b.yaw);
  const d = b.c.clone().sub(a.c);
  for (const ax of [...A, ...B]) {
    const ra = a.h.x * Math.abs(A[0].dot(ax)) + a.h.y * Math.abs(A[1].dot(ax));
    const rb = b.h.x * Math.abs(B[0].dot(ax)) + b.h.y * Math.abs(B[1].dot(ax));
    if (Math.abs(d.dot(ax)) > ra + rb + margin) return false;
  }
  return true;
}

export class RoomEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  viewMode: ViewMode = 'orbit';
  tool: Tool = 'select';
  renderMode: RenderMode = 'scan';

  private spark: SparkRenderer;
  private orbit: OrbitControls;
  private walk: SparkControls | null = null;
  private transform: TransformControls;
  private transformMode: 'translate' | 'rotate' = 'translate';
  /** Helpers drawn on top of everything, outside post-processing (gizmo, measure). */
  private overlay = new THREE.Scene();
  private surfaces: Partial<Record<'rest' | 'floor' | 'walls' | 'ceiling', SplatMesh>> = {};
  private scanned = new Map<string, ScannedEntry>();
  private added = new Map<string, AddedEntry>();
  private selected: { kind: SelKind; id: string } | null = null;
  private wallColor: string | null = null;
  private floorMaterial: string | null = null;
  private floorPlane: THREE.Mesh | null = null;
  private paintOriginals = new Map<SplatMesh, PaintSnapshot>();
  private wallRef: { color: THREE.Color; meanLum: number } | null = null;
  private surfacesDirty = false;
  private measurePts: THREE.Vector3[] = [];
  private measureGroup = new THREE.Group();
  private measureLabel: HTMLDivElement;
  private raycaster = new THREE.Raycaster();
  private downAt: { x: number; y: number } | null = null;
  private resizeObs: ResizeObserver;
  private dragging = false;
  private disposed = false;
  private baseFov = 60;
  private fovOverride: number | null = null;

  // 3D model view
  private design: DesignRoom;
  private openings: Opening[] = [];
  private openingProxy = new THREE.Group();
  private openingOutline: THREE.LineSegments | null = null;
  private scanLights = new THREE.Group();
  private modelLights = new THREE.Group();
  private envTex: THREE.Texture | null = null;
  private skyTex: THREE.Texture;
  private composer: EffectComposer | null = null;
  private scanWallHex = DEFAULT_WALL;
  private scanFloorHex = DEFAULT_FLOOR;
  private dimLabels: HTMLDivElement[] = [];
  private areaLabel: HTMLDivElement;
  private labelsShown = false;

  constructor(
    private container: HTMLElement,
    private data: ScanScene,
    private initialEdits: ScanEdits | null,
    private events: EngineEvents,
    private options: EngineOptions = { renderMode: 'model', ambientOcclusion: true },
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x1b1d1c);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = 'none';

    this.spark = new SparkRenderer({ renderer: this.renderer });
    this.scene.add(this.spark);

    // scan view lighting (only affects added furniture; splats carry their own light)
    this.scanLights.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.7));
    const scanSun = new THREE.DirectionalLight(0xffffff, 1.1);
    scanSun.position.set(2, 4, 1.5);
    this.scanLights.add(scanSun);
    this.scene.add(this.scanLights);

    // 3D model view
    this.design = new DesignRoom(data.room);
    this.scene.add(this.design.group);
    this.buildModelLights();
    this.skyTex = skyTexture();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new RoomEnvironment();
    this.envTex = pmrem.fromScene(env, 0.04).texture;
    (env as any).dispose?.();
    pmrem.dispose();

    this.overlay.add(this.measureGroup);

    const cam = data.camera;
    this.baseFov = THREE.MathUtils.clamp(cam?.fovY || 60, 50, 75);
    this.camera = new THREE.PerspectiveCamera(this.baseFov, 1, 0.03, 200);
    this.camera.position.fromArray(cam?.position ?? [0, 1.5, 0]);

    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.minDistance = 0.15;
    this.orbit.maxDistance = 4 * Math.max(4, Math.hypot(data.room.width, data.room.depth));
    this.orbit.target.fromArray(cam?.target ?? [0, 1.2, 1]);
    this.orbit.update();

    this.transform = new TransformControls(this.camera, this.renderer.domElement);
    this.transform.setSize(0.8);
    this.transform.setSpace('local');
    this.overlay.add(this.transform.getHelper());
    this.transform.addEventListener('dragging-changed', (e: any) => {
      this.dragging = !!e.value;
      this.orbit.enabled = !e.value && this.viewMode !== 'walk';
      if (!e.value) {
        this.syncSelectedEdit();
        this.events.changed();
      }
    });
    this.transform.addEventListener('objectChange', () => this.onTransformChange());
    this.setTransformMode('translate');
    this.scene.add(this.openingProxy);

    this.measureLabel = document.createElement('div');
    this.measureLabel.className = 'scan-measure-label';
    this.measureLabel.style.display = 'none';
    container.appendChild(this.measureLabel);

    for (const w of this.design.walls) {
      const el = document.createElement('div');
      el.className = 'scan-dim-label';
      el.textContent = `${w.len.toFixed(2)} m`;
      el.style.display = 'none';
      container.appendChild(el);
      this.dimLabels.push(el);
    }
    this.areaLabel = document.createElement('div');
    this.areaLabel.className = 'scan-area-label';
    this.areaLabel.textContent = `${polygonArea(this.design.poly).toFixed(1)} m²`;
    this.areaLabel.style.display = 'none';
    container.appendChild(this.areaLabel);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    const mode: RenderMode = this.modelOnly ? 'model' : options.renderMode;
    this.setRenderMode(mode, false);
    if (mode === 'model') this.dollhouse();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private buildModelLights(): void {
    const c = polygonCentroid(this.design.poly);
    const span = Math.max(this.data.room.width, this.data.room.depth, 2);
    const H = this.design.height;
    this.modelLights.add(new THREE.HemisphereLight(0xfffaf2, 0xcfc4b6, 0.9));
    const sun = new THREE.DirectionalLight(0xfff1e0, 1.6);
    sun.position.set(c.x + span * 0.35, H + 4, c.y + span * 0.22);
    sun.target.position.set(c.x, 0, c.y);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const half = span / 2 + 1;
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 0.5, far: H + 12 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 5;
    this.modelLights.add(sun, sun.target);
    const lamp = new THREE.PointLight(0xffe6c4, 2.2, 0, 1.6);
    lamp.position.set(c.x, H - 0.35, c.y);
    this.modelLights.add(lamp);
    this.scene.add(this.modelLights);
  }

  private ensureComposer(): void {
    if (this.composer) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.options.ambientOcclusion) {
      try {
        const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
        const ao = new GTAOPass(this.scene, this.camera, w, h);
        ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.5, scale: 1.1, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
        ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
        ao.blendIntensity = 0.85;
        const [x0, , z0] = this.data.room.boundsMin;
        const [x1, , z1] = this.data.room.boundsMax;
        ao.setSceneClipBox(new THREE.Box3(new THREE.Vector3(x0 - 1, -0.5, z0 - 1), new THREE.Vector3(x1 + 1, this.design.height + 0.5, z1 + 1)));
        composer.addPass(ao);
      } catch {
        /* no AO on this GPU */
      }
    }
    composer.addPass(new OutputPass());
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(Math.max(1, this.container.clientWidth), Math.max(1, this.container.clientHeight));
    this.composer = composer;
  }

  // ─────────────────────────────────────────────────────────
  // Loading
  // ─────────────────────────────────────────────────────────

  async load(): Promise<void> {
    const jobs: Promise<unknown>[] = [];
    let loaded = 0;
    const total = Object.values(this.data.surfaces).filter(Boolean).length
      + this.data.objects.filter((o) => o.splat).length
      + this.data.objects.filter((o) => o.splat && o.fill).length;
    const tick = () => this.events.progress(++loaded, total);
    this.events.progress(0, total);
    const model = this.renderMode === 'model';

    for (const key of ['rest', 'floor', 'walls', 'ceiling'] as const) {
      const url = this.data.surfaces[key];
      if (!url) continue;
      const mesh = new SplatMesh({ url, raycastable: true });
      mesh.visible = !model;
      this.surfaces[key] = mesh;
      this.scene.add(mesh);
      jobs.push(mesh.initialized.then(tick));
    }

    for (const obj of this.data.objects) {
      if (!obj.splat && !this.modelOnly) continue;
      const origin = new THREE.Vector3(...obj.center);
      const pivot = new THREE.Group();
      pivot.position.copy(origin);
      pivot.userData['entry'] = { kind: 'scanned', id: obj.id };
      let mesh: SplatMesh | null = null;
      if (obj.splat) {
        mesh = new SplatMesh({ url: obj.splat, raycastable: true });
        mesh.position.copy(origin).negate();
        mesh.visible = !model;
        pivot.add(mesh);
        jobs.push(mesh.initialized.then(tick));
      }
      const outline = makeOutline(obj.size);
      outline.rotation.y = obj.yaw;
      pivot.add(outline);
      this.scene.add(pivot);
      let fill: SplatMesh | null = null;
      if (obj.fill) {
        fill = new SplatMesh({ url: obj.fill });
        fill.visible = false;
        this.scene.add(fill);
        jobs.push(fill.initialized.then(tick));
      }
      const entry: ScannedEntry = {
        obj, pivot, mesh, fill, stand: null, sampled: obj.color ?? '#9a948c', frontYaw: this.frontYaw(obj), outline, origin, edit: {},
      };
      this.scanned.set(obj.id, entry);
    }

    let failed = 0;
    await Promise.all(jobs.map((j) => j.catch(() => { failed++; })));
    if (this.disposed) return;
    if (failed > 0) {
      this.events.error('Some parts of the room failed to load. Check your connection.');
    }

    // real colours of the room, for the 3D model
    this.scanWallHex = medianColor(this.surfaces.walls, 1.12) ?? this.data.colors?.wall ?? DEFAULT_WALL;
    this.scanFloorHex = medianColor(this.surfaces.floor, 1.05) ?? this.data.colors?.floor ?? DEFAULT_FLOOR;
    for (const en of this.scanned.values()) en.sampled = medianColor(en.mesh, 1.08) ?? en.sampled;
    this.design.setWallColor(this.scanWallHex);
    this.design.setFloor(null, this.scanFloorHex, this.data.colors?.floorType);


    await this.applyEdits(this.initialEdits);
    if (!this.initialEdits?.openings) this.useDetectedOpenings();
    await Promise.all([...this.scanned.values()].map((en) => this.buildStandIn(en)));
  }

  /** Doors / windows the scan found (world space) → openings on the nearest wall of the model. */
  private useDetectedOpenings(): void {
    const H = this.design.height;
    for (const d of this.data.openings ?? []) {
      if (!d?.center || !OPENING_DEFAULTS[d.type]) continue;
      const p = new THREE.Vector2(d.center[0], d.center[2]);
      let best: { wall: number; t: number; dist: number } | null = null;
      for (const w of this.design.walls) {
        const t = THREE.MathUtils.clamp(p.clone().sub(w.a).dot(w.dir), 0, w.len);
        const dist = w.a.clone().addScaledVector(w.dir, t).distanceTo(p);
        if (!best || dist < best.dist) best = { wall: w.index, t, dist };
      }
      if (!best || best.dist > 0.5) continue;
      const op: Opening = {
        uid: crypto.randomUUID(), type: d.type, wall: best.wall, t: best.t,
        width: d.width, height: d.height, sill: Math.max(0, d.center[1] - d.height / 2),
      };
      clampOpening(op, this.design.walls[best.wall].len, H);
      if (!this.openings.some((o) => openingsOverlap(o, op))) this.openings.push(op);
    }
    this.design.setOpenings(this.openings);
  }

  private async applyEdits(edits: ScanEdits | null): Promise<void> {
    if (!edits) return;
    for (const [id, e] of Object.entries(edits.objects ?? {})) {
      const entry = this.scanned.get(id);
      if (!entry) continue;
      entry.edit = { ...e };
      entry.pivot.visible = !e.hidden;
      if (e.position) entry.pivot.position.fromArray(e.position);
      entry.pivot.rotation.y = e.rotationY ?? 0;
      this.updateFill(entry);
    }
    for (const item of edits.added ?? []) {
      await this.addItem(item, false);
    }
    this.openings = (edits.openings ?? [])
      .filter((o) => o && this.design.walls[o.wall] && OPENING_DEFAULTS[o.type])
      .map((o) => clampOpening({ ...o }, this.design.walls[o.wall].len, this.design.height));
    this.design.setOpenings(this.openings);
    if (edits.wallColor) this.setWallColor(edits.wallColor, false);
    if (edits.floorMaterial) this.setFloorMaterial(edits.floorMaterial, false);
  }

  /**
   * The clean 3D-model version of a scanned object: its own reconstructed mesh when the scan has
   * one (photo rooms: SAM 3D), otherwise a catalog piece in its real colour.
   */
  private async buildStandIn(en: ScannedEntry): Promise<void> {
    const token = (en.standToken = (en.standToken ?? 0) + 1);
    const s = en.obj.size;
    const size: [number, number, number] = [Math.max(0.05, s[0]), Math.max(0.012, s[1]), Math.max(0.05, s[2])];
    let g: THREE.Group;
    if (en.obj.model) {
      try {
        g = new THREE.Group();
        const mesh = await this.loadGlb(en.obj.model);
        // reconstructed textures come out darker than the real piece: lift them to its real colour
        const gain = textureGain(mesh, en.obj.color ?? en.sampled);
        mesh.traverse((o: any) => {
          if (!o.isMesh) return;
          const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m: any) => {
            const c = m.clone();
            // generated GLBs leave metalness at the glTF default (1) → black without reflections
            if ('metalness' in c && !c.metalnessMap) c.metalness = 0;
            if ('roughness' in c && !c.roughnessMap) c.roughness = 0.75;
            if (c.color) {
              if (en.edit.color) c.color.set(en.edit.color);
              else c.color.setScalar(gain);
            }
            return c;
          });
          o.material = Array.isArray(o.material) ? mats : mats[0];
          // SAM 3D meshes have no normals: the AO pass then sees zero normals and blackens them.
          // Give them real per-face normals (flat, like the loader's flatShading).
          if (!o.geometry.attributes.normal) {
            const g2 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
            g2.computeVertexNormals();
            o.geometry = g2;
          }
        });
        // some reconstructed meshes lie flat (a TV): the scene says how to stand them up
        const holder = new THREE.Group();
        mesh.rotation.x = en.obj.modelTilt ?? 0;
        holder.add(mesh);
        g.add(holder);
        this.fitModel(holder, size, false);
      } catch {
        g = buildProcedural(catalogForLabel(en.obj.label, size), size, en.edit.color ?? en.sampled);
      }
    } else {
      g = buildProcedural(catalogForLabel(en.obj.label, size), size, en.edit.color ?? en.sampled);
    }
    if (this.disposed || token !== en.standToken) {
      disposeTree(g);
      return;
    }
    if (en.stand) {
      en.pivot.remove(en.stand);
      disposeTree(en.stand);
    }
    g.rotation.y = en.frontYaw;
    g.position.y = -s[1] / 2;
    g.visible = this.renderMode === 'model';
    en.pivot.add(g);
    en.stand = g;
  }

  /**
   * The scan only knows an object's box axes, not its front. Furniture with its back near a wall
   * faces away from it; anything else faces the middle of the room.
   */
  private frontYaw(obj: ScanObject): number {
    if (obj.model) return obj.yaw;
    const c = new THREE.Vector2(obj.center[0], obj.center[2]);
    let near: { nIn: THREE.Vector2; dist: number } | null = null;
    for (const w of this.design.walls) {
      const t = THREE.MathUtils.clamp(c.clone().sub(w.a).dot(w.dir), 0, w.len);
      const dist = w.a.clone().addScaledVector(w.dir, t).distanceTo(c);
      if (!near || dist < near.dist) near = { nIn: w.nIn, dist };
    }
    const ref = near && near.dist - Math.min(obj.size[0], obj.size[2]) / 2 < 0.45
      ? near.nIn
      : polygonCentroid(this.design.poly).sub(c);
    const front = (yaw: number) => new THREE.Vector2(Math.sin(yaw), Math.cos(yaw)).dot(ref);
    return front(obj.yaw) >= front(obj.yaw + Math.PI) ? obj.yaw : obj.yaw + Math.PI;
  }

  // ─────────────────────────────────────────────────────────
  // Render mode: clean 3D model ↔ photo scan (splats)
  // ─────────────────────────────────────────────────────────

  /** Rooms rebuilt from a photo have no splats: only the clean 3D model exists. */
  get modelOnly(): boolean {
    return !Object.values(this.data.surfaces ?? {}).some(Boolean) && !this.data.objects.some((o) => o.splat);
  }

  setRenderMode(mode: RenderMode, emit = true): void {
    if (this.modelOnly) mode = 'model';
    this.renderMode = mode;
    const model = mode === 'model';
    if (!model && this.selected?.kind === 'opening') this.deselect();
    this.spark.visible = !model;
    for (const [key, s] of Object.entries(this.surfaces)) {
      if (s) s.visible = !model && !(key === 'floor' && this.floorMaterial);
    }
    if (this.floorPlane) this.floorPlane.visible = !model && !!this.floorMaterial;
    for (const en of this.scanned.values()) {
      if (en.mesh) en.mesh.visible = !model;
      if (en.stand) en.stand.visible = model;
      this.updateFill(en);
    }
    for (const en of this.added.values()) en.shadow.visible = !model;
    this.design.group.visible = model;
    this.modelLights.visible = model;
    this.scanLights.visible = !model;
    this.scene.environment = model ? this.envTex : null;
    this.scene.environmentIntensity = 0.55;
    this.scene.background = model ? this.skyTex : null;
    this.renderer.toneMapping = model ? THREE.NeutralToneMapping : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    if (model) this.ensureComposer();
    else if (this.surfacesDirty) this.applySurfaceEdits();
    if (this.selected) this.emitSelection();
    if (emit) this.events.changed();
  }

  // ─────────────────────────────────────────────────────────
  // Frame loop / resize
  // ─────────────────────────────────────────────────────────

  private frame(): void {
    if (this.viewMode === 'walk' && this.walk) {
      this.walk.update(this.camera);
      this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 0.3, Math.max(0.5, this.data.room.height - 0.1));
    } else {
      this.orbit.update();
    }
    const model = this.renderMode === 'model';
    const ceiling = this.surfaces.ceiling;
    if (ceiling) ceiling.visible = !model && this.viewMode !== 'top' && this.camera.position.y < this.data.room.height - 0.03;
    if (model) this.design.updateVisibility(this.camera.position, this.viewMode);
    this.updateMeasureLabel();
    this.updateDimLabels();
    this.draw();
  }

  private draw(): void {
    if (this.renderMode === 'model' && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = false;
    this.renderer.render(this.overlay, this.camera);
    this.renderer.autoClear = true;
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    if (this.fovOverride) {
      this.camera.fov = this.fovOverride;
    } else if (aspect < 1.5) {
      // Portrait phones: keep a usable horizontal field of view (as if the screen were 3:2),
      // otherwise a 60° vertical FOV shows only a ~30° slice of the room.
      const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.baseFov) / 2) * 1.5);
      const vfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / aspect));
      this.camera.fov = THREE.MathUtils.clamp(vfov, this.baseFov, 85);
    } else {
      this.camera.fov = this.baseFov;
    }
    this.camera.updateProjectionMatrix();
  }

  // ─────────────────────────────────────────────────────────
  // Views
  // ─────────────────────────────────────────────────────────

  setViewMode(mode: ViewMode): void {
    if (mode === this.viewMode) return;
    const prev = this.viewMode;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    this.viewMode = mode;
    if (prev === 'top') this.leavePlan();

    if (mode === 'walk') {
      this.orbit.enabled = false;
      if (!this.walk) {
        this.walk = new SparkControls({ canvas: this.renderer.domElement });
        this.walk.fpsMovement.moveSpeed = 1.4;
      }
      this.walk.fpsMovement.enable = true;
      const here = new THREE.Vector2(this.camera.position.x, this.camera.position.z);
      if (prev === 'top' || !pointInPolygon(here, this.design.poly)) {
        // step inside the room, where the scan was filmed from
        const start = new THREE.Vector3().fromArray(this.data.camera.position);
        const inside = pointInPolygon(new THREE.Vector2(start.x, start.z), this.design.poly);
        if (!inside) {
          const c = polygonCentroid(this.design.poly);
          start.set(c.x, 0, c.y);
        }
        this.camera.position.set(start.x, 0, start.z);
        forward.fromArray(this.data.camera.target).sub(start);
      }
      this.camera.position.y = THREE.MathUtils.clamp(this.data.stats?.cameraHeight || 1.55, 1.2, 1.75);
      forward.y = 0;
      if (forward.lengthSq() < 1e-4) forward.set(0, 0, 1);
      this.camera.lookAt(this.camera.position.clone().add(forward.normalize()));
    } else {
      if (this.walk) this.walk.fpsMovement.enable = false;
      this.orbit.enabled = true;
      if (mode === 'top') {
        this.enterPlan();
      } else if (prev === 'top') {
        if (this.renderMode === 'model') this.dollhouse();
        else this.resetCamera();
      } else {
        this.orbit.target.copy(this.camera.position).add(forward.multiplyScalar(1.5));
      }
      this.orbit.update();
    }
  }

  /** 2D floor plan: straight down, nearly orthographic, pan instead of rotate. */
  private enterPlan(): void {
    this.fovOverride = 24;
    this.resize();
    const b0 = new THREE.Vector3(...this.data.room.boundsMin);
    const b1 = new THREE.Vector3(...this.data.room.boundsMax);
    const center = b0.clone().add(b1).multiplyScalar(0.5);
    const halfV = Math.max((b1.z - b0.z) / 2, (b1.x - b0.x) / 2 / this.camera.aspect) + 0.9;
    const dist = halfV / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) + this.data.room.height;
    this.camera.position.set(center.x, dist, center.z + 0.001);
    this.orbit.target.set(center.x, 0, center.z);
    this.orbit.enableRotate = false;
    this.orbit.mouseButtons.LEFT = THREE.MOUSE.PAN;
    this.orbit.touches.ONE = THREE.TOUCH.PAN;
  }

  private leavePlan(): void {
    this.fovOverride = null;
    this.resize();
    this.orbit.enableRotate = true;
    this.orbit.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    this.orbit.touches.ONE = THREE.TOUCH.ROTATE;
  }

  /** Doll-house overview from outside and above, looking the way the scan was filmed. */
  private dollhouse(): void {
    const c = polygonCentroid(this.design.poly);
    const span = Math.max(this.data.room.width, this.data.room.depth, 2.5);
    const cam = this.data.camera.position;
    const from = new THREE.Vector2(cam[0] - c.x, cam[2] - c.y);
    if (from.length() < 0.2) from.set(0.6, 0.8);
    from.normalize();
    this.camera.position.set(c.x + from.x * span * 0.9, span * 1.05 + 0.6, c.y + from.y * span * 0.9);
    this.orbit.target.set(c.x, 0.4, c.y);
    this.orbit.update();
  }

  private resetCamera(): void {
    this.camera.position.fromArray(this.data.camera.position);
    this.orbit.target.fromArray(this.data.camera.target);
    this.orbit.update();
  }

  /** On-screen walk buttons (touch): x = strafe, z = forward(-1) / back(+1). */
  setWalkMove(x: number, z: number): void {
    this.walk?.fpsMovement.extraMove.set(x, 0, z);
  }

  resetView(): void {
    this.setViewMode('orbit');
    if (this.renderMode === 'model') this.dollhouse();
    else this.resetCamera();
  }

  private updateDimLabels(): void {
    const show = this.viewMode === 'top';
    if (show !== this.labelsShown) {
      this.labelsShown = show;
      for (const el of [...this.dimLabels, this.areaLabel]) el.style.display = show ? 'block' : 'none';
    }
    if (!show) return;
    const W = this.container.clientWidth, H = this.container.clientHeight;
    const put = (el: HTMLDivElement, p: THREE.Vector3) => {
      p.project(this.camera);
      el.style.left = `${((p.x + 1) / 2) * W}px`;
      el.style.top = `${((1 - p.y) / 2) * H}px`;
    };
    this.design.walls.forEach((w, i) => {
      const mid = w.a.clone().add(w.b).multiplyScalar(0.5).addScaledVector(w.nIn, -(WALL_T + 0.22));
      put(this.dimLabels[i], new THREE.Vector3(mid.x, this.design.height, mid.y));
      this.dimLabels[i].style.transform = `translate(-50%, -50%) rotate(${this.labelAngle(w.dir)}deg)`;
    });
    const c = polygonCentroid(this.design.poly);
    put(this.areaLabel, new THREE.Vector3(c.x, 0, c.y));
  }

  /** Screen angle of a wall direction, kept readable (never upside down). */
  private labelAngle(dir: THREE.Vector2): number {
    const a = new THREE.Vector3(0, 0, 0).project(this.camera);
    const b = new THREE.Vector3(dir.x, 0, dir.y).project(this.camera);
    let deg = THREE.MathUtils.radToDeg(Math.atan2(-(b.y - a.y), b.x - a.x));
    if (deg > 90) deg -= 180;
    if (deg < -90) deg += 180;
    return deg;
  }

  // ─────────────────────────────────────────────────────────
  // Picking
  // ─────────────────────────────────────────────────────────

  private onPointerDown = (e: PointerEvent) => {
    this.downAt = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.downAt || this.dragging) return;
    const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
    this.downAt = null;
    if (moved > 6) return;
    this.handleClick(e);
  };

  private pick(e: PointerEvent): THREE.Intersection | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets: THREE.Object3D[] = [];
    if (this.renderMode === 'model') {
      targets.push(...this.design.pickTargets());
      for (const en of this.scanned.values()) if (en.pivot.visible && en.stand) targets.push(en.stand);
    } else {
      for (const s of Object.values(this.surfaces)) if (s && s.visible) targets.push(s);
      if (this.floorPlane?.visible) targets.push(this.floorPlane);
      for (const en of this.scanned.values()) if (en.pivot.visible && en.mesh) targets.push(en.mesh);
    }
    for (const en of this.added.values()) if (en.model) targets.push(en.model);
    const hits = this.raycaster.intersectObjects(targets, true).filter((h) => h.object.visible);
    if (hits.length) return hits[0];
    // fall back to the floor plane so measuring / placing always works
    const p = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p)) {
      return { point: p, distance: this.camera.position.distanceTo(p), object: this.scene } as THREE.Intersection;
    }
    return null;
  }

  private entryOf(obj: THREE.Object3D | null): { kind: SelKind; id: string } | null {
    let o: THREE.Object3D | null = obj;
    while (o) {
      if (o.userData?.['entry']) return o.userData['entry'];
      o = o.parent;
    }
    return null;
  }

  private handleClick(e: PointerEvent): void {
    const hit = this.pick(e);
    if (this.tool === 'measure') {
      if (hit) this.addMeasurePoint(hit.point);
      return;
    }
    const entry = hit ? this.entryOf(hit.object) : null;
    if (entry) this.select(entry.kind, entry.id);
    else this.deselect();
  }

  // ─────────────────────────────────────────────────────────
  // Selection & transforms
  // ─────────────────────────────────────────────────────────

  select(kind: SelKind, id: string): void {
    this.deselect(false);
    this.selected = { kind, id };
    if (kind === 'scanned') {
      const en = this.scanned.get(id);
      if (!en) return;
      en.outline.visible = true;
      if (en.mesh) en.mesh.recolor = new THREE.Color(1.0, 0.88, 0.62);
      if (en.pivot.visible) this.transform.attach(en.pivot);
    } else if (kind === 'added') {
      const en = this.added.get(id);
      if (!en) return;
      en.outline.visible = true;
      this.transform.attach(en.root);
    } else {
      const op = this.openings.find((o) => o.uid === id);
      if (!op) return;
      this.placeOpeningProxy(op, true);
      this.transform.setMode('translate');
      this.transform.showX = true;
      this.transform.showY = !isDoorLike(op.type);
      this.transform.showZ = false;
      this.transform.attach(this.openingProxy);
    }
    this.emitSelection();
  }

  deselect(emit = true): void {
    if (this.selected) {
      if (this.selected.kind === 'scanned') {
        const en = this.scanned.get(this.selected.id);
        if (en) {
          en.outline.visible = false;
          if (en.mesh) en.mesh.recolor = new THREE.Color(1, 1, 1);
        }
      } else if (this.selected.kind === 'added') {
        const en = this.added.get(this.selected.id);
        if (en) en.outline.visible = false;
      } else if (this.openingOutline) {
        this.openingOutline.visible = false;
      }
    }
    const wasOpening = this.selected?.kind === 'opening';
    this.selected = null;
    this.transform.detach();
    if (wasOpening) this.setTransformMode(this.transformMode);
    if (emit) this.events.selection(null);
  }

  setTransformMode(mode: 'translate' | 'rotate'): void {
    this.transformMode = mode;
    if (this.selected?.kind === 'opening') return; // openings only slide along their wall
    this.transform.setMode(mode);
    this.transform.showX = mode === 'translate';
    this.transform.showZ = mode === 'translate';
    this.transform.showY = mode === 'rotate';
  }

  rotateSelected(deltaRad: number): void {
    const obj = this.selectedObject();
    if (!obj) return;
    obj.rotation.y += deltaRad;
    this.onTransformChange();
    this.syncSelectedEdit();
    this.events.changed();
  }

  private selectedObject(): THREE.Object3D | null {
    if (!this.selected) return null;
    if (this.selected.kind === 'scanned') return this.scanned.get(this.selected.id)?.pivot ?? null;
    if (this.selected.kind === 'added') return this.added.get(this.selected.id)?.root ?? null;
    return null;
  }

  private onTransformChange(): void {
    if (!this.selected) return;
    if (this.selected.kind === 'scanned') {
      const en = this.scanned.get(this.selected.id)!;
      en.pivot.position.y = en.origin.y; // furniture stays on the floor
      this.syncSelectedEdit();
      this.updateFill(en);
    } else if (this.selected.kind === 'added') {
      const en = this.added.get(this.selected.id)!;
      en.root.position.y = 0;
    } else {
      const op = this.openings.find((o) => o.uid === this.selected!.id);
      if (!op) return;
      const local = this.design.toWallLocal(op.wall, this.openingProxy.position);
      op.t = local.x;
      if (!isDoorLike(op.type)) op.sill = local.y - op.height / 2;
      clampOpening(op, this.design.walls[op.wall].len, this.design.height);
      this.design.rebuildWall(op.wall);
      this.placeOpeningProxy(op, false);
    }
    this.emitSelection();
  }

  private syncSelectedEdit(): void {
    if (!this.selected) return;
    if (this.selected.kind === 'scanned') {
      const en = this.scanned.get(this.selected.id)!;
      const moved = en.pivot.position.distanceTo(en.origin) > 0.01 || Math.abs(en.pivot.rotation.y) > 0.005;
      en.edit.position = moved ? (en.pivot.position.toArray() as [number, number, number]) : undefined;
      en.edit.rotationY = moved ? en.pivot.rotation.y : undefined;
    } else if (this.selected.kind === 'added') {
      const en = this.added.get(this.selected.id)!;
      en.item.position = en.root.position.toArray() as [number, number, number];
      en.item.rotationY = en.root.rotation.y;
    }
  }

  private updateFill(en: ScannedEntry): void {
    const moved = en.pivot.position.distanceTo(en.origin) > 0.01 || Math.abs(en.pivot.rotation.y) > 0.005;
    if (en.fill) en.fill.visible = this.renderMode === 'scan' && (!en.pivot.visible || moved);
  }

  private footprint(kind: 'scanned' | 'added', id: string) {
    if (kind === 'scanned') {
      const en = this.scanned.get(id)!;
      return {
        c: new THREE.Vector2(en.pivot.position.x, en.pivot.position.z),
        h: new THREE.Vector2(en.obj.size[0] / 2, en.obj.size[2] / 2),
        yaw: en.obj.yaw + en.pivot.rotation.y,
        height: en.obj.size[1],
        label: en.obj.label,
      };
    }
    const en = this.added.get(id)!;
    return {
      c: new THREE.Vector2(en.root.position.x, en.root.position.z),
      h: new THREE.Vector2(en.item.size[0] / 2, en.item.size[2] / 2),
      yaw: en.root.rotation.y,
      height: en.item.size[1],
      label: en.item.name,
    };
  }

  /** "Will it fit?": overlaps with other furniture + room walls. */
  private checkFit(kind: 'scanned' | 'added', id: string): { conflicts: string[]; outside: boolean } {
    const me = this.footprint(kind, id);
    if (me.height < 0.05 || NO_COLLIDE.has(me.label)) return { conflicts: [], outside: false };
    const conflicts: string[] = [];
    for (const [oid, en] of this.scanned) {
      if ((kind === 'scanned' && oid === id) || !en.pivot.visible || NO_COLLIDE.has(en.obj.label) || en.obj.size[1] < 0.05) continue;
      if (rectsOverlap(me, this.footprint('scanned', oid))) conflicts.push(en.obj.label);
    }
    for (const [aid, en] of this.added) {
      if ((kind === 'added' && aid === id) || en.item.size[1] < 0.05) continue;
      if (rectsOverlap(me, this.footprint('added', aid))) conflicts.push(en.item.name);
    }
    // corners vs the room outline (5 cm tolerance)
    const poly = this.design.poly;
    const c = Math.cos(me.yaw), s = Math.sin(me.yaw);
    let outside = false;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const lx = sx * me.h.x, lz = sz * me.h.y;
      const p = new THREE.Vector2(me.c.x + lx * c + lz * s, me.c.y - lx * s + lz * c);
      if (!pointInPolygon(p, poly) && distToPolygonEdge(p, poly) > 0.05) outside = true;
    }
    return { conflicts: [...new Set(conflicts)], outside };
  }

  private emitSelection(): void {
    if (!this.selected) return this.events.selection(null);
    const { kind, id } = this.selected;
    if (kind === 'opening') {
      const op = this.openings.find((o) => o.uid === id);
      if (!op) return this.events.selection(null);
      const conflicts = this.openings.filter((o) => o !== op && openingsOverlap(o, op)).map((o) => o.type);
      if (this.openingOutline) {
        (this.openingOutline.material as THREE.LineBasicMaterial).color.setHex(conflicts.length ? OUTLINE_BAD : OUTLINE_OK);
      }
      this.events.selection({
        kind, id, label: op.type, size: [op.width, op.height, WALL_T], hidden: false, moved: false,
        conflicts, outside: false, openingType: op.type, sill: op.sill,
      });
      return;
    }
    const fit = this.checkFit(kind, id);
    const bad = fit.conflicts.length > 0 || fit.outside;
    if (kind === 'scanned') {
      const en = this.scanned.get(id)!;
      (en.outline.material as THREE.LineBasicMaterial).color.setHex(bad ? OUTLINE_BAD : OUTLINE_OK);
      this.events.selection({
        kind, id, label: en.obj.label, size: en.obj.size, hidden: !en.pivot.visible,
        moved: !!en.edit.position, color: en.edit.color ?? en.sampled, procedural: this.renderMode === 'model', ...fit,
      });
    } else {
      const en = this.added.get(id)!;
      (en.outline.material as THREE.LineBasicMaterial).color.setHex(bad ? OUTLINE_BAD : OUTLINE_OK);
      this.events.selection({
        kind, id, label: en.item.name, size: en.item.size, hidden: false, moved: false,
        color: en.item.color, procedural: en.item.kind === 'procedural', ...fit,
      });
    }
  }

  // ─────────────────────────────────────────────────────────
  // Delete / restore
  // ─────────────────────────────────────────────────────────

  deleteSelected(): void {
    if (!this.selected) return;
    const { kind, id } = this.selected;
    this.deselect();
    if (kind === 'scanned') {
      const en = this.scanned.get(id)!;
      en.pivot.visible = false;
      en.edit.hidden = true;
      this.updateFill(en);
    } else if (kind === 'added') {
      const en = this.added.get(id)!;
      this.scene.remove(en.root);
      disposeTree(en.root);
      this.added.delete(id);
    } else {
      this.openings = this.openings.filter((o) => o.uid !== id);
      this.design.setOpenings(this.openings);
    }
    this.events.changed();
  }

  restoreObject(id: string): void {
    const en = this.scanned.get(id);
    if (!en) return;
    en.pivot.visible = true;
    en.pivot.position.copy(en.origin);
    en.pivot.rotation.y = 0;
    const color = en.edit.color;
    en.edit = {};
    if (color) this.buildStandIn(en);
    this.updateFill(en);
    if (this.selected?.id === id) this.emitSelection();
    this.events.changed();
  }

  removedObjects(): { id: string; label: string }[] {
    return [...this.scanned.values()].filter((e) => !e.pivot.visible).map((e) => ({ id: e.obj.id, label: e.obj.label }));
  }

  /** Hide every scanned object at once: "empty my room". */
  emptyRoom(): void {
    this.deselect();
    for (const en of this.scanned.values()) {
      en.pivot.visible = false;
      en.edit.hidden = true;
      this.updateFill(en);
    }
    this.events.changed();
  }

  // ─────────────────────────────────────────────────────────
  // Adding furniture
  // ─────────────────────────────────────────────────────────

  /** Point on the floor in front of the camera, inside the room. */
  private placementPoint(): THREE.Vector3 {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const ray = new THREE.Ray(this.camera.position.clone(), dir);
    const p = new THREE.Vector3();
    if (this.viewMode === 'top') {
      p.copy(this.orbit.target);
    } else if (!ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) || p.distanceTo(this.camera.position) > 8) {
      p.copy(this.camera.position).add(dir.setY(0).normalize().multiplyScalar(1.5));
    }
    const [x0, , z0] = this.data.room.boundsMin;
    const [x1, , z1] = this.data.room.boundsMax;
    p.x = THREE.MathUtils.clamp(p.x, x0 + 0.4, x1 - 0.4);
    p.z = THREE.MathUtils.clamp(p.z, z0 + 0.4, z1 - 0.4);
    if (!pointInPolygon(new THREE.Vector2(p.x, p.z), this.design.poly)) {
      const c = polygonCentroid(this.design.poly);
      p.set(c.x, 0, c.y);
    }
    p.y = 0;
    return p;
  }

  private facingYaw(p: THREE.Vector3): number {
    return Math.atan2(this.camera.position.x - p.x, this.camera.position.z - p.z);
  }

  async addCatalogItem(item: CatalogItem, name: string): Promise<void> {
    const p = this.placementPoint();
    await this.addItem({
      uid: crypto.randomUUID(),
      kind: 'procedural',
      catalogId: item.id,
      name,
      color: item.color,
      position: [p.x, 0, p.z],
      rotationY: this.facingYaw(p),
      size: [...item.size],
    }, true);
  }

  async addGlbItem(assetId: string, glbUrl: string, name: string, size: [number, number, number] | null): Promise<void> {
    const p = this.placementPoint();
    await this.addItem({
      uid: crypto.randomUUID(),
      kind: 'glb',
      assetId,
      glbUrl,
      name,
      position: [p.x, 0, p.z],
      rotationY: this.facingYaw(p),
      size: size ?? [1, 1, 1],
    }, true);
  }

  /** Swap the selected piece for a catalog model, same spot and orientation (keeps its colour). */
  async replaceSelected(item: CatalogItem, name: string): Promise<void> {
    if (!this.selected || this.selected.kind === 'opening') return;
    const { kind, id } = this.selected;
    const fp = this.footprint(kind, id);
    let color = item.color;
    if (kind === 'scanned') {
      const en = this.scanned.get(id)!;
      color = en.edit.color ?? en.sampled;
      fp.yaw = en.frontYaw + en.pivot.rotation.y;
    } else {
      const en = this.added.get(id)!;
      if (en.item.kind === 'procedural' && en.item.color) color = en.item.color;
    }
    // keep the back edge where it was (a deeper sofa grows into the room, not into the wall)
    const shift = (item.size[2] - fp.h.y * 2) / 2;
    const cx = fp.c.x + Math.sin(fp.yaw) * shift, cz = fp.c.y + Math.cos(fp.yaw) * shift;
    this.deleteSelected();
    await this.addItem({
      uid: crypto.randomUUID(),
      kind: 'procedural',
      catalogId: item.id,
      name,
      color,
      position: [cx, 0, cz],
      rotationY: fp.yaw,
      size: [...item.size],
    }, true);
  }

  private async loadGlb(url: string): Promise<THREE.Group> {
    gltfLoader ??= new GLTFLoader();
    let p = glbCache.get(url);
    if (!p) {
      p = gltfLoader.loadAsync(url).then((g) => g.scene);
      glbCache.set(url, p);
    }
    const src = await p;
    const clone = src.clone(true);
    clone.traverse((o: any) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return clone;
  }

  /** Normalises a GLB to sit on the floor with its bottom centre at the origin, scaled to `size`. */
  private fitModel(model: THREE.Object3D, size: [number, number, number], keepAspect: boolean): [number, number, number] {
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const dims = box.getSize(new THREE.Vector3());
    const sx = size[0] / Math.max(dims.x, 1e-6);
    let s = new THREE.Vector3(sx, sx, sx);
    if (!keepAspect) s = new THREE.Vector3(sx, size[1] / Math.max(dims.y, 1e-6), size[2] / Math.max(dims.z, 1e-6));
    model.scale.multiply(s);
    model.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(model);
    const c = box2.getCenter(new THREE.Vector3());
    model.position.x -= c.x;
    model.position.z -= c.z;
    model.position.y -= box2.min.y;
    const d2 = box2.getSize(new THREE.Vector3());
    return [d2.x, d2.y, d2.z];
  }

  private async addItem(item: PlacedItem, selectIt: boolean): Promise<void> {
    const root = new THREE.Group();
    root.userData['entry'] = { kind: 'added', id: item.uid };
    root.position.fromArray(item.position);
    root.rotation.y = item.rotationY;
    let model: THREE.Object3D | null = null;
    try {
      if (item.kind === 'procedural') {
        model = buildProcedural(item.catalogId!, item.size, item.color ?? '#999999');
      } else if (item.glbUrl) {
        model = await this.loadGlb(item.glbUrl);
        // width is authoritative; height/depth follow the model's own proportions
        item.size = this.fitModel(model, item.size, true);
      }
    } catch {
      this.events.error(`Could not load "${item.name}".`);
      return;
    }
    if (this.disposed || !model) return;
    root.add(model);
    const outline = makeOutline(item.size);
    outline.position.y = item.size[1] / 2;
    root.add(outline);
    const shadow = contactShadow(item.size[0], item.size[2]);
    shadow.visible = this.renderMode !== 'model';
    root.add(shadow);
    this.scene.add(root);
    this.added.set(item.uid, { item, root, model, outline, shadow });
    if (selectIt) {
      this.select('added', item.uid);
      this.events.changed();
    }
  }

  /** Change the real-world size of the selected added item (metres). */
  resizeSelected(size: [number, number, number]): void {
    if (this.selected?.kind !== 'added') return;
    const en = this.added.get(this.selected.id)!;
    const clamped = size.map((v) => THREE.MathUtils.clamp(v || 0.01, 0.01, 8)) as [number, number, number];
    if (en.item.kind === 'procedural' && en.model) {
      en.root.remove(en.model);
      disposeTree(en.model);
      en.model = buildProcedural(en.item.catalogId!, clamped, en.item.color ?? '#999999');
      en.root.add(en.model);
      en.item.size = clamped;
    } else if (en.model) {
      en.model.scale.set(1, 1, 1);
      en.model.position.set(0, 0, 0);
      en.item.size = this.fitModel(en.model, clamped, false);
    }
    en.root.remove(en.outline);
    en.outline = makeOutline(en.item.size);
    en.outline.position.y = en.item.size[1] / 2;
    en.outline.visible = true;
    en.root.add(en.outline);
    en.shadow.scale.set(en.item.size[0] * 1.25, en.item.size[2] * 1.25, 1);
    this.emitSelection();
    this.events.changed();
  }

  recolorSelected(hex: string): void {
    if (this.selected?.kind === 'scanned') {
      const en = this.scanned.get(this.selected.id)!;
      en.edit.color = hex;
      this.buildStandIn(en);
      this.emitSelection();
      this.events.changed();
      return;
    }
    if (this.selected?.kind !== 'added') return;
    const en = this.added.get(this.selected.id)!;
    if (en.item.kind !== 'procedural' || !en.model) return;
    en.item.color = hex;
    en.root.remove(en.model);
    disposeTree(en.model);
    en.model = buildProcedural(en.item.catalogId!, en.item.size, hex);
    en.root.add(en.model);
    this.emitSelection();
    this.events.changed();
  }

  /** Returns false when a door / window copy doesn't fit on its wall. */
  duplicateSelected(): boolean {
    if (this.selected?.kind === 'opening') {
      const op = this.openings.find((o) => o.uid === this.selected!.id);
      if (!op) return true;
      const copy: Opening = { ...op, uid: crypto.randomUUID() };
      const wall = this.design.walls[op.wall];
      const t = this.freeSpot(copy, wall.len, op.t + op.width + 0.3);
      if (t === null) return false;
      copy.t = t;
      this.openings.push(copy);
      this.design.setOpenings(this.openings);
      this.select('opening', copy.uid);
      this.events.changed();
      return true;
    }
    if (this.selected?.kind !== 'added') return true;
    const en = this.added.get(this.selected.id)!;
    const copy: PlacedItem = JSON.parse(JSON.stringify(en.item));
    copy.uid = crypto.randomUUID();
    copy.position = [en.item.position[0] + 0.3, 0, en.item.position[2] + 0.3];
    void this.addItem(copy, true);
    return true;
  }

  // ─────────────────────────────────────────────────────────
  // Doors & windows
  // ─────────────────────────────────────────────────────────

  /** Adds a door / window to the wall the camera faces. Returns false when that wall has no room. */
  addOpening(type: OpeningType): boolean {
    const def = OPENING_DEFAULTS[type];
    const target = this.facedWall();
    // the faced wall first, then the others (longest first)
    const others = this.design.walls
      .filter((w) => w.index !== target?.wall)
      .sort((p, q) => q.len - p.len)
      .map((w) => ({ wall: w.index, t: w.len / 2 }));
    for (const cand of target ? [target, ...others] : others) {
      const wall = this.design.walls[cand.wall];
      const op: Opening = { uid: crypto.randomUUID(), type, wall: cand.wall, t: cand.t, ...def };
      clampOpening(op, wall.len, this.design.height);
      const t = this.freeSpot(op, wall.len, op.t);
      if (t === null) continue;
      op.t = t;
      this.openings.push(op);
      this.design.setOpenings(this.openings);
      this.select('opening', op.uid);
      this.events.changed();
      return true;
    }
    return false;
  }

  updateSelectedOpening(patch: Partial<Pick<Opening, 'width' | 'height' | 'sill'>>): void {
    if (this.selected?.kind !== 'opening') return;
    const op = this.openings.find((o) => o.uid === this.selected!.id);
    if (!op) return;
    Object.assign(op, patch);
    clampOpening(op, this.design.walls[op.wall].len, this.design.height);
    this.design.rebuildWall(op.wall);
    this.placeOpeningProxy(op, true);
    this.emitSelection();
    this.events.changed();
  }

  /** The wall straight ahead (interior face towards the camera) and where the view hits it. */
  private facedWall(): { wall: number; t: number } | null {
    const dir3 = new THREE.Vector3();
    this.camera.getWorldDirection(dir3);
    const d = new THREE.Vector2(dir3.x, dir3.z);
    if (this.viewMode === 'top' || d.length() < 0.2) {
      const p = new THREE.Vector2(this.orbit.target.x, this.orbit.target.z);
      let best: { wall: number; t: number } | null = null, bestD = Infinity;
      for (const w of this.design.walls) {
        const t = THREE.MathUtils.clamp(p.clone().sub(w.a).dot(w.dir), 0, w.len);
        const dist = w.a.clone().addScaledVector(w.dir, t).distanceTo(p);
        if (dist < bestD) {
          bestD = dist;
          best = { wall: w.index, t };
        }
      }
      return best;
    }
    d.normalize();
    const o = new THREE.Vector2(this.camera.position.x, this.camera.position.z);
    let best: { wall: number; t: number } | null = null, bestS = Infinity;
    for (const w of this.design.walls) {
      if (d.dot(w.nIn) >= -0.05) continue; // must see the wall's inside
      const den = d.x * w.dir.y - d.y * w.dir.x;
      if (Math.abs(den) < 1e-6) continue;
      const ao = w.a.clone().sub(o);
      const s = (ao.x * w.dir.y - ao.y * w.dir.x) / den;
      const u = (ao.x * d.y - ao.y * d.x) / den;
      if (s > 0 && u >= 0 && u <= w.len && s < bestS) {
        bestS = s;
        best = { wall: w.index, t: u };
      }
    }
    return best;
  }

  /** Nearest position to `prefer` along the wall where the opening fits without overlapping others. */
  private freeSpot(op: Opening, len: number, prefer: number): number | null {
    const lo = op.width / 2 + 0.05, hi = len - op.width / 2 - 0.05;
    if (hi < lo) return null;
    for (let k = 0; k <= 80; k++) {
      const off = Math.ceil(k / 2) * 0.1 * (k % 2 ? 1 : -1);
      const t = THREE.MathUtils.clamp(prefer + off, lo, hi);
      const test = { ...op, t };
      if (!this.openings.some((o) => o.uid !== op.uid && openingsOverlap(o, test))) return t;
    }
    return null;
  }

  private placeOpeningProxy(op: Opening, rebuildOutline: boolean): void {
    const pose = this.design.openingPose(op);
    if (!pose) return;
    this.openingProxy.position.copy(pose.position);
    this.openingProxy.quaternion.copy(pose.quaternion);
    if (rebuildOutline || !this.openingOutline) {
      if (this.openingOutline) {
        this.openingProxy.remove(this.openingOutline);
        this.openingOutline.geometry.dispose();
      }
      this.openingOutline = makeOutline([op.width + 0.04, op.height + 0.04, 0.04]);
      this.openingProxy.add(this.openingOutline);
    }
    this.openingOutline.visible = true;
    this.openingProxy.updateMatrixWorld(true);
  }

  // ─────────────────────────────────────────────────────────
  // Surfaces: paint + floor
  // ─────────────────────────────────────────────────────────

  private snapshot(mesh: SplatMesh): PaintSnapshot | null {
    const cached = this.paintOriginals.get(mesh);
    if (cached) return cached;
    const packed: any = (mesh as any).packedSplats;
    if (!packed?.forEachSplat) return null;
    const n = packed.numSplats as number;
    const o: PaintSnapshot = {
      centers: new Float32Array(n * 3), scales: new Float32Array(n * 3), quats: new Float32Array(n * 4),
      opac: new Float32Array(n), colors: new Float32Array(n * 3),
    };
    packed.forEachSplat((i: number, c: THREE.Vector3, sc: THREE.Vector3, q: THREE.Quaternion, a: number, col: THREE.Color) => {
      o.centers.set([c.x, c.y, c.z], i * 3);
      o.scales.set([sc.x, sc.y, sc.z], i * 3);
      o.quats.set([q.x, q.y, q.z, q.w], i * 4);
      o.opac[i] = a;
      o.colors.set([col.r, col.g, col.b], i * 3);
    });
    this.paintOriginals.set(mesh, o);
    return o;
  }

  /** Dominant wall colour + brightness, used to decide what is "paint" and what isn't. */
  private wallReference(walls: PaintSnapshot): { color: THREE.Color; meanLum: number } {
    if (this.wallRef) return this.wallRef;
    const n = walls.opac.length;
    // median per channel (robust to windows / artwork)
    const ch = [0, 1, 2].map((k) => {
      const v = new Float32Array(n);
      for (let i = 0; i < n; i++) v[i] = walls.colors[i * 3 + k];
      v.sort();
      return v[Math.floor(n / 2)] ?? 0.8;
    });
    const color = new THREE.Color().setRGB(ch[0], ch[1], ch[2], THREE.LinearSRGBColorSpace);
    const meanLum = Math.max(0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2], 1e-3);
    this.wallRef = { color, meanLum };
    return this.wallRef;
  }

  /** Same hue as the wall (any brightness: shadows / light falloff stay paint), not windows or art. */
  private isWallColored(r: number, g: number, b: number, ref: { color: THREE.Color; meanLum: number }): boolean {
    const sum = r + g + b + 1e-6;
    const rs = ref.color.r + ref.color.g + ref.color.b + 1e-6;
    const dChroma = Math.hypot(r / sum - ref.color.r / rs, g / sum - ref.color.g / rs);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / ref.meanLum;
    return dChroma < 0.04 && lum > 0.35 && lum < 1.6;
  }

  /**
   * Repaints the walls. In the 3D model it's a material colour; in the photo scan the walls — and the
   * wall part of every hole-fill patch — are recoloured keeping the real shading (deferred until the
   * scan is shown, it touches every splat).
   */
  setWallColor(hex: string | null, emit = true): void {
    this.wallColor = hex;
    this.design.setWallColor(hex ?? this.scanWallHex);
    if (this.renderMode === 'scan') this.applySurfaceEdits();
    else this.surfacesDirty = true;
    if (emit) this.events.changed();
  }

  /**
   * Re-derives wall + fill splats from their original snapshots for the current paint / floor state.
   * Fill patches: their wall part follows the paint; their floor part is made transparent when a new
   * floor material is shown (flat splats would otherwise poke through the floor plane at grazing angles).
   */
  private applySurfaceEdits(): void {
    this.surfacesDirty = false;
    const walls = this.surfaces.walls;
    const wallSnap = walls ? this.snapshot(walls) : null;
    const ref = wallSnap ? this.wallReference(wallSnap) : null;
    const target = this.wallColor ? hexToRaw(this.wallColor) : null;
    const hideFloorFill = !!this.floorMaterial;
    const targets: { mesh: SplatMesh; isFill: boolean }[] = [];
    if (walls && wallSnap) targets.push({ mesh: walls, isFill: false });
    for (const en of this.scanned.values()) if (en.fill) targets.push({ mesh: en.fill, isFill: true });

    const c = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), col = new THREE.Color();
    for (const { mesh, isFill } of targets) {
      const o = this.snapshot(mesh);
      const packed: any = (mesh as any).packedSplats;
      if (!o || !packed) continue;
      const n = o.opac.length;
      for (let i = 0; i < n; i++) {
        const r = o.colors[i * 3], g = o.colors[i * 3 + 1], b = o.colors[i * 3 + 2];
        const y = o.centers[i * 3 + 1];
        const floorPart = isFill && y < 0.02;
        const paint = !!target && !!ref && !floorPart && this.isWallColored(r, g, b, ref);
        c.fromArray(o.centers, i * 3);
        sc.fromArray(o.scales, i * 3);
        q.fromArray(o.quats, i * 4);
        if (paint) {
          const k = THREE.MathUtils.clamp((0.2126 * r + 0.7152 * g + 0.0722 * b) / ref!.meanLum, 0.3, 1.5);
          col.setRGB(Math.min(1, target!.r * k), Math.min(1, target!.g * k), Math.min(1, target!.b * k), THREE.LinearSRGBColorSpace);
        } else {
          col.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
        }
        packed.setSplat(i, c, sc, q, floorPart && hideFloorFill ? 0 : o.opac[i], col);
      }
      packed.needsUpdate = true;
      (mesh as any).needsUpdate = true;
    }
  }

  setFloorMaterial(id: string | null, emit = true): void {
    this.floorMaterial = id;
    const scanMode = this.renderMode === 'scan';
    const floorSplat = this.surfaces.floor;
    const tex = id ? floorTexture(id) : null;
    this.design.setFloor(tex, this.scanFloorHex, this.data.colors?.floorType);
    if (!id || !tex) {
      this.floorMaterial = null;
      if (this.floorPlane) this.floorPlane.visible = false;
      if (floorSplat) floorSplat.visible = scanMode;
    } else {
      const [x0, , z0] = this.data.room.boundsMin;
      const [x1, , z1] = this.data.room.boundsMax;
      const w = x1 - x0 + 0.1, d = z1 - z0 + 0.1;
      if (!this.floorPlane) {
        this.floorPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.65 }));
        this.floorPlane.rotation.x = -Math.PI / 2;
        this.scene.add(this.floorPlane);
      }
      this.floorPlane.scale.set(w, d, 1);
      // above floor splats (y≈0) and floor fills (y=0.003), below rugs (≥0.005)
      this.floorPlane.position.set((x0 + x1) / 2, 0.0045, (z0 + z1) / 2);
      const map = tex.texture.clone();
      map.needsUpdate = true;
      map.repeat.set(w / tex.tileM, d / tex.tileM);
      const m = this.floorPlane.material as THREE.MeshStandardMaterial;
      m.map?.dispose();
      m.map = map;
      m.needsUpdate = true;
      this.floorPlane.visible = scanMode;
      if (floorSplat) floorSplat.visible = false;
    }
    if (scanMode) this.applySurfaceEdits();
    else this.surfacesDirty = true;
    if (emit) this.events.changed();
  }

  // ─────────────────────────────────────────────────────────
  // Measuring
  // ─────────────────────────────────────────────────────────

  setTool(tool: Tool): void {
    this.tool = tool;
    if (tool === 'measure') this.deselect();
    else this.clearMeasure();
  }

  clearMeasure(): void {
    this.measurePts = [];
    this.measureGroup.clear();
    this.measureLabel.style.display = 'none';
    this.events.measure(null);
  }

  private addMeasurePoint(p: THREE.Vector3): void {
    if (this.measurePts.length >= 2) this.clearMeasure();
    this.measurePts.push(p.clone());
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 12), new THREE.MeshBasicMaterial({ color: OUTLINE_OK, depthTest: false }));
    dot.renderOrder = 1000;
    dot.position.copy(p);
    this.measureGroup.add(dot);
    if (this.measurePts.length === 2) {
      const [a, b] = this.measurePts;
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([a, b]),
        new THREE.LineBasicMaterial({ color: OUTLINE_OK, depthTest: false }),
      );
      line.renderOrder = 1000;
      this.measureGroup.add(line);
      this.events.measure(a.distanceTo(b));
    }
  }

  private updateMeasureLabel(): void {
    if (this.measurePts.length !== 2) return;
    const [a, b] = this.measurePts;
    const mid = a.clone().add(b).multiplyScalar(0.5).project(this.camera);
    if (mid.z > 1) {
      this.measureLabel.style.display = 'none';
      return;
    }
    const d = a.distanceTo(b);
    this.measureLabel.textContent = d >= 1 ? `${d.toFixed(2)} m` : `${Math.round(d * 100)} cm`;
    this.measureLabel.style.display = 'block';
    this.measureLabel.style.left = `${((mid.x + 1) / 2) * this.container.clientWidth}px`;
    this.measureLabel.style.top = `${((1 - mid.y) / 2) * this.container.clientHeight}px`;
  }

  // ─────────────────────────────────────────────────────────
  // Capture / state / dispose
  // ─────────────────────────────────────────────────────────

  /** JPEG of the current view without UI helpers (for the photoreal render). */
  async captureView(): Promise<Blob> {
    const prev = { overlay: this.overlay.visible, outlines: [] as [THREE.Object3D, boolean][] };
    this.overlay.visible = false;
    const lines = [...this.scanned.values(), ...this.added.values()].map((en) => en.outline);
    if (this.openingOutline) lines.push(this.openingOutline);
    for (const o of lines) {
      prev.outlines.push([o, o.visible]);
      o.visible = false;
    }
    if (this.selected?.kind === 'scanned') {
      const en = this.scanned.get(this.selected.id);
      if (en?.mesh) en.mesh.recolor = new THREE.Color(1, 1, 1);
    }
    this.draw();
    const blob = await new Promise<Blob>((resolve, reject) =>
      this.renderer.domElement.toBlob((b) => (b ? resolve(b) : reject(new Error('capture failed'))), 'image/jpeg', 0.92),
    );
    this.overlay.visible = prev.overlay;
    for (const [o, v] of prev.outlines) o.visible = v;
    if (this.selected?.kind === 'scanned') {
      const en = this.scanned.get(this.selected.id);
      if (en?.mesh) en.mesh.recolor = new THREE.Color(1.0, 0.88, 0.62);
    }
    return blob;
  }

  getEdits(): ScanEdits {
    const objects: Record<string, ObjectEdit> = {};
    for (const [id, en] of this.scanned) {
      const e: ObjectEdit = {};
      if (en.edit.hidden) e.hidden = true;
      if (en.edit.position) {
        e.position = en.edit.position;
        e.rotationY = en.edit.rotationY ?? 0;
      }
      if (en.edit.color) e.color = en.edit.color;
      if (Object.keys(e).length) objects[id] = e;
    }
    return {
      objects,
      added: [...this.added.values()].map((a) => a.item),
      wallColor: this.wallColor,
      floorMaterial: this.floorMaterial,
      openings: this.openings.map((o) => ({ ...o })),
    };
  }

  get currentWallColor(): string | null {
    return this.wallColor;
  }

  get currentFloorMaterial(): string | null {
    return this.floorMaterial;
  }

  /** Floor area of the room outline, m². */
  get floorArea(): number {
    return polygonArea(this.design.poly);
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObs.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    this.transform.detach();
    this.transform.dispose();
    this.orbit.dispose();
    for (const s of Object.values(this.surfaces)) s?.dispose();
    for (const en of this.scanned.values()) {
      en.mesh?.dispose();
      en.fill?.dispose();
    }
    this.design.dispose();
    this.composer?.dispose();
    this.envTex?.dispose();
    this.skyTex.dispose();
    for (const sc of [this.scene, this.overlay]) {
      sc.traverse((o: any) => {
        o.geometry?.dispose?.();
        if (o.material && !Array.isArray(o.material)) {
          o.material.map?.dispose?.();
          o.material.dispose?.();
        }
      });
    }
    this.renderer.dispose();
    canvas.remove();
    this.measureLabel.remove();
    this.dimLabels.forEach((el) => el.remove());
    this.areaLabel.remove();
  }
}
