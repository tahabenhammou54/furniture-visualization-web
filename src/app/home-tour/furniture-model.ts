import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FurnitureModel, ModelMaterial, ModelPart } from '../models/apartment.model';
import { clamp, cordGeometry, leafGeometry, LeafShape, lerp, outline, P3, pillowGeometry, pillowSeam, softGeometry } from './furniture-shapes';
import { boxUV, paintedMaterial, surfaced, SurfaceName, tileOf, woodMaterial } from './surfaces';

/**
 * Builds a piece of furniture from a recipe: the parts list the vision model wrote for a piece it saw in
 * the user's photo (see the API's apartment.pieces.ts for the format and the prompt).
 *
 * The recipe only says what goes where. Everything that makes it look real is decided here: rounded edges,
 * puffed cushions, turned and bent shapes, and physically based materials with woven, grained and veined
 * surfaces. Deterministic: the same recipe always gives the same model.
 * Like the catalog pieces: metres, origin at the bottom centre, front facing +Z.
 */

// ─────────────────────────────────────────────────────────────
// Surfaces
// ─────────────────────────────────────────────────────────────

function rand(seed: number) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

type Surface = 'marble' | 'cane' | 'chevron';
/** Metres covered by one repeat of each surface texture. */
const TILE: Record<Surface, number> = { marble: 1.3, cane: 0.07, chevron: 0.2 };

const textures = new Map<Surface, THREE.Texture>();

/** Near-white patterns: used both as colour (multiplied by the material colour) and as relief. */
function surface(kind: Surface): THREE.Texture {
  let t = textures.get(kind);
  if (t) return t;
  const size = kind === 'marble' ? 1024 : 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = rand(kind.length * 7919 + kind.charCodeAt(0));
  const grey = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;
  g.fillStyle = grey(236);
  g.fillRect(0, 0, size, size);
  switch (kind) {
    case 'chevron': {
      // dark zigzags woven into pale cloth
      g.fillStyle = grey(246);
      g.fillRect(0, 0, size, size);
      const rows = 6, teeth = 4, rh = size / rows, tw = size / teeth;
      g.strokeStyle = grey(52);
      g.lineWidth = rh * 0.34;
      g.lineJoin = 'miter';
      for (let j = -1; j <= rows; j++) {
        g.beginPath();
        for (let i = 0; i <= teeth * 2; i++) g.lineTo((i * tw) / 2, j * rh + (i % 2 ? rh * 0.9 : rh * 0.1));
        g.stroke();
      }
      for (let i = 0; i < 2600; i++) { // the weave shows through the print
        g.fillStyle = grey(r() > 0.5 ? 255 : 0, 0.07);
        g.fillRect(r() * size, r() * size, 6 + r() * 10, 1.5);
      }
      break;
    }
    case 'marble': {
      g.fillStyle = grey(246);
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < 26; i++) {
        const x = r() * size, y = r() * size, a = r() * 6.3;
        const big = i < 7;
        for (let pass = 0; pass < (big ? 3 : 1); pass++) {
          g.strokeStyle = grey(big ? 120 : 165, big ? 0.1 : 0.16);
          g.lineWidth = big ? 9 - pass * 3.5 : 1.3;
          g.beginPath();
          let px = x, py = y, pa = a;
          g.moveTo(px, py);
          const rr = rand(i * 31 + 5);
          for (let k = 0; k < 40; k++) {
            pa += (rr() - 0.5) * 0.7;
            px += Math.cos(pa) * 26; py += Math.sin(pa) * 26;
            g.lineTo(px, py);
          }
          g.stroke();
        }
      }
      break;
    }
    case 'cane': {
      g.fillStyle = grey(120);
      g.fillRect(0, 0, size, size);
      const n = 8, w = size / n;
      g.lineCap = 'butt';
      for (let i = 0; i <= n; i++) {
        g.strokeStyle = grey(238); g.lineWidth = w * 0.3;
        g.beginPath(); g.moveTo(i * w, 0); g.lineTo(i * w, size); g.stroke();
        g.beginPath(); g.moveTo(0, i * w); g.lineTo(size, i * w); g.stroke();
      }
      g.lineWidth = w * 0.16;
      for (let i = -n; i <= n * 2; i++) {
        g.strokeStyle = grey(250);
        g.beginPath(); g.moveTo(i * w, 0); g.lineTo(i * w + size, size); g.stroke();
        g.beginPath(); g.moveTo(i * w, 0); g.lineTo(i * w - size, size); g.stroke();
      }
      break;
    }
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  textures.set(kind, t);
  return t;
}

