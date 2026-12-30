import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { freeFused, fuseParts, partFaces } from './fuse-parts';
import { PHONE, SHADOW_MAP, SKY, weakGraphics } from './stage-look';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { floorPhoto, floorTexture } from './floor-materials';
import { loadSurfaces, metreUVs, onSurfaceLoaded, paintedMaterial, plasterMaterial, surfaced } from './surfaces';
import { RoomShade } from './room-shade';
import { RoomSight } from './room-sight';
import { buildStairs, cutOut, OpenAir, railing, walkThrough } from './open-air';
import { ApartmentDesign, ApartmentSpec, AptDetected, AptFurniture, AptOpening, AptRoom, AptWall, FloorId, FurnitureId, FurnitureModel, Rect } from '../models/apartment.model';
import { buildFurniture } from './apartment-fixtures';
import { familyOf, pieceOf, isFrame, isScreen } from './apartment-catalog';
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
  /**
   * Where the picture quality starts: 0 = everything, 1 = fewer window lights and plain mirrors, 2 = also fewer
   * pixels. Left out, phones start at 1 and the rest at 0. It steps down by itself when frames come slowly.
   */
  quality?: 0 | 1 | 2;
  /** Everything is loaded and the first picture is on the screen. */
  onReady?: () => void;
  onRoomClick?: (roomId: string) => void;
  onRoomChange?: (roomId: string | null) => void;
  onSelect?: (piece: AptFurniture | null) => void;
  /** A piece was clicked while not editing (e.g. to open the editor on it). */
  onPieceClick?: (pieceId: string) => void;
  onChange?: (design: ApartmentDesign) => void;
  onMessage?: (text: string) => void;
  /** Whoever walks stepped out of the home, or back in. */
  onOutsideChange?: (outside: boolean) => void;
}

interface RoomFinish { wallColor: string; floor: FloorId; floorColor: string }
interface Snapshot { furniture: AptFurniture[]; finishes: [string, RoomFinish][]; style?: { preset: string; palette: string } }
interface Box2 { x0: number; z0: number; x1: number; z1: number }
interface PlaceOptions { size?: [number, number, number]; color?: string; yaw?: number; y?: number; near?: [number, number]; room?: string; model?: string; name?: string }
/** A floor-standing piece someone walks around: its centre, the cos / sin of its turn, half width and depth, and how high it stands. */
interface WindowSpot { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; room: string | null; gain?: number }
interface Obstacle { id: string; x: number; z: number; c: number; s: number; hw: number; hd: number; top: number }

const WALL_TOP = '#4b4944';
const OUTSIDE_FACE = '#e7e3da';
/** How far around the home someone can walk (m): the garden ends in a hedge there. */
const YARD = 8;
/** The sky over the garden: at the horizon and overhead. */
const SKY_DOME: Record<TimeOfDay, [string, string]> = { day: ['#e3edf1', '#8fb9dc'], golden: ['#f7dcb4', '#93a5c6'] };
const CUT_HEIGHT = 1.15;
const EYE = 1.6;
/** How far the shaft over a flight of stairs goes on above the ceiling (m). */
const SHAFT = 1.3;
/** How close a walker's centre comes to furniture (m). */
const BODY = 0.2;
/** Seats slide under tables: these pairs may overlap. */
const SEATS = new Set<FurnitureId>(['chair', 'stool', 'bench', 'ottoman', 'office-chair', 'bar-stool']);
/** What small things can stand on, and where each kind of small thing goes first. */
const HOSTS = new Set<FurnitureId>(['coffee-table', 'side-table', 'dining-table', 'round-table', 'desk', 'console-table', 'nightstand', 'dresser', 'sideboard', 'tv-unit', 'shoe-rack', 'kitchen-counter', 'kitchen-island', 'vanity', 'washer', 'dishwasher', 'piano', 'fireplace']);
const HOST_FIRST: Partial<Record<FurnitureId, FurnitureId[]>> = {
  tv: ['tv-unit', 'sideboard', 'dresser', 'console-table'],
  'table-lamp': ['nightstand', 'side-table', 'console-table', 'sideboard', 'dresser', 'desk'],
  microwave: ['kitchen-counter', 'kitchen-island'],
  laptop: ['desk', 'dining-table', 'round-table', 'coffee-table'],
  vase: ['dining-table', 'round-table', 'console-table', 'sideboard', 'coffee-table'],
  books: ['coffee-table', 'side-table', 'nightstand', 'desk'],
  candles: ['coffee-table', 'fireplace', 'sideboard', 'dining-table'],
  'plant-small': ['side-table', 'sideboard', 'dresser', 'desk', 'console-table', 'tv-unit'],
};
const TABLES = new Set<FurnitureId>(['dining-table', 'round-table', 'desk', 'kitchen-island', 'coffee-table', 'kitchen-counter']);

/**
 * Light inside the home when it is walked: the roof is on, so the sun only comes in through the windows (and
 * is stronger and lower, to throw long patches across the floor), the even light from above is turned down,
 * and each window glows into its room. `sun` multiplies the overview's sun; `up` is the sun's height in degrees.
 */
const INDOOR: Record<TimeOfDay, { sun: number; hemi: number; env: number; window: number; windowColor: number; up: number; sky: [number, number, number]; bounce: number }> = {
  day: { sun: 3.5, hemi: 0.38, env: 0.3, window: 3.8, windowColor: 0xfff3e2, up: 32, sky: [1.5, 1.5, 1.5], bounce: 1.3 },
  golden: { sun: 3.4, hemi: 0.32, env: 0.27, window: 3.2, windowColor: 0xffd9b3, up: 17, sky: [1.5, 1.15, 0.83], bounce: 1.6 },
};
/**
 * Walked, the home is shown the way a camera would take it: bright windows and sun patches roll off softly
 * instead of clipping to flat white. The views from above keep the plain mapping that leaves colours as chosen.
 */
const WALK_EXPOSURE = 1.0;
/** Light the sunlit floor throws back up into the room: how many patches of it glow, for each picture quality. */
const BOUNCE_LIGHTS = [1, 1, 0] as const;
/** The colour of that light (sun off a wooden floor), and of the light from below in general while indoors. */
const BOUNCE_COLOR = 0xe2c19b;
/** Out in the garden the whole sky lights the home again: the light from above while someone walks outside. */
const OUTDOOR_HEMI = 0.95;
/**
 * The photo around the garden ("Noon Grass", Poly Haven, CC0): a picture of everything around one spot on a
 * lawn. Its top `crop` is kept (from straight up to well under the horizon). `sunAt` is the place across
 * the picture that is turned to where the home's sun stands: its sun is overhead, so that is its most open
 * stretch of sky, in front of the sunny windows. `eye` is the height in metres it was taken from: the part
 * under the horizon is laid flat on the ground from there, so the grass lies where grass would.
 */
const SKY_PHOTO = { crop: 0.7, sunAt: 0.45, eye: 1.6 };
/** How many windows light the rooms at once, for each picture quality. */
const WINDOW_LIGHTS = [2, 2, 0] as const;
/** Mirrors that show the room (the rest are plain silver): only at the best picture quality, the nearest few. */
const LIVE_MIRRORS = 1;
/** Milliseconds a frame may take where it is measured: well under a screen's 16, since a laptop slows down once it is warm. */
const FRAME_MS = 11;
/** Up to here a picture with every pixel of the screen is kept: it is the sharpest there is, and a chip that has just woken up measures slower than it is. */
const FULL_MS = 17;
/** Seconds the window lights take to fade over from one room to the next. */
const FADE = 0.4;
/** The finest picture that is drawn: 4K. */
const MAX_PIXELS = 3840 * 2160;
const SNAPSHOT_WIDTH = 3840;
const MIRROR_KINDS = new Set<FurnitureId>(['mirror', 'mirror-round', 'floor-mirror']);

let lawn: THREE.CanvasTexture | null = null;
/** Mown grass, drawn once: flecks of lighter and darker green, so lawn and hedge are not one flat colour. */
function lawnTexture(): THREE.CanvasTexture {
  if (lawn) return lawn.clone();
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  let s = 5;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < size * size; i++) {
    const k = 0.8 + r() * 0.4, warm = r() * 0.12;
    img.data[i * 4] = Math.min(255, (118 + warm * 90) * k);
    img.data[i * 4 + 1] = Math.min(255, 134 * k);
    img.data[i * 4 + 2] = Math.min(255, (70 - warm * 60) * k);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < 900; i++) {
    ctx.strokeStyle = r() > 0.5 ? 'rgba(60,84,34,0.35)' : 'rgba(170,186,104,0.3)';
    ctx.lineWidth = 1;
    const x = r() * size, y = r() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * 5, y + 3 + r() * 6);
    ctx.stroke();
  }
  lawn = new THREE.CanvasTexture(canvas);
  lawn.wrapS = lawn.wrapT = THREE.RepeatWrapping;
  lawn.colorSpace = THREE.SRGBColorSpace;
  lawn.anisotropy = 4;
  return lawn.clone();
}

let contact: THREE.CanvasTexture | null = null;
/** The soft shadow under a piece of furniture: solid in the middle third, fading out over the outer thirds. */
function contactTexture(): THREE.CanvasTexture {
  if (contact) return contact;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const ramp = (t: number) => { const k = Math.min(1, Math.min(t, 1 - t) * 3); return k * k * (3 - 2 * k); };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = 255 * ramp((x + 0.5) / size) * ramp((y + 0.5) / size);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  contact = new THREE.CanvasTexture(canvas);
  contact.colorSpace = THREE.NoColorSpace;
  return contact;
}


