import * as THREE from 'three';
import { buildProcedural, isWoody } from './procedural-furniture';
import { clothMaterial, woodMaterial } from './surfaces';
import { FurnitureId } from '../models/apartment.model';

/**
 * Decor and extra furniture for 3D Home Tour apartments: wall pieces, ceiling lights, small things that stand
 * on other pieces, and a few more floor pieces. Same rules as procedural-furniture.ts: primitives only, real
 * sizes (metres), origin at the bottom centre, front facing +Z. A wall piece is centred in its own depth (the
 * engine pushes it out from the wall); a ceiling piece reaches the ceiling at the top of its box.
 */
const DECOR = new Set<FurnitureId>([
  'office-chair', 'bar-stool', 'bean-bag', 'side-table', 'console-table', 'crib', 'sideboard', 'shoe-rack', 'coat-rack',
  'art-wide', 'art-set', 'mirror-round', 'tv-wall', 'clock', 'wall-shelf', 'curtain', 'wall-lamp', 'air-conditioner', 'radiator',
  'pendant-lamp', 'chandelier', 'ceiling-light', 'ceiling-fan',
  'rug-round', 'plant-small', 'tree-plant', 'vase', 'books', 'candles', 'floor-mirror', 'fireplace', 'piano', 'aquarium', 'speaker', 'basket', 'laptop',
  'stove', 'dishwasher', 'microwave', 'towel-rail', 'bath-mat', 'laundry-basket',
]);
export const isDecor = (kind: FurnitureId): boolean => DECOR.has(kind);

const mats = new Map<string, THREE.Material>();
function mat(key: string, make: () => THREE.Material): THREE.Material {
  let m = mats.get(key);
  if (!m) { m = make(); mats.set(key, m); }
  return m;
}
/** Furniture in a wood colour is wood; the rest is painted. */
const paint = (color: string, roughness = 0.5) => mat(`p:${color}:${roughness}`, () =>
  (roughness >= 0.44 && roughness <= 0.52 && isWoody(color) ? woodMaterial(color, roughness) : new THREE.MeshStandardMaterial({ color, roughness })));
const metal = (color = '#2a2a2a', roughness = 0.35) => mat(`m:${color}:${roughness}`, () => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.85 }));
const cloth = (color: string) => mat(`c:${color}`, () => Object.assign(clothMaterial(color, 'linen'), { side: THREE.DoubleSide }));
const glow = (color: string, k = 0.9) => mat(`g:${color}:${k}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: new THREE.Color('#ffdcae'), emissiveIntensity: k, side: THREE.DoubleSide }));
const glass = () => mat('glass', () => new THREE.MeshStandardMaterial({ color: '#dfeef0', roughness: 0.05, transparent: true, opacity: 0.3 }));
const screen = () => mat('screen', () => new THREE.MeshStandardMaterial({ color: '#0d1420', roughness: 0.06, metalness: 0.2 }));
/** Mirror silver when the mirror does not show the room for real: a pale, glossy pane, not a sharp picture of nothing. */
const silver = () => mat('silver', () => new THREE.MeshStandardMaterial({ color: '#d5e0e4', metalness: 0.35, roughness: 0.12, envMapIntensity: 1.6, userData: { silver: true } }));
const leaf = (color: string) => mat(`l:${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide }));
const shade = (color: string, by: number): string => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y + h / 2, z);
  return mesh;
}
function cyl(rTop: number, rBot: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 28, open = false): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), m);
  mesh.position.set(x, y + h / 2, z);
  return mesh;
}
function ball(r: number, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), m);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  return mesh;
}
/** A disc standing upright, facing +Z. */
function disc(r: number, t: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 48): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, t, seg), m);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  return mesh;
}
/** A rod from a to b. */
function rod(a: [number, number, number], b: [number, number, number], r: number, m: THREE.Material): THREE.Mesh {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 10), m);
  mesh.position.copy(va).add(vb).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
  return mesh;
}
function rand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const texCache = new Map<string, THREE.Texture>();
/** A calm landscape in the piece's colour, for the wide canvas. */
function canvasArt(color: string): THREE.Texture {
  const key = `wide${color}`;
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 288;
  const ctx = c.getContext('2d')!;
  const base = new THREE.Color(color);
  const tone = (l: number, s = 0) => `#${base.clone().offsetHSL(0, s, l).getHexString()}`;
  const sky = ctx.createLinearGradient(0, 0, 0, 288);
  sky.addColorStop(0, '#f3ede2'); sky.addColorStop(1, tone(0.22, -0.1));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = '#f7f1e3'; ctx.beginPath(); ctx.arc(372, 92, 34, 0, Math.PI * 2); ctx.fill();
  const r = rand(color.length * 131 + color.charCodeAt(1) * 7);
  for (let band = 0; band < 4; band++) {
    ctx.fillStyle = tone(0.1 - band * 0.09, -0.05 * band);
    ctx.beginPath(); ctx.moveTo(0, 288);
    let y = 150 + band * 34;
    for (let x = 0; x <= 512; x += 32) { y += (r() - 0.5) * 26; ctx.lineTo(x, y); }
    ctx.lineTo(512, 288); ctx.closePath(); ctx.fill();
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}
/** A clock face: twelve marks. */
function clockFace(): THREE.Texture {
  let t = texCache.get('clock');
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f6f3ec'; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#26221e'; ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, r0 = i % 3 === 0 ? 92 : 100;
    ctx.lineWidth = i % 3 === 0 ? 7 : 3;
    ctx.beginPath(); ctx.moveTo(128 + Math.sin(a) * r0, 128 - Math.cos(a) * r0); ctx.lineTo(128 + Math.sin(a) * 110, 128 - Math.cos(a) * 110); ctx.stroke();
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set('clock', t);
  return t;
}

/** A plant's foliage: blades fanning out of a point. */
function foliage(g: THREE.Group, color: string, at: [number, number, number], spread: number, height: number, n: number, seed: number): void {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0); shape.quadraticCurveTo(0.22, 0.35, 0, 0.8); shape.quadraticCurveTo(-0.22, 0.35, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 6);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.abs(pos.getX(i)) * 0.5);
  geo.computeVertexNormals();
  const r = rand(seed);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.6, tilt = 0.2 + r() * 0.9, len = height * (0.45 + r() * 0.55);
    const blade = new THREE.Mesh(geo, leaf(color));
    const s = spread * (0.7 + r() * 0.5);
    blade.scale.set(s, s, s);
    blade.position.set(at[0] + Math.cos(a) * Math.sin(tilt) * len * 0.5, at[1] + Math.cos(tilt) * len * 0.7, at[2] + Math.sin(a) * Math.sin(tilt) * len * 0.5);
    blade.rotation.set(0, -a + Math.PI / 2, 0);
    blade.rotateX(-tilt - 0.35);
    g.add(blade);
  }
}