const SURFACE_OF: Partial<Record<ModelMaterial, Surface>> = {
  marble: 'marble', rattan: 'cane', print: 'chevron',
};
/** Materials with a photographed surface (surfaces.ts); the three above are drawn. */
const PHOTO_OF: Partial<Record<ModelMaterial, SurfaceName>> = {
  fabric: 'weave', linen: 'linen', boucle: 'boucle', velvet: 'velvet', leather: 'leather', wood: 'wood', painted: 'wood', stone: 'concrete',
};
const SOFT = new Set<ModelMaterial>(['fabric', 'boucle', 'velvet', 'linen', 'leather', 'print']);

const materials = new Map<string, THREE.Material>();

function material(m: ModelMaterial, hex: string): THREE.Material {
  const key = `${m}:${hex}`;
  let mat = materials.get(key);
  if (mat) return mat;
  const col = new THREE.Color(hex);
  const lighter = (k: number) => col.clone().lerp(new THREE.Color('#ffffff'), k);
  const lum = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
  switch (m) {
    case 'fabric':
    case 'linen':
      mat = surfaced(new THREE.MeshPhysicalMaterial({ sheen: 0.55, sheenRoughness: 0.6, sheenColor: lighter(0.3) }), m === 'linen' ? 'linen' : 'weave', hex, { roughness: 0.96 });
      break;
    case 'boucle':
      mat = surfaced(new THREE.MeshPhysicalMaterial({ sheen: 0.7, sheenRoughness: 0.8, sheenColor: lighter(0.4) }), 'boucle', hex, { roughness: 1, relief: 1.4 });
      break;
    case 'velvet':
      mat = surfaced(new THREE.MeshPhysicalMaterial({ sheen: 1, sheenRoughness: 0.32, sheenColor: lighter(0.55) }), 'velvet', col.clone().multiplyScalar(0.82), { roughness: 1, relief: 0.7 });
      break;
    case 'print':
      // the pattern carries the dark: the cloth itself stays pale, only tinted by the colour
      mat = new THREE.MeshPhysicalMaterial({ color: lighter(0.82), roughness: 0.96, sheen: 0.6, sheenRoughness: 0.6, sheenColor: lighter(0.9), map: surface('chevron') });
      break;
    case 'leather':
      mat = surfaced(new THREE.MeshPhysicalMaterial({ clearcoat: 0.15, clearcoatRoughness: 0.55 }), 'leather', hex, { roughness: 0.5 });
      break;
    case 'wood':
      mat = woodMaterial(hex, 0.5);
      break;
    case 'painted':
      mat = paintedMaterial(hex, 0.42);
      break;
    case 'metal':
      // dark metal is powder-coated steel; light metal is brushed
      mat = new THREE.MeshStandardMaterial({ color: col, metalness: lum < 0.08 ? 0.55 : 0.9, roughness: lum < 0.08 ? 0.5 : 0.36 });
      break;
    case 'chrome':
      mat = new THREE.MeshStandardMaterial({ color: lum < 0.25 ? '#d7d9db' : col, metalness: 1, roughness: 0.09 });
      break;
    case 'brass':
      // brushed, and it takes more of the room's light than the rest: indoors a mirror-bright metal has little to mirror and goes dark
      mat = new THREE.MeshStandardMaterial({ color: lum < 0.12 ? '#b08d57' : col, metalness: 1, roughness: 0.32, envMapIntensity: 2.3 });
      break;
    case 'glass': {
      const hsl = { h: 0, s: 0, l: 0 };
      col.getHSL(hsl);
      const tinted = hsl.s > 0.25 || hsl.l < 0.45; // smoked or coloured glass
      // see-through by plain blending: glass that bends what is behind it makes the whole home be drawn twice a frame
      mat = new THREE.MeshStandardMaterial({
        color: tinted ? col : lighter(0.5), roughness: 0.04, metalness: 0,
        transparent: true, opacity: tinted ? 0.72 : 0.32, side: THREE.DoubleSide,
      });
      break;
    }
    case 'mirror':
      mat = new THREE.MeshStandardMaterial({ color: '#e8eef0', metalness: 1, roughness: 0.03 });
      break;
    case 'marble':
      mat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.16, clearcoat: 0.3, clearcoatRoughness: 0.2, map: surface('marble') });
      break;
    case 'stone':
      mat = surfaced(new THREE.MeshStandardMaterial(), 'concrete', hex, { roughness: 0.7, relief: 0.8 });
      break;
    case 'ceramic':
      mat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.2, clearcoat: 0.55, clearcoatRoughness: 0.15 });
      break;
    case 'plastic':
      mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 });
      break;
    case 'rattan':
      mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, map: surface('cane'), bumpMap: surface('cane'), bumpScale: 2, side: THREE.DoubleSide });
      break;
    case 'shade':
      mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.9, side: THREE.DoubleSide, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0.5 });
      break;
    case 'leaf':
      mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.55, side: THREE.DoubleSide });
      break;
    case 'soil':
      mat = new THREE.MeshStandardMaterial({ color: col, roughness: 1 });
      break;
    default:
      mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 });
  }
  materials.set(key, mat);
  return mat;
}

