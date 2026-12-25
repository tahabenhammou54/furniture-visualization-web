import * as THREE from 'three';
import {
  accent, brass, cloth, darkWood, GAP, iron, isWoody, Kit, mat, mix, picture, screen, shade, silver, surface, tint, wood,
} from './furniture-kit';
import { blockGeometry, clamp, latheGeometry, LeafShape, P3, rand, tapered } from './furniture-shapes';

/**
 * Parametric furniture, put together in code: no assets, no licences, instant.
 * Real-world sizes (metres). Every model has its origin at the bottom centre, front facing +Z.
 *
 * A piece is built the way a joiner or an upholsterer would build it: cushions are separate and piped, tops are glued
 * up from boards, drawers sit in a carcass with a gap round them. All of it has to hold for any size the plan asks for.
 */

const MATTRESS = '#f4f1ea';

/** Simple abstract artwork for picture frames; `kind` picks one of three compositions. */
export function artwork(color: string, kind: number): THREE.MeshStandardMaterial {
  const key = `art:${color}:${kind}`;
  return mat(key, () => new THREE.MeshStandardMaterial({
    roughness: 0.85, map: picture(key, 512, 640, (g) => {
      const base = new THREE.Color(color), tone = (l: number, s = 0, h = 0) => `#${base.clone().offsetHSL(h, s, l).getHexString()}`, r = rand(color.length * 97 + kind * 31 + 13);
      g.fillStyle = '#f3ede1'; g.fillRect(0, 0, 512, 640);
      const disc = (x: number, y: number, rad: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill(); };
      const arch = (x: number, y: number, w: number, h: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x - w / 2, y - h + w / 2); g.arc(x, y - h + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w / 2, y); g.fill(); };
      if (kind === 0) {
        disc(340, 178, 92, tone(0.04, 0.05)); // sun over arches
        [[176, 420, 470], [176, 320, 412], [176, 220, 354], [176, 120, 296]].forEach(([x, w, h], i) => arch(x + 20, 600, w * 0.8, h, i % 2 ? '#f3ede1' : tone(-0.06 + i * 0.05, -0.1)));
        arch(410, 600, 120, 230, tone(-0.2, -0.12));
      } else if (kind === 1) {
        disc(256, 300, 178, tone(0.18, -0.15)); // a stem with leaves
        g.strokeStyle = tone(-0.24, -0.1); g.lineWidth = 6; g.beginPath(); g.moveTo(236, 600); g.quadraticCurveTo(280, 340, 262, 90); g.stroke();
        for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
          const y = 500 - i * 44, x = 254 + Math.sin(i * 0.7) * 10;
          g.save(); g.translate(x, y); g.rotate(s * (0.95 - i * 0.05)); g.fillStyle = tone(-0.18 + (i % 3) * 0.07, -0.08); g.beginPath(); g.ellipse(0, -58 + i * 3, 19, 58 - i * 3, 0, 0, Math.PI * 2); g.fill(); g.restore();
        }
      } else {
        const tones = [tone(0.1), tone(-0.14, -0.1), tone(0.24, -0.2), tone(-0.02, 0.05)]; // stacked stones
        [[250, 500, 170, 74], [286, 372, 128, 66], [236, 268, 104, 52], [270, 182, 70, 42]].forEach(([x, y, a, b], i) => { g.fillStyle = tones[i]; g.beginPath(); g.ellipse(x, y, a, b, (i % 2 ? -1 : 1) * 0.08, 0, Math.PI * 2); g.fill(); });
        g.strokeStyle = tone(-0.25, -0.15); g.lineWidth = 3; g.beginPath(); g.arc(256, 330, 236, 0.3, Math.PI * 1.5); g.stroke();
      }
      for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '70,60,50'},0.05)`; g.fillRect(r() * 512, r() * 640, 1 + r() * 5, 1 + r() * 5); } // the paper
    }),
  }));
}

/**
 * A framed picture or mirror, `y` its lower edge. The bars are `fw` wide and the pane lies a hair behind their inner
 * lip, at `fd / 2`: the engine lays an uploaded image or a live reflection exactly there.
 * The lip that looks in at the pane is matt and dark. Shiny like the rest of the frame, it caught the light and
 * sparkled along the bottom edge as the view moved.
 */
export function framed(k: Kit, w: number, h: number, d: number, frame: THREE.Material, pane: THREE.Material, x = 0, y = 0, fw = Math.min(0.05, w * 0.08), mount = false): void {
  const fd = Math.max(0.02, Math.min(0.04, d)), f = fd / 2, lip = Math.min(0.0035, fw * 0.12);
  k.frame(w, h, [[0, -f], [0, f - 0.002], [0.002, f], [fw * 0.18, f], [fw * 0.26, f - 0.0032], [fw * 0.42, f - 0.0005], [fw - lip, f - 0.0005]], frame, x, y);
  k.frame(w - 2 * (fw - lip), h - 2 * (fw - lip), [[0, f - 0.0005], [lip, f - 0.0045]], tint('#22201d'), x, y + fw - lip);
  if (mount) {
    // a white mount with a bevelled window in it
    const m = Math.min((w - 2 * fw) * 0.13, 0.07), W = w - fw * 1.6, H = h - fw * 1.6;
    k.frame(W, H, [[0, f - 0.0035], [m + fw * 0.2, f - 0.0035], [m + fw * 0.2 + 0.002, f - 0.0062]], tint('#f7f4ec'), x, y + fw * 0.8);
    k.sheet(w - 2 * fw - 2 * m, h - 2 * fw - 2 * m, pane, x, y + fw + m, f - 0.006);
  } else k.put(new THREE.BoxGeometry(w - fw, h - fw, 0.004).toNonIndexed(), pane, x, y + h / 2, f - 0.0035);
}

/** A flat screen standing upright, `y` its lower edge: the picture lies at `t / 2 + 0.002` at most (the engine puts an uploaded one just in front). */
export function television(k: Kit, w: number, h: number, t: number, y: number, rim: number): void {
  const f = t / 2, body = tint('#17181b', 'satin');
  k.block(w, h, t * 0.5, body, 0, y, f - t * 0.25, 0.004);
  k.block(w * 0.72, h * 0.62, t * 0.62, tint('#1d1e21'), 0, y + h * 0.12, f - t * 0.62, 0.01); // the works, behind the lower half
  k.sheet(w - rim, h - rim, screen(), 0, y + rim / 2, f + 0.0012);
  for (let i = 0; i < 5; i++) k.bit(w * 0.4, 0.004, 0.002, GAP, 0, y + h * (0.5 + i * 0.025), f - t * 0.93);
  k.bit(0.05, 0.004, 0.0012, tint('#8b8f94', 'satin'), 0, y + 0.0035, f + 0.0004);
}

/** A pattern for rugs in greys: the rug's own colour is multiplied in. `long` is how many times longer than wide it is. */
function rugMaterial(color: string, long: number): THREE.Material {
  const shape = clamp(Math.round(long * 4) / 4, 1, 4), key = `rug:${shape}`;
  return mat(`${key}:${color}`, () => new THREE.MeshPhysicalMaterial({
    color, roughness: 1, sheen: 0.8, sheenRoughness: 0.9, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.3),
    map: picture(key, Math.round(512 * Math.min(2, shape)), 512, (g) => {
      const W = g.canvas.width, H = 512, sx = W / (shape * 512), r = rand(23); // sx: how much the picture is squeezed along its length
      g.fillStyle = '#f4f3f1'; g.fillRect(0, 0, W, H);
      const inset = (m: number, fill: string) => { g.fillStyle = fill; g.fillRect(m * sx, m, W - 2 * m * sx, H - 2 * m); };
      inset(18, '#8f8a84'); inset(30, '#efece7'); inset(38, '#b9b3ab'); inset(66, '#f6f4f1'); inset(74, '#8f8a84'); inset(80, '#e9e5df');
      g.save(); g.beginPath(); g.rect(80 * sx, 80, W - 160 * sx, H - 160); g.clip();
      const step = 88, nx = Math.max(2, Math.round((shape * 512 - 160) / step)), dx = (W - 160 * sx) / nx, dy = (H - 160) / 4;
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= 4; j++) {
        const x = 80 * sx + i * dx, y = 80 + j * dy;
        const lozenge = (k: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x - (dx / 2) * k, y); g.lineTo(x, y - (dy / 2) * k); g.lineTo(x + (dx / 2) * k, y); g.lineTo(x, y + (dy / 2) * k); g.fill(); };
        lozenge(0.94, '#cfc9c1'); lozenge(0.7, '#f1eee9'); lozenge(0.42, '#9c958d'); lozenge(0.18, '#efece7');
      }
      g.restore();
      for (let x = 44; x < W - 44; x += 22 * sx) for (const y of [52, H - 52]) { g.fillStyle = '#efece7'; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
      for (let i = 0; i < 22; i++) { // worn in places
        const x = r() * W, y = r() * H, rad = 40 + r() * 90, l = g.createRadialGradient(x, y, 0, x, y, rad), c = r() > 0.4 ? '255,252,246' : '120,112,104';
        l.addColorStop(0, `rgba(${c},${0.14 + r() * 0.16})`); l.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = l; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      for (let y = 0; y < H; y += 4) { g.fillStyle = `rgba(60,54,48,${0.05 + r() * 0.05})`; g.fillRect(0, y, W, 1.6); }
    }),
  }));
}

/** Cupboard fronts are framed when they are painted and plain, with the grain showing, when they are wood. */
const painted = (color: string) => !isWoody(color);

/** Rows and columns of drawers in a carcass that stands on `y`. */
function chest(k: Kit, w: number, h: number, d: number, color: string, y: number, rows: number, cols: number, handle: 'pull' | 'knob'): void {
  const body = surface(color), t = 0.02, over = 0.008, metal = brass();
  k.block(w, 0.022, d, body, 0, y + h - 0.022, 0, 0.005);
  k.carcass(w - 2 * over, h - 0.022, d - over, body, 0, y, -over / 2, t);
  const W = w - 2 * over - 2 * t, H = h - 0.022 - 2 * t, dw = W / cols, dh = H / rows, z = d / 2 - over - 0.02;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = -W / 2 + dw * (c + 0.5), y0 = y + t + dh * r;
    k.front(dw - 0.006, dh - 0.006, body, x, y0 + 0.003, z, painted(color) && dh > 0.13);
    const at = z + (painted(color) && dh > 0.13 ? 0.0105 : 0.0185);
    if (handle === 'knob') for (const s of dw > 0.55 ? [-1, 1] : [0]) k.knob(metal, x + s * dw * 0.27, y0 + dh / 2, at);
    else k.pull(clamp(dw * 0.34, 0.08, 0.22), metal, x, y0 + dh / 2, at);
  }
}

export function buildProcedural(id: string, size: [number, number, number], color: string): THREE.Group {
  const [w, h, d] = size, k = new Kit(color);

  switch (id) {
    // ── Seating ──
    case 'sofa-3':
    case 'armchair': {
      const main = cloth(color), one = id === 'armchair';
      const legH = Math.min(0.12, h * 0.15), seat = h * 0.52, arm = clamp(w * (one ? 0.19 : 0.095), 0.1, 0.2), armH = h * 0.7, back = clamp(d * 0.2, 0.12, 0.2), pad = Math.min(0.17, seat * 0.38);
      k.legs(w, d, legH + 0.01, 0.022, darkWood(), 0.075, 0.018);
      k.soft(w - 0.03, seat - pad - legH + 0.02, d - 0.05, main, 0, legH, 0, { r: 0.022, crown: 0.02 });
      k.piping(w - 0.03, d - 0.05, 0.022, main, 0, legH + 0.016, 0);
      k.soft(w - 2 * arm + 0.03, h - legH - 0.03, back, main, 0, legH + 0.02, -d / 2 + back / 2, { r: 0.05, crown: 0.06 });
      for (const s of [-1, 1]) {
        k.soft(arm, armH - legH, d - 0.015, main, s * (w / 2 - arm / 2), legH + 0.004, -0.004, { r: arm * 0.36, crown: 0.1 });
        k.piping(arm * 0.735, armH - legH - arm * 0.2, arm * 0.27, main, s * (w / 2 - arm / 2), (armH + legH) / 2 + 0.004, d / 2 - 0.0115 - arm * 0.1, false); // the seam round the front of the arm
      }
      const inside = w - 2 * arm, n = one ? 1 : clamp(Math.round(inside / 0.65), 2, 5), cw = inside / n, z0 = -d / 2 + back;
      for (let i = 0; i < n; i++) {
        const x = -inside / 2 + cw * (i + 0.5);
        k.cushion(cw - 0.006, pad, d - back + 0.004, main, x, seat - pad, (z0 + d / 2) / 2, { r: 0.04, crown: 0.2, seed: i });
        k.backCushion(cw - 0.012, h - seat + 0.03, Math.min(0.19, d * 0.24), main, x, seat - 0.012, z0 + Math.min(0.13, d * 0.16), 0.17, 0, i * 3 + 1);
      }
      const p = Math.min(0.43, (h - seat) * 1.12), soft = cloth(accent(color), 'linen'), zp = z0 + Math.min(0.31, d * 0.35);
      if (one) k.pillow(p * 0.98, p * 0.7, 0.13, soft, inside * 0.02, seat + 0.012, zp, -0.3, 0.06, 0.03, 4);
      else {
        k.pillow(p, p, 0.15, soft, -inside / 2 + p * 0.52, seat + 0.004, zp, -0.32, 0.3, 0.05, 1);
        if (w > 1.7) { k.pillow(p, p, 0.15, soft, inside / 2 - p * 0.5, seat + 0.004, zp, -0.32, -0.28, -0.06, 2); k.pillow(p * 1.1, p * 0.68, 0.12, main, inside / 2 - p * 1.02, seat + 0.004, zp + 0.09, -0.3, -0.12, 0.04, 3); }
      }
      break;
    }
    case 'sofa-l': {
      // the long side runs along the wall; the corner and the seat that comes forward are on the right
      const main = cloth(color), legH = Math.min(0.1, h * 0.12), seat = h * 0.51, back = clamp(d * 0.13, 0.13, 0.2), deep = Math.min(0.95, d * 0.6), arm = clamp(w * 0.07, 0.12, 0.18), pad = Math.min(0.17, seat * 0.38), zb = -d / 2 + back, xr = w / 2 - back;
      const spots: [number, number][] = [[-w / 2 + 0.07, -d / 2 + 0.07], [-w / 2 + 0.07, -d / 2 + deep - 0.07], [w / 2 - deep + 0.07, d / 2 - 0.07], [w / 2 - 0.07, d / 2 - 0.07], [w / 2 - 0.07, -d / 2 + 0.07]];
      for (const [x, z] of spots) k.leg(x, z, legH + 0.01, 0.021, darkWood(), 0.012);
      const base = seat - pad - legH + 0.02, o = { r: 0.022, crown: 0.01 };
      k.soft(w - 0.02, base, deep - 0.02, main, 0, legH, -d / 2 + deep / 2, o);
      k.soft(deep - 0.02, base, d - deep + 0.04, main, w / 2 - deep / 2, legH, deep / 2 - 0.02, o);
      k.soft(w - 0.02, h - legH - 0.03, back, main, 0, legH + 0.02, -d / 2 + back / 2, { r: 0.05, crown: 0.04 });
      k.soft(back, h - legH - 0.034, d - 0.02, main, w / 2 - back / 2, legH + 0.02, 0, { r: 0.05, crown: 0.04 });
      k.soft(arm, h * 0.7 - legH, deep, main, -w / 2 + arm / 2, legH + 0.004, -d / 2 + deep / 2, { r: arm * 0.36, crown: 0.1 });
      k.piping(arm * 0.735, h * 0.7 - legH - arm * 0.2, arm * 0.27, main, -w / 2 + arm / 2, (h * 0.7 + legH) / 2 + 0.004, -d / 2 + deep - arm * 0.1, false);
      const run = w - arm - deep, n = clamp(Math.round(run / 0.72), 1, 4), cw = run / n, t = 0.18;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + arm + cw * (i + 0.5);
        k.cushion(cw - 0.006, pad, deep - back + 0.004, main, x, seat - pad, zb + (deep - back) / 2, { r: 0.04, crown: 0.18, seed: i });
        k.backCushion(cw - 0.012, h - seat + 0.03, t, main, x, seat - 0.012, zb + 0.12, 0.17, 0, i * 3 + 1);
      }
      const corner = deep - back, long = d - deep;
      k.cushion(corner - 0.006, pad, corner - 0.004, main, w / 2 - deep + corner / 2, seat - pad, zb + corner / 2, { r: 0.04, crown: 0.16, seed: 7 });
      k.cushion(corner - 0.006, pad, long + 0.004, main, w / 2 - deep + corner / 2, seat - pad, d / 2 - long / 2, { r: 0.04, crown: 0.18, seed: 8 });
      k.backCushion(corner - t * 0.9, h - seat + 0.03, t, main, w / 2 - deep + (corner - t * 0.9) / 2 + 0.01, seat - 0.012, zb + 0.12, 0.17, 0, 9);
      const side = d - back - 0.1, m = clamp(Math.round(side / 0.75), 1, 3);
      for (let i = 0; i < m; i++) k.backCushion(side / m - 0.012, h - seat + 0.03, t, main, xr - 0.12, seat - 0.012, zb + 0.03 + (side / m) * (i + 0.5), 0.17, -Math.PI / 2, 11 + i);
      const p = Math.min(0.42, (h - seat) * 1.1), soft = cloth(accent(color), 'linen');
      k.pillow(p, p, 0.15, soft, -w / 2 + arm + p * 0.52, seat + 0.004, zb + 0.3, -0.32, 0.3, 0.05, 1);
      k.pillow(p, p, 0.15, soft, xr - 0.32, seat + 0.004, zb + 0.34, -0.3, -0.78, 0.02, 2);
      k.pillow(p * 1.1, p * 0.68, 0.12, main, xr - 0.42, seat + 0.004, zb + 0.44, -0.28, -0.72, 0.03, 3);
      break;
    }
    case 'chair': {
      const f = surface(color), seat = Math.min(0.47, h * 0.545), t = 0.028, zb = -d / 2 + 0.045, x0 = w / 2 - 0.028;
      for (const s of [-1, 1]) {
        k.rod([s * (w / 2 - 0.022), 0.002, d / 2 - 0.022], [s * (w / 2 - 0.04), seat - t, d / 2 - 0.045], 0.012, f, 0.018);
        k.tube([[s * (w / 2 - 0.022), 0.012, -d / 2 + 0.024], [s * x0, seat * 0.55, zb - 0.006], [s * x0, seat + 0.03, zb], [s * x0, h * 0.8, zb - 0.012], [s * (x0 - 0.004), h - 0.025, -d / 2 + 0.018]], 0.0155, f);
        k.rod([s * (w / 2 - 0.028), seat * 0.42, d / 2 - 0.032], [s * (x0 + 0.002), seat * 0.48, zb - 0.01], 0.0085, f); // stretchers
        k.bit(0.016, 0.05, d - 0.1, f, s * (w / 2 - 0.04), seat - t - 0.05, 0);
      }
      k.rod([-w / 2 + 0.03, seat * 0.45, -0.004], [w / 2 - 0.03, seat * 0.45, -0.004], 0.0085, f);
      k.bit(w - 0.1, 0.05, 0.016, f, 0, seat - t - 0.05, d / 2 - 0.045);
      k.bit(w - 0.08, 0.05, 0.016, f, 0, seat - t - 0.05, zb);
      k.block(w - 0.01, t, d - 0.03, f, 0, seat - t, 0.013, 0.009);
      k.cushion(w - 0.05, 0.04, d - 0.1, cloth('#d9d2c5'), 0, seat - 0.004, 0.026, { r: 0.014, crown: 0.5 }, 0.003);
      const top = h * 0.115, bow = 0.028;
      k.rail(w - 0.02, top, 0.02, bow, f, 0, h - top - 0.004, -d / 2 + 0.012, -0.06, 0.008);
      const n = clamp(Math.round((w - 0.1) / 0.062), 3, 9), span = w - 0.12;
      for (let i = 0; i < n; i++) {
        const x = -span / 2 + (span * i) / (n - 1), b = bow * Math.pow(x / (w / 2), 2);
        k.rod([x, seat - 0.004, zb + 0.004], [x, h - top * 0.6, -d / 2 + 0.012 + b], 0.0072, f, 0.006);
      }
      break;
    }
    case 'stool': {
      const m = surface(color), r = Math.min(w, d) / 2, foot = h * 0.32;
      k.turn([[0, h - 0.042], [r * 0.82, h - 0.042], [r * 0.97, h - 0.032], [r, h - 0.022], [r, h - 0.012], [r * 0.97, h - 0.002], [r * 0.9, h], [r * 0.6, h - 0.006], [0, h - 0.009]], m); // hollowed a little, to sit in
      const at = (a: number, y: number): P3 => { const q = r * (0.94 - (y / h) * 0.34); return [Math.cos(a) * q, y, Math.sin(a) * q]; };
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        k.rod(at(a, 0.003), at(a, h - 0.04), 0.0125, m, 0.0175);
        if (i % 2) k.rod(at(a, foot + 0.07), at(a + Math.PI, foot + 0.07), 0.009, m);
      }
      k.ring(r * (0.94 - (foot / h) * 0.34), 0.0075, iron(), 0, foot, 0);
      break;
    }
    case 'bench': {
      const m = surface(color), n = clamp(Math.round(d / 0.13), 2, 4), each = (d + 0.008) / n, legH = h - 0.032;
      for (let i = 0; i < n; i++) k.block(w, 0.032, each - 0.008, m, 0, legH, -d / 2 + each * (i + 0.5) - 0.004, 0.006);
      for (const s of [-1, 1]) {
        const x = s * (w / 2 - Math.min(0.17, w * 0.13));
        k.block(0.045, 0.045, d - 0.05, m, x, legH - 0.045, 0, 0.004);
        for (const z of [-1, 1]) k.put(tapered(blockGeometry(0.044, legH - 0.004, 0.05, 0.005), legH, 0.66), m, x + s * 0.014, legH / 2, z * (d / 2 - 0.055), z * 0.09, 0, s * 0.07);
        k.rod([x + s * 0.02, legH * 0.36, -d / 2 + 0.05], [x + s * 0.02, legH * 0.36, d / 2 - 0.05], 0.011, m);
      }
      k.rod([-w / 2 + Math.min(0.17, w * 0.13), legH * 0.36, 0], [w / 2 - Math.min(0.17, w * 0.13), legH * 0.36, 0], 0.012, m);
      break;
    }
    case 'ottoman': {
      const m = cloth(color), legH = Math.min(0.07, h * 0.18);
      if (Math.abs(w - d) < 0.1) {
        // a round pouf in upright channels, drawn in at a button
        const r = Math.min(w, d) / 2, n = clamp(Math.round(r * 52), 10, 22), hh = h - legH;
        const side = [[0.9, 0], [0.97, 0.04], [1, 0.14], [1, 0.72], [0.985, 0.86], [0.93, 0.95], [0.82, 0.99], [0.6, 1], [0.3, 0.99], [0.06, 0.95]];
        k.skin(n * 4, side.length - 1, true, (u, v) => {
          const i = Math.round(v * (side.length - 1)), a = u * Math.PI * 2, [q, y] = side[i], c = Math.abs(Math.cos((a * n) / 2));
          return [Math.sin(a) * q * r * (1 - 0.045 * Math.pow(c, 6) * (i < 8 ? 1 : 0.4)), legH + y * hh - (i > 5 && i < 9 ? 0.006 * Math.pow(c, 6) : 0), Math.cos(a) * q * r * (1 - 0.045 * Math.pow(c, 6) * (i < 8 ? 1 : 0.4))];
        }, m);
        k.ball(r * 0.085, m, 0, legH + hh * 0.965, 0, 1, 0.4, 1);
        k.ring(r * 0.93, 0.006, m, 0, legH + 0.004, 0);
        k.cyl(r * 0.88, r * 0.84, legH, darkWood(), 0, 0, 0, 0.004);
      } else {
        k.legs(w, d, legH + 0.012, 0.02, darkWood(), 0.06, 0.012);
        k.cushion(w, (h - legH) * 0.62, d, m, 0, legH, 0, { r: 0.025, crown: 0.02 });
        k.cushion(w, (h - legH) * 0.4, d, m, 0, h - (h - legH) * 0.4, 0, { r: 0.035, crown: 0.16 });
        const nx = clamp(Math.round(w / 0.28), 1, 6), nz = clamp(Math.round(d / 0.28), 1, 4);
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.ball(0.014, m, w * ((i + 0.5) / nx - 0.5), h - 0.008, d * ((j + 0.5) / nz - 0.5), 1, 0.5, 1);
      }
      break;
    }

    // ── Tables ──
    case 'coffee-table': {
      const m = surface(color), wd = isWoody(color), top = 0.03, legH = h - top;
      k.boards(w, top, d, m, 0, legH, 0, wd, 0.15);
      for (const s of [-1, 1]) { k.block(w - 0.2, 0.05, 0.018, m, 0, legH - 0.05, s * (d / 2 - 0.07)); k.block(0.018, 0.05, d - 0.2, m, s * (w / 2 - 0.08), legH - 0.05, 0); }
      k.legs(w, d, legH, 0.024, m, 0.075, 0.022, wd ? brass() : undefined);
      const y = h * 0.3, inset = 0.115, n = clamp(Math.round((d - 2 * inset) / 0.055), 3, 12), each = (d - 2 * inset) / n;
      for (const s of [-1, 1]) k.block(0.02, 0.024, d - 2 * inset + 0.09, m, s * (w / 2 - 0.09), y, 0);
      for (let i = 0; i < n; i++) k.block(w - 0.17, 0.012, each - 0.014, m, 0, y + 0.022, -d / 2 + inset + each * (i + 0.5), 0.002); // a slatted shelf
      break;
    }
    case 'dining-table': {
      const m = surface(color), under = isWoody(color) ? m : darkWood(), top = 0.032, legH = h - top, t = clamp(Math.min(w, d) * 0.075, 0.05, 0.08), x = w / 2 - t / 2 - 0.05, z = d / 2 - t / 2 - 0.05;
      k.boards(w, top, d, m, 0, legH, 0, isWoody(color), 0.17);
      for (const s of [-1, 1]) { k.block(2 * x - t, 0.085, 0.022, under, 0, legH - 0.085, s * (z + 0.006)); k.block(0.022, 0.085, 2 * z - t, under, s * (x + 0.006), legH - 0.085, 0); }
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        k.block(t, 0.1, t, under, i * x, legH - 0.1, j * z, 0.004);
        k.put(tapered(blockGeometry(t, legH - 0.1, t, 0.005), legH - 0.1, 0.58), under, i * x, (legH - 0.1) / 2, j * z);
      }
      break;
    }
    case 'round-table': {
      const m = surface(color), base = isWoody(color) ? m : darkWood(), r = Math.min(w, d) / 2, top = 0.032, y = h - top, reach = r * 0.62;
      k.turn([[0, y], [r * 0.93, y], [r - 0.006, y + 0.014], [r, y + 0.02], [r, h - 0.005], [r - 0.005, h], [0, h]], m);
      k.cyl(r * 0.36, r * 0.32, 0.022, base, 0, y - 0.022, 0, 0.004);
      const b = y - 0.022;
      k.turn([[0.062, 0.13], [0.066, 0.15], [0.05, 0.17], [0.043, 0.2], [0.05, b * 0.46], [0.046, b * 0.62], [0.034, b * 0.72], [0.036, b * 0.76], [0.052, b * 0.78], [0.052, b * 0.8], [0.036, b * 0.82], [0.042, b * 0.92], [0.07, b]], base, 0, 0, 0, 24);
      k.cyl(0.062, 0.062, 0.09, base, 0, 0.05, 0, 0.004);
      for (let i = 0; i < 4; i++) {
        // curved feet, cut from a board
        k.group(() => k.cut([[0.03, 0.06], [0.03, 0.17], [0.1, 0.165], [reach * 0.55, 0.095], [reach * 0.9, 0.045], [reach, 0.032], [reach, 0], [reach * 0.82, 0], [reach * 0.5, 0.045], [0.1, 0.075]], 0.044, base), 0, 0, 0, 0, (i / 4) * Math.PI * 2 + Math.PI / 4);
      }
      break;
    }
    case 'desk': {
      const m = surface(color), metal = iron(), top = 0.03, legH = h - top, box = Math.min(0.42, w * 0.34), t = 0.028, xl = -w / 2 + 0.05, dz = d / 2 - 0.05;
      k.boards(w, top, d, m, 0, legH, 0, isWoody(color), 0.2);
      for (const z of [-dz, dz]) k.block(t, legH, t, metal, xl, 0, z, 0.003); // a steel frame on the left, drawers on the right
      for (const y of [0.0, legH - t]) k.block(t, t, 2 * dz, metal, xl, y, 0, 0.003);
      k.block(w - box - 0.08, 0.02, 0.02, metal, -box / 2, legH - 0.03, dz - 0.03);
      k.block(w - box - 0.08, Math.min(0.3, legH * 0.42), 0.014, m, -box / 2, legH - Math.min(0.3, legH * 0.42), -dz + 0.02);
      const x = w / 2 - box / 2 - 0.012, dd = d - 0.05, y0 = 0.05, hh = legH - y0;
      k.bit(box - 0.05, y0, dd - 0.08, GAP, x, 0, -0.01);
      k.carcass(box, hh, dd, m, x, y0, 0, 0.018);
      const rows = [0.44, 0.28, 0.28], W = box - 0.036, H = hh - 0.036;
      let y = y0 + 0.018;
      for (const part of rows) { k.front(W - 0.005, H * part - 0.005, m, x, y + 0.0025, dd / 2 - 0.02); k.pull(Math.min(0.16, W * 0.45), metal, x, y + H * part - Math.min(0.055, H * part * 0.3), dd / 2 - 0.002); y += H * part; }
      k.turn([[0.03, 0], [0.03, 0.002], [0.02, 0.0025], [0.019, 0.0005], [0, 0.0005]], tint('#2b2a29', 'satin'), xl + 0.16, h - 0.0005, -dz + 0.05, 18); // where the cables go through
      break;
    }

    // ── Beds ──
    case 'bed-double':
    case 'bed-single': {
      const twin = id === 'bed-double' && w > 1.15, frame = cloth(shade(color, 0.8)), sheet = cloth(MATTRESS, 'linen'), duvet = cloth(color, 'linen'), throwC = cloth(accent(color), 'boucle');
      const legH = 0.09, rail = 0.28, matH = 0.23, head = 0.1, zh = -d / 2 + head, len = d - head - 0.02, top = rail + matH - 0.06, mid = zh + len / 2;
      k.legs(w, d, legH + 0.012, 0.024, darkWood(), 0.09, 0.008);
      k.soft(w, rail - legH, d - 0.03, frame, 0, legH, 0.012, { r: 0.025, crown: 0.02, cut: 0.4 });
      k.piping(w, d - 0.03, 0.025, frame, 0, rail - 0.006, 0.012);
      // headboard: a padded border round upright channels
      const n = clamp(Math.round(w / 0.17), 4, 14), cw = (w - 0.06) / n, y0 = rail - 0.05;
      k.block(w, h - 0.09, head * 0.5, frame, 0, 0.09, -d / 2 + head * 0.25, 0.012);
      for (let i = 0; i < n; i++) k.soft(cw + 0.001, h - y0 - 0.03, head * 0.66, frame, -w / 2 + 0.03 + cw * (i + 0.5), y0, -d / 2 + head * 0.6, { r: head * 0.3, crown: 0.16, cut: 0.6 });
      k.soft(w, 0.045, head * 0.82, frame, 0, h - 0.045, -d / 2 + head * 0.41, { r: 0.02, crown: 0.05, cut: 0.5 });
      k.cushion(w - 0.05, matH, len, sheet, 0, rail - 0.06, mid, { r: 0.045, crown: 0.05, wrinkle: 0.002, cut: 0.3 }, 0.005);
      // the duvet lies over the mattress and hangs down its sides; its top edge is folded back
      const dl = len * 0.66, over = 0.05, hang = matH * 0.86, zf = zh + len + 0.012;
      k.soft(w + 0.012, hang + over, dl, duvet, 0, top + over - hang - over + 0.01, zf - dl / 2, { r: 0.05, crown: 0.13, wrinkle: 0.009, folds: 0.008, cut: 0.075, seed: 3 });
      k.soft(w + 0.018, hang * 0.84 + over, 0.24, sheet, 0, top - hang * 0.84 + 0.022, zf - dl + 0.06, { r: 0.045, crown: 0.09, wrinkle: 0.005, folds: 0.006, cut: 0.11, seed: 5 });
      // a throw across the foot, with tassels
      const td = Math.min(0.46, len * 0.23), tz = zf - 0.13 - td / 2;
      k.soft(w + 0.03, hang * 0.92 + over, td, throwC, 0, top - hang * 0.92 + 0.028, tz, { r: 0.05, crown: 0.1, wrinkle: 0.007, folds: 0.005, cut: 0.09, seed: 9 });
      for (const s of [-1, 1]) for (let i = 0; i < 12; i++) k.rod([s * (w / 2 + 0.008), top - hang * 0.92 + 0.05, tz + (i / 11 - 0.5) * (td - 0.07)], [s * (w / 2 + 0.01), top - hang * 0.92 - 0.012, tz + (i / 11 - 0.5) * (td - 0.06)], 0.0035, throwC);
      const m = twin ? 2 : 1, pw = (w - 0.1) / m, ph = 0.42, py = top + 0.012;
      for (let i = 0; i < m; i++) {
        const x = -w / 2 + 0.05 + pw * (i + 0.5);
        k.pillow(Math.min(0.78, pw - 0.02), ph, 0.17, duvet, x, py, zh + 0.12, -0.42, 0, 0, i + 2);
        k.pillow(Math.min(0.74, pw - 0.05), ph * 0.9, 0.17, sheet, x + (i ? -0.01 : 0.012), py + 0.004, zh + 0.27, -0.78, 0, i ? 0.02 : -0.02, i + 5, false);
      }
      k.pillow(twin ? 0.54 : 0.42, 0.3, 0.13, throwC, 0.01, py + 0.014, zh + 0.46, -0.62, 0, 0.02, 8);
      break;
    }

    // ── Storage ──
    case 'nightstand':
    case 'dresser': {
      const legH = id === 'dresser' ? Math.min(0.13, h * 0.17) : Math.min(0.15, h * 0.27), legsOf = isWoody(color) ? surface(color) : darkWood();
      k.legs(w, d, legH + 0.004, 0.019, legsOf, 0.055, 0.016, brass());
      for (const s of [-1, 1]) k.block(w - 0.1, 0.022, 0.016, legsOf, 0, legH - 0.02, s * (d / 2 - 0.055));
      if (id === 'dresser') chest(k, w, h - legH, d, color, legH, clamp(Math.round((h - legH) / 0.23), 2, 6), w > 0.9 ? (w > 1.9 ? 3 : 2) : 1, 'pull');
      else if (h - legH < 0.3) chest(k, w, h - legH, d, color, legH, 1, 1, 'knob');
      else {
        // a shallow drawer over a deep one
        const body = surface(color), t = 0.018, H = h - legH, dh = clamp(H * 0.4, 0.12, 0.2);
        k.block(w, 0.022, d, body, 0, h - 0.022, 0, 0.005);
        k.carcass(w - 0.016, H - 0.022, d - 0.008, body, 0, legH, -0.004, t);
        k.front(w - 0.058, dh - 0.006, body, 0, h - 0.022 - t - dh + 0.002, d / 2 - 0.028, painted(color));
        k.knob(brass(), 0, h - 0.022 - t - dh / 2, d / 2 - 0.028 + (painted(color) ? 0.0105 : 0.0185));
        k.front(w - 0.058, H - 0.022 - 2 * t - dh - 0.006, body, 0, legH + t + 0.003, d / 2 - 0.028, painted(color));
        k.knob(brass(), 0, legH + t + (H - 0.022 - 2 * t - dh) / 2, d / 2 - 0.028 + (painted(color) ? 0.0105 : 0.0185));
      }
      break;
    }
    case 'wardrobe': {
      const body = surface(color), metal = painted(color) ? brass() : iron(), plinth = 0.07, crown = 0.03, n = clamp(Math.round(w / 0.5), 1, 8), t = 0.02, W = w - 0.012, D = d - 0.012;
      k.block(W - 0.03, plinth, D - 0.05, body, 0, 0, -0.012);
      k.carcass(W, h - plinth - crown, D, body, 0, plinth, -0.004, t);
      for (const m of k.frame(w, d, [[0, 0], [0, 0.012], [0.006, 0.018], [0.006, crown - 0.004], [0.012, crown]], body)) { m.rotation.x = -Math.PI / 2; m.position.set(0, h - crown, 0); } // a moulding, laid down round the top
      k.bit(w - 0.022, 0.004, d - 0.022, body, 0, h - 0.0045, 0);
      const H = h - plinth - crown - 2 * t, low = h > 1.7 ? Math.min(0.24, H * 0.14) : 0, dw = (W - 2 * t) / n, z = D / 2 - 0.024, y0 = plinth + t, face = painted(color) ? 0.0105 : 0.0185;
      for (let i = 0; i < n; i++) {
        const x = -(W - 2 * t) / 2 + dw * (i + 0.5), hinge = n === 1 ? -1 : i % 2 ? 1 : -1;
        k.front(dw - 0.005, H - low - 0.005, body, x, y0 + low + 0.0025, z, painted(color));
        const hx = x - hinge * (dw / 2 - Math.min(0.032, dw * 0.1));
        k.pull(Math.min(0.32, H * 0.18), metal, hx, clamp(h * 0.5, 0.4, 1.15), z + 0.018, true, 0.006);
        if (!painted(color)) for (const g of [0.36, 0.64]) k.bit(0.0035, H - low - 0.08, 0.001, tint(shade(color, 0.32)), x - dw / 2 + dw * g, y0 + low + 0.04, z + 0.0184); // grooves
      }
      if (low) { const m = Math.max(1, Math.round(n / 2)), lw = (W - 2 * t) / m; for (let i = 0; i < m; i++) { const x = -(W - 2 * t) / 2 + lw * (i + 0.5); k.front(lw - 0.005, low - 0.005, body, x, y0 + 0.0025, z, painted(color)); k.pull(Math.min(0.24, lw * 0.3), metal, x, y0 + low / 2, z + face); } }
      break;
    }
    case 'bookshelf': {
      const m = surface(color), t = 0.024, plinth = 0.06, rows = clamp(Math.round((h - plinth) / 0.36), 1, 9), gap = (h - plinth - t) / rows, r = rand(Math.round(w * 1000) + Math.round(h * 100)), W = w - 2 * t;
      for (const s of [-1, 1]) k.block(t, h, d, m, s * (w / 2 - t / 2), 0, 0);
      k.block(W + 0.004, t, d - 0.002, m, 0, h - t, 0);
      k.bit(W + 0.004, h - 0.02, 0.008, m, 0, 0.01, -d / 2 + 0.006);
      k.block(W + 0.002, plinth, 0.018, m, 0, 0, d / 2 - 0.022);
      const deep = Math.min(0.23, d * 0.72);
      for (let i = 0; i < rows; i++) {
        const y = plinth + gap * i;
        k.block(W + 0.002, 0.02, d - 0.012, m, 0, y + 0.001, 0.003);
        const y0 = y + 0.021, room = gap - 0.045, z = d / 2 - deep / 2 - 0.035;
        // each shelf is filled another way: a full row, a row and a pile, a pot, a box
        const kind = (i + Math.floor(w * 10)) % 4, L = -W / 2 + 0.012, R = W / 2 - 0.012;
        if (kind === 0) {
          const end = k.books(L, R - Math.min(0.2, W * 0.24), y0, Math.min(0.27, room), deep, z, r);
          k.book(0.026, Math.min(0.24, room * 0.9), deep * 0.9, '#8c3b2f', end + 0.05, y0 + 0.004, z, 0.2);
        } else if (kind === 1) {
          k.pile(Math.min(0.24, W * 0.4), deep, Math.min(0.12, room * 0.5), 4, L + Math.min(0.24, W * 0.4) / 2 + 0.01, y0, z, r);
          k.books(L + Math.min(0.24, W * 0.4) + 0.05, R - 0.01, y0, Math.min(0.26, room), deep, z, r);
        } else if (kind === 2) {
          const q = Math.min(0.055, room * 0.22), soil = k.pot(q, q * 1.7, '#d9cfc2', R - q - 0.03, y0, z);
          for (let j = 0; j < 14; j++) k.leaf([R - q - 0.03, soil, z], j * 2.4, 0.35 + r() * 0.95, 0.02, Math.min(0.13, room * 0.42) * (0.7 + r() * 0.3), 0.034, 0.7, j % 3 ? '#4f7a4a' : '#6a9360', { rows: 5 });
          k.books(L, R - q * 2 - Math.min(0.22, W * 0.25), y0, Math.min(0.27, room), deep, z, r);
        } else {
          const bw = Math.min(0.3, W * 0.42), bh = Math.min(0.19, room * 0.75);
          k.block(bw, bh, deep + 0.02, tint('#c9bba4'), L + bw / 2 + 0.01, y0, z, 0.006); // a linen box with a label
          k.block(bw + 0.008, bh * 0.24, deep + 0.026, tint('#bcad94'), L + bw / 2 + 0.01, y0 + bh * 0.78, z, 0.005);
          k.bit(0.07, 0.034, 0.002, tint('#f4f0e6'), L + bw / 2 + 0.01, y0 + bh * 0.32, z + deep / 2 + 0.0105);
          k.books(L + bw + 0.04, R - 0.03, y0, Math.min(0.25, room), deep, z, r);
        }
      }
      break;
    }
    case 'tv-unit': {
      const body = surface(color), legH = Math.min(0.13, h * 0.24), H = h - legH, t = 0.02, metal = iron(), bays = w > 1.1 ? 3 : 2, W = w - 2 * t, dw = W / bays, z = d / 2 - 0.026;
      for (const s of [-1, 1]) {
        const x = s * (w / 2 - Math.min(0.16, w * 0.1));
        for (const zz of [-1, 1]) k.block(0.02, legH, 0.02, metal, x, 0, zz * (d / 2 - 0.05));
        k.block(0.02, 0.016, d - 0.1, metal, x, 0, 0);
      }
      k.block(w, 0.024, d, body, 0, h - 0.024, 0, 0.004);
      k.carcass(w - 0.006, H - 0.024, d - 0.01, body, 0, legH, -0.004, t);
      const ih = H - 0.024 - 2 * t;
      for (let i = 0; i < bays; i++) {
        const x = -W / 2 + dw * (i + 0.5), y = legH + t;
        if (bays === 3 && i === 1) {
          // the middle bay is open: a shelf, a set-top box, a console and its wires' dark
          for (const s of [-1, 1]) k.block(0.016, ih + 0.004, 0.02, body, x + s * dw / 2, y - 0.002, z, 0.002);
          k.block(dw - 0.02, 0.016, 0.03, body, x, y + ih * 0.52, z);
          const dev = tint('#1d1e20', 'satin');
          k.block(dw * 0.6, Math.min(0.05, ih * 0.2), 0.02, dev, x - dw * 0.06, y + 0.004, z + 0.002, 0.004);
          for (let j = 0; j < 4; j++) k.bit(0.012, 0.004, 0.002, tint(j ? '#6d7378' : '#6fc28a', 'satin'), x + dw * (0.08 + j * 0.04), y + 0.004 + Math.min(0.05, ih * 0.2) * 0.42, z + 0.0125);
          k.block(dw * 0.42, Math.min(0.07, ih * 0.3), 0.02, tint('#e9e9e7', 'satin'), x + dw * 0.1, y + ih * 0.52 + 0.017, z + 0.002, 0.006);
          k.pile(Math.min(0.16, dw * 0.3), 0.024, Math.min(0.06, ih * 0.26), 3, x - dw * 0.28, y + ih * 0.52 + 0.017, z, rand(5));
        } else {
          // fluted doors: half-round ribs side by side
          const fw = dw - 0.006, n = Math.max(6, Math.round(fw / 0.03)), rib = fw / n;
          k.front(fw, ih - 0.006, body, x, y + 0.003, z, false, 0.012);
          for (let j = 0; j < n; j++) k.put(latheGeometry([[rib * 0.47, 0], [rib * 0.47, ih - 0.012]], 5, 0.6, Math.PI, -Math.PI / 2), body, x - fw / 2 + rib * (j + 0.5), y + 0.006, z + 0.0095);
        }
      }
      break;
    }

    // ── Everything else ──
    case 'tv': {
      const sh = h * 0.88, y = h - sh, body = tint('#17181b', 'satin');
      television(k, w, sh, 0.035, y, 0.02);
      for (const s of [-1, 1]) {
        const x = s * w * 0.36, dz = Math.max(0.09, d * 1.1);
        k.rod([x, 0.006, dz], [x, y + 0.012, 0], 0.006, body); k.rod([x, 0.006, -dz], [x, y + 0.012, 0], 0.006, body);
        for (const z of [-dz, dz]) k.cyl(0.009, 0.009, 0.006, tint('#101113'), x, 0, z, 0, 8);
      }
      break;
    }
    case 'rug': {
      // a woven field with borders, a bound edge, and a fringe at its two short ends
      const alongX = w >= d, long = Math.max(w, d), wide = Math.min(w, d), fringe = Math.min(0.055, long * 0.04), t = Math.max(0.008, h), L = long - 2 * fringe, turn = alongX ? 0 : Math.PI / 2, m = rugMaterial(color, L / wide), edge = tint(shade(color, 0.72));
      k.group(() => {
        k.put(new THREE.PlaneGeometry(L - 0.012, wide - 0.012).toNonIndexed(), m, 0, t, 0, -Math.PI / 2);
        k.block(L, t - 0.0008, wide, edge, 0, 0, 0, 0.004);
        const n = clamp(Math.round(wide / 0.026), 12, 90), r = rand(7);
        for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
          const z = (i / (n - 1) - 0.5) * (wide - 0.014), out = fringe * (0.82 + r() * 0.18);
          k.put(new THREE.BoxGeometry(out, 0.004, 0.0085).toNonIndexed(), tint(i % 2 ? '#efe8da' : '#e4dac8'), s * (L / 2 + out / 2 - 0.002), 0.003, z, 0, (r() - 0.5) * 0.24, 0);
        }
      }, 0, 0, 0, 0, turn);
      k.g.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.castShadow = false; });
      break;
    }
    case 'plant': {
      const r = Math.min(w, d) / 2, potR = Math.min(r * 0.62, h * 0.16), potH = clamp(h * 0.26, 0.08, 0.36), q = rand(17), room = h - potH;
      const soil = k.pot(potR, potH, '#e2d9cb'), shape: LeafShape = { rows: 11, notch: 0.34, belly: 0.72 };
      const n = 17;
      for (let i = 0; i < n; i++) {
        const up = i / (n - 1), az = i * 2.4 + q() * 0.4, el = 0.42 + up * 0.92, size = Math.min(r * 0.92, room * 0.36) * (1 - up * 0.22) * (0.86 + q() * 0.2);
        const reach = (r * 1.04 - size * 0.62 * Math.cos(el * 0.6)) / Math.max(0.3, Math.cos(el)), stalk = clamp(Math.min(reach, (room * (0.72 + up * 0.36)) / Math.max(0.3, Math.sin(el))) * (0.86 + q() * 0.14), room * 0.12, room * 1.02);
        k.leaf([Math.cos(az) * potR * 0.22, soil - 0.01, Math.sin(az) * potR * 0.22], az, el, stalk, size, size * 0.8, 1.0 + q() * 0.5, mix(color, i % 3 === 0 ? '#9cc08a' : '#24452c', i % 3 === 0 ? 0.28 : 0.12 + q() * 0.2), shape, (q() - 0.5) * 0.5);
      }
      break;
    }
    case 'floor-lamp': {
      const metal = iron(), r = Math.min(w, d) / 2, sh = clamp(h * 0.19, 0.16, 0.34), y = h - sh, b = r * 0.72;
      k.turn([[0, 0], [b, 0], [b, 0.012], [b * 0.96, 0.018], [b * 0.4, 0.026], [0.02, 0.034], [0.016, 0.06], [0.0095, 0.07]], metal);
      k.rod([0, 0.06, 0], [0, y + sh * 0.52, 0], 0.0095, metal);
      for (const [at, q] of [[h * 0.42, 0.014], [y - 0.05, 0.015]]) k.turn([[0.0095, 0], [q, 0.004], [q, 0.018], [0.0095, 0.022]], brass(), 0, at, 0, 14);
      k.turn([[0.0095, 0], [0.019, 0.006], [0.019, 0.05], [0.015, 0.056]], brass(), 0, y + sh * 0.3, 0, 14);
      k.bulb(0.03, 0, y + sh * 0.62, 0);
      k.shade(r * 0.76, r * 0.99, sh, color, 0, y, 0);
      k.rod([r * 0.24, y + 0.03, 0], [r * 0.24, y - 0.13, 0], 0.0011, brass()); k.ball(0.007, brass(), r * 0.24, y - 0.135, 0);
      break;
    }
    case 'table-lamp': {
      const r = Math.min(w, d) / 2, sh = h * 0.45, y = h - sh, b = y * 0.86, q = Math.min(r * 0.66, b * 0.46), metal = brass();
      k.turn([[0, 0], [q * 0.72, 0], [q * 0.74, 0.012], [q * 0.6, 0.016]], darkWood());
      k.turn([[q * 0.58, 0.014], [q * 0.72, b * 0.1], [q * 0.94, b * 0.26], [q, b * 0.42], [q * 0.93, b * 0.58], [q * 0.7, b * 0.75], [q * 0.4, b * 0.87], [q * 0.27, b * 0.93], [q * 0.26, b * 0.97], [q * 0.32, b]], tint('#d8cebe', 'gloss'), 0, 0, 0, 32, 0.9);
      for (const [at, k0] of [[0.34, 0.965], [0.5, 0.972]]) k.ring(q * k0, 0.0022, tint('#b9ac98', 'satin'), 0, b * at, 0);
      k.turn([[q * 0.34, b], [q * 0.34, b + 0.008], [0.009, b + 0.014], [0.0075, y + sh * 0.18], [0.017, y + sh * 0.2], [0.017, y + sh * 0.42], [0, y + sh * 0.42]], metal, 0, 0, 0, 14);
      k.bulb(0.026, 0, y + sh * 0.56, 0);
      k.shade(r * 0.72, r * 0.99, sh, color, 0, y, 0);
      k.ball(0.008, metal, 0, h + 0.002, 0);
      break;
    }
    case 'picture-frame':
      framed(k, w, h, d, wood('#4a3626'), artwork(color, 0), 0, 0, Math.min(0.05, w * 0.08), true);
      break;
    case 'mirror':
      framed(k, w, h, d, brass(color), silver());
      break;
    default:
      k.block(w, h, d, surface(color), 0, 0, 0, Math.min(0.03, w * 0.1, d * 0.1, h * 0.2));
  }
  return k.done(size);
}