/** A frame round a flat panel, standing upright and facing +Z. */
function framed(g: THREE.Group, w: number, h: number, d: number, frame: THREE.Material, inner: THREE.Material, x = 0, y = 0, rim?: number): void {
  const fw = rim ?? Math.min(0.045, Math.min(w, h) * 0.07), fd = Math.max(0.02, Math.min(0.04, d));
  // the faces of the bars that look in at the pane are matt and dark: shiny, the hair-thin step around the pane sparkles as the view moves
  const rebate = mat('rebate', () => new THREE.MeshStandardMaterial({ color: '#22201d', roughness: 1 }));
  const bar = (m: THREE.Mesh, inward: number) => { m.material = [0, 1, 2, 3, 4, 5].map((i) => (i === inward ? rebate : frame)); return m; };
  g.add(bar(box(w, fw, fd, frame, x, y, 0), 2), bar(box(w, fw, fd, frame, x, y + h - fw, 0), 3));
  g.add(bar(box(fw, h - 2 * fw, fd, frame, x - w / 2 + fw / 2, y + fw, 0), 0), bar(box(fw, h - 2 * fw, fd, frame, x + w / 2 - fw / 2, y + fw, 0), 1));
  // the pane just behind the front of the frame, its edges tucked under the bars
  g.add(box(w - fw, h - fw, 0.004, inner, x, y + fw / 2, fd / 2 - 0.0035));
}