// ─────────────────────────────────────────────────────────────
// Shapes (each centred on its own origin unless noted)
// ─────────────────────────────────────────────────────────────

/** Cloths sewn with a cord along the seam. Boucle is too thick for one to show. */
const PIPED = new Set<ModelMaterial>(['fabric', 'linen', 'velvet', 'leather', 'print']);

/**
 * A soft block, the way a filled cushion, mattress or padded arm looks: generously rounded, its two big faces
 * swollen and slightly creased, a cord sewn round both edges. A small upright one in a colour of its own is a
 * loose pillow: thin at the seam, with corners.
 */
function cushionGeometry(d: [number, number, number], r: number | undefined, m: ModelMaterial, loose: boolean, seed: number): THREE.BufferGeometry {
  const min = Math.min(...d), thin = d.indexOf(min);
  const [a, b] = [0, 1, 2].filter((k) => k !== thin), long = Math.max(d[a], d[b]);
  if (loose && thin !== 1 && long < 0.66 && long / Math.min(d[a], d[b]) < 1.9 && min < long * 0.5) {
    const w = thin === 2 ? d[0] : d[2], h = d[1];
    const geos = [pillowGeometry(w, h, min, seed), cordGeometry(pillowSeam(w, h), 0.0032, [0, 0, 1], 5)];
    const pillow = mergeGeometries(geos)!;
    return thin === 2 ? pillow : pillow.rotateY(Math.PI / 2);
  }
  const rad = clamp(r ?? min * 0.3, min * 0.12, min * 0.48);
  const crown = lerp(0.1, 0.34, clamp(rad / (min / 2), 0, 1)); // swell of the big faces, as a share of the thickness
  const body = softGeometry(d[0], d[1], d[2], { r: rad, crown, wrinkle: Math.min(0.0035, min * 0.03), seed });
  if (!PIPED.has(m) || min < 0.05 || long < 0.2) return body;
  const off = rad * 0.29, level = (min / 2 - off) / (1 + crown), n: P3 = [0, 0, 0];
  n[thin] = 1;
  const cords = [-1, 1].map((side) => cordGeometry(outline(d[a] - off * 1.6, d[b] - off * 1.6, rad, 3).map(([u, v]) => {
    const p: P3 = [0, 0, 0];
    p[a] = u; p[b] = v; p[thin] = side * level;
    return p;
  }), 0.004, n, 5));
  return mergeGeometries([body, ...cords])!;
}

/** A thin ring lying flat: the seam of a round pouf, the wire edge of a lampshade. */
function ringAt(radius: number, y: number, cord: number): THREE.BufferGeometry {
  const line = Array.from({ length: 48 }, (_, i): P3 => [Math.cos((i / 48) * Math.PI * 2) * radius, y, Math.sin((i / 48) * Math.PI * 2) * radius]);
  return cordGeometry(line, cord, [0, 1, 0], 5);
}

function boxGeometry(dx: number, dy: number, dz: number, r: number): THREE.BufferGeometry {
  const min = Math.min(dx, dy, dz);
  const rad = Math.min(r, min / 2 - 0.0004);
  if (rad < 0.0015) return new THREE.BoxGeometry(dx, dy, dz).toNonIndexed();
  return new RoundedBoxGeometry(dx, dy, dz, rad > 0.012 ? 4 : 2, rad); // comes without an index already
}

