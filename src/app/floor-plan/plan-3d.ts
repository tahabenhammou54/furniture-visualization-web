// Floor Plan Maker: the 3D view. Walls are built wall by wall from boxes with the door and window holes cut
// out, then each hole gets its door or window; furniture uses the Home Tour's models where one exists and a
// simple shape otherwise.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildFurniture } from '../home-tour/apartment-fixtures';
import { Frame, Plan, PlanFloor, PlanOpening, Pt, add, bbox, cross, dist, dot, edgeOf, edgeSpans, mul, openingFrame, safeColor, sub } from './plan-model';
import { SYMBOL, isWindow } from './plan-symbols';

const M = 0.01; // centimetres to metres
const SLAB = 0.14;

export class PlanStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  private controls: OrbitControls;
  private model = new THREE.Group();
  private observer: ResizeObserver;
  private frame = 0;
  private home = { target: new THREE.Vector3(), position: new THREE.Vector3(6, 8, 9) };

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f96, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(9, 16, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -22;
    sun.shadow.camera.right = sun.shadow.camera.top = 22;
    sun.shadow.camera.far = 70;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun, this.model);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 120;

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    const loop = () => {
      this.frame = requestAnimationFrame(loop);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  private resize(): void {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Builds the floors up to and including `upTo` (the ones above are left out so the view stays open). */
  show(plan: Plan, upTo: number, o: { below: boolean; background: string; keepView?: boolean }): void {
    this.clear();
    this.scene.background = new THREE.Color(o.background);
    const dark = new THREE.Color(o.background).getHSL({ h: 0, s: 0, l: 0 }).l < 0.4;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: dark ? 0x12293f : 0xe9e7e0, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -SLAB - 0.005;
    ground.receiveShadow = true;
    this.model.add(ground);

    let base = 0;
    const pts: Pt[] = [];
    plan.floors.forEach((floor, i) => {
      if (i > upTo) return;
      if (i === upTo || o.below) {
        const g = this.buildFloor(plan, floor);
        g.position.y = base;
        this.model.add(g);
        for (const r of floor.rooms) pts.push(...r.pts);
        for (const it of floor.items) pts.push({ x: it.x, y: it.y });
      }
      if (o.below) base += floor.height * M + SLAB;
    });

    const b = pts.length ? bbox(pts) : { x0: -300, y0: -300, x1: 300, y1: 300 };
    const cx = ((b.x0 + b.x1) / 2) * M, cz = ((b.y0 + b.y1) / 2) * M, r = Math.max(3, (Math.hypot(b.x1 - b.x0, b.y1 - b.y0) * M) / 2);
    const top = o.below ? Math.max(0, base - plan.floors[Math.min(upTo, plan.floors.length - 1)].height * M - SLAB) : 0;
    // far enough to see the whole plan, and the floors under it when they are shown
    const d = Math.max(5, r * 1.2 + top * 0.5);
    this.home.target.set(cx, top * 0.6 + 0.4, cz);
    this.home.position.set(cx + d * 0.7, top + d * 1.35, cz + d * 1.45);
    if (!o.keepView) this.resetView();
  }

  resetView(): void {
    this.controls.target.copy(this.home.target);
    this.camera.position.copy(this.home.position);
    this.controls.update();
  }

  /** Looks straight down, like the drawing. */
  topView(): void {
    const d = this.camera.position.distanceTo(this.controls.target);
    this.camera.position.set(this.home.target.x, this.home.target.y + d, this.home.target.z + 0.01);
    this.controls.target.copy(this.home.target);
    this.controls.update();
  }

  snapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  private buildFloor(plan: Plan, floor: PlanFloor): THREE.Group {
    const g = new THREE.Group(), H = floor.height * M;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.92 });
    const capMat = new THREE.MeshStandardMaterial({ color: safeColor(plan.wallColor, '#1d3044'), roughness: 0.8 });
    const glass = new THREE.MeshStandardMaterial({ color: 0xa9d0e6, transparent: true, opacity: 0.38, roughness: 0.1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xb98e62, roughness: 0.65 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 0.7 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xcdd2d6, roughness: 0.6 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x3d4550, roughness: 0.35, metalness: 0.6 });
    const garageMat = new THREE.MeshStandardMaterial({ color: 0xc5c9cc, roughness: 0.7 });

    /** A flat board standing on the plan: centred on `c` (cm), `len` long in the direction `dir`, `thick` across. */
    const board = (c: Pt, dir: Pt, len: number, thick: number, y0: number, y1: number, mat: THREE.Material, shadow = true) => {
      if (len < 0.2 || y1 - y0 < 0.002) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len * M, y1 - y0, thick * M), mat);
      mesh.position.set(c.x * M, (y0 + y1) / 2, c.y * M);
      mesh.rotation.y = -Math.atan2(dir.y, dir.x);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      g.add(mesh);
    };
    /** A box standing on a wall line: from s0 to s1 along the wall, `th` thick outwards, between two heights. */
    const piece = (a: Pt, u: Pt, n: Pt, s0: number, s1: number, off: number, th: number, y0: number, y1: number, mat: THREE.Material) => {
      if (s1 - s0 < 0.2) return;
      board(add(add(a, mul(u, (s0 + s1) / 2)), mul(n, off + th / 2)), u, s1 - s0, th, y0, y1, mat);
    };

    // every door and window with the place where it goes through its wall
    const fitted = floor.openings.map((o) => ({ o, f: openingFrame(plan, floor, o) })).filter((x): x is { o: PlanOpening; f: Frame } => !!x.f);
    /**
     * The holes in one stretch of wall. A partition between two rooms is one wall, so it also takes the doors
     * that were put on it from the room on the other side.
     */
    const holes = (a: Pt, u: Pt, n: Pt, off: number, th: number) => fitted
      .filter(({ f }) => Math.abs(dot(f.u, u)) > 0.99)
      .map(({ o, f }) => { const rel = sub(add(f.c, mul(f.n, f.th / 2)), a); return { o, s: dot(rel, u), depth: dot(rel, n) }; })
      .filter((h) => h.depth > off - 0.5 && h.depth < off + th + 0.5)
      .map((h) => ({ s0: h.s - h.o.w / 2, s1: h.s + h.o.w / 2, o: h.o }))
      .sort((p, q) => p.s0 - q.s0);

    /** A stretch of wall with its openings cut out. */
    const wall = (a: Pt, u: Pt, n: Pt, s0: number, s1: number, off: number, th: number, ops: { s0: number; s1: number; o: PlanOpening }[]) => {
      const solid = (p: number, q: number, y0: number, y1: number) => {
        piece(a, u, n, p, q, off, th, y0, y1 >= H ? H - 0.012 : y1, wallMat);
        if (y1 >= H) piece(a, u, n, p, q, off, th, H - 0.012, H, capMat);
      };
      let at = s0;
      for (const op of ops) {
        if (op.s1 <= at || op.s0 >= s1) continue;
        const o0 = Math.max(at, op.s0), o1 = Math.min(s1, op.s1), top = Math.min(H, (op.o.sill + op.o.h) * M), sill = Math.max(0, op.o.sill * M);
        solid(at, o0, 0, H);
        solid(o0, o1, top, H);
        if (sill > 0) piece(a, u, n, o0, o1, off, th, 0, sill, wallMat);
        at = o1;
      }
      solid(at, s1, 0, H);
    };

    floor.rooms.forEach((room, index) => {
      const shape = new THREE.Shape(room.pts.map((p) => new THREE.Vector2(p.x * M, p.y * M)));
      const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: SLAB, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: safeColor(room.color, '#f3eee2'), roughness: 0.85, side: THREE.DoubleSide }));
      slab.rotation.x = Math.PI / 2;
      slab.receiveShadow = true;
      g.add(slab);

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
            if (lead) wall(e.a, e.u, e.n, sp.s0 - lead, sp.s0, 0, sp.th, []);
            if (tail) wall(e.a, e.u, e.n, sp.s1, sp.s1 + tail, 0, sp.th, []);
            return;
          }
          wall(e.a, e.u, e.n, sp.s0 - lead, sp.s1 + tail, 0, sp.th, holes(e.a, e.u, e.n, 0, sp.th));
        });
      }
    });
    for (const w of floor.walls) {
      const len = dist(w.a, w.b) || 1e-6, u = { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len }, nn = { x: u.y, y: -u.x };
      wall(w.a, u, nn, 0, len, -w.thick / 2, w.thick, holes(w.a, u, nn, -w.thick / 2, w.thick));
    }

    // what fills each hole: a leaf standing open on its hinge, glass in a frame, a garage door
    for (const { o, f } of fitted) {
      if (o.kind === 'opening') continue;
      const top = Math.min(H, (o.sill + o.h) * M), sill = Math.max(0, o.sill * M), half = o.w / 2;
      const mid = add(f.c, mul(f.n, f.th / 2)), along = (x: number, y = f.th / 2): Pt => add(add(f.c, mul(f.u, x)), mul(f.n, y));
      const glazed = isWindow(o.kind) || o.kind === 'sliding-door';
      // the lining of the hole
      const mat = glazed ? frameMat : trimMat, deep = glazed ? Math.min(f.th, 9) : f.th + 2.4, bar = glazed ? 5 : 3;
      board(along(-half + bar / 2), f.u, bar, deep, sill, top, mat);
      board(along(half - bar / 2), f.u, bar, deep, sill, top, mat);
      board(mid, f.u, o.w, deep, top - bar * M, top, mat);
      if (glazed) {
        board(mid, f.u, o.w, deep, sill, sill + bar * M, mat);
        if (o.w > 110) board(mid, f.u, 4, deep * 0.7, sill, top, mat);
        board(mid, f.u, o.w - bar * 2, 2, sill + bar * M, top - bar * M, glass, false);
        continue;
      }
      const side = o.out ? 1 : -1, y = o.out ? f.th : 0, doorTop = top - bar * M - 0.004;
      /** One leaf, turned `open` radians about its hinge towards the side it swings to. */
      const leaf = (hinge: number, towards: number, len: number, open: number) => {
        const dir = add(mul(f.u, towards * Math.cos(open)), mul(f.n, side * Math.sin(open))), h = along(hinge, y);
        board(add(h, mul(dir, len / 2)), dir, len, 4, 0.006, doorTop, leafMat);
        board(add(h, mul(dir, len - 8)), dir, 3, 11, 1.0, 1.035, metalMat);
      };
      switch (o.kind) {
        case 'door': leaf(o.flip ? half - bar : -half + bar, o.flip ? -1 : 1, o.w - bar * 2, 1.2); break;
        case 'double-door': leaf(-half + bar, 1, half - bar, 1.2); leaf(half - bar, -1, half - bar, 1.2); break;
        case 'pocket-door': board(along(o.flip ? half - o.w * 0.28 : -half + o.w * 0.28), f.u, o.w * 0.5, 4, 0.006, doorTop, leafMat); break;
        case 'folding-door': {
          // four panels folded back towards the hinge side
          const seg = (o.w - bar * 2) / 4, reach = seg * 0.62, depth = Math.sqrt(Math.max(0, seg * seg - reach * reach));
          for (let i = 0; i < 4; i++) {
            const p0 = along(-half + bar + reach * i, y + (i % 2 ? side * depth : 0)), p1 = along(-half + bar + reach * (i + 1), y + (i % 2 ? 0 : side * depth));
            const d = sub(p1, p0), l = Math.hypot(d.x, d.y) || 1;
            board(mul(add(p0, p1), 0.5), { x: d.x / l, y: d.y / l }, l, 3, 0.006, doorTop, leafMat);
          }
          break;
        }
        default: board(mid, f.u, o.w - bar * 2, 5, 0.006, doorTop, garageMat);
      }
    }

    for (const item of floor.items) {
      const sym = SYMBOL[item.sym];
      if (!sym) continue;
      const color = safeColor(item.color, sym.tone ?? sym.color ?? '#e7e1d7'), size: [number, number, number] = [item.w * M, Math.max(0.02, item.h * M), item.d * M];
      const paint = () => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
      const solid = sym.solid ?? 'box';
      let obj: THREE.Object3D | null = null;
      if (item.sym === 'stairs') obj = this.steps(size, floor.height * M);
      else if (sym.k3) {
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
        const group = new THREE.Group(), r = Math.min(size[0], size[2]) / 2;
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(r, 0.2), Math.min(r, 0.22), 0.04, 24), paint());
        foot.position.y = 0.02;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, size[1], 12), paint());
        pole.position.y = size[1] / 2;
        const head = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.25, r, Math.min(0.3, size[1] * 0.14), 24), paint());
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
      obj.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      const holder = new THREE.Group();
      holder.add(obj);
      holder.position.set(item.x * M, (sym.lift ?? 0) * M, item.y * M);
      holder.rotation.y = (-item.rot * Math.PI) / 180;
      if (item.mirror) holder.scale.x = -1;
      g.add(holder);
    }
    return g;
  }

  /** A straight flight climbing from the front of the symbol to its back. */
  private steps(size: [number, number, number], rise: number): THREE.Group {
    const g = new THREE.Group(), n = Math.max(3, Math.round(size[2] / 0.27)), mat = new THREE.MeshStandardMaterial({ color: 0xd9cbb3, roughness: 0.8 });
    for (let i = 0; i < n; i++) {
      const h = (rise / n) * (i + 1), mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], h, size[2] / n), mat);
      mesh.position.set(0, h / 2, size[2] / 2 - (size[2] / n) * (i + 0.5));
      g.add(mesh);
    }
    return g;
  }

  private clear(): void {
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
    });
    this.model.clear();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