export class ApartmentEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private shade: RoomShade;
  private readonly air: OpenAir;
  private sight: RoomSight;
  private shell = new THREE.Group();          // floors, walls, ceilings: rebuilt when a finish changes
  private ceilingGroup = new THREE.Group();
  /** Around the home in the walk-in view: lawn, terrace, hedge and trees, the roof, the sky. */
  private yard = new THREE.Group();
  private roof = new THREE.Group();
  /** Unseen slabs where the roof is: they keep the sun out of the rooms even while the roof itself is hidden. */
  private roofShade = new THREE.Group();
  /** The glow of the windows into the rooms: a fixed set of lights, moved to the windows nearest whoever walks. */
  private windowLights: THREE.RectAreaLight[] = [];
  private windowRunList: WindowSpot[] | null = null;
  /** False until the first set of shader programs is there: nothing is drawn before, so the page never freezes on them. */
  private ready = false;
  private warmed = false;
  private bounceLights: THREE.RectAreaLight[] = [];
  private windowSpots: WindowSpot[] | null = null;
  private sunAzimuth: [number, number] | null = null;
  private ground: THREE.Mesh | null = null;
  private skyDome: THREE.Mesh | null = null;
  private skyPhoto: THREE.Mesh | null = null;
  private skyAsked = false;
  private lawnPhoto: THREE.Mesh | null = null;
  private trees = new THREE.Group();
  private hedge = new THREE.Group();
  private furnitureGroup = new THREE.Group();
  private floorMeshes: THREE.Mesh[] = [];
  private solidMeshes: THREE.Object3D[] = [];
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
  /** When the picture last changed, when it was last drawn, and the camera it was drawn with. */
  private still = { since: 0, drawn: 0, seen: new THREE.Matrix4(), fov: 0, moved: true, placed: 0 };
  /** The most points a picture may have on this device (see tryOut). The same for moving and standing still. */
  private pixels = MAX_PIXELS;
  /** Too slow even so: the quality goes down as soon as the walk is over. */
  private simplerSoon = false;
  /** Picture quality in use (see EngineOptions.quality) and the frame times it is judged by. */
  private quality: 0 | 1 | 2 = 0;
  private pace = { n: 0, slow: 0, sum: 0, skip: 1500, before: false };
  /** A surface chosen later on arrives after the picture was drawn. */
  private offSurface = onSurfaceLoaded(() => this.wake());
  /** The even light that belongs to where the walker is (see fadeLights). */
  private even = { hemi: 1, env: 0.45, ground: new THREE.Color(0xcfc4b6) };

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
  private drag: { id: string; level: number; wall: boolean; dx: number; dz: number; start: [number, number]; yaw0: number; y0: number; riders: { id: string; dx: number; dz: number }[]; valid: boolean; why: string } | null = null;
  /** Fingers on the picture, and how far apart two of them were (walk-in view: they zoom). */
  private fingers = new Map<number, [number, number]>();
  private pinch = 0;
  /** The on-screen stick: x turns (right is positive), y walks (forwards is positive), each −1…1. */
  private stick = { x: 0, y: 0 };
  /** The piece last moved a step and when: a run of steps is one thing to undo. */
  private lastNudge = { id: '', t: 0 };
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
  /** Walk-in view: whoever walks is in the garden, not in a room. */
  outside = false;
  /** How far an arrow key moves the selected piece (m). */
  nudgeStep = 0.05;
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
    // drawn straight to the screen, its edges smoothed by the graphics chip: nothing is added afterwards that could flicker
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.air = new OpenAir(spec);
    this.shade = new RoomShade(spec, this.air);
    this.sight = new RoomSight(spec, this.air);
    // a computer without a real graphics card starts one step down, and does not have to find that out by stuttering first
    if (options.quality === undefined && this.quality === 0 && weakGraphics(this.renderer.getContext())) this.quality = 1;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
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
    this.scene.add(this.shell, this.furnitureGroup, this.selBox, this.yard);
    this.buildShell();
    this.buildAllFurniture();
    this.buildYard();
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
    setTimeout(() => this.prepare()); // once whoever made the engine has set it up (low walls, visitor, ...)
  }

  /**
   * Has the shader programs built before the first picture is drawn. Where the browser can, that happens
   * beside the page and not in it, so the page stays alive meanwhile. Straight after, the programs of the
   * walked view (its own set: the window lights change every one of them) are built the same way, so that
   * stepping into a room does not stop to build them.
   */
  private prepare(): void {
    if (this.disposed) return;
    const start = () => {
      if (this.ready || this.disposed) return;
      this.ready = true;
      this.touch();
      this.options.onReady?.();
      setTimeout(() => this.warmWalk(), 300);
    };
    const giveUp = setTimeout(start, 8000); // never leave the stage empty
    // the photographed surfaces too: they would otherwise turn up one by one in the finished picture
    Promise.all([this.compileScene(), this.loadPictures()]).then(() => { clearTimeout(giveUp); start(); }, () => { clearTimeout(giveUp); start(); });
  }

  /** Fetches every surface the home uses and hands it to the graphics chip, so that no first look at a room has to wait for it. */
  private async loadPictures(): Promise<void> {
    const floors = [...this.finishes.values()].map((f) => floorPhoto(f.floor).then((p) => (p ? [p.map, p.normalMap, p.roughnessMap] : [])));
    const all = new Set(await loadSurfaces(this.scene));
    for (const list of await Promise.all(floors)) for (const t of list) all.add(t);
    if (!this.disposed) for (const t of all) this.renderer.initTexture(t);
  }

  /** Builds the programs for the scene as it is lit and shown right now. */
  private compileScene(): Promise<unknown> {
    try {
      return this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      return Promise.resolve();
    }
  }

  private warmWalk(): void {
    if (this.disposed || this.warmed || this.view === 'room') return;
    this.warmed = true;
    const view = this.view;
    this.view = 'room'; // lit as when walked, for the length of this call only
    this.applyLight();
    void this.compileScene().catch(() => undefined).then(() => this.tryOut());
    this.view = view;
    this.applyLight();
    if (!this.skyAsked) this.loadSky();
  }

  /**
   * Draws a room as it will be walked a few times, unseen, and measures it: from then on every picture has as many
   * points as this device draws with ease. Settled beforehand and once, so that the picture never gets finer or
   * coarser while someone looks around.
   */
  private tryOut(): void {
    if (this.disposed || this.leader || this.view === 'room' || this.anim || this.quality === 2) return;
    const { view, activeRoom } = this, cam = this.spec.cameras[0];
    if (!cam) return;
    const pos = this.camera.position.clone(), turn = this.camera.quaternion.clone(), fov = this.camera.fov;
    const gl = this.renderer.getContext(), px = new Uint8Array(4);
    this.view = 'room';
    this.activeRoom = cam.room;
    this.dressForView();
    this.camera.position.set(cam.position[0], EYE, cam.position[2]);
    this.camera.lookAt(...cam.target);
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    const times: number[] = [], t0 = performance.now();
    while (times.length < 5 || (performance.now() - t0 < 220 && times.length < 24)) {
      const t = performance.now();
      this.render();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits until the frame is really there
      times.push(performance.now() - t);
    }
    this.view = view;
    this.activeRoom = activeRoom;
    this.camera.position.copy(pos);
    this.camera.quaternion.copy(turn);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.dressForView();
    const ms = Math.min(...times.slice(times.length >> 1)); // the first ones wake the chip up
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2()), drawn = size.x * size.y;
    if (ms > FULL_MS) {
      // about a quarter of a frame does not depend on its size
      const share = Math.max(0.1, (FRAME_MS - ms * 0.25) / (ms * 0.75));
      this.fitPixels(drawn * share);
    }
    this.render(); // the picture that belongs here again, before the page shows anything
  }

  /** Limits the points of a picture; a device that would get too coarse a one from that gets a simpler one instead. */
  private fitPixels(points: number): void {
    const least = Math.max(1, this.container.clientWidth) * Math.max(1, this.container.clientHeight) * 0.8;
    this.pixels = Math.min(MAX_PIXELS, Math.max(least, points));
    const next = (this.quality + 1) as 1 | 2;
    if (points < least * 0.4 && next <= 2) {
      // without the window lights every shader program is another one: not in the middle of a walk, which it would stop
      if (this.view === 'room' && WINDOW_LIGHTS[next] !== WINDOW_LIGHTS[this.quality]) this.simplerSoon = true;
      else { this.setQuality(next); return; }
    }
    this.resize();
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
    this.touch();
    for (const room of this.spec.rooms) this.buildFloor(room);

    const solidMat = this.cached('solid', () => this.clip(new THREE.MeshStandardMaterial({ color: '#d9d5cc', roughness: 0.9 })));
    const topMat = this.cached('wall-top', () => this.clip(new THREE.MeshStandardMaterial({ color: WALL_TOP, roughness: 0.9 })));
    for (const [x0, z0, x1, z1] of [...this.spec.solids, ...(this.spec.columns ?? [])]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, Hc, z1 - z0), [solidMat, solidMat, topMat, solidMat, solidMat, solidMat]);
      m.position.set((x0 + x1) / 2, Hc / 2, (z0 + z1) / 2);
      m.castShadow = m.receiveShadow = true;
      this.shell.add(m);
      this.solidMeshes.push(m);
    }
    const byWall = new Map<string, AptOpening[]>();
    for (const o of this.spec.openings) byWall.set(o.wall, [...(byWall.get(o.wall) ?? []), o]);
    for (const w of this.spec.walls) this.buildWall(w, (byWall.get(w.id) ?? []).sort((a, b) => a.t - b.t));
    this.buildStairs(H, Hc);

    this.ceilingGroup = new THREE.Group();
    const ceilMat = this.cached('ceiling', () => this.shade.on(plasterMaterial('#f7f6f2', { ceiling: true })));
    const wells = this.wells();
    for (const room of this.spec.rooms) {
      if (this.air.sky(room.id)) continue;
      for (const [x0, z0, x1, z1] of cutOut(room.rects, wells)) {
        const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), ceilMat);
        c.rotation.x = Math.PI / 2; // looks down
        c.position.set((x0 + x1) / 2, H, (z0 + z1) / 2);
        this.ceilingGroup.add(c);
      }
    }
    // stairs go on up: a shaft over them instead of the ceiling
    for (const [x0, z0, x1, z1] of wells) {
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, SHAFT, z1 - z0), this.cached('shaft', () => { const m = plasterMaterial('#f1eee7'); m.side = THREE.BackSide; return m; }));
      shaft.position.set((x0 + x1) / 2, H + SHAFT / 2, (z0 + z1) / 2);
      shaft.geometry.deleteAttribute('uv1');
      const idx = shaft.geometry.index!, keep = [...idx.array].filter((_, i) => Math.floor(i / 6) !== 3); // open at the bottom
      shaft.geometry.setIndex(keep);
      shaft.geometry.clearGroups();
      this.ceilingGroup.add(shaft);
    }
    metreUVs(this.ceilingGroup);
    fuseParts(this.ceilingGroup);
    this.ceilingGroup.visible = this.view === 'room';
    this.shell.add(this.ceilingGroup);
  }

  /**
   * What is around the home when someone walks it: a lawn with a paved terrace along the walls, a hedge where
   * the walk ends, a few trees behind it, a flat roof and the sky. Hidden in the views from above.
   */
  private buildYard(): void {
    const [x0, z0, x1, z1] = this.spec.bounds;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const H = this.spec.wallHeight;
    const flat = (geo: THREE.BufferGeometry, color: string, y: number) => {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(cx, y, cz);
      m.receiveShadow = true;
      this.yard.add(m);
      return m;
    };
    this.ground = flat(new THREE.CircleGeometry(150, 48), '#ffffff', -0.03);
    const grass = lawnTexture();
    grass.repeat.setScalar(100); // the circle is 300 m across: the drawing repeats every 3 m
    Object.assign(this.ground.material as THREE.MeshStandardMaterial, { map: grass });
    // paving along the walls, but not around a home with a balcony: seen through its railing it would look like a board
    if (!this.spec.walls.some((w) => this.air.role(w) === 'railing')) flat(new THREE.PlaneGeometry(x1 - x0 + 3.4, z1 - z0 + 3.4), '#d6d1c4', -0.012);

    const ex = (x1 - x0) / 2 + YARD, ez = (z1 - z0) / 2 + YARD;
    const leafy = lawnTexture();
    leafy.repeat.set(9, 0.5);
    const hedge = new THREE.MeshStandardMaterial({ color: '#8fa37c', roughness: 1, map: leafy });
    const sides: [number, number, number, number][] = [[ex * 2 + 1.2, 0.6, 0, -ez - 0.3], [ex * 2 + 1.2, 0.6, 0, ez + 0.3], [0.6, ez * 2, -ex - 0.3, 0], [0.6, ez * 2, ex + 0.3, 0]];
    for (const [w, d, px, pz] of sides) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.25, d), hedge);
      m.position.set(cx + px, 0.6, cz + pz);
      m.receiveShadow = true;
      this.hedge.add(m);
    }
    this.yard.add(this.hedge);
    const trunk = new THREE.MeshStandardMaterial({ color: '#6b5a48', roughness: 1 });
    const crown = new THREE.MeshStandardMaterial({ color: '#7d9a6c', roughness: 1, flatShading: true });
    const trees: [number, number, number][] = [[-1, -1, 1], [0.15, -1, 0.8], [1, -0.85, 1.15], [1, 0.3, 0.9], [0.7, 1, 1.05], [-0.35, 1, 0.85], [-1, 0.35, 1.1]];
    for (const [ux, uz, k] of trees) {
      const tx = cx + ux * (ex + 2.6), tz = cz + uz * (ez + 2.6);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * k, 0.2 * k, 2.4 * k, 8), trunk);
      stem.position.set(tx, 1.2 * k, tz);
      const top = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7 * k, 1), crown);
      top.position.set(tx, 3.5 * k, tz);
      top.scale.y = 1.15;
      this.trees.add(stem, top);
    }
    this.yard.add(this.trees);

    // a flat roof over every room, a little past the outside walls. It casts no shadow: the rooms stay as bright as from above
    const over = Math.max(0.2, ...this.spec.walls.filter((w) => w.exterior).map((w) => w.thickness)) + 0.3;
    const roofed = this.spec.rooms.filter((r) => !this.air.sky(r.id)), wells = this.wells();
    const roofMat = new THREE.MeshStandardMaterial({ color: '#cdc8bb', roughness: 0.95 });
    for (const room of roofed) {
      for (const [a, b, c, d] of cutOut(room.rects.map(([a, b, c, d]): Rect => [a - over, b - over, c + over, d + over]), wells)) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(c - a, 0.2, d - b), roofMat);
        m.position.set((a + c) / 2, H + 0.105, (b + d) / 2);
        this.roof.add(m);
      }
    }
    // the stairs come out in a small head of their own on the roof
    for (const [a, b, c, d] of wells) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(c - a + 0.2, SHAFT + 0.06, d - b + 0.2), [roofMat, roofMat, roofMat, new THREE.MeshBasicMaterial({ visible: false }), roofMat, roofMat]);
      m.position.set((a + c) / 2, H + SHAFT / 2 + 0.03, (b + d) / 2);
      this.roof.add(m);
    }
    fuseParts(this.roof);
    this.yard.add(this.roof);
    // its top side throws the shadow: thrown by the underside, the sun reached the few centimetres of wall beside it and drew a bright line under every ceiling
    const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide });
    for (const room of roofed) {
      for (const [a, b, c, d] of room.rects) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(c - a + over * 2, 0.25, d - b + over * 2), unseen);
        m.position.set((a + c) / 2, H + 0.075, (b + d) / 2); // from just under the top of the walls: no slit of light between them
        m.castShadow = true;
        this.roofShade.add(m);
      }
    }
    fuseParts(this.roofShade);
    this.yard.add(this.roofShade);

    const geo = new THREE.SphereGeometry(150, 32, 16);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes['position'].count * 3), 3));
    this.skyDome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }));
    this.skyDome.position.set(cx, 0, cz);
    this.yard.add(this.skyDome);
    this.yard.visible = false;
  }

  /** Colours the sky for the time of day: pale at the horizon, deeper overhead. */
  private paintSky(): void {
    if (!this.skyDome) return;
    const [low, high] = SKY_DOME[this.time].map((c) => new THREE.Color(c));
    const pos = this.skyDome.geometry.attributes['position'] as THREE.BufferAttribute;
    const col = this.skyDome.geometry.attributes['color'] as THREE.BufferAttribute;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      c.copy(low).lerp(high, Math.pow(THREE.MathUtils.clamp(pos.getY(i) / 150, 0, 1), 0.55));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  /**
   * Fetches the photo of sky and trees that stands around the garden, the first time the home is walked. Until
   * it is there (and if it cannot be read) the painted sky and the plain trees stand in for it.
   */
  private loadSky(): void {
    this.skyAsked = true;
    const show = (tex: THREE.Texture) => this.showSky(tex);
    const small = PHONE || this.quality > 0 || this.renderer.capabilities.maxTextureSize < 6144;
    const url = `assets/home-tour/tex/garden-sky${small ? '-small' : ''}.jpg`;
    const plain = () => new THREE.TextureLoader().load(url, show);
    // unpacked beside the page where the browser can: a picture this size would stop it for a moment
    if (typeof createImageBitmap === 'function') {
      new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY' }).load(url, (bitmap) => {
        const tex = new THREE.Texture(bitmap);
        tex.flipY = false; // turned over while unpacking
        tex.needsUpdate = true;
        show(tex);
      }, undefined, plain);
    } else plain();
  }

  private showSky(tex: THREE.Texture): void {
    {
      if (this.disposed) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4; // with its smaller versions: without them the leaves of far trees glitter
      // a ball around the spot the photo was taken from; what lies under the horizon is pulled in onto flat ground
      const R = 149, eye = SKY_PHOTO.eye;
      const geo = new THREE.SphereGeometry(R, 96, 150, 0, Math.PI * 2, 0, Math.PI * SKY_PHOTO.crop);
      const pos = geo.attributes['position'] as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y >= 0) continue;
        const k = eye / -y;
        if (k < 1) pos.setXYZ(i, pos.getX(i) * k, -eye, pos.getZ(i) * k);
      }
      geo.scale(-1, 1, 1); // seen from inside, the right way round
      const [x0, z0, x1, z1] = this.spec.bounds;
      this.skyPhoto = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, fog: false }));
      this.skyPhoto.position.set((x0 + x1) / 2, eye - 0.05, (z0 + z1) / 2);
      this.skyPhoto.frustumCulled = false;
      this.yard.add(this.skyPhoto);
      if (this.skyDome) this.skyDome.visible = false;
      this.trees.visible = this.hedge.visible = false; // the photo has its own
      // the drawn lawn stays to be walked on and to catch the home's shadow, but shows the photo's grass through
      if (this.ground) {
        (this.ground.material as THREE.Material).dispose();
        this.ground.material = new THREE.ShadowMaterial({ opacity: 0.36 });
      }
      this.loadLawn();
      this.applyLight();
    }
  }

  /**
   * The garden itself gets its own grass: a square of the photo's lawn seen from straight above, repeated. Laid
   * flat, the photo is stretched thin close to whoever walks out there; this is sharp underfoot, and fades into
   * the photo a few steps past the end of the garden.
   */
  private loadLawn(): void {
    new THREE.TextureLoader().load('assets/home-tour/tex/lawn.jpg', (tex) => {
      if (this.disposed) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      const [x0, z0, x1, z1] = this.spec.bounds;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const solid = YARD + 2.5, fade = 4.5, tile = 2.4;
      const hw = (x1 - x0) / 2 + solid, hd = (z1 - z0) / 2 + solid;
      const geo = new THREE.PlaneGeometry((hw + fade) * 2, (hd + fade) * 2, 3, 3);
      const pos = geo.attributes['position'] as THREE.BufferAttribute;
      const uv = geo.attributes['uv'] as THREE.BufferAttribute;
      geo.setAttribute('uv1', uv.clone()); // the fade towards the edges keeps the plain thirds
      const inner = (v: number, half: number) => (Math.abs(v) > half + fade - 0.001 ? v : Math.sign(v) * half);
      for (let i = 0; i < pos.count; i++) {
        pos.setXY(i, inner(pos.getX(i), hw), inner(pos.getY(i), hd));
        uv.setXY(i, (cx + pos.getX(i)) / tile, (cz - pos.getY(i)) / tile); // the grass counts in metres on the ground
      }
      const edge = contactTexture().clone();
      edge.channel = 1;
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, alphaMap: edge, transparent: true, depthWrite: false, fog: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(cx, -0.04, cz);
      mesh.renderOrder = -2; // under the home's shadow on the lawn
      mesh.raycast = () => undefined;
      if (this.ground) this.ground.renderOrder = -1;
      this.lawnPhoto = mesh;
      this.touch();
      this.yard.add(mesh);
      this.applyLight();
    });
  }

  /** Ceilings, roof, garden and sky are only there when walking: from above they would hide the rooms. */
  private dressForView(): void {
    const walk = this.view === 'room';
    if (walk && !this.skyAsked) this.loadSky();
    this.furnitureGroup.traverse((o) => { if (o.userData['contact']) o.visible = walk; });
    this.ceilingGroup.visible = walk;
    this.yard.visible = walk;
    if (this.sun) this.applyLight();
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
        // the drawing doubles as relief: joints sit a little lower and catch the light from the windows
        mat = this.cached(`floor:${fin.floor}`, () => {
          const drawn = new THREE.MeshStandardMaterial({ map: tex.texture, roughness: tex.roughness, bumpMap: tex.texture, bumpScale: 0.7 });
          // wood: photographed boards take over from the drawn ones as soon as they have loaded
          // the floor's own texture coordinates count in tiles of the drawing
          if (fin.floor === 'concrete') return this.shade.on(surfaced(drawn, 'concrete', '#a7a49e', { roughness: 0.6, repeat: tex.tileM / 2.5 }));
          if (fin.floor === 'carpet') return this.shade.on(surfaced(drawn, 'boucle', '#b9b0a2', { roughness: 1, relief: 0.8, repeat: tex.tileM / 0.336 }));
          void floorPhoto(fin.floor).then((p) => {
            if (!p || this.disposed) return;
            this.touch();
            Object.assign(drawn, { map: p.map, normalMap: p.normalMap, roughnessMap: p.roughnessMap, bumpMap: null, roughness: 1.15 });
            drawn.color.setRGB(...p.tint);
            drawn.needsUpdate = true;
          });
          return this.shade.on(drawn);
        });
      } else {
        mat = this.cached(`floorc:${fin.floorColor}`, () => this.shade.on(new THREE.MeshStandardMaterial({ color: fin.floorColor, roughness: 0.6 })));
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
    // both faces throw the shadow: thrown by the far one alone, the sun drew a bright line down the corners beside a window
    return this.cached(`wall:${hex}`, () => {
      const m = this.clip(this.shade.on(plasterMaterial(hex)));
      m.shadowSide = THREE.DoubleSide;
      return m;
    });
  }

  /** Where stairs go up through the ceiling. */
  private wells(): Rect[] { return (this.spec.stairs ?? []).filter((s) => !s.below).map((s) => s.rect); }

  private buildStairs(H: number, Hc: number): void {
    const step = this.wallMat('#efece6');
    const tread = this.cached('tread', () => surfaced(new THREE.MeshStandardMaterial({ color: '#a8794d', roughness: 0.55 }), 'wood', '#a8794d', { roughness: 0.55 }));
    for (const s of this.spec.stairs ?? []) {
      const g = buildStairs(s, H, Hc, { step, tread, steel: this.steel(), dark: this.cached('well', () => new THREE.MeshBasicMaterial({ color: '#1d1b19' })) });
      g.updateMatrixWorld(true);
      metreUVs(g);
      fuseParts(g, false);
      this.shell.add(g);
      this.solidMeshes.push(g);
    }
  }

  private steel(): THREE.Material {
    return this.cached('rail-steel', () => new THREE.MeshStandardMaterial({ color: '#3c3f41', metalness: 0.6, roughness: 0.42 }));
  }

  private glassMat(): THREE.Material {
    // plain see-through glass: the kind that bends what is behind it makes the whole home be drawn a second time, every frame
    return this.cached('glass', () => this.clip(new THREE.MeshStandardMaterial({ color: '#e2edf0', roughness: 0.05, transparent: true, opacity: 0.14 })));
  }

  /** The open side of a balcony or a porch. */
  private buildRailing(w: AptWall, openings: AptOpening[]): void {
    const H = this.wallTop(), role = this.air.role(w);
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const dir = new THREE.Vector3((w.b[0] - w.a[0]) / len, 0, (w.b[1] - w.a[1]) / len), normal = new THREE.Vector3(dir.z, 0, dir.x);
    const z = w.rooms[0] === null ? -0.05 : w.rooms[1] === null ? 0.05 : 0; // just outside the balcony's floor
    const group = new THREE.Group();
    const box = (bw: number, h: number, d: number, x: number, y: number, bz: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, h, d), m);
      mesh.position.set(x, y + h / 2, bz);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const kerb = this.cached('kerb', () => new THREE.MeshStandardMaterial({ color: '#bdb8ac', roughness: 0.9 }));
    if (role === 'railing') railing(box, w, len, openings, z, H, { kerb, steel: this.steel(), glass: this.glassMat() });
    // a roof over it stands on posts at its free corners
    if (w.rooms.some((r) => r && !this.air.sky(r))) w.extend.forEach((x, i) => { if (x > 0) box(0.13, H, 0.13, i ? len : 0, 0, z, kerb); });
    if (!group.children.length) return;
    fuseParts(group, false);
    const m4 = new THREE.Matrix4().makeBasis(dir, new THREE.Vector3(0, 1, 0), normal);
    m4.setPosition(w.a[0], 0, w.a[1]);
    group.applyMatrix4(m4);
    this.shell.add(group);
    this.wallMeshes.push({ mesh: group, outward: null, center: new THREE.Vector3((w.a[0] + w.b[0]) / 2, H / 2, (w.a[1] + w.b[1]) / 2) });
  }

  private buildWall(w: AptWall, openings: AptOpening[]): void {
    if (!this.air.tall(w)) return this.buildRailing(w, openings);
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
    const skirtMat = this.cached('skirting', () => paintedMaterial('#f6f4ee', 0.4));

    const group = new THREE.Group();
    group.userData['outsidePos'] = this.air.outdoors(w.rooms[1]);
    // local frame: x along the wall from a, z along the normal → BoxGeometry's +z face looks at rooms[1]
    // `slim`: the end of the wall that reaches into the next one. A hair thinner and shorter than the wall, it stays inside
    // that one: ending on the very same plane, the two showed through each other in flickering stripes.
    const piece = (u0: number, u1: number, y0: number, y1: number, slim = 0) => {
      y0 = Math.min(y0, H); y1 = Math.min(y1, H);
      if (u1 - u0 < 0.005 || y1 - y0 < 0.005) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(u1 - u0, y1 - y0, v1 - v0 - slim * 2), [endMat, endMat, topMat, endMat, posMat, negMat]);
      m.position.set((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      if (slim || y0 > 0.001 || y1 < 0.3) return;
      // a skirting board along the foot of the wall, on each side that is a room
      for (const [room, v] of [[w.rooms[0], v0 - 0.008], [w.rooms[1], v1 + 0.008]] as [string | null, number][]) {
        if (this.air.outdoors(room)) continue;
        const board = new THREE.Mesh(new THREE.BoxGeometry(u1 - u0, 0.11, 0.016), skirtMat);
        board.position.set((u0 + u1) / 2, 0.055, v);
        board.receiveShadow = true;
        group.add(board);
      }
    };
    const hair = 0.003;
    if (w.extend[0] > 0) piece(-w.extend[0] + hair * 1.5, 0, 0, H, hair);
    if (w.extend[1] > 0) piece(len, len + w.extend[1] - hair * 1.5, 0, H, hair);
    // a hair into the next stretch of wall: ending exactly where it begins, the seam between them glitters
    let u = w.extend[0] > 0 ? -0.0006 : 0;
    for (const o of openings) {
      const s = o.t - o.width / 2, e = o.t + o.width / 2;
      piece(u, s, 0, H);
      if (o.sill > 0) piece(s, e, 0, o.sill);
      piece(s, e, Math.min(H, o.sill + o.height), H);
      // cut walls: openings are cut too, and windows that start above the cut are just wall
      if (o.sill < H - 0.08) this.buildOpening(group, { ...o, height: Math.min(o.height, H - o.sill) }, v0, v1, o.sill + o.height > H, this.glazed(w, o));
      u = e;
    }
    piece(u, len + (w.extend[1] > 0 ? 0.0006 : 0), 0, H);
    this.wallDetails(group, w, len, openings, v0, v1);
    metreUVs(group, (Number(w.id.replace(/\D/g, '')) * 0.618) % 1);
    // one mesh a material for the whole wall: built as it is, each stretch of it costs six draw calls
    fuseParts(group, false);

    // local → world: x → dir, z → normal. For Z-running walls that basis is mirrored (negative scale);
    // three.js flips the face winding of mirrored objects itself.
    const m4 = new THREE.Matrix4().makeBasis(dir, new THREE.Vector3(0, 1, 0), normal);
    m4.setPosition(w.a[0], 0, w.a[1]);
    group.applyMatrix4(m4);
    this.shell.add(group);

    const indoors = this.air.indoorSide(w), outward = indoors === null ? null : normal.clone().multiplyScalar(indoors === 1 ? -1 : 1);
    this.wallMeshes.push({ mesh: group, outward, center: new THREE.Vector3((w.a[0] + w.b[0]) / 2, H / 2, (w.a[1] + w.b[1]) / 2) });
  }

  /**
   * The small things every lived-in wall has: a light switch beside each door, on the side the handle is, and a
   * socket low on the longer stretches. Two hand-sized plates each, fused with the wall they sit on.
   */
  private wallDetails(group: THREE.Group, w: AptWall, len: number, openings: AptOpening[], v0: number, v1: number): void {
    if (this.wallTop() < 1.4) return;
    const plate = this.cached('plate', () => new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.35 }));
    const dark = this.cached('plate-dark', () => new THREE.MeshStandardMaterial({ color: '#4c4a46', roughness: 0.6 }));
    const free = (u: number, y: number) => u > 0.12 && u < len - 0.12 && !openings.some((o) => Math.abs(o.t - u) < o.width / 2 + 0.1 && y + 0.08 > o.sill && y < o.sill + o.height);
    const put = (u: number, y: number, side: 1 | -1, socket: boolean) => {
      const v = side > 0 ? v1 : v0;
      const add = (geo: THREE.BufferGeometry, m: THREE.Material, dy: number, out: number) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(u, y + dy, v + side * out);
        mesh.receiveShadow = true;
        group.add(mesh);
      };
      add(new THREE.BoxGeometry(0.082, 0.082, 0.009), plate, 0, 0.0045);
      if (socket) {
        const cup = new THREE.CylinderGeometry(0.02, 0.02, 0.002, 20);
        cup.rotateX(Math.PI / 2);
        add(cup, dark, 0, 0.0095);
      } else add(new THREE.BoxGeometry(0.05, 0.05, 0.006), plate, 0, 0.011);
    };
    for (const side of [1, -1] as const) {
      if (this.air.outdoors(w.rooms[side > 0 ? 1 : 0])) continue;
      for (const o of openings) {
        if (o.type !== 'door') continue;
        const u = o.t + o.width / 2 + 0.17;
        const at = free(u, 1.05) ? u : o.t - o.width / 2 - 0.17;
        if (free(at, 1.05)) put(at, 1.05, side, false);
      }
      const n = Math.floor(len / 2.6);
      for (let i = 0; i < n; i++) {
        const u = (len * (i + 0.5)) / n + side * 0.35;
        if (free(u, 0.3)) put(u, 0.3, side, true);
      }
    }
  }

  /** Doors to a balcony, and sliding doors to the garden, are glass: light comes in through them. */
  private glazed(w: AptWall, o: AptOpening): boolean {
    return this.air.role(w) === 'facade' && !o.entrance && (o.type === 'sliding' || (o.type === 'door' && w.rooms.some((r) => this.air.room(r))));
  }

  /** Door leaf / glass / frames inside an opening, in the wall's local frame. */
  private buildOpening(group: THREE.Group, o: AptOpening, v0: number, v1: number, cut = false, glazed = false): void {
    const s = o.t - o.width / 2, e = o.t + o.width / 2;
    const frameMat = this.cached('frame', () => this.clip(paintedMaterial('#f2f0ea', 0.45)));
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y + h / 2, z);
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
    const vm = (v0 + v1) / 2, T = v1 - v0;
    const f = 0.045;
    if (o.type === 'window') {
      const glass = this.glassMat();
      // white satin frames: dark ones cut the view out of the wall like a picture stuck onto it
      const dark = this.cached('winframe', () => this.clip(new THREE.MeshStandardMaterial({ color: '#f3f2ee', roughness: 0.38 })));
      add(o.width + 0.06, 0.03, T + 0.09, o.t, o.sill - 0.026, vm, frameMat); // the sill board, a little proud of the wall
      add(o.width, o.height, 0.012, o.t, o.sill, vm, glass).castShadow = false; // the sun comes in through it
      add(f, o.height, 0.06, s + f / 2, o.sill, vm, dark);
      add(f, o.height, 0.06, e - f / 2, o.sill, vm, dark);
      if (!cut) add(o.width, f, 0.06, o.t, o.sill + o.height - f, vm, dark);
      add(o.width, f, 0.06, o.t, o.sill, vm, dark);
      const mullions = Math.max(0, Math.round(o.width / 1.1) - 1);
      for (let i = 1; i <= mullions; i++) add(0.035, o.height, 0.05, s + (o.width / (mullions + 1)) * i, o.sill, vm, dark);
      return;
    }
    const post = o.height + (cut ? 0 : 0.05), top = cut ? 0 : 0.02;
    // a little proud of the wall on every side, the side of the doorway too
    add(0.05, post, T + 0.03, s - 0.021, 0, vm, frameMat);
    add(0.05, post, T + 0.03, e + 0.021, 0, vm, frameMat);
    if (!cut) add(o.width + 0.092, 0.05, T + 0.026, o.t, o.height - 0.004, vm, frameMat);
    if (o.type === 'opening') return;
    const leafMat = this.cached(o.entrance ? 'leaf-entrance' : 'leaf', () =>
      this.clip(paintedMaterial(o.entrance ? '#3f4a44' : '#f7f6f2', 0.42)));
    if (o.type === 'garage') {
      // a sectional door, shut: wide panels with a groove between them
      const panel = this.cached('garage-door', () => paintedMaterial('#dcdad3', 0.5)), n = Math.max(1, Math.round((o.height - top) / 0.5)), h = (o.height - top) / n;
      for (let i = 0; i < n; i++) {
        add(o.width, h - 0.012, 0.045, o.t, i * h + 0.006, vm, panel);
        const cells = Math.max(2, Math.round(o.width / 0.7));
        for (let k = 0; k < cells; k++) add(o.width / cells - 0.12, h - 0.16, 0.065, s + (o.width / cells) * (k + 0.5), i * h + 0.08, vm, panel);
      }
      add(o.width, o.height - top, 0.03, o.t, 0, vm, this.steel());
      add(o.width, 0.03, T, o.t, -0.029, vm, this.cached('kerb', () => new THREE.MeshStandardMaterial({ color: '#bdb8ac', roughness: 0.9 })));
      return;
    }
    if (glazed) {
      const glass = this.glassMat(), bar = this.cached('winframe', () => this.clip(new THREE.MeshStandardMaterial({ color: '#f3f2ee', roughness: 0.38 })));
      const pane = (to: THREE.Object3D, w: number, x: number, z: number) => {
        const h = o.height - top, put = (bw: number, bh: number, bd: number, bx: number, by: number, m: THREE.Material) => {
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m);
          mesh.position.set(x + bx, by, z);
          mesh.castShadow = m !== glass;
          to.add(mesh);
          return mesh;
        };
        for (const k of [-1, 1]) put(0.06, h, 0.04, k * (w / 2 - 0.03), h / 2, bar);
        put(w - 0.12, 0.09, 0.04, 0, 0.045, bar);
        if (!cut) put(w - 0.12, 0.06, 0.04, 0, h - 0.03, bar);
        return put(w - 0.12, h - 0.1, 0.012, 0, h / 2 + 0.02, glass);
      };
      if (o.type === 'sliding') {
        // one half slid most of the way behind the other
        const half = o.width / 2 + 0.03;
        pane(group, half, s + half / 2, vm - 0.024);
        pane(group, half, s + half / 2 + o.width * 0.12, vm + 0.024);
        return;
      }
      const swing = new THREE.Group(), lw = o.width - 0.02;
      const glassPane = pane(swing, lw, lw / 2, 0);
      const lever = this.cached('knob', () => new THREE.MeshStandardMaterial({ color: '#b9b4a8', metalness: 0.85, roughness: 0.28 }));
      if (o.height > 1.7) for (const k of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, 0.018), lever); l.position.set(lw - 0.08, 1.03, k * 0.05); swing.add(l); }
      glassPane.userData['leaf'] = true;
      this.doorLeaves.push(glassPane);
      const inPos = !(group.userData['outsidePos'] as boolean);
      swing.position.set(s + 0.01, 0, inPos ? v1 : v0);
      swing.rotation.y = (inPos ? -1 : 1) * Math.PI * 0.46;
      group.add(swing);
      return;
    }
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
    leaf.add(panel);
    if (o.height > 1.7) {
      // two sunk panels framed by a moulding, and a lever handle, on both faces
      const steel = this.cached('knob', () => new THREE.MeshStandardMaterial({ color: '#b9b4a8', metalness: 0.85, roughness: 0.28 }));
      const lw = o.width - 0.02, lh = o.height - top, rail = 0.115, bar = 0.022;
      const parts = new THREE.Group();
      const slab = (bw: number, bh: number, bd: number, x: number, y: number, z: number, m: THREE.Material) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m);
        mesh.position.set(x, y, z);
        mesh.receiveShadow = true;
        parts.add(mesh);
      };
      for (const face of [1, -1]) {
        for (const [y0, y1] of [[0.2, 0.86], [0.98, lh - 0.13]]) {
          const z = face * 0.023, pw = lw - 2 * rail;
          slab(pw, bar, 0.012, lw / 2, y0, z, leafMat); slab(pw, bar, 0.012, lw / 2, y1, z, leafMat);
          slab(bar, y1 - y0, 0.012, rail, (y0 + y1) / 2, z, leafMat); slab(bar, y1 - y0, 0.012, lw - rail, (y0 + y1) / 2, z, leafMat);
        }
        slab(0.04, 0.15, 0.008, lw - 0.065, 1.0, face * 0.024, steel);
        slab(0.016, 0.016, 0.045, lw - 0.065, 1.03, face * 0.045, steel);
        slab(0.12, 0.016, 0.016, lw - 0.117, 1.03, face * 0.066, steel);
      }
      fuseParts(parts);
      leaf.add(parts);
    }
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
    this.sun.shadow.radius = 3;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    RectAreaLightUniformsLib.init();
    for (let i = 0; i < WINDOW_LIGHTS[0]; i++) {
      const l = new THREE.RectAreaLight(0xffffff, 0, 1, 1);
      l.visible = false;
      this.windowLights.push(l);
      this.scene.add(l);
    }
    for (let i = 0; i < BOUNCE_LIGHTS[0]; i++) {
      const l = new THREE.RectAreaLight(BOUNCE_COLOR, 0, 1, 1);
      l.visible = false;
      l.rotation.set(Math.PI / 2, 0, 0); // lying on the floor, shining up
      this.bounceLights.push(l);
      this.scene.add(l);
    }
    this.setTime(this.time, false);
  }

  setTime(t: TimeOfDay, record = true): void {
    this.time = t;
    this.applyLight();
    if (record) this.emitChange();
  }

  /** Every window (and glass door) in an outside wall: its middle on the room's side, the way it faces into the room, and its size. */
  private windows(): WindowSpot[] {
    if (this.windowSpots) return this.windowSpots;
    const out: WindowSpot[] = [];
    for (const o of this.spec.openings) {
      const w = this.spec.walls.find((x) => x.id === o.wall);
      const side = w ? this.air.indoorSide(w) : null;
      if (!w || side === null || (o.type !== 'window' && !this.glazed(w, o))) continue;
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
      const dx = (w.b[0] - w.a[0]) / len, dz = (w.b[1] - w.a[1]) / len;
      const inward = side === 1 ? 1 : -1; // the wall's normal (dz, dx) points at rooms[1]
      const nx = dz * inward, nz = dx * inward;
      out.push({ x: w.a[0] + dx * o.t + nx * 0.06, y: o.sill + o.height / 2, z: w.a[1] + dz * o.t + nz * 0.06, nx, nz, w: o.width, h: o.height, room: w.rooms[side] });
    }
    return (this.windowSpots = out);
  }

  /** Where the sun stands on the compass when the home is walked: where it shines into the most window, at a slant. */
  private sunSide(): [number, number] {
    if (this.sunAzimuth) return this.sunAzimuth;
    let best: [number, number] = [0.81, 0.58], top = 0;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, sx = Math.cos(a), sz = Math.sin(a);
      let score = 0;
      for (const win of this.windows()) {
        const facing = -(win.nx * sx + win.nz * sz); // 1 when the sun stands straight in front of the window
        if (facing > 0.25) score += win.w * win.h * (1 - (facing - 0.72) * (facing - 0.72));
      }
      if (score > top + 1e-6) { top = score; best = [sx, sz]; }
    }
    return (this.sunAzimuth = best);
  }

  /**
   * The windows as the light sees them: every row of windows along one wall of a room counts as one wide
   * window, dimmed by the share of it that is wall. A room with five windows on two walls then needs two
   * lights, not five, and each light costs every pixel of every frame.
   */
  private windowRuns(): WindowSpot[] {
    if (this.windowRunList) return this.windowRunList;
    const groups = new Map<string, WindowSpot[]>();
    for (const w of this.windows()) {
      const key = `${w.room}:${w.nx.toFixed(2)}:${w.nz.toFixed(2)}:${(w.x * w.nx + w.z * w.nz).toFixed(1)}`;
      groups.set(key, [...(groups.get(key) ?? []), w]);
    }
    const out: WindowSpot[] = [];
    for (const list of groups.values()) {
      const f = list[0], ax = -f.nz, az = f.nx; // along the wall
      const at = (w: WindowSpot) => w.x * ax + w.z * az;
      const lo = Math.min(...list.map((w) => at(w) - w.w / 2)), hi = Math.max(...list.map((w) => at(w) + w.w / 2));
      const shift = (lo + hi) / 2 - at(f);
      const glass = list.reduce((a, w) => a + w.w * w.h, 0), h = Math.max(...list.map((w) => w.h));
      out.push({ ...f, x: f.x + ax * shift, z: f.z + az * shift, y: list.reduce((a, w) => a + w.y, 0) / list.length, w: hi - lo, h, gain: glass / ((hi - lo) * h) });
    }
    return (this.windowRunList = out);
  }

  /** Points the window lights at the windows nearest (x, z), those of `room` first. None in the views from above. */
  private aimWindowLights(x: number, z: number, room: string | null, fade = false): void {
    const n = this.view === 'room' ? WINDOW_LIGHTS[this.quality] : 0;
    const lit = !this.openAir; // out in the garden or on the balcony they stay in place but dark: the sky lights the home there
    const k = INDOOR[this.time];
    const order = n ? [...this.windowRuns()].sort((p, q) => (p.room === room ? 0 : 100) + Math.hypot(p.x - x, p.z - z) - ((q.room === room ? 0 : 100) + Math.hypot(q.x - x, q.z - z))) : [];
    // a light that already stands at one of the wanted windows stays there; the others take the windows left over
    const want = order.slice(0, n), left = want.filter((w) => !this.windowLights.some((l) => l.userData['at'] === w));
    this.windowLights.forEach((l, i) => {
      l.visible = i < n; // the same number are on whatever they light, so nothing has to be compiled again on the way
      l.color.set(k.windowColor);
      const at = l.userData['at'] as WindowSpot | undefined;
      const win = at && want.includes(at) ? at : left.shift();
      this.lead(l, win, win && lit ? k.window * (win.gain ?? 1) : 0, fade, () => {
        l.width = win!.w; l.height = win!.h;
        l.position.set(win!.x, win!.y, win!.z);
        l.lookAt(win!.x + win!.nx, win!.y, win!.z + win!.nz);
      });
    });
    // where the sun through the room's biggest sunny windows lands on the floor, the floor glows back up
    const nb = this.view === 'room' ? BOUNCE_LIGHTS[this.quality] : 0;
    const [sx, sz] = this.sunSide(), slope = Math.tan(THREE.MathUtils.degToRad(k.up));
    const sunny = nb ? order.filter((w) => w.room === room && -(w.nx * sx + w.nz * sz) > 0.25).sort((p, q) => q.w * q.h - p.w * p.h) : [];
    this.bounceLights.forEach((l, i) => {
      const win = i < nb ? sunny[i] : undefined;
      l.visible = i < nb;
      this.lead(l, win, win && lit ? k.bounce * (win.gain ?? 1) : 0, fade, () => {
        const reach = win!.y / slope; // how far into the room the middle of the window's light comes down
        l.width = win!.w;
        l.height = Math.min(3, win!.h / slope);
        l.position.set(win!.x - sx * reach, 0.05, win!.z - sz * reach);
      });
    });
  }

  /** Sends a light to a window: at once, or (`fade`) by dimming it where it is and letting it come up again over there. */
  private lead(l: THREE.RectAreaLight, win: WindowSpot | undefined, strength: number, fade: boolean, place: () => void): void {
    const u = l.userData;
    u['strength'] = strength;
    u['next'] = undefined;
    if (!win) { if (!fade) l.intensity = 0; return; }
    if (!fade || u['at'] === win || l.intensity === 0) {
      place();
      u['at'] = win;
      if (!fade) l.intensity = strength;
      return;
    }
    u['next'] = () => { place(); u['at'] = win; };
  }

  /** One step of the lights that are still on their way. */
  private fadeLights(dt: number): void {
    const e = this.even, h = this.hemi, off = Math.abs(h.intensity - e.hemi) + Math.abs(this.scene.environmentIntensity - e.env);
    if (off > 0) {
      const k = off < 0.004 ? 1 : 1 - Math.exp((-3 * dt) / FADE);
      h.intensity += (e.hemi - h.intensity) * k;
      this.scene.environmentIntensity += (e.env - this.scene.environmentIntensity) * k;
      h.groundColor.lerp(e.ground, k);
      this.wake();
    }
    for (const l of [...this.windowLights, ...this.bounceLights]) {
      const next = l.userData['next'] as (() => void) | undefined, goal = next ? 0 : (l.userData['strength'] as number | undefined) ?? 0;
      if (l.intensity === goal && !next) continue;
      const step = (4 * dt) / (FADE / 2);
      l.intensity = l.intensity < goal ? Math.min(goal, l.intensity + step) : Math.max(goal, l.intensity - step);
      if (next && l.intensity === 0) { next(); l.userData['next'] = undefined; }
      this.wake();
    }
  }

  /** Sets sun, sky and window light for the time of day and for the view: the open model from above, or the roofed home that is walked. */
  private applyLight(fade = false): void {
    // stepping from room to room the sun stays where it is: drawing its shadows again would only make that step stutter
    if (fade) this.wake(); else this.touch();
    const s = SKY[this.time], k = INDOOR[this.time];
    const walk = this.view === 'room';
    const [x0, z0, x1, z1] = this.spec.bounds;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const span = Math.max(x1 - x0, z1 - z0, 4);
    this.scene.background = new THREE.Color(s.bg);
    this.paintSky();
    this.sun.color.set(s.sun);
    this.sun.intensity = s.sunI * (walk ? k.sun : 1);
    this.hemi.color.set(s.hemi);
    // where the window lights are switched off to keep up (the lowest picture quality), the light from above makes up for them
    this.even.hemi = !walk ? s.hemiI : this.openAir ? OUTDOOR_HEMI : k.hemi * (WINDOW_LIGHTS[this.quality] ? 1 : 1.7);
    this.even.env = walk && !this.openAir ? k.env : 0.45;
    this.even.ground.set(walk && !this.openAir ? BOUNCE_COLOR : 0xcfc4b6);
    if (!fade) {
      this.hemi.intensity = this.even.hemi;
      this.scene.environmentIntensity = this.even.env;
      this.hemi.groundColor.copy(this.even.ground);
    }
    this.renderer.toneMapping = walk ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = walk ? WALK_EXPOSURE : 1;
    const [sx, sz] = this.sunSide(), up = THREE.MathUtils.degToRad(k.up);
    if (this.skyPhoto) {
      // the photo is turned so that its sun stands where the home's sun does, and warmed in the evening
      this.skyPhoto.rotation.y = SKY_PHOTO.sunAt * Math.PI * 2 - Math.atan2(sz, sx);
      (this.skyPhoto.material as THREE.MeshBasicMaterial).color.setRGB(...k.sky);
    }
    if (this.lawnPhoto) (this.lawnPhoto.material as THREE.MeshBasicMaterial).color.setRGB(...k.sky);
    const dir: [number, number, number] = walk ? [sx * Math.cos(up), Math.sin(up), sz * Math.cos(up)] : s.dir;
    const who = this.avatarOn ? this.av : { x: this.camera.position.x, z: this.camera.position.z };
    this.aimWindowLights(who.x, who.z, this.activeRoom, fade);
    const d = new THREE.Vector3(...dir).normalize().multiplyScalar(span + 8);
    this.sun.position.set(cx + d.x, d.y, cz + d.z);
    this.sun.target.position.set(cx, 0, cz);
    const half = span * 0.75 + 2;
    Object.assign(this.sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 0.5, far: span * 2 + 30 });
    this.sun.shadow.camera.updateProjectionMatrix();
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
    let g = recipe ? buildModel(recipe, f.size, f.color) : null;
    if (!g) { g = buildFurniture(f.kind, f.size, f.color); partFaces(g); }
    fuseParts(g); // a few meshes a piece, not one for every board and cushion
    this.touch();
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = f.yaw;
    if (f.flip) g.scale.x = -1; // a corner sofa with its corner on the other side
    g.userData['id'] = f.id;
    g.userData['room'] = f.room;
    g.visible = !(this.cut && f.y > CUT_HEIGHT - 0.3); // wall-hung pieces would float above cut walls
    if (f.art && this.art.has(f.art) && isFrame(f.kind)) {
      // the uploaded image, just in front of the frame's own canvas
      const [w, h, d] = f.size;
      const fw = Math.min(0.05, w * 0.08);
      const img = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * fw, h - 2 * fw), new THREE.MeshStandardMaterial({ map: this.artTexture(f.art), roughness: 0.85 }));
      img.position.set(0, h / 2, Math.max(0.02, Math.min(0.04, d)) / 2 + 0.003);
      g.add(img);
    } else if (f.art && this.art.has(f.art) && isScreen(f.kind)) {
      // what is on the screen: the image fills it (cropped to the screen's shape) and glows a little
      const [w, h, d] = f.size;
      const wall = f.kind === 'tv-wall';
      const sw = w - (wall ? 0.022 : 0.02), sh = wall ? h - 0.022 : h * 0.88 - 0.02;
      const tex = this.artTexture(f.art);
      const geo = new THREE.PlaneGeometry(sw, sh);
      const img = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.5 }));
      img.position.set(0, wall ? h / 2 : h - (h * 0.88) / 2, (wall ? Math.min(0.045, Math.max(0.025, d)) / 2 : 0.018) + 0.004);
      img.userData['noShadow'] = true;
      whenLoaded(tex, () => coverUv(geo, sw / sh, tex));
      g.add(img);
    }
    if (!pieceOf(f.kind)?.layer && f.y < 0.05) g.add(this.contactShadow(f.size[0], f.size[2]));
    // curtains let the sun through; everything else throws a shadow
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !o.userData['noShadow'] && f.kind !== 'curtain'; o.receiveShadow = true; } });
    if (MIRROR_KINDS.has(f.kind)) this.addReflection(g, f);
    return g;
  }

  /**
   * The soft dark patch a piece standing on the floor leaves under itself when the rooms are walked. The window
   * lights throw no shadows of their own, and without it furniture out of the sun seems to hover. It lies just
   * above the thickest rug, reaches a hand past the piece and is left out of everything that measures the piece.
   */
  private contactShadow(w: number, d: number): THREE.Mesh {
    const out = 0.18, core = 0.08;
    const geo = new THREE.PlaneGeometry(w + out * 2, d + out * 2, 3, 3);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const inner = (v: number, half: number) => (Math.abs(v) > half + out - 0.001 ? v : Math.sign(v) * Math.max(half * 0.4, half - core));
    for (let i = 0; i < pos.count; i++) pos.setXY(i, inner(pos.getX(i), w / 2), inner(pos.getY(i), d / 2));
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3()); // a dot to whoever measures the piece (the frame around a chosen piece)
    const m = new THREE.Mesh(geo, this.cached('contact', () => this.shade.under(new THREE.MeshBasicMaterial({ color: 0x1c1712, alphaMap: contactTexture(), transparent: true, opacity: 0.52, depthWrite: false }))));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.028;
    m.raycast = () => undefined; // a tap on the shadow is a tap on the floor
    m.userData['noShadow'] = true;
    m.userData['contact'] = true;
    m.visible = this.view === 'room';
    return m;
  }

  /**
   * Lays a pane over a mirror's silver that shows the room for real. It draws the home a second time, so it
   * is only switched on for the nearest mirrors of the room being walked, at the best picture quality
   * (see frame()); the silver underneath shows the rest of the time.
   */
  private addReflection(g: THREE.Group, f: AptFurniture): void {
    const [w, h, d] = f.size;
    let geo: THREE.BufferGeometry, host: THREE.Object3D = g, y: number, z: number;
    if (f.kind === 'mirror-round') {
      const r = Math.min(w, h) / 2;
      geo = new THREE.CircleGeometry(r - Math.min(0.03, r * 0.1) - 0.002, 48);
      y = r; z = Math.max(0.018, d * 0.8) / 2 + 0.0036;
    } else {
      const leaning = f.kind === 'floor-mirror';
      const fw = leaning ? 0.03 : Math.min(0.05, w * 0.08), fd = leaning ? 0.03 : Math.max(0.02, Math.min(0.04, d));
      geo = new THREE.PlaneGeometry(w - 2 * fw, h - 2 * fw);
      y = h / 2; z = fd / 2 - 0.0009;
      if (leaning && g.children[0]) host = g.children[0];
    }
    const long = Math.max(w, h), px = (v: number) => Math.max(128, Math.round((v / long) * 768));
    const glass = new Reflector(geo, { textureWidth: px(w), textureHeight: px(h), color: 0xdfe3e4, clipBias: 0.003, multisample: 4 });
    glass.position.set(0, y, z);
    glass.visible = false;
    glass.userData['noShadow'] = true;
    glass.userData['reflector'] = true;
    glass.castShadow = false;
    host.add(glass);
    g.userData['glass'] = glass;
    // The silver under it is hidden while the pane is on: a hair apart, the two fought over every pixel from across the room.
    g.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (o !== glass && m?.userData?.['silver']) g.userData['silver'] = o;
    });
  }

  private artTexture(key: string): THREE.Texture {
    let t = this.artTex.get(key);
    if (!t) {
      t = new THREE.TextureLoader().load(this.art.get(key)!, (done) => {
        for (const fn of (done.userData['waiting'] as (() => void)[] | undefined) ?? []) fn();
        delete done.userData['waiting'];
        this.touch();
      });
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
    this.touch();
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
    this.lastNudge.id = '';
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }

  private restore(s: Snapshot): void {
    this.lastNudge.id = '';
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
    this.touch();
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
    const cur = this.selected;
    const riders = cur ? this.riders(cur) : [];
    const rad = THREE.MathUtils.degToRad(deg);
    if (!this.editSelected((f) => { f.yaw = Math.round((f.yaw + rad) * 1000) / 1000; }) || !cur) return;
    // what stands on it turns with it
    for (const g of riders) {
      const dx = g.x - cur.x, dz = g.z - cur.z, c = Math.cos(rad), sn = Math.sin(rad);
      g.x = round3(cur.x + dx * c + dz * sn);
      g.z = round3(cur.z - dx * sn + dz * c);
      g.yaw = Math.round((g.yaw + rad) * 1000) / 1000;
      this.replacePiece(g);
    }
    if (riders.length) this.emitChange();
  }

  /** On the floor, the direction that is "away" on screen, as the nearer of the plan's two axes. */
  private awayAxis(): [number, number] {
    const v = this.camera.getWorldDirection(new THREE.Vector3());
    if (Math.hypot(v.x, v.z) < 0.2) v.set(0, 1, 0).applyQuaternion(this.camera.quaternion); // straight down: the top of the screen
    return Math.abs(v.x) > Math.abs(v.z) ? [Math.sign(v.x), 0] : [0, Math.sign(v.z) || -1];
  }

  /**
   * Moves the selected piece one step along one axis, without dragging: `side` to the right (−1 left) and
   * `away` into the picture (−1 nearer) as seen on screen, each along the nearer axis of the plan; `up` raises
   * or lowers what hangs on a wall. The piece stays in its room and on its wall. False when it did not move;
   * `quiet` then says nothing (a held key or button).
   */
  nudgeSelected(side: number, away: number, up = 0, step = this.nudgeStep, quiet = false): boolean {
    const cur = this.selected;
    if (!cur || this.drag) return false;
    const refuse = (text: string) => { if (!quiet) this.options.onMessage?.(text); return false; };
    const layer = pieceOf(cur.kind)?.layer;
    const next = structuredClone(cur);
    if (up) {
      if (layer !== 'wall') return refuse('Only what hangs on a wall moves up and down.');
      next.y = round3(THREE.MathUtils.clamp(cur.y + up * step, 0, Math.max(0, this.spec.wallHeight - cur.size[1] - 0.02)));
    }
    if (side || away) {
      const [ax, az] = this.awayAxis();
      const mx = -az * side + ax * away, mz = ax * side + az * away;
      const facing = Math.abs(mx * Math.sin(cur.yaw) + mz * Math.cos(cur.yaw)) > 0.7;
      if (layer === 'wall' && facing) return refuse('It hangs on this wall: slide it sideways, or raise and lower it.');
      next.x = round3(cur.x + mx * step);
      next.z = round3(cur.z + mz * step);
      if (layer === 'wall') this.snapToWall(next, 1000);
      else if (layer === 'top') next.y = this.topUnder(next.x, next.z);
    }
    const dx = next.x - cur.x, dz = next.z - cur.z;
    if (Math.abs(dx) < 5e-4 && Math.abs(dz) < 5e-4 && Math.abs(next.y - cur.y) < 5e-4) {
      return refuse('It cannot go further that way.');
    }
    const home = this.roomAt(cur.x, cur.z)?.id;
    if (home && this.roomAt(next.x, next.z)?.id !== home) return refuse('That is the edge of the room. Drag the piece to take it into another room.');
    const why = this.invalid(next);
    if (why && why !== this.invalid(cur)) return refuse(why);

    const now = performance.now();
    const run = this.lastNudge.id === cur.id && now - this.lastNudge.t < 1500;
    if (!run) this.record();
    this.lastNudge = { id: cur.id, t: now };
    const riders = this.riders(cur); // what stands on it goes with it
    Object.assign(cur, next);
    const obj = this.pieceObject(cur.id);
    if (obj) {
      obj.position.set(cur.x, cur.y, cur.z);
      obj.rotation.y = cur.yaw;
      obj.visible = !(this.cut && cur.y > CUT_HEIGHT - 0.3);
    }
    for (const g of riders) {
      g.x = round3(g.x + dx); g.z = round3(g.z + dz);
      this.pieceObject(g.id)?.position.set(g.x, g.y, g.z);
    }
    this.refreshSelection();
    this.options.onSelect?.({ ...cur });
    this.emitChange();
    return true;
  }

  /** The small things standing on `f` (a lamp on a table, a TV on its unit). */
  private riders(f: AptFurniture): AptFurniture[] {
    if (pieceOf(f.kind)?.layer) return [];
    const b = this.footprint(f), top = f.y + f.size[1];
    return this.furniture.filter((g) => g.id !== f.id && pieceOf(g.kind)?.layer === 'top' && Math.abs(g.y - top) < 0.08 && g.x > b.x0 && g.x < b.x1 && g.z > b.z0 && g.z < b.z1);
  }

  /** After `host` changed height (or went away): its riders stand on whatever is under them now. */
  private settle(riders: AptFurniture[]): void {
    for (const g of riders) {
      g.y = this.topUnder(g.x, g.z);
      if (this.pieceObject(g.id)) this.replacePiece(g);
    }
  }

  scaleSelected(factor: number): void {
    const riders = this.selected ? this.riders(this.selected) : [];
    const done = this.editSelected((f) => {
      // between 0.6× and 1.6× of the piece's natural size (wider when it was drawn bigger on the plan), keeping its proportions
      const recipe = f.model ? this.models[f.model] : undefined;
      const base = recipe?.size ?? pieceOf(f.kind)?.size ?? f.size;
      const now = f.size[0] / base[0];
      const k = THREE.MathUtils.clamp(now * factor, Math.min(0.6, now), Math.max(1.6, now)) / now;
      // rugs grow on the floor and wall pieces on the wall, keeping their shape; a piece built from a photo grows evenly; the rest gains half as much height
      const layer = pieceOf(f.kind)?.layer;
      const h = layer === 'rug' ? f.size[1] : recipe || layer === 'wall' ? f.size[1] * k : f.size[1] * Math.sqrt(k);
      const mid = f.y + f.size[1] / 2;
      f.size = [round3(f.size[0] * k), round3(h), layer === 'wall' ? f.size[2] : round3(f.size[2] * k)];
      if (layer === 'ceiling') f.y = round3(this.spec.wallHeight - f.size[1]);
      // a wall piece grows about its middle, staying between floor and ceiling (curtains stay on the floor)
      else if (layer === 'wall' && f.y > 0.01) f.y = round3(THREE.MathUtils.clamp(mid - f.size[1] / 2, 0.05, Math.max(0.05, this.spec.wallHeight - f.size[1] - 0.02)));
    });
    if (done && riders.length) { this.settle(riders); this.emitChange(); }
  }

  colorSelected(hex: string): void {
    this.editSelected((f) => { f.color = hex; }, false);
  }

  replaceSelected(kind: FurnitureId): void {
    const p = pieceOf(kind);
    if (!p) return;
    const riders = this.selected ? this.riders(this.selected) : [];
    const done = this.editSelected((f) => {
      f.kind = kind; f.size = [...p.size]; f.color = p.color; delete f.model; delete f.name;
      if (!isFrame(kind) && !isScreen(kind)) delete f.art;
      if (p.layer === 'ceiling') f.y = round3(this.spec.wallHeight - f.size[1]);
      else if (p.layer === 'wall') f.y = round3(Math.min(p.hang ?? f.y, Math.max(0, this.spec.wallHeight - f.size[1] - 0.02)));
    });
    if (done && riders.length) { this.settle(riders); this.emitChange(); }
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
    const riders = this.riders(cur);
    this.furniture = this.furniture.filter((f) => f.id !== cur.id);
    for (const g of riders) g.y = this.topUnder(g.x, g.z);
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
    if (!f) {
      this.options.onMessage?.(pieceOf(kind)?.layer === 'wall' ? 'No free wall in this room for it. Take something off a wall first, or try another room.' : 'No free space here. Remove a piece or choose a smaller one.');
      return;
    }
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
      if (p.at === 'window' && !opts.size) {
        // curtains go on the nearest window that has none, made to fit it
        const win = this.windowSpot(room, kind, size[2], opts.near);
        if (win) return { id: this.newId(), room: room.id, kind, x: win.x, z: win.z, y: 0, yaw: win.yaw, size: [win.width, win.height, size[2]], color: opts.color ?? p.color, fromPhoto: false, ...look };
      }
      // at its own size, or (a piece from the catalogue) a size or two smaller when the walls are full: TVs and canvases come in sizes
      for (const k of opts.size ? [1] : [1, 0.85, 0.7]) {
        const sz: [number, number, number] = k === 1 ? size : [round3(size[0] * k), round3(size[1] * k), size[2]];
        const y = round3(Math.min((opts.y ?? p.hang ?? 1.05) + (size[1] - sz[1]) / 2, Math.max(0, this.spec.wallHeight - sz[1] - 0.02)));
        const spot = this.wallSpot(room, sz, y, opts.near);
        if (spot) return { id: this.newId(), room: room.id, kind, x: spot.x, z: spot.z, y, yaw: spot.yaw, size: sz, color: opts.color ?? p.color, fromPhoto: false, ...look };
      }
      return null;
    }
    const big = mainRect(room.rects);
    const [nx, nz] = opts.near ?? [(big[0] + big[2]) / 2, (big[1] + big[3]) / 2];
    if (p.layer === 'top' && opts.y === undefined) {
      // onto a table, unit or counter with room on it
      const on = this.hostSpot(room, kind, size, [nx, nz]);
      if (on) return { id: this.newId(), room: room.id, kind, x: on.x, z: on.z, y: on.y, yaw: on.yaw, size, color: opts.color ?? p.color, fromPhoto: false, ...look };
    }
    const y0 = p.layer === 'ceiling' ? round3(this.spec.wallHeight - size[1]) : opts.y ?? 0;
    const f: AptFurniture = { id: this.newId(), room: room.id, kind, x: nx, z: nz, y: y0, yaw: opts.yaw ?? 0, size, color: opts.color ?? p.color, fromPhoto: false, ...look };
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
  private wallSpot(room: AptRoom, size: [number, number, number], y: number, near?: [number, number]): { x: number; z: number; yaw: number } | null {
    const [width, height, depth] = size;
    const big = mainRect(room.rects);
    const [rx, rz] = near ?? [(big[0] + big[2]) / 2, (big[1] + big[3]) / 2];
    // in the way: whatever hangs or stands at the same height (art goes above a sofa, not behind a wardrobe)
    const hung = this.furniture.filter((g) => {
      const l = pieceOf(g.kind)?.layer;
      if (l === 'rug' || l === 'ceiling' || g.kind === 'curtain') return false;
      return g.y < y + height + 0.05 && g.y + g.size[1] > y - 0.05;
    });
    let best: { x: number; z: number; yaw: number } | null = null, bestD = Infinity;
    for (const w of this.spec.walls) {
      if (!w.rooms.includes(room.id) || !this.air.tall(w)) continue;
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      const openings = this.spec.openings.filter((o) => o.wall === w.id);
      for (let t = width / 2 + 0.15; t <= len - width / 2 - 0.15 + 1e-6; t += 0.1) {
        // clear of doors, and of windows unless it hangs wholly above or below the glass
        if (openings.some((o) => Math.abs(t - o.t) < (o.width + width) / 2 + 0.12 && (o.type !== 'window' || (y < o.sill + o.height + 0.05 && y + height > o.sill - 0.05)))) continue;
        const p = this.onWall(w, t, room.id, depth);
        if (hung.some((g) => Math.hypot(g.x - p.x, g.z - p.z) < (g.size[0] + width) / 2 + 0.1)) continue;
        const d = Math.hypot(p.x - rx, p.z - rz);
        if (d < bestD - 1e-6) { bestD = d; best = p; }
      }
    }
    return best;
  }

  /** The window (or glass door) of `room` nearest to `near` with no curtain yet: where a curtain goes and how big. */
  private windowSpot(room: AptRoom, kind: FurnitureId, depth: number, near?: [number, number]): { x: number; z: number; yaw: number; width: number; height: number } | null {
    const big = mainRect(room.rects);
    const [rx, rz] = near ?? [(big[0] + big[2]) / 2, (big[1] + big[3]) / 2];
    if (this.air.room(room.id)) return null; // curtains hang on the inside
    let best: { x: number; z: number; yaw: number; width: number; height: number } | null = null, bestD = Infinity;
    for (const w of this.spec.walls) {
      if (!w.rooms.includes(room.id) || !this.air.tall(w)) continue;
      for (const o of this.spec.openings) {
        if (o.wall !== w.id || (o.type !== 'window' && o.type !== 'sliding')) continue;
        const p = this.onWall(w, o.t, room.id, depth);
        if (this.furniture.some((g) => g.kind === kind && Math.hypot(g.x - p.x, g.z - p.z) < 0.4)) continue;
        const d = Math.hypot(p.x - rx, p.z - rz);
        if (d < bestD) { bestD = d; best = { ...p, width: round3(o.width + 0.5), height: round3(Math.min(this.spec.wallHeight - 0.04, o.sill + o.height + 0.22)) }; }
      }
    }
    return best;
  }

  /** A free place on top of a table, unit or counter in `room` for a small thing, nearest to `near`. */
  private hostSpot(room: AptRoom, kind: FurnitureId, size: [number, number, number], near: [number, number]): { x: number; z: number; y: number; yaw: number } | null {
    const first = HOST_FIRST[kind] ?? [];
    const tops = this.furniture.filter((g) => pieceOf(g.kind)?.layer === 'top');
    const hosts = this.furniture
      .filter((g) => g.room === room.id && HOSTS.has(g.kind) && g.y < 0.05 && g.size[0] >= size[0] * 0.8 && g.size[2] >= size[2] * 0.8)
      .map((g) => ({ g, rank: first.indexOf(g.kind) < 0 ? 99 : first.indexOf(g.kind), d: Math.hypot(g.x - near[0], g.z - near[1]) }))
      .sort((a, b) => a.rank - b.rank || a.d - b.d);
    for (const { g } of hosts) {
      const c = Math.cos(g.yaw), sn = Math.sin(g.yaw), reach = Math.max(0, g.size[0] / 2 - size[0] / 2 - 0.04);
      // the middle first, then towards either end
      const slots = kind === 'tv' || reach < 0.2 ? [0] : [0, -reach * 0.75, reach * 0.75, -reach * 0.38, reach * 0.38];
      for (const dx of slots) {
        const x = round3(g.x + dx * c), z = round3(g.z - dx * sn);
        if (tops.some((t) => Math.hypot(t.x - x, t.z - z) < (t.size[0] + size[0]) / 2 + 0.04)) continue;
        return { x, z, y: round3(g.y + g.size[1]), yaw: g.yaw };
      }
    }
    return null;
  }

  /** Moves a wall-hung piece onto the nearest wall of the room it is over, facing into the room. */
  private snapToWall(f: AptFurniture, grid = 40): void {
    const room = this.roomAt(f.x, f.z) ?? this.spec.rooms.find((r) => r.id === f.room);
    if (!room) return;
    let best: { w: AptWall; t: number; len: number } | null = null, bestD = Infinity;
    for (const w of this.spec.walls) {
      if (!w.rooms.includes(room.id) || !this.air.tall(w)) continue;
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
      const dx = (w.b[0] - w.a[0]) / len, dz = (w.b[1] - w.a[1]) / len;
      const t = THREE.MathUtils.clamp((f.x - w.a[0]) * dx + (f.z - w.a[1]) * dz, 0, len);
      const d = Math.hypot(f.x - (w.a[0] + dx * t), f.z - (w.a[1] + dz * t));
      if (d < bestD) { bestD = d; best = { w, t, len }; }
    }
    if (!best) return;
    const half = Math.min(f.size[0] / 2, best.len / 2);
    const t = Math.round(THREE.MathUtils.clamp(best.t, half, best.len - half) * grid) / grid;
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
    if (cur && isScreen(cur.kind)) {
      this.editSelected((f) => { f.art = key; }, false);
      return;
    }
    if (cur && isFrame(cur.kind)) {
      this.editSelected((f) => {
        const w = Math.min(f.size[0], 1.3 * a), mid = f.y + f.size[1] / 2;
        f.art = key;
        f.size = [round3(w), round3(w / a), f.size[2]];
        f.y = round3(Math.max(0.05, Math.min(mid - f.size[1] / 2, this.spec.wallHeight - f.size[1] - 0.02)));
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
    if ((layer === 'ceiling' || f.kind === 'curtain') && this.air.sky(this.roomAt(f.x, f.z)?.id)) return 'There is no ceiling out here.';
    if (layer === 'wall' || layer === 'top') return '';
    if (layer === 'ceiling') {
      // two things cannot hang from the same patch of ceiling
      const clash = this.furniture.some((g) => {
        if (g.id === f.id || pieceOf(g.kind)?.layer !== 'ceiling') return false;
        const o = this.footprint(g);
        return o.x0 < b.x1 - eps && o.x1 > b.x0 + eps && o.z0 < b.z1 - eps && o.z1 > b.z0 + eps;
      });
      return clash ? 'Another piece is in the way.' : '';
    }
    // walls: a wall's centre line may not run through the piece (rugs may slide under doorways)
    const over = (r: Rect) => r[0] < b.x1 - eps && r[2] > b.x0 + eps && r[1] < b.z1 - eps && r[3] > b.z0 + eps;
    if (this.spec.stairs?.some((s) => over(s.rect))) return 'The stairs are in the way.';
    if (layer !== 'rug' && this.spec.columns?.some(over)) return 'A column is in the way.';
    if (layer !== 'rug') {
      for (const w of this.spec.walls) {
        const wx0 = Math.min(w.a[0], w.b[0]), wx1 = Math.max(w.a[0], w.b[0]), wz0 = Math.min(w.a[1], w.b[1]), wz1 = Math.max(w.a[1], w.b[1]);
        if (wx0 < b.x1 - eps && wx1 > b.x0 + eps && wz0 < b.z1 - eps && wz1 > b.z0 + eps) return 'A wall is in the way.';
      }
      // doorways stay clear
      for (const o of this.spec.openings) {
        if (!walkThrough(o)) continue;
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

  /** `outdoors` (walk-in view only): start in front of the home instead of in a room. */
  setView(view: AptView, instant = false, roomId?: string, outdoors = false): void {
    this.view = view;
    if (view !== 'room') this.setOutside(false);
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
    if (this.simplerSoon && view !== 'room') { this.simplerSoon = false; this.setQuality(2); }
    this.dressForView();
    this.controls.enabled = view !== 'room';
    this.applyCut();
    let pos: THREE.Vector3, target: THREE.Vector3;
    if (view === 'room') {
      if (outdoors) {
        // in the garden, a few steps in front of the door, looking at the home
        const o = this.frontSpot(tall ? 7.5 : 6);
        this.setOutside(true);
        pos = new THREE.Vector3(o.x, EYE, o.z);
        target = new THREE.Vector3(o.lx, 1.35, o.lz);
      } else {
        const cam = this.spec.cameras.find((c) => c.room === (roomId ?? this.activeRoom)) ?? this.spec.cameras[0];
        this.setOutside(false);
        this.setActiveRoom(cam?.room ?? null);
        // the room's viewpoint, or the free spot nearest to it when a piece stands there now
        const [sx, sz] = this.freeSpot(cam.position[0], cam.position[2]) ?? [cam.position[0], cam.position[2]];
        pos = new THREE.Vector3(sx, EYE, sz);
        target = new THREE.Vector3(...cam.target);
      }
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
    const stand = view === 'room' && this.avatarOn ? this.av : pos;
    this.aimWindowLights(stand.x, stand.z, this.activeRoom);
    this.flyTo(pos, target, instant ? 0 : 900);
  }

  enterRoom(roomId: string): void {
    this.setView('room', false, roomId);
  }

  /** Walk-in view from the garden: in front of the entrance, looking at the home. */
  goOutside(): void {
    this.setView('room', false, undefined, true);
  }

  /**
   * Where to stand to see the home from outside, about `back` metres in front of its entrance (of its longest
   * outside wall when the plan shows no entrance), and the point on the wall to look at.
   */
  private frontSpot(back: number): { x: number; z: number; lx: number; lz: number } {
    const outer = this.spec.walls.filter((w) => this.air.indoorSide(w) !== null);
    const length = (w: AptWall) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
    const door = this.spec.openings.find((o) => o.entrance && outer.some((w) => w.id === o.wall));
    const w = (door && outer.find((x) => x.id === door.wall)) ?? [...outer].sort((p, q) => length(q) - length(p))[0];
    const [x0, z0, x1, z1] = this.spec.bounds;
    if (!w) return { x: (x0 + x1) / 2, z: z1 + back, lx: (x0 + x1) / 2, lz: (z0 + z1) / 2 };
    const len = length(w), dx = (w.b[0] - w.a[0]) / len, dz = (w.b[1] - w.a[1]) / len;
    const out = this.air.indoorSide(w) === 1 ? -1 : 1; // the wall's normal (dz, dx) points at rooms[1]
    const nx = dz * out, nz = dx * out;
    const t = door ? door.t : len / 2;
    const lx = w.a[0] + dx * t, lz = w.a[1] + dz * t;
    const d = [back, 5, 4, 3, 2.2, 1.5].find((k) => this.canStand(lx + nx * k, lz + nz * k)) ?? 3;
    return { x: lx + nx * d, z: lz + nz * d, lx, lz };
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
    this.setView(this.view, false, this.activeRoom ?? undefined, this.outside);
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
    this.touch();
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
    const tex = new THREE.TextureLoader().load(image, () => this.touch());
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
    this.touch();
    this.furnitureGroup.visible = v;
  }

  snapshotImage(): string {
    const sel = this.selBox.visible;
    this.selBox.visible = false;
    // the picture to keep is drawn 4K wide on a computer, whatever the size of the window
    const was = this.renderer.getPixelRatio(), w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    const big = this.quality === 0 && !PHONE ? Math.max(was, Math.min(SNAPSHOT_WIDTH, this.renderer.capabilities.maxTextureSize) / w, 1) : was;
    const ratio = Math.min(big, Math.max(was, Math.sqrt((MAX_PIXELS * 1.4) / (w * h))));
    if (ratio !== was) this.renderer.setPixelRatio(ratio);
    this.render();
    const url = this.renderer.domElement.toDataURL('image/jpeg', 0.92);
    if (ratio !== was) this.renderer.setPixelRatio(was);
    this.selBox.visible = sel;
    this.render(); // nothing of it shows on the page
    return url;
  }

  private setActiveRoom(id: string | null): void {
    if (this.activeRoom === id) return;
    const sky = this.openAir;
    this.activeRoom = id;
    if (sky !== this.openAir && this.sun) this.applyLight(this.view === 'room' && !this.anim); // onto the balcony, or back in
    // the window lights follow into the next room, softly for whoever walks there
    if (this.sun && !this.anim) {
      const who = this.avatarOn ? this.av : { x: this.camera.position.x, z: this.camera.position.z };
      this.aimWindowLights(who.x, who.z, id, this.view === 'room');
      this.wake();
    }
    this.options.onRoomChange?.(id);
  }

  /** Is whoever walks under the open sky: in the garden or on a balcony? */
  private get openAir(): boolean { return this.outside || this.air.room(this.activeRoom); }

  private setOutside(on: boolean): void {
    if (this.outside === on) return;
    this.outside = on;
    if (on) this.setActiveRoom(null);
    if (this.sun) this.applyLight(this.view === 'room' && !this.anim); // the eye gets used to it, stepping through the door
    this.options.onOutsideChange?.(on);
  }

  /** Whoever walks is now at (x, z): in that room, or out in the garden once a good step clear of every room. */
  private located(x: number, z: number): void {
    const room = this.roomAt(x, z);
    if (room) { this.setOutside(false); this.setActiveRoom(room.id); return; }
    const r = 0.35;
    if (!this.roomAt(x + r, z) && !this.roomAt(x - r, z) && !this.roomAt(x, z + r) && !this.roomAt(x, z - r)) this.setOutside(true);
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

  /**
   * Is (x, z) ground someone could stand on? In a room, or in the garden around the home as far as its hedge,
   * and not inside a wall, except in a doorway: the entrance is the way between the two. Furniture aside.
   */
  private standable(x: number, z: number): boolean {
    const inside = !!this.roomAt(x, z);
    const near = (r: Rect, d: number) => x > r[0] - d && x < r[2] + d && z > r[1] - d && z < r[3] + d;
    if (this.spec.stairs?.some((s) => near(s.rect, 0.12)) || this.spec.columns?.some((r) => near(r, 0.18))) return false;
    if (!inside) {
      const [x0, z0, x1, z1] = this.spec.bounds;
      if (x < x0 - YARD || x > x1 + YARD || z < z0 - YARD || z > z1 + YARD) return false;
      if (this.spec.solids.some(([a, b, c, d]) => x > a - BODY && x < c + BODY && z > b - BODY && z < d + BODY)) return false;
    }
    for (const w of this.spec.walls) {
      if (this.air.role(w) === 'edge') continue; // off the patio onto the grass
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
      const len = Math.hypot(dx, dz) || 1;
      // seen from outside a wall is as long as it is built (corners are squared off) and as thick as it grows outwards
      const t = THREE.MathUtils.clamp(((x - w.a[0]) * dx + (z - w.a[1]) * dz) / len, inside ? 0 : -w.extend[0], inside ? len : len + w.extend[1]);
      const d = Math.hypot(x - (w.a[0] + (dx / len) * t), z - (w.a[1] + (dz / len) * t));
      if (d > (inside ? 0.24 : w.thickness + 0.24)) continue;
      const door = this.spec.openings.some((o) => o.wall === w.id && walkThrough(o) && Math.abs(t - o.t) < o.width / 2 - 0.12);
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
      if (!w || !walkThrough(o)) continue;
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
    const home = this.spec.bounds; // the grid covers the garden too
    const x0 = home[0] - YARD, z0 = home[1] - YARD, x1 = home[2] + YARD, z1 = home[3] + YARD;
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
    // the stick walks at up to a brisk pace and turns, gently near its middle
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + this.stick.y * 1.3;
    const s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0) - this.stick.x * Math.abs(this.stick.x) * 0.85;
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
      this.located(p.x, p.z);
    } else if (this.fpPath.length) {
      // walking to the spot that was tapped, the view turning into the direction of travel
      const [tx, tz] = this.fpPath[0];
      const dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz);
      if (dist < 0.04) this.fpPath.shift();
      else {
        const pace = this.fpPath.length > 1 ? 2.6 : Math.min(2.6, 0.5 + dist * 2.4); // slows into the last stretch
        this.fpSpeed += (pace - this.fpSpeed) * Math.min(1, dt * 5);
        const step = Math.min(dist, Math.max(0.2, this.fpSpeed) * dt);
        const sx = (dx / dist) * step, sz = (dz / dist) * step;
        const free = this.stepTest(p.x, p.z);
        // the way was found clear, but a walker cuts a corner by a hair (a door frame): slide past it along one axis
        const moved = free(p.x + sx, p.z + sz) ? (p.x += sx, p.z += sz, true)
          : Math.abs(sx) > 1e-4 && free(p.x + sx, p.z) ? (p.x += sx, true)
          : Math.abs(sz) > 1e-4 && free(p.x, p.z + sz) ? (p.z += sz, true) : false;
        if (moved) {
          if (!this.down) this.yaw += angleDelta(Math.atan2(-dx, -dz), this.yaw) * Math.min(1, dt * 4.5);
          this.located(p.x, p.z);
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

  /** The on-screen stick of a touch screen: `y` walks (1 forwards, −1 back), `x` turns (1 right, −1 left). */
  setStick(x: number, y: number): void {
    this.stick.x = THREE.MathUtils.clamp(x, -1, 1);
    this.stick.y = THREE.MathUtils.clamp(y, -1, 1);
  }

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

  /** How high the camera behind the visitor may go where it is (m). */
  private headroom = 2.4;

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
    // through a doorway it looks from under the lintel: any higher and it would hang in the wall above the door
    const ex = bx * (dist + 0.3), ez = bz * (dist + 0.3);
    const doorway = this.spec.walls.some((w) => {
      if (!this.air.tall(w)) return false; // the camera looks over a railing
      const ux = w.b[0] - w.a[0], uz = w.b[1] - w.a[1], ax = w.a[0] - this.av.x, az = w.a[1] - this.av.z, det = ex * uz - ez * ux;
      if (Math.abs(det) < 1e-9) return false;
      const s = (ax * uz - az * ux) / det, t = (ax * ez - az * ex) / det;
      return s > -0.1 && s < 1 && t > 0 && t < 1;
    });
    const top = doorway ? 1.8 : this.spec.wallHeight - 0.12;
    this.headroom += (top - this.headroom) * blend;
    const y = THREE.MathUtils.clamp(1.5 + dist * 0.22 - Math.sin(this.pitch) * dist * 0.7, 0.5, this.headroom);
    return {
      pos: new THREE.Vector3(this.av.x + bx * dist, y, this.av.z + bz * dist),
      look: new THREE.Vector3(this.av.x - bx * 0.6, 1.3 + Math.sin(this.pitch) * 1.2, this.av.z - bz * 0.6),
    };
  }

  private walkAvatar(dt: number): void {
    const k = this.keys, av = this.av;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + this.stick.y * 1.3;
    const s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0) - this.stick.x * Math.abs(this.stick.x) * 0.85;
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
        this.located(av.x, av.z);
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
      this.dressForView();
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
    if (now - this.still.drawn < 1500) this.paceCheck(now - this.lastT);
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
      const was = w.mesh.visible;
      w.mesh.visible = !w.outward || this.view !== 'dollhouse' || this.cut || tmp.subVectors(this.camera.position, w.center).setY(0).normalize().dot(w.outward) < 0.25;
      if (was !== w.mesh.visible) this.touch(); // its shadow comes or goes with it
    }
    // a door leaf right beside the camera would fill the view: hide it while that close
    const lp = new THREE.Vector3();
    for (const panel of this.doorLeaves) {
      const leaf = panel.parent!;
      if (this.view !== 'room') { leaf.visible = true; continue; }
      panel.getWorldPosition(lp);
      const seen = Math.hypot(lp.x - this.camera.position.x, lp.z - this.camera.position.z) > 1.25;
      if (seen !== leaf.visible) { leaf.visible = seen; this.touch(); }
    }
    // gliding down into the home, the roof would hide the rooms: it is there once the camera is under it
    this.roof.visible = this.camera.position.y < this.spec.wallHeight;
    // mirrors show the room for real in the room being walked: the nearest few, at the best picture quality
    let live = 0;
    const eye = this.camera.position;
    const glasses = this.furnitureGroup.children.filter((c) => c.userData['glass']).sort((p, q) => p.position.distanceToSquared(eye) - q.position.distanceToSquared(eye));
    for (const c of glasses) {
      const on = this.view === 'room' && this.quality === 0 && !this.leader && c.visible && c.userData['room'] === this.activeRoom && live < LIVE_MIRRORS;
      (c.userData['glass'] as THREE.Object3D).visible = on;
      const silver = c.userData['silver'] as THREE.Object3D | undefined;
      if (silver) silver.visible = !on;
      if (on) live++;
    }
    if (this.view === 'room') this.fadeLights(dt);
    if (this.selBox.visible) this.selBox.update();
    this.updateLabels();
    if (this.ready) this.draw(now);
  }

  /** Something in the picture changed: it is drawn afresh, shadows included. */
  private touch(): void {
    this.wake();
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  /** The same for a change that leaves the shadows as they are. */
  private wake(): void {
    this.still.since = performance.now();
    this.still.moved = true;
  }

  /**
   * One turn of the loop. Whether something moves or not, it is the same picture: as fine, lit and shaded the same
   * way. Once nothing has changed for a moment nothing is drawn at all, so a tour left open does not keep the
   * computer busy. (A frame a second still is, for a change nobody announced.)
   */
  private draw(now: number): void {
    const s = this.still, cam = this.camera;
    cam.updateMatrixWorld();
    if (!s.seen.equals(cam.matrixWorld) || s.fov !== cam.fov || this.drag || this.anim || this.leader || (this.view === 'room' && this.avatarOn)) {
      s.seen.copy(cam.matrixWorld);
      s.fov = cam.fov;
      s.since = now;
    }
    // the sun stands still: its shadows are only drawn again when a thing moved, or a wall was hidden or shown
    if (this.avatarOn || this.drag || this.leader || (this.editing && this.view !== 'room')) this.renderer.shadowMap.needsUpdate = true;
    if (now - s.since > 250 && now - s.drawn < 1000) return;
    s.drawn = now;
    // while only the camera moves, everything in the home is where it was: no need to work out hundreds of places again
    const busy = s.moved || this.editing || this.view !== 'room' || this.avatarOn || !!this.drag || !!this.anim || !!this.leader || now - s.placed > 1000;
    if (busy) s.placed = now;
    s.moved = false;
    this.scene.matrixWorldAutoUpdate = busy;
    this.render();
    this.scene.matrixWorldAutoUpdate = true;
  }

  /** Draws the picture; furniture in rooms that cannot be seen from here is left out. */
  private render(): void {
    const hidden = this.renderer.shadowMap.needsUpdate ? [] : this.outOfSight(); // its shadow may well be seen
    for (const o of hidden) o.visible = false;
    this.renderer.render(this.scene, this.camera);
    for (const o of hidden) o.visible = true;
  }

  private outOfSight(): THREE.Object3D[] {
    if (this.view !== 'room' || this.avatarOn || this.anim) return [];
    const { x, z } = this.camera.position, room = this.roomAt(x, z);
    if (!room) return [];
    const seen = this.sight.from(x, z, room.id);
    // a mirror looks through doorways of its own
    for (const c of this.furnitureGroup.children) {
      if ((c.userData['glass'] as THREE.Object3D | undefined)?.visible && this.activeRoom) for (const r of this.sight.from(c.position.x, c.position.z, this.activeRoom)) seen.add(r);
    }
    if (seen.size >= this.spec.rooms.length) return [];
    return this.furnitureGroup.children.filter((c) => {
      if (!c.visible) return false;
      const home = c.userData['room'] as string | undefined, now = this.roomAt(c.position.x, c.position.z)?.id;
      return !!now && !seen.has(now) && (!home || !seen.has(home));
    });
  }

  /** Every pixel of the screen, up to what the device draws with ease (see tryOut). The same while moving and standing still. */
  private pixelRatio(): number {
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    return Math.min(window.devicePixelRatio || 1, this.quality === 2 ? 1.25 : PHONE ? 2 : 3, Math.max(0.8, Math.sqrt(this.pixels / (w * h))));
  }

  /**
   * The safety net under tryOut: when a device gets much slower later on (hot, or on battery), most frames of
   * two long stretches in a row slower than about 28 a second, the picture gets coarser once and stays so, and
   * simpler when that is not enough. The first second and a half after a change is left out, and so are long gaps
   * (a hidden tab, a paused app).
   */
  private paceCheck(ms: number): void {
    if (this.quality === 2 || this.leader || ms <= 0 || ms > 1500) return;
    const p = this.pace;
    if (p.skip > 0) { p.skip -= ms; return; }
    p.n++;
    p.sum += ms;
    if (ms > 36) p.slow++;
    if (p.n < 90 && p.sum < 4000) return;
    const slow = p.slow > p.n / 2, again = slow && p.before;
    this.pace = { n: 0, slow: 0, sum: 0, skip: again ? 1500 : 0, before: slow && !again };
    if (!again) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.fitPixels(size.x * size.y * 0.55);
  }

  /** Changes the picture quality (see EngineOptions.quality): shadows, window lights, mirrors and pixel count. */
  setQuality(q: 0 | 1 | 2): void {
    if (q === this.quality) return;
    this.quality = q;
    this.pace = { n: 0, slow: 0, sum: 0, skip: 1500, before: false };
    this.sun.shadow.mapSize.setScalar(SHADOW_MAP[q]);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.applyLight();
    this.resize();
    // another number of lights means another set of programs: have the walked view's ready again before it is needed
    this.warmed = false;
    setTimeout(() => this.warmWalk(), 300);
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h);
    this.wake();
    if (this.ready) this.render(); // a resized picture is an empty one until it is drawn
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

  /**
   * Where the pointer is on the level plane at height `level`, for dragging a piece. Null when that is nowhere
   * near (walk-in view, pointing at the horizon): the piece then stays where it is instead of flying off.
   */
  private dragPoint(ray: THREE.Raycaster, level: number): THREE.Vector3 | null {
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -level), new THREE.Vector3());
    return p && (this.view !== 'room' || p.distanceTo(ray.ray.origin) < 25) ? p : null;
  }

  /** Walk-in view, dragging what hangs on a wall: the spot on a wall that the pointer is on (null on floor, ceiling or sky). */
  private wallPoint(ray: THREE.Raycaster): THREE.Vector3 | null {
    const hit = ray.intersectObjects(this.wallsInView(), true).find((h) => shown(h.object) && !seeThrough(h.object));
    return hit && hit.distance < 25 ? hit.point : null;
  }

  private fingerSpread(): number {
    const [a, b] = [...this.fingers.values()];
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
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
    return this.pieceHit(ray)?.id ?? null;
  }

  /** The piece under the pointer and the point on it that the pointer touches. */
  private pieceHit(ray: THREE.Raycaster): { id: string; point: THREE.Vector3 } | null {
    const targets = [...this.furnitureGroup.children.filter((c) => c.visible), ...this.wallsInView()];
    for (const hit of ray.intersectObjects(targets, true)) {
      if (!shown(hit.object)) continue;
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData['id']) o = o.parent;
      if (o) return { id: o.userData['id'] as string, point: hit.point };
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
    if (e.pointerType === 'touch') {
      this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
      // a second finger in the walk-in view: the two zoom, and neither is a tap or a look around
      if (this.fingers.size === 2 && this.view === 'room' && !this.drag) { this.pinch = this.fingerSpread(); this.down = null; return; }
    }
    this.down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    if (!this.editing || !this.furnitureGroup.visible) return;
    const ray = this.ray(e);
    const hit = this.pieceHit(ray);
    if (!hit) return;
    const id = hit.id;
    this.select(id);
    const f = this.selected!;
    // The piece follows the pointer at the height it was taken hold of. Measured on the floor instead, a low
    // camera turns a small move of the hand into metres and the piece lands in another room.
    let level = THREE.MathUtils.clamp(hit.point.y, 0, this.spec.wallHeight);
    const eye = this.camera.position.y;
    // level with the eye there is no telling how far away the pointer is: measure a little above or below, where it points
    if (Math.abs(level - eye) < 0.3) level = eye + (ray.ray.direction.y > 0 ? 0.3 : -0.3);
    // art, mirrors and the like, seen from inside the room: they go to the spot on the wall that is pointed at
    const wall = this.view === 'room' && pieceOf(f.kind)?.layer === 'wall';
    const p = wall ? hit.point : this.dragPoint(ray, level);
    if (!p) return;
    this.drag = { id, level, wall, dx: f.x - p.x, dz: f.z - p.z, start: [f.x, f.z], yaw0: f.yaw, y0: f.y, riders: this.riders(f).map((g) => ({ id: g.id, dx: g.x - f.x, dz: g.z - f.z })), valid: true, why: '' };
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private onMove = (e: PointerEvent) => {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.pinch) {
      const spread = this.fingerSpread();
      if (spread > 0) {
        this.camera.fov = THREE.MathUtils.clamp((this.camera.fov * this.pinch) / spread, 30, 85);
        this.camera.updateProjectionMatrix();
        this.pinch = spread;
      }
      return;
    }
    if (!this.down || this.leader) return;
    const dx = e.clientX - this.down.x, dy = e.clientY - this.down.y;
    // how far the pointer went since the last event (movementX is not filled in for fingers everywhere)
    const mx = e.clientX - this.down.lx, my = e.clientY - this.down.ly;
    this.down.lx = e.clientX; this.down.ly = e.clientY;
    // a finger wobbles more than a mouse: a tap may wander a little further before it counts as a drag
    if (!this.down.moved && Math.hypot(dx, dy) > (e.pointerType === 'mouse' ? 5 : 10)) this.down.moved = true;
    if (this.drag) {
      const p = this.drag.wall ? this.wallPoint(this.ray(e)) : this.dragPoint(this.ray(e), this.drag.level);
      const f = this.furniture.find((x) => x.id === this.drag!.id);
      if (!p || !f) return;
      f.x = Math.round((p.x + this.drag.dx) * 40) / 40; // 2.5 cm steps
      f.z = Math.round((p.z + this.drag.dz) * 40) / 40;
      const layer = pieceOf(f.kind)?.layer;
      if (layer === 'wall') this.snapToWall(f); // art and mirrors slide along the walls
      else if (layer === 'top') f.y = this.topUnder(f.x, f.z); // a lamp steps up onto the table it is dragged over
      this.drag.why = this.invalid(f);
      this.drag.valid = !this.drag.why;
      const obj = this.pieceObject(f.id);
      if (obj) { obj.position.set(f.x, f.y, f.z); obj.rotation.y = f.yaw; }
      for (const r of this.drag.riders) this.pieceObject(r.id)?.position.set(f.x + r.dx, this.furniture.find((g) => g.id === r.id)?.y ?? 0, f.z + r.dz);
      (this.selBox.material as THREE.LineBasicMaterial).color.set(this.drag.valid ? 0x174d3c : 0xc0392b);
      return;
    }
    if (this.view === 'room' && !this.anim && this.down.moved) {
      this.yaw -= mx * 0.0045;
      this.pitch = THREE.MathUtils.clamp(this.pitch - my * 0.0045, -1.2, 1.2);
    }
  };

  private onUp = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId);
    if (this.pinch) {
      if (this.fingers.size < 2) this.pinch = 0;
      this.down = null;
      return;
    }
    const down = this.down;
    this.down = null;
    if (this.drag) {
      const d = this.drag;
      this.drag = null;
      this.controls.enabled = this.view !== 'room';
      (this.selBox.material as THREE.LineBasicMaterial).color.set(0x174d3c);
      const f = this.furniture.find((x) => x.id === d.id);
      if (!f) return;
      const end: [number, number] = [f.x, f.z], endYaw = f.yaw, endY = f.y;
      [f.x, f.z] = d.start;
      f.yaw = d.yaw0;
      f.y = d.y0;
      if (end[0] !== d.start[0] || end[1] !== d.start[1]) {
        if (d.valid) {
          this.record();
          [f.x, f.z] = end;
          f.yaw = endYaw;
          f.y = endY;
          f.room = this.roomAt(f.x, f.z)?.id ?? f.room;
          // what stood on it went with it
          for (const r of d.riders) {
            const g = this.furniture.find((x) => x.id === r.id);
            if (g) { g.x = round3(f.x + r.dx); g.z = round3(f.z + r.dz); g.room = f.room; }
          }
          this.emitChange();
        } else this.options.onMessage?.(d.why);
      }
      const obj = this.pieceObject(f.id);
      if (obj) { obj.position.set(f.x, f.y, f.z); obj.rotation.y = f.yaw; }
      for (const r of d.riders) {
        const g = this.furniture.find((x) => x.id === r.id);
        if (g) this.pieceObject(g.id)?.position.set(g.x, g.y, g.z);
      }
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
    // a floor, or in the walk-in view the ground of the garden
    const hit = ray.intersectObjects(this.view === 'room' && this.ground ? [...this.floorMeshes, this.ground] : this.floorMeshes, false)[0];
    if (!hit) return;
    const room = hit.object.userData['room'] as string | undefined;
    if (this.view === 'room') {
      // walk to the spot that was tapped, around the furniture and through the doorways
      if (this.behindWall(ray, hit.distance)) return;
      let tx = hit.point.x, tz = hit.point.z;
      if (!room) {
        // out on the lawn: no further than the hedge
        const [x0, z0, x1, z1] = this.spec.bounds;
        tx = THREE.MathUtils.clamp(tx, x0 - YARD + 0.3, x1 + YARD - 0.3);
        tz = THREE.MathUtils.clamp(tz, z0 - YARD + 0.3, z1 + YARD - 0.3);
      }
      const to = this.freeSpot(tx, tz);
      if (!to) { this.options.onMessage?.('No standing room here.'); return; }
      const [fx, fz] = this.avatarOn ? [this.av.x, this.av.z] : [this.camera.position.x, this.camera.position.z];
      if (Math.hypot(to[0] - fx, to[1] - fz) < 0.2) return;
      const path = this.route(fx, fz, to[0], to[1]);
      if (!path) { this.options.onMessage?.('There is no way through to that spot.'); return; }
      if (this.avatarOn) this.av.path = path;
      else this.fpPath = path;
    } else if (room) this.options.onRoomClick?.(room);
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
      // from above the arrows move the piece a step (in the walk-in view they walk); Page Up / Down raise and lower wall pieces
      if (this.view !== 'room' && /^(Arrow|Page)(Up|Down|Left|Right)$/.test(e.code)) {
        e.preventDefault();
        const c = e.code;
        this.nudgeSelected(c === 'ArrowRight' ? 1 : c === 'ArrowLeft' ? -1 : 0, c === 'ArrowUp' ? 1 : c === 'ArrowDown' ? -1 : 0, c === 'PageUp' ? 1 : c === 'PageDown' ? -1 : 0, this.nudgeStep * (e.shiftKey ? 5 : 1), e.repeat);
        return;
      }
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
    this.yard.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
    for (const m of this.matCache.values()) m.dispose();
    for (const t of this.artTex.values()) t.dispose();
    (this.skyPhoto?.material as THREE.MeshBasicMaterial | undefined)?.map?.dispose();
    (this.lawnPhoto?.material as THREE.MeshBasicMaterial | undefined)?.map?.dispose();
    this.offSurface();
    this.shade.dispose();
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
  (o.userData['glass'] as Reflector | undefined)?.dispose();
  if (o.userData['sharedGeometry']) { freeFused(o); return; }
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

/** Runs `fn` once the texture's image is there (now, if it already is). */
function whenLoaded(t: THREE.Texture, fn: () => void): void {
  if ((t.image as { width?: number } | null | undefined)?.width) fn();
  else ((t.userData['waiting'] ??= []) as (() => void)[]).push(fn);
}

/** Crops the picture on a flat panel to the panel's shape (width / height), keeping its middle. Call once per geometry. */
function coverUv(geo: THREE.PlaneGeometry, shape: number, t: THREE.Texture): void {
  const im = t.image as { width?: number; height?: number } | null | undefined;
  if (!im?.width || !im.height) return;
  const a = im.width / im.height, ku = Math.min(1, shape / a), kv = Math.min(1, a / shape);
  const uv = geo.attributes['uv'] as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * ku, 0.5 + (uv.getY(i) - 0.5) * kv);
  uv.needsUpdate = true;
}
