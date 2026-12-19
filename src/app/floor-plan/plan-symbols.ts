// Floor Plan Maker: the symbol library. Every symbol is drawn here from plain shapes, as seen from above,
// inside a box of w × d centimetres with its back along the top edge. A shape is one string: a style letter
// followed by an SVG path.
//   b body (the piece's colour)   s shade (a darker tone of it)   k solid ink   n line only   t thin line
//   d dashed line                 g glass / water                 l leaf green
//   o dotted line                 w thick outline (room icons)    c clears what is behind (openings)
import type { FurnitureId } from '../models/apartment.model';
import { flatMap } from './plan-model';
import type { OpeningKind, RoomShape, NoteKind } from './plan-model';

export type SymbolCat =
  | 'structure' | 'openings' | 'living' | 'bedroom' | 'kitchen' | 'bathroom' | 'office' | 'general'
  | 'outdoor' | 'electrical' | 'safety' | 'annotation';

export const CATEGORIES: SymbolCat[] = [
  'structure', 'openings', 'living', 'bedroom', 'kitchen', 'bathroom', 'office', 'general', 'outdoor', 'electrical', 'safety', 'annotation',
];

export interface PlanSymbol {
  id: string;
  cat: SymbolCat;
  /** English name: the default name of a new piece and the name used in exported files */
  en: string;
  w: number;
  d: number;
  h: number;
  draw: (w: number, d: number) => string[];
  /** the Home Tour furniture this becomes in the 3D view; without it the piece is a plain block */
  k3?: FurnitureId;
  /**
   * The shape in 3D when there is no Home Tour model: a block (the default), a cylinder, a pole with a foot and
   * a top (coat stand, parasol), a tree, or '' for nothing (electrical symbols, annotations).
   */
  solid?: 'box' | 'round' | 'pole' | 'tree' | '';
  /** centimetres above the floor in 3D: things that hang on a wall or stand on a worktop */
  lift?: number;
  /** colour in 3D when the piece has none of its own and the drawing's white would look wrong */
  tone?: string;
  color?: string;
  /** drawn under the furniture (rugs, lawns) */
  under?: boolean;
}

const f = (v: number): number => Math.round(v * 10) / 10;

