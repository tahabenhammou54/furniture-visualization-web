import * as THREE from 'three';
import { buildProcedural } from './procedural-furniture';
import { buildDecor, shell } from './decor-furniture';
import { ceramic, cloth, glass, isWoody, Kit, marble, mat, steel, surface, tint } from './furniture-kit';
import { clamp, latheGeometry, P3 } from './furniture-shapes';
import { FurnitureId } from '../models/apartment.model';
import { metreUVs } from './surfaces';

/**
 * Kitchen and bathroom fixtures for 3D Home Tour apartments, in the same style as
 * procedural-furniture.ts: put together in code, real sizes (metres), origin at the bottom centre,
 * front facing +Z. Everything else comes from that catalog.
 */
const FIXTURES = new Set<FurnitureId>(['kitchen-counter', 'kitchen-island', 'fridge', 'toilet', 'vanity', 'bathtub', 'shower', 'washer']);

const water = () => mat('bathwater', () => new THREE.MeshStandardMaterial({ color: '#cfe4e8', roughness: 0.04, metalness: 0.05, transparent: true, opacity: 0.62 }));
const DARK_GLASS = tint('#141619', 'gloss');

/** A piece from the catalog, its surfaces laid on at their real size. */
export function buildFurniture(kind: FurnitureId, size: [number, number, number], color: string): THREE.Group {
  const g = buildPiece(kind, size, color);
  metreUVs(g);
  return g;
}

/** A worktop with an opening in it (a sink), or without: four slabs that read as one, since the stone's picture runs on. */
function worktop(k: Kit, w: number, t: number, d: number, y: number, hole?: { x: number; z: number; w: number; d: number }): void {
  const m = marble();
  if (!hole) { k.block(w, t, d, m, 0, y, 0, 0.004); return; }
  const l = hole.x - hole.w / 2 + w / 2, r = w / 2 - hole.x - hole.w / 2, b = hole.z - hole.d / 2 + d / 2, f = d / 2 - hole.z - hole.d / 2;
  k.block(l, t, d, m, -w / 2 + l / 2, y, 0, 0.003); k.block(r, t, d, m, w / 2 - r / 2, y, 0, 0.003);
  k.bit(hole.w + 0.006, t - 0.0012, b, m, hole.x, y + 0.0006, -d / 2 + b / 2); k.bit(hole.w + 0.006, t - 0.0012, f, m, hole.x, y + 0.0006, d / 2 - f / 2);
}