/** Upright cylinder / cone; `edge` rounds the rims (upholstered poufs, thick tops). */
function cylGeometry(top: number, height: number, bottom: number, edge: number, open: boolean): THREE.BufferGeometry {
  const rt = top / 2, rb = bottom / 2, rMax = Math.max(rt, rb);
  const seg = rMax < 0.02 ? 12 : rMax < 0.08 ? 24 : 48;
  if (open) return new THREE.CylinderGeometry(rt, rb, height, seg, 1, true).toNonIndexed();
  const e = Math.min(edge, height / 2 - 0.0005, Math.min(rt, rb) - 0.0005);
  if (e < 0.002) return new THREE.CylinderGeometry(rt, rb, height, seg).toNonIndexed();
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -height / 2)];
  for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + (i / 5) * (Math.PI / 2); pts.push(new THREE.Vector2(rb - e + Math.cos(a) * e, -height / 2 + e + Math.sin(a) * e)); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * (Math.PI / 2); pts.push(new THREE.Vector2(rt - e + Math.cos(a) * e, height / 2 - e + Math.sin(a) * e)); }
  pts.push(new THREE.Vector2(0, height / 2));
  return new THREE.LatheGeometry(pts, seg).toNonIndexed();
}

/** Turned profile from the floor point up. An open top gets a wall thickness so the inside shows. */
function latheGeometry(raw: number[][], hollowSkin: boolean): THREE.BufferGeometry | null {
  let pts = raw.filter((p) => p.length >= 2).map((p) => new THREE.Vector2(Math.max(0, p[0]), p[1]));
  if (pts.length < 2) return null;
  if (pts.length >= 4) {
    // ease the profile between the given points
    pts = new THREE.SplineCurve(pts).getPoints(pts.length * 5).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  }
  const first = pts[0], last = pts[pts.length - 1];
  if (hollowSkin) return new THREE.LatheGeometry(pts, 48).toNonIndexed();
  const profile = [...pts];
  if (first.x > 0.001) profile.unshift(new THREE.Vector2(0, first.y));
  if (last.x > 0.012) {
    // open vessel: come back down the inside
    const wall = Math.min(0.008, last.x * 0.25);
    for (let i = pts.length - 1; i >= 0; i--) {
      if (pts[i].y < first.y + wall * 1.5) break;
      profile.push(new THREE.Vector2(Math.max(0, pts[i].x - wall), pts[i].y));
    }
    const end = profile[profile.length - 1];
    profile.push(new THREE.Vector2(0, end.y));
  } else if (last.x > 0.001) profile.push(new THREE.Vector2(0, last.y));
  return new THREE.LatheGeometry(profile, 48).toNonIndexed();
}

function tubeGeometry(raw: number[][], radius: number): THREE.BufferGeometry | null {
  const pts = raw.filter((p) => p.length >= 3).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  if (pts.length < 2) return null;
  const curve = pts.length === 2 ? new THREE.LineCurve3(pts[0], pts[1]) : new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const geos: THREE.BufferGeometry[] = [new THREE.TubeGeometry(curve, pts.length === 2 ? 1 : (pts.length - 1) * 10, radius, 10, false).toNonIndexed()];
  for (const end of [pts[0], pts[pts.length - 1]]) {
    const cap = new THREE.SphereGeometry(radius, 10, 8).toNonIndexed();
    cap.translate(end.x, end.y, end.z);
    geos.push(cap);
  }
  return mergeGeometries(geos);
}

/** A sheet cut to an outline seen from above ([x, z] points), `thick` tall. Five or more points are read as a curve. */
function prismGeometry(raw: number[][], thick: number, r: number): THREE.BufferGeometry | null {
  let pts = raw.filter((p) => p.length >= 2).map((p) => new THREE.Vector2(p[0], -p[1]));
  if (pts.length < 3) return null;
  if (pts.length >= 5) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)), true, 'centripetal');
    pts = curve.getPoints(64).slice(0, -1).map((p) => new THREE.Vector2(p.x, p.y));
  }
  if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
  const bevel = Math.min(r, thick / 2 - 0.0005);
  const depth = Math.max(0.001, thick - 2 * Math.max(0, bevel));
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
    depth, bevelEnabled: bevel > 0.001, bevelSize: Math.max(0, bevel), bevelThickness: Math.max(0, bevel), bevelSegments: 3, curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -depth / 2, 0);
  geo.computeVertexNormals();
  return geo.index ? geo.toNonIndexed() : geo;
}