export function buildDecor(kind: FurnitureId, size: [number, number, number], color: string): THREE.Group | null {
  if (!DECOR.has(kind)) return null;
  const [w, h, d] = size;
  const g = new THREE.Group();
  const add = (...o: THREE.Object3D[]) => o.forEach((x) => g.add(x));
  const dark = metal('#2a2a2a'), brass = metal('#b8975a', 0.3), chrome = metal('#c9cbcc', 0.22);

  switch (kind) {
    // ── Seating ──
    case 'office-chair': {
      const seatY = Math.min(0.48, h * 0.48), r = Math.min(w, d) / 2;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        add(rod([0, 0.07, 0], [Math.cos(a) * r * 0.95, 0.045, Math.sin(a) * r * 0.95], 0.016, dark));
        add(ball(0.028, dark, Math.cos(a) * r * 0.95, 0.028, Math.sin(a) * r * 0.95));
      }
      add(cyl(0.024, 0.03, seatY - 0.12, chrome, 0, 0.07, 0, 14));
      add(box(w * 0.78, 0.075, d * 0.74, cloth(color), 0, seatY - 0.04, 0.02));
      const back = box(w * 0.72, h - seatY - 0.12, 0.06, cloth(color), 0, seatY + 0.1, -d * 0.36);
      back.rotation.x = -0.12;
      add(back, rod([0, seatY - 0.02, -d * 0.2], [0, seatY + 0.22, -d * 0.4], 0.014, dark));
      for (const s of [-1, 1]) {
        add(rod([s * w * 0.4, seatY, 0.02], [s * w * 0.4, seatY + 0.2, -0.02], 0.012, dark));
        add(box(0.05, 0.025, d * 0.36, dark, s * w * 0.4, seatY + 0.2, 0));
      }
      break;
    }
    case 'bar-stool': {
      const seatY = Math.min(0.76, h * 0.8), r = Math.min(w, d) / 2;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(rod([i * r * 0.85, 0, j * r * 0.85], [i * r * 0.55, seatY, j * r * 0.55], 0.014, dark));
      for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
        add(rod([a[0] * r * 0.76, 0.26, a[1] * r * 0.76], [b[0] * r * 0.76, 0.26, b[1] * r * 0.76], 0.009, dark));
      }
      add(cyl(r * 0.82, r * 0.78, 0.06, cloth(color), 0, seatY, 0, 32));
      if (h - seatY > 0.1) {
        const back = cyl(r * 0.84, r * 0.84, h - seatY - 0.08, cloth(color), 0, seatY + 0.08, 0, 24, true);
        (back.geometry as THREE.CylinderGeometry).dispose();
        back.geometry = new THREE.CylinderGeometry(r * 0.84, r * 0.84, h - seatY - 0.08, 24, 1, true, Math.PI * 0.62, Math.PI * 0.76);
        add(back);
      }
      break;
    }
    case 'bean-bag': {
      add(ball(0.5, cloth(color), 0, h * 0.36, 0, w, h * 0.72, d));
      add(ball(0.5, cloth(color), 0, h * 0.62, -d * 0.16, w * 0.72, h * 0.72, d * 0.62));
      break;
    }

    // ── Tables and storage ──
    case 'side-table': {
      const r = Math.min(w, d) / 2;
      add(cyl(r, r, 0.022, paint(color, 0.45), 0, h - 0.022, 0, 40));
      add(cyl(0.014, 0.014, h - 0.04, dark, 0, 0.018, 0, 12), cyl(r * 0.62, r * 0.66, 0.018, dark, 0, 0, 0, 36));
      break;
    }
    case 'console-table': {
      add(box(w, 0.035, d, paint(color, 0.45), 0, h - 0.035, 0));
      for (const s of [-1, 1]) {
        add(box(0.022, h - 0.035, 0.022, dark, s * (w / 2 - 0.03), 0, d / 2 - 0.03), box(0.022, h - 0.035, 0.022, dark, s * (w / 2 - 0.03), 0, -d / 2 + 0.03));
        add(box(0.022, 0.022, d - 0.06, dark, s * (w / 2 - 0.03), 0.16, 0));
      }
      add(box(w - 0.06, 0.02, d - 0.05, paint(color, 0.45), 0, 0.16, 0));
      break;
    }
    case 'sideboard': {
      const legH = 0.14, body = paint(color, 0.5);
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(cyl(0.016, 0.011, legH, brass, i * (w / 2 - 0.08), 0, j * (d / 2 - 0.06), 12));
      add(box(w, h - legH, d, body, 0, legH, 0));
      const doors = Math.max(2, Math.round(w / 0.45)), dw = w / doors;
      for (let i = 0; i < doors; i++) {
        add(box(dw - 0.008, h - legH - 0.02, 0.012, paint(shade(color, 0.96), 0.45), -w / 2 + dw * (i + 0.5), legH + 0.01, d / 2 + 0.003));
        add(cyl(0.011, 0.011, 0.02, brass, -w / 2 + dw * (i + 0.5) + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), h - (h - legH) * 0.45, d / 2 + 0.016, 12));
      }
      break;
    }
    case 'shoe-rack': {
      const rows = Math.max(2, Math.round(h / 0.3));
      for (const s of [-1, 1]) add(box(0.02, h, d, paint(color, 0.5), s * (w / 2 - 0.01), 0, 0));
      for (let i = 0; i <= rows; i++) add(box(w - 0.04, 0.016, d, paint(color, 0.5), 0, Math.min(h - 0.016, (h / rows) * i + 0.03), 0));
      const r = rand(Math.round(w * 977));
      const tones = ['#2e2c2a', '#8a5a3a', '#e8e4dc', '#4f6272', '#b8975a'];
      for (let i = 0; i < rows; i++) {
        for (let x = -w / 2 + 0.11; x < w / 2 - 0.1; x += 0.2) {
          if (r() < 0.25) continue;
          add(box(0.085, 0.07, d * 0.72, paint(tones[Math.floor(r() * tones.length)], 0.7), x, (h / rows) * i + 0.046, 0.01));
        }
      }
      break;
    }
    case 'coat-rack': {
      const m = paint(color, 0.5), r = Math.min(w, d) / 2;
      add(cyl(0.02, 0.024, h, m, 0, 0, 0, 14));
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; add(rod([0, 0.22, 0], [Math.cos(a) * r, 0.012, Math.sin(a) * r], 0.016, m)); }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, y = h - 0.08 - (i % 2) * 0.16; add(rod([0, y, 0], [Math.cos(a) * r * 0.62, y + 0.1, Math.sin(a) * r * 0.62], 0.011, m)); }
      add(ball(0.03, m, 0, h, 0));
      break;
    }
    case 'crib': {
      const m = paint(color, 0.45), rail = 0.03, base = h * 0.38;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(box(0.04, h, 0.04, m, i * (w / 2 - 0.02), 0, j * (d / 2 - 0.02)));
      add(box(w - 0.04, 0.06, d - 0.04, m, 0, base - 0.06, 0), box(w - 0.08, 0.09, d - 0.08, cloth('#f4f1ea'), 0, base, 0));
      for (const s of [-1, 1]) {
        add(box(rail, rail, d - 0.04, m, s * (w / 2 - 0.02), h - rail, 0));
        const n = Math.round((d - 0.1) / 0.08);
        for (let i = 1; i < n; i++) add(cyl(0.008, 0.008, h - base - rail, m, s * (w / 2 - 0.02), base, -d / 2 + 0.04 + ((d - 0.08) / n) * i, 8));
      }
      add(box(w - 0.04, h - base, 0.02, m, 0, base, -d / 2 + 0.02), box(w - 0.04, (h - base) * 0.6, 0.02, m, 0, base, d / 2 - 0.02));
      break;
    }

    // ── On the wall ──
    case 'art-wide': {
      // the same rim as a picture frame, so an uploaded image sits in it the same way
      framed(g, w, h, d, paint('#2f2620', 0.5), new THREE.MeshStandardMaterial({ map: canvasArt(color), roughness: 0.85 }), 0, 0, Math.min(0.05, w * 0.08));
      break;
    }
    case 'art-set': {
      // three frames in a row, the middle one taller
      const gap = 0.07, fw = (w - 2 * gap) / 3;
      for (let i = 0; i < 3; i++) {
        const fh = i === 1 ? h : h * 0.82, tint = `#${new THREE.Color(color).offsetHSL((i - 1) * 0.06, 0, (i - 1) * 0.06).getHexString()}`;
        const one = buildProcedural('picture-frame', [fw, fh, d], tint);
        one.position.set(-w / 2 + fw / 2 + i * (fw + gap), (h - fh) / 2, 0);
        add(one);
      }
      break;
    }
    case 'mirror-round': {
      const r = Math.min(w, h) / 2;
      add(disc(r, Math.max(0.018, d * 0.8), metal(color, 0.35), 0, r, 0), disc(r - Math.min(0.03, r * 0.1), 0.004, silver(), 0, r, Math.max(0.018, d * 0.8) / 2 + 0.001));
      break;
    }
    case 'tv-wall': {
      const t = Math.min(0.045, Math.max(0.025, d));
      add(box(w, h, t, mat('tvbody', () => new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: 0.14, metalness: 0.4 })), 0, 0, 0));
      add(box(w - 0.022, h - 0.022, 0.002, screen(), 0, 0.011, t / 2 + 0.001));
      add(box(Math.min(0.4, w * 0.3), Math.min(0.3, h * 0.4), 0.02, dark, 0, h * 0.3, -t / 2 - 0.008)); // the bracket behind it
      break;
    }
    case 'clock': {
      const r = Math.min(w, h) / 2, t = Math.max(0.03, d);
      add(disc(r, t, metal(color, 0.4), 0, r, 0));
      add(disc(r * 0.9, 0.004, new THREE.MeshStandardMaterial({ map: clockFace(), roughness: 0.7 }), 0, r, t / 2 + 0.001, 48));
      const hand = (len: number, a: number, wd: number) => {
        const m = box(wd, len, 0.004, paint('#1f1c19', 0.5), 0, 0, 0);
        m.geometry.translate(0, len / 2 - 0.01, 0);
        m.position.set(0, r, t / 2 + 0.005); m.rotation.z = -a;
        return m;
      };
      add(hand(r * 0.5, Math.PI * 0.63, 0.014), hand(r * 0.74, Math.PI * 0.07, 0.009));
      break;
    }
    case 'wall-shelf': {
      // one board on two brackets, with a few things on it
      const board = 0.028;
      add(box(w, board, d, paint(color, 0.5), 0, 0.06, 0));
      for (const s of [-1, 1]) add(box(0.02, 0.06, d * 0.8, dark, s * (w / 2 - 0.12), 0, -d * 0.1));
      const r = rand(Math.round(w * 613)), tones = ['#8c3b2f', '#2f4a5e', '#d8c8a8', '#4e6a4a', '#b38b4d', '#3b3b3b'];
      let x = -w / 2 + 0.05;
      const top = 0.06 + board;
      while (x < -w * 0.05) { const bw = 0.024 + r() * 0.022, bh = Math.max(0.1, (h - top) * (0.6 + r() * 0.4)); add(box(bw, bh, d * 0.7, paint(tones[Math.floor(r() * tones.length)], 0.8), x + bw / 2, top, 0)); x += bw + 0.002; }
      add(cyl(0.05, 0.04, 0.08, paint('#d9cfc2', 0.5), w * 0.28, top, 0, 20));
      foliage(g, '#4f7a4a', [w * 0.28, top + 0.07, 0], 0.16, Math.max(0.12, h - top - 0.06), 9, 23);
      break;
    }
    case 'curtain': {
      // two panels drawn to the sides of a window, on a rod
      const panel = Math.min(w * 0.3, 0.55), hh = h - 0.06;
      for (const s of [-1, 1]) {
        const geo = new THREE.PlaneGeometry(panel, hh, 22, 1);
        const pos = geo.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 42) * Math.min(0.03, d * 0.3));
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, cloth(color));
        m.position.set(s * (w / 2 - panel / 2), hh / 2, 0);
        add(m);
      }
      add(rod([-w / 2 - 0.06, h - 0.03, 0], [w / 2 + 0.06, h - 0.03, 0], 0.011, dark));
      for (const s of [-1, 1]) add(ball(0.02, dark, s * (w / 2 + 0.06), h - 0.03, 0));
      break;
    }
    case 'wall-lamp': {
      add(box(0.07, 0.11, 0.015, brass, 0, h * 0.25, -d / 2 + 0.008));
      add(rod([0, h * 0.42, -d / 2 + 0.015], [0, h * 0.5, d * 0.12], 0.008, brass));
      add(cyl(w * 0.34, w * 0.5, h * 0.55, glow(color, 0.8), 0, h * 0.42, d * 0.12, 28, true));
      break;
    }
    case 'air-conditioner': {
      add(box(w, h, d, paint(color, 0.35), 0, 0, 0));
      add(box(w - 0.04, 0.012, 0.01, paint('#b9bdc0', 0.4), 0, h * 0.2, d / 2 + 0.001), box(w - 0.04, 0.03, d * 0.5, paint('#2a2d30', 0.6), 0, -0.004, d * 0.2));
      add(box(0.05, 0.012, 0.004, paint('#6fc28a', 0.3), w / 2 - 0.08, h * 0.72, d / 2 + 0.001));
      break;
    }
    case 'radiator': {
      const n = Math.max(4, Math.round(w / 0.07)), sw = w / n;
      for (let i = 0; i < n; i++) add(box(sw * 0.72, h, Math.min(d, 0.09), paint(color, 0.35), -w / 2 + sw * (i + 0.5), 0, 0));
      add(rod([-w / 2, h * 0.08, 0], [w / 2, h * 0.08, 0], 0.014, paint(color, 0.35)), rod([-w / 2, h * 0.92, 0], [w / 2, h * 0.92, 0], 0.014, paint(color, 0.35)));
      break;
    }
    case 'towel-rail': {
      for (const s of [-1, 1]) add(rod([s * w / 2, 0, 0], [s * w / 2, h, 0], 0.012, chrome));
      const n = Math.max(4, Math.round(h / 0.13));
      for (let i = 0; i < n; i++) add(rod([-w / 2, 0.04 + ((h - 0.08) / (n - 1)) * i, 0], [w / 2, 0.04 + ((h - 0.08) / (n - 1)) * i, 0], 0.008, chrome));
      add(box(w * 0.7, h * 0.42, 0.02, cloth(color), 0, h * 0.5, 0.018));
      break;
    }

    // ── From the ceiling: the box's top is the ceiling ──
    case 'pendant-lamp': {
      const sh = Math.min(0.32, h * 0.4), r = Math.min(w, d) / 2;
      add(cyl(0.05, 0.05, 0.02, dark, 0, h - 0.02, 0, 20), rod([0, sh, 0], [0, h - 0.02, 0], 0.004, dark));
      add(cyl(r * 0.35, r, sh, glow(color, 0.75), 0, 0, 0, 36, true), cyl(r * 0.35, r * 0.35, 0.006, glow(color, 0.4), 0, sh - 0.006, 0, 24));
      add(ball(0.045, glow('#fff6e6', 1.6), 0, sh * 0.45, 0));
      break;
    }
    case 'chandelier': {
      const r = Math.min(w, d) / 2, ringY = h * 0.3;
      add(cyl(0.06, 0.06, 0.025, brass, 0, h - 0.025, 0, 20), rod([0, ringY, 0], [0, h - 0.02, 0], 0.006, brass));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.82, 0.012, 10, 48), brass);
      ring.rotation.x = Math.PI / 2; ring.position.y = ringY;
      add(ring);
      const arms = 6;
      for (let i = 0; i < arms; i++) {
        const a = (i / arms) * Math.PI * 2, x = Math.cos(a) * r * 0.82, z = Math.sin(a) * r * 0.82;
        add(rod([0, ringY + h * 0.3, 0], [x, ringY, z], 0.005, brass), cyl(0.012, 0.012, 0.08, paint('#f5f1e6', 0.5), x, ringY, z, 10));
        add(ball(0.03, glow('#fff3dc', 1.8), x, ringY + 0.11, z, 1, 1.35, 1));
      }
      break;
    }
    case 'ceiling-light': {
      const r = Math.min(w, d) / 2;
      add(cyl(r, r, 0.02, paint('#f1efea', 0.4), 0, h - 0.02, 0, 40), ball(r * 0.94, glow(color, 1.1), 0, h - 0.02, 0, 1, (h - 0.02) / (r * 0.94), 1));
      break;
    }
    case 'ceiling-fan': {
      const r = Math.min(w, d) / 2, hubY = Math.max(0.06, h * 0.25);
      add(cyl(0.05, 0.05, 0.02, dark, 0, h - 0.02, 0, 20), rod([0, hubY + 0.08, 0], [0, h - 0.02, 0], 0.012, dark), cyl(0.09, 0.07, 0.09, dark, 0, hubY, 0, 24));
      for (let i = 0; i < 4; i++) {
        const blade = box(r - 0.09, 0.008, 0.13, paint(color, 0.5), 0, 0, 0);
        blade.geometry.translate((r - 0.09) / 2 + 0.08, 0, 0);
        blade.position.y = hubY + 0.045; blade.rotation.y = (i / 4) * Math.PI * 2 + 0.3; blade.rotateX(0.14);
        add(blade);
      }
      add(ball(0.06, glow('#fff3dc', 1.2), 0, hubY - 0.01, 0, 1, 0.6, 1));
      break;
    }

    // ── Decor ──
    case 'rug-round': {
      const r = Math.min(w, d) / 2, t = Math.max(0.008, h), m = cloth(color);
      add(cyl(r, r, t, m, 0, 0, 0, 56), cyl(r * 0.82, r * 0.82, t + 0.0015, paint(shade(color, 0.84), 1), 0, 0, 0, 56), cyl(r * 0.7, r * 0.7, t + 0.003, m, 0, 0, 0, 56));
      g.children.forEach((c) => (c.userData['noShadow'] = true));
      break;
    }
    case 'plant-small': {
      const potH = Math.min(0.12, h * 0.4), r = Math.min(w, d) / 2;
      add(cyl(r * 0.62, r * 0.48, potH, paint('#d9cfc2', 0.55), 0, 0, 0, 24), cyl(r * 0.58, r * 0.58, 0.006, paint('#3b2c22', 1), 0, potH - 0.01, 0, 20));
      foliage(g, color, [0, potH - 0.02, 0], w * 0.9, h - potH + 0.03, 12, 41);
      break;
    }
    case 'tree-plant': {
      // a slim trunk out of a big pot, with a crown of large leaves
      const potH = Math.min(0.42, h * 0.22), r = Math.min(w, d) / 2;
      add(cyl(r * 0.5, r * 0.38, potH, paint('#e3dccf', 0.55), 0, 0, 0, 32), cyl(r * 0.47, r * 0.47, 0.01, paint('#3b2c22', 1), 0, potH - 0.02, 0, 24));
      const trunk = paint('#6b5540', 0.8), crownY = h * 0.55;
      add(rod([0, potH - 0.02, 0], [0.03, crownY, 0.02], 0.022, trunk), rod([0.03, crownY, 0.02], [-0.06, h * 0.78, -0.03], 0.016, trunk));
      foliage(g, color, [0.02, crownY - 0.05, 0.01], w * 0.62, h - crownY + 0.1, 16, 7);
      foliage(g, color, [-0.05, h * 0.7, -0.02], w * 0.5, h * 0.36, 12, 19);
      break;
    }
    case 'vase': {
      const r = Math.min(w, d) / 2, vh = h * 0.62;
      const pts = [[0.001, 0], [r * 0.55, 0], [r * 0.95, vh * 0.3], [r * 0.8, vh * 0.62], [r * 0.38, vh * 0.86], [r * 0.48, vh]].map(([x, y]) => new THREE.Vector2(x, y));
      add(new THREE.Mesh(new THREE.LatheGeometry(pts, 32), new THREE.MeshStandardMaterial({ color, roughness: 0.35, side: THREE.DoubleSide })));
      const r0 = rand(5);
      for (let i = 0; i < 5; i++) {
        const a = r0() * Math.PI * 2, lean = 0.1 + r0() * 0.22, top: [number, number, number] = [Math.cos(a) * lean, h - 0.02 - r0() * 0.05, Math.sin(a) * lean];
        add(rod([0, vh * 0.7, 0], top, 0.004, paint('#6a7f52', 0.7)), ball(0.022, paint(['#e9dcc0', '#d9a79a', '#f1ece3'][i % 3], 0.8), ...top, 1, 1.3, 1));
      }
      break;
    }
    case 'books': {
      const tones = ['#8c3b2f', '#2f4a5e', '#d8c8a8', '#4e6a4a'], n = Math.max(2, Math.round(h / 0.035));
      for (let i = 0; i < n; i++) {
        const b = box(w * (1 - i * 0.07), h / n - 0.003, d * (1 - i * 0.06), paint(i ? tones[i % tones.length] : color, 0.8), 0, (h / n) * i, 0);
        b.rotation.y = (i % 2 ? 1 : -1) * 0.12 * i;
        add(b);
      }
      break;
    }
    case 'candles': {
      const wax = paint(color, 0.6), r = Math.min(0.03, w * 0.16);
      [[-w * 0.3, h * 0.8], [0, h * 0.55], [w * 0.3, h * 0.36]].forEach(([x, ch], i) => {
        add(cyl(r, r, ch, wax, x, 0, i === 1 ? d * 0.12 : -d * 0.05, 18), ball(0.012, glow('#ffd28a', 2.4), x, ch + 0.02, i === 1 ? d * 0.12 : -d * 0.05, 0.8, 1.6, 0.8));
      });
      break;
    }
    case 'floor-mirror': {
      // leans back against the wall
      const lean = new THREE.Group();
      framed(lean, w, h, 0.03, metal(color, 0.35), silver(), 0, 0, 0.03);
      lean.rotation.x = -0.1;
      lean.position.set(0, 0.004, d * 0.25); // tilted, the back of its foot would dip through the floor and flicker there
      add(lean);
      break;
    }
    case 'fireplace': {
      const body = paint(color, 0.7), openW = w * 0.55, openH = h * 0.56;
      add(box((w - openW) / 2, h - 0.08, d, body, -(w + openW) / 4, 0, 0), box((w - openW) / 2, h - 0.08, d, body, (w + openW) / 4, 0, 0));
      add(box(openW, h - 0.08 - openH, d, body, 0, openH, 0), box(w + 0.12, 0.08, d + 0.08, paint(shade(color, 0.9), 0.5), 0, h - 0.08, 0.02));
      add(box(openW, openH, 0.02, paint('#1b1917', 0.9), 0, 0, -d / 2 + 0.02), box(w + 0.1, 0.03, d + 0.2, paint('#3a3836', 0.8), 0, 0, 0.1));
      for (const [x, rz] of [[-0.09, 0.25], [0.08, -0.2], [0, 0.05]] as [number, number][]) {
        const log = rod([x - openW * 0.22, 0.07, 0], [x + openW * 0.22, 0.07 + Math.abs(rz) * 0.1, 0.03], 0.035, paint('#4a3526', 0.9));
        add(log);
      }
      add(ball(0.09, glow('#ff9a3c', 2.6), 0, 0.17, 0.01, 1.6, 1.3, 0.5), ball(0.05, glow('#ffd28a', 3), 0.02, 0.2, 0.02, 1.2, 1.5, 0.5));
      break;
    }
    case 'piano': {
      const body = paint(color, 0.18), keyY = h * 0.56;
      add(box(w, h, d * 0.55, body, 0, 0, -d * 0.225), box(w, 0.05, d * 0.5, body, 0, keyY - 0.05, d * 0.2));
      add(box(w - 0.1, 0.016, d * 0.3, paint('#f4f1ea', 0.3), 0, keyY, d * 0.25));
      const n = Math.round((w - 0.1) / 0.046);
      for (let i = 0; i < n; i++) if (![2, 6].includes(i % 7)) add(box(0.016, 0.012, d * 0.18, paint('#151515', 0.3), -w / 2 + 0.05 + (i + 1) * ((w - 0.1) / n), keyY + 0.016, d * 0.2));
      for (const s of [-1, 1]) add(box(0.06, keyY - 0.05, 0.06, body, s * (w / 2 - 0.05), 0, d * 0.4));
      add(box(w * 0.4, 0.22, 0.012, paint('#e9e2d2', 0.7), 0, keyY + 0.2, d * 0.055));
      break;
    }
    case 'aquarium': {
      const standH = Math.min(0.75, h * 0.6);
      add(box(w, standH, d, paint(color, 0.5), 0, 0, 0), box(w - 0.02, h - standH - 0.03, d - 0.02, glass(), 0, standH, 0));
      add(box(w - 0.03, (h - standH) * 0.82, d - 0.03, mat('water', () => new THREE.MeshPhysicalMaterial({ color: '#7fc3d4', roughness: 0.1, transparent: true, opacity: 0.45 })), 0, standH + 0.004, 0));
      add(box(w - 0.03, 0.03, d - 0.03, paint('#d8c8a8', 0.9), 0, standH + 0.002, 0), box(w, 0.03, d, paint('#1f1f20', 0.4), 0, h - 0.03, 0));
      foliage(g, '#3f7d4d', [-w * 0.25, standH + 0.02, 0], 0.14, (h - standH) * 0.6, 7, 3);
      for (const [x, y, c] of [[0.12, 0.5, '#f08a3c'], [-0.05, 0.7, '#f4d35e'], [0.28, 0.35, '#f08a3c']] as [number, number, string][]) add(ball(0.022, paint(c, 0.5), w * x, standH + (h - standH) * y, 0, 1.7, 1, 0.6));
      break;
    }
    case 'speaker': {
      add(box(w, h, d, paint(color, 0.6), 0, 0, 0));
      add(disc(w * 0.3, 0.012, paint('#111214', 0.7), 0, h * 0.36, d / 2 + 0.004), disc(w * 0.2, 0.012, paint('#111214', 0.7), 0, h * 0.7, d / 2 + 0.004), disc(w * 0.1, 0.012, paint('#111214', 0.7), 0, h * 0.88, d / 2 + 0.004));
      break;
    }
    case 'basket':
    case 'laundry-basket': {
      const r = Math.min(w, d) / 2;
      add(cyl(r, r * 0.8, h, mat(`weave:${color}`, () => Object.assign(clothMaterial(color, 'weave'), { side: THREE.DoubleSide })), 0, 0, 0, 32, true), cyl(r * 0.8, r * 0.8, 0.01, paint(shade(color, 0.8), 1), 0, 0, 0, 24));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 36), paint(shade(color, 0.85), 0.9));
      rim.rotation.x = Math.PI / 2; rim.position.y = h;
      add(rim);
      if (kind === 'basket') add(ball(r * 0.82, cloth('#e9e2d2'), 0, h * 0.82, 0, 1, 0.35, 1));
      break;
    }
    case 'laptop': {
      add(box(w, 0.014, d, metal('#b9bcbf', 0.4), 0, 0, 0), box(w * 0.86, 0.002, d * 0.5, paint('#2a2c2e', 0.6), 0, 0.014, -d * 0.12));
      const lid = new THREE.Group();
      lid.add(box(w, h, 0.008, metal('#b9bcbf', 0.4), 0, 0, 0), box(w - 0.02, h - 0.02, 0.002, screen(), 0, 0.01, 0.005));
      lid.position.set(0, 0.014, -d / 2 + 0.004);
      lid.rotation.x = -0.28;
      add(lid);
      break;
    }

    // ── Kitchen and bathroom ──
    case 'stove': {
      add(box(w, h, d, paint(color, 0.35), 0, 0, 0), box(w, 0.012, d, paint('#141516', 0.2), 0, h, 0));
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(cyl(0.085, 0.085, 0.004, paint('#2c2e30', 0.3), i * w * 0.22, h + 0.012, j * d * 0.2, 28));
      add(box(w - 0.08, h * 0.5, 0.008, paint('#141516', 0.15), 0, h * 0.14, d / 2 + 0.002), rod([-w / 2 + 0.06, h * 0.72, d / 2 + 0.03], [w / 2 - 0.06, h * 0.72, d / 2 + 0.03], 0.01, chrome));
      for (let i = 0; i < 4; i++) add(disc(0.018, 0.014, chrome, -w * 0.3 + i * w * 0.2, h * 0.88, d / 2 + 0.008, 16));
      break;
    }
    case 'dishwasher': {
      add(box(w, h, d, paint(color, 0.35), 0, 0, 0), box(w - 0.02, 0.006, 0.004, paint('#8c8f92', 0.5), 0, h * 0.84, d / 2 + 0.001));
      add(rod([-w / 2 + 0.08, h * 0.78, d / 2 + 0.028], [w / 2 - 0.08, h * 0.78, d / 2 + 0.028], 0.009, chrome), box(0.1, 0.016, 0.004, paint('#2a2d30', 0.4), w / 2 - 0.1, h * 0.9, d / 2 + 0.001));
      break;
    }
    case 'microwave': {
      add(box(w, h, d, paint(color, 0.35), 0, 0, 0), box(w * 0.68, h * 0.74, 0.004, paint('#111214', 0.12), -w * 0.12, h * 0.13, d / 2 + 0.001));
      add(box(0.014, h * 0.6, 0.02, chrome, w * 0.25, h * 0.2, d / 2 + 0.01), box(w * 0.14, h * 0.16, 0.004, paint('#2a2d30', 0.4), w * 0.38, h * 0.68, d / 2 + 0.001));
      break;
    }
    case 'bath-mat': {
      add(box(w, Math.max(0.01, h), d, cloth(color), 0, 0, 0), box(w * 0.84, Math.max(0.01, h) + 0.002, d * 0.72, paint(shade(color, 0.9), 1), 0, 0, 0));
      g.children.forEach((c) => (c.userData['noShadow'] = true));
      break;
    }
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !o.userData['noShadow']; o.receiveShadow = true; } });
  g.userData['baseSize'] = [...size];
  return g;
}