function buildPiece(kind: FurnitureId, size: [number, number, number], color: string): THREE.Group {
  const decor = buildDecor(kind, size, color);
  if (decor) return decor;
  if (!FIXTURES.has(kind)) return buildProcedural(kind, size, color);
  const [w, h, d] = size, k = new Kit(color);

  switch (kind) {
    case 'kitchen-counter': {
      const top = 0.036, kick = 0.1, body = surface(color), metal = steel(), H = h - top - kick, D = d - 0.045, z = d / 2 - 0.045, framed = !isWoody(color);
      const n = Math.max(1, Math.round(w / 0.6)), mw = w / n, sinkAt = w >= 1.2 ? Math.min(n - 1, Math.floor(n * 0.25)) : -1, hobAt = w >= 1.8 ? n - 1 - Math.floor(n * 0.2) : -1;
      const mid = (i: number) => -w / 2 + mw * (i + 0.5);
      k.bit(w - 0.01, kick, d - 0.12, tint('#2b2825'), 0, 0, -0.045);
      k.bit(w - 0.02, H, 0.02, k.dark, 0, kick, z - 0.012); // the dark behind the fronts (the rest is hollow: the sink hangs in it)
      k.bit(w - 0.03, H, 0.01, body, 0, kick, -d / 2 + 0.008); k.bit(w - 0.03, 0.01, D - 0.03, body, 0, kick, -0.03);
      for (const s of [-1, 1]) k.block(0.018, H, D, body, s * (w / 2 - 0.009), kick, -0.0225, 0.002);
      for (let i = 0; i < n; i++) {
        const x = mid(i), fw = mw - 0.005, y0 = kick + 0.003, full = H - 0.008;
        if (i === hobAt) {
          // an oven under the hob
          const oh = Math.min(full, 0.6), y = y0 + full - oh, m = tint('#1c1d20', 'satin');
          if (full - oh > 0.05) k.front(fw, full - oh - 0.005, body, x, y0, z, framed);
          k.panel(fw, oh * 0.18, [[0, 0], [0, 0.017], [0.003, 0.02]], metal, x, y + oh * 0.82, z); k.panel(fw, oh * 0.81, [[0, 0], [0, 0.017], [0.003, 0.02]], m, x, y, z); k.panel(fw * 0.8, oh * 0.5, [[0, 0], [0.004, 0.003]], DARK_GLASS, x, y + oh * 0.1, z + 0.0202);
          k.pull(fw * 0.78, metal, x, y + oh * 0.72, z + 0.02, false, 0.0075);
          for (const s of [-1, 1]) k.dial([[0.018, 0], [0.018, 0.003], [0.0145, 0.004], [0.013, 0.018], [0, 0.019]], tint('#26272a', 'satin'), x + s * fw * 0.36, y + oh * 0.91, z + 0.02, 18);
          k.bit(fw * 0.26, oh * 0.075, 0.001, DARK_GLASS, x, y + oh * 0.872, z + 0.0204); for (let j = 0; j < 4; j++) k.bit(0.008, 0.013, 0.0008, tint('#7fd6c2', 'gloss'), x + (j - 1.5) * 0.015, y + oh * 0.9, z + 0.0212);
        } else if (i === sinkAt || (i + n) % 3 === 1) {
          // a cupboard: one door, or a pair when it is wide
          const pair = fw > 0.62 ? 2 : 1, dw = fw / pair;
          for (let j = 0; j < pair; j++) { const dx = x - fw / 2 + dw * (j + 0.5); k.front(dw - (pair > 1 ? 0.004 : 0), full, body, dx, y0, z, framed); k.pull(0.16, metal, dx + (pair === 1 ? 1 : j ? -1 : 1) * (dw / 2 - 0.032), y0 + full * 0.8, z + 0.018, true); }
        } else {
          let y = y0;
          for (const part of [0.4, 0.38, 0.22]) { k.front(fw, full * part - 0.005, body, x, y, z, framed); k.pull(Math.min(0.2, fw * 0.4), metal, x, y + full * part * (part > 0.3 ? 0.84 : 0.5), z + (framed && part < 0.3 ? 0.0105 : 0.018)); y += full * part; }
        }
      }
      const hole = sinkAt >= 0 ? { x: clamp(mid(sinkAt), -w / 2 + 0.33, w / 2 - 0.33), z: 0.02, w: Math.min(0.5, w * 0.34), d: Math.min(0.38, d - 0.2) } : undefined;
      worktop(k, w, top, d, h - top, hole);
      if (d > 0.5) k.block(w, 0.05, 0.014, marble(), 0, h - 0.001, -d / 2 + 0.007, 0.002); // upstand
      if (hole) {
        const deep = Math.min(0.17, H * 0.4), { x } = hole;
        k.loft([{ w: hole.w + 0.03, d: hole.d + 0.03, r: 0.03, y: 0.001 }, { w: hole.w + 0.026, d: hole.d + 0.026, r: 0.03, y: 0.003 }, { w: hole.w - 0.008, d: hole.d - 0.008, r: 0.03, y: 0.003 }, { w: hole.w - 0.016, d: hole.d - 0.016, r: 0.04, y: -0.006 }, { w: hole.w - 0.03, d: hole.d - 0.03, r: 0.05, y: -deep + 0.03 }, { w: hole.w - 0.08, d: hole.d - 0.08, r: 0.05, y: -deep }], metal, x, h, hole.z);
        k.turn([[0.042, 0.002], [0.036, 0.0035], [0.03, 0.001], [0, 0.001]], tint('#8b8f92', 'satin'), x, h - deep, hole.z, 20);
        k.tap(x, h, -d / 2 + 0.065, 0.36, Math.min(0.2, hole.d * 0.5));
        k.bottle(0.026, 0.17, '#8a6a48', x + hole.w / 2 + 0.05, h, -d / 2 + 0.075);
      }
      if (hobAt >= 0) {
        const x = clamp(mid(hobAt), -w / 2 + 0.33, w / 2 - 0.33), hd = Math.min(0.5, d - 0.1), hw = 0.58;
        k.block(hw, 0.006, hd, tint('#17181a', 'gloss'), x, h, 0.012, 0.002);
        for (const [i, j, r] of [[-1, -1, 0.075], [1, -1, 0.095], [1, 1, 0.07], [-1, 1, 0.095]]) for (const q of [r, r * 0.55]) k.turn([[q, 0], [q, 0.0006], [q - 0.003, 0.0006], [q - 0.003, 0]], tint('#6c7074', 'satin'), x + i * hw * 0.24, h + 0.0059, 0.012 + j * hd * 0.23, 36); // the zones, printed on the glass
        for (let i = 0; i < 6; i++) k.cyl(0.006, 0.006, 0.0008, tint('#7a7f83', 'satin'), x + (i - 2.5) * 0.034, h + 0.0058, 0.012 + hd / 2 - 0.03, 0, 10);
      }
      break;
    }
    case 'kitchen-island': {
      const top = 0.04, kick = 0.1, body = surface(color), metal = steel(), H = h - top - kick, z = d / 2 - 0.02, framed = !isWoody(color), n = Math.max(1, Math.round(w / 0.55)), mw = w / n;
      k.bit(w - 0.1, kick, d - 0.12, tint('#2b2825'), 0, 0, 0);
      k.bit(w - 0.024, H, d - 0.078, k.dark, 0, kick, 0);
      for (const s of [-1, 1]) {
        k.block(0.02, H, d - 0.036, body, s * (w / 2 - 0.01), kick, 0, 0.002);
        const end = k.panel(d - 0.036, H, framed ? [[0, 0], [0, 0.0065], [0.0025, 0.009], [0.06, 0.009], [0.067, 0.001]] : [[0, 0], [0, 0.0065], [0.0025, 0.009]], body, 0, 0, 0);
        end.rotation.y = s * Math.PI / 2; end.position.set(s * w / 2 - s * 0.009 + s * 0.0002, kick + H / 2, 0);
      }
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + mw * (i + 0.5), fw = mw - 0.005, y0 = kick + 0.003, full = H - 0.008;
        if (i % 2 === 0) { // drawers, then a door, and so on
          let y = y0;
          for (const part of [0.4, 0.38, 0.22]) { k.front(fw, full * part - 0.005, body, x, y, z - 0.018, framed); k.pull(Math.min(0.2, fw * 0.4), metal, x, y + full * part * (part > 0.3 ? 0.84 : 0.5), z - 0.018 + (framed && part < 0.3 ? 0.0105 : 0.018)); y += full * part; }
        } else { k.front(fw, full, body, x, y0, z - 0.018, framed); k.pull(0.16, metal, x + fw / 2 - 0.032, y0 + full * 0.8, z, true); }
        // panels on the side where people sit
        const back = k.panel(fw, full, framed ? [[0, 0], [0, 0.0155], [0.0025, 0.018], [0.06, 0.018], [0.067, 0.01]] : [[0, 0], [0, 0.0155], [0.0025, 0.018]], body, 0, 0, 0);
        back.rotation.y = Math.PI; back.position.set(x, y0 + full / 2, -z + 0.018);
      }
      k.block(w + 0.06, top, d + 0.2, marble(), 0, h - top, 0, 0.005);
      break;
    }
    case 'fridge': {
      const m = shell(color), metal = steel(), foot = 0.03, split = h * 0.36, z = d / 2 - 0.062, D = d - 0.066, side = w / 2 - 0.045;
      k.bit(w - 0.04, foot + 0.02, D - 0.03, tint('#232426'), 0, 0, -0.033);
      for (let i = 0; i < 14; i++) k.bit(0.014, 0.018, 0.002, tint('#3b3d40'), (i / 13 - 0.5) * (w - 0.12), 0.012, z - 0.02); // the grille by the floor
      k.block(w, h - foot, D, m, 0, foot, -0.033, 0.006);
      k.bit(w - 0.02, h - foot - 0.03, 0.008, tint('#2f3133'), 0, foot + 0.012, z - 0.001); // the seal
      const doors: [number, number][] = [[foot + 0.006, split - foot - 0.01], [split + 0.002, h - split - 0.008]];
      for (const [y, dh] of doors) k.block(w, dh, 0.052, m, 0, y, d / 2 - 0.028, 0.012);
      const bar = (y: number, len: number) => { k.rod([side, y, d / 2 + 0.03], [side, y + len, d / 2 + 0.03], 0.0095, metal); for (const s of [0.1, 0.9]) k.rod([side, y + len * s, d / 2 - 0.003], [side, y + len * s, d / 2 + 0.03], 0.0075, metal); };
      bar(split + 0.05, Math.min(0.62, (h - split) * 0.55)); bar(split - 0.05 - Math.min(0.34, split * 0.55), Math.min(0.34, split * 0.55));
      for (const y of [h - 0.004, split - 0.006]) k.block(0.06, 0.012, 0.05, tint('#4a4d50', 'satin'), -w / 2 + 0.04, y - 0.004, d / 2 - 0.045, 0.003); // hinges
      if (h > 1.4) { // water and ice in the door
        const y = split + (h - split) * 0.42, bw = Math.min(0.17, w * 0.26), x = -w * 0.12, f = d / 2 - 0.0018;
        k.panel(bw, 0.27, [[0, 0], [0, 0.002], [0.005, 0.003], [0.01, 0.001]], tint('#26282b', 'gloss'), x, y, f); k.panel(bw - 0.03, 0.15, [[0, 0.0015], [0.012, 0.0016]], tint('#0f1012'), x, y + 0.02, f); k.block(bw * 0.24, 0.05, 0.012, tint('#53575b', 'satin'), x, y + 0.112, f + 0.007, 0.003);
        for (let i = 0; i < 3; i++) k.bit(0.014, 0.008, 0.001, tint(i ? '#848a90' : '#7fd6c2', 'gloss'), x + (i - 1) * 0.034, y + 0.215, f + 0.0016);
      }
      k.bit(0.07, 0.008, 0.001, tint('#7d8286', 'satin'), 0, h - 0.075, d / 2 - 0.0018);
      break;
    }
    case 'toilet': {
      // foot and bowl in one turned shape, drawn out to an oval, with seat and lid down
      const m = ceramic(), long = d - 0.15, mid = d / 2 - long / 2, metal = steel(), rim = Math.min(0.41, h * 0.54), tank = 0.175;
      const oval = (profile: number[][], y: number, stuff: THREE.Material | ReturnType<typeof tint> = m) => { const g = latheGeometry(profile, 44, 0.9); g.applyMatrix4(new THREE.Matrix4().makeScale(w * 0.95, 1, long)); k.put(g, stuff, 0, y, mid); };
      oval([[0, 0], [0.315, 0], [0.325, 0.006], [0.32, 0.03], [0.285, 0.09], [0.285, 0.16], [0.335, 0.25], [0.41, 0.325], [0.46, 0.365], [0.482, 0.385], [0.482, 0.402], [0.47, 0.41], [0.4, 0.41]].map(([r, y]) => [r, (y / 0.41) * rim]), 0);
      oval([[0.4, 0], [0.478, 0], [0.49, 0.005], [0.49, 0.014], [0.478, 0.018], [0, 0.018]], rim + 0.002);
      oval([[0, 0], [0.482, 0], [0.496, 0.005], [0.497, 0.014], [0.484, 0.022], [0.38, 0.026], [0, 0.027]], rim + 0.0225);
      k.block(w * 0.52, rim * 0.92, 0.15, m, 0, 0.01, -d / 2 + 0.105, 0.02); // the back of the foot, up to the tank
      k.loft([{ w: w * 0.88, d: tank - 0.02, r: 0.03, y: 0 }, { w: w * 0.93, d: tank - 0.008, r: 0.035, y: 0.02 }, { w: w * 0.96, d: tank - 0.004, r: 0.035, y: h - rim - 0.035 }], m, 0, rim - 0.006, -d / 2 + tank / 2 + 0.002);
      k.loft([{ w: w * 0.96, d: tank - 0.004, r: 0.035, y: 0 }, { w: w * 0.995, d: tank + 0.004, r: 0.036, y: 0.004 }, { w: w * 0.995, d: tank + 0.004, r: 0.036, y: 0.022 }, { w: w * 0.97, d: tank - 0.006, r: 0.034, y: 0.031 }], m, 0, h - 0.036, -d / 2 + tank / 2 + 0.002);
      k.turn([[0.026, 0], [0.026, 0.004], [0.023, 0.005], [0, 0.005]], metal, 0, h - 0.005, -d / 2 + tank / 2, 24); k.bit(0.0016, 0.0008, 0.044, tint('#5a5e61'), 0.004, h - 0.0002, -d / 2 + tank / 2); // two flushes
      for (const s of [-1, 1]) { k.rod([s * w * 0.17 - 0.018, rim + 0.03, -d / 2 + tank + 0.026], [s * w * 0.17 + 0.018, rim + 0.03, -d / 2 + tank + 0.026], 0.009, metal); k.dial([[0.009, 0], [0.009, 0.004], [0, 0.006]], metal, 0, 0, 0, 12).position.set(s * w * 0.19, 0.045, mid + 0.02); }
      k.tube([[w * 0.36, rim + 0.03, -d / 2 + 0.05], [w * 0.41, rim - 0.06, -d / 2 + 0.04], [w * 0.4, 0.2, -d / 2 + 0.018]], 0.005, metal); // the water pipe and its valve
      k.dial([[0.016, 0], [0.016, 0.012], [0.01, 0.016], [0.01, 0.034], [0.014, 0.036], [0.014, 0.044], [0, 0.045]], metal, w * 0.4, 0.19, -d / 2 + 0.002, 14);
      break;
    }
    case 'vanity': {
      const body = surface(color), metal = steel(), top = 0.032, kick = 0.08, H = h - top - kick, n = w > 0.95 ? 3 : 2, W = w - 0.036, dw = W / n, z = d / 2 - 0.034, framed = !isWoody(color);
      k.bit(w - 0.05, kick, d - 0.09, tint('#2b2825'), 0, 0, -0.02);
      k.carcass(w - 0.008, H, d - 0.018, body, 0, kick, -0.009, 0.018);
      const dh = Math.min(0.17, H * 0.27), y0 = kick + 0.0205, open = H - 0.041;
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + dw * (i + 0.5);
        if (n === 3 && i === 1) { for (let j = 0; j < 3; j++) { k.front(dw - 0.005, open / 3 - 0.005, body, x, y0 + (open / 3) * j, z, framed); k.knob(metal, x, y0 + (open / 3) * (j + 0.5), z + (framed ? 0.0105 : 0.0185), 0.011); } } else {
          k.front(dw - 0.005, open - dh - 0.005, body, x, y0, z, framed); k.front(dw - 0.005, dh - 0.005, body, x, y0 + open - dh, z, framed);
          k.knob(metal, x + (i === 0 ? 1 : -1) * (dw / 2 - 0.028), y0 + (open - dh) * 0.78, z + 0.0185, 0.011); k.knob(metal, x, y0 + open - dh / 2, z + (framed ? 0.0105 : 0.0185), 0.011);
        }
      }
      worktop(k, w, top, d, h - top);
      k.block(w, 0.07, 0.012, marble(), 0, h - 0.001, -d / 2 + 0.006, 0.002);
      // a bowl standing on the top, hollow, with its waste
      const r = Math.min(0.2, w * 0.27, d * 0.38), zb = d * 0.035, bowl = 0.115;
      k.turn([[0, 0], [r * 0.5, 0], [r * 0.56, 0.004], [r * 0.84, bowl * 0.42], [r * 0.97, bowl * 0.8], [r, bowl - 0.004], [r - 0.004, bowl], [r - 0.01, bowl - 0.004], [r * 0.9, bowl * 0.72], [r * 0.72, bowl * 0.34], [r * 0.4, bowl * 0.15], [0.02, bowl * 0.12]], ceramic(), 0, h, zb, 40, 0.8);
      k.turn([[0.024, 0], [0.022, 0.003], [0.01, 0.0045], [0, 0.0045]], metal, 0, h + bowl * 0.12, zb, 18);
      k.tap(0, h, -d / 2 + 0.05, 0.24, Math.min(0.14, d * 0.26));
      if (w > 0.6) { // what stands on every washbasin
        k.bottle(0.027, 0.16, '#a08a6c', w / 2 - 0.075, h, -0.02);
        const x = -w / 2 + 0.07;
        k.turn([[0, 0], [0.03, 0], [0.033, 0.004], [0.034, 0.095], [0.031, 0.097], [0.029, 0.09], [0.029, 0.012], [0, 0.01]], tint('#d9d2c6', 'satin'), x, h, -0.03, 20);
        for (const [i, c] of ['#4f8a86', '#d08a66'].entries()) { const s = i ? 1 : -1, a: P3 = [x - s * 0.014, h + 0.014, -0.03], b: P3 = [x + s * 0.026, h + 0.168, -0.034 + i * 0.014]; k.rod(a, b, 0.0032, tint(c, 'satin'), 0.0026); k.block(0.009, 0.026, 0.012, tint('#f3f3f0'), b[0], b[1] - 0.02, b[2] + 0.007, 0.002); }
      }
      break;
    }
    case 'bathtub': {
      // one skin: up the outside, over a rolled rim and down into the bath
      const m = ceramic(), metal = steel(), r = Math.min(w, d) * 0.17, rim = 0.058;
      const loop = (o: number, y: number, q: number, x = 0) => ({ w: w - 2 * o, d: d - 2 * o, r: q, y, x });
      k.loft([loop(0.05, 0, r * 0.7), loop(0.045, 0.035, r * 0.7), loop(0.018, 0.06, r * 0.8), loop(0.01, h * 0.5, r * 0.85), loop(0.012, h - 0.035, r * 0.86), loop(0.002, h - 0.028, r * 0.9), loop(0, h - 0.014, r * 0.9), loop(0.004, h - 0.004, r * 0.9), loop(0.013, h, r * 0.88), loop(rim - 0.012, h, r * 0.95), loop(rim, h - 0.006, r), loop(rim + 0.01, h - 0.03, r),
        { ...loop(rim + 0.035, h * 0.5, r * 1.05), x: -0.006 }, { ...loop(rim + 0.07, 0.19, r), x: -0.012 }, { ...loop(rim + 0.1, 0.125, r * 0.85), x: -0.016 }, { ...loop(rim + 0.15, 0.105, r * 0.6), x: -0.018 }], m, 0, 0, 0, 6);
      k.loft([{ ...loop(rim + 0.04, 0, r * 1.05), x: -0.007 }], water(), 0, h * 0.62).userData['noShadow'] = true;
      const xt = -w / 2 + 0.04;
      k.dial([[0.032, 0], [0.032, 0.005], [0.012, 0.007], [0, 0.007]], metal, 0, 0, 0, 22).position.set(xt + 0.034, h * 0.82, 0); // the overflow faces along the bath
      (k.g.children[k.g.children.length - 1] as THREE.Mesh).rotation.set(0, 0, -Math.PI / 2);
      const z = -d / 2 + 0.03;
      for (const s of [-1, 1]) { k.turn([[0, 0], [0.024, 0], [0.024, 0.006], [0.012, 0.012], [0.012, 0.05], [0, 0.05]], metal, s * 0.075, h, z, 16); for (let i = 0; i < 2; i++) k.rod([s * 0.075 - (i ? 0 : 0.026), h + 0.057, z - (i ? 0.026 : 0)], [s * 0.075 + (i ? 0 : 0.026), h + 0.057, z + (i ? 0.026 : 0)], 0.006, metal); k.ball(0.0095, metal, s * 0.075, h + 0.057, z); }
      k.rod([-0.085, h + 0.032, z], [0.085, h + 0.032, z], 0.011, metal); k.tube([[0, h + 0.03, z], [0, h + 0.12, z], [0, h + 0.15, z + 0.045], [0, h + 0.145, z + 0.1], [0, h + 0.118, z + 0.125]], 0.011, metal);
      // a towel over the edge and a board across
      const towel = cloth('#e4dccd', 'boucle'), tx = w * 0.26, tw = Math.min(0.34, w * 0.22);
      k.skin(8, 16, false, (u, v) => { const x = tx + (u - 0.5) * tw, f = Math.sin(u * 10) * 0.003, zo = d / 2; if (v < 0.55) { const t = v / 0.55; return [x, h * 0.42 + t * (h * 0.58 + 0.004), zo + 0.006 + f * (1 - t)]; } if (v < 0.75) { const t = (v - 0.55) / 0.2; return [x, h + 0.006 + Math.sin(t * Math.PI) * 0.003, zo + 0.006 - t * (rim + 0.016)]; } const t = (v - 0.75) / 0.25; return [x, h + 0.004 - t * 0.13, zo - rim - 0.012 - t * 0.02 - f * t]; }, towel);
      const board = surface('#b08560'), bx = -w * 0.06;
      for (let i = 0; i < 3; i++) k.block(0.052, 0.016, d - 0.02, board, bx + (i - 1) * 0.06, h + 0.007, 0, 0.004);
      for (const s of [-1, 1]) k.block(0.172, 0.01, 0.03, board, bx, h - 0.001, s * (d / 2 - 0.05), 0.002);
      k.bottle(0.024, 0.13, '#7f9186', bx, h + 0.023, -d * 0.2); k.pile(0.11, 0.15, 0.03, 1, bx, h + 0.023, d * 0.1, () => 0.4);
      break;
    }
    case 'shower': {
      const m = ceramic(), metal = steel(), t = 0.05, pane = 0.008, x0 = -w / 2, z0 = -d / 2, H = h - t;
      k.loft([{ w, d, r: 0.02, y: 0 }, { w, d, r: 0.02, y: t - 0.008 }, { w: w - 0.008, d: d - 0.008, r: 0.02, y: t }, { w: w - 0.08, d: d - 0.08, r: 0.03, y: t }, { w: w - 0.1, d: d - 0.1, r: 0.03, y: t - 0.014 }, { w: w * 0.3, d: d * 0.3, r: 0.03, y: t - 0.02 }], m);
      k.turn([[0.055, 0], [0.055, 0.003], [0.048, 0.004], [0, 0.003]], metal, 0, t - 0.0205, 0, 28); for (let i = 0; i < 5; i++) k.bit(0.07 - Math.abs(i - 2) * 0.012, 0.0006, 0.004, tint('#4d5154'), 0, t - 0.0168, (i - 2) * 0.012);
      // two glass walls: a fixed one at the side, one with a door in front, in slim rails
      const clear = glass(0.2), rail = 0.02, dw = Math.min(0.62, w * 0.62);
      const wall = (bw: number, bh: number, bd: number, x: number, y: number, z: number) => { k.bit(bw, bh, bd, clear, x, y, z).userData['noShadow'] = true; };
      wall(w - dw - 0.03, H - 0.03, pane, x0 + (w - dw) / 2, t + 0.015, d / 2 - 0.02); wall(dw - 0.03, H - 0.05, pane, w / 2 - dw / 2 - 0.004, t + 0.022, d / 2 - 0.02); wall(pane, H - 0.03, d - 0.05, w / 2 - 0.02, t + 0.015, 0);
      for (const y of [t, h - rail]) { k.block(w, rail, rail, metal, 0, y, d / 2 - 0.02, 0.003); k.block(rail, rail, d, metal, w / 2 - 0.02, y, 0, 0.003); }
      for (const [x, z] of [[x0 + 0.01, d / 2 - 0.02], [w / 2 - 0.02, d / 2 - 0.02], [w / 2 - 0.02, z0 + 0.01], [w / 2 - dw - 0.008, d / 2 - 0.02]]) k.block(rail * 0.8, H, rail * 0.8, metal, x, t, z, 0.003);
      const hx = w / 2 - dw + 0.05;
      k.pull(0.34, metal, hx, t + H * 0.5, d / 2 - 0.014, true, 0.008); for (const y of [0.14, 0.86]) k.block(0.05, 0.045, 0.022, metal, w / 2 - 0.045, t + H * y, d / 2 - 0.02, 0.004);
      // mixer, riser, rain head, hand shower on its hose
      const sx = x0 + w * 0.42, sz = z0 + 0.055, top = h - 0.1;
      k.rod([sx - 0.13, t + 0.95, sz], [sx + 0.13, t + 0.95, sz], 0.02, metal); for (const s of [-1, 1]) { k.rod([sx + s * 0.13, t + 0.95, sz], [sx + s * 0.175, t + 0.95, sz], 0.023, tint('#e9ebec', 'gloss')); k.rod([sx + s * 0.08, t + 0.95, z0 + 0.002], [sx + s * 0.08, t + 0.95, sz], 0.013, metal); }
      k.tube([[sx, t + 0.96, sz], [sx, top - 0.16, sz], [sx, top - 0.03, sz + 0.02], [sx, top, sz + 0.09], [sx, top, sz + 0.24]], 0.0105, metal);
      k.turn([[0, 0.034], [0.014, 0.03], [0.02, 0.012], [0.108, 0.008], [0.112, 0.004], [0.11, 0], [0, 0]].reverse(), metal, sx, top - 0.036, sz + 0.24, 36);
      for (let ring = 1; ring < 4; ring++) for (let i = 0; i < ring * 6; i++) { const a = (i / (ring * 6)) * Math.PI * 2; k.bit(0.004, 0.002, 0.004, tint('#3d4043'), sx + Math.cos(a) * ring * 0.029, top - 0.0375, sz + 0.24 + Math.sin(a) * ring * 0.029); }
      k.block(0.03, 0.035, 0.05, metal, sx, t + 1.32, sz + 0.012, 0.006); k.rod([sx, t + 1.26, sz + 0.036], [sx, t + 1.4, sz + 0.06], 0.0105, metal, 0.013); k.rod([sx, t + 1.4, sz + 0.05], [sx, t + 1.393, sz + 0.082], 0.036, metal, 0.042);
      k.tube([[sx, t + 1.26, sz + 0.036], [sx + 0.03, t + 0.95, sz + 0.05], [sx + 0.1, t + 0.55, sz + 0.05], [sx + 0.12, t + 0.62, sz + 0.03], [sx + 0.07, t + 0.93, sz]], 0.0062, tint('#c4c8ca', 'satin'));
      // a corner shelf with bottles
      const cx = x0 + 0.012, cz = z0 + 0.012, cy = t + 1.12;
      k.cut([[0, 0], [0.19, 0], [0.17, 0.08], [0.08, 0.17], [0, 0.19]].map(([a, b]) => [a, -b]), 0.008, metal, cx, cy, cz, -Math.PI / 2);
      k.bottle(0.026, 0.18, '#7f9186', cx + 0.045, cy + 0.004, cz + 0.045); k.bottle(0.022, 0.15, '#d8c7a8', cx + 0.11, cy + 0.004, cz + 0.04); k.block(0.05, 0.022, 0.032, tint('#efe6d4', 'satin'), cx + 0.045, cy + 0.004, cz + 0.112, 0.008);
      break;
    }
    case 'washer': {
      const m = shell(color), f = d / 2 - 0.022, metal = steel(), r = Math.min(w * 0.31, h * 0.21), y = h * 0.44, ph = Math.min(0.12, h * 0.15);
      for (const i of [-1, 1]) for (const j of [-1, 1]) k.cyl(0.018, 0.022, 0.02, tint('#1f2022'), i * (w / 2 - 0.05), 0, j * (d / 2 - 0.07), 0.002, 12);
      k.block(w, h - 0.04, d - 0.022, m, 0, 0.018, -0.011, 0.01); k.block(w, 0.026, d, m, 0, h - 0.026, 0, 0.006);
      k.panel(w - 0.012, h - 0.05 - ph - 0.1, [[0, 0], [0, 0.007], [0.005, 0.011]], m, 0, 0.112, f); k.panel(w - 0.012, 0.085, [[0, 0], [0, 0.007], [0.005, 0.011]], m, 0, 0.022, f); // front and kick plate
      const z = f + 0.011;
      k.dial([[r * 1.12, 0], [r * 1.12, 0.006], [r * 1.05, 0.02], [r * 0.96, 0.026], [r * 0.86, 0.022], [r * 0.8, 0.008]], metal, 0, y, z, 48);
      k.dial([[r * 0.81, 0.008], [r * 0.72, 0.0015], [0, 0.0015]], tint('#26292c', 'satin'), 0, y, z, 40);
      for (let ring = 1; ring < 5; ring++) for (let i = 0; i < ring * 6; i++) { const a = (i / (ring * 6)) * Math.PI * 2 + ring * 0.3; k.dial([[0.0042, 0], [0, 0.0004]], tint('#0c0d0e'), Math.cos(a) * ring * r * 0.16, y + Math.sin(a) * ring * r * 0.16, z + 0.0018, 6); } // the drum behind the glass
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.4; k.ball(r * 0.09, tint('#4b5055', 'satin'), Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, z + 0.002, 1, 1, 0.3); }
      const pane = k.dial([[r * 0.81, 0.01], [r * 0.68, 0.021], [r * 0.42, 0.029], [0, 0.032]], glass(0.14), 0, y, z, 40); pane.userData['noShadow'] = true;
      k.block(0.022, r * 0.5, 0.02, tint('#d9dbdc', 'satin'), r * 0.98, y - r * 0.25, z + 0.024, 0.006);
      const py = h - 0.028 - ph;
      k.panel(w - 0.012, ph - 0.004, [[0, 0], [0, 0.007], [0.005, 0.011]], tint('#eceded', 'satin'), 0, py, f);
      k.panel(w * 0.27, ph * 0.72, [[0, 0], [0, 0.003], [0.003, 0.005]], tint('#f6f6f5', 'satin'), -w * 0.33, py + ph * 0.13, z - 0.0005); k.bit(w * 0.12, 0.008, 0.002, tint('#b3b7ba'), -w * 0.33, py + ph * 0.2, z + 0.005); // the drawer for the powder
      k.dial([[0.029, 0], [0.029, 0.003], [0.024, 0.004], [0.022, 0.022], [0.019, 0.026], [0, 0.026]], metal, -w * 0.03, py + ph * 0.48, z, 28); k.bit(0.0024, 0.014, 0.001, tint('#26282b'), -w * 0.03, py + ph * 0.48 + 0.004, z + 0.0264);
      for (let i = 0; i < 11; i++) { const a = -2.2 + i * 0.44; k.bit(0.003, 0.003, 0.0008, tint('#7d8286'), -w * 0.03 + Math.sin(a) * 0.036, py + ph * 0.48 + Math.cos(a) * 0.036 - 0.0015, z + 0.0002); }
      k.bit(w * 0.2, ph * 0.42, 0.0012, DARK_GLASS, w * 0.21, py + ph * 0.36, z + 0.0002); for (let i = 0; i < 4; i++) k.bit(0.009, 0.016, 0.001, tint('#7fd6c2', 'gloss'), w * 0.21 + (i - 1.5) * 0.016, py + ph * 0.48, z + 0.001);
      for (let i = 0; i < 4; i++) k.dial([[0.0065, 0], [0.0065, 0.002], [0, 0.003]], metal, w * 0.21 + (i - 1.5) * 0.026, py + ph * 0.2, z, 10);
      break;
    }
  }
  return k.done(size);
}