/** Foliage filling a box (centred on the origin) the way a plant of this habit grows. */
function leavesGeometry(d: [number, number, number], habit: string, seed: number): THREE.BufferGeometry {
  const r = rand(seed * 131 + 17);
  const [hx, hy, hz] = [d[0] / 2, d[1] / 2, d[2] / 2];
  const R = Math.min(hx, hz);
  const cfg =
    habit === 'palm' ? { n: 13, el: [30, 72], len: [0.85, 1.1], w: 0.26, droop: [0.9, 1.5], spread: 0.08, rise: 0.12 }
    : habit === 'tall' ? { n: 11, el: [62, 86], len: [0.6, 1.0], w: 0.26, droop: [0.15, 0.6], spread: 0.25, rise: 0.25 }
    : habit === 'trailing' ? { n: 30, el: [-8, 30], len: [0.5, 1.0], w: 0.13, droop: [1.7, 2.4], spread: 0.5, rise: 0 }
    : { n: 44, el: [18, 82], len: [0.5, 0.98], w: 0.4, droop: [0.3, 0.95], spread: 0.3, rise: 0.5 };
  // a palm's frond is cut into fingers; the broad leaves come to a point
  const shape: LeafShape = habit === 'palm' ? { rows: 35, notch: 0.82 } : { rows: 8 };
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < cfg.n; i++) {
    const az = (i / cfg.n) * Math.PI * 2 + r() * 0.9;
    const el = THREE.MathUtils.degToRad(lerp(cfg.el[0], cfg.el[1], r()));
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
    const o = new THREE.Vector3(Math.cos(az) * R * cfg.spread * r(), habit === 'trailing' ? hy * (0.6 + 0.4 * r()) : -hy + d[1] * cfg.rise * r(), Math.sin(az) * R * cfg.spread * r());
    // how far the leaf can run before leaving the box
    let reach = Infinity;
    for (const [c, h, p] of [[dir.x, hx, o.x], [dir.y, hy, o.y], [dir.z, hz, o.z]] as const) {
      if (Math.abs(c) > 1e-5) reach = Math.min(reach, ((c > 0 ? h : -h) - p) / c);
    }
    if (habit === 'trailing') reach = d[1];
    if (habit === 'tall') reach = Math.min(reach, d[1]);
    const length = Math.max(0.04, reach * lerp(cfg.len[0], cfg.len[1], r()));
    const width = Math.min(length * cfg.w, R * 1.1);
    geos.push(leafGeometry(o, dir, length, width, lerp(cfg.droop[0], cfg.droop[1], r()), (r() - 0.5) * 0.8, shape));
  }
  // drooping leaves spill past the box: bring the whole crown back to exactly the size asked for
  const geo = mergeGeometries(geos)!;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!, size = bb.getSize(new THREE.Vector3()), mid = bb.getCenter(new THREE.Vector3());
  geo.translate(-mid.x, -mid.y, -mid.z);
  geo.scale(d[0] / Math.max(1e-4, size.x), d[1] / Math.max(1e-4, size.y), d[2] / Math.max(1e-4, size.z));
  geo.computeVertexNormals();
  return geo;
}

/** Mirror image of a geometry across the plane axis = 0 (triangle winding put right again). */
function reflected(geo: THREE.BufferGeometry, axis: 0 | 2): THREE.BufferGeometry {
  const g = geo.clone();
  for (const name of ['position', 'normal'] as const) {
    const attr = g.attributes[name] as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) attr.setComponent(i, axis, -attr.getComponent(i, axis));
  }
  for (const name of ['position', 'normal', 'uv'] as const) {
    const attr = g.attributes[name] as THREE.BufferAttribute;
    const size = attr.itemSize, arr = attr.array as Float32Array;
    for (let i = 0; i + 2 < attr.count; i += 3) {
      for (let c = 0; c < size; c++) {
        const p = (i + 1) * size + c, q = (i + 2) * size + c;
        const t = arr[p]; arr[p] = arr[q]; arr[q] = t;
      }
    }
  }
  return g;
}

// ─────────────────────────────────────────────────────────────
// Recipe → geometry (cached per recipe; colour only picks materials)
// ─────────────────────────────────────────────────────────────

