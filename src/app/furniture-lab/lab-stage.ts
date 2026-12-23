import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FurnitureId, FurnitureModel, ModelPart } from '../models/apartment.model';
import { buildFurniture } from '../home-tour/apartment-fixtures';
import { buildModel } from '../home-tour/furniture-model';
import { onSurfaceLoaded } from '../home-tour/surfaces';

const FOV = 30;

/**
 * The lab's 3D bench: one piece of furniture, built exactly the way the 3D Home Tour builds it, that can be
 * turned by hand and photographed from the side the user's photo shows it from.
 */
export class LabStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 60);
  private readonly controls: OrbitControls;
  private readonly env: THREE.WebGLRenderTarget;
  private readonly floor: THREE.Mesh;
  private piece: THREE.Object3D | null = null;
  private centre = new THREE.Vector3();
  private radius = 0.5;
  private readonly observer: ResizeObserver;
  private readonly offSurface: () => void;
  /** True when the last `show` fell back to the catalog shape because the recipe could not be built. */
  fallback = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.6;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2c8, 1.1));
    const sun = new THREE.DirectionalLight(0xfff4e6, 2.2);
    sun.position.set(2.2, 4.5, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -3;
    sun.shadow.camera.right = sun.shadow.camera.top = 3;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    // a floor that only shows the piece's shadow
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.ShadowMaterial({ opacity: 0.16 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = false;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.addEventListener('change', () => this.render());
    this.offSurface = onSurfaceLoaded(() => this.render());

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement ?? canvas);
    this.resize();
  }

  /** Builds the piece and looks at it from `view` / `pitch` degrees (see LabPiece). */
  show(model: FurnitureModel | null, kind: FurnitureId, view: number, pitch: number): void {
    this.clear();
    let piece: THREE.Object3D | null = null;
    this.fallback = false;
    if (model) {
      try {
        piece = buildModel(model, model.size, model.main);
      } catch {
        piece = null;
      }
    }
    if (!piece) {
      this.fallback = true;
      piece = buildFurniture(kind, model?.size ?? [1, 0.8, 0.8], model?.main ?? '#b9ad99');
    }
    piece.traverse((o) => { if ((o as THREE.Mesh).isMesh && !o.userData['noShadow']) o.castShadow = true; });
    this.piece = piece;
    this.scene.add(piece);
    const box = new THREE.Box3().setFromObject(piece);
    box.getCenter(this.centre);
    this.radius = Math.max(0.08, box.getSize(new THREE.Vector3()).length() / 2);
    this.lookFrom(view, pitch);
  }

  /** Puts the camera where the photo's camera was: `view` degrees round the piece from its front, `pitch` above it. */
  lookFrom(view: number, pitch: number): void {
    const a = THREE.MathUtils.degToRad(view), p = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(pitch, 0, 85));
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p));
    const distance = (this.radius / Math.sin(THREE.MathUtils.degToRad(FOV / 2))) * 1.08;
    this.camera.position.copy(this.centre).addScaledVector(dir, distance);
    this.controls.target.copy(this.centre);
    this.controls.minDistance = distance * 0.35;
    this.controls.maxDistance = distance * 3;
    this.controls.update();
    this.render();
  }

  /** Where the camera is now, in the same terms: degrees round the piece from its front, and above it. */
  angles(): { view: number; pitch: number } {
    const d = this.camera.position.clone().sub(this.controls.target);
    const flat = Math.hypot(d.x, d.z);
    return {
      view: Math.round(THREE.MathUtils.radToDeg(Math.atan2(d.x, d.z))),
      pitch: Math.round(THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.atan2(d.y, flat)), 0, 80)),
    };
  }

  /** A square picture of the piece on a plain pale background, from `view` / `pitch`: what the check compares with the photo. */
  snapshot(view: number, pitch: number, px = 768): Promise<Blob> {
    return this.square(px, () => {
      this.lookFrom(view, pitch);
      return toJpeg(this.canvas);
    });
  }

  /**
   * One picture holding the piece seen from each of `views` (degrees round it), numbered from 1 in rows of
   * four: the AI picks the one that matches the photo, which finds the photo's side far more reliably than
   * asking it for an angle.
   */
  sides(views: number[], pitch: number, tile = 384): Promise<Blob> {
    const cols = Math.min(4, views.length), rows = Math.ceil(views.length / cols);
    const sheet = document.createElement('canvas');
    sheet.width = cols * tile;
    sheet.height = rows * tile;
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#e6e9ed';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    return this.square(tile, () => {
      views.forEach((view, i) => {
        const x = (i % cols) * tile, y = Math.floor(i / cols) * tile;
        this.lookFrom(view, pitch);
        ctx.drawImage(this.canvas, x, y, tile, tile);
        ctx.strokeStyle = '#9aa3ad';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
        ctx.fillStyle = '#0b1f33';
        ctx.fillRect(x + 1, y + 1, 54, 54);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 38px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), x + 28, y + 30);
      });
      return toJpeg(sheet);
    });
  }

  /** Runs `draw` with the bench as a square of `px` on a plain background, then puts back what the person was looking at. */
  private square<T>(px: number, draw: () => Promise<T>): Promise<T> {
    const size = this.renderer.getSize(new THREE.Vector2());
    const ratio = this.renderer.getPixelRatio();
    const position = this.camera.position.clone(), target = this.controls.target.clone();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(px, px, false);
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();
    // pale grey, not white: cream and white upholstery keeps its outline
    this.scene.background = new THREE.Color(0xe6e9ed);
    let done: Promise<T>;
    try {
      // pictures are read from the canvas inside draw, so drawing the live view again afterwards is safe
      done = draw();
    } finally {
      this.scene.background = null;
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(size.x, size.y, false);
      this.camera.aspect = size.x / Math.max(1, size.y);
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.controls.update();
    }
    return done.finally(() => this.render());
  }

  private resize(): void {
    const host = this.canvas.parentElement ?? this.canvas;
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private clear(): void {
    if (!this.piece) return;
    this.scene.remove(this.piece);
    if (!this.piece.userData['sharedGeometry']) this.piece.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.piece = null;
  }

  dispose(): void {
    this.observer.disconnect();
    this.offSurface();
    this.clear();
    this.controls.dispose();
    this.env.dispose();
    this.floor.geometry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/**
 * The recipe at another overall size: every part is scaled with it, so the recipe still fills its box (the
 * server compares the two) and proportions follow what the person typed.
 */
export function resizeModel(model: FurnitureModel, size: [number, number, number]): FurnitureModel {
  const s = size.map((v, i) => v / Math.max(0.001, model.size[i])) as [number, number, number];
  const flat = (s[0] + s[2]) / 2; // round things stay round
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const parts = model.parts.map((p): ModelPart => {
    const q: ModelPart = { ...p };
    if (p.p) q.p = [r3(p.p[0] * s[0]), r3(p.p[1] * s[1]), r3(p.p[2] * s[2])];
    if (p.step) q.step = [r3(p.step[0] * s[0]), r3(p.step[1] * s[1]), r3(p.step[2] * s[2])];
    if (p.d) {
      q.d = p.s === 'cyl' ? [r3(p.d[0] * flat), r3(p.d[1] * s[1]), r3(p.d[2] * flat)]
        : p.s === 'torus' ? [r3(p.d[0] * flat), r3(p.d[1] * s[1]), r3(p.d[2] * flat)]
        : [r3(p.d[0] * s[0]), r3(p.d[1] * s[1]), r3(p.d[2] * s[2])];
    }
    if (p.pts) {
      q.pts = p.s === 'tube' ? p.pts.map((t) => [r3(t[0] * s[0]), r3(t[1] * s[1]), r3(t[2] * s[2])])
        : p.s === 'lathe' ? p.pts.map((t) => [r3(t[0] * flat), r3(t[1] * s[1])])
        : p.pts.map((t) => [r3(t[0] * s[0]), r3(t[1] * s[2])]);
    }
    return q;
  });
  return { ...model, size: [r3(size[0]), r3(size[1]), r3(size[2])], parts };
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/jpeg', 0.9));
}