/** Rectangle, optionally with round corners. */
export function R(x: number, y: number, w: number, h: number, r = 0): string {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}z`;
  return `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(r)}v${f(h - 2 * r)}a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(r)}h${f(2 * r - w)}a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(-r)}v${f(2 * r - h)}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(-r)}z`;
}
export function E(cx: number, cy: number, rx: number, ry: number): string {
  return `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0z`;
}
export const C = (cx: number, cy: number, r: number): string => E(cx, cy, r, r);
/** Open line through the points. */
export function L(...n: number[]): string {
  let s = '';
  for (let i = 0; i + 1 < n.length; i += 2) s += `${i ? 'L' : 'M'}${f(n[i])} ${f(n[i + 1])}`;
  return s;
}
/** Closed outline through the points. */
export const P = (...n: number[]): string => L(...n) + 'z';

/** Evenly spaced lines across a box: vertical ones when `vertical`. */
function slats(x: number, y: number, w: number, h: number, step: number, vertical: boolean, style = 't'): string[] {
  const out: string[] = [], n = Math.max(1, Math.round((vertical ? w : h) / step));
  for (let i = 1; i < n; i++) out.push(style + (vertical ? L(x + (w / n) * i, y, x + (w / n) * i, y + h) : L(x, y + (h / n) * i, x + w, y + (h / n) * i)));
  return out;
}

/** A round blob with a wavy edge: foliage seen from above. */
function foliage(cx: number, cy: number, r: number, lobes = 7): string {
  let s = '';
  for (let i = 0; i <= lobes; i++) {
    const a = (i / lobes) * Math.PI * 2, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (!i) { s = `M${f(x)} ${f(y)}`; continue; }
    const m = ((i - 0.5) / lobes) * Math.PI * 2;
    s += `Q${f(cx + Math.cos(m) * r * 1.28)} ${f(cy + Math.sin(m) * r * 1.28)} ${f(x)} ${f(y)}`;
  }
  return s + 'z';
}

function sofa(seats: number) {
  return (w: number, d: number): string[] => {
    const a = Math.min(16, w * 0.1), bk = Math.min(20, d * 0.24), out = ['b' + R(0, 0, w, d, 7), 's' + R(a, 0, w - 2 * a, bk, 3), 's' + R(0, d * 0.1, a, d * 0.9, 5), 's' + R(w - a, d * 0.1, a, d * 0.9, 5)];
    for (let i = 1; i < seats; i++) out.push('n' + L(a + ((w - 2 * a) * i) / seats, bk, a + ((w - 2 * a) * i) / seats, d - 3));
    return out;
  };
}

function chairAt(x: number, y: number, s: number, side: 'top' | 'bottom' | 'left' | 'right'): string[] {
  const back = s * 0.2;
  const strip = side === 'top' ? R(x, y, s, back, 2) : side === 'bottom' ? R(x, y + s - back, s, back, 2) : side === 'left' ? R(x, y, back, s, 2) : R(x + s - back, y, back, s, 2);
  return ['b' + R(x, y, s, s, 5), 's' + strip];
}

/** A table with chairs tucked in all round. */
function tableSet(round: boolean) {
  return (w: number, d: number): string[] => {
    const c = Math.min(44, w * 0.26, d * 0.26), tuck = c * 0.55, out: string[] = [];
    const tw = w - 2 * tuck, td = d - 2 * tuck;
    if (round) {
      const n = Math.max(3, Math.round((Math.PI * Math.min(tw, td)) / 75));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        out.push('b' + C(w / 2 + (Math.cos(a) * (w - c)) / 2, d / 2 + (Math.sin(a) * (d - c)) / 2, c / 2));
      }
      out.push('b' + E(w / 2, d / 2, tw / 2, td / 2));
      return out;
    }
    const nx = Math.max(1, Math.round((tw - 20) / 62)), ny = td > 130 ? Math.max(1, Math.round((td - 20) / 62)) : td > 70 ? 1 : 0;
    for (let i = 0; i < nx; i++) {
      const x = tuck + (tw / nx) * (i + 0.5) - c / 2;
      out.push(...chairAt(x, 0, c, 'top'), ...chairAt(x, d - c, c, 'bottom'));
    }
    for (let i = 0; i < ny; i++) {
      const y = tuck + (td / ny) * (i + 0.5) - c / 2;
      out.push(...chairAt(0, y, c, 'left'), ...chairAt(w - c, y, c, 'right'));
    }
    out.push('b' + R(tuck, tuck, tw, td, 4));
    return out;
  };
}

function bed(pillows: number) {
  return (w: number, d: number): string[] => {
    const pw = (w - 16 - (pillows - 1) * 8) / pillows, out = ['b' + R(0, 0, w, d, 5), 's' + R(0, 0, w, 8, 2)];
    for (let i = 0; i < pillows; i++) out.push('b' + R(8 + i * (pw + 8), 14, pw, Math.min(38, d * 0.2), 9));
    out.push('s' + R(0, d * 0.36, w, d * 0.64, 5), 'n' + L(0, d * 0.36 + 16, w, d * 0.36 + 16));
    return out;
  };
}

function hatch(w: number, d: number, step = 16): string[] {
  const out: string[] = [];
  for (let k = -d + step; k < w; k += step) {
    const x0 = Math.max(k, 0), x1 = Math.min(k + d, w);
    out.push('t' + L(x0, x0 - k, x1, x1 - k));
  }
  return out;
}

function car(w: number, d: number): string[] {
  return [
    'b' + R(0, 0, w, d, w * 0.28), 'g' + P(w * 0.14, d * 0.3, w * 0.86, d * 0.3, w * 0.8, d * 0.4, w * 0.2, d * 0.4),
    's' + R(w * 0.2, d * 0.4, w * 0.6, d * 0.3, 6), 'g' + P(w * 0.2, d * 0.7, w * 0.8, d * 0.7, w * 0.86, d * 0.78, w * 0.14, d * 0.78),
    'k' + R(-w * 0.05, d * 0.3, w * 0.07, d * 0.035, 2), 'k' + R(w * 0.98, d * 0.3, w * 0.07, d * 0.035, 2),
    't' + L(w * 0.25, d * 0.06, w * 0.75, d * 0.06), 't' + L(w * 0.25, d * 0.95, w * 0.75, d * 0.95),
  ];
}

function stairs(w: number, d: number): string[] {
  return ['b' + R(0, 0, w, d), ...slats(0, 0, w, d, 27, false), 'n' + L(w / 2, d - 12, w / 2, 16), 'n' + L(w / 2 - 9, 30, w / 2, 14, w / 2 + 9, 30), 'k' + C(w / 2, d - 12, 3.5)];
}

function stairsL(w: number, d: number): string[] {
  const s = Math.min(w, d) * 0.48;
  return [
    'b' + P(0, 0, w, 0, w, s, s, s, s, d, 0, d), ...slats(0, s, s, d - s, 27, false), ...slats(s, 0, w - s, s, 27, true), 't' + L(0, s, s, s), 't' + L(s, 0, s, s),
    'n' + L(s / 2, d - 12, s / 2, s / 2, w - 16, s / 2), 'n' + L(w - 30, s / 2 - 9, w - 14, s / 2, w - 30, s / 2 + 9), 'k' + C(s / 2, d - 12, 3.5),
  ];
}

function spiral(w: number, d: number): string[] {
  const out = ['b' + E(w / 2, d / 2, w / 2, d / 2)];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    out.push('t' + L(w / 2 + (Math.cos(a) * w) / 10, d / 2 + (Math.sin(a) * d) / 10, w / 2 + (Math.cos(a) * w) / 2, d / 2 + (Math.sin(a) * d) / 2));
  }
  out.push('s' + E(w / 2, d / 2, w / 10, d / 10));
  return out;
}

const S = (id: string, cat: SymbolCat, en: string, w: number, d: number, h: number, draw: PlanSymbol['draw'], more: Partial<PlanSymbol> = {}): PlanSymbol =>
  ({ id, cat, en, w, d, h, draw, ...more });

const light = (w: number, d: number): string[] => ['b' + E(w / 2, d / 2, w / 2, d / 2), 'n' + L(w * 0.15, d * 0.15, w * 0.85, d * 0.85), 'n' + L(w * 0.85, d * 0.15, w * 0.15, d * 0.85)];
const socket = (w: number, d: number): string[] => ['b' + `M0 ${f(d * 0.4)}A${f(w / 2)} ${f(d * 0.6)} 0 0 0 ${f(w)} ${f(d * 0.4)}z`, 'n' + L(w / 2, 0, w / 2, d * 0.4), 'n' + L(w * 0.15, d * 0.4, w * 0.85, d * 0.4)];
const sw = (ticks: number) => (w: number, d: number): string[] => {
  const out = ['k' + C(w * 0.25, d * 0.75, Math.min(w, d) * 0.16), 'n' + L(w * 0.25, d * 0.75, w * 0.8, d * 0.12), 'n' + L(w * 0.8, d * 0.12, w * 0.98, d * 0.32)];
  if (ticks > 1) out.push('n' + L(w * 0.62, d * 0.33, w * 0.8, d * 0.53));
  return out;
};

export const SYMBOLS: PlanSymbol[] = [
  // ── structure ──
  S('stairs', 'structure', 'Stairs', 100, 270, 270, stairs, { solid: 'box' }),
  S('stairs-l', 'structure', 'L-shaped stairs', 210, 260, 270, stairsL, { solid: 'box' }),
  S('stairs-spiral', 'structure', 'Spiral stairs', 160, 160, 270, spiral, { solid: 'round' }),
  S('column', 'structure', 'Column', 30, 30, 270, (w, d) => ['k' + R(0, 0, w, d)], { solid: 'box' }),
  S('column-round', 'structure', 'Round column', 35, 35, 270, (w, d) => ['k' + E(w / 2, d / 2, w / 2, d / 2)], { solid: 'round' }),
  S('shaft', 'structure', 'Shaft / void', 80, 80, 0, (w, d) => ['b' + R(0, 0, w, d), 'n' + L(0, 0, w, d), 'n' + L(w, 0, 0, d)], { solid: '' }),

  // ── living ──
  S('sofa-2', 'living', 'Sofa, 2 seats', 160, 88, 80, sofa(2), { k3: 'sofa-3' }),
  S('sofa-3', 'living', 'Sofa, 3 seats', 215, 90, 80, sofa(3), { k3: 'sofa-3' }),
  S('sofa-l', 'living', 'Corner sofa', 260, 170, 80, (w, d) => {
    const md = Math.min(d * 0.56, 96), cw = Math.min(w * 0.42, 100), bk = Math.min(20, md * 0.24);
    return ['b' + P(0, 0, w, 0, w, d, w - cw, d, w - cw, md, 0, md), 's' + R(0, 0, w, bk, 3), 's' + R(0, bk, 14, md - bk, 4), 's' + R(w - bk, bk, bk, d - bk, 3), 'n' + L(w - cw, bk, w - cw, md), 'n' + L((w - cw) / 2 + 7, bk, (w - cw) / 2 + 7, md)];
  }, { k3: 'sofa-l' }),
  S('armchair', 'living', 'Armchair', 85, 85, 78, sofa(1), { k3: 'armchair' }),
  S('chair', 'living', 'Chair', 45, 48, 85, (w, d) => chairAt(0, 0, Math.min(w, d), 'top').map((p, i) => (i ? 's' + R(0, 0, w, d * 0.2, 2) : 'b' + R(0, 0, w, d, 5))), { k3: 'chair' }),
  S('stool', 'living', 'Stool', 38, 38, 46, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2)], { k3: 'stool' }),
  S('ottoman', 'living', 'Ottoman', 60, 60, 42, (w, d) => ['b' + R(0, 0, w, d, 10), 't' + R(6, 6, w - 12, d - 12, 6)], { k3: 'ottoman' }),
  S('coffee-table', 'living', 'Coffee table', 110, 60, 42, (w, d) => ['b' + R(0, 0, w, d, 5), 't' + R(6, 6, w - 12, d - 12, 3)], { k3: 'coffee-table' }),
  S('side-table', 'living', 'Side table', 45, 45, 55, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 't' + E(w / 2, d / 2, w * 0.36, d * 0.36)], { k3: 'round-table' }),
  S('tv-unit', 'living', 'TV unit', 160, 42, 50, (w, d) => ['b' + R(0, 0, w, d, 2), ...slats(0, 0, w, d, 55, true), 'k' + R(w * 0.14, d * 0.34, w * 0.72, 5, 1)], { k3: 'tv-unit' }),
  S('tv', 'living', 'Wall TV', 125, 8, 72, (w, d) => ['k' + R(0, d * 0.3, w, d * 0.7, 1), 's' + R(w * 0.4, 0, w * 0.2, d * 0.3)], { solid: '' }),
  S('bookshelf', 'living', 'Bookshelf', 100, 32, 200, (w, d) => ['b' + R(0, 0, w, d), ...slats(0, 0, w, d, 33, true), 't' + L(0, d * 0.5, w, d * 0.5)], { k3: 'bookshelf' }),
  S('fireplace', 'living', 'Fireplace', 130, 45, 120, (w, d) => ['b' + R(0, 0, w, d), 's' + R(w * 0.2, d * 0.22, w * 0.6, d * 0.78), 'k' + R(w * 0.3, d * 0.5, w * 0.4, d * 0.5)], { solid: 'box' }),
  S('piano', 'living', 'Piano', 150, 62, 120, (w, d) => ['b' + R(0, 0, w, d * 0.7, 2), 'b' + R(0, d * 0.7, w, d * 0.3, 1), ...slats(0, d * 0.7, w, d * 0.3, 7, true), 'k' + R(0, d * 0.7, w, d * 0.07)], { solid: 'box', color: '#3d4550' }),
  S('pool-table', 'living', 'Pool table', 255, 140, 82, (w, d) => ['s' + R(0, 0, w, d, 10), 'l' + R(12, 12, w - 24, d - 24, 3), ...[[12, 12], [w / 2, 9], [w - 12, 12], [12, d - 12], [w / 2, d - 9], [w - 12, d - 12]].map(([x, y]) => 'k' + C(x, y, 6))], { solid: 'box', color: '#7a5236' }),
  S('speaker', 'living', 'Speaker', 28, 30, 100, (w, d) => ['b' + R(0, 0, w, d, 2), 'k' + C(w / 2, d / 2, Math.min(w, d) * 0.28)], { solid: 'box', color: '#3d4550' }),

  // ── bedroom ──
  S('bed-double', 'bedroom', 'Double bed', 160, 205, 55, bed(2), { k3: 'bed-double' }),
  S('bed-king', 'bedroom', 'King bed', 185, 210, 55, bed(2), { k3: 'bed-double' }),
  S('bed-single', 'bedroom', 'Single bed', 95, 200, 55, bed(1), { k3: 'bed-single' }),
  S('bunk-bed', 'bedroom', 'Bunk bed', 100, 205, 165, (w, d) => [...bed(1)(w, d), 'n' + L(w - 4, d * 0.5, w + 12, d * 0.5, w + 12, d * 0.8, w - 4, d * 0.8), 'n' + L(w, d * 0.6, w + 12, d * 0.6), 'n' + L(w, d * 0.7, w + 12, d * 0.7)], { k3: 'bed-single' }),
  S('crib', 'bedroom', 'Crib', 70, 130, 95, (w, d) => ['b' + R(0, 0, w, d, 6), 's' + R(6, 6, w - 12, d - 12, 4), ...slats(0, 0, w, 6, 9, true), ...slats(0, d - 6, w, 6, 9, true)], { solid: 'box' }),
  S('nightstand', 'bedroom', 'Nightstand', 48, 42, 52, (w, d) => ['b' + R(0, 0, w, d, 2), 'k' + C(w / 2, d * 0.82, 2.5)], { k3: 'nightstand' }),
  S('dresser', 'bedroom', 'Dresser', 120, 50, 85, (w, d) => ['b' + R(0, 0, w, d, 2), ...slats(0, 0, w, d, 60, true), 't' + L(0, d * 0.88, w, d * 0.88)], { k3: 'dresser' }),
  S('wardrobe', 'bedroom', 'Wardrobe', 180, 62, 220, (w, d) => ['b' + R(0, 0, w, d), ...slats(0, 0, w, d, 90, true, 'n'), 't' + L(8, d * 0.45, w - 8, d * 0.45), ...slats(8, d * 0.3, w - 16, d * 0.3, 14, true)], { k3: 'wardrobe' }),
  S('vanity-table', 'bedroom', 'Dressing table', 110, 45, 76, (w, d) => ['b' + R(0, 0, w, d, 3), 'g' + R(w * 0.2, 0, w * 0.6, 5), 'b' + C(w / 2, d + 24, 17)], { k3: 'desk' }),

  // ── kitchen ──
  S('counter', 'kitchen', 'Base cabinet', 120, 62, 90, (w, d) => ['b' + R(0, 0, w, d), 't' + L(0, d - 4, w, d - 4), ...slats(0, d - 4, w, 4, 60, true)], { k3: 'kitchen-counter' }),
  S('counter-corner', 'kitchen', 'Corner cabinet', 95, 95, 90, (w, d) => { const c = Math.min(w, d) * 0.66; return ['b' + P(0, 0, w, 0, w, d, w - c, d, w - c, c, 0, c), 't' + L(0, c - 4, w - c + 4, c - 4, w - c + 4, d)]; }, { solid: 'box' }),
  S('island', 'kitchen', 'Kitchen island', 180, 95, 92, (w, d) => ['b' + R(0, 0, w, d, 3), 't' + R(7, 7, w - 14, d - 14, 2)], { k3: 'kitchen-island' }),
  S('sink', 'kitchen', 'Sink', 90, 62, 90, (w, d) => ['b' + R(0, 0, w, d), 's' + R(w * 0.08, d * 0.24, w * 0.38, d * 0.6, 6), 's' + R(w * 0.54, d * 0.24, w * 0.38, d * 0.6, 6), 'k' + C(w / 2, d * 0.12, 3.5), 'n' + L(w / 2, d * 0.12, w / 2, d * 0.36)], { k3: 'kitchen-counter' }),
  S('hob', 'kitchen', 'Hob', 60, 62, 90, (w, d) => ['b' + R(0, 0, w, d), ...flatMap([[0.28, 0.3], [0.72, 0.3], [0.28, 0.7], [0.72, 0.7]], ([x, y], i) => ['n' + C(w * x, d * y, Math.min(w, d) * (i % 3 ? 0.13 : 0.17)), 'k' + C(w * x, d * y, 2)])], { k3: 'kitchen-counter' }),
  S('oven', 'kitchen', 'Oven', 60, 62, 90, (w, d) => ['b' + R(0, 0, w, d), 's' + R(w * 0.12, d * 0.2, w * 0.76, d * 0.55, 3), 'k' + R(w * 0.15, d * 0.88, w * 0.7, 3.5, 1.5)], { k3: 'kitchen-counter' }),
  S('fridge', 'kitchen', 'Fridge', 70, 70, 185, (w, d) => ['b' + R(0, 0, w, d, 2), 'n' + L(0, d * 0.9, w, d * 0.9), 'k' + R(w * 0.08, d * 0.93, 3.5, d * 0.05)], { k3: 'fridge' }),
  S('fridge-double', 'kitchen', 'Double fridge', 92, 72, 185, (w, d) => ['b' + R(0, 0, w, d, 2), 'n' + L(0, d * 0.9, w, d * 0.9), 'n' + L(w / 2, d * 0.9, w / 2, d), 'k' + R(w / 2 - 6, d * 0.93, 3, d * 0.05), 'k' + R(w / 2 + 3, d * 0.93, 3, d * 0.05)], { k3: 'fridge' }),
  S('dishwasher', 'kitchen', 'Dishwasher', 60, 62, 86, (w, d) => ['b' + R(0, 0, w, d), 't' + R(5, 5, w - 10, d - 16, 2), 'k' + R(w * 0.2, d - 8, w * 0.6, 3, 1.5), ...slats(5, 5, w - 10, d - 16, 9, false)], { solid: 'box' }),
  S('microwave', 'kitchen', 'Microwave', 50, 38, 30, (w, d) => ['b' + R(0, 0, w, d, 2), 's' + R(w * 0.08, d * 0.15, w * 0.6, d * 0.7, 2), 'k' + C(w * 0.84, d * 0.35, 2.5), 'k' + C(w * 0.84, d * 0.65, 2.5)], { solid: '' }),
  S('dining-4', 'kitchen', 'Dining table, 4', 170, 160, 76, tableSet(false), { k3: 'dining-table' }),
  S('dining-6', 'kitchen', 'Dining table, 6', 230, 170, 76, tableSet(false), { k3: 'dining-table' }),
  S('dining-round', 'kitchen', 'Round dining table', 190, 190, 76, tableSet(true), { k3: 'round-table' }),
  S('bar-stool', 'kitchen', 'Bar stool', 36, 36, 72, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 't' + E(w / 2, d / 2, w * 0.3, d * 0.3)], { k3: 'stool' }),

  // ── bathroom ──
  S('bathtub', 'bathroom', 'Bathtub', 170, 75, 58, (w, d) => ['b' + R(0, 0, w, d, 6), 'g' + R(8, 8, w - 16, d - 16, Math.min(w, d) * 0.3), 'k' + C(w - 24, d / 2, 3), 'k' + R(4, d / 2 - 6, 6, 12, 2)], { k3: 'bathtub' }),
  S('bathtub-corner', 'bathroom', 'Corner bathtub', 140, 140, 58, (w, d) => ['b' + `M0 0H${f(w)}V${f(d * 0.42)}Q${f(w)} ${f(d)} ${f(w * 0.42)} ${f(d)}H0z`, 'g' + E(w * 0.46, d * 0.46, w * 0.36, d * 0.36), 'k' + C(w * 0.14, d * 0.14, 3.5)], { solid: 'box' }),
  S('shower', 'bathroom', 'Shower', 90, 90, 210, (w, d) => ['b' + R(0, 0, w, d), 't' + R(5, 5, w - 10, d - 10, 2), 'd' + L(5, 5, w - 5, d - 5), 'd' + L(w - 5, 5, 5, d - 5), 'k' + C(w / 2, d / 2, 4)], { k3: 'shower' }),
  S('shower-corner', 'bathroom', 'Corner shower', 90, 90, 210, (w, d) => ['b' + `M0 0H${f(w)}A${f(w)} ${f(d)} 0 0 1 0 ${f(d)}z`, 't' + `M5 5H${f(w - 9)}A${f(w - 9)} ${f(d - 9)} 0 0 1 5 ${f(d - 9)}z`, 'k' + C(w * 0.3, d * 0.3, 4)], { k3: 'shower' }),
  S('toilet', 'bathroom', 'Toilet', 40, 68, 78, (w, d) => ['b' + R(w * 0.05, 0, w * 0.9, d * 0.27, 3), 'b' + E(w / 2, d * 0.62, w * 0.46, d * 0.38), 'g' + E(w / 2, d * 0.64, w * 0.28, d * 0.25), 'k' + C(w / 2, d * 0.13, 2.5)], { k3: 'toilet' }),
  S('bidet', 'bathroom', 'Bidet', 38, 58, 40, (w, d) => ['b' + R(0, 0, w, d, Math.min(w, d) * 0.45), 'g' + E(w / 2, d * 0.56, w * 0.3, d * 0.3), 'k' + C(w / 2, d * 0.14, 3)], { solid: 'box' }),
  S('basin', 'bathroom', 'Washbasin', 60, 48, 85, (w, d) => ['b' + R(0, 0, w, d, 7), 'g' + E(w / 2, d * 0.56, w * 0.36, d * 0.32), 'k' + C(w / 2, d * 0.12, 3), 'n' + L(w / 2, d * 0.12, w / 2, d * 0.34)], { k3: 'vanity' }),
  S('basin-corner', 'bathroom', 'Corner washbasin', 55, 55, 85, (w, d) => ['b' + `M0 0H${f(w)}Q${f(w * 0.9)} ${f(d * 0.9)} 0 ${f(d)}z`, 'g' + E(w * 0.36, d * 0.36, w * 0.23, d * 0.23), 'k' + C(w * 0.12, d * 0.12, 3)], { solid: 'box' }),
  S('vanity-double', 'bathroom', 'Double vanity', 130, 52, 85, (w, d) => ['b' + R(0, 0, w, d, 3), 'g' + E(w * 0.27, d * 0.56, w * 0.18, d * 0.3), 'g' + E(w * 0.73, d * 0.56, w * 0.18, d * 0.3), 'k' + C(w * 0.27, d * 0.13, 3), 'k' + C(w * 0.73, d * 0.13, 3)], { k3: 'vanity' }),
  S('washer', 'bathroom', 'Washing machine', 60, 60, 85, (w, d) => ['b' + R(0, 0, w, d, 3), 'g' + C(w / 2, d * 0.56, Math.min(w, d) * 0.3), 't' + L(0, d * 0.16, w, d * 0.16), 'k' + C(w * 0.82, d * 0.08, 2.5)], { k3: 'washer' }),
  S('water-heater', 'bathroom', 'Water heater', 50, 50, 120, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 't' + E(w / 2, d / 2, w * 0.34, d * 0.34), 'k' + C(w * 0.38, d / 2, 2.5), 'k' + C(w * 0.62, d / 2, 2.5)], { solid: 'round' }),
  S('towel-rail', 'bathroom', 'Towel rail', 60, 10, 100, (w, d) => ['b' + R(0, 0, w, d, 3), ...slats(0, 0, w, d, 8, true)], { solid: '' }),
  S('mirror', 'bathroom', 'Mirror', 80, 5, 90, (w, d) => ['g' + R(0, 0, w, d, 1)], { solid: '' }),

  // ── office ──
  S('desk', 'office', 'Desk', 140, 70, 75, (w, d) => ['b' + R(0, 0, w, d, 3), 't' + L(0, d * 0.12, w, d * 0.12)], { k3: 'desk' }),
  S('desk-l', 'office', 'L-shaped desk', 170, 150, 75, (w, d) => { const c = Math.min(70, w * 0.45, d * 0.5); return ['b' + P(0, 0, w, 0, w, c, c, c, c, d, 0, d), 't' + L(c, c, 0, 0)]; }, { solid: 'box' }),
  S('office-chair', 'office', 'Office chair', 60, 60, 95, (w, d) => ['s' + R(w * 0.02, d * 0.36, w * 0.12, d * 0.4, 3), 's' + R(w * 0.86, d * 0.36, w * 0.12, d * 0.4, 3), 'b' + E(w / 2, d * 0.56, w * 0.4, d * 0.4), 's' + R(w * 0.14, 0, w * 0.72, d * 0.2, 6)], { k3: 'chair' }),
  S('meeting-table', 'office', 'Meeting table', 300, 190, 75, tableSet(false), { k3: 'dining-table' }),
  S('filing-cabinet', 'office', 'Filing cabinet', 46, 62, 132, (w, d) => ['b' + R(0, 0, w, d, 2), 'k' + R(w * 0.3, d * 0.9, w * 0.4, 3, 1.5)], { solid: 'box' }),
  S('printer', 'office', 'Printer', 50, 45, 30, (w, d) => ['b' + R(0, 0, w, d, 4), 's' + R(w * 0.14, d * 0.12, w * 0.72, d * 0.42, 2), 't' + L(w * 0.14, d * 0.72, w * 0.86, d * 0.72)], { solid: '' }),
  S('monitor', 'office', 'Monitor', 60, 20, 45, (w, d) => ['k' + R(0, 0, w, d * 0.25, 1), 's' + R(w * 0.4, d * 0.25, w * 0.2, d * 0.5), 's' + R(w * 0.25, d * 0.7, w * 0.5, d * 0.3, 2)], { solid: '' }),
  S('laptop', 'office', 'Laptop', 36, 26, 3, (w, d) => ['b' + R(0, 0, w, d, 2), 's' + R(w * 0.08, d * 0.1, w * 0.84, d * 0.5, 1), 't' + R(w * 0.36, d * 0.7, w * 0.28, d * 0.22, 1)], { solid: '' }),
  S('trash-can', 'office', 'Bin', 30, 30, 35, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 't' + E(w / 2, d / 2, w * 0.36, d * 0.36)], { solid: 'round' }),
  S('water-cooler', 'office', 'Water dispenser', 34, 34, 110, (w, d) => ['b' + R(0, 0, w, d, 4), 'g' + C(w / 2, d / 2, Math.min(w, d) * 0.32)], { solid: 'box' }),

  // ── general ──
  S('table', 'general', 'Table', 140, 80, 75, (w, d) => ['b' + R(0, 0, w, d, 3)], { k3: 'dining-table' }),
  S('round-table', 'general', 'Round table', 100, 100, 75, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2)], { k3: 'round-table' }),
  S('bench', 'general', 'Bench', 130, 40, 46, (w, d) => ['b' + R(0, 0, w, d, 4), ...slats(0, 0, w, d, 14, false)], { k3: 'bench' }),
  S('closet', 'general', 'Closet', 100, 60, 220, (w, d) => ['b' + R(0, 0, w, d), 'n' + L(0, 0, w, d), 'n' + L(w, 0, 0, d)], { k3: 'wardrobe' }),
  S('drawers', 'general', 'Chest of drawers', 90, 48, 100, (w, d) => ['b' + R(0, 0, w, d, 2), 't' + L(0, d * 0.88, w, d * 0.88), 'k' + C(w * 0.3, d * 0.94, 2), 'k' + C(w * 0.7, d * 0.94, 2)], { k3: 'dresser' }),
  S('shelf', 'general', 'Storage rack', 120, 45, 190, (w, d) => ['b' + R(0, 0, w, d), ...slats(0, 0, w, d, 40, true), 'n' + L(0, 0, w, d)], { k3: 'bookshelf' }),
  S('coat-rack', 'general', 'Coat stand', 46, 46, 175, (w, d) => ['n' + E(w / 2, d / 2, w / 2, d / 2), ...[0, 1, 2, 3, 4, 5].map((i) => 'n' + L(w / 2, d / 2, w / 2 + (Math.cos(i * 1.047) * w) / 2, d / 2 + (Math.sin(i * 1.047) * d) / 2)), 'k' + C(w / 2, d / 2, 4)], { solid: 'round' }),
  S('plant', 'general', 'Plant', 55, 55, 110, (w, d) => ['l' + foliage(w / 2, d / 2, Math.min(w, d) * 0.4), 's' + C(w / 2, d / 2, Math.min(w, d) * 0.14)], { k3: 'plant' }),
  S('floor-lamp', 'general', 'Floor lamp', 42, 42, 160, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 't' + E(w / 2, d / 2, w * 0.2, d * 0.2), 'n' + L(w * 0.5, d * 0.14, w * 0.5, d * 0.86), 'n' + L(w * 0.14, d * 0.5, w * 0.86, d * 0.5)], { k3: 'floor-lamp' }),
  S('rug', 'general', 'Rug', 230, 160, 1, (w, d) => ['b' + R(0, 0, w, d, 2), 't' + R(9, 9, w - 18, d - 18, 1)], { k3: 'rug', under: true, color: '#d9cbb3' }),
  S('rug-round', 'general', 'Round rug', 180, 180, 1, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 't' + E(w / 2, d / 2, w / 2 - 9, d / 2 - 9)], { k3: 'rug', under: true, color: '#d9cbb3' }),
  S('curtains', 'general', 'Curtains', 160, 14, 250, (w, d) => { let s = `M0 ${f(d / 2)}`; const n = Math.max(4, Math.round(w / 14)); for (let i = 0; i < n; i++) s += `Q${f((w / n) * (i + 0.5))} ${f(i % 2 ? d * 1.2 : -d * 0.2)} ${f((w / n) * (i + 1))} ${f(d / 2)}`; return ['n' + s]; }, { solid: '' }),
  S('radiator', 'general', 'Radiator', 100, 12, 60, (w, d) => ['b' + R(0, 0, w, d, 2), ...slats(0, 0, w, d, 7, true)], { solid: 'box' }),
  S('air-conditioner', 'general', 'Air conditioner', 90, 24, 30, (w, d) => ['b' + R(0, 0, w, d, 4), ...slats(w * 0.06, d * 0.5, w * 0.88, d * 0.4, 5, false)], { solid: '' }),
  S('box', 'general', 'Box', 60, 45, 45, (w, d) => ['b' + R(0, 0, w, d), 'n' + L(0, d / 2, w, d / 2), 't' + L(w / 2, 0, w / 2, d)], { solid: 'box', color: '#d9cbb3' }),
  S('person', 'general', 'Person', 52, 30, 170, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 's' + C(w / 2, d / 2, Math.min(w, d) * 0.36)], { solid: 'round' }),
  S('zone', 'general', 'Plain block', 100, 100, 100, (w, d) => ['b' + R(0, 0, w, d)], { solid: 'box' }),

  // ── outdoor ──
  S('car', 'outdoor', 'Car', 180, 450, 145, car, { solid: 'box', color: '#c9d6df' }),
  S('suv', 'outdoor', 'SUV', 195, 480, 175, car, { solid: 'box', color: '#9aa89a' }),
  S('motorbike', 'outdoor', 'Motorbike', 80, 215, 110, (w, d) => ['k' + R(w * 0.4, 0, w * 0.2, d * 0.24, 4), 'k' + R(w * 0.4, d * 0.76, w * 0.2, d * 0.24, 4), 'b' + E(w / 2, d * 0.52, w * 0.24, d * 0.26), 'n' + L(0, d * 0.22, w, d * 0.22), 's' + E(w / 2, d * 0.64, w * 0.17, d * 0.1)], { solid: 'box' }),
  S('bicycle', 'outdoor', 'Bicycle', 60, 175, 100, (w, d) => ['n' + L(w / 2, 0, w / 2, d), 'n' + L(0, d * 0.2, w, d * 0.2), 's' + E(w / 2, d * 0.6, w * 0.16, d * 0.07), 'k' + R(w / 2 - 2.5, 0, 5, d * 0.3, 2), 'k' + R(w / 2 - 2.5, d * 0.7, 5, d * 0.3, 2)], { solid: '' }),
  S('tree', 'outdoor', 'Tree', 260, 260, 400, (w, d) => ['l' + foliage(w / 2, d / 2, Math.min(w, d) * 0.4, 9), 't' + foliage(w / 2, d / 2, Math.min(w, d) * 0.24, 7), 'k' + C(w / 2, d / 2, Math.min(w, d) * 0.04)], { solid: 'round', under: true }),
  S('bush', 'outdoor', 'Shrub', 90, 90, 80, (w, d) => ['l' + foliage(w / 2, d / 2, Math.min(w, d) * 0.4, 6)], { solid: 'round' }),
  S('palm', 'outdoor', 'Palm tree', 240, 240, 450, (w, d) => { let s = ''; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 0.14 : 0.5; s += `${i ? 'L' : 'M'}${f(w / 2 + Math.cos(a) * w * r)} ${f(d / 2 + Math.sin(a) * d * r)}`; } return ['l' + s + 'z', 'k' + C(w / 2, d / 2, Math.min(w, d) * 0.05)]; }, { solid: 'round', under: true }),
  S('hedge', 'outdoor', 'Hedge', 240, 50, 120, (w, d) => { let s = `M0 ${f(d)}V${f(d * 0.3)}`; const n = Math.max(3, Math.round(w / 34)); for (let i = 0; i < n; i++) s += `Q${f((w / n) * (i + 0.5))} ${f(-d * 0.3)} ${f((w / n) * (i + 1))} ${f(d * 0.3)}`; return ['l' + s + `V${f(d)}z`]; }, { solid: 'box' }),
  S('lawn', 'outdoor', 'Lawn', 400, 300, 1, (w, d) => ['l' + R(0, 0, w, d)], { solid: '', under: true }),
  S('paving', 'outdoor', 'Paving / deck', 400, 300, 2, (w, d) => ['b' + R(0, 0, w, d), ...slats(0, 0, w, d, 40, false), ...slats(0, 0, w, d, 40, true)], { solid: '', under: true, color: '#dcdfe2' }),
  S('pool', 'outdoor', 'Pool', 400, 800, 10, (w, d) => ['b' + R(0, 0, w, d, 16), 'g' + R(16, 16, w - 32, d - 32, 10)], { solid: '', under: true }),
  S('pergola', 'outdoor', 'Pergola', 320, 300, 250, (w, d) => ['d' + R(0, 0, w, d), ...slats(0, 0, w, d, 40, true, 'd'), ...[[0, 0], [w - 12, 0], [0, d - 12], [w - 12, d - 12]].map(([x, y]) => 'k' + R(x, y, 12, 12))], { solid: '' }),
  S('parasol', 'outdoor', 'Parasol', 260, 260, 240, (w, d) => { const pts: number[] = []; for (let i = 0; i < 8; i++) pts.push(w / 2 + (Math.cos((i / 8) * Math.PI * 2) * w) / 2, d / 2 + (Math.sin((i / 8) * Math.PI * 2) * d) / 2); return ['b' + P(...pts), ...[0, 1, 2, 3].map((i) => 't' + L(pts[i * 2], pts[i * 2 + 1], pts[i * 2 + 8], pts[i * 2 + 9])), 'k' + C(w / 2, d / 2, 4)]; }, { solid: '' }),
  S('garden-table', 'outdoor', 'Garden table', 180, 180, 74, tableSet(true), { k3: 'round-table' }),
  S('sun-lounger', 'outdoor', 'Sun lounger', 70, 195, 35, (w, d) => ['b' + R(0, 0, w, d, 6), 's' + R(0, 0, w, d * 0.3, 6), ...slats(0, d * 0.3, w, d * 0.7, 16, false)], { solid: 'box' }),
  S('bbq', 'outdoor', 'Barbecue', 120, 60, 95, (w, d) => ['b' + R(0, 0, w, d, 3), 's' + R(w * 0.25, d * 0.12, w * 0.5, d * 0.76, 4), ...slats(w * 0.25, d * 0.12, w * 0.5, d * 0.76, 7, true)], { solid: 'box', color: '#3d4550' }),
  S('shed', 'outdoor', 'Shed', 250, 200, 230, (w, d) => ['b' + R(0, 0, w, d), 'n' + L(0, d / 2, w, d / 2), ...slats(0, 0, w, d, 22, true)], { solid: 'box', color: '#d9cbb3' }),

  // ── electrical ──
  S('light', 'electrical', 'Ceiling light', 30, 30, 0, light, { solid: '' }),
  S('spot', 'electrical', 'Spotlight', 16, 16, 0, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 'k' + C(w / 2, d / 2, Math.min(w, d) * 0.2)], { solid: '' }),
  S('wall-light', 'electrical', 'Wall light', 30, 16, 0, (w, d) => ['b' + `M0 0H${f(w)}A${f(w / 2)} ${f(d)} 0 0 1 0 0z`, 'n' + L(w / 2, 0, w / 2, d)], { solid: '' }),
  S('strip-light', 'electrical', 'Strip light', 120, 12, 0, (w, d) => ['b' + R(0, 0, w, d), 'n' + L(0, d / 2, w, d / 2)], { solid: '' }),
  S('fan', 'electrical', 'Ceiling fan', 110, 110, 0, (w, d) => [...[0, 1, 2, 3].map((i) => 'b' + E(w / 2 + (Math.cos(i * 1.5708) * w) / 4, d / 2 + (Math.sin(i * 1.5708) * d) / 4, i % 2 ? w * 0.09 : w / 4, i % 2 ? d / 4 : d * 0.09)), 'k' + C(w / 2, d / 2, Math.min(w, d) * 0.07)], { solid: '' }),
  S('socket', 'electrical', 'Socket', 24, 20, 0, socket, { solid: '' }),
  S('socket-double', 'electrical', 'Double socket', 24, 20, 0, (w, d) => [...socket(w, d), 'n' + L(w * 0.3, 0, w * 0.3, d * 0.4), 'n' + L(w * 0.7, 0, w * 0.7, d * 0.4)], { solid: '' }),
  S('socket-data', 'electrical', 'Data socket', 24, 22, 0, (w, d) => ['b' + P(0, d, w / 2, 0, w, d), 'k' + C(w / 2, d * 0.66, 2.5)], { solid: '' }),
  S('socket-tv', 'electrical', 'TV socket', 24, 22, 0, (w, d) => ['b' + R(0, 0, w, d, 2), 'n' + C(w / 2, d / 2, Math.min(w, d) * 0.28), 'k' + C(w / 2, d / 2, 2)], { solid: '' }),
  S('switch', 'electrical', 'Switch', 30, 26, 0, sw(1), { solid: '' }),
  S('switch-2', 'electrical', 'Two-way switch', 30, 26, 0, sw(2), { solid: '' }),
  S('thermostat', 'electrical', 'Thermostat', 24, 24, 0, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 'n' + L(w * 0.3, d * 0.34, w * 0.7, d * 0.34), 'n' + L(w / 2, d * 0.34, w / 2, d * 0.74)], { solid: '' }),
  S('fuse-box', 'electrical', 'Consumer unit', 50, 16, 0, (w, d) => ['b' + R(0, 0, w, d), 'k' + P(0, 0, w, d, 0, d)], { solid: '' }),

  // ── safety ──
  S('extinguisher', 'safety', 'Fire extinguisher', 28, 28, 0, (w, d) => ['b' + P(w / 2, 0, w, d, 0, d), 'k' + R(w * 0.44, d * 0.4, w * 0.12, d * 0.34), 'k' + C(w / 2, d * 0.86, 1.8)], { solid: '', color: '#e8480c' }),
  S('smoke-alarm', 'safety', 'Smoke alarm', 26, 26, 0, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 'n' + E(w / 2, d / 2, w * 0.3, d * 0.3), 'k' + C(w / 2, d / 2, 2.4)], { solid: '' }),
  S('call-point', 'safety', 'Fire alarm call point', 24, 24, 0, (w, d) => ['b' + R(0, 0, w, d, 2), 'k' + C(w / 2, d / 2, Math.min(w, d) * 0.24)], { solid: '', color: '#e8480c' }),
  S('hose-reel', 'safety', 'Fire hose reel', 44, 44, 0, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 'n' + E(w / 2, d / 2, w * 0.34, d * 0.34), 'n' + E(w / 2, d / 2, w * 0.18, d * 0.18)], { solid: '', color: '#e8480c' }),
  S('exit', 'safety', 'Emergency exit', 50, 26, 0, (w, d) => ['b' + R(0, 0, w, d, 2), 'n' + L(w * 0.16, d / 2, w * 0.8, d / 2), 'n' + L(w * 0.62, d * 0.22, w * 0.82, d / 2, w * 0.62, d * 0.78)], { solid: '', color: '#9aa89a' }),
  S('first-aid', 'safety', 'First aid kit', 30, 30, 0, (w, d) => ['b' + R(0, 0, w, d, 3), 'k' + R(w * 0.42, d * 0.2, w * 0.16, d * 0.6), 'k' + R(w * 0.2, d * 0.42, w * 0.6, d * 0.16)], { solid: '' }),
  S('assembly', 'safety', 'Assembly point', 46, 46, 0, (w, d) => ['b' + E(w / 2, d / 2, w / 2, d / 2), 'n' + L(w * 0.18, d * 0.18, w * 0.4, d * 0.4), 'n' + L(w * 0.82, d * 0.18, w * 0.6, d * 0.4), 'n' + L(w * 0.18, d * 0.82, w * 0.4, d * 0.6), 'n' + L(w * 0.82, d * 0.82, w * 0.6, d * 0.6), 'k' + C(w / 2, d / 2, 3)], { solid: '', color: '#9aa89a' }),

  // ── annotation ──
  S('north', 'annotation', 'North arrow', 70, 90, 0, (w, d) => ['n' + E(w / 2, d * 0.58, w * 0.46, d * 0.36), 'k' + P(w / 2, d * 0.2, w * 0.68, d * 0.82, w / 2, d * 0.68), 'b' + P(w / 2, d * 0.2, w * 0.32, d * 0.82, w / 2, d * 0.68), 'n' + L(w * 0.42, d * 0.14, w * 0.42, 0, w * 0.58, d * 0.14, w * 0.58, 0)], { solid: '' }),
  S('scale-bar', 'annotation', 'Scale bar', 200, 14, 0, (w, d) => ['b' + R(0, 0, w, d), 'k' + R(0, 0, w / 4, d / 2), 'k' + R(w / 4, d / 2, w / 4, d / 2), 'k' + R(w / 2, 0, w / 4, d / 2), 'k' + R((w * 3) / 4, d / 2, w / 4, d / 2)], { solid: '' }),
  S('hatch', 'annotation', 'Hatched area', 200, 150, 0, (w, d) => ['n' + R(0, 0, w, d), ...hatch(w, d)], { solid: '' }),
  S('frame', 'annotation', 'Dashed frame', 200, 150, 0, (w, d) => ['d' + R(0, 0, w, d)], { solid: '' }),
];

// How the pieces without a Home Tour model stand in the 3D view (everything not listed is a plain block).
const IN_3D: Record<string, Partial<PlanSymbol>> = {
  tv: { solid: 'box', lift: 95, tone: '#15171a' },
  mirror: { solid: 'box', lift: 90, tone: '#bcd3df' },
  'towel-rail': { solid: 'box', lift: 70, h: 60, tone: '#c9ccd0' },
  'air-conditioner': { solid: 'box', lift: 215 },
  'water-heater': { solid: 'round', lift: 90 },
  radiator: { lift: 12 },
  microwave: { solid: 'box', lift: 90, tone: '#d8dadd' },
  monitor: { solid: 'box', lift: 75, tone: '#15171a' },
  laptop: { solid: 'box', lift: 75, tone: '#8e949b' },
  printer: { solid: 'box', lift: 75, tone: '#d8dadd' },
  curtains: { solid: 'box', tone: '#d9cbb3' },
  fireplace: { tone: '#b9aea0' },
  piano: { tone: '#1d1e20' },
  speaker: { tone: '#2b2d31' },
  'coat-rack': { solid: 'pole', tone: '#7a5236' },
  parasol: { solid: 'pole', tone: '#e9dcc0' },
  'trash-can': { solid: 'round', tone: '#8e949b' },
  person: { solid: 'round', tone: '#c98b5e' },
  tree: { solid: 'tree' },
  palm: { solid: 'tree' },
  bush: { solid: 'round', tone: '#7d9a6c' },
  hedge: { tone: '#7d9a6c' },
  lawn: { solid: 'box', tone: '#9dbb86' },
  paving: { solid: 'box' },
  pool: { solid: 'box', tone: '#7fc4dd' },
  shed: { tone: '#b98e62' },
};
for (const s of SYMBOLS) Object.assign(s, IN_3D[s.id]);

export const SYMBOL: Record<string, PlanSymbol> = {};
for (const s of SYMBOLS) SYMBOL[s.id] = s;

export interface OpeningDef { kind: OpeningKind; en: string; w: number; h: number; sill: number }

export const OPENINGS: OpeningDef[] = [
  { kind: 'door', en: 'Door', w: 85, h: 205, sill: 0 },
  { kind: 'double-door', en: 'Double door', w: 150, h: 205, sill: 0 },
  { kind: 'sliding-door', en: 'Sliding door', w: 180, h: 210, sill: 0 },
  { kind: 'folding-door', en: 'Folding door', w: 160, h: 205, sill: 0 },
  { kind: 'pocket-door', en: 'Pocket door', w: 85, h: 205, sill: 0 },
  { kind: 'garage-door', en: 'Garage door', w: 250, h: 215, sill: 0 },
  { kind: 'opening', en: 'Open passage', w: 100, h: 215, sill: 0 },
  { kind: 'window', en: 'Window', w: 100, h: 120, sill: 90 },
  { kind: 'window-sliding', en: 'Sliding window', w: 160, h: 120, sill: 90 },
  { kind: 'window-fixed', en: 'Fixed window', w: 120, h: 140, sill: 70 },
  { kind: 'french-window', en: 'French window', w: 140, h: 215, sill: 0 },
];
export const OPENING: Record<string, OpeningDef> = {};
for (const o of OPENINGS) OPENING[o.kind] = o;

export const isWindow = (k: OpeningKind): boolean => k === 'window' || k === 'window-sliding' || k === 'window-fixed' || k === 'french-window';

/**
 * An opening drawn in its own frame: x runs along the wall (0 in the middle), y through it (0 on the room
 * side, `th` on the far side; below 0 is inside the room). Same style letters as the symbols; 'c' clears
 * the wall behind the opening.
 */
export function drawOpening(kind: OpeningKind, w: number, th: number, flip: boolean, out: boolean): string[] {
  const x0 = -w / 2, hole = 'c' + R(x0, -0.6, w, th + 1.2), jambs = ['n' + L(x0, 0, x0, th), 'n' + L(-x0, 0, -x0, th)];
  // which side the leaf swings to, and where the hinge is
  const y = out ? th : 0, dir = out ? 1 : -1, hx = flip ? -x0 : x0, sx = flip ? -1 : 1;
  const leaf = (hinge: number, s: number, len: number): string[] => [
    'b' + P(hinge, y, hinge + s * 4, y, hinge + s * 4, y + dir * len, hinge, y + dir * len),
    't' + `M${f(hinge)} ${f(y + dir * len)}A${f(len)} ${f(len)} 0 0 ${(s > 0) === (dir > 0) ? 0 : 1} ${f(hinge + s * len)} ${f(y)}`,
  ];
  switch (kind) {
    case 'door': return [hole, ...jambs, ...leaf(hx, sx, w)];
    case 'double-door': return [hole, ...jambs, ...leaf(x0, 1, w / 2), ...leaf(-x0, -1, w / 2)];
    case 'sliding-door': return [hole, ...jambs, 'b' + R(x0, th * 0.22, w * 0.54, th * 0.24), 'b' + R(x0 + w * 0.46, th * 0.54, w * 0.54, th * 0.24)];
    case 'pocket-door': {
      // the leaf slides into the wall beside the opening, on the hinge side
      const pocket = flip ? -x0 : x0 - w * 0.55;
      return [hole, ...jambs, 'd' + R(pocket, th * 0.28, w * 0.55, th * 0.44), 'b' + R(flip ? -x0 - w * 0.5 : x0, th * 0.4, w * 0.5, th * 0.2)];
    }
    case 'folding-door': {
      const n = 4, seg = w / n, depth = seg * 0.7;
      let s = `M${f(x0)} ${f(y)}`;
      for (let i = 1; i <= n; i++) s += `L${f(x0 + seg * i * 0.62)} ${f(y + (i % 2 ? dir * depth : 0))}`;
      return [hole, ...jambs, 'n' + s, 'd' + L(x0, th / 2, -x0, th / 2)];
    }
    case 'garage-door': return [hole, ...jambs, 'b' + R(x0, th * 0.3, w, th * 0.4), 'd' + R(x0, y + (dir > 0 ? 0 : -w * 0.55), w, w * 0.55)];
    case 'opening': return [hole, ...jambs, 'd' + L(x0, 0, -x0, 0), 'd' + L(x0, th, -x0, th)];
    case 'window-sliding': return [hole, ...jambs, 'g' + R(x0, 0, w, th), 'n' + L(x0, th * 0.38, w * 0.06, th * 0.38), 'n' + L(-w * 0.06, th * 0.62, -x0, th * 0.62)];
    case 'window-fixed': return [hole, ...jambs, 'g' + R(x0, 0, w, th), 'n' + L(x0, th / 2, -x0, th / 2)];
    case 'french-window': return [hole, ...jambs, 'g' + R(x0, 0, w, th), 'n' + L(x0, th / 2, -x0, th / 2), ...leaf(x0, 1, w / 2).slice(1), ...leaf(-x0, -1, w / 2).slice(1)];
    default: return [hole, ...jambs, 'g' + R(x0, 0, w, th), 'n' + L(x0, th * 0.36, -x0, th * 0.36), 'n' + L(x0, th * 0.64, -x0, th * 0.64)];
  }
}

// ── the palette ─────────────────────────────────────────────────────────────────────────────────────────

export type PlanTool = 'draw-room' | 'draw-wall' | 'background' | NoteKind;

export interface Tile {
  key: string;
  cat: SymbolCat;
  /** translation key of the name */
  name: string;
  en: string;
  /** the picture on the tile, in a 0..box × 0..box frame */
  shapes: string[];
  box: [number, number];
  /** top-left corner of that frame, when it is not 0,0 */
  origin?: [number, number];
  room?: RoomShape;
  tool?: PlanTool;
  opening?: OpeningKind;
  sym?: string;
}

const icon = (key: string, cat: SymbolCat, en: string, shapes: string[], more: Partial<Tile>): Tile =>
  ({ key, cat, name: 'fp.sym.' + key, en, shapes, box: [100, 100], ...more });

const roomIcon = (pts: number[]): string[] => ['w' + P(...pts)];

export const TILES: Tile[] = [
  icon('room-rect', 'structure', 'Room', roomIcon([8, 14, 92, 14, 92, 86, 8, 86]), { room: 'rect' }),
  icon('room-l', 'structure', 'L-shaped room', roomIcon([8, 10, 56, 10, 56, 46, 92, 46, 92, 90, 8, 90]), { room: 'l' }),
  icon('room-u', 'structure', 'U-shaped room', roomIcon([6, 10, 38, 10, 38, 50, 62, 50, 62, 10, 94, 10, 94, 90, 6, 90]), { room: 'u' }),
  icon('room-t', 'structure', 'T-shaped room', roomIcon([6, 10, 94, 10, 94, 46, 66, 46, 66, 90, 34, 90, 34, 46, 6, 46]), { room: 't' }),
  icon('draw-room', 'structure', 'Draw a room', ['d' + P(14, 18, 86, 18, 86, 62, 52, 62, 52, 84, 14, 84), ...[[14, 18], [86, 18], [86, 62], [52, 62], [52, 84], [14, 84]].map(([x, y]) => 'k' + C(x, y, 5))], { tool: 'draw-room' }),
  icon('draw-wall', 'structure', 'Draw a wall', ['k' + P(12, 70, 80, 22, 88, 32, 20, 80), 'b' + C(16, 75, 7), 'b' + C(84, 27, 7)], { tool: 'draw-wall' }),
  ...SYMBOLS.filter((s) => s.cat === 'structure').map((s): Tile => ({ key: s.id, cat: s.cat, name: 'fp.sym.' + s.id, en: s.en, shapes: s.draw(s.w, s.d), box: [s.w, s.d], sym: s.id })),
  icon('background', 'structure', 'Picture to trace', ['b' + R(10, 18, 80, 64, 3), 'l' + P(14, 78, 38, 46, 54, 64, 66, 52, 86, 78), 's' + C(68, 36, 7)], { tool: 'background' }),

  // a short piece of wall with the opening in it, drawn in the opening's own frame
  ...OPENINGS.map((o): Tile => ({
    key: o.kind, cat: 'openings', name: 'fp.sym.' + o.kind, en: o.en, opening: o.kind,
    shapes: ['k' + R(-50, 0, 100, 14), ...drawOpening(o.kind, 64, 14, false, false)], box: [100, 100], origin: [-50, -72],
  })),

  ...SYMBOLS.filter((s) => s.cat !== 'structure' && s.cat !== 'annotation').map((s): Tile => ({ key: s.id, cat: s.cat, name: 'fp.sym.' + s.id, en: s.en, shapes: s.draw(s.w, s.d), box: [s.w, s.d], sym: s.id })),

  icon('label', 'annotation', 'Text label', ['n' + L(24, 28, 76, 28), 'n' + L(50, 28, 50, 76), 'n' + L(40, 76, 60, 76)], { tool: 'label' }),
  icon('number', 'annotation', 'Number tag', ['b' + C(50, 50, 34), 'n' + L(42, 40, 52, 32, 52, 68), 'n' + L(42, 68, 62, 68)], { tool: 'number' }),
  icon('dim', 'annotation', 'Dimension line', ['n' + L(10, 50, 90, 50), 'n' + L(10, 34, 10, 66), 'n' + L(90, 34, 90, 66), 'n' + L(4, 56, 16, 44), 'n' + L(84, 56, 96, 44)], { tool: 'dim' }),
  icon('line', 'annotation', 'Line', ['n' + L(14, 82, 86, 18)], { tool: 'line' }),
  icon('dashed', 'annotation', 'Dashed line', ['d' + L(14, 82, 86, 18)], { tool: 'dashed' }),
  icon('dotted', 'annotation', 'Dotted line', ['o' + L(14, 82, 86, 18)], { tool: 'dotted' }),
  icon('arrow', 'annotation', 'Arrow', ['n' + L(14, 82, 86, 18), 'n' + L(62, 20, 86, 18, 82, 42)], { tool: 'arrow' }),
  ...SYMBOLS.filter((s) => s.cat === 'annotation').map((s): Tile => ({ key: s.id, cat: s.cat, name: 'fp.sym.' + s.id, en: s.en, shapes: s.draw(s.w, s.d), box: [s.w, s.d], sym: s.id })),
];
