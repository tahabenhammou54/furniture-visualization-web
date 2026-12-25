import * as THREE from 'three';
import { artwork, framed, television } from './procedural-furniture';
import {
  brass, cloth, darkWood, GAP, glass, glow, iron, isWoody, Kit, mat, mix, picture, printed, shade, shadeCloth, silver, steel, surface, tint, wood,
} from './furniture-kit';
import { around, blockGeometry, bowed, clamp, cordGeometry, latheGeometry, lerp, P3, rand, softGeometry, tapered, wrapped } from './furniture-shapes';
import { FurnitureId } from '../models/apartment.model';

/**
 * Decor and extra furniture for 3D Home Tour apartments: wall pieces, ceiling lights, small things that stand
 * on other pieces, and a few more floor pieces. Same rules as procedural-furniture.ts: put together in code, real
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

/** Appliances are enamelled or brushed steel, never wood. */
export const shell = (color: string) => mat(`shell:${color}`, () => {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(color).getHSL(hsl);
  return hsl.s < 0.12 && hsl.l > 0.2 && hsl.l < 0.9
    ? new THREE.MeshStandardMaterial({ color, metalness: 0.42, roughness: 0.36 })
    : new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.3, clearcoatRoughness: 0.3 });
});
const DARK_GLASS = tint('#141619', 'gloss');

