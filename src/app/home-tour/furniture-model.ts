import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FurnitureModel, ModelMaterial, ModelPart } from '../models/apartment.model';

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

type Surface = 'weave' | 'linen' | 'boucle' | 'leather' | 'grain' | 'marble' | 'stone' | 'cane' | 'chevron';
/** Metres covered by one repeat of each surface texture. */
const TILE: Record<Surface, number> = { weave: 0.09, linen: 0.07, boucle: 0.16, leather: 0.22, grain: 0.75, marble: 1.3, stone: 0.5, cane: 0.07, chevron: 0.2 };

const textures = new Map<Surface, THREE.Texture>();

/** Near-white patterns: used both as colour (multiplied by the material colour) and as relief. */
function surface(kind: Surface): THREE.Texture {
  let t = textures.get(kind);
  if (t) return t;
  const size = kind === 'marble' || kind === 'grain' ? 1024 : 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = rand(kind.length * 7919 + kind.charCodeAt(0));
  const grey = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;
  g.fillStyle = grey(236);
  g.fillRect(0, 0, size, size);
  switch (kind) {
    case 'weave':
    case 'linen': {
      // warp and weft threads, each a little lighter or darker than its neighbours
      const n = kind === 'weave' ? 32 : 56, w = size / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const over = (i + j) % 2 === 0;
        const v = (over ? 244 : 214) + Math.round((r() - 0.5) * (kind === 'weave' ? 22 : 30));
        g.fillStyle = grey(v);
        g.fillRect(i * w + (over ? 0 : w * 0.12), j * w + (over ? w * 0.12 : 0), over ? w : w * 0.76, over ? w * 0.76 : w);
      }
      if (kind === 'linen') for (let i = 0; i < 60; i++) { // slubs
        g.fillStyle = grey(255, 0.25);
        g.fillRect(r() * size, r() * size, 20 + r() * 60, 2);
      }
      break;
    }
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
    case 'boucle': {
      g.fillStyle = grey(206);
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < 2600; i++) {
        const x = r() * size, y = r() * size, rad = 5 + r() * 9;
        g.strokeStyle = grey(225 + Math.round(r() * 30), 0.9);
        g.lineWidth = 3 + r() * 3;
        g.beginPath();
        g.arc(x, y, rad, r() * 6.3, r() * 6.3 + 2.5 + r() * 3);
        g.stroke();
      }
      break;
    }
    case 'leather': {
      for (let i = 0; i < 5000; i++) {
        g.fillStyle = grey(190 + Math.round(r() * 30), 0.5);
        g.beginPath();
        g.arc(r() * size, r() * size, 0.8 + r() * 1.6, 0, 6.3);
        g.fill();
      }
      for (let i = 0; i < 90; i++) { // creases
        g.strokeStyle = grey(200, 0.35);
        g.lineWidth = 1;
        g.beginPath();
        let x = r() * size, y = r() * size;
        g.moveTo(x, y);
        for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 60; g.lineTo(x, y); }
        g.stroke();
      }
      break;
    }
    case 'grain': {
      // long fibres running along u, with a few wider figure bands
      for (let i = 0; i < 420; i++) {
        const y0 = r() * size, amp = 1 + r() * 5, freq = 0.002 + r() * 0.006, ph = r() * 6.3;
        g.strokeStyle = r() > 0.45 ? grey(120, 0.05 + r() * 0.1) : grey(255, 0.06 + r() * 0.1);
        g.lineWidth = 0.6 + r() * 2.6;
        g.beginPath();
        for (let x = 0; x <= size; x += 16) {
          const y = y0 + Math.sin(x * freq + ph) * amp;
          if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      }
      for (let i = 0; i < 9; i++) {
        g.fillStyle = grey(150, 0.06);
        g.fillRect(0, r() * size, size, 14 + r() * 50);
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
    case 'stone': {
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = grey(170 + Math.round(r() * 85), 0.5);
        g.fillRect(r() * size, r() * size, 1 + r() * 3, 1 + r() * 3);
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
  fabric: 'weave', linen: 'linen', boucle: 'boucle', leather: 'leather', wood: 'grain', marble: 'marble', stone: 'stone', rattan: 'cane', print: 'chevron',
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
      mat = new THREE.MeshPhysicalMaterial({
        color: col, roughness: 0.96, sheen: 1, sheenRoughness: 0.6, sheenColor: lighter(0.3),
        map: surface(SURFACE_OF[m]!), bumpMap: surface(SURFACE_OF[m]!), bumpScale: 1.4,
      });
      break;
    case 'boucle':
      mat = new THREE.MeshPhysicalMaterial({
        color: col, roughness: 1, sheen: 1, sheenRoughness: 0.8, sheenColor: lighter(0.4),
        map: surface('boucle'), bumpMap: surface('boucle'), bumpScale: 3,
      });
      break;
    case 'velvet':
      mat = new THREE.MeshPhysicalMaterial({ color: col.clone().multiplyScalar(0.82), roughness: 1, sheen: 1, sheenRoughness: 0.32, sheenColor: lighter(0.55) });
      break;
    case 'print':
      // the pattern carries the dark: the cloth itself stays pale, only tinted by the colour
      mat = new THREE.MeshPhysicalMaterial({ color: lighter(0.82), roughness: 0.96, sheen: 0.6, sheenRoughness: 0.6, sheenColor: lighter(0.9), map: surface('chevron') });
      break;
    case 'leather':
      mat = new THREE.MeshPhysicalMaterial({
        color: col, roughness: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.55, map: surface('leather'), bumpMap: surface('leather'), bumpScale: 0.9,
      });
      break;
    case 'wood':
      mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.52, map: surface('grain'), bumpMap: surface('grain'), bumpScale: 0.35 });
      break;
    case 'painted':
      mat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.42, clearcoat: 0.15, clearcoatRoughness: 0.4 });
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
      mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.78, map: surface('stone'), bumpMap: surface('stone'), bumpScale: 0.6 });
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

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Coordinates across one side of a rounded block: fine steps through each rounded edge, even ones between. */
function edgeSteps(half: number, r: number, inner: number): number[] {
  const out: number[] = [];
  const round = 5;
  for (let k = round; k >= 1; k--) out.push(-(half - r) - r * Math.tan((k / round) * (Math.PI / 4)));
  for (let k = 0; k <= inner; k++) out.push(-(half - r) + (2 * (half - r) * k) / inner);
  for (let k = 1; k <= round; k++) out.push(half - r + r * Math.tan((k / round) * (Math.PI / 4)));
  return out;
}