interface Built { groups: { m: ModelMaterial; c: string; geo: THREE.BufferGeometry }[]; size: THREE.Vector3 }
const builtCache = new WeakMap<FurnitureModel, Built | null>();

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const vec3 = (v: unknown, fallback: [number, number, number]): [number, number, number] =>
  Array.isArray(v) && v.length >= 3 ? [num(v[0], fallback[0]), num(v[1], fallback[1]), num(v[2], fallback[2])] : fallback;

function partGeometry(part: ModelPart, index: number): THREE.BufferGeometry | null {
  // A recipe often ends two parts on the very same plane (a drawer front flush with its cabinet): both would show, in
  // stripes that change with every step. A hair more for each next part, and the later one, the detail, lies on top.
  const hair = (index % 12) * 0.0005;
  const d = vec3(part.d, [0.1, 0.1, 0.1]).map((v) => clamp(Math.abs(v), 0.002, 5) + (Math.abs(v) > 0.012 ? hair : 0)) as [number, number, number];
  const soft = SOFT.has(part.m);
  const r = part.r === undefined ? undefined : clamp(num(part.r), 0, 0.6);
  switch (part.s) {
    case 'box':
      return boxGeometry(d[0], d[1], d[2], r ?? (soft ? Math.min(0.02, Math.min(...d) * 0.25) : Math.min(0.004, Math.min(...d) * 0.2)));
    case 'cushion':
      return cushionGeometry(d, r, part.m, part.c !== 'main', index);
    case 'cyl': {
      const edge = r ?? (soft ? Math.min(0.03, d[1] * 0.3) : d[1] > 0.012 && Math.max(d[0], d[2]) > 0.2 ? 0.004 : 0);
      const g = cylGeometry(d[0], d[1], d[2], edge, part.m === 'shade'), h = d[1] / 2;
      if (part.m === 'shade' && d[1] > 0.06) return mergeGeometries([g, ringAt(d[0] / 2, h - 0.002, 0.0025), ringAt(d[2] / 2, 0.002 - h, 0.0025)]);
      if (PIPED.has(part.m) && d[1] > 0.05 && Math.min(d[0], d[2]) > 0.24) {
        const off = Math.min(edge, h) * 0.29;
        return mergeGeometries([g, ringAt(d[0] / 2 - off, h - off, 0.004), ringAt(d[2] / 2 - off, off - h, 0.004)]);
      }
      return g;
    }
    case 'sphere': {
      const g = new THREE.SphereGeometry(0.5, 36, 24).toNonIndexed();
      g.scale(d[0], d[1], d[2]);
      g.computeVertexNormals();
      return g;
    }
    case 'torus': {
      const tube = clamp(d[1] / 2, 0.001, d[0] / 4);
      const g = new THREE.TorusGeometry(Math.max(0.002, d[0] / 2 - tube), tube, 12, 56).toNonIndexed();
      g.rotateX(Math.PI / 2);
      return g;
    }
    case 'lathe':
      return latheGeometry(part.pts ?? [], part.m === 'shade');
    case 'tube':
      return tubeGeometry(part.pts ?? [], clamp(r ?? 0.006, 0.0015, 0.08));
    case 'prism':
      return prismGeometry(part.pts ?? [], d[1], r ?? (soft ? 0.01 : 0.003));
    case 'leaves':
      return leavesGeometry(d, String(part.k ?? 'bushy'), index + 1);
    default:
      return null;
  }
}

