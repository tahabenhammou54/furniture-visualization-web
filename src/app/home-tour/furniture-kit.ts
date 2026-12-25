import * as THREE from 'three';
import { clothMaterial, paintedMaterial, woodMaterial } from './surfaces';
import {
  around, blockGeometry, bowed, clamp, cordGeometry, cutGeometry, cylGeometry, frameGeometry, latheGeometry, leafGeometry, LeafShape, lerp, loftGeometry, Loop,
  outline, P3, panelGeometry, pillowGeometry, pillowSeam, rand, Ring, rodGeometry, skinGeometry, softGeometry, SoftOptions, tubeGeometry,
} from './furniture-shapes';

/**
 * The workshop behind the catalog pieces: what they are made of, and the parts that come back again and again
 * (drawer fronts, handles, legs, books, pots, lampshades). procedural-furniture.ts, decor-furniture.ts and
 * apartment-fixtures.ts put pieces together from it.
 *
 * Every separate material of a piece is a draw call of its own, so anything small and plain-coloured is a `tint`:
 * all tints of one finish share a single material whose picture is a sheet of colour chips.
 */

// ─────────────────────────────────────────────────────────────
// Materials
// ─────────────────────────────────────────────────────────────

const mats = new Map<string, THREE.Material>();
export function mat<M extends THREE.Material>(key: string, make: () => M): M {
  let m = mats.get(key);
  if (!m) mats.set(key, m = make());
  return m as M;
}