/** A calm landscape in the piece's colour, for the wide canvas. */
const landscape = (color: string) => printed(`wide:${color}`, 1024, 576, (g) => {
  const base = new THREE.Color(color), tone = (l: number, s = 0) => `#${base.clone().offsetHSL(0, s, l).getHexString()}`, r = rand(color.length * 131 + color.charCodeAt(1) * 7);
  const sky = g.createLinearGradient(0, 0, 0, 576);
  sky.addColorStop(0, '#f3ede2'); sky.addColorStop(1, tone(0.22, -0.1));
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 576);
  g.fillStyle = '#f9f4e8'; g.beginPath(); g.arc(744, 184, 66, 0, Math.PI * 2); g.fill();
  for (let band = 0; band < 6; band++) {
    g.fillStyle = tone(0.16 - band * 0.07, -0.04 * band);
    g.beginPath(); g.moveTo(0, 576);
    const a = r() * 6, b = r() * 6, y0 = 236 + band * 54;
    for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y0 + Math.sin(x * 0.006 + a) * (34 - band * 3) + Math.sin(x * 0.017 + b) * 12 + (r() - 0.5) * 5);
    g.lineTo(1024, 576); g.closePath(); g.fill();
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '40,40,36'},0.045)`; g.fillRect(r() * 1024, r() * 576, 8 + r() * 26, 1.6); } // brush strokes
}, 0.85);

/** A clock face: minutes, hours and numerals. */
const clockFace = () => printed('clock', 512, 512, (g) => {
  g.fillStyle = '#f7f4ed'; g.fillRect(0, 0, 512, 512);
  g.translate(256, 256); g.fillStyle = g.strokeStyle = '#26221e'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 46px Georgia, serif';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2, big = i % 5 === 0;
    g.lineWidth = big ? 7 : 2.5; g.beginPath(); g.moveTo(Math.sin(a) * (big ? 212 : 220), -Math.cos(a) * (big ? 212 : 220)); g.lineTo(Math.sin(a) * 232, -Math.cos(a) * 232); g.stroke();
    if (big) g.fillText(String(i / 5 || 12), Math.sin(a) * 176, -Math.cos(a) * 176);
  }
}, 0.7);

/** What a laptop shows. */
const desktop = () => mat('desktop', () => {
  const map = picture('desktop', 512, 320, (g) => {
    const l = g.createLinearGradient(0, 0, 512, 320);
    l.addColorStop(0, '#27455c'); l.addColorStop(0.5, '#6d8a8d'); l.addColorStop(1, '#e3b48a');
    g.fillStyle = l; g.fillRect(0, 0, 512, 320);
    g.fillStyle = 'rgba(28,44,54,0.55)'; g.beginPath(); g.moveTo(0, 320); g.lineTo(0, 240); g.quadraticCurveTo(140, 150, 270, 236); g.quadraticCurveTo(390, 290, 512, 196); g.lineTo(512, 320); g.fill();
    g.fillStyle = 'rgba(20,24,28,0.45)'; g.fillRect(0, 0, 512, 13);
    g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillRect(96, 46, 236, 158); g.fillStyle = '#dfe3e6'; g.fillRect(96, 46, 236, 16);
    ['#e0685c', '#e5b04c', '#69b46b'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(106 + i * 11, 54, 3.4, 0, 7); g.fill(); });
    for (let i = 0; i < 9; i++) { g.fillStyle = i ? '#b9c0c5' : '#5c6b75'; g.fillRect(110, 76 + i * 13, i ? 120 + ((i * 53) % 84) : 90, i ? 4 : 7); }
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(166, 290, 180, 24);
    ['#4f8fd0', '#e0685c', '#69b46b', '#e5b04c', '#8c6fc0', '#dfe3e6'].forEach((c, i) => { g.fillStyle = c; g.fillRect(174 + i * 28, 294, 18, 16); });
  });
  return new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.45, roughness: 0.25 });
});

export function buildDecor(kind: FurnitureId, size: [number, number, number], color: string): THREE.Group | null {
  if (!DECOR.has(kind)) return null;
  const [w, h, d] = size, k = new Kit(color), R = Math.min(w, d) / 2, TAU = Math.PI * 2;

  switch (kind) {
    // ── Seating ──
    case 'office-chair': {
      const seat = Math.min(0.48, h * 0.48), m = cloth(color), black = tint('#232427', 'satin');
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.3, q = R * 0.88, x = Math.sin(a), z = Math.cos(a);
        k.rod([x * 0.02, 0.098, z * 0.02], [x * q, 0.07, z * q], 0.021, black, 0.013);
        k.rod([x * q, 0.075, z * q], [x * q, 0.045, z * q], 0.009, black);
        for (const s of [-1, 1]) { const cx = x * q + z * s * 0.013, cz = z * q - x * s * 0.013; k.rod([cx - z * 0.009, 0.028, cz + x * 0.009], [cx + z * 0.009, 0.028, cz - x * 0.009], 0.028, tint('#2c2d30')); } // twin wheels
      }
      k.cyl(0.036, 0.042, 0.05, black, 0, 0.075, 0, 0.006);
      k.cyl(0.026, 0.028, Math.max(0.06, (seat - 0.2) * 0.62), black, 0, 0.12, 0);
      k.cyl(0.0145, 0.0145, seat - 0.2, steel(), 0, 0.14, 0);
      k.block(0.17, 0.042, 0.2, black, 0, seat - 0.115, -0.01, 0.012);
      k.rod([0.08, seat - 0.095, 0.03], [w * 0.34, seat - 0.1, 0.05], 0.005, black); // the lever
      k.block(w * 0.7, 0.014, d * 0.66, black, 0, seat - 0.074, 0.03, 0.006);
      k.cushion(w * 0.8, 0.075, d * 0.78, m, 0, seat - 0.062, 0.03, { r: 0.028, crown: 0.22, wrinkle: 0.002 });
      // a back that curves round whoever sits in it, on a bent spine
      const bw = w * 0.72, y0 = seat + 0.11, bh = h - y0, zb = -d * 0.39;
      k.group(() => {
        k.put(bowed(softGeometry(bw, bh, 0.06, { r: 0.024, crown: 0.3, cut: 0.09 }), 0.05, bw / 2), m, 0, bh / 2, 0);
        k.put(bowed(blockGeometry(bw * 0.92, bh * 0.94, 0.02, 0.008, 6), 0.045, bw / 2), black, 0, bh / 2, -0.03);
        k.put(bowed(softGeometry(bw * 0.86, 0.13, 0.05, { r: 0.022, crown: 0.4 }), 0.04, bw / 2), m, 0, bh * 0.2, 0.016); // lumbar pad
      }, 0, y0, zb + 0.02, -0.1);
      k.tube([[0, seat - 0.09, -0.08], [0, seat - 0.08, -d * 0.36], [0, seat + 0.06, zb - 0.03], [0, y0 + bh * 0.42, zb - 0.052]], 0.016, black);
      for (const s of [-1, 1]) {
        k.tube([[s * w * 0.3, seat - 0.066, 0.02], [s * w * 0.44, seat - 0.05, 0.02], [s * w * 0.46, seat + 0.05, 0.01], [s * w * 0.46, seat + 0.185, 0]], 0.012, black);
        k.soft(0.07, 0.03, d * 0.4, black, s * w * 0.455, seat + 0.185, 0.02, { r: 0.012, crown: 0.2 });
      }
      break;
    }
    case 'bar-stool': {
      const seat = Math.min(0.76, h * 0.8), metal = iron(), m = cloth(color), back = h - seat, foot = seat * 0.35;
      const at = (i: number, y: number): P3 => { const q = R * (0.95 - (y / seat) * 0.36), a = (i / 4) * TAU + Math.PI / 4; return [Math.cos(a) * q, y, Math.sin(a) * q]; };
      for (let i = 0; i < 4; i++) { k.rod(at(i, 0.004), at(i, seat - 0.02), 0.009, metal, 0.0125); k.cyl(0.011, 0.012, 0.006, tint('#1b1b1c'), at(i, 0)[0], 0, at(i, 0)[2], 0, 10); }
      k.ring(R * (0.95 - (foot / seat) * 0.36), 0.0085, steel(), 0, foot, 0);
      k.cyl(R * 0.66, R * 0.6, 0.016, metal, 0, seat - 0.026, 0);
      const q = R * 0.88;
      k.turn([[0, seat - 0.012], [q * 0.94, seat - 0.012], [q, seat + 0.006], [q, seat + 0.03], [q * 0.97, seat + 0.046], [q * 0.86, seat + 0.057], [q * 0.5, seat + 0.062], [0, seat + 0.06]], m, 0, 0, 0, undefined, 0.9);
      k.ring(q * 0.985, 0.004, m, 0, seat + 0.036, 0);
      if (back > 0.1) {
        const pad = Math.min(0.17, back * 0.72), arc = q * 2.1;
        k.put(wrapped(softGeometry(arc, pad, 0.036, { r: 0.015, crown: 0.24, cut: 0.05 }), q), m, 0, h - pad / 2, 0);
        for (const a of [-0.55, 0.55]) k.tube([[Math.sin(a) * q * 0.66, seat - 0.016, -Math.cos(a) * q * 0.66], [Math.sin(a) * (q + 0.012), seat + 0.01, -Math.cos(a) * (q + 0.012)], [Math.sin(a) * (q + 0.022), h - pad * 0.45, -Math.cos(a) * (q + 0.022)]], 0.007, metal);
      }
      break;
    }
    case 'bean-bag': {
      // one sack in six panels: wide and slumped below, drawn up to a peak behind, dented where one sits
      const m = cloth(color), n = 6, prof = [[0.02, 0], [0.72, 0], [0.92, 0.05], [1, 0.17], [0.985, 0.32], [0.9, 0.47], [0.76, 0.62], [0.58, 0.76], [0.38, 0.88], [0.17, 0.96], [0.03, 0.985]];
      const at = (u: number, v: number, out = 0): P3 => {
        const t = v * (prof.length - 1), i = Math.min(prof.length - 2, Math.floor(t)), f = t - i, q = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * f, y = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * f, a = u * TAU;
        const seam = 1 - 0.05 * Math.pow(Math.abs(Math.cos((a * n) / 2)), 8) * Math.min(1, y * 6), dent = 1 - 0.22 * Math.max(0, Math.cos(a)) * Math.exp(-Math.pow((y - 0.6) / 0.2, 2));
        const crease = 1 + 0.018 * Math.sin(a * 5 + y * 17) * Math.sin(y * 21 + a * 2), rr = (q * seam * dent * crease) / 1.02 + out;
        return [Math.sin(a) * rr * (w / 2), y * h, Math.cos(a) * rr * (d / 2) * (1 - y * 0.12) - y * y * d * 0.17];
      };
      k.skin(48, 22, true, (u, v) => at(u, v), m);
      for (let i = 0; i < n; i++) k.tube([0.34, 0.46, 0.58, 0.7, 0.82, 0.94].map((v) => at((i + 0.5) / n, v, 0.002)), 0.0035, m);
      const tip = at(0, 1);
      k.tube([[tip[0] - 0.03, h - 0.022, tip[2] - 0.01], [tip[0] - 0.024, h + 0.006, tip[2] - 0.012], [tip[0] + 0.024, h + 0.006, tip[2] - 0.012], [tip[0] + 0.03, h - 0.022, tip[2] - 0.01]], 0.007, m);
      break;
    }

    // ── Tables and storage ──
    case 'side-table': {
      const m = surface(color), metal = iron();
      k.turn([[0, h - 0.03], [R * 0.9, h - 0.03], [R - 0.004, h - 0.024], [R, h - 0.018], [R, h - 0.003], [R - 0.003, h], [R - 0.009, h], [R - 0.012, h - 0.004], [0, h - 0.004]], m); // a rim keeps the glasses on
      k.cyl(R * 0.4, R * 0.34, 0.01, metal, 0, h - 0.04, 0);
      const b = R * 0.7;
      k.turn([[0, 0], [b, 0], [b, 0.008], [b * 0.94, 0.014], [b * 0.4, 0.024], [0.024, 0.038], [0.0135, 0.07], [0.0115, h * 0.5], [0.0135, h - 0.075], [0.03, h - 0.038]], metal, 0, 0, 0, undefined, 0.8);
      k.turn([[0.012, 0], [0.018, 0.005], [0.018, 0.014], [0.012, 0.019]], brass(), 0, h * 0.5, 0, 16);
      break;
    }
    case 'console-table': {
      const m = surface(color), metal = iron(), wd = isWoody(color), t = 0.022, x = w / 2 - 0.035, z = d / 2 - 0.025, legH = h - 0.03;
      k.boards(w, 0.03, d, m, 0, legH, 0, wd, 0.13);
      for (const i of [-1, 1]) {
        for (const j of [-1, 1]) k.block(t, legH, t, metal, i * x, 0, j * z);
        for (const y of [0.13, legH - t]) k.block(t, t, 2 * z, metal, i * x, y, 0);
      }
      for (const j of [-1, 1]) for (const y of [0.13, legH - t]) k.block(2 * x, t * 0.8, t * 0.8, metal, 0, y, j * z);
      k.boards(w - 0.1, 0.018, d - 0.02, m, 0, 0.13 + t, 0, wd, 0.13);
      for (const s of [-1, 1]) k.rod([s * x, 0.18, -z], [-s * x, legH - t, -z + s * 0.004], 0.005, metal); // crossed braces behind
      break;
    }
    case 'sideboard': {
      const legH = Math.min(0.17, h * 0.24), body = surface(color), metal = brass(), t = 0.02, H = h - legH, W = w - 2 * t, n = clamp(Math.round(w / 0.42), 2, 6), dw = W / n, z = d / 2 - 0.028, ih = H - 0.024 - 2 * t;
      k.legs(w, d, legH + 0.004, 0.019, isWoody(color) ? body : darkWood(), Math.min(0.11, w * 0.08), 0.03, metal);
      k.block(w, 0.024, d, body, 0, h - 0.024, 0, 0.006);
      k.carcass(w - 0.004, H - 0.024, d - 0.01, body, 0, legH, -0.004, t);
      const cane = printed('cane', 256, 256, (g) => {
        g.fillStyle = '#8d6f4c'; g.fillRect(0, 0, 256, 256);
        const c = 32; g.lineCap = 'butt';
        for (let i = 0; i <= 8; i++) { g.strokeStyle = '#e3c89d'; g.lineWidth = 9; g.beginPath(); g.moveTo(i * c, 0); g.lineTo(i * c, 256); g.moveTo(0, i * c); g.lineTo(256, i * c); g.stroke(); }
        for (let i = -8; i <= 16; i++) { g.strokeStyle = '#efd9b4'; g.lineWidth = 5; g.beginPath(); g.moveTo(i * c, 0); g.lineTo(i * c + 256, 256); g.moveTo(i * c, 0); g.lineTo(i * c - 256, 256); g.stroke(); }
      }, 0.75);
      const map = (cane as THREE.MeshStandardMaterial).map!;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + dw * (i + 0.5), y = legH + t + 0.003, fw = dw - 0.006, fh = ih - 0.006, outer = n > 2 && (i === 0 || i === n - 1);
        if (outer) {
          // woven cane in a frame
          const rail = 0.045, geo = new THREE.PlaneGeometry(fw - 2 * rail, fh - 2 * rail).toNonIndexed(), uv = geo.attributes['uv'] as THREE.BufferAttribute;
          for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * (fw - 2 * rail) / 0.1, uv.getY(j) * (fh - 2 * rail) / 0.1);
          k.frame(fw, fh, [[0, 0], [0, 0.0155], [0.0025, 0.018], [rail, 0.018], [rail + 0.003, 0.009]], body, x, y, z);
          k.put(geo, cane, x, y + fh / 2, z + 0.0105);
        } else k.front(fw, fh, body, x, y, z, !isWoody(color));
        k.knob(metal, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.026), y + fh * 0.56, z + 0.0185, 0.011);
      }
      break;
    }
    case 'shoe-rack': {
      const m = surface(color), rows = Math.max(2, Math.round(h / 0.3)), gap = (h - 0.05) / rows, r = rand(Math.round(w * 977));
      for (const s of [-1, 1]) {
        for (const z of [-1, 1]) k.block(0.028, h - 0.02, 0.028, m, s * (w / 2 - 0.016), 0, z * (d / 2 - 0.018));
        for (let i = 0; i < rows; i++) k.block(0.018, 0.026, d - 0.06, m, s * (w / 2 - 0.016), 0.05 + gap * i - 0.01, 0);
      }
      k.boards(w, 0.02, d, m, 0, h - 0.02, 0, isWoody(color), 0.11);
      const tones = ['#2e2c2a', '#8a5a3a', '#e8e4dc', '#4f6272', '#b8975a', '#7a3b34'], long = Math.min(0.27, d * 0.88), pair = long * 0.86;
      for (let i = 0; i < rows; i++) {
        const y = 0.05 + gap * i, n = 5, each = (d - 0.03) / n;
        for (let j = 0; j < n; j++) k.block(w - 0.04, 0.012, each - 0.018, m, 0, y, -d / 2 + 0.015 + each * (j + 0.5), 0.003);
        const fit = Math.max(1, Math.floor((w - 0.07) / pair));
        for (let j = 0; j < fit; j++) {
          if (r() < 0.16) continue;
          const c = tones[Math.floor(r() * tones.length)], x = (j - (fit - 1) / 2) * ((w - 0.07) / fit);
          for (const s of [-1, 1]) k.shoe(long, c, x + s * long * 0.2, y + 0.012, 0.004);
        }
      }
      break;
    }
    case 'coat-rack': {
      const m = surface(color), q = R * 0.94;
      k.turn([[0, 0.17], [0.024, 0.17], [0.028, 0.19], [0.028, 0.3], [0.02, 0.33], [0.0185, h * 0.5], [0.0165, h - 0.12], [0.022, h - 0.1], [0.022, h - 0.075], [0.013, h - 0.055], [0.013, h - 0.048], [0.024, h - 0.034], [0.024, h - 0.016], [0.012, h], [0, h]], m, 0, 0, 0, 16);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.5, x = Math.cos(a), z = Math.sin(a); k.tube([[x * 0.018, 0.28, z * 0.018], [x * q * 0.42, 0.21, z * q * 0.42], [x * q * 0.8, 0.075, z * q * 0.8], [x * q, 0.013, z * q]], 0.0125, m); }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU, y = h - 0.13 - (i % 2) * 0.17, x = Math.cos(a), z = Math.sin(a), e = R * 0.72;
        k.tube([[x * 0.012, y, z * 0.012], [x * e * 0.6, y - 0.012, z * e * 0.6], [x * e, y + 0.03, z * e], [x * e * 1.04, y + 0.075, z * e * 1.04]], 0.0085, m);
        k.ball(0.0135, m, x * e * 1.04, y + 0.082, z * e * 1.04);
      }
      // a felt hat and a scarf, or it is only a pole
      k.group(() => {
        k.turn([[0.155, 0], [0.16, 0.004], [0.1, 0.012], [0.09, 0.02], [0.086, 0.09], [0.07, 0.115], [0.03, 0.108], [0, 0.104]], tint('#6d5b48'), 0, 0, 0, 28, 0.8);
        k.turn([[0.0925, 0.016], [0.0915, 0.042]], tint('#2b2521'), 0, 0, 0, 28);
      }, Math.cos(0) * R * 0.5, h - 0.1, 0.02, 0.12, 0, -0.52);
      const a = TAU / 3, sx = Math.cos(a) * R * 0.52, sz = Math.sin(a) * R * 0.52, scarf = cloth('#a85a42', 'boucle');
      k.skin(12, 7, false, (u, v) => { const t = (u - 0.5) * 0.13 * (0.5 + v * 0.6); return [sx + t, h - 0.08 - v * 0.62, sz + 0.022 + Math.sin(u * 16 + v * 2) * 0.011]; }, scarf);
      k.skin(12, 7, false, (u, v) => { const t = (u - 0.5) * 0.13 * (0.5 + v * 0.6); return [sx + t + 0.012, h - 0.08 - v * 0.5, sz - 0.014 + Math.sin(u * 16 + v * 2 + 2) * 0.011]; }, scarf);
      break;
    }
    case 'crib': {
      const m = surface(color), post = 0.038, base = h * 0.38, rail = 0.034, x = w / 2 - post / 2, z = d / 2 - post / 2;
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        k.block(post, h - 0.03, post, m, i * x, 0.012, j * z, 0.006);
        k.turn([[0.012, 0], [0.012, 0.004], [0.019, 0.014], [0.016, 0.026], [0, 0.03]], m, i * x, h - 0.03, j * z, 14, 0.9);
        k.cyl(0.014, 0.014, 0.014, tint('#3a3836'), i * x, 0, j * z, 0.002, 10);
      }
      for (const s of [-1, 1]) for (const y of [base - 0.03, h - 0.05 - rail]) { k.block(0.022, rail, 2 * z - post, m, s * x, y, 0, 0.007); k.block(2 * x - post, rail, 0.022, m, 0, y, s * z, 0.007); }
      const y0 = base, y1 = h - 0.05 - rail, nz = Math.max(3, Math.round((d - 0.1) / 0.085)), nx = Math.max(3, Math.round((w - 0.1) / 0.085));
      for (const s of [-1, 1]) {
        for (let i = 1; i < nz; i++) k.rod([s * x, y0, -z + (2 * z * i) / nz], [s * x, y1, -z + (2 * z * i) / nz], 0.0075, m);
        for (let i = 1; i < nx; i++) k.rod([-x + (2 * x * i) / nx, y0, s * z], [-x + (2 * x * i) / nx, y1, s * z], 0.0075, m);
      }
      k.block(2 * x - 0.02, 0.02, 2 * z - 0.02, m, 0, base - 0.02, 0);
      k.cushion(w - 0.075, 0.1, d - 0.075, cloth('#f4f1ea', 'linen'), 0, base, 0, { r: 0.025, crown: 0.07 });
      const quilt = cloth('#c9d6cf', 'linen');
      k.soft(w - 0.085, 0.03, d * 0.36, quilt, 0, base + 0.09, d * 0.24, { r: 0.013, crown: 0.4, wrinkle: 0.004, cut: 0.08 });
      k.soft(w - 0.08, 0.026, 0.1, cloth('#f4f1ea', 'linen'), 0, base + 0.1, d * 0.09, { r: 0.012, crown: 0.4, wrinkle: 0.003 });
      // a soft toy: body, head, ears and paws
      const toy = tint('#b98d62'), tx = -w * 0.16, tz = -d * 0.28, ty = base + 0.1;
      k.ball(0.045, toy, tx, ty + 0.045, tz, 1, 1.1, 0.9); k.ball(0.034, toy, tx, ty + 0.115, tz + 0.004);
      for (const s of [-1, 1]) { k.ball(0.013, toy, tx + s * 0.026, ty + 0.142, tz); k.ball(0.018, toy, tx + s * 0.03, ty + 0.016, tz + 0.045, 0.9, 0.9, 1.3); k.ball(0.015, toy, tx + s * 0.05, ty + 0.06, tz + 0.02, 0.8, 1.4, 0.8); k.ball(0.0035, tint('#1c1917', 'gloss'), tx + s * 0.012, ty + 0.122, tz + 0.034); }
      k.ball(0.013, tint('#e4cfae'), tx, ty + 0.106, tz + 0.03);
      break;
    }

    // ── On the wall ──
    case 'art-wide':
      // the same rim as a picture frame, so an uploaded image sits in it the same way
      framed(k, w, h, d, wood('#4a3626'), landscape(color), 0, 0, Math.min(0.05, w * 0.08));
      break;
    case 'art-set': {
      // three frames in a row, the middle one taller
      const gap = 0.07, fw = (w - 2 * gap) / 3;
      for (let i = 0; i < 3; i++) {
        const fh = i === 1 ? h : h * 0.86;
        framed(k, fw, fh, d, wood('#4a3626'), artwork(color, (i + 1) % 3), -w / 2 + fw / 2 + i * (fw + gap), (h - fh) / 2, Math.min(0.03, fw * 0.08), true);
      }
      break;
    }
    case 'mirror-round': {
      const r = Math.min(w, h) / 2, t = Math.max(0.018, d * 0.8), f = t / 2, rim = Math.min(0.03, r * 0.1), m = brass(color);
      k.dial([[r * 0.96, -f], [r, -f + 0.002], [r, f], [r - 0.003, f + 0.004], [r - rim * 0.5, f + 0.006], [r - rim + 0.003, f + 0.005]], m, 0, r, 0, 64);
      k.dial([[r - rim + 0.003, f + 0.005], [r - rim, f + 0.002]], tint('#22201d'), 0, r, 0, 64);
      k.dial([[r - rim + 0.002, f + 0.0028], [0, f + 0.003]], silver(), 0, r, 0, 64);
      break;
    }
    case 'tv-wall': {
      const t = Math.min(0.045, Math.max(0.025, d));
      television(k, w, h, t, 0, 0.022);
      break;
    }
    case 'clock': {
      const r = Math.min(w, h) / 2, t = Math.max(0.03, d), f = t / 2, m = isWoody(color) ? wood(color) : iron();
      k.dial([[0, -f], [r * 0.94, -f], [r, -f + 0.004], [r, f - 0.008], [r * 0.985, f - 0.002], [r * 0.95, f], [r * 0.915, f - 0.002], [r * 0.9, f - 0.012]], m, 0, r, 0, 56);
      k.put(new THREE.CircleGeometry(r * 0.905, 48).toNonIndexed(), clockFace(), 0, r, f - 0.0115);
      const hand = (len: number, wide: number, a: number, z: number, c: string) => k.cut([[-wide / 2, -len * 0.18], [wide / 2, -len * 0.18], [wide * 0.36, len * 0.8], [0, len], [-wide * 0.36, len * 0.8]], 0.0016, tint(c, 'satin'), 0, r, z, 0, 0, -a);
      hand(r * 0.5, r * 0.075, Math.PI * 0.342, f - 0.0085, '#1f1c19'); hand(r * 0.74, r * 0.05, Math.PI * 0.1, f - 0.006, '#1f1c19'); hand(r * 0.78, r * 0.014, Math.PI * 1.2, f - 0.0035, '#b4452f');
      k.dial([[0, 0], [r * 0.045, 0], [r * 0.045, 0.002], [r * 0.02, 0.004], [0, 0.004]], brass(), 0, r, f - 0.0035, 14);
      break;
    }
    case 'wall-shelf': {
      const board = 0.026, y = 0.075, top = y + board, m = surface(color), metal = iron(), r = rand(Math.round(w * 613)), room = h - top;
      k.block(w, board, d, m, 0, y, 0, 0.004);
      for (const s of [-1, 1]) {
        const x = s * (w / 2 - Math.min(0.13, w * 0.15));
        k.block(0.024, 0.075, 0.005, metal, x, 0.001, -d / 2 + 0.003); k.block(0.024, 0.005, d * 0.82, metal, x, y - 0.0045, -d * 0.07);
        k.rod([x, 0.012, -d / 2 + 0.006], [x, y - 0.003, d * 0.24], 0.005, metal);
      }
      const deep = Math.min(0.17, d * 0.8), end = k.books(-w / 2 + 0.03, -w * 0.06, top, Math.min(0.24, room), deep, 0, r);
      k.book(0.024, Math.min(0.2, room * 0.86), deep * 0.9, '#2f4a5e', end + 0.043, top + 0.003, 0, 0.21);
      const q = Math.min(0.05, d * 0.24), px = w * 0.3, soil = k.pot(q, q * 1.65, '#d9cfc2', px, top, 0);
      for (let i = 0; i < 16; i++) { const len = Math.min(0.13, (h - soil) * 0.95) * (0.65 + r() * 0.35); k.leaf([px, soil - 0.004, 0], i * 2.4, 0.25 + r() * 1.05, len * 0.18, len * 0.82, 0.032, 0.8, i % 3 ? '#4f7a4a' : '#6f9a66', { rows: 5 }); }
      const cx = w * 0.1;
      k.turn([[0, 0], [0.022, 0], [0.03, 0.02], [0.034, 0.05], [0.026, 0.078], [0.014, 0.092], [0.017, 0.1], [0.013, 0.099], [0.01, 0.09]], tint('#8a5a44', 'satin'), cx, top, 0.01, 20, 0.9);
      break;
    }
    case 'curtain': {
      // two panels drawn to the sides of a window: pinched into pleats at the top, falling in deeper folds
      const m = cloth(color, 'linen'), metal = iron(), panel = Math.min(w * 0.3, 0.62), hh = h - 0.055, deep = Math.min(0.036, d * 0.34), folds = clamp(Math.round(panel / 0.082), 3, 8), y1 = h - 0.028;
      for (const s of [-1, 1]) {
        const cx = s * (w / 2 - panel / 2);
        k.skin(folds * 8, 9, false, (u, v) => {
          const low = 1 - v, x = (u - 0.5) * panel * (1 - 0.1 * v + 0.05 * low), a = u * folds * TAU + low * 0.7 * Math.sin(u * 5 + s);
          return [x, v * hh, Math.sin(a) * deep * (0.5 + 0.5 * Math.min(1, low * 3)) + Math.sin(u * 9 + low * 2.4 + s) * deep * 0.28 * low];
        }, m, cx);
        k.skin(folds * 8, 1, false, (u, v) => [(u - 0.5) * panel * 0.905, hh - 0.075 + v * 0.078, Math.sin(u * folds * TAU) * deep * 0.52 + 0.0035], m, cx); // the heading tape
        for (let i = 0; i < folds; i++) {
          const x = cx + ((i + 0.25) / folds - 0.5) * panel * 0.9;
          k.ring(0.018, 0.0022, metal, x, y1 - 0.004, 0, 0, 0).rotation.set(0, 0, Math.PI / 2);
        }
      }
      k.rod([-w / 2 - 0.05, y1, 0], [w / 2 + 0.05, y1, 0], 0.0115, metal);
      for (const s of [-1, 1]) {
        k.put(latheGeometry([[0.0115, 0], [0.017, 0.004], [0.017, 0.01], [0.01, 0.015], [0.021, 0.03], [0.02, 0.042], [0.008, 0.054], [0, 0.055]], 14, 0.9), metal, s * (w / 2 + 0.035), y1, 0, 0, 0, -s * Math.PI / 2);
        k.block(0.02, 0.05, 0.005, metal, s * (w / 2 - 0.012), y1 - 0.025, -d / 2 + 0.003); k.rod([s * (w / 2 - 0.012), y1, -d / 2 + 0.004], [s * (w / 2 - 0.012), y1, 0], 0.006, metal);
      }
      break;
    }
    case 'wall-lamp': {
      const m = brass(), r = w * 0.5, sh = h * 0.56, y = h - sh, z = Math.max(0, d / 2 - r), zb = -d / 2;
      k.dial([[0, 0], [w * 0.29, 0], [w * 0.29, 0.007], [w * 0.25, 0.012], [w * 0.1, 0.017], [0, 0.018]], m, 0, h * 0.26, zb, 28);
      k.tube([[0, h * 0.26, zb + 0.014], [0, h * 0.25, zb + 0.05], [0, h * 0.2, z - 0.02], [0, h * 0.24, z], [0, y + sh * 0.18, z]], 0.0055, m);
      k.turn([[0.006, 0], [0.024, 0.006], [0.026, 0.012], [0.014, 0.016], [0.013, sh * 0.34], [0, sh * 0.34]], m, 0, y + sh * 0.06, z, 16);
      k.bulb(Math.min(0.022, r * 0.3), 0, y + sh * 0.55, z);
      k.shade(r * 0.66, r * 0.98, sh, color, 0, y, z, 0.65);
      break;
    }
    case 'air-conditioner': {
      // the casing is one section pushed along its length, its front rolling under towards the outlet
      const m = shell(color), f = d / 2, line = [[-f, 0.03], [-f, h - 0.012], [-f + 0.012, h], [f - 0.05, h], [f - 0.02, h - 0.008], [f - 0.004, h - 0.03], [f, h - 0.07], [f, h * 0.34], [f - 0.012, h * 0.2], [f - 0.05, h * 0.07], [f - 0.09, 0.012], [f - 0.11, 0.004], [-f + 0.02, 0.012]];
      k.cut(line.map(([z, y]) => [-z, y]), w, m, 0, 0, 0, 0, Math.PI / 2);
      k.bit(w - 0.05, 0.003, 0.0014, GAP, 0, h * 0.36, f + 0.0002);
      for (let i = 0; i < 9; i++) k.bit(w - 0.1, 0.003, 0.007, tint('#7e8387'), 0, h - 0.0005, -f + 0.035 + i * ((d - 0.1) / 9)); // the grille on top
      k.put(blockGeometry(w - 0.09, 0.052, 0.006, 0.002), tint('#2b2e31'), 0, h * 0.105, f - 0.05, 0.86);
      k.put(blockGeometry(w - 0.1, 0.046, 0.007, 0.003), m, 0, h * 0.12, f - 0.028, 0.62); // the flap stands open a little
      for (let i = 0; i < 12; i++) k.bit(0.002, 0.03, 0.02, tint('#4a4e52'), (i / 11 - 0.5) * (w - 0.16), h * 0.055, f - 0.05);
      k.bit(0.052, 0.018, 0.001, tint('#dfe4e6', 'gloss'), w / 2 - 0.075, h * 0.56, f + 0.0002);
      k.bit(0.012, 0.0055, 0.0016, tint('#6fc28a', 'gloss'), w / 2 - 0.085, h * 0.578, f + 0.0004); k.bit(0.016, 0.0055, 0.0016, tint('#59626a', 'gloss'), w / 2 - 0.066, h * 0.578, f + 0.0004);
      k.bit(0.05, 0.005, 0.001, tint('#9aa0a4', 'satin'), -w / 2 + 0.07, h * 0.46, f + 0.0002);
      for (const s of [-1, 1]) k.bit(0.0024, h * 0.62, 0.001, tint('#b4b8ba'), s * (w / 2 - 0.03), h * 0.36, f + 0.0002);
      break;
    }
    case 'radiator': {
      const m = shell(color), n = Math.max(4, Math.round((w - 0.06) / 0.06)), sw = (w - 0.06) / n, t = Math.min(d * 0.86, 0.09), legH = Math.min(0.05, h * 0.09);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + sw * (i + 0.5);
        for (const s of [-1, 1]) k.put(latheGeometry([[Math.min(sw * 0.36, t * 0.2), 0], [Math.min(sw * 0.36, t * 0.2), h - legH - 0.06]], 10), m, x, legH + 0.03, s * t * 0.29);
        for (const y of [legH, h - 0.06]) k.block(sw * 0.94, 0.06, t, m, x, y, 0, 0.0079);
      }
      for (const x of [-w / 2 + sw * 1.5, w / 2 - 0.06 - sw * 1.5]) k.block(0.022, legH + 0.02, t * 0.7, m, x, 0, 0, 0.004);
      const metal = steel(), x = w / 2 - 0.06;
      k.rod([x - 0.01, legH + 0.03, 0], [x + 0.03, legH + 0.03, 0], 0.009, metal);
      k.rod([x + 0.028, 0, 0], [x + 0.028, legH + 0.05, 0], 0.007, metal);
      k.turn([[0, 0], [0.013, 0], [0.018, 0.006], [0.0185, 0.045], [0.014, 0.052], [0, 0.053]], tint('#f1f1ee', 'satin'), x + 0.028, legH + 0.05, 0, 18); // the thermostat
      for (let i = 0; i < 3; i++) k.ring(0.0187, 0.0011, tint('#9ea2a4'), x + 0.028, legH + 0.064 + i * 0.009, 0);
      k.dial([[0, 0], [0.009, 0], [0.009, 0.006], [0, 0.007]], metal, -w / 2 + sw * 0.5, h - 0.03, t / 2 - 0.002, 10);
      break;
    }
    case 'towel-rail': {
      const m = steel(), z = -d / 2 + Math.min(0.05, d * 0.5), n = Math.max(4, Math.round(h / 0.12)), step = (h - 0.09) / (n - 1), x = w / 2 - 0.012;
      for (const s of [-1, 1]) {
        k.rod([s * x, 0.006, z], [s * x, h - 0.006, z], 0.012, m); for (const y of [0, h - 0.009]) k.cyl(0.0135, 0.0135, 0.009, m, s * x, y, z);
        for (const y of [h * 0.14, h * 0.86]) { k.rod([s * x, y, z], [s * x, y, -d / 2 + 0.003], 0.007, m); k.dial([[0, 0], [0.017, 0], [0.017, 0.004], [0, 0.005]], m, s * x, y, -d / 2, 16); }
      }
      const bow = Math.min(0.03, d * 0.28);
      for (let i = 0; i < n; i++) { const y = 0.045 + step * i; k.tube([[-x, y, z], [-x * 0.5, y, z + bow * 0.8], [x * 0.5, y, z + bow * 0.8], [x, y, z]], 0.0085, m); }
      // a towel folded over a rung: it hangs longer in front, with a woven band and a hem
      const towel = cloth(color, 'boucle'), ty = 0.045 + step * Math.max(2, n - 2), tw = w * 0.6, zt = z + bow * 0.95, long = Math.min(h * 0.46, ty - 0.02), rr = 0.0165;
      const drape = (x0: number, wide: number, front: number, back: number, off: number) => k.skin(10, 14, false, (u, v) => {
        const total = front + back + Math.PI * (rr + off), s = v * total, x1 = (u - 0.5) * wide, fold = Math.sin(u * 11 + 1) * 0.0035, q = rr + off;
        if (s < front) return [x0 + x1, ty - front + s, zt + q + fold * (1 - s / front) + 0.002];
        if (s < front + Math.PI * q) { const a = (s - front) / q; return [x0 + x1, ty + Math.sin(a) * q, zt + Math.cos(a) * q]; }
        return [x0 + x1, ty - (s - front - Math.PI * q), zt - q];
      }, towel);
      drape(-w * 0.06, tw, long, long * 0.78, 0); drape(-w * 0.06, tw * 0.985, long * 0.97, long * 0.72, 0.006);
      for (const y of [0.05, 0.075]) k.bit(tw * 0.985, 0.007, 0.002, tint(shade(color, 0.72)), -w * 0.06, ty - long + y, zt + rr + 0.0125);
      break;
    }

    // ── From the ceiling: the box's top is the ceiling ──
    case 'pendant-lamp': {
      const sh = Math.min(0.3, h * 0.36), m = brass();
      k.turn([[0, h - 0.03], [0.03, h - 0.03], [0.055, h - 0.02], [0.06, h - 0.008], [0.06, h], [0, h]], m, 0, 0, 0, 28);
      k.rod([0, sh + 0.05, 0], [0, h - 0.02, 0], 0.0028, tint('#2a2826'));
      k.turn([[R * 0.3, sh - 0.004], [R * 0.3, sh + 0.004], [0.026, sh + 0.012], [0.018, sh + 0.02], [0.018, sh + 0.06], [0.01, sh + 0.07], [0.004, sh + 0.075]], m, 0, 0, 0, 24);
      const line = [[R - 0.002, 0.004], [R * 0.965, sh * 0.2], [R * 0.88, sh * 0.45], [R * 0.72, sh * 0.7], [R * 0.5, sh * 0.89], [R * 0.3, sh]];
      k.put(latheGeometry(line, 48, 1.2), shadeCloth(color, 0.55));
      k.ring(R - 0.003, 0.0045, m, 0, 0.0045, 0);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.tube(line.map(([r, y]) => [Math.cos(a) * (r + 0.001), y, Math.sin(a) * (r + 0.001)] as P3), 0.0014, tint(mix(color, '#a98b5e', 0.4))); } // the ribs the cloth is stretched over
      k.rod([0, sh * 0.62, 0], [0, sh, 0], 0.014, m); k.bulb(0.036, 0, sh * 0.42, 0);
      break;
    }
    case 'chandelier': {
      const m = brass(color), n = w > 0.95 ? 8 : 6, y0 = h * 0.14, ring = R * 0.86, cup = y0 + h * 0.13;
      k.turn([[0, h - 0.035], [0.02, h - 0.035], [0.05, h - 0.022], [0.062, h - 0.008], [0.062, h], [0, h]], m, 0, 0, 0, 28);
      const chain = h * 0.62, links = Math.max(3, Math.round((h - 0.035 - chain) / 0.026));
      for (let i = 0; i < links; i++) { const link = Array.from({ length: 10 }, (_, j) => [Math.cos((j / 10) * TAU) * 0.0085, Math.sin((j / 10) * TAU) * 0.0165, 0] as P3); k.put(cordGeometry(link, 0.0022, [0, 0, 1], 5), m, 0, h - 0.035 - ((h - 0.035 - chain) / links) * (i + 0.5), 0, 0, (i % 2) * Math.PI / 2, 0); }
      k.turn([[0, 0.02], [0.012, 0.026], [0.018, 0.045], [0.008, 0.062], [0.012, 0.074], [0.034, h * 0.16], [0.04, h * 0.2], [0.028, h * 0.26], [0.013, h * 0.3], [0.013, h * 0.38], [0.026, h * 0.41], [0.024, h * 0.45], [0.01, h * 0.49], [0.009, h * 0.57], [0.018, h * 0.59], [0.006, chain]], m, 0, 0, 0, 20, 0.9);
      const drop = (x: number, y: number, z: number, s: number) => { const c = new THREE.OctahedronGeometry(s, 0) as THREE.BufferGeometry; c.scale(0.62, 1.35, 0.62); k.put(c, tint('#eef3f4', 'gloss'), x, y, z); };
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a), p = (q: number, y: number): P3 => [c * q, y, s * q];
        k.tube([p(0.024, h * 0.21), p(ring * 0.32, y0 + 0.002), p(ring * 0.72, y0 - 0.006), p(ring * 0.98, y0 + h * 0.06), p(ring, cup)], 0.006, m);
        k.tube([p(0.014, h * 0.4), p(ring * 0.2, h * 0.47), p(ring * 0.42, h * 0.4), p(ring * 0.5, h * 0.3)], 0.0035, m);
        k.turn([[0.005, 0], [0.03, 0.006], [0.034, 0.013], [0.012, 0.011], [0.0125, 0.024]], m, c * ring, cup, s * ring, 18, 0.9);
        k.cyl(0.0095, 0.0095, 0.07, tint('#f5f1e6'), c * ring, cup + 0.015, s * ring, 0.001, 10);
        k.put(latheGeometry([[0.005, 0], [0.012, 0.012], [0.0135, 0.022], [0.009, 0.038], [0.003, 0.052], [0, 0.055]], 10, 1.2), glow('#fff3dc', 1.7), c * ring, cup + 0.085, s * ring).userData['noShadow'] = true;
        drop(c * ring, cup - 0.026, s * ring, 0.018); drop(c * ring * 0.5, h * 0.3 - 0.02, s * ring * 0.5, 0.016);
        const b = a + Math.PI / n, bead = 5;
        for (let j = 0; j <= bead; j++) { const t = j / bead, ang = a + (t * TAU) / n, q = ring * (1 - 0.1 * Math.sin(t * Math.PI)); drop(Math.cos(ang) * q, cup + 0.002 - Math.sin(t * Math.PI) * 0.05, Math.sin(ang) * q, 0.0095); } // strings of beads from arm to arm
        drop(Math.cos(b) * ring * 0.9, cup - 0.066, Math.sin(b) * ring * 0.9, 0.015);
      }
      drop(0, 0.012, 0, 0.022);
      break;
    }
    case 'ceiling-light': {
      const m = brass(), bowl = h - 0.028;
      k.turn([[0, h - 0.03], [R * 0.96, h - 0.03], [R, h - 0.024], [R, h - 0.006], [R * 0.96, h], [0, h]], m);
      const line = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * (Math.PI / 2); return [Math.sin(a) * R * 0.93, bowl - Math.cos(a) * (bowl - 0.008)]; });
      k.put(latheGeometry(line, 48, 1.2), glow(color, 0.75));
      k.ring(R * 0.935, 0.004, m, 0, h - 0.031, 0);
      k.turn([[0, 0], [0.005, 0.001], [0.008, 0.006], [0.004, 0.01], [0.014, 0.013], [0.012, 0.018]], m, 0, 0, 0, 14, 0.9);
      break;
    }
    case 'ceiling-fan': {
      const metal = iron(), m = surface(color), y = Math.max(0.085, h * 0.36), n = 5, long = R - 0.13;
      k.turn([[0, h - 0.055], [0.022, h - 0.055], [0.052, h - 0.036], [0.064, h - 0.01], [0.064, h], [0, h]], metal, 0, 0, 0, 28);
      k.rod([0, y + 0.075, 0], [0, h - 0.045, 0], 0.011, metal);
      k.turn([[0.05, y - 0.045], [0.09, y - 0.035], [0.105, y - 0.012], [0.105, y + 0.028], [0.09, y + 0.054], [0.05, y + 0.07], [0.02, y + 0.09], [0.011, y + 0.095]], metal, 0, 0, 0, 32, 0.8);
      k.ring(0.1055, 0.0024, brass(), 0, y + 0.008, 0);
      for (let i = 0; i < n; i++) k.group(() => {
        k.cut([[0, -0.05], [0.03, -0.058], [long * 0.55, -0.072], [long * 0.92, -0.068], [long * 0.985, -0.05], [long, -0.02], [long, 0.02], [long * 0.985, 0.05], [long * 0.92, 0.068], [long * 0.55, 0.072], [0.03, 0.058], [0, 0.05]], 0.008, m, 0.13, 0, 0, -Math.PI / 2 + 0.2);
        k.cut([[-0.05, -0.014], [0.02, -0.018], [0.05, -0.042], [0.08, -0.036], [0.092, 0], [0.08, 0.036], [0.05, 0.042], [0.02, 0.018], [-0.05, 0.014]], 0.004, metal, 0.12, -0.007, 0, -Math.PI / 2 + 0.2); // the iron that holds the blade
        for (const z of [-0.022, 0.022]) k.ball(0.0045, brass(), 0.182, -0.01 + z * 0.2, z);
      }, 0, y + 0.004, 0, 0, (i / n) * TAU + 0.3);
      k.turn([[0.066, y - 0.05], [0.072, y - 0.044], [0.05, y - 0.036]], brass(), 0, 0, 0, 28);
      k.put(latheGeometry([[0, 0], [0.024, 0.004], [0.046, 0.016], [0.061, 0.034], [0.067, Math.max(0.036, y - 0.046)]], 28, 1.2), glow('#fff3dc', 0.95)).userData['noShadow'] = true;
      break;
    }

    // ── Decor ──
    case 'rug-round': {
      // one braid wound round and round, with darker turns towards the edge
      const t = Math.max(0.008, h), n = clamp(Math.round(R / 0.045), 8, 26), each = R / n, main = cloth(color), dark = cloth(shade(color, 0.7)), pale = cloth(mix(color, '#f6efe2', 0.45));
      for (let i = 0; i < n; i++) {
        const a = i * each, m = i === n - 1 || i === n - 6 ? dark : i === n - 3 || i === n - 4 ? pale : i % 5 === 4 && i < n - 7 ? pale : main;
        k.put(latheGeometry([[a + each, t * 0.35], [a + each * 0.72, t], [a + each * 0.28, t], [a, t * 0.35]], 48, 1.4), m);
      }
      k.cyl(R, R, t * 0.4, main, 0, 0, 0, 0, 56);
      k.g.children.forEach((c) => (c.userData['noShadow'] = true));
      break;
    }
    case 'plant-small': {
      const r = rand(41), potR = R * 0.58, potH = Math.min(h * 0.4, potR * 1.9), soil = k.pot(potR, potH, '#e0d6c8'), n = 26, room = h - soil;
      for (let i = 0; i < n; i++) {
        const up = i / n, el = 0.12 + up * 1.2 + r() * 0.15, len = Math.min(R * 1.05 / Math.max(0.45, Math.cos(el)), room * 1.02 / Math.max(0.5, Math.sin(el))) * (0.78 + r() * 0.2);
        k.leaf([0, soil - 0.004, 0], i * 2.4 + r() * 0.4, el, len * 0.42, len * 0.76, len * 0.3, 0.8 + r() * 0.5, mix(color, i % 3 ? '#23452b' : '#a5c795', i % 3 ? r() * 0.3 : 0.3), { rows: 6 }, (r() - 0.5) * 0.6);
      }
      break;
    }
    case 'tree-plant': {
      // a fiddle-leaf fig: bent trunks out of a basket pot, large leaves all the way round the crown
      const r = rand(7), potR = Math.min(R * 0.52, h * 0.12), potH = clamp(h * 0.19, 0.12, 0.38), soil = k.pot(potR, potH, '#e3dccf'), bark = wood('#7b6248', 0.8);
      const trunks: P3[][] = [
        [[0.01, soil - 0.02, 0], [0.035, h * 0.36, 0.02], [0, h * 0.56, 0.01], [-0.03, h * 0.76, -0.02], [-0.01, h * 0.93, 0]],
        [[-0.02, soil - 0.02, 0.01], [-0.06, h * 0.34, -0.03], [-R * 0.28, h * 0.5, -R * 0.18], [-R * 0.54, h * 0.7, -R * 0.34]],
        [[0.035, h * 0.37, 0.02], [R * 0.28, h * 0.5, R * 0.2], [R * 0.5, h * 0.64, R * 0.36], [R * 0.56, h * 0.78, R * 0.38]],
      ];
      trunks.forEach((t, i) => {
        k.tube(t, Math.min(0.018, R * 0.045) * (i ? 0.72 : 1), bark);
        const curve = new THREE.CatmullRomCurve3(t.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), n = i ? 17 : 26;
        for (let j = 0; j < n; j++) {
          const v = 0.42 + 0.58 * (j / (n - 1)), p = curve.getPointAt(v), az = j * 2.4 + i, tip = j / (n - 1), el = -0.1 + tip * 1.15 + (r() - 0.5) * 0.3;
          let len = Math.min(0.34, R * 0.74) * (0.8 + r() * 0.3) * (1 - tip * 0.18);
          len = Math.min(len, Math.max(0.09, R * 1.15 - Math.hypot(p.x, p.z) * Math.max(0, Math.cos(az - Math.atan2(p.z, p.x)))), Math.max(0.09, (h * 1.0 - p.y) / Math.max(0.35, Math.sin(Math.max(0.1, el)) * 0.9)));
          k.leaf([p.x, p.y, p.z], az, el, len * 0.16, len, len * 0.58, 0.55 + r() * 0.6, mix(color, j % 4 === 0 ? '#9dc08b' : '#1f3f28', j % 4 === 0 ? 0.3 : 0.1 + r() * 0.25), { rows: 7, belly: 1.35 }, (r() - 0.5) * 0.5);
        }
      });
      break;
    }
    case 'vase': {
      const vh = h * 0.56, q = R * 0.84, r = rand(5), m = tint(color, 'gloss');
      // thrown on a wheel: one flowing line from foot to lip
      const side = new THREE.SplineCurve([[0.6, 0.012], [0.92, 0.24], [1, 0.42], [0.87, 0.6], [0.56, 0.78], [0.4, 0.89], [0.54, 1]].map(([a, b]) => new THREE.Vector2(a * q, b * vh))).getPoints(20).map((p) => [p.x, p.y]);
      const at = (y: number) => { const i = Math.max(1, side.findIndex((p) => p[1] >= y)), [a, b] = [side[i - 1], side[i]]; return lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1])); };
      k.turn([[0, 0], [q * 0.56, 0], ...side, [q * 0.47, vh * 0.995], [q * 0.34, vh * 0.93], [q * 0.34, vh * 0.8]], m, 0, 0, 0, 32, 0.9);
      for (const y of [0.62, 0.66]) k.ring(at(vh * y), 0.0014, tint(shade(color, 0.7), 'satin'), 0, vh * y, 0);
      const petals = ['#e9dcc0', '#d9a79a', '#f4efe6', '#d18f7c'];
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + 0.4, lean = i === 0 ? 0.01 : R * (0.7 + r() * 0.65), top: P3 = [Math.cos(a) * lean, h - 0.016 - (i === 0 ? 0 : r() * h * 0.13), Math.sin(a) * lean], size = Math.min(0.03, h * 0.07) * (0.85 + r() * 0.3), c = petals[i % 4];
        k.tube([[0, vh * 0.6, 0], [top[0] * 0.24, vh * 1.06, top[2] * 0.24], [top[0] * 0.8, top[1] - h * 0.1, top[2] * 0.8], top], 0.0018, tint('#6a7f52', 'leaf'));
        k.leaf([top[0] * 0.5, vh + (top[1] - vh) * 0.5, top[2] * 0.5], a + 1.2, 0.6, 0, size * 2.2, size * 0.8, 0.8, '#6f8a58', { rows: 5 });
        for (let ring = 0; ring < 2; ring++) for (let j = 0; j < 6; j++) k.leaf([top[0], top[1] - size * 0.2, top[2]], (j / 6) * TAU + ring * 0.52 + i, ring ? 1.05 : 0.45, 0, size * (ring ? 0.9 : 1.15), size * 0.8, ring ? -0.8 : -0.5, ring ? mix(c, '#ffffff', 0.25) : c, { rows: 4 });
        k.ball(size * 0.26, tint('#c99a45'), top[0], top[1] + size * 0.12, top[2]);
      }
      break;
    }
    case 'books':
      k.pile(w, d, h, clamp(Math.round(h / 0.032), 2, 9), 0, 0, 0, rand(29), color);
      break;
    case 'candles': {
      const r = Math.min(0.032, w * 0.17), tray = brass();
      k.loft([{ w: w * 0.94, d: d * 0.94, r: d * 0.42, y: 0 }, { w, d, r: d * 0.45, y: 0.012 }, { w: w - 0.006, d: d - 0.006, r: d * 0.44, y: 0.012 }, { w: w * 0.92, d: d * 0.92, r: d * 0.4, y: 0.004 }], tray);
      [[-w * 0.27, h * 0.76, -d * 0.04], [w * 0.03, h * 0.52, d * 0.13], [w * 0.29, h * 0.33, -d * 0.05]].forEach(([x, ch, z], i) => {
        const wax = tint(i === 1 ? mix(color, '#d9c4a4', 0.35) : color, 'satin');
        k.turn([[0, 0.005], [r * 1.08, 0.005], [r, 0.012], [r, ch - 0.002], [r * 0.94, ch + 0.002], [r * 0.86, ch], [r * 0.7, ch - 0.005], [0, ch - 0.007]], wax, x, 0, z, 22); // melted hollow at the top
        for (let j = 0; j < 3; j++) { const a = j * 2.2 + i, len = 0.012 + ((j * 7 + i * 5) % 4) * 0.006; k.ball(0.0038, wax, x + Math.cos(a) * r, ch - len, z + Math.sin(a) * r, 1, len / 0.005, 1); } // and what ran down
        k.rod([x, ch - 0.008, z], [x + 0.001, ch + 0.005, z], 0.0011, tint('#2a2420'));
        k.put(latheGeometry([[0, 0], [0.0045, 0.005], [0.0058, 0.012], [0.0036, 0.022], [0.001, 0.031], [0, 0.032]], 8, 1.2), glow('#ffd28a', 2.2), x, ch + 0.003, z).userData['noShadow'] = true;
      });
      break;
    }
    case 'floor-mirror':
      // leans back against the wall. The leaning group has to be the first child: the engine hangs the live reflection in it
      k.group(() => {
        framed(k, w, h, 0.03, isWoody(color) ? wood(color) : iron(), silver(), 0, 0, 0.03);
        k.bit(w * 0.92, h * 0.96, 0.004, tint('#5b4a3a'), 0, h * 0.02, -0.0125);
        for (const y of [h * 0.12, h * 0.8]) k.block(w * 0.94, 0.04, 0.012, tint('#6b5846'), 0, y, -0.019);
      }, 0, 0.004, d * 0.25, -0.1); // set forward: tilted, the back of its foot would dip through the floor and flicker there
      break;
    case 'fireplace': {
      const m = surface(color), openW = w * 0.52, openH = h * 0.58, hearth = 0.03, z = d / 2 - 0.03, side = (w - 0.08 - openW) / 2, D = d - 0.06, top = h - 0.045, stone = tint('#3d3b39');
      k.block(w + 0.08, hearth, d + 0.18, stone, 0, 0, 0.08, 0.006);
      for (const s of [-1, 1]) {
        const x = s * (openW / 2 + side / 2);
        k.block(side, top - hearth - 0.12, D, m, x, hearth, 0);
        k.block(side + 0.018, 0.085, D + 0.02, m, x, hearth, 0.002, 0.006); // plinth block
        k.panel(side * 0.72, openH - 0.14, [[0, 0], [0, 0.006], [0.01, 0.011], [0.018, 0.004], [0.022, 0.003]], m, x, hearth + 0.115, z - 0.0005);
        k.block(side + 0.014, 0.03, D + 0.018, m, x, openH + hearth - 0.005, 0.002, 0.008);
      }
      k.block(w - 0.08, top - openH - hearth, D - 0.002, m, 0, openH + hearth, 0);
      k.panel(openW * 0.92, (top - openH - hearth) * 0.52, [[0, 0], [0, 0.006], [0.009, 0.011], [0.016, 0.004], [0.02, 0.003]], m, 0, openH + hearth + (top - openH - hearth) * 0.17, z - 0.0015);
      k.block(w - 0.04, 0.026, D + 0.03, m, 0, top - 0.034, 0.004, 0.008); k.block(w, 0.02, D + 0.05, m, 0, top - 0.012, 0.004, 0.008); k.block(w + 0.05, 0.04, d + 0.01, m, 0, h - 0.04, 0.005, 0.008);
      // a brick firebox
      const r = rand(12), brick = (n: number) => tint(['#5a3a2e', '#664334', '#4c332a', '#5f4035'][n % 4]), rows = Math.max(5, Math.round(openH / 0.062)), bh = openH / rows, cols = Math.max(3, Math.round(openW / 0.17)), bw = openW / cols;
      k.bit(openW + 0.02, openH + 0.01, 0.01, tint('#231d1a'), 0, hearth - 0.002, -d / 2 + 0.036); k.bit(openW + 0.02, openH + 0.01, 0.008, m, 0, hearth - 0.002, -d / 2 + 0.031);
      for (let i = 0; i < rows; i++) for (let j = 0; j <= cols; j++) {
        const x0 = clamp(-openW / 2 + (j - (i % 2) * 0.5) * bw, -openW / 2, openW / 2), x1 = clamp(x0 + bw - (j === 0 && i % 2 ? bw / 2 : 0), -openW / 2, openW / 2);
        if (x1 - x0 > 0.02) k.bit(x1 - x0 - 0.007, bh - 0.007, 0.01, brick(Math.floor(r() * 9)), (x0 + x1) / 2, hearth + bh * i + 0.0035, -d / 2 + 0.042);
      }
      k.frame(openW + 0.05, openH + 0.05, [[0, 0], [0, 0.008], [0.016, 0.011], [0.026, 0.004], [0.026, -0.03]], stone, 0, hearth - 0.024, z);
      const metal = iron(), gz = -0.01, gw = openW * 0.66;
      for (const s of [-1, 1]) { k.rod([s * gw / 2, hearth, gz + 0.08], [s * gw / 2, hearth + 0.15, gz + 0.08], 0.008, metal); k.ball(0.015, brass(), s * gw / 2, hearth + 0.16, gz + 0.08); }
      for (let i = 0; i < 5; i++) k.rod([-gw / 2, hearth + 0.05 + (i > 3 ? 0.04 : 0), gz - 0.07 + Math.min(i, 3) * 0.05], [gw / 2, hearth + 0.05 + (i > 3 ? 0.04 : 0), gz - 0.07 + Math.min(i, 3) * 0.05], 0.006, metal);
      const log = (a: P3, b: P3, q: number) => { k.rod(a, b, q, tint('#4a3526'), q * 0.92); const dir = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).normalize(); for (const [e, s] of [[a, -1], [b, 1]] as [P3, number][]) k.rod([e[0] - dir.x * 0.002 * s, e[1] - dir.y * 0.002 * s, e[2] - dir.z * 0.002 * s], [e[0] + dir.x * 0.0015 * s, e[1] + dir.y * 0.0015 * s, e[2] + dir.z * 0.0015 * s], q * 0.86, tint('#c39b6c')); };
      log([-gw * 0.42, hearth + 0.09, gz - 0.04], [gw * 0.4, hearth + 0.092, gz - 0.05], 0.034); log([-gw * 0.38, hearth + 0.088, gz + 0.045], [gw * 0.43, hearth + 0.09, gz + 0.035], 0.031); log([-gw * 0.3, hearth + 0.135, gz + 0.03], [gw * 0.26, hearth + 0.158, gz - 0.04], 0.028);
      k.ball(0.1, glow('#ff6a24', 1.9), 0, hearth + 0.06, gz, 1.5, 0.16, 0.6).userData['noShadow'] = true;
      for (let i = 0; i < 7; i++) { // tongues of flame, a pale one inside each large one
        const x = (i - 3) * gw * 0.105, fh = Math.min(openH * 0.42, 0.24) * (1 - Math.abs(i - 3) * 0.17) * (0.85 + r() * 0.3);
        for (const [k0, c, e] of [[1, '#ff8a30', 1.5], [0.6, '#ffd884', 2.4]] as [number, string, number][]) {
          const flame = k.leaf([x, hearth + 0.12, gz + (k0 < 1 ? 0.012 : 0) + (i % 2) * 0.02], 1.57, 1.5, 0, fh * k0, fh * 0.42 * k0, (r() - 0.5) * 0.7, c, { rows: 6, belly: 0.62 });
          flame.material = glow(c, e);
          flame.userData['noShadow'] = true;
        }
      }
      break;
    }
    case 'piano': {
      const m = mat(`lacquer:${color}`, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.2, clearcoat: 0.7, clearcoatRoughness: 0.08 })), key = h * 0.57, zb = -d / 2, case_ = d * 0.52, zf = zb + case_, W = w - 0.09;
      for (const s of [-1, 1]) k.block(0.042, h - 0.028, case_, m, s * (w / 2 - 0.021), 0, zb + case_ / 2, 0.005);
      k.block(w + 0.012, 0.028, case_ + 0.024, m, 0, h - 0.028, zb + case_ / 2, 0.007);
      k.block(W + 0.01, h - 0.05, case_ - 0.05, m, 0, 0.03, zb + case_ / 2 - 0.024);
      k.panel(W, key - 0.22, [[0, 0], [0, 0.014], [0.05, 0.014], [0.06, 0.006], [0.07, 0.009]], m, 0, 0.12, zf - 0.045); // lower panel
      k.block(W, 0.07, 0.03, m, 0, 0.035, zf - 0.03);
      k.panel(W, h - key - 0.17, [[0, 0], [0, 0.012], [0.04, 0.012], [0.05, 0.005], [0.058, 0.007]], m, 0, key + 0.125, zf - 0.052);
      // key bed, cheeks and the keys themselves
      const kd = d - case_ + 0.03, zk = zf - 0.03 + kd / 2;
      k.block(w, 0.05, kd, m, 0, key - 0.062, zk, 0.008); k.block(w - 0.02, 0.028, 0.02, m, 0, key - 0.014, d / 2 - 0.013, 0.005);
      for (const s of [-1, 1]) k.block(0.045, 0.075, kd - 0.016, m, s * (w / 2 - 0.0225), key - 0.016, zk - 0.004, 0.012);
      const n = Math.max(14, Math.min(52, Math.round((w - 0.1) / 0.0265))), kw = (w - 0.096) / n, len = Math.min(0.145, kd - 0.05), z1 = d / 2 - 0.028;
      k.bit(w - 0.092, 0.004, len + 0.02, GAP, 0, key - 0.012, z1 - len / 2);
      for (let i = 0; i < n; i++) k.bit(kw - 0.0014, 0.018, len, tint('#f6f3ea', 'gloss'), -(w - 0.096) / 2 + kw * (i + 0.5), key - 0.01, z1 - len / 2);
      for (let i = 0; i < n - 1; i++) if (![2, 6].includes(i % 7)) k.block(kw * 0.52, 0.012, len * 0.62, tint('#161617', 'gloss'), -(w - 0.096) / 2 + kw * (i + 1), key + 0.0075, z1 - len * 0.69, 0.002);
      k.bit(w - 0.092, 0.005, 0.008, tint('#8e2f2c'), 0, key + 0.007, z1 - len - 0.004); // the strip of red felt
      k.put(blockGeometry(w - 0.092, 0.1, 0.012, 0.004), m, 0, key + 0.066, zf - 0.02, -0.18);
      // a desk with an open score
      k.block(w * 0.56, 0.012, 0.04, m, 0, key + 0.14, zf - 0.022);
      k.group(() => {
        k.block(w * 0.52, 0.2, 0.01, m, 0, 0, 0);
        const score = printed('score', 256, 320, (g) => { g.fillStyle = '#f7f2e4'; g.fillRect(0, 0, 256, 320); g.strokeStyle = g.fillStyle = '#3a3631'; const q = rand(3); for (let s = 0; s < 7; s++) { for (let l = 0; l < 5; l++) { g.lineWidth = 1; g.beginPath(); g.moveTo(20, 34 + s * 41 + l * 5); g.lineTo(236, 34 + s * 41 + l * 5); g.stroke(); } for (let i = 0; i < 12; i++) { const x = 34 + i * 17, y = 34 + s * 41 + q() * 20; g.beginPath(); g.ellipse(x, y, 4, 3, -0.4, 0, 7); g.fill(); g.lineWidth = 1.4; g.beginPath(); g.moveTo(x + 4, y); g.lineTo(x + 4, y - 16); g.stroke(); } } }, 0.9);
        for (const s of [-1, 1]) k.sheet(0.145, 0.19, score, s * 0.073, 0.006, 0.0085 + 0.001).rotation.y = -s * 0.05;
      }, 0, key + 0.152, zf - 0.03, -0.2);
      for (const s of [-1, 1]) k.turn([[0, 0], [0.026, 0], [0.03, 0.01], [0.022, 0.03], [0.02, 0.05], [0.028, key * 0.3], [0.033, key * 0.55], [0.024, key * 0.72], [0.034, key * 0.78], [0.034, key - 0.062]], m, s * (w / 2 - 0.04), 0, d / 2 - 0.045, 20, 0.9);
      for (const s of [-1, 1]) k.block(0.06, 0.03, d - 0.02, m, s * (w / 2 - 0.036), 0.006, 0, 0.008);
      for (const x of [-0.075, 0, 0.075]) { k.rod([x, 0.062, zf - 0.03], [x, 0.04, zf + 0.055], 0.006, brass()); k.ball(0.0145, brass(), x, 0.038, zf + 0.062, 1, 0.42, 1.5); }
      break;
    }
    case 'aquarium': {
      const standH = clamp(h * 0.6, 0.12, 0.75), body = surface(color), tank = h - standH, H = tank - 0.045, r = rand(31), y0 = standH, dark = tint('#1d1e20', 'satin'), n = Math.max(2, Math.round(w / 0.5)), t = 0.02, W = w - 2 * t;
      k.block(w - 0.03, 0.05, d - 0.04, tint('#232120'), 0, 0, -0.008);
      k.carcass(w, standH - 0.05, d - 0.008, body, 0, 0.05, -0.004, t);
      for (let i = 0; i < n; i++) { const dw = W / n, x = -W / 2 + dw * (i + 0.5); k.front(dw - 0.005, standH - 0.05 - 2 * t - 0.005, body, x, 0.05 + t + 0.0025, d / 2 - 0.026, !isWoody(color)); k.pull(0.13, steel(), x + (i % 2 ? -1 : 1) * (dw / 2 - 0.035), standH * 0.62, d / 2 - 0.008, true, 0.005); }
      // gravel, rocks, a root, water plants
      const L = w - 0.03, Dp = d - 0.03;
      k.skin(16, 6, false, (u, v) => [(0.5 - u) * L, y0 + 0.012 + 0.022 * (1 - v) + 0.008 * Math.sin(u * 9 + v * 4) + (r() - 0.5) * 0.003, (v - 0.5) * Dp], tint('#cdb48c'));
      k.bit(L, 0.022, Dp, tint('#bfa67d'), 0, y0 + 0.002, 0);
      for (let i = 0; i < 26; i++) k.ball(0.006 + r() * 0.007, tint(['#8d8478', '#b9a78a', '#e0d3b8', '#6f6a64'][i % 4]), (r() - 0.5) * (L - 0.04), y0 + 0.03, Dp * (0.1 + r() * 0.36), 1.2, 0.7, 1);
      for (const [x, z, s, c] of [[0.2, -0.05, 0.075, '#6b6863'], [0.29, 0.03, 0.045, '#7b766e'], [0.12, 0.05, 0.035, '#5c5a57']] as [number, number, number, string][]) { const g = new THREE.IcosahedronGeometry(s, 0) as THREE.BufferGeometry; g.scale(1.25, 0.85, 0.9); k.put(g, tint(c), w * x, y0 + s * 0.72, z, 0.3, x * 9, 0.2); }
      k.tube([[-w * 0.14, y0 + 0.02, 0.03], [-w * 0.05, y0 + H * 0.3, -0.01], [w * 0.04, y0 + H * 0.34, 0.02], [w * 0.1, y0 + H * 0.52, -0.02]], 0.012, tint('#5d432e'));
      for (let i = 0; i < 26; i++) { const c = i % 3, x = [-0.36, -0.24, 0.4][c] * w + (r() - 0.5) * 0.07; k.leaf([x, y0 + 0.026, (r() - 0.5) * Dp * 0.5 - 0.02], r() * TAU, 1.15 + r() * 0.35, 0, H * (0.45 + r() * 0.38), 0.02, (r() - 0.5) * 0.8, ['#3f8a4f', '#64a85a', '#a04b46'][c], { rows: 6 }); }
      for (const [x, y, z, c, s, turn] of [[0.12, 0.62, 0.04, '#f08a3c', 1, 0.3], [-0.07, 0.78, -0.03, '#f4d35e', 0.85, Math.PI - 0.4], [0.3, 0.46, 0.02, '#f08a3c', 0.9, 0.1], [-0.24, 0.56, 0.05, '#5fa7d8', 0.7, 0.6], [-0.3, 0.6, 0.02, '#5fa7d8', 0.7, 0.5]] as [number, number, number, string, number, number][]) k.group(() => {
        k.ball(0.021 * s, tint(c, 'satin'), 0, 0, 0, 1.6, 1, 0.5); // body, stripe, tail, fins, eyes
        k.ball(0.0212 * s, tint(mix(c, '#ffffff', 0.7), 'satin'), 0.008 * s, 0, 0, 0.24, 0.99, 0.53);
        k.cut([[-0.03, 0], [-0.056, 0.018], [-0.05, 0], [-0.056, -0.018]].map(([a, b]) => [a * s, b * s]), 0.0016, tint(shade(c, 0.86), 'leaf')); k.cut([[-0.016, 0.018], [0.012, 0.02], [-0.018, 0.033]].map(([a, b]) => [a * s, b * s]), 0.0014, tint(shade(c, 0.86), 'leaf'));
        for (const e of [-1, 1]) k.ball(0.0032 * s, tint('#15161a', 'gloss'), 0.021 * s, 0.004 * s, e * 0.0078 * s);
      }, w * x, y0 + H * y, z, 0, turn);
      for (let i = 0; i < 9; i++) k.ball(0.0035, tint('#e9f4f5', 'gloss'), w * 0.42 + Math.sin(i) * 0.006, y0 + 0.05 + i * H * 0.085, -Dp * 0.3);
      k.bit(w - 0.024, H * 0.93, d - 0.024, mat('water', () => new THREE.MeshStandardMaterial({ color: '#7fc3d4', roughness: 0.1, transparent: true, opacity: 0.24, depthWrite: false })), 0, y0 + 0.012, 0).userData['noShadow'] = true;
      k.put(new THREE.BoxGeometry(w - 0.012, H, d - 0.012).toNonIndexed(), glass(0.13), 0, y0 + 0.01 + H / 2, 0).userData['noShadow'] = true;
      for (const s of [-1, 1]) { k.block(w, 0.028, 0.01, dark, 0, y0, s * (d / 2 - 0.005)); k.block(0.01, 0.028, d, dark, s * (w / 2 - 0.005), y0, 0); }
      k.block(w, 0.036, d, dark, 0, h - 0.036, 0, 0.006); k.block(w * 0.5, 0.006, 0.05, tint('#2e3033'), 0, h - 0.003, 0);
      k.bit(w * 0.86, 0.004, d * 0.3, glow('#f3fbff', 1.2), 0, h - 0.0402, 0).userData['noShadow'] = true;
      break;
    }
    case 'speaker': {
      const m = isWoody(color) ? wood(color) : surface(color), f = d / 2 - 0.012, metal = brass(), big = h > 0.55, foot = big ? 0.03 : 0.008, H = h - foot;
      k.block(w, H, d - 0.02, m, 0, foot, -0.002, 0.012);
      k.panel(w - 0.024, H - 0.024, [[0, 0], [0, 0.006], [0.004, 0.01]], tint('#1a1b1d', 'satin'), 0, foot + 0.012, f - 0.002);
      if (big) { k.block(w + 0.02, 0.012, d - 0.01, tint('#1a1b1d', 'satin'), 0, 0.018, -0.002, 0.004); for (const i of [-1, 1]) for (const j of [-1, 1]) k.turn([[0, 0], [0.004, 0.004], [0.012, 0.02], [0, 0.02]], metal, i * (w / 2 - 0.02), 0, j * (d / 2 - 0.03), 12); } else k.bit(w * 0.8, foot, d * 0.7, tint('#1a1b1d'), 0, 0, 0);
      const z = f + 0.008, driver = (r: number, y: number) => {
        k.dial([[r, 0], [r, 0.003], [r * 0.95, 0.0045], [r * 0.89, 0.003]], steel(), 0, y, z, 40);
        k.dial([[r * 0.89, 0.003], [r * 0.85, 0.0085], [r * 0.79, 0.009], [r * 0.74, 0.003]], tint('#101113'), 0, y, z, 40); // the rubber round the cone
        k.dial([[r * 0.74, 0.003], [r * 0.3, 0.0004]], tint(big ? '#c9a566' : '#34363a', 'satin'), 0, y, z, 40);
        k.dial([[r * 0.3, 0.0004], [r * 0.28, 0.003], [r * 0.18, 0.0085], [0, 0.0105]], tint('#1c1d20', 'gloss'), 0, y, z, 24);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.5; k.dial([[0, 0], [0.0032, 0], [0.0032, 0.0016], [0, 0.002]], tint('#2a2b2e', 'satin'), Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95, z + 0.0035, 8); }
      };
      const q = Math.min(w * 0.4, H * 0.2);
      if (big) { driver(q, foot + H * 0.27); driver(q * 0.92, foot + H * 0.27 + q * 2.05); driver(q * 0.6, foot + H * 0.27 + q * 3.75); k.dial([[q * 0.36, 0.002], [q * 0.3, 0.004], [q * 0.24, 0], [0, -0.0005]], tint('#0e0f10'), 0, foot + H * 0.09, z, 24); } else { driver(Math.min(w * 0.4, H * 0.28), foot + H * 0.34); driver(Math.min(w * 0.22, H * 0.15), foot + H * 0.76); }
      const ty = foot + H * 0.27 + q * 4.75; // a dome tweeter
      if (big && ty < h - 0.03) { k.dial([[q * 0.36, 0], [q * 0.36, 0.003], [q * 0.2, 0.0015]], steel(), 0, ty, z, 28); k.dial([[q * 0.2, 0.0015], [q * 0.17, 0.007], [q * 0.08, 0.0105], [0, 0.0115]], tint('#26272a', 'gloss'), 0, ty, z, 20); }
      k.bit(w * 0.2, 0.006, 0.001, tint('#b9bcbf', 'satin'), 0, foot + 0.03, z + 0.0005);
      break;
    }
    case 'basket':
    case 'laundry-basket': {
      const tall = kind === 'laundry-basket', rows = clamp(Math.round(h / 0.026), 8, 24), m = cloth(color, 'weave'), inner = tint(shade(color, 0.55)), H = tall ? h - 0.035 : h - 0.02;
      const out = (y: number) => R * (tall ? 0.84 + 0.14 * (y / h) : 0.8 + 0.18 * Math.sin((y / h) * 2.1));
      // a rope sewn round and round, row on row
      const coil: number[][] = [];
      for (let i = 0; i < rows; i++) for (const t of [0.06, 0.32, 0.68, 0.94]) { const y = ((i + t) / rows) * H; coil.push([out(y) * 0.955 + 0.0085 * Math.sin(t * Math.PI), y]); }
      k.put(latheGeometry(coil, around(R), 1.1), m);
      k.put(latheGeometry([[out(H) * 0.95, H], [out(H * 0.5) * 0.94, H * 0.5], [out(0) * 0.92, 0.01], [0, 0.01]], around(R), 1), inner);
      for (const [q, y] of [[out(H) * 0.975, H], [out(0) * 0.985, 0.006]]) for (const s of [0, 1]) { // a rope rim, two strands twisted
        const n = 48; k.put(cordGeometry(Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, t = a * 11 + s * Math.PI; return [Math.cos(a) * (q + Math.cos(t) * 0.005), y + Math.sin(t) * 0.005, Math.sin(a) * (q + Math.cos(t) * 0.005)] as P3; }), 0.0062, [0, 1, 0], 5), tint(s ? color : shade(color, 0.82)));
      }
      const hy = tall ? H * 0.8 : H * 0.94, hr = out(hy) * 0.97;
      for (const s of [-1, 1]) k.tube([[s * hr, hy - 0.02, -0.06], [s * (hr + 0.022), hy + (tall ? 0.005 : 0.034), -0.045], [s * (hr + 0.026), hy + (tall ? 0.012 : 0.05), 0], [s * (hr + 0.022), hy + (tall ? 0.005 : 0.034), 0.045], [s * hr, hy - 0.02, 0.06]], 0.0075, tint(shade(color, 0.7)));
      const soft = cloth('#ece5d6', tall ? 'linen' : 'boucle'), q = out(H) * 0.92;
      if (tall) { // a linen lining turned over the rim, and washing inside
        k.skin(48, 5, true, (u, v) => { const a = u * TAU, t = v * 1.2, e = 0.0045 * Math.sin(a * 13), y = v > 0.75 ? H + 0.012 - (v - 0.75) * 0.12 : H - 0.085 + v * 0.13, z = v > 0.75 ? q * 1.0 : out(H) + 0.012 + e * (1 - t * 0.5); return [Math.sin(a) * z, y, Math.cos(a) * z]; }, soft);
        for (const [x, z, s, c, i] of [[-0.3, 0.1, 0.9, '#8aa0ad', 1], [0.3, -0.2, 0.8, '#d9c4b2', 2], [0.05, 0.35, 0.7, '#f1ede4', 3]] as [number, number, number, string, number][]) k.soft(q * 1.05 * s, 0.075, q * 0.95 * s, tint(c), x * q, H - 0.055 + i * 0.01, z * q, { r: 0.03, crown: 0.5, wrinkle: 0.012, seed: i * 3, cut: 0.045 }, 0.1 * i - 0.2, i, 0.12);
      } else for (let i = 0; i < 2; i++) k.soft(q * 1.28, 0.06, q * 1.05, soft, 0, h - 0.075 + i * 0.045, 0.01 * i, { r: 0.026, crown: 0.3, wrinkle: 0.006, seed: i + 2, cut: 0.05 }, 0, 0.2 + i * 0.1); // a folded throw
      break;
    }
    case 'laptop': {
      const m = mat('alu', () => new THREE.MeshStandardMaterial({ color: '#c3c6c9', metalness: 0.45, roughness: 0.36 })), t = 0.013, keys = tint('#26282b', 'satin'), kw = w * 0.84, kd = d * 0.46, zk = -d * 0.12;
      k.loft([{ w: w - 0.006, d: d - 0.006, r: 0.012, y: 0.001 }, { w, d, r: 0.014, y: 0.004 }, { w, d, r: 0.014, y: t - 0.001 }, { w: w - 0.003, d: d - 0.003, r: 0.013, y: t }], m);
      k.bit(kw + 0.008, 0.0006, kd + 0.008, tint('#8f9396'), 0, t - 0.0002, zk);
      for (let r = 0; r < 6; r++) {
        const n = r === 5 ? 9 : 14, dep = kd / 6;
        for (let c = 0, x = -kw / 2; c < n; c++) { const cw = r === 5 ? (c === 3 ? (kw * 6) / 14 : kw / 14) : kw / 14; k.bit(cw - 0.0022, 0.0014, dep * (r ? 0.86 : 0.5), keys, x + cw / 2, t + 0.0003, zk - kd / 2 + dep * (r + 0.5)); x += cw; }
      }
      k.bit(w * 0.34, 0.0007, d * 0.27, tint('#aeb2b5', 'satin'), 0, t - 0.0001, d * 0.32);
      k.rod([-w * 0.36, t, -d / 2 + 0.006], [w * 0.36, t, -d / 2 + 0.006], 0.005, tint('#3a3c3f', 'satin'));
      const lean = 0.27, lid = (h - t) / Math.cos(lean);
      k.group(() => { k.block(w, lid, 0.005, m, 0, 0, 0, 0.0022); k.bit(w - 0.008, lid - 0.008, 0.0008, tint('#101113', 'satin'), 0, 0.004, 0.0027); k.sheet(w - 0.022, lid - 0.03, desktop(), 0, 0.018, 0.0035); k.ball(0.0014, tint('#3a4048', 'gloss'), 0, lid - 0.0075, 0.0032); }, 0, t - 0.001, -d / 2 + 0.006, -lean);
      break;
    }

    // ── Kitchen and bathroom ──
    case 'stove': {
      const m = shell(color), z = d / 2 - 0.03, top = h - 0.022, metal = steel();
      k.bit(w - 0.05, 0.06, d - 0.1, tint('#1d1e1f'), 0, 0, -0.02); k.block(w, top - 0.05, d - 0.03, m, 0, 0.05, -0.015, 0.004);
      k.block(w, 0.022, d, metal, 0, top, 0, 0.005); k.bit(w - 0.05, 0.0014, d - 0.06, tint('#1b1c1e', 'gloss'), 0, h - 0.0004, 0);
      const bx = w * 0.225, bz = d * 0.21;
      [[-1, -1, 0.9], [1, -1, 1.1], [1, 1, 0.8], [-1, 1, 1.15]].forEach(([i, j, s]) => {
        const r = 0.036 * s;
        k.turn([[0, 0], [r * 1.35, 0], [r * 1.3, 0.004], [r, 0.005], [r, 0.012], [r * 0.9, 0.014], [r * 0.86, 0.018], [r * 0.4, 0.02], [0, 0.02]], tint('#2b2c2e', 'satin'), i * bx, h, j * bz, 22);
        for (let t = 0; t < 4; t++) { const a = (t / 4) * TAU + Math.PI / 4; k.block(0.075 * s, 0.007, 0.009, tint('#18191a', 'satin'), i * bx + Math.cos(a) * 0.068, h + 0.022, j * bz + Math.sin(a) * 0.068, 0.002).rotation.y = -a; }
      });
      for (const i of [-1, 1]) { // cast-iron grates
        const gw = w * 0.42, gd = d * 0.84, c = tint('#18191a', 'satin');
        for (const s of [-1, 1]) { k.block(gw, 0.009, 0.01, c, i * bx, h + 0.021, s * (gd / 2 - 0.005), 0.002); k.block(0.01, 0.009, gd, c, i * bx + s * (gw / 2 - 0.005), h + 0.021, 0, 0.002); for (const t of [-1, 1]) k.bit(0.01, 0.022, 0.01, c, i * bx + s * (gw / 2 - 0.005), h, t * (gd / 2 - 0.005)); }
        k.block(gw, 0.009, 0.009, c, i * bx, h + 0.021, 0, 0.002);
      }
      // controls, oven door with its window, and a drawer below
      const ph = 0.1, dy = 0.055 + Math.min(0.13, h * 0.15), dh = top - ph - dy - 0.012;
      k.panel(w - 0.004, ph - 0.004, [[0, 0], [0, 0.017], [0.003, 0.02]], m, 0, top - ph, z);
      for (let i = 0; i < 5; i++) { if (i === 2) continue; const x = (i - 2) * w * 0.19; k.dial([[0.023, 0], [0.023, 0.003], [0.018, 0.004], [0.0165, 0.022], [0.014, 0.025], [0, 0.025]], metal, x, top - ph / 2, z + 0.02, 20); k.bit(0.0024, 0.013, 0.001, tint('#1b1c1e'), x, top - ph / 2 + 0.001, z + 0.0454); }
      k.bit(w * 0.13, 0.03, 0.0012, DARK_GLASS, 0, top - ph / 2 - 0.015, z + 0.0204); for (let i = 0; i < 4; i++) k.bit(w * 0.017, 0.012, 0.001, tint('#7fd6c2', 'gloss'), (i - 1.5) * w * 0.026, top - ph / 2 - 0.006, z + 0.0212);
      k.panel(w - 0.004, dh, [[0, 0], [0, 0.022], [0.003, 0.025]], m, 0, dy + 0.006, z); k.panel(w * 0.78, dh * 0.66, [[0, 0], [0.004, 0.0035]], DARK_GLASS, 0, dy + 0.006 + dh * 0.12, z + 0.0252);
      k.frame(w * 0.62, dh * 0.46, [[0, 0], [0.003, 0.0008], [0.006, 0]], tint('#3a3d40', 'satin'), 0, dy + 0.006 + dh * 0.22, z + 0.0288); for (const t of [0.4, 0.56]) k.bit(w * 0.58, 0.0025, 0.0006, tint('#565a5e', 'satin'), 0, dy + dh * t, z + 0.029);
      k.pull(w * 0.74, metal, 0, dy + dh * 0.9, z + 0.025, false, 0.0085);
      k.panel(w - 0.004, dy - 0.055, [[0, 0], [0, 0.022], [0.003, 0.025]], m, 0, 0.056, z); k.bit(w * 0.3, 0.008, 0.001, tint('#55585b'), 0, dy - 0.022, z + 0.0252);
      break;
    }
    case 'dishwasher': {
      const m = shell(color), z = d / 2 - 0.026, metal = steel(), ph = Math.min(0.11, h * 0.14);
      k.bit(w - 0.05, 0.09, d - 0.1, tint('#1d1e1f'), 0, 0, -0.025); k.block(w, h - 0.1, d - 0.026, m, 0, 0.09, -0.013, 0.004);
      k.block(w, 0.018, d, m, 0, h - 0.018, 0, 0.005);
      k.panel(w - 0.006, h - 0.02 - ph - 0.105, [[0, 0], [0, 0.021], [0.003, 0.024]], m, 0, 0.1, z); k.panel(w - 0.006, ph - 0.004, [[0, 0], [0, 0.021], [0.003, 0.024]], m, 0, h - 0.019 - ph, z);
      k.pull(w * 0.76, metal, 0, h - 0.02 - ph - 0.05, z + 0.024, false, 0.0085);
      const y = h - 0.019 - ph / 2;
      k.bit(0.1, 0.026, 0.0012, DARK_GLASS, w * 0.22, y - 0.013, z + 0.0242); for (let i = 0; i < 4; i++) k.bit(0.009, 0.013, 0.001, tint('#7fd6c2', 'gloss'), w * 0.22 + (i - 1.5) * 0.015, y - 0.0065, z + 0.025);
      for (let i = 0; i < 5; i++) { k.dial([[0.007, 0], [0.007, 0.002], [0.0055, 0.003], [0, 0.003]], metal, -w * 0.02 - i * 0.026, y, z + 0.024, 12); k.bit(0.0036, 0.0022, 0.0008, tint(i === 1 ? '#6fc28a' : '#8c9196'), -w * 0.02 - i * 0.026, y + 0.013, z + 0.0242); }
      k.bit(0.05, 0.007, 0.0008, tint('#6d7276', 'satin'), -w * 0.38, y - 0.003, z + 0.0242);
      break;
    }
    case 'microwave': {
      const m = shell(color), f = d / 2 - 0.018, foot = 0.01, H = h - foot, side = w * 0.24, door = w - side - 0.006, metal = steel(), dark = tint('#1b1c1f', 'satin');
      for (const i of [-1, 1]) for (const j of [-1, 1]) k.cyl(0.011, 0.013, foot, tint('#161617'), i * (w / 2 - 0.035), 0, j * (d / 2 - 0.045), 0.002, 12);
      k.block(w, H, d - 0.018, m, 0, foot, -0.009, 0.006);
      k.panel(door, H - 0.008, [[0, 0], [0, 0.013], [0.003, 0.016]], dark, -w / 2 + door / 2 + 0.002, foot + 0.004, f - 0.001); k.panel(door * 0.76, H * 0.66, [[0, 0], [0.004, 0.0024]], DARK_GLASS, -w / 2 + door * 0.45, foot + H * 0.17, f + 0.0152);
      for (let i = 0; i < 9; i++) k.bit(door * 0.62, 0.0018, 0.0005, tint('#33363a'), -w / 2 + door * 0.45, foot + H * (0.27 + i * 0.056), f + 0.0178);
      k.pull(H * 0.64, metal, -w / 2 + door * 0.935, foot + H / 2, f + 0.015, true, 0.007);
      const x = w / 2 - side / 2 - 0.002;
      k.panel(side - 0.004, H - 0.008, [[0, 0], [0, 0.013], [0.003, 0.016]], dark, x, foot + 0.004, f - 0.001); k.bit(side * 0.74, H * 0.13, 0.0012, tint('#0d1514', 'gloss'), x, foot + H * 0.78, f + 0.0156);
      for (let i = 0; i < 4; i++) k.bit(side * 0.095, H * 0.066, 0.001, tint('#7fe0c4', 'gloss'), x + (i - 1.5) * side * 0.15, foot + H * 0.812, f + 0.0164);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) k.block(side * 0.2, H * 0.058, 0.003, tint('#474a4f', 'satin'), x + (c - 1) * side * 0.25, foot + H * (0.66 - r * 0.085), f + 0.016, 0.001);
      k.dial([[side * 0.2, 0], [side * 0.2, 0.004], [side * 0.165, 0.014], [side * 0.14, 0.016], [0, 0.016]], metal, x, foot + H * 0.2, f + 0.015, 24); k.bit(0.002, side * 0.1, 0.001, tint('#1b1c1e'), x, foot + H * 0.2 + side * 0.03, f + 0.0308);
      for (let i = 0; i < 7; i++) k.bit(0.001, 0.004, d * 0.3, GAP, w / 2 + 0.0002, foot + H * (0.55 + i * 0.045), -d * 0.1);
      break;
    }
    case 'bath-mat': {
      // thick loops in rows inside a flat woven border
      const t = Math.max(0.01, h), m = cloth(color, 'boucle'), alongX = w >= d, L = Math.max(w, d), W = Math.min(w, d), rows = clamp(Math.round((W - 0.1) / 0.034), 4, 24), each = (W - 0.1) / rows;
      k.group(() => {
        k.soft(L, t * 0.6, W, m, 0, 0, 0, { r: t * 0.28, crown: 0.02, round: 2, cut: 0.4 }); k.piping(L - 0.03, W - 0.03, 0.02, cloth(shade(color, 0.82), 'boucle'), 0, t * 0.6, 0, true, t * 0.16);
        for (let i = 0; i < rows; i++) k.put(tapered(softGeometry(L - 0.1, t * 0.8, each * 0.96, { r: t * 0.36, crown: 0.1, round: 2, cut: 0.4 }), t, 1), m, 0, t * 0.6, -(W - 0.1) / 2 + each * (i + 0.5));
      }, 0, 0, 0, 0, alongX ? 0 : Math.PI / 2);
      k.g.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.userData['noShadow'] = true; });
      break;
    }
  }
  k.g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !o.userData['noShadow']; o.receiveShadow = true; } });
  return k.done(size);
}
