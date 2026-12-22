// Floor Plan Maker: the 3D view. It is drawn the way the 3D Home Tour draws a home seen from above: the same
// sun, sky light and shadows (home-tour/stage-look.ts), the same floors, the same furniture, the same contact
// shading, and the same way of stepping the picture quality down on a device that cannot keep up.
//
// Walls are built wall by wall from boxes with the door and window holes cut out, then each hole gets its door
// or window. How the walls are shown is a choice (WallMode), so the rooms can be seen from outside the model.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildFurniture } from '../home-tour/apartment-fixtures';
import { floorPhoto, floorTexture } from '../home-tour/floor-materials';
import { fuseParts } from '../home-tour/fuse-parts';
import { PHONE, SHADOW_MAP, SKY, weakGraphics } from '../home-tour/stage-look';
import { Frame, Plan, PlanFloor, PlanItem, PlanOpening, PlanRoom, Pt, add, bbox, cross, dist, dot, edgeOf, edgeSpans, flatMap, labelPoint, mul, openingFrame, safeColor, sub } from './plan-model';
import { SYMBOL, isWindow } from './plan-symbols';
import { StairMats, buildStairs, wellRail } from './plan-stairs';
import { cutWells, isStairs, nearWall, onStairs, settledStairs, stairTurns, stairWells, wellSpans } from './plan-stair-geom';

/**
 * How the walls are shown:
 *  - open: the outside walls between the viewer and the rooms are left out, whichever way the model is turned
 *  - cut: every wall of the floor on top is cut off at table height, like an architect's section model
 *  - glass: every wall is see-through
 *  - full: every wall, as built
 */
export type WallMode = 'open' | 'cut' | 'glass' | 'full';

export interface StageLook {
  /** also draw the floors under the one that is shown */
  below: boolean;
  background: string;
  keepView?: boolean;
  walls?: WallMode;
  /** the low, warm sun of the evening */
  sunset?: boolean;
  /** real floors (boards, tiles, concrete) chosen from what each room is; off: the colours of the drawing */
  finishes?: boolean;
  /** the rooms' names over the model */
  names?: boolean;
}

const M = 0.01; // centimetres to metres
const SLAB = 0.14;
/** Height the walls are cut to (m): over the worktops, under the eyes. */
const CUT = 1.15;
const OUTSIDE_FACE = '#e7e3da';

type Finish = 'oak' | 'marble' | 'concrete';
const WET = /bath|shower|toilet|restroom|powder|laundry|utility|hammam|\bwc\b|salle d.eau|salle de bain|douche|buanderie|toilette|sanitaire|حمام|مرحاض|دورة|غسيل/i;
const OUTDOOR = /balcon|terrac|terrass|patio|courtyard|\bcour\b|garage|porch|v[eé]randa|\bdeck\b|rooftop|toit|parking|carport|driveway|شرفة|بلكون|فناء|سطح|مرآب|كراج|تراس/i;
const GREEN = /garden|jardin|lawn|pelouse|\byard\b|pool|piscine|bassin|حديقة|مسبح/i;

/**
 * The floor a room gets, read from its name (English, French, Arabic), by the Home Tour's own rule: stone in
 * wet rooms, concrete outdoors, oak boards everywhere else. Null keeps the room's colour (a garden, a pool).
 */
function finishOf(room: PlanRoom): Finish | null {
  const name = room.name || '';
  if (WET.test(name)) return 'marble';
  if (OUTDOOR.test(name)) return 'concrete';
  if (GREEN.test(name)) return null;
  return 'oak';
}

interface OuterWall { group: THREE.Group; outward: THREE.Vector3; center: THREE.Vector3 }
interface Flight { from: [THREE.Vector3, THREE.Vector3]; to: [THREE.Vector3, THREE.Vector3]; t0: number; dur: number }

