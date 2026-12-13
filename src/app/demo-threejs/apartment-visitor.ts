import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * The visitor who walks the apartment in third-person view.
 *
 * The character is assets/demo-threejs/visitor.glb: a MakeHuman figure (body, ponytail, knit sweater,
 * wool trousers, shoes: all CC0 assets of the MakeHuman Community, see visitor.LICENSE.txt next to it)
 * on MakeHuman's "game engine" skeleton. There are no animation clips: `pose` sets the bones each
 * frame from the distance walked, so the feet keep pace with the floor at any speed.
 * Until the file has loaded (or if it cannot), a simple stand-in figure is shown.
 */
export interface Visitor {
  root: THREE.Group;
  /**
   * @param phase  walk cycle angle: advances 2π per stride (two steps)
   * @param gait   0 standing … 1 walking … ~1.6 hurrying
   * @param time   seconds, for breathing while standing
   */
  pose(phase: number, gait: number, time: number): void;
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
/** Metres walked per stride of the rigged character (two steps). */
export const STRIDE = 1.3;

interface Joint { bone: THREE.Bone; restLocal: THREE.Quaternion; restWorld: THREE.Quaternion; restWorldInv: THREE.Quaternion; restPos: THREE.Vector3 }

export async function loadVisitor(url = 'assets/demo-threejs/visitor.glb'): Promise<Visitor> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = new THREE.Group();
  root.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);

  // materials: the exporter marks everything as blended; only hair, lashes and brows have cut-out edges
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // the skinned bounds are the rest pose's
    const m = mesh.material as THREE.MeshStandardMaterial;
    const name = m.name.toLowerCase();
    const cutout = /ponytail|eyelash|eyebrow/.test(name);
    m.transparent = false;
    m.depthWrite = true;
    m.alphaTest = cutout ? 0.35 : 0;
    m.side = cutout || /sweater|pants|shoes/.test(name) ? THREE.DoubleSide : THREE.FrontSide;
    m.metalness = 0;
    m.roughness = /low-poly/.test(name) ? 0.25 : /body/.test(name) ? 0.6 : 0.85;
    // the knit and the wool keep their weave but take the outfit's colours
    if (/sweater/.test(name)) recolor(m, '#bf6f55');
    if (/pants/.test(name)) recolor(m, '#d9cdb9');
    if (/shoes/.test(name)) { recolor(m, '#e9e5dc'); m.normalMap = null; }
  });

  const joints = new Map<string, Joint>();
  gltf.scene.traverse((o) => {
    const bone = o as THREE.Bone;
    if (!bone.isBone) return;
    const restWorld = bone.getWorldQuaternion(new THREE.Quaternion());
    joints.set(bone.name, {
      bone, restLocal: bone.quaternion.clone(), restWorld, restWorldInv: restWorld.clone().invert(),
      restPos: bone.getWorldPosition(new THREE.Vector3()),
    });
  });
  const J = (name: string) => joints.get(name);

  /** Turns a bone by `r` (given in the character's own axes) from its rest pose, on top of its parent's turn. */
  const q = new THREE.Quaternion();
  const turn = (name: string, r: THREE.Quaternion) => {
    const j = J(name);
    if (!j) return;
    j.bone.quaternion.copy(j.restLocal).multiply(q.copy(j.restWorldInv)).multiply(r).multiply(j.restWorld);
  };

  // arms rest stretched out: the turn that hangs each one at the side, and the axis its elbow bends forward on
  const arm = (['l', 'r'] as const).map((s) => {
    const a = J(`upperarm_${s}`), b = J(`lowerarm_${s}`), c = J(`hand_${s}`);
    const side = s === 'l' ? 1 : -1;
    if (!a || !b || !c) return { s, side, hang: new THREE.Quaternion(), foreHang: new THREE.Quaternion(), bend: X.clone() };
    const upper = b.restPos.clone().sub(a.restPos).normalize();
    const fore = c.restPos.clone().sub(b.restPos).normalize();
    const hang = new THREE.Quaternion().setFromUnitVectors(upper, new THREE.Vector3(side * 0.12, -1, -0.04).normalize());
    // the forearm continues almost straight down from the hung upper arm; `bend` is the elbow's axis seen from there
    const back = hang.clone().invert();
    const foreHang = new THREE.Quaternion().setFromUnitVectors(fore, new THREE.Vector3(side * 0.06, -1, 0.1).normalize().applyQuaternion(back));
    return { s, side, hang, foreHang, bend: X.clone().applyQuaternion(back) };
  });

  const a = new THREE.Quaternion(), b = new THREE.Quaternion(), c = new THREE.Quaternion();
  const rot = (out: THREE.Quaternion, axis: THREE.Vector3, angle: number) => out.setFromAxisAngle(axis, angle);

  const pose = (phase: number, gait: number, time: number) => {
    const g = Math.min(1, gait);          // how much of the walk shows
    const reach = 0.42 + 0.14 * Math.max(0, gait - 1); // hip swing, a little longer when hurrying
    const breath = Math.sin(time * 1.5) * (1 - g);

    // legs: negative X swings forward. The knee folds as the leg passes under the body, and stays almost
    // straight while the foot is on the floor.
    for (const [s, off] of [['l', 0], ['r', Math.PI]] as const) {
      const p = phase + off;
      const hip = Math.sin(p) * reach * g;
      const knee = (0.05 + 0.82 * Math.pow(Math.max(0, Math.cos(p - 0.25)), 1.5) + 0.1 * Math.max(0, Math.sin(p))) * g;
      const thighX = -hip - 0.04 * g - knee * 0.3;
      turn(`thigh_${s}`, rot(a, X, thighX).multiply(rot(b, Z, (s === 'l' ? 1 : -1) * 0.015 * (1 - g))));
      turn(`calf_${s}`, rot(a, X, knee));
      // the foot levels itself out; heel first at the front of the step, toes last at the back
      turn(`foot_${s}`, rot(a, X, -(thighX + knee) * 0.8 - 0.2 * Math.max(0, Math.sin(p)) * g + 0.3 * Math.max(0, -Math.sin(p - 0.5)) * g));
      turn(`ball_${s}`, rot(a, X, -0.35 * Math.max(0, -Math.sin(p - 0.5)) * g));
    }

    // body: dips at each footfall, hips and shoulders twist against each other
    gltf.scene.position.y = -(0.012 + 0.022 * Math.pow(Math.abs(Math.sin(phase)), 2)) * g;
    const twist = Math.sin(phase) * 0.09 * g, sway = Math.cos(phase) * 0.03 * g;
    turn('pelvis', rot(a, Y, twist).multiply(rot(b, Z, sway)).multiply(rot(c, X, 0.03 * g)));
    turn('spine_01', rot(a, Y, -twist * 0.6).multiply(rot(b, Z, -sway * 0.8)));
    turn('spine_02', rot(a, Y, -twist * 0.7).multiply(rot(b, X, 0.03 * g + breath * 0.012)));
    turn('spine_03', rot(a, Y, -twist * 0.6).multiply(rot(b, X, breath * 0.014)));
    turn('neck_01', rot(a, Y, twist * 0.45));
    turn('head', rot(a, Y, twist * 0.4).multiply(rot(b, X, -0.03 * g)));

    // arms: each swings with the opposite leg, the elbow opening behind and closing in front
    for (const { s, side, hang, foreHang, bend } of arm) {
      const sw = Math.sin(phase + (s === 'l' ? 0 : Math.PI)) * g; // > 0: this side's leg is forward, so the arm is back
      turn(`clavicle_${s}`, rot(a, Z, -side * 0.04));
      turn(`upperarm_${s}`, rot(a, X, sw * 0.42 + 0.04).multiply(rot(b, Z, -side * breath * 0.01)).multiply(hang));
      turn(`lowerarm_${s}`, rot(a, bend, -(0.1 + 0.12 * g + 0.32 * g * Math.max(0, -sw))).multiply(foreHang));
    }
  };
  pose(0, 0, 0);
  return { root, pose };
}