function build(model: FurnitureModel): Built | null {
  const byMat = new Map<string, { m: ModelMaterial; c: string; geos: THREE.BufferGeometry[] }>();
  let count = 0;
  (model.parts ?? []).slice(0, 80).forEach((part, index) => {
    if (!part || typeof part !== 'object') return;
    let geo: THREE.BufferGeometry | null = null;
    try { geo = partGeometry(part, index); } catch { geo = null; }
    if (!geo || !geo.attributes['position']?.count) return;
    if (!geo.attributes['normal']) geo.computeVertexNormals();
    const d = vec3(part.d, [0, 0, 0]);
    const surf = SURFACE_OF[part.m], photo = PHOTO_OF[part.m];
    // wood grain runs along the part's longest side
    const along = part.s === 'cyl' || part.s === 'lathe' ? 1 : d.indexOf(Math.max(...d));
    if (surf || photo) boxUV(geo, photo ? tileOf(photo) : TILE[surf!], along, (index * 0.37) % 1);
    else if (!geo.attributes['uv']) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((geo.attributes['position'] as THREE.BufferAttribute).count * 2), 2));
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);

    // the tube's path is already in the piece's frame; everything else sits at p, turned by rot
    if (part.s !== 'tube') {
      const p = vec3(part.p, [0, 0, 0]);
      const rot = vec3(part.rot, [0, 0, 0]).map((a) => THREE.MathUtils.degToRad(clamp(a, -180, 180)));
      const m4 = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ'));
      m4.setPosition(p[0], p[1], p[2]);
      geo.applyMatrix4(m4);
    }
    let copies: THREE.BufferGeometry[] = [geo];
    const n = clamp(Math.round(num(part.n, 1)), 1, 40);
    if (n > 1) {
      const step = vec3(part.step, [0, 0, 0]);
      copies = Array.from({ length: n }, (_, i) => (i === 0 ? geo! : geo!.clone().translate(step[0] * i, step[1] * i, step[2] * i)));
    }
    // a part that sits on the mirror plane is its own mirror image
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    if (part.mx && !(bb.min.x < -1e-3 && bb.max.x > 1e-3 && Math.abs(bb.min.x + bb.max.x) < 2e-3)) copies = copies.concat(copies.map((g) => reflected(g, 0)));
    if (part.mz && !(bb.min.z < -1e-3 && bb.max.z > 1e-3 && Math.abs(bb.min.z + bb.max.z) < 2e-3)) copies = copies.concat(copies.map((g) => reflected(g, 2)));
    count += copies.length;
    if (count > 600) return;
    const c = typeof part.c === 'string' && /^#[0-9a-f]{6}$/i.test(part.c) ? part.c.toLowerCase() : 'main';
    const key = `${part.m}|${c}`;
    const entry = byMat.get(key) ?? { m: part.m, c, geos: [] };
    entry.geos.push(...copies);
    byMat.set(key, entry);
  });
  if (!byMat.size) return null;

  const groups: Built['groups'] = [];
  const box = new THREE.Box3();
  for (const e of byMat.values()) {
    const geo = mergeGeometries(e.geos);
    if (!geo) continue;
    geo.computeBoundingBox();
    box.union(geo.boundingBox!);
    groups.push({ m: e.m, c: e.c, geo });
  }
  if (!groups.length || box.isEmpty()) return null;
  const size = box.getSize(new THREE.Vector3());
  if (size.x < 0.01 || size.y < 0.005 || size.z < 0.01) return null;
  // stand it on the floor, centred
  const shift = new THREE.Vector3(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  for (const g of groups) g.geo.translate(shift.x, shift.y, shift.z);
  return { groups, size };
}

/** Whether a recipe can be built (anything else falls back to the catalog shape). */
export function modelUsable(model: FurnitureModel | null | undefined): model is FurnitureModel {
  if (!model || !Array.isArray(model.parts)) return false;
  if (!builtCache.has(model)) builtCache.set(model, build(model));
  return !!builtCache.get(model);
}

/**
 * The piece described by `model`, scaled to `size` (w, h, d) with its 'main' parts in `color`.
 * Null when the recipe cannot be built.
 */
export function buildModel(model: FurnitureModel, size: [number, number, number], color: string): THREE.Group | null {
  if (!modelUsable(model)) return null;
  const built = builtCache.get(model)!;
  const main = /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : /^#[0-9a-f]{6}$/i.test(model.main) ? model.main.toLowerCase() : '#b9ad99';
  const g = new THREE.Group();
  const inner = new THREE.Group();
  for (const part of built.groups) {
    const mesh = new THREE.Mesh(part.geo, material(part.m, part.c === 'main' ? main : part.c));
    const see = part.m === 'glass' || part.m === 'shade';
    mesh.castShadow = !see;
    mesh.receiveShadow = true;
    if (see) mesh.userData['noShadow'] = true;
    inner.add(mesh);
  }
  inner.scale.set(size[0] / built.size.x, size[1] / built.size.y, size[2] / built.size.z);
  g.add(inner);
  g.userData['baseSize'] = [built.size.x, built.size.y, built.size.z];
  g.userData['sharedGeometry'] = true;
  return g;
}