export class PlanStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.05, 400);
  private controls: OrbitControls;
  private model = new THREE.Group();
  private labels: HTMLDivElement;
  private hemi = new THREE.HemisphereLight(0xfffaf2, 0xcfc4b6, 1.0);
  private sun = new THREE.DirectionalLight(0xfff1e0, 2.0);
  private ground: THREE.Mesh;
  private composer: EffectComposer | null = null;
  private observer: ResizeObserver;
  private home = { target: new THREE.Vector3(), position: new THREE.Vector3(6, 8, 9) };
  private box = new THREE.Box3(new THREE.Vector3(-3, -SLAB, -3), new THREE.Vector3(3, 2.7, 3));

  /** 0 = everything, 1 = no contact shading and lighter shadows, 2 = also fewer pixels. Steps down by itself. */
  private quality: 0 | 1 | 2;
  private pace = { n: 0, slow: 0, sum: 0, skip: 1500 };
  private lastT = performance.now();
  private ready = false;
  private asked = false;
  private disposed = false;

  private mode: WallMode = 'open';
  private time: 'day' | 'golden' = 'day';
  private own = new Map<string, THREE.Material>();
  /** Outside walls: each can be left out by itself when it stands between the viewer and the rooms. */
  private outer: OuterWall[] = [];
  /** Walls drawn as glass: the contact shading must not see them as solid. */
  private ghosts: THREE.Object3D[] = [];
  /** The rooms' floors, to tell which room was tapped. */
  private spots: THREE.Mesh[] = [];
  private flight: Flight | null = null;
  private down: { x: number; y: number; t: number; id: number } | null = null;
  /** What the last picture replaced: freed once the next one has been drawn, so its shader programs carry over. */
  private trash: THREE.Object3D[] = [];

  constructor(private host: HTMLElement) {
    this.quality = PHONE ? 1 : 0;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    // a computer without a real graphics card starts one step down, and does not have to find that out by stuttering first
    if (this.quality === 0 && weakGraphics(this.renderer.getContext())) this.quality = 1;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';

    this.labels = document.createElement('div');
    this.labels.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;display:none';
    host.appendChild(this.labels);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(SHADOW_MAP[this.quality]);
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 4;
    // the sheet the model stands on shows through: only the model's shadow is drawn on it
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.2 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -SLAB - 0.005;
    this.ground.receiveShadow = true;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.ground, this.model);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 120;

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: true });

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ── what is shown ───────────────────────────────────────────────────────────────────────────────────

  /** Builds the floors up to and including `upTo` (the ones above are left out so the view stays open). */
  show(plan: Plan, upTo: number, o: StageLook): void {
    this.clear();
    this.mode = o.walls ?? 'open';
    this.time = o.sunset ? 'golden' : 'day';
    const dark = new THREE.Color(o.background).getHSL({ h: 0, s: 0, l: 0 }).l < 0.4;
    // on the pale sheet the evening warms the paper too, as it does in the Home Tour
    this.scene.background = new THREE.Color(o.sunset && !dark ? SKY.golden.bg : o.background);
    (this.ground.material as THREE.ShadowMaterial).opacity = dark ? 0.34 : 0.2;

    let base = 0, top = 0, height = 2.7;
    const pts: Pt[] = [];
    // every floor's stairs, where they can be used: back inside their room, their foot where one can step on
    const stairs = plan.floors.map((f) => settledStairs(plan, f));
    plan.floors.forEach((floor, i) => {
      if (i > upTo) return;
      if (i === upTo || o.below) {
        // the stairs of the floor below come up through this one
        const g = this.buildFloor(plan, floor, i === upTo, o, base, stairs[i], i > 0 ? stairs[i - 1] : []);
        g.position.y = base;
        this.model.add(g);
        for (const r of floor.rooms) pts.push(...r.pts);
        for (const it of floor.items) pts.push({ x: it.x, y: it.y });
        top = base;
        height = floor.height * M;
        if (i === upTo && o.names) this.nameRooms(floor, base);
      }
      if (o.below) base += floor.height * M + SLAB;
    });
    this.labels.style.display = o.names ? 'block' : 'none';

    const b = pts.length ? bbox(pts) : { x0: -300, y0: -300, x1: 300, y1: 300 };
    this.box.set(new THREE.Vector3(b.x0 * M, -SLAB, b.y0 * M), new THREE.Vector3(b.x1 * M, top + height, b.y1 * M));
    this.light();
    this.aimShading();

    // where the Home Tour stands to show a home from above; floors on top of each other need more room, and an
    // upright phone stands further back so the home still fits across it
    const cx = ((b.x0 + b.x1) / 2) * M, cz = ((b.y0 + b.y1) / 2) * M, span = Math.max((b.x1 - b.x0) * M, (b.y1 - b.y0) * M, 4);
    const aspect = (this.host.clientWidth || 1) / (this.host.clientHeight || 1);
    const fit = ((span / (2 * Math.tan(THREE.MathUtils.degToRad(45 / 2)))) * 1.25 + top * 0.6) / (aspect < 1 ? Math.max(aspect * 1.1, 0.45) : 1);
    this.home.target.set(cx, top * 0.6, cz);
    this.home.position.set(cx + fit * 0.45, top + fit * 0.85, cz + fit * 0.65);
    if (!o.keepView) this.resetView();
    if (!this.asked) this.prepare();
  }

  resetView(): void {
    this.flight = null;
    this.controls.target.copy(this.home.target);
    this.camera.position.copy(this.home.position);
    this.controls.update();
  }

  /** Looks straight down, like the drawing. */
  topView(): void {
    this.flight = null;
    const d = this.home.position.distanceTo(this.home.target);
    this.camera.position.set(this.home.target.x, this.home.target.y + d, this.home.target.z + 0.01);
    this.controls.target.copy(this.home.target);
    this.controls.update();
  }

  snapshot(): string {
    this.showWalls();
    this.render();
    return this.renderer.domElement.toDataURL('image/png');
  }

  /** Changes the picture quality: shadows, contact shading and pixel count. */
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

  // ── light and picture ───────────────────────────────────────────────────────────────────────────────

  /** Sun and sky for the time of day, with the sun's shadow laid over the whole model. */
  private light(): void {
    const s = SKY[this.time];
    this.sun.color.set(s.sun);
    this.sun.intensity = s.sunI;
    this.hemi.color.set(s.hemi);
    this.hemi.intensity = s.hemiI;
    const c = this.box.getCenter(new THREE.Vector3()), size = this.box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.z, 4) + size.y * 0.5; // floors on top of each other throw longer shadows
    const d = new THREE.Vector3(...s.dir).normalize().multiplyScalar(span + 8);
    this.sun.position.set(c.x + d.x, d.y, c.z + d.z);
    this.sun.target.position.set(c.x, 0, c.z);
    const half = span * 0.75 + 2;
    Object.assign(this.sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 0.5, far: span * 2 + 30 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  /** Has the shader programs built before the first picture is drawn, beside the page where the browser can. */
  private prepare(): void {
    this.asked = true;
    const start = () => { this.ready = true; };
    const giveUp = setTimeout(start, 6000); // never leave the stage empty
    this.ensureComposer();
    this.renderer.setRenderTarget(this.composer ? this.composer.readBuffer : null);
    let done: Promise<unknown>;
    try {
      done = this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      done = Promise.resolve();
    }
    this.renderer.setRenderTarget(null);
    done.then(() => { clearTimeout(giveUp); start(); }, () => { clearTimeout(giveUp); start(); });
  }

  private pixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, this.quality === 2 ? 1.25 : 2);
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
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    if (this.quality === 0) try {
      const ao = new GTAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.5, scale: 1.1, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      ao.blendIntensity = 0.8;
      // glass walls are not there for the contact shading: it would darken the floor along them as if they were solid
      const shade = ao.render.bind(ao);
      ao.render = (...args: Parameters<GTAOPass['render']>) => {
        const hidden = this.ghosts.filter((g) => g.visible);
        for (const g of hidden) g.visible = false;
        shade(...args);
        for (const g of hidden) g.visible = true;
      };
      composer.addPass(ao);
    } catch {
      /* no contact shading on this GPU */
    }
    composer.addPass(new OutputPass());
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(w, h);
    this.composer = composer;
    this.aimShading();
  }

  /** Keeps the contact shading to the model: the sheet far around it has nothing to shade. */
  private aimShading(): void {
    const ao = this.composer?.passes.find((p) => p instanceof GTAOPass) as GTAOPass | undefined;
    ao?.setSceneClipBox(this.box.clone().expandByScalar(1));
  }

  private render(): void {
    this.ensureComposer();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return; // hidden behind the drawing
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private frame(): void {
    const now = performance.now(), ms = now - this.lastT;
    this.lastT = now;
    if (this.disposed || !this.host.clientWidth) return; // nothing to draw while the drawing is in front
    this.paceCheck(ms);
    const f = this.flight;
    if (f) {
      const k = Math.min(1, (now - f.t0) / f.dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.camera.position.lerpVectors(f.from[0], f.to[0], e);
      this.controls.target.lerpVectors(f.from[1], f.to[1], e);
      this.camera.lookAt(this.controls.target);
      if (k >= 1) this.flight = null;
    } else this.controls.update();
    this.showWalls();
    this.placeNames();
    if (!this.ready) return;
    this.render();
    this.emptyTrash();
  }

  /** Open walls: an outside wall is left out while it stands between the viewer and the rooms behind it. */
  private showWalls(): void {
    const to = new THREE.Vector3();
    for (const w of this.outer) {
      if (this.mode !== 'open') { w.group.visible = true; continue; }
      to.subVectors(this.camera.position, w.center).setY(0).normalize();
      w.group.visible = to.dot(w.outward) < 0.25;
    }
  }

  /**
   * Watches how long frames take and steps the picture quality down when the device cannot keep up: most
   * frames of a stretch slower than about 24 a second. The first second and a half after a change is left
   * out, and so are long gaps (a hidden tab, the drawing in front).
   */
  private paceCheck(ms: number): void {
    if (this.quality === 2 || !this.ready || ms <= 0 || ms > 1500) return;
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

  // ── looking into a room ─────────────────────────────────────────────────────────────────────────────

  private onDown = (e: PointerEvent): void => {
    this.flight = null; // a hand on the model takes over from a glide
    this.down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  };

  private onWheel = (): void => { this.flight = null; };

  /** A tap (not a drag) on a room glides the view over that room. */
  private onUp = (e: PointerEvent): void => {
    const d = this.down;
    this.down = null;
    if (!d || d.id !== e.pointerId || performance.now() - d.t > 450 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    const hit = ray.intersectObjects(this.spots, false)[0];
    if (hit) this.lookInto(hit.object.userData['center'] as THREE.Vector3, hit.object.userData['radius'] as number);
  };

  /** Glides to a view over one room, from the side the model is being looked at: steep enough to see over its walls, far enough to see them all. */
  private lookInto(center: THREE.Vector3, radius: number): void {
    const from = this.camera.position.clone().sub(this.controls.target);
    const turn = Math.atan2(from.z, from.x), up = THREE.MathUtils.degToRad(57);
    const aspect = (this.host.clientWidth || 1) / (this.host.clientHeight || 1);
    const d = Math.max(6, radius * 3.6 + 2) / (aspect < 1 ? Math.max(aspect * 1.1, 0.45) : 1);
    const target = new THREE.Vector3(center.x, center.y + 0.5, center.z);
    const position = new THREE.Vector3(Math.cos(turn) * Math.cos(up), Math.sin(up), Math.sin(turn) * Math.cos(up)).multiplyScalar(d).add(target);
    this.flight = { from: [this.camera.position.clone(), this.controls.target.clone()], to: [position, target], t0: performance.now(), dur: 650 };
  }

  // ── room names ──────────────────────────────────────────────────────────────────────────────────────

  private nameRooms(floor: PlanFloor, base: number): void {
    for (const room of floor.rooms) {
      const name = (room.name || '').trim();
      if (!name) continue;
      const p = labelPoint(room.pts), el = document.createElement('div');
      el.textContent = name;
      el.dataset['x'] = String(p.x * M);
      el.dataset['y'] = String(base);
      el.dataset['z'] = String(p.y * M);
      el.style.cssText = 'position:absolute;transform:translate(-50%,-50%);padding:3px 8px;border-radius:3px;white-space:nowrap;font-size:12px;font-weight:600;line-height:1.25;'
        + 'color:#212922;background:rgba(255,254,250,.88);box-shadow:0 1px 4px rgba(11,31,51,.16)';
      this.labels.appendChild(el);
    }
  }

  private placeNames(): void {
    if (this.labels.style.display === 'none') return;
    const w = this.host.clientWidth, h = this.host.clientHeight, v = new THREE.Vector3();
    for (const el of Array.from(this.labels.children) as HTMLElement[]) {
      v.set(Number(el.dataset['x']), Number(el.dataset['y']), Number(el.dataset['z'])).project(this.camera);
      el.style.visibility = v.z < 1 ? 'visible' : 'hidden'; // behind the viewer
      el.style.left = `${((v.x + 1) / 2) * w}px`;
      el.style.top = `${((1 - v.y) / 2) * h}px`;
    }
  }

  // ── building ────────────────────────────────────────────────────────────────────────────────────────

  private cached<T extends THREE.Material>(key: string, make: () => T): T {
    let m = this.own.get(key) as T | undefined;
    if (!m) { m = make(); this.own.set(key, m); }
    return m;
  }

  /** The floor of a room: boards, tiles or concrete laid in metres across the whole home, or the room's own colour. */
  private floorMaterial(room: PlanRoom, real: boolean): { mat: THREE.Material; tileM: number } {
    const finish = real ? finishOf(room) : null, tex = finish ? floorTexture(finish) : null;
    if (!finish || !tex) {
      const color = safeColor(room.color, '#f3eee2');
      return { mat: this.cached(`floorc:${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.6 })), tileM: 1 };
    }
    // the drawing doubles as relief: joints sit a little lower and catch the light
    const mat = this.cached(`floor:${finish}`, () => {
      const drawn = new THREE.MeshStandardMaterial({ map: tex.texture, roughness: tex.roughness, bumpMap: tex.texture, bumpScale: 0.7 });
      // wood: photographed boards take over from the drawn ones as soon as they have loaded
      void floorPhoto(finish).then((p) => {
        if (!p || this.disposed || this.own.get(`floor:${finish}`) !== drawn) return;
        Object.assign(drawn, { map: p.map, normalMap: p.normalMap, roughnessMap: p.roughnessMap, bumpMap: null, roughness: 1.15 });
        drawn.color.setRGB(...p.tint);
        drawn.needsUpdate = true;
      });
      return drawn;
    });
    return { mat, tileM: tex.tileM };
  }

  /** `own`: this floor's stairs as they are built; `under`: those of the floor below, which need a stairwell through this floor. */
  private buildFloor(plan: Plan, floor: PlanFloor, top: boolean, o: StageLook, base: number, own: PlanItem[] = [], under: PlanItem[] = []): THREE.Group {
    const g = new THREE.Group(), H = floor.height * M;
    const mode = o.walls ?? 'open', cut = top && mode === 'cut', glassy = mode === 'glass';
    /** How high this floor's walls are built. */
    const T = cut ? Math.min(CUT, H) : H;
    const wallMat = this.cached(glassy ? 'wall-glass' : 'wall', () => new THREE.MeshStandardMaterial(glassy
      ? { color: 0xf4f1ea, roughness: 0.92, transparent: true, opacity: 0.17, depthWrite: false }
      : { color: 0xf4f1ea, roughness: 0.92 }));
    const outMat = glassy ? wallMat : this.cached('wall-out', () => new THREE.MeshStandardMaterial({ color: OUTSIDE_FACE, roughness: 0.92 }));
    const capColor = safeColor(plan.wallColor, '#1d3044');
    const capMat = this.cached(`cap:${capColor}`, () => new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.8 }));
    const skirtMat = this.cached('skirting', () => new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.4 }));
    const glass = this.cached('glass', () => new THREE.MeshStandardMaterial({ color: 0xe2edf0, roughness: 0.05, transparent: true, opacity: 0.16 }));
    const leafMat = this.cached('leaf', () => new THREE.MeshStandardMaterial({ color: 0xb98e62, roughness: 0.65 }));
    const trimMat = this.cached('trim', () => new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 0.7 }));
    const frameMat = this.cached('frame', () => new THREE.MeshStandardMaterial({ color: 0xcdd2d6, roughness: 0.6 }));
    const metalMat = this.cached('metal', () => new THREE.MeshStandardMaterial({ color: 0x3d4550, roughness: 0.35, metalness: 0.6 }));
    const garageMat = this.cached('garage', () => new THREE.MeshStandardMaterial({ color: 0xc5c9cc, roughness: 0.7 }));
    const slabMat = this.cached('slab', () => new THREE.MeshStandardMaterial({ color: 0xd9d5cc, roughness: 0.9 }));
    // a wall box, face by face: its two ends, its top, its foot, the side of the room it belongs to, the far side
    const faces = (capped: boolean, outside: boolean): THREE.Material[] => [wallMat, wallMat, capped ? capMat : wallMat, wallMat, wallMat, outside ? outMat : wallMat];
    const FACES = { plain: faces(false, false), capped: faces(true, false), plainOut: faces(false, true), cappedOut: faces(true, true) };

    /** Partitions, hand-drawn walls and everything in them: one lot, drawn as a few meshes. */
    const inner = new THREE.Group();
    g.add(inner);
    if (glassy) this.ghosts.push(inner);

    /** A flat board standing on the plan: centred on `c` (cm), `len` long in the direction `dir`, `thick` across. Nothing stands above the cut. */
    const board = (into: THREE.Group, c: Pt, dir: Pt, len: number, thick: number, y0: number, y1: number, mat: THREE.Material | THREE.Material[], shadow = true): void => {
      y1 = Math.min(y1, T);
      if (len < 0.2 || y1 - y0 < 0.002) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len * M, y1 - y0, thick * M), mat);
      mesh.position.set(c.x * M, (y0 + y1) / 2, c.y * M);
      mesh.rotation.y = -Math.atan2(dir.y, dir.x);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      into.add(mesh);
    };

    // every door and window with the place where it goes through its wall
    const fitted = floor.openings.map((op) => ({ o: op, f: openingFrame(plan, floor, op) })).filter((x): x is { o: PlanOpening; f: Frame } => !!x.f);
    /** The wall each door or window was cut into: what fills the hole goes with that wall, and hides with it. */
    const owner = new Map<string, THREE.Group>();
    /**
     * The holes in one stretch of wall. A partition between two rooms is one wall, so it also takes the doors
     * that were put on it from the room on the other side.
     */
    const holes = (a: Pt, u: Pt, n: Pt, off: number, th: number) => fitted
      .filter(({ f }) => Math.abs(dot(f.u, u)) > 0.99)
      .map(({ o: op, f }) => { const rel = sub(add(f.c, mul(f.n, f.th / 2)), a); return { o: op, s: dot(rel, u), depth: dot(rel, n) }; })
      .filter((h) => h.depth > off - 0.5 && h.depth < off + th + 0.5)
      .map((h) => ({ s0: h.s - h.o.w / 2, s1: h.s + h.o.w / 2, o: h.o }))
      .sort((p, q) => p.s0 - q.s0);

    /**
     * A stretch of wall with its openings cut out: from s0 to s1 along the wall line, `th` thick outwards from
     * `off`. `skirt` says which of its two sides are rooms and get a skirting board; `outside` that its far
     * side is the open air.
     */
    const wallRun = (into: THREE.Group, a: Pt, u: Pt, n: Pt, s0: number, s1: number, off: number, th: number, ops: { s0: number; s1: number; o: PlanOpening }[], skirt: [boolean, boolean], outside: boolean): void => {
      const solid = (p: number, q: number, y0: number, y1: number): void => {
        if (q - p < 0.2 || y1 - y0 < 0.002) return;
        const capped = y1 >= T - 1e-6, c = add(a, mul(u, (p + q) / 2));
        board(into, add(c, mul(n, off + th / 2)), u, q - p, th, y0, y1, outside ? (capped ? FACES.cappedOut : FACES.plainOut) : capped ? FACES.capped : FACES.plain, !glassy);
        if (y0 > 0.001 || y1 < 0.3) return;
        if (skirt[0]) board(into, add(c, mul(n, off - 0.8)), u, q - p, 1.6, 0, 0.11, skirtMat, false);
        if (skirt[1]) board(into, add(c, mul(n, off + th + 0.8)), u, q - p, 1.6, 0, 0.11, skirtMat, false);
      };
      let at = s0;
      for (const op of ops) {
        if (op.s1 <= at || op.s0 >= s1) continue;
        const o0 = Math.max(at, op.s0), o1 = Math.min(s1, op.s1), sill = Math.max(0, op.o.sill * M), head = (op.o.sill + op.o.h) * M;
        solid(at, o0, 0, T);
        if (sill >= T - 0.08) solid(o0, o1, 0, T); // a window that starts above the cut is just wall
        else {
          if (head < T - 0.02) solid(o0, o1, head, T);
          if (sill > 0) solid(o0, o1, 0, sill);
          if (!owner.has(op.o.id)) owner.set(op.o.id, into);
        }
        at = o1;
      }
      solid(at, s1, 0, T);
    };
    // the stairs of the floor below come up through this one: no floor there, and no wall across the stairwell
    const wells = stairWells(under);
    /** A stretch of wall, left out where it would stand in a stairwell (an outside wall is never opened). */
    const wall = (into: THREE.Group, a: Pt, u: Pt, n: Pt, s0: number, s1: number, off: number, th: number, ops: { s0: number; s1: number; o: PlanOpening }[], skirt: [boolean, boolean], outside: boolean): void => {
      let at = s0;
      if (!outside && wells.length) {
        for (const [g0, g1] of wellSpans(add(a, mul(n, off + th / 2)), u, s0, s1, wells)) {
          if (g1 <= at) continue;
          if (g0 > at) wallRun(into, a, u, n, at, g0, off, th, ops, skirt, outside);
          at = Math.max(at, g1);
        }
      }
      if (s1 > at) wallRun(into, a, u, n, at, s1, off, th, ops, skirt, outside);
    };

    const tops = new THREE.Group();
    g.add(tops);
    floor.rooms.forEach((room, index) => {
      // the stairwells are cut out of the room's slab and its floor alike, whichever rooms they reach into
      const left = cutWells(room.pts, wells);
      const shapeOf = (flip: number): THREE.Shape[] => left.map((piece) => new THREE.Shape(piece.map((p) => new THREE.Vector2(p.x * M, flip * p.y * M))));
      // the slab under the room, and on it the floor itself, laid in metres so that the pattern runs on from room to room
      const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(shapeOf(1), { depth: SLAB, bevelEnabled: false }), slabMat);
      slab.rotation.x = Math.PI / 2;
      slab.position.y = -0.003;
      slab.receiveShadow = true;
      g.add(slab);
      const { mat, tileM } = this.floorMaterial(room, o.finishes !== false);
      const geo = new THREE.ShapeGeometry(shapeOf(-1));
      const uv = geo.attributes['uv'] as THREE.BufferAttribute, pos = geo.attributes['position'] as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / tileM, -pos.getY(i) / tileM);
      const topMesh = new THREE.Mesh(geo, mat);
      topMesh.rotation.x = -Math.PI / 2;
      topMesh.receiveShadow = true;
      const rb = bbox(room.pts), lp = labelPoint(room.pts);
      topMesh.userData['center'] = new THREE.Vector3(lp.x * M, base, lp.y * M);
      topMesh.userData['radius'] = (Math.hypot(rb.x1 - rb.x0, rb.y1 - rb.y0) * M) / 2;
      tops.add(topMesh);
      this.spots.push(topMesh);

      const n = room.pts.length, spans = room.pts.map((_, i) => edgeSpans(plan, floor, room, i));
      for (let i = 0; i < n; i++) {
        const e = edgeOf(room.pts, i), prev = edgeOf(room.pts, i - 1), next = edgeOf(room.pts, i + 1);
        // at an outside corner the wall runs on to cover the end of its neighbour
        const before = cross(prev.u, e.u) > 0.01 ? spans[(i - 1 + n) % n][spans[(i - 1 + n) % n].length - 1].th : 0;
        const after = cross(e.u, next.u) > 0.01 ? spans[(i + 1) % n][0].th : 0;
        spans[i].forEach((sp, k) => {
          const lead = k === 0 ? before : 0, tail = k === spans[i].length - 1 ? after : 0;
          const other = sp.room ? floor.rooms.findIndex((r) => r.id === sp.room) : -1;
          if (other >= 0 && other < index) {
            // the room on the other side has built this partition, door holes included: only the corners are left
            if (lead) wall(inner, e.a, e.u, e.n, sp.s0 - lead, sp.s0, 0, sp.th, [], [false, false], false);
            if (tail) wall(inner, e.a, e.u, e.n, sp.s1, sp.s1 + tail, 0, sp.th, [], [false, false], false);
            return;
          }
          let into = inner;
          const outside = other < 0;
          if (outside) {
            // an outside wall stands by itself: it is the one that can be in the way of the view
            into = new THREE.Group();
            g.add(into);
            const mid = add(e.a, mul(e.u, (sp.s0 + sp.s1) / 2));
            this.outer.push({ group: into, outward: new THREE.Vector3(e.n.x, 0, e.n.y), center: new THREE.Vector3(mid.x * M, base, mid.y * M) });
            if (glassy) this.ghosts.push(into);
          }
          wall(into, e.a, e.u, e.n, sp.s0 - lead, sp.s1 + tail, 0, sp.th, holes(e.a, e.u, e.n, 0, sp.th), [true, !outside], outside);
        });
      }
    });
    for (const w of floor.walls) {
      const len = dist(w.a, w.b) || 1e-6, u = { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len }, nn = { x: u.y, y: -u.x };
      wall(inner, w.a, u, nn, 0, len, -w.thick / 2, w.thick, holes(w.a, u, nn, -w.thick / 2, w.thick), [true, true], false);
    }

    // what fills each hole: a leaf standing open on its hinge, glass in a frame, a garage door
    for (const { o: op, f } of fitted) {
      const into = owner.get(op.id);
      if (!into || op.kind === 'opening') continue;
      const head = (op.sill + op.h) * M, whole = head < T - 0.02; // cut walls cut their doors and windows too
      const top2 = Math.min(T, head), sill = Math.max(0, op.sill * M), half = op.w / 2;
      const mid = add(f.c, mul(f.n, f.th / 2)), along = (x: number, y = f.th / 2): Pt => add(add(f.c, mul(f.u, x)), mul(f.n, y));
      const glazed = isWindow(op.kind) || op.kind === 'sliding-door';
      // the lining of the hole
      const mat = glazed ? frameMat : trimMat, deep = glazed ? Math.min(f.th, 9) : f.th + 2.4, bar = glazed ? 5 : 3;
      board(into, along(-half + bar / 2), f.u, bar, deep, sill, top2, mat);
      board(into, along(half - bar / 2), f.u, bar, deep, sill, top2, mat);
      if (whole) board(into, mid, f.u, op.w, deep, top2 - bar * M, top2, mat);
      if (glazed) {
        board(into, mid, f.u, op.w, deep, sill, sill + bar * M, mat);
        if (op.w > 110) board(into, mid, f.u, 4, deep * 0.7, sill, top2, mat);
        board(into, mid, f.u, op.w - bar * 2, 2, sill + bar * M, whole ? top2 - bar * M : top2, glass, false);
        continue;
      }
      const side = op.out ? 1 : -1, y = op.out ? f.th : 0, doorTop = whole ? top2 - bar * M - 0.004 : top2;
      /** One leaf, turned `open` radians about its hinge towards the side it swings to. */
      const leaf = (hinge: number, towards: number, len: number, open: number): void => {
        const dir = add(mul(f.u, towards * Math.cos(open)), mul(f.n, side * Math.sin(open))), h = along(hinge, y);
        board(into, add(h, mul(dir, len / 2)), dir, len, 4, 0.006, doorTop, leafMat);
        board(into, add(h, mul(dir, len - 8)), dir, 3, 11, 1.0, 1.035, metalMat);
      };
      switch (op.kind) {
        case 'door': leaf(op.flip ? half - bar : -half + bar, op.flip ? -1 : 1, op.w - bar * 2, 1.2); break;
        case 'double-door': leaf(-half + bar, 1, half - bar, 1.2); leaf(half - bar, -1, half - bar, 1.2); break;
        case 'pocket-door': board(into, along(op.flip ? half - op.w * 0.28 : -half + op.w * 0.28), f.u, op.w * 0.5, 4, 0.006, doorTop, leafMat); break;
        case 'folding-door': {
          // four panels folded back towards the hinge side
          const seg = (op.w - bar * 2) / 4, reach = seg * 0.62, depth = Math.sqrt(Math.max(0, seg * seg - reach * reach));
          for (let i = 0; i < 4; i++) {
            const p0 = along(-half + bar + reach * i, y + (i % 2 ? side * depth : 0)), p1 = along(-half + bar + reach * (i + 1), y + (i % 2 ? 0 : side * depth));
            const d = sub(p1, p0), l = Math.hypot(d.x, d.y) || 1;
            board(into, mul(add(p0, p1), 0.5), { x: d.x / l, y: d.y / l }, l, 3, 0.006, doorTop, leafMat);
          }
          break;
        }
        default: board(into, mid, f.u, op.w - bar * 2, 5, 0.006, doorTop, garageMat);
      }
    }
    // one mesh a material for each lot of walls: built as they are, every stretch costs six draw calls
    fuseParts(inner);
    for (const w of this.outer) if (w.group.parent === g) fuseParts(w.group);

    // stairs: what runs along a wall gets no handrail
    const wallLines: [Pt, Pt][] = [
      ...flatMap(floor.rooms, (r) => r.pts.map((p, i): [Pt, Pt] => [p, r.pts[(i + 1) % r.pts.length]])),
      ...floor.walls.map((w): [Pt, Pt] => [w.a, w.b]),
    ];
    const wallAt = nearWall(wallLines);
    const stairMats: StairMats = {
      mass: this.cached('stair-mass', () => new THREE.MeshStandardMaterial({ color: 0xefebe3, roughness: 0.9 })),
      tread: this.cached('stair-tread', () => new THREE.MeshStandardMaterial({ color: 0x8f6040, roughness: 0.55 })),
      rail: metalMat,
    };
    // a guard rail round every stairwell, open where the stairs arrive
    for (const well of wells) {
      const guard = wellRail(well, metalMat, wallAt, cut ? T : Infinity);
      guard.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      g.add(guard);
    }

    // two flights side by side that run opposite ways are one staircase that turns back
    const turns = stairTurns(own), settled = new Map(own.map((st) => [st.id, st]));
    for (const drawn of floor.items) {
      const item = settled.get(drawn.id) ?? drawn; // stairs stand where they can be used (see settledStairs)
      const sym = SYMBOL[item.sym];
      if (!sym) continue;
      // stairs drawn again on this floor over the ones from below are the same stairs, seen from the top
      if (isStairs(item.sym) && under.some((st) => onStairs(st, { x: item.x, y: item.y }))) continue;
      if (cut && (sym.lift ?? 0) * M > CUT - 0.3) continue; // what hangs on a wall would float above the cut walls
      const color = safeColor(item.color, sym.tone ?? sym.color ?? '#e7e1d7'), size: [number, number, number] = [item.w * M, Math.max(0.02, item.h * M), item.d * M];
      const paint = () => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
      const solid = sym.solid ?? 'box';
      let obj: THREE.Object3D | null = null, model = false;
      // up to the top of the floor above, through its slab; cut with the walls in a section model
      if (isStairs(item.sym)) obj = buildStairs(item, floor.height * M + SLAB, cut ? T : Infinity, stairMats, wallAt, turns.get(item.id));
      else if (sym.k3) {
        model = true;
        obj = buildFurniture(sym.k3, size, color === '#ffffff' ? '#e7e1d7' : color);
        if (item.sym === 'tv-unit') {
          // the drawing shows a screen on the unit, so the model carries one too
          const tv = buildFurniture('tv', [Math.min(size[0] * 0.8, 1.45), Math.min(0.82, size[0] * 0.46), 0.08], '#1d1e20');
          tv.position.y = size[1];
          const both = new THREE.Group();
          both.add(obj, tv);
          obj = both;
        }
      } else if (!item.h || solid === '') obj = null;
      else if (solid === 'round') {
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, size[1], 28), paint());
        mesh.scale.set(size[0], 1, size[2]);
        mesh.position.y = size[1] / 2;
        obj = mesh;
      } else if (solid === 'pole') {
        const group = new THREE.Group(), r = Math.min(size[0], size[2]) / 2, mat = paint();
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(r, 0.2), Math.min(r, 0.22), 0.04, 24), mat);
        foot.position.y = 0.02;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, size[1], 12), mat);
        pole.position.y = size[1] / 2;
        const head = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.25, r, Math.min(0.3, size[1] * 0.14), 24), mat);
        head.position.y = size[1] - Math.min(0.3, size[1] * 0.14) / 2;
        group.add(foot, pole, head);
        obj = group;
      } else if (solid === 'tree') {
        const group = new THREE.Group(), r = Math.min(size[0], size[2]) / 2, trunkH = size[1] * 0.5;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.09, r * 0.13, trunkH, 12), new THREE.MeshStandardMaterial({ color: 0x7a5236, roughness: 0.9 }));
        trunk.position.y = trunkH / 2;
        const crown = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), new THREE.MeshStandardMaterial({ color: item.color ? color : 0x6f9460, roughness: 0.95 }));
        crown.scale.y = Math.max(0.5, (size[1] - trunkH) / (2 * r) + 0.25);
        crown.position.y = trunkH + r * crown.scale.y * 0.8;
        group.add(trunk, crown);
        obj = group;
      } else {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), paint());
        mesh.position.y = size[1] / 2;
        obj = mesh;
      }
      if (!obj) continue;
      const curtain = sym.k3 === 'curtain';
      obj.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = !m.userData['noShadow'] && !curtain; m.receiveShadow = true; } });
      if (model) fuseParts(obj); // a few meshes a piece, not one for every board and cushion
      const holder = new THREE.Group();
      holder.add(obj);
      holder.position.set(item.x * M, (sym.lift ?? 0) * M, item.y * M);
      holder.rotation.y = (-item.rot * Math.PI) / 180;
      if (item.mirror) holder.scale.x = -1;
      g.add(holder);
    }
    return g;
  }

  // ── tidying ─────────────────────────────────────────────────────────────────────────────────────────

  /** Takes the model off the stage. It is freed after the next picture (see `trash`). */
  private clear(): void {
    this.model.removeFromParent();
    this.trash.push(this.model);
    this.model = new THREE.Group();
    this.scene.add(this.model);
    this.own = new Map();
    this.outer = [];
    this.ghosts = [];
    this.spots = [];
    this.labels.textContent = '';
  }

  private emptyTrash(): void {
    if (!this.trash.length) return;
    // materials that the furniture models share live on in the new model: those are not freed
    const live = new Set<THREE.Material>();
    this.model.traverse((x) => { const m = (x as THREE.Mesh).material; if (m) for (const one of Array.isArray(m) ? m : [m]) live.add(one); });
    for (const old of this.trash) free(old, live);
    this.trash = [];
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('wheel', this.onWheel);
    this.controls.dispose();
    for (const old of [...this.trash, this.model]) free(old, new Set());
    this.trash = [];
    this.ground.geometry.dispose();
    (this.ground.material as THREE.Material).dispose();
    this.scene.environment?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labels.remove();
  }
}

/** Frees the geometry and the materials of everything under `o`, but for the materials in `keep`. */
function free(o: THREE.Object3D, keep: Set<THREE.Material>): void {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat && !keep.has(mat)) mat.dispose();
  });
}