/** Light woods read as wood; very light / very dark / saturated colours read as painted. */
export function isWoody(color: string): boolean {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(color).getHSL(hsl);
  return hsl.h > 0.03 && hsl.h < 0.13 && hsl.s > 0.2 && hsl.l > 0.15 && hsl.l < 0.7;
}
export const shade = (color: string, by: number): string => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;
export const mix = (a: string, b: string, t: number): string => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
const light = (color: string): number => { const c = new THREE.Color(color); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
/** A second cloth that goes with this one: deeper beside a pale colour, paler beside a deep one. */
export const accent = (color: string): string => (light(color) > 0.4 ? mix(color, '#8a5a3c', 0.55) : mix(color, '#f3ebdd', 0.72));

/** Cloth is double-sided: some of it hangs and is seen from behind. */
export const cloth = (color: string, kind: 'weave' | 'linen' | 'boucle' | 'velvet' = 'weave') =>
  mat(`cloth:${kind}:${color}`, () => Object.assign(clothMaterial(color, kind), { side: THREE.DoubleSide }));
export const wood = (color: string, roughness = 0.5) => mat(`wood:${color}:${roughness}`, () => woodMaterial(color, roughness));
/** Furniture in a wood colour is wood; the rest is painted. */
export const surface = (color: string) => (isWoody(color) ? wood(color) : mat(`paint:${color}`, () => paintedMaterial(color, 0.42)));
export const DARK_WOOD = '#5a4330';
export const darkWood = () => wood(DARK_WOOD, 0.55);
// Metals keep some colour of their own: indoors there is little for a pure one to mirror, and it goes black.
export const iron = () => mat('iron', () => new THREE.MeshStandardMaterial({ color: '#34353a', metalness: 0.35, roughness: 0.46 }));
export const steel = () => mat('steel', () => new THREE.MeshStandardMaterial({ color: '#d3d5d6', metalness: 0.62, roughness: 0.27 }));
export const brass = (color = '#d3ad70') => mat(`brass:${color}`, () => new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.32 }));
export const ceramic = (color = '#f6f6f3') => mat(`ceramic:${color}`, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.14, clearcoat: 0.55, clearcoatRoughness: 0.12, side: THREE.DoubleSide }));
export const glass = (opacity = 0.26) => mat(`glass:${opacity}`, () => new THREE.MeshStandardMaterial({ color: '#dfeef0', roughness: 0.05, transparent: true, opacity }));
/** Mirror silver when the mirror does not show the room for real: a pale, glossy pane, not a sharp picture of nothing. The engine finds it by its mark. */
export const silver = () => mat('silver', () => new THREE.MeshStandardMaterial({ color: '#d5e0e4', metalness: 0.35, roughness: 0.12, envMapIntensity: 1.6, userData: { silver: true } }));
export const glow = (color: string, k = 0.9) => mat(`glow:${color}:${k}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: new THREE.Color('#ffdcae'), emissiveIntensity: k, side: THREE.DoubleSide }));

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, colour = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const pictures = new Map<string, THREE.Texture>();
/** A picture drawn once and kept. */
export function picture(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture {
  let t = pictures.get(key);
  if (!t) pictures.set(key, t = canvas(w, h, draw));
  return t;
}
export const printed = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, roughness = 0.8) =>
  mat(`print:${key}`, () => new THREE.MeshStandardMaterial({ map: picture(key, w, h, draw), roughness }));

/** Polished stone with soft grey veins. Its picture runs on from one part of a worktop to the next. */
export const marble = (color = '#f1efea') => mat(`marble:${color}`, () => {
  const map = picture('marble', 1024, 1024, (g) => {
    g.fillStyle = '#fbfbfa'; g.fillRect(0, 0, 1024, 1024);
    const r = rand(77);
    for (let i = 0; i < 34; i++) {
      const big = i < 9;
      let x = r() * 1024, y = r() * 1024, a = 0.7 + (r() - 0.5) * 0.9;
      const pts = [[x, y]];
      for (let k = 0; k < 46; k++) { a += (r() - 0.5) * 0.55; x += Math.cos(a) * 20; y += Math.sin(a) * 20; pts.push([x, y]); }
      for (const [width, alpha] of big ? [[26, 0.03], [11, 0.05], [3, 0.12]] : [[1.6, 0.1]]) {
        g.strokeStyle = `rgba(88,86,84,${alpha})`; g.lineWidth = width; g.lineJoin = 'round';
        for (const [dx, dy] of [[0, 0], [-1024, 0], [0, -1024], [-1024, -1024]]) { g.beginPath(); pts.forEach(([px, py]) => g.lineTo(px + dx, py + dy)); g.stroke(); } // comes back in on the other side
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ color, map, roughness: 0.24, userData: { tile: 1.4, mean: 0.95, world: true } });
});

/** A dark screen: not black all over, a room is always faintly mirrored in it. */
export const screen = () => mat('screen', () => new THREE.MeshStandardMaterial({
  roughness: 0.09, metalness: 0.1, map: picture('screen', 256, 144, (g) => {
    g.fillStyle = '#0b0d10'; g.fillRect(0, 0, 256, 144);
    const l = g.createLinearGradient(0, 0, 256, 144);
    l.addColorStop(0, 'rgba(150,165,185,0.26)'); l.addColorStop(0.42, 'rgba(120,135,155,0.07)'); l.addColorStop(0.43, 'rgba(120,135,155,0)'); l.addColorStop(1, 'rgba(120,135,155,0.05)');
    g.fillStyle = l; g.fillRect(0, 0, 256, 144);
  }),
}));

/** A lampshade with its lamp on: brightest where the bulb hangs. Its geometry counts v from rim to rim. */
export const shadeCloth = (color: string, k = 0.6) => mat(`shade:${color}:${k}`, () => new THREE.MeshStandardMaterial({
  color, roughness: 0.95, side: THREE.DoubleSide, emissive: new THREE.Color('#ffd49a'), emissiveIntensity: k,
  emissiveMap: picture('shade', 64, 128, (g) => {
    const l = g.createLinearGradient(0, 0, 0, 128);
    [[0, 0.3], [0.45, 0.95], [0.62, 1], [1, 0.45]].forEach(([at, v]) => l.addColorStop(at, `rgb(${v * 255},${v * 255},${v * 255})`));
    g.fillStyle = l; g.fillRect(0, 0, 64, 128);
    for (let x = 0; x < 64; x += 2) { g.fillStyle = `rgba(0,0,0,${x % 4 ? 0.05 : 0})`; g.fillRect(x, 0, 2, 128); } // the threads
  }),
}));

// ── Tints ──

export type Finish = 'matt' | 'satin' | 'gloss' | 'leaf';
export interface Tint { hex: string; finish: Finish }
export type Stuff = THREE.Material | Tint;
export const tint = (hex: string, finish: Finish = 'matt'): Tint => ({ hex, finish });
/** The dark of a gap or a hollow. */
export const GAP = tint('#2a2623');

const CHIPS = 32, CHIP = 4;
let sheet: THREE.CanvasTexture | null = null;
const chips = new Map<string, number>();
/** Where on the sheet of colour chips this colour is; it is added if it is new. */
function chip(hex: string): [number, number] {
  sheet ??= canvas(CHIPS * CHIP, CHIPS * CHIP, () => undefined);
  sheet.generateMipmaps = false;
  sheet.minFilter = THREE.LinearFilter;
  let i = chips.get(hex);
  if (i === undefined) {
    i = chips.size % (CHIPS * CHIPS); // full after a thousand colours: the oldest chips are painted over
    chips.set(hex, i);
    const g = (sheet.image as HTMLCanvasElement).getContext('2d')!;
    g.fillStyle = hex;
    g.fillRect((i % CHIPS) * CHIP, Math.floor(i / CHIPS) * CHIP, CHIP, CHIP);
    sheet.needsUpdate = true;
  }
  return [((i % CHIPS) + 0.5) / CHIPS, 1 - (Math.floor(i / CHIPS) + 0.5) / CHIPS];
}
const tinted = (finish: Finish) => mat(`tint:${finish}`, () => {
  const map = sheet!;
  switch (finish) {
    case 'gloss': return new THREE.MeshPhysicalMaterial({ map, roughness: 0.22, clearcoat: 0.4, clearcoatRoughness: 0.15 });
    case 'satin': return new THREE.MeshStandardMaterial({ map, roughness: 0.48 });
    case 'leaf': return new THREE.MeshStandardMaterial({ map, roughness: 0.5, side: THREE.DoubleSide });
    default: return new THREE.MeshStandardMaterial({ map, roughness: 0.86 });
  }
});

// ─────────────────────────────────────────────────────────────
// The kit
// ─────────────────────────────────────────────────────────────

const BOOKS = ['#8c3b2f', '#2f4a5e', '#d8c8a8', '#4e6a4a', '#b38b4d', '#3b3b3b', '#c9b7a1', '#6b2f3a', '#e6ddca', '#6f8494', '#a8553a', '#26364a'];
const PAPER = '#efe7d6';

/** `y` is always the underside of a part, unless it says otherwise. */
export class Kit {
  readonly g = new THREE.Group();
  /** Where parts go: the piece itself, or a group within it that is moved as one. */
  private into: THREE.Object3D = this.g;
  /**
   * The dark between the doors and drawers of this piece: its own colour in deep shade. Black gaps on a pale
   * cupboard are thinner than a pixel across a room, and break up into dotted lines.
   */
  readonly dark: Stuff;

  constructor(color: string) { this.dark = tint(mix(color, '#2a2623', 0.72)); }

  put(geo: THREE.BufferGeometry | null, m: Stuff, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
    const own = geo ?? new THREE.BufferGeometry();
    if (!(m instanceof THREE.Material)) {
      const [u, v] = chip(m.hex), n = own.attributes['position']?.count ?? 0, uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { uv[i * 2] = u; uv[i * 2 + 1] = v; }
      own.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    const mesh = new THREE.Mesh(own, m instanceof THREE.Material ? m : tinted(m.finish));
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = mesh.receiveShadow = true;
    this.into.add(mesh);
    return mesh;
  }

  /** Everything `fn` makes goes into a group of its own, standing at (x, y, z) and turned. */
  group(fn: () => void, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Group {
    const was = this.into, own = new THREE.Group();
    own.position.set(x, y, z);
    own.rotation.set(rx, ry, rz, 'YXZ'); // turned first, then leaning its own way
    was.add(own);
    this.into = own;
    fn();
    this.into = was;
    return own;
  }

  // ── Plain parts ──

  block(w: number, h: number, d: number, m: Stuff, x = 0, y = 0, z = 0, r = 0.003): THREE.Mesh {
    return this.put(blockGeometry(w, h, d, r), m, x, y + h / 2, z);
  }
  /** A box with sharp edges, for what is too small or too hidden for more. */
  bit(w: number, h: number, d: number, m: Stuff, x = 0, y = 0, z = 0): THREE.Mesh {
    return this.put(new THREE.BoxGeometry(w, h, d).toNonIndexed(), m, x, y + h / 2, z);
  }
  soft(w: number, h: number, d: number, m: Stuff, x = 0, y = 0, z = 0, o: SoftOptions = {}, rx = 0, ry = 0, rz = 0): THREE.Mesh {
    return this.put(softGeometry(w, h, d, o), m, x, y + h / 2, z, rx, ry, rz);
  }
  cyl(top: number, bottom: number, h: number, m: Stuff, x = 0, y = 0, z = 0, e = 0.002, seg?: number): THREE.Mesh {
    return this.put(cylGeometry(top, bottom, h, e, seg), m, x, y, z);
  }
  turn(profile: number[][], m: Stuff, x = 0, y = 0, z = 0, seg?: number, crease?: number): THREE.Mesh {
    return this.put(latheGeometry(profile, seg, crease), m, x, y, z);
  }
  /** Something round that faces the room: a knob, a dial, a drum door. The profile's height runs forward. */
  dial(profile: number[][], m: Stuff, x = 0, y = 0, z = 0, seg?: number): THREE.Mesh {
    return this.put(latheGeometry(profile, seg), m, x, y, z, Math.PI / 2);
  }
  rod(a: P3, b: P3, r: number, m: Stuff, rb = r): THREE.Mesh { return this.put(rodGeometry(a, b, r, rb), m); }
  tube(pts: P3[], r: number, m: Stuff): THREE.Mesh { return this.put(tubeGeometry(pts, r), m); }
  /** A ring lying flat, `r` to the middle of its bar. */
  ring(r: number, bar: number, m: Stuff, x = 0, y = 0, z = 0, rx = 0, ry = 0): THREE.Mesh {
    const n = around(r);
    return this.put(cordGeometry(Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, 0, Math.sin((i / n) * Math.PI * 2) * r] as P3), bar, [0, 1, 0], bar > 0.01 ? 8 : 6), m, x, y, z, rx, ry);
  }
  ball(r: number, m: Stuff, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh {
    const n = r < 0.02 ? 6 : r < 0.06 ? 8 : 12, geo = latheGeometry(Array.from({ length: n + 1 }, (_, i) => { const a = (i / n - 0.5) * Math.PI; return [Math.max(0, Math.cos(a) * r), Math.sin(a) * r]; }), around(r), 1.2);
    geo.scale(sx, sy, sz);
    return this.put(geo, m, x, y, z);
  }
  /** A panel facing the room; `y` is its lower edge and `z` the plane its moulding starts from. */
  panel(w: number, h: number, rings: Ring[], m: Stuff, x = 0, y = 0, z = 0): THREE.Mesh {
    return this.put(panelGeometry(w, h, rings), m, x, y + h / 2, z);
  }
  /** An open mitred frame, the same way. */
  frame(w: number, h: number, rings: Ring[], m: Stuff, x = 0, y = 0, z = 0): THREE.Mesh[] {
    return frameGeometry(w, h, rings).map((geo) => this.put(geo, m, x, y + h / 2, z));
  }
  /** A flat picture facing the room. */
  sheet(w: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    return this.put(new THREE.PlaneGeometry(w, h).toNonIndexed(), m, x, y + h / 2, z);
  }
  cut(line: number[][], depth: number, m: Stuff, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
    return this.put(cutGeometry(line, depth), m, x, y, z, rx, ry, rz);
  }
  loft(loops: Loop[], m: Stuff, x = 0, y = 0, z = 0, k?: number): THREE.Mesh { return this.put(loftGeometry(loops, k), m, x, y, z); }
  skin(nu: number, nv: number, closed: boolean, fn: (u: number, v: number) => P3, m: Stuff, x = 0, y = 0, z = 0): THREE.Mesh {
    return this.put(skinGeometry(nu, nv, closed, fn), m, x, y, z);
  }

  // ── Upholstery ──

  /** Piping round a rectangle: lying flat (`up`), or standing and facing the room. */
  piping(w: number, h: number, r: number, m: Stuff, x: number, y: number, z: number, up = true, cord = 0.0045): THREE.Mesh {
    const line = outline(w, h, r, 3).map(([a, b]) => (up ? [a, 0, b] : [a, b, 0]) as P3);
    return this.put(cordGeometry(line, cord, up ? [0, 1, 0] : [0, 0, 1], 5), m, x, y, z);
  }
  /** A seat cushion or a mattress: a stuffed block with piping round its upper and lower edge. */
  cushion(w: number, h: number, d: number, m: Stuff, x: number, y: number, z: number, o: SoftOptions = {}, cord = 0.0045, trim: Stuff = m): void {
    const crown = o.crown ?? 0.22, r = o.r ?? Math.min(0.035, h * 0.3);
    this.soft(w, h, d, m, x, y, z, { wrinkle: 0.003, ...o, crown, r });
    const off = r * 0.29, half = (h / 2 - off) / (1 + crown);
    for (const s of [-1, 1]) this.piping(w - off * 1.6, d - off * 1.6, r, trim, x, y + h / 2 + s * half, z, true, cord);
  }
  /** A back cushion leaning back by `lean`, `y` its lower edge, piped round the front. */
  backCushion(w: number, h: number, t: number, m: Stuff, x: number, y: number, z: number, lean = 0.14, ry = 0, seed = 0): void {
    this.group(() => {
      this.soft(w, h, t, m, 0, 0, 0, { r: t * 0.36, crown: 0.42, wrinkle: 0.005, seed });
      this.piping(w - t * 0.16, h - t * 0.16, t * 0.36, m, 0, h / 2, t * 0.21, false);
    }, x, y, z, -lean, ry);
  }
  /** A loose cushion with a piped seam, `y` its lower edge. */
  pillow(w: number, h: number, t: number, m: Stuff, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seed = 0, piped = true): void {
    this.group(() => {
      this.put(pillowGeometry(w, h, t, seed), m, 0, h / 2, 0);
      if (piped) this.put(cordGeometry(pillowSeam(w, h), 0.004, [0, 0, 1], 5), m, 0, h / 2, 0);
    }, x, y, z, rx, ry, rz);
  }

  // ── Joinery ──

  /** A turned, tapering leg from (x, z) under a piece `h` up, its foot set outwards by `splay`, with a small glide. */
  leg(x: number, z: number, h: number, r: number, m: Stuff, splay = 0.02, tip?: Stuff): void {
    const sx = Math.sign(x) * splay, sz = Math.sign(z) * splay, f = 0.006;
    const at = (t: number): P3 => [x + sx * t, h * (1 - t) + f * t, z + sz * t];
    if (tip) { this.rod(at(1), at(0.72), r * 0.6, tip, r * 0.75); this.rod(at(0.72), at(0), r * 0.72, m, r); } else this.rod(at(1), at(0), r * 0.6, m, r);
    this.cyl(r * 0.5, r * 0.5, f, tint('#1f1e1d'), x + sx, 0, z + sz, 0, 8);
  }
  legs(w: number, d: number, h: number, r: number, m: Stuff, inset = 0.06, splay = 0.02, tip?: Stuff): void {
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.leg(i * (w / 2 - inset), j * (d / 2 - inset), h, r, m, splay, tip);
  }
  /** A top glued up from boards that run along x; one piece when it is painted. */
  boards(w: number, h: number, d: number, m: Stuff, x: number, y: number, z: number, joined: boolean, wide = 0.16): void {
    const n = joined ? clamp(Math.round(d / wide), 1, 8) : 1, each = d / n;
    for (let i = 0; i < n; i++) this.block(w, h, each - 0.0006, m, x, y, z - d / 2 + each * (i + 0.5), n > 1 ? 0.0016 : 0.004);
  }
  /** A drawer front or a door, its back at `z`: a slab with a bevelled edge, or a frame round a sunk panel. */
  front(w: number, h: number, m: Stuff, x: number, y: number, z: number, framed = false, t = 0.018): void {
    const rail = Math.min(0.06, w * 0.17, h * 0.26);
    this.panel(w, h, framed && rail > 0.022 ? [[0, 0], [0, t - 0.0025], [0.0025, t], [rail, t], [rail + 0.007, t - 0.008]] : [[0, 0], [0, t - 0.0025], [0.0025, t]], m, x, y, z);
  }
  /** A bar on two posts, `z` the face it is screwed to. */
  pull(len: number, m: Stuff, x: number, y: number, z: number, upright = false, r = 0.0055): void {
    const p = (a: number, out: number): P3 => (upright ? [x, y + a, z + out] : [x + a, y, z + out]), out = 0.024;
    this.rod(p(-len / 2, out), p(len / 2, out), r, m);
    for (const s of [-1, 1]) this.rod(p(s * len * 0.38, 0), p(s * len * 0.38, out), r * 0.75, m);
  }
  knob(m: Stuff, x: number, y: number, z: number, r = 0.013): void {
    this.dial([[0, 0], [r * 0.65, 0], [r * 0.4, r * 0.35], [r * 0.45, r * 0.9], [r, r * 1.3], [r * 0.95, r * 1.7], [r * 0.6, r * 1.95], [0, r * 2]], m, x, y, z, 14);
  }
  /** The box of a cupboard: sides, top, bottom and back, and the dark of its inside a little way back. Open to the front. */
  carcass(w: number, h: number, d: number, m: Stuff, x: number, y: number, z: number, t = 0.02, inside: Stuff = this.dark, deep = 0.021): void {
    this.block(w, t, d, m, x, y + h - t, z);
    this.block(w, t, d, m, x, y, z);
    for (const s of [-1, 1]) this.block(t, h - 2 * t + 0.002, d - 0.001, m, x + s * (w / 2 - t / 2), y + t - 0.001, z);
    this.bit(w - t, h - t, d - deep - 0.008, inside, x, y + t / 2, z - deep / 2 + 0.004);
    this.bit(w - t, h - t, 0.01, m, x, y + t / 2, z - d / 2 + 0.0055); // its back, seen from above when the wall behind it is hidden
  }

  // ── Things on shelves and tables ──

  /** A book standing on its lower edge, its spine to the room. */
  book(w: number, h: number, d: number, color: string, x: number, y: number, z: number, lean = 0, band = false): void {
    this.group(() => {
      const c = tint(color), t = Math.min(0.003, w * 0.16);
      this.bit(w - 2 * t, h - 0.008, d - 0.006, tint(PAPER), 0, 0.004, -0.001);
      for (const s of [-1, 1]) this.bit(t, h, d, c, s * (w / 2 - t / 2), 0, 0);
      this.panel(w, h, [[0, -0.004], [0, 0], [w * 0.22, 0.003]], c, 0, 0, d / 2);
      if (band) for (const at of [0.72, 0.8]) this.bit(w * 0.6, h * 0.022, 0.001, tint(mix(color, '#f0d9a0', 0.75)), 0, h * at, d / 2 + 0.003);
    }, x, y, z, 0, 0, lean);
  }
  /** A row of books from x0 to at most x1; returns where it ends. The last ones may lean. */
  books(x0: number, x1: number, y: number, high: number, d: number, z: number, r: () => number): number {
    let x = x0;
    for (;;) {
      const w = 0.018 + r() * 0.026, h = Math.min(high, high * (0.7 + r() * 0.3));
      if (x + w > x1) break;
      this.book(w, h, d * (0.82 + r() * 0.18), BOOKS[Math.floor(r() * BOOKS.length)], x + w / 2, y, z, 0, r() > 0.45);
      x += w + 0.001;
    }
    return x;
  }
  /** Books lying in a pile, a little out of line. */
  pile(w: number, d: number, high: number, n: number, x: number, y: number, z: number, r: () => number, first?: string): void {
    const each = high / n;
    for (let i = 0; i < n; i++) {
      const c = i === n - 1 && first ? first : BOOKS[Math.floor(r() * BOOKS.length)], t = Math.min(0.004, each * 0.14), ww = w * (1 - i * 0.05 - r() * 0.03), dd = d * (1 - i * 0.05 - r() * 0.03);
      this.group(() => {
        this.bit(ww - 0.012, each - 2 * t, dd - 0.01, tint(PAPER), 0, t, -0.002);
        for (const at of [0, each - t - 0.0004]) this.block(ww, t, dd, tint(c), 0, at, 0, 0.001);
        this.panel(ww, each - 0.0004, [[0, -0.004], [0, 0], [each * 0.24, 0.0035]], tint(c), 0, 0, dd / 2 - 0.002);
        this.bit(ww * 0.4, each * 0.16, 0.001, tint(mix(c, '#f0d9a0', 0.7)), 0, each * 0.42, dd / 2 + 0.0018);
      }, x, y + each * i, z, 0, (r() - 0.5) * 0.36 * Math.min(1, i));
    }
  }
  /** A shoe pointing to the room, `long` long. */
  shoe(long: number, color: string, x: number, y: number, z: number): void {
    const wide = long * 0.36, w = (t: number) => (wide / 2) * (0.72 + 0.28 * Math.sin(Math.PI * (0.15 + t * 0.95))) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.72) / 0.28), 2) * 0.96)), top = (t: number) => long * (t < 0.4 ? 0.36 - t * 0.12 : lerp(0.31, 0.13, Math.min(1, (t - 0.4) / 0.42)));
    const line: number[][] = [];
    const step = (t: number) => Math.sin((t * Math.PI) / 2); // closer together towards the toe, which is round
    for (let i = 0; i <= 8; i++) line.push([-w(step(i / 8)), long * (step(i / 8) - 0.5)]);
    for (let i = 8; i >= 0; i--) line.push([w(step(i / 8)), long * (step(i / 8) - 0.5)]);
    this.cut(line.map(([a, b]) => [a, -b]), long * 0.07, tint('#e9e4da'), x, y + long * 0.035, z, -Math.PI / 2);
    this.skin(8, 10, false, (u, s) => {
      const a = (0.5 - u) * Math.PI, row = Math.round(s * 10), v = step(clamp((row - 1) / 8, 0, 1)), shut = row === 0 || row === 10 ? 0 : 1; // drawn together at the heel and the toe
      const toe = Math.sqrt(1 - 0.75 * Math.pow(Math.max(0, (v - 0.8) / 0.2), 2));
      return [Math.sin(a) * w(v) * 0.94 * shut, long * 0.06 + Math.pow(Math.max(0, Math.cos(a)), 0.55) * top(v) * 0.86 * toe * shut, long * (v - 0.5) * 0.98];
    }, tint(color), x, y, z);
    this.ball(long * 0.1, tint('#1d1b1a'), x, y + long * 0.335, z - long * 0.3, 0.95, 0.35, 1.5); // where the foot goes in
    for (let i = 0; i < 3; i++) this.bit(wide * 0.36, 0.003, 0.005, tint('#f3efe6'), x, y + long * (0.31 - i * 0.028), z + long * (-0.05 + i * 0.075));
  }

  // ── Plants ──

  /** A pot with a rolled rim on a saucer, filled with soil; returns how high the soil is. */
  pot(r: number, h: number, color: string, x = 0, y = 0, z = 0, saucer = true): number {
    const s = saucer ? Math.min(0.018, h * 0.1) : 0, w = Math.max(0.004, r * 0.07);
    if (saucer) this.turn([[0, 0], [r * 0.86, 0], [r * 0.98, s * 1.1], [r * 0.94, s * 1.1], [r * 0.82, s * 0.5], [0, s * 0.5]], tint(shade(color, 0.92), 'satin'), x, y, z);
    this.turn([[r * 0.7, s * 0.5], [r * 0.74, s * 0.5 + 0.004], [r * 0.93, h * 0.82], [r, h * 0.83], [r, h * 0.98], [r - w * 0.4, h], [r - w, h * 0.98], [r - w * 1.2, h * 0.84]], tint(color, 'satin'), x, y, z);
    this.turn([[r - w, h * 0.86], [r * 0.6, h * 0.875], [0, h * 0.89]], tint('#3b2c22'), x, y, z);
    return y + h * 0.88;
  }
  /** A leaf on its stalk, both starting at `from`. */
  leaf(from: P3, az: number, el: number, stalk: number, length: number, width: number, droop: number, color: string, o: LeafShape = {}, roll = 0): THREE.Mesh {
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    let at = new THREE.Vector3(...from), go = dir;
    if (stalk > 0.004) {
      // the stalk leaves the soil steeper than the leaf lies
      const steep = new THREE.Vector3(Math.cos(az) * Math.cos(el) * 0.6, Math.sin(el) + 0.35, Math.sin(az) * Math.cos(el) * 0.6).normalize();
      const mid = at.clone().addScaledVector(steep, stalk * 0.55), end = mid.clone().addScaledVector(dir, stalk * 0.45);
      this.put(tubeGeometry([at.toArray(), mid.toArray(), end.toArray()], Math.max(0.0014, width * 0.018), 5, 2), tint(shade(color, 0.86), 'leaf'));
      at = end;
      go = dir.clone().setY(dir.y * 0.55).normalize();
    }
    return this.put(leafGeometry(at, go, length, width, droop, roll, o), tint(color, 'leaf'));
  }

  // ── Lamps and taps ──

  /** A cloth shade from `y` up: a skin with a bound rim above and below, and the wire that carries it. */
  shade(top: number, bottom: number, h: number, color: string, x: number, y: number, z: number, k = 0.6): void {
    this.put(latheGeometry([[bottom, 0], [top, h]], around(bottom)), shadeCloth(color, k), x, y, z);
    const trim = tint(mix(color, '#b99f78', 0.28));
    this.ring(bottom, 0.003, trim, x, y + 0.002, z);
    this.ring(top, 0.003, trim, x, y + h - 0.002, z);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; this.rod([x, y + h - 0.02, z], [x + Math.cos(a) * top, y + h - 0.004, z + Math.sin(a) * top], 0.0015, tint('#8d8778')); }
  }
  bulb(r: number, x: number, y: number, z: number): void {
    this.put(latheGeometry([[0, -r], [r * 0.7, -r * 0.7], [r, 0], [r * 0.8, r * 0.62], [r * 0.42, r * 1.25], [r * 0.38, r * 1.6], [0, r * 1.6]], 12, 1.2), glow('#fff4e0', 1.6), x, y, z).userData['noShadow'] = true;
  }
  /** A tap that rises at (x, y, z), arches forward and ends in a spout, with a lever on its side. */
  tap(x: number, y: number, z: number, h: number, reach: number, m: Stuff = steel()): void {
    const r = 0.011;
    this.turn([[0, 0], [0.026, 0], [0.026, 0.006], [0.017, 0.012], [0.016, 0.05], [r, 0.056]], m, x, y, z, 16);
    this.tube([[x, y + 0.05, z], [x, y + h * 0.72, z], [x, y + h * 0.95, z + reach * 0.22], [x, y + h, z + reach * 0.5], [x, y + h * 0.93, z + reach * 0.86], [x, y + h * 0.76, z + reach]], r, m);
    this.rod([x, y + 0.036, z], [x + 0.034, y + 0.04, z], 0.007, m);
    this.rod([x + 0.034, y + 0.04, z], [x + 0.052, y + 0.092, z], 0.005, m, 0.004);
  }
  /** A bottle with a pump, for a washbasin. */
  bottle(r: number, h: number, color: string, x: number, y: number, z: number): void {
    this.turn([[0, 0], [r, 0], [r, h * 0.62], [r * 0.8, h * 0.72], [r * 0.36, h * 0.76], [r * 0.36, h * 0.86], [0, h * 0.86]], tint(color, 'gloss'), x, y, z, 14);
    this.rod([x, y + h * 0.84, z], [x, y + h, z], r * 0.12, tint('#22211f', 'satin'));
    this.rod([x, y + h, z - r * 0.2], [x, y + h * 0.985, z + r], r * 0.16, tint('#22211f', 'satin'));
  }
  /** A curved rail between two posts: `by` is how far its ends come forward. */
  rail(w: number, h: number, t: number, by: number, m: Stuff, x: number, y: number, z: number, rx = 0, r = 0.006): THREE.Mesh {
    return this.put(bowed(blockGeometry(w, h, t, r, 6), by, w / 2), m, x, y + h / 2, z, rx);
  }

  done(size: [number, number, number]): THREE.Group {
    this.g.userData['baseSize'] = [...size];
    return this.g;
  }
}
