import * as THREE from 'three';

/**
 * Parametric furniture built from primitives: no assets, no licences, instant.
 * Real-world sizes (metres). Every model has its origin at the bottom centre, front facing +Z.
 * Materials are physically based (fabric sheen, wood grain, lacquer, metal) so they read as real
 * furniture under the 3D home's lighting.
 */
// ─────────────────────────────────────────────────────────────
// Materials
// ─────────────────────────────────────────────────────────────

const texCache = new Map<string, THREE.Texture>();

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Light grey wood grain; multiplied by the material colour. */
function grainTexture(): THREE.Texture {
  let t = texCache.get('grain');
  if (t) return t;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e6e6e6';
  ctx.fillRect(0, 0, size, size);
  const r = rand(5);
  for (let i = 0; i < 140; i++) {
    const y0 = r() * size;
    const amp = 2 + r() * 6;
    const freq = 0.004 + r() * 0.01;
    ctx.strokeStyle = r() > 0.5 ? `rgba(0,0,0,${0.03 + r() * 0.08})` : `rgba(255,255,255,${0.04 + r() * 0.06})`;
    ctx.lineWidth = 0.6 + r() * 2.2;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 8) {
      const y = y0 + Math.sin(x * freq + i) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  texCache.set('grain', t);
  return t;
}

/** Simple abstract artwork for picture frames. */
function artTexture(color: string): THREE.Texture {
  const key = `art${color}`;
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  const base = new THREE.Color(color);
  ctx.fillStyle = '#f1ece3';
  ctx.fillRect(0, 0, 256, 320);
  const r = rand(color.length * 97 + 13);
  for (let i = 0; i < 5; i++) {
    const k = base.clone().offsetHSL((r() - 0.5) * 0.15, (r() - 0.5) * 0.2, (r() - 0.5) * 0.35);
    ctx.fillStyle = `#${k.getHexString()}`;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(40 + r() * 176, 40 + r() * 240, 30 + r() * 70, 30 + r() * 70, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

let weaveTex: THREE.CanvasTexture | null = null;
/** A fine woven relief for upholstery: light from a window rakes across it instead of sliding off a flat colour. */
function weave(): THREE.CanvasTexture {
  if (weaveTex) return weaveTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // threads over and under, two pixels wide, with a little unevenness
      const over = ((x >> 1) + (y >> 1)) % 2 ? 1 : 0;
      const v = Math.round(110 + over * 70 + rnd() * 60);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  weaveTex = new THREE.CanvasTexture(canvas);
  weaveTex.wrapS = weaveTex.wrapT = THREE.RepeatWrapping;
  weaveTex.repeat.set(6, 6);
  weaveTex.anisotropy = 4;
  return weaveTex;
}
let rugTex: THREE.CanvasTexture | null = null;
/** A worn, woven look for rugs, drawn once in greys: the rug's own colour is multiplied in. */
function rugTexture(): THREE.CanvasTexture {
  if (rugTex) return rugTex;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f6f6f6';
  ctx.fillRect(0, 0, size, size);
  const r = rand(23);
  // faded patches
  for (let i = 0; i < 26; i++) {
    const x = r() * size, y = r() * size, rad = 40 + r() * 110;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const tone = r() > 0.4 ? '84,80,76' : '255,255,255';
    g.addColorStop(0, `rgba(${tone},${0.18 + r() * 0.26})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // worn threads, along the weave
  for (let i = 0; i < 4200; i++) {
    ctx.globalAlpha = 0.08 + r() * 0.34;
    ctx.fillStyle = r() > 0.45 ? '#5d5954' : '#ffffff';
    ctx.fillRect(r() * size, r() * size, 5 + r() * 60, 1 + r() * 2.5);
  }
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = '#000';
  for (let y = 0; y < size; y += 3) ctx.fillRect(0, y, size, 1);
  ctx.globalAlpha = 1;
  rugTex = new THREE.CanvasTexture(canvas);
  rugTex.colorSpace = THREE.SRGBColorSpace;
  rugTex.anisotropy = 8;
  return rugTex;
}

const fabric = (color: THREE.ColorRepresentation) =>
  new THREE.MeshPhysicalMaterial({
    bumpMap: weave(), bumpScale: 0.45,
    color, roughness: 0.92, sheen: 1, sheenRoughness: 0.7,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35),
  });
const wood = (color: THREE.ColorRepresentation, roughness = 0.55) =>
  new THREE.MeshStandardMaterial({ color, roughness, map: grainTexture() });
const lacquer = (color: THREE.ColorRepresentation, roughness = 0.4) =>
  new THREE.MeshStandardMaterial({ color, roughness });
const metal = (color: THREE.ColorRepresentation = '#2b2b2b', roughness = 0.35) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.85 });
const matte = (color: THREE.ColorRepresentation, roughness = 0.85) =>
  new THREE.MeshStandardMaterial({ color, roughness });

/** Light woods read as wood; very light / very dark / saturated colours read as painted. */
function isWoody(color: string): boolean {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(color).getHSL(hsl);
  return hsl.h > 0.03 && hsl.h < 0.13 && hsl.s > 0.2 && hsl.l > 0.15 && hsl.l < 0.7;
}
const surface = (color: string) => (isWoody(color) ? wood(color) : lacquer(color));

// ─────────────────────────────────────────────────────────────
// Geometry helpers
// ─────────────────────────────────────────────────────────────

function place(mesh: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, radius = 0): THREE.Mesh {
  const geo = radius > 0 ? roundedBox(w, h, d, radius) : new THREE.BoxGeometry(w, h, d);
  return place(new THREE.Mesh(geo, m), x, y + h / 2, z);
}

function cyl(rTop: number, rBot: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 24): THREE.Mesh {
  return place(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), m), x, y + h / 2, z);
}

function roundedBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  // Extruded rounded rectangle (XZ footprint) with a bevelled top/bottom: soft, cushion-like edges.
  const rr = Math.max(0.001, Math.min(r, w / 2 - 0.001, d / 2 - 0.001));
  const bevel = Math.min(rr * 0.6, h / 2 - 0.001);
  const ww = Math.max(0.002, w - 2 * bevel), dd = Math.max(0.002, d - 2 * bevel), hh = Math.max(0.001, h - 2 * bevel);
  const r2 = Math.max(0.0005, Math.min(rr - bevel * 0.5, ww / 2 - 0.0005, dd / 2 - 0.0005));
  const shape = new THREE.Shape();
  shape.moveTo(-ww / 2 + r2, -dd / 2);
  shape.lineTo(ww / 2 - r2, -dd / 2);
  shape.quadraticCurveTo(ww / 2, -dd / 2, ww / 2, -dd / 2 + r2);
  shape.lineTo(ww / 2, dd / 2 - r2);
  shape.quadraticCurveTo(ww / 2, dd / 2, ww / 2 - r2, dd / 2);
  shape.lineTo(-ww / 2 + r2, dd / 2);
  shape.quadraticCurveTo(-ww / 2, dd / 2, -ww / 2, dd / 2 - r2);
  shape.lineTo(-ww / 2, -dd / 2 + r2);
  shape.quadraticCurveTo(-ww / 2, -dd / 2, -ww / 2 + r2, -dd / 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: hh, bevelEnabled: bevel > 0.001, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 6,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -hh / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

function legs(w: number, d: number, h: number, t: number, m: THREE.Material, inset = 0.04, round = false): THREE.Mesh[] {
  const xs = [-w / 2 + inset + t / 2, w / 2 - inset - t / 2];
  const zs = [-d / 2 + inset + t / 2, d / 2 - inset - t / 2];
  const out: THREE.Mesh[] = [];
  for (const x of xs) {
    for (const z of zs) out.push(round ? cyl(t / 2, t * 0.35, h, m, x, 0, z, 12) : box(t, h, t, m, x, 0, z));
  }
  return out;
}

function lampShade(rTop: number, rBot: number, h: number, color: string, y: number): THREE.Mesh {
  const m = new THREE.MeshStandardMaterial({
    color, side: THREE.DoubleSide, roughness: 0.9, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0.55,
  });
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 40, 1, true), m);
  shade.position.y = y + h / 2;
  return shade;
}

// ─────────────────────────────────────────────────────────────
// Builders
// ─────────────────────────────────────────────────────────────

export function buildProcedural(id: string, size: [number, number, number], color: string): THREE.Group {
  const [w, h, d] = size;
  const g = new THREE.Group();
  const add = (...m: THREE.Object3D[]) => m.forEach((o) => g.add(o));
  const darkWood = wood('#5a4330', 0.6);
  const legMetal = metal('#2a2a2a');

  switch (id) {
    case 'sofa-3':
    case 'armchair': {
      const main = fabric(color);
      const legH = 0.1, seatH = Math.max(0.3, h * 0.5), arm = Math.min(0.2, w * 0.16), backD = Math.min(0.22, d * 0.28);
      add(...legs(w, d, legH, 0.045, darkWood, 0.06, true));
      add(box(w, seatH - legH - 0.1, d, main, 0, legH, 0, 0.04));                          // base frame
      add(box(w - 2 * arm + 0.02, h - legH, backD, main, 0, legH, -d / 2 + backD / 2, 0.06)); // backrest
      add(box(arm, h * 0.7 - legH, d, main, -w / 2 + arm / 2, legH, 0, 0.06));               // arms
      add(box(arm, h * 0.7 - legH, d, main, w / 2 - arm / 2, legH, 0, 0.06));
      const n = id === 'sofa-3' ? Math.max(2, Math.round((w - 2 * arm) / 0.65)) : 1;
      const cw = (w - 2 * arm) / n;
      const cushion = fabric(new THREE.Color(color).multiplyScalar(1.04));
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + arm + cw * (i + 0.5);
        add(box(cw - 0.015, 0.13, d - backD - 0.03, cushion, x, seatH - 0.11, backD / 2 + 0.01, 0.06));       // seat cushion
        add(box(cw - 0.03, h - seatH - 0.04, 0.16, cushion, x, seatH + 0.01, -d / 2 + backD + 0.06, 0.07));   // back cushion
      }
      break;
    }
    case 'sofa-l': {
      const main = fabric(color);
      const legH = 0.08, seatH = h * 0.5, back = 0.22, seatD = Math.min(0.95, d * 0.6);
      add(...legs(w, seatD, legH, 0.04, legMetal, 0.06).map((m) => { m.position.z += -d / 2 + seatD / 2; return m; }));
      add(box(w, seatH - legH, seatD, main, 0, legH, -d / 2 + seatD / 2, 0.05));
      add(box(seatD, seatH - legH, d - seatD + 0.02, main, w / 2 - seatD / 2, legH, seatD / 2 + 0.01, 0.05));
      add(box(w, h - legH, back, main, 0, legH, -d / 2 + back / 2, 0.06));
      add(box(back, h - legH, d, main, w / 2 - back / 2, legH, 0, 0.06));
      add(box(0.2, h * 0.68 - legH, seatD, main, -w / 2 + 0.1, legH, -d / 2 + seatD / 2, 0.06));
      const cushion = fabric(new THREE.Color(color).multiplyScalar(1.05));
      const n = Math.max(2, Math.round((w - 0.2 - back) / 0.7));
      const cw = (w - 0.2 - back) / n;
      for (let i = 0; i < n; i++) {
        add(box(cw - 0.02, h - seatH - 0.05, 0.16, cushion, -w / 2 + 0.2 + cw * (i + 0.5), seatH, -d / 2 + back + 0.07, 0.07));
      }
      break;
    }
    case 'chair': {
      const frame = surface(color);
      add(...legs(w, d, h * 0.53, 0.035, frame, 0.02, true));
      add(box(w, 0.045, d, frame, 0, h * 0.53, 0, 0.015));
      add(box(w - 0.04, 0.04, d - 0.06, fabric('#d9d2c5'), 0, h * 0.53 + 0.04, 0.01, 0.02));
      add(box(w, h * 0.34, 0.035, frame, 0, h * 0.64, -d / 2 + 0.03, 0.012));
      add(box(0.035, h * 0.47, 0.035, frame, -w / 2 + 0.035, h * 0.53, -d / 2 + 0.03), box(0.035, h * 0.47, 0.035, frame, w / 2 - 0.035, h * 0.53, -d / 2 + 0.03));
      break;
    }
    case 'stool': {
      const m = surface(color);
      add(cyl(w / 2, w / 2, 0.04, m, 0, h - 0.04, 0, 32));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        add(cyl(0.016, 0.014, h - 0.04, m, Math.cos(a) * w * 0.32, 0, Math.sin(a) * w * 0.32, 10));
      }
      add(cyl(w * 0.3, w * 0.3, 0.015, metal('#3a3a3a'), 0, h * 0.3, 0, 24));
      break;
    }
    case 'bench': {
      const m = surface(color);
      add(box(w, 0.05, d, m, 0, h - 0.05, 0, 0.01));
      add(...legs(w, d, h - 0.05, 0.045, m, 0.05));
      break;
    }
    case 'ottoman': {
      const m = fabric(color);
      if (Math.abs(w - d) < 0.1) add(place(new THREE.Mesh(roundedCylinder(w / 2, h), m), 0, 0, 0));
      else add(box(w, h, d, m, 0, 0, 0, 0.06));
      break;
    }
    case 'coffee-table':
    case 'dining-table':
    case 'desk': {
      const top = id === 'coffee-table' ? 0.04 : 0.035;
      const topMat = surface(color);
      add(box(w, top, d, topMat, 0, h - top, 0, 0.008));
      if (id === 'desk') {
        add(...legs(w, d, h - top, 0.04, legMetal, 0.04));
        add(box(0.42, h - top - 0.02, d - 0.08, topMat, w / 2 - 0.25, 0.02, 0, 0.004));
        for (let i = 0; i < 3; i++) add(box(0.12, 0.012, 0.015, legMetal, w / 2 - 0.25, h * (0.18 + 0.26 * i), d / 2 - 0.035));
      } else {
        add(...legs(w, d, h - top, id === 'coffee-table' ? 0.045 : 0.06, isWoody(color) ? topMat : darkWood, 0.06, id === 'coffee-table'));
        if (id === 'coffee-table') add(box(w - 0.14, 0.02, d - 0.14, topMat, 0, 0.12, 0));
      }
      break;
    }
    case 'round-table': {
      const m = surface(color);
      add(cyl(w / 2, w / 2, 0.04, m, 0, h - 0.04, 0, 64));
      add(cyl(0.05, 0.06, h - 0.06, darkWood, 0, 0.03, 0, 20));
      add(cyl(w * 0.24, w * 0.27, 0.03, darkWood, 0, 0, 0, 40));
      break;
    }
    case 'bed-double':
    case 'bed-single': {
      const frameH = 0.3, matt = 0.22;
      const frame = fabric(new THREE.Color(color).multiplyScalar(0.8));
      add(...legs(w, d, 0.08, 0.05, darkWood, 0.05, true));
      add(box(w, frameH - 0.08, d, frame, 0, 0.08, 0, 0.03));
      add(box(w - 0.06, matt, d - 0.08, matte('#f4f1ea', 0.95), 0, frameH, 0.02, 0.05));
      add(box(w + 0.04, h, 0.1, frame, 0, 0.08, -d / 2 + 0.05, 0.05));                     // upholstered headboard
      add(box(w - 0.02, 0.07, d * 0.62, fabric(color), 0, frameH + matt - 0.02, d * 0.17, 0.035)); // duvet
      const pillows = id === 'bed-double' ? 2 : 1;
      const pw = (w - 0.2) / pillows;
      for (let i = 0; i < pillows; i++) {
        add(box(pw - 0.05, 0.13, 0.36, fabric('#ffffff'), -w / 2 + 0.1 + pw * (i + 0.5), frameH + matt - 0.01, -d / 2 + 0.32, 0.06));
      }
      break;
    }
    case 'nightstand':
    case 'dresser': {
      const body = surface(color);
      const legH = 0.08;
      add(...legs(w, d, legH, 0.035, isWoody(color) ? body : darkWood, 0.03, true));
      add(box(w, h - legH, d, body, 0, legH, 0, 0.008));
      const rows = id === 'dresser' ? 3 : 2, cols = id === 'dresser' && w > 0.9 ? 2 : 1;
      const dh = (h - legH - 0.04) / rows, dw = (w - 0.04) / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = -w / 2 + 0.02 + dw * (c + 0.5), y = legH + 0.02 + dh * r;
          add(box(dw - 0.012, dh - 0.012, 0.012, body, x, y + 0.006, d / 2, 0.003));
          add(box(Math.min(0.14, dw * 0.35), 0.012, 0.018, metal('#b8a27a', 0.3), x, y + dh / 2 - 0.006, d / 2 + 0.012));
        }
      }
      break;
    }
    case 'wardrobe':
    case 'bookshelf':
    case 'tv-unit': {
      const body = surface(color);
      if (id === 'bookshelf') {
        const side = 0.025, shelves = Math.max(3, Math.round(h / 0.38));
        add(box(side, h, d, body, -w / 2 + side / 2, 0, 0), box(side, h, d, body, w / 2 - side / 2, 0, 0));
        add(box(w, side, d, body, 0, h - side, 0), box(w - 2 * side, h, 0.01, body, 0, 0, -d / 2 + 0.005));
        const r = rand(Math.round(w * 1000));
        const bookColors = ['#8c3b2f', '#2f4a5e', '#d8c8a8', '#4e6a4a', '#b38b4d', '#3b3b3b', '#c9b7a1'];
        for (let i = 0; i < shelves; i++) {
          const y = (h / shelves) * i;
          add(box(w - 2 * side, side, d - 0.01, body, 0, y, 0.005));
          if (i === shelves - 1) continue;
          let x = -w / 2 + side + 0.02;
          while (x < w / 2 - side - 0.12 && r() > 0.08) {
            const bw = 0.025 + r() * 0.03, bh = (h / shelves) * (0.55 + r() * 0.3);
            add(box(bw, bh, d * 0.75, matte(bookColors[Math.floor(r() * bookColors.length)], 0.8), x + bw / 2, y + side, 0.01));
            x += bw + 0.003;
            if (r() < 0.12) x += 0.1;
          }
        }
      } else {
        const legH = id === 'tv-unit' ? 0.1 : 0.04;
        add(...legs(w, d, legH, 0.035, id === 'tv-unit' ? legMetal : body, 0.04));
        add(box(w, h - legH, d, body, 0, legH, 0, 0.006));
        const doors = id === 'wardrobe' ? Math.max(2, Math.round(w / 0.5)) : 3;
        const dw = w / doors;
        for (let i = 0; i < doors; i++) {
          add(box(dw - 0.008, h - legH - 0.02, 0.01, body, -w / 2 + dw * (i + 0.5), legH + 0.01, d / 2 + 0.002, 0.002));
          const hx = -w / 2 + dw * (i + 0.5) + (i % 2 === 0 ? dw / 2 - 0.05 : -dw / 2 + 0.05);
          if (id === 'wardrobe') add(box(0.015, 0.35, 0.02, metal('#c0c0c0', 0.25), hx, h * 0.45, d / 2 + 0.015));
          else add(box(0.12, 0.012, 0.016, metal('#c0c0c0', 0.25), -w / 2 + dw * (i + 0.5), h - 0.06, d / 2 + 0.012));
        }
      }
      break;
    }
    case 'tv': {
      const glossy = new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: 0.12, metalness: 0.4 });
      const screenH = h * 0.88;
      add(box(w, screenH, 0.035, glossy, 0, h - screenH, 0));
      add(box(w - 0.02, screenH - 0.02, 0.002, new THREE.MeshStandardMaterial({ color: '#111823', roughness: 0.05, metalness: 0.1 }), 0, h - screenH + 0.01, 0.018));
      add(box(0.06, h - screenH, 0.04, glossy, 0, 0, 0), box(Math.min(0.4, w * 0.35), 0.012, Math.max(0.12, d * 0.8), glossy, 0, 0, 0));
      break;
    }
    case 'rug': {
      const m = new THREE.MeshPhysicalMaterial({
        color, roughness: 1, sheen: 1, sheenRoughness: 0.9, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.3),
        map: rugTexture(), bumpMap: weave(), bumpScale: 0.6,
      });
      add(box(w, Math.max(0.008, h), d, m, 0, 0, 0, 0.004));
      add(box(w * 0.86, Math.max(0.008, h) + 0.0015, d * 0.8, matte(new THREE.Color(color).multiplyScalar(0.82), 1), 0, 0, 0));
      add(box(w * 0.78, Math.max(0.008, h) + 0.002, d * 0.7, m, 0, 0, 0));
      g.children.forEach((c) => (c.castShadow = false));
      break;
    }
    case 'plant': {
      const potH = Math.min(0.4, h * 0.3);
      add(cyl(w * 0.3, w * 0.23, potH, matte('#d9cfc2', 0.55), 0, 0, 0, 32));
      add(cyl(w * 0.28, w * 0.28, 0.01, matte('#3b2c22', 1), 0, potH - 0.02, 0, 24));
      const leafMat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide });
      const leafGeo = leafGeometry();
      const r = rand(17);
      const n = 22;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r() * 0.5;
        const stemLen = (h - potH) * (0.45 + r() * 0.5);
        const tilt = 0.25 + r() * 0.75;
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        const s = w * (0.55 + r() * 0.45);
        leaf.scale.set(s, s, s);
        leaf.position.set(Math.cos(a) * Math.sin(tilt) * stemLen * 0.6, potH + Math.cos(tilt) * stemLen, Math.sin(a) * Math.sin(tilt) * stemLen * 0.6);
        leaf.rotation.set(0, -a + Math.PI / 2, 0);
        leaf.rotateX(-tilt - 0.4);
        leaf.castShadow = true;
        add(leaf);
      }
      break;
    }
    case 'floor-lamp': {
      add(cyl(0.15, 0.16, 0.025, legMetal, 0, 0, 0, 32));
      add(cyl(0.011, 0.011, h - 0.3, legMetal, 0, 0.02, 0, 10));
      add(lampShade(w * 0.36, w * 0.5, 0.32, color, h - 0.32));
      break;
    }
    case 'table-lamp': {
      const baseH = h * 0.55;
      add(place(new THREE.Mesh(new THREE.SphereGeometry(w * 0.32, 32, 20), matte('#cbbfae', 0.35)), 0, baseH * 0.45, 0));
      add(cyl(0.012, 0.012, baseH * 0.3, metal('#b8a27a', 0.3), 0, baseH * 0.75, 0, 8));
      add(lampShade(w * 0.36, w * 0.5, h - baseH, color, baseH));
      break;
    }
    case 'curtain': {
      const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, sheen: 1, sheenRoughness: 0.8, side: THREE.DoubleSide, sheenColor: new THREE.Color('#ffffff') });
      const geo = new THREE.PlaneGeometry(w, h - 0.05, Math.max(24, Math.round(w * 30)), 1);
      const pos = geo.attributes['position'] as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 26) * 0.035);
      geo.computeVertexNormals();
      add(place(new THREE.Mesh(geo, m), 0, (h - 0.05) / 2, 0));
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, w + 0.2, 12), metal('#2a2a2a'));
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, h - 0.025, 0.0);
      add(rod);
      break;
    }
    case 'picture-frame':
    case 'mirror': {
      const fw = Math.min(0.05, w * 0.08);
      const frame = id === 'mirror' ? metal(color, 0.35) : wood('#2f2620', 0.5);
      const fd = Math.max(0.02, Math.min(0.04, d));
      // The faces of the bars that look in at the pane are matt and dark. Shiny like the rest of the frame, the
      // hair-thin step around the pane caught the light and sparkled along the bottom edge as the view moved.
      const rebate = matte('#22201d', 1);
      const bar = (m: THREE.Mesh, inward: number) => { m.material = [0, 1, 2, 3, 4, 5].map((i) => (i === inward ? rebate : frame)); return m; };
      add(bar(box(w, fw, fd, frame, 0, 0, 0), 2), bar(box(w, fw, fd, frame, 0, h - fw, 0), 3));
      add(bar(box(fw, h - 2 * fw, fd, frame, -w / 2 + fw / 2, fw, 0), 0), bar(box(fw, h - 2 * fw, fd, frame, w / 2 - fw / 2, fw, 0), 1));
      const inner = id === 'mirror'
        ? new THREE.MeshStandardMaterial({ color: '#d5e0e4', metalness: 0.35, roughness: 0.12, envMapIntensity: 1.6, userData: { silver: true } })
        : new THREE.MeshStandardMaterial({ map: artTexture(color), roughness: 0.8 });
      // the pane sits just behind the front of the frame, its edges tucked under the bars
    add(box(w - fw, h - fw, 0.004, inner, 0, fw / 2, fd / 2 - 0.0035));
      break;
    }
    default:
      add(box(w, h, d, surface(color), 0, 0, 0, Math.min(0.03, w * 0.1, d * 0.1, h * 0.2)));
  }
  g.userData['baseSize'] = [...size];
  return g;
}

function roundedCylinder(r: number, h: number): THREE.BufferGeometry {
  const bevel = Math.min(0.05, h * 0.25, r * 0.3);
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - bevel + Math.cos(a) * bevel, bevel + Math.sin(a) * bevel));
  }
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - bevel + Math.cos(a) * bevel, h - bevel + Math.sin(a) * bevel));
  }
  pts.push(new THREE.Vector2(0, h));
  return new THREE.LatheGeometry(pts, 40);
}

let leafGeo: THREE.BufferGeometry | null = null;
/** Unit leaf blade pointing along +Y, slightly cupped. */
function leafGeometry(): THREE.BufferGeometry {
  if (leafGeo) return leafGeo;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.22, 0.35, 0, 0.8);
  shape.quadraticCurveTo(-0.22, 0.35, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 8);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.abs(pos.getX(i)) * 0.5);
  geo.computeVertexNormals();
  geo.scale(0.5, 0.5, 0.5);
  leafGeo = geo;
  return geo;
}