/** Repaints a material's texture in `hex`, keeping its light and dark (the weave of the cloth). */
function recolor(m: THREE.MeshStandardMaterial, hex: string): void {
  const img = m.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!m.map || !img || !img.width) { m.color.set(hex); return; }
  try {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const d = data.data;
    let sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) { if (d[i + 3] > 8) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; } }
    const mean = Math.max(1, sum / Math.max(1, n));
    const t = new THREE.Color(hex).convertLinearToSRGB();
    for (let i = 0; i < d.length; i += 4) {
      const k = Math.min(1.25, (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / mean);
      d[i] = Math.min(255, t.r * 255 * k); d[i + 1] = Math.min(255, t.g * 255 * k); d[i + 2] = Math.min(255, t.b * 255 * k);
    }
    ctx.putImageData(data, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.flipY = m.map.flipY; tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = m.map.wrapS; tex.wrapT = m.map.wrapT; tex.anisotropy = 4;
    m.map.dispose();
    m.map = tex;
    m.color.set('#ffffff');
  } catch {
    m.color.set(hex);
  }
}

/** Stand-in shown while the character loads: a plain figure, 1.72 m tall, facing +Z. */
export function simpleVisitor(): Visitor {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#d9b08c', roughness: 0.7 });
  const top = new THREE.MeshStandardMaterial({ color: '#d98a6a', roughness: 0.85 });
  const trousers = new THREE.MeshStandardMaterial({ color: '#e6dccb', roughness: 0.9 });
  const shoe = new THREE.MeshStandardMaterial({ color: '#f6f4ee', roughness: 0.6 });
  const hair = new THREE.MeshStandardMaterial({ color: '#8a5f48', roughness: 0.9 });
  const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const limb = (x: number, y: number) => { const p = new THREE.Group(); p.position.set(x, y, 0); g.add(p); return p; };
  const legL = limb(-0.09, 0.88), legR = limb(0.09, 0.88);
  for (const leg of [legL, legR]) {
    part(new THREE.CapsuleGeometry(0.075, 0.68, 4, 12), trousers, 0, -0.41, 0, leg);
    part(new THREE.BoxGeometry(0.1, 0.07, 0.24), shoe, 0, -0.845, 0.04, leg);
  }
  part(new THREE.CapsuleGeometry(0.16, 0.36, 4, 14), top, 0, 1.16, 0).scale.set(1, 1, 0.72);
  const armL = limb(-0.215, 1.38), armR = limb(0.215, 1.38);
  for (const arm of [armL, armR]) {
    part(new THREE.CapsuleGeometry(0.05, 0.26, 4, 10), top, 0, -0.16, 0, arm);
    part(new THREE.CapsuleGeometry(0.042, 0.24, 4, 10), skin, 0, -0.45, 0, arm);
  }
  part(new THREE.CylinderGeometry(0.05, 0.055, 0.09, 12), skin, 0, 1.47, 0);
  part(new THREE.SphereGeometry(0.105, 20, 16), skin, 0, 1.6, 0).scale.set(0.92, 1.08, 1);
  part(new THREE.SphereGeometry(0.11, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, 1.615, -0.012).scale.set(0.95, 1.05, 1.02);
  return {
    root: g,
    pose: (phase, gait) => {
      const s = Math.sin(phase) * 0.55 * Math.min(1, gait);
      legL.rotation.x = s; legR.rotation.x = -s;
      armL.rotation.x = -s * 0.8; armR.rotation.x = s * 0.8;
    },
  };
}