/**
 * A soft block: a box with generously rounded edges whose two big faces swell towards the middle, the way
 * a filled cushion, mattress or padded arm does.
 */
function cushionGeometry(dx: number, dy: number, dz: number, r: number | undefined): THREE.BufferGeometry {
  const dims = [dx, dy, dz];
  const min = Math.min(...dims);
  const thin = dims.indexOf(min);
  const rad = clamp(r ?? min * 0.3, min * 0.12, min * 0.48);
  const crown = lerp(0.1, 0.34, clamp(rad / (min / 2), 0, 1)); // swell of the big faces, as a share of the thickness
  const half = dims.map((v) => v / 2);
  const lines = half.map((h, i) => edgeSteps(h, rad, i === thin ? 2 : 8));
  const verts: number[] = [], idx: number[] = [];
  // six faces, each a grid over the two other axes
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [0, 1, 2].filter((i) => i !== axis);
    for (const sign of [-1, 1]) {
      const base = verts.length / 3;
      const nu = lines[u].length, nv = lines[v].length;
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const p = [0, 0, 0];
        p[axis] = sign * half[axis]; p[u] = lines[u][i]; p[v] = lines[v][j];
        // pull the corners and edges in onto the rounded surface
        const q = p.map((c, k) => clamp(c, -(half[k] - rad), half[k] - rad));
        const off = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
        const len = Math.hypot(off[0], off[1], off[2]) || 1;
        const s = q.map((c, k) => c + (off[k] / len) * rad);
        // swell through the thickness, strongest in the middle of the face
        const [a, b] = [0, 1, 2].filter((k) => k !== thin);
        const fa = s[a] / half[a], fb = s[b] / half[b];
        s[thin] *= (1 + crown * (1 - fa * fa) * (1 - fb * fb)) / (1 + crown);
        verts.push(s[0], s[1], s[2]);
      }
      // (u, v, axis) is right-handed for axis 0 and 2, left-handed for axis 1
      const flip = (sign > 0) === (axis === 1);
      for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
        const A = base + i * nv + j, B = base + (i + 1) * nv + j, C = base + (i + 1) * nv + j + 1, D = base + i * nv + j + 1;
        if (flip) idx.push(A, C, B, A, D, C); else idx.push(A, B, C, A, C, D);
      }
    }
  }
  let geo: THREE.BufferGeometry = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo = mergeVertices(geo, 1e-5);
  geo.computeVertexNormals();
  return geo.toNonIndexed();
}

function boxGeometry(dx: number, dy: number, dz: number, r: number): THREE.BufferGeometry {
  const min = Math.min(dx, dy, dz);
  const rad = Math.min(r, min / 2 - 0.0004);
  if (rad < 0.0015) return new THREE.BoxGeometry(dx, dy, dz).toNonIndexed();
  return new RoundedBoxGeometry(dx, dy, dz, rad > 0.012 ? 4 : 2, rad).toNonIndexed();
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
  return geo.toNonIndexed();
}

/** One leaf: a strip that tapers at both ends, cups across its width and droops along its length. */
function leafStrip(origin: THREE.Vector3, dir: THREE.Vector3, length: number, width: number, droop: number, roll: number): THREE.BufferGeometry {
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(dir, up);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize().applyAxisAngle(dir, roll);
  const lift = new THREE.Vector3().crossVectors(side, dir).normalize(); // "up" as seen from the leaf
  const rows = 7;
  const verts: number[] = [], idx: number[] = [];
  const at = new THREE.Vector3().copy(origin), heading = dir.clone(), across = side.clone(), raise = lift.clone();
  const step = length / (rows - 1);
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const w = width * Math.pow(Math.sin(Math.PI * (0.06 + 0.94 * t) * 0.96), 0.7) * (1 - 0.25 * t);
    const cup = w * 0.22;
    const l = at.clone().addScaledVector(across, -w / 2).addScaledVector(raise, cup);
    const r = at.clone().addScaledVector(across, w / 2).addScaledVector(raise, cup);
    verts.push(l.x, l.y, l.z, at.x, at.y, at.z, r.x, r.y, r.z);
    if (i < rows - 1) {
      const o = i * 3;
      idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3, o + 1, o + 2, o + 4, o + 2, o + 5, o + 4);
      // bend the heading down for the next row
      heading.applyAxisAngle(across, -droop / (rows - 1));
      raise.applyAxisAngle(across, -droop / (rows - 1));
      at.addScaledVector(heading, step);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo.toNonIndexed();
}

/** Foliage filling a box (centred on the origin) the way a plant of this habit grows. */
function leavesGeometry(d: [number, number, number], habit: string, seed: number): THREE.BufferGeometry {
  const r = rand(seed * 131 + 17);
  const [hx, hy, hz] = [d[0] / 2, d[1] / 2, d[2] / 2];
  const R = Math.min(hx, hz);
  const cfg =
    habit === 'palm' ? { n: 13, el: [30, 72], len: [0.85, 1.1], w: 0.17, droop: [0.9, 1.5], spread: 0.08, rise: 0.12 }
    : habit === 'tall' ? { n: 11, el: [62, 86], len: [0.6, 1.0], w: 0.26, droop: [0.15, 0.6], spread: 0.25, rise: 0.25 }
    : habit === 'trailing' ? { n: 30, el: [-8, 30], len: [0.5, 1.0], w: 0.13, droop: [1.7, 2.4], spread: 0.5, rise: 0 }
    : { n: 44, el: [18, 82], len: [0.5, 0.98], w: 0.4, droop: [0.3, 0.95], spread: 0.3, rise: 0.5 };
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
    geos.push(leafStrip(o, dir, length, width, lerp(cfg.droop[0], cfg.droop[1], r()), (r() - 0.5) * 0.8));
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

/** Texture coordinates in metres, projected along the face's main axis; u runs along `along` (wood grain). */
function boxUV(geo: THREE.BufferGeometry, tile: number, along: number, offset: number): void {
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const nor = geo.attributes['normal'] as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  const n = [0, 0, 0];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    n[0] = n[1] = n[2] = 0;
    for (let k = 0; k < 3; k++) { n[0] += Math.abs(nor.getX(i + k)); n[1] += Math.abs(nor.getY(i + k)); n[2] += Math.abs(nor.getZ(i + k)); }
    const drop = n[0] >= n[1] && n[0] >= n[2] ? 0 : n[1] >= n[2] ? 1 : 2;
    let [a, b] = [0, 1, 2].filter((x) => x !== drop);
    if (b === along) [a, b] = [b, a];
    for (let k = 0; k < 3; k++) {
      uv[(i + k) * 2] = pos.getComponent(i + k, a) / tile + offset;
      uv[(i + k) * 2 + 1] = pos.getComponent(i + k, b) / tile + offset * 1.7;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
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
  const d = vec3(part.d, [0.1, 0.1, 0.1]).map((v) => clamp(Math.abs(v), 0.002, 5)) as [number, number, number];
  const soft = SOFT.has(part.m);
  const r = part.r === undefined ? undefined : clamp(num(part.r), 0, 0.6);
  switch (part.s) {
    case 'box':
      return boxGeometry(d[0], d[1], d[2], r ?? (soft ? Math.min(0.02, Math.min(...d) * 0.25) : Math.min(0.004, Math.min(...d) * 0.2)));
    case 'cushion':
      return cushionGeometry(d[0], d[1], d[2], r);
    case 'cyl':
      return cylGeometry(d[0], d[1], d[2], r ?? (soft ? Math.min(0.03, d[1] * 0.3) : d[1] > 0.012 && Math.max(d[0], d[2]) > 0.2 ? 0.004 : 0), part.m === 'shade');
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
    const surf = SURFACE_OF[part.m];
    // wood grain runs along the part's longest side
    const along = part.s === 'cyl' || part.s === 'lathe' ? 1 : d.indexOf(Math.max(...d));
    if (surf) boxUV(geo, TILE[surf], along, (index * 0.37) % 1);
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
