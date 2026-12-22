// Floor Plan Maker: turns one floor into SVG markup. The same drawing is shown in the editor and written
// to the exported files; only the inks differ (theme variables on screen, plain colours in a file).
// All text that comes from the user goes through esc(), and colours through safeColor().
import {
  Box, Plan, PlanFloor, PlanItem, PlanNote, PlanRoom, Pt, Units, add, bbox, dimChains, dist, edgeOf, floorArea, fmtArea, fmtLen,
  itemCorners, labelPoint, mul, offsetPoly, openingFrame, polyArea, safeColor, sub,
} from './plan-model';
import { SYMBOL, drawOpening, isWindow } from './plan-symbols';

export interface Ink {
  wall: string;
  wallLine: string;
  /** dimensions and everything else drawn on the bare sheet */
  dim: string;
  text: string;
  paper: string;
  /** outlines of floors, furniture and openings: these sit on light fills, so they stay dark in every theme */
  line: string;
  glass: string;
  leaf: string;
  ghost: string;
}

export const SCREEN_INK: Ink = {
  wall: 'var(--fp-wall)', wallLine: 'var(--fp-wall-line)', dim: 'var(--fp-dim)', text: 'var(--fp-text)', paper: 'var(--fp-paper)',
  line: '#17293a', glass: '#cfe4ef', leaf: '#bfd6b2', ghost: 'var(--fp-ghost)',
};
export const PRINT_INK: Ink = {
  wall: '#1d3044', wallLine: '#0b1f33', dim: '#b83605', text: '#0b1f33', paper: '#ffffff', line: '#17293a', glass: '#cfe4ef', leaf: '#bfd6b2', ghost: '#9aa7b3',
};
export const MONO_INK: Ink = {
  wall: '#111111', wallLine: '#000000', dim: '#000000', text: '#000000', paper: '#ffffff', line: '#000000', glass: '#ffffff', leaf: '#ffffff', ghost: '#888888',
};

export interface RenderOpt {
  units: Units;
  dims: boolean;
  labels: boolean;
  items: boolean;
  notes: boolean;
  /** 1 = normal text size */
  font: number;
  ink: Ink;
  /** black lines on white, no colour fills */
  mono?: boolean;
  /** the floor below, drawn as a faint outline */
  ghost?: PlanFloor | null;
  background?: boolean;
  /** the picture laid over the plan instead of under it, to compare the two */
  backgroundOver?: boolean;
  /** room labels show the name above the area */
  names: boolean;
  /** wall lengths written inside every room */
  measureAll?: boolean;
}

const f = (v: number): number => Math.round(v * 100) / 100;
export const esc = (s: string): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const poly = (pts: Pt[]): string => pts.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join('') + 'z';

/** A slightly darker tone of a colour, for cushions and insets. */
export function shade(hex: string, k = 0.13): string {
  const h = hex.length === 4 ? '#' + [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(0, 7);
  const n = parseInt(h.slice(1), 16);
  if (!isFinite(n)) return hex;
  const mix = (v: number, to: number) => Math.round(v + (to - v) * k);
  return '#' + [mix((n >> 16) & 255, 11), mix((n >> 8) & 255, 31), mix(n & 255, 51)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Dark text on light floors, light text on dark ones. */
function readable(hex: string): string {
  const n = parseInt((hex.length === 4 ? '#' + [...hex.slice(1)].map((c) => c + c).join('') : hex).slice(1, 7), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum < 0.45 ? '#ffffff' : '#0b1f33';
}

/** One symbol shape (style letter + path) as an SVG element. */
export function shapeSvg(shape: string, body: string, ink: Ink, lw: number, clear = ink.paper): string {
  const d = shape.slice(1), line = `stroke="${ink.line}" stroke-width="${f(lw)}" stroke-linejoin="round" stroke-linecap="round"`;
  switch (shape[0]) {
    case 'b': return `<path d="${d}" fill="${body}" ${line}/>`;
    case 's': return `<path d="${d}" fill="${shade(body)}" ${line}/>`;
    case 'k': return `<path d="${d}" fill="${ink.line}"/>`;
    case 'g': return `<path d="${d}" fill="${ink.glass}" ${line}/>`;
    case 'l': return `<path d="${d}" fill="${ink.leaf}" ${line}/>`;
    case 'c': return `<path d="${d}" fill="${clear}"/>`;
    case 'w': return `<path d="${d}" fill="${body}" stroke="${ink.line}" stroke-width="${f(lw * 6)}" stroke-linejoin="miter"/>`;
    case 't': return `<path d="${d}" fill="none" stroke="${ink.line}" stroke-width="${f(lw * 0.6)}" stroke-linecap="round" opacity="0.7"/>`;
    case 'd': return `<path d="${d}" fill="none" ${line} stroke-dasharray="${f(lw * 5)} ${f(lw * 4)}"/>`;
    case 'o': return `<path d="${d}" fill="none" ${line} stroke-dasharray="0 ${f(lw * 3.4)}"/>`;
    default: return `<path d="${d}" fill="none" ${line}/>`;
  }
}

function text(x: number, y: number, s: string, size: number, fill: string, more = ''): string {
  return `<text x="${f(x)}" y="${f(y)}" font-size="${f(size)}" fill="${fill}" text-anchor="middle" ${more}>${esc(s)}</text>`;
}

/** The angle text is turned by to run along a line and still read from the left or from below. */
function upright(u: Pt): number {
  let ang = (Math.atan2(u.y, u.x) * 180) / Math.PI;
  if (ang >= 89.99) ang -= 180; else if (ang < -90.01) ang += 180;
  return ang;
}

/**
 * A measured line: the line, a slash at each end and the length written beside it. The text sits above the
 * line as it is read, unless `toward` says which side it goes on (the chains around the plan keep it outside).
 */
function measure(a: Pt, b: Pt, label: string, o: RenderOpt, color: string, toward?: Pt): string {
  const len = dist(a, b);
  if (len < 0.5) return '';
  const u = mul(sub(b, a), 1 / len), n = { x: u.y, y: -u.x }, size = 13 * o.font, t = 5 * o.font;
  const tick = (p: Pt) => `<path d="M${f(p.x - (u.x - n.x) * t)} ${f(p.y - (u.y - n.y) * t)}L${f(p.x + (u.x - n.x) * t)} ${f(p.y + (u.y - n.y) * t)}" stroke="${color}" stroke-width="${f(1.6 * o.font)}"/>`;
  let out = `<path d="M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}" stroke="${color}" stroke-width="${f(0.9 * o.font)}" fill="none"/>` + tick(a) + tick(b);
  if (len > size * 1.15) {
    const ang = upright(u), r = (ang * Math.PI) / 180, side = toward ?? { x: Math.sin(r), y: -Math.cos(r) };
    const m = { x: (a.x + b.x) / 2 + side.x * size * 0.8, y: (a.y + b.y) / 2 + side.y * size * 0.8 };
    out += `<text x="${f(m.x)}" y="${f(m.y)}" font-size="${f(len < size * 2.4 ? size * 0.8 : size)}" fill="${color}" text-anchor="middle" dominant-baseline="central" transform="rotate(${f(ang)} ${f(m.x)} ${f(m.y)})">${esc(label)}</text>`;
  }
  return out;
}

function roomWalls(plan: Plan, floor: PlanFloor, o: RenderOpt): string {
  const wall = o.mono ? o.ink.wall : plan.wallColor || o.ink.wall;
  const outer = floor.rooms.map((r) => poly(offsetPoly(r.pts, plan.wallThick)));
  // every outline first, then every fill: where walls of two rooms overlap no line is left inside them
  return outer.map((d) => `<path d="${d}" fill="none" stroke="${o.ink.wallLine}" stroke-width="3.2" stroke-linejoin="miter"/>`).join('')
    + outer.map((d) => `<path d="${d}" fill="${wall}"/>`).join('');
}

function freeWalls(plan: Plan, floor: PlanFloor, o: RenderOpt): string {
  const wall = o.mono ? o.ink.wall : plan.wallColor || o.ink.wall;
  return floor.walls.map((w) => {
    const len = dist(w.a, w.b) || 1, n = { x: ((w.b.y - w.a.y) / len) * (w.thick / 2), y: (-(w.b.x - w.a.x) / len) * (w.thick / 2) };
    return `<path d="${poly([add(w.a, n), add(w.b, n), sub(w.b, n), sub(w.a, n)])}" fill="${wall}" stroke="${o.ink.wallLine}" stroke-width="1.6"/>`;
  }).join('');
}

function roomFloors(floor: PlanFloor, o: RenderOpt): string {
  return floor.rooms.map((r) => `<path d="${poly(r.pts)}" fill="${o.mono ? '#ffffff' : safeColor(r.color, '#f3eee2')}" stroke="${o.ink.line}" stroke-width="1.6" stroke-linejoin="miter"/>`).join('');
}

function openings(plan: Plan, floor: PlanFloor, o: RenderOpt): string {
  let out = '';
  for (const op of floor.openings) {
    const fr = openingFrame(plan, floor, op);
    if (!fr) continue;
    const room = floor.rooms.find((r) => r.id === op.room);
    const clear = o.mono ? '#ffffff' : room ? safeColor(room.color, '#f3eee2') : o.ink.paper;
    const shapes = drawOpening(op.kind, op.w, fr.th, !!op.flip, !!op.out);
    out += `<g transform="matrix(${f(fr.u.x)} ${f(fr.u.y)} ${f(fr.n.x)} ${f(fr.n.y)} ${f(fr.c.x)} ${f(fr.c.y)})">`
      + shapes.map((s) => shapeSvg(s, '#ffffff', o.ink, isWindow(op.kind) ? 1.1 : 1.4, clear)).join('') + '</g>';
  }
  return out;
}

/** `bare`: the piece lies on the open sheet, not on a room floor. */
export function itemSvg(item: PlanItem, o: RenderOpt, bare = false): string {
  const sym = SYMBOL[item.sym];
  if (!sym) return '';
  // a north arrow or scale bar on the open sheet is drawn in the sheet's own inks: dark on paper, light on the blueprint
  const onSheet = bare && sym.cat === 'annotation';
  const ink = onSheet ? { ...o.ink, line: o.ink.text } : o.ink;
  const body = o.mono ? '#ffffff' : onSheet && !item.color ? o.ink.paper : safeColor(item.color, sym.color ?? '#ffffff');
  // small symbols (sockets, switches) get finer lines
  const lw = Math.max(0.5, Math.min(1.3, Math.min(item.w, item.d) / 22));
  let inner = sym.draw(item.w, item.d).map((s) => shapeSvg(s, body, ink, lw)).join('');
  if (item.sym === 'scale-bar') {
    const size = 11 * o.font;
    inner += text(0, -size * 0.45, '0', size, o.ink.text) + text(item.w, -size * 0.45, fmtLen(item.w, o.units), size, o.ink.text) + text(item.w / 2, -size * 0.45, fmtLen(item.w / 2, o.units), size, o.ink.text);
  }
  return `<g transform="translate(${f(item.x)} ${f(item.y)}) rotate(${f(item.rot)})${item.mirror ? ' scale(-1 1)' : ''} translate(${f(-item.w / 2)} ${f(-item.d / 2)})">${inner}</g>`;
}

function roomLabels(floor: PlanFloor, o: RenderOpt): string {
  let out = '';
  for (const r of floor.rooms) {
    const floorColor = o.mono ? '#ffffff' : safeColor(r.color, '#f3eee2');
    const p = labelPoint(r.pts), fill = o.mono ? '#000000' : readable(floorColor), size = 19 * o.font;
    const halo = `stroke="${floorColor}" stroke-opacity="0.88" stroke-width="${f(size * 0.3)}" paint-order="stroke" stroke-linejoin="round"`;
    const area = fmtArea(polyArea(r.pts), o.units);
    if (o.names && r.name) {
      out += text(p.x, p.y - size * 0.15, r.name, size, fill, 'font-weight="650" ' + halo) + text(p.x, p.y + size * 0.95, area, size * 0.78, fill, halo);
    } else out += text(p.x, p.y + size * 0.35, area, size, fill, 'font-weight="650" ' + halo);
  }
  return out;
}

function wallLengths(floor: PlanFloor, o: RenderOpt): string {
  let out = '';
  for (const r of floor.rooms) {
    if (!r.measure && !o.measureAll) continue;
    const fill = o.mono ? '#000000' : readable(safeColor(r.color, '#f3eee2')), size = 12 * o.font;
    for (let i = 0; i < r.pts.length; i++) {
      const e = edgeOf(r.pts, i);
      if (e.len < size * 2.2) continue;
      const ang = upright(e.u);
      const m = { x: (e.a.x + e.b.x) / 2 - e.n.x * size * 1.15, y: (e.a.y + e.b.y) / 2 - e.n.y * size * 1.15 };
      out += `<text x="${f(m.x)}" y="${f(m.y)}" font-size="${f(size)}" fill="${fill}" opacity="0.85" text-anchor="middle" dominant-baseline="central" transform="rotate(${f(ang)} ${f(m.x)} ${f(m.y)})">${esc(fmtLen(e.len, o.units))}</text>`;
    }
  }
  return out;
}

/** How far outside the walls the first and the second dimension line run. */
export const dimGap = (o: { font: number }): [number, number] => [34 * o.font, 68 * o.font];

function dimensions(plan: Plan, floor: PlanFloor, o: RenderOpt): string {
  const d = dimChains(plan, floor);
  if (!d) return '';
  const [g1, g2] = dimGap(o), b = d.box, color = o.ink.dim;
  let out = '';
  for (const c of d.chains) {
    const horizontal = c.side === 'top' || c.side === 'bottom', sign = c.side === 'top' || c.side === 'left' ? -1 : 1;
    const base = c.side === 'top' ? b.y0 : c.side === 'bottom' ? b.y1 : c.side === 'left' ? b.x0 : b.x1;
    const at = (v: number, gap: number): Pt => (horizontal ? { x: v, y: base + sign * gap } : { x: base + sign * gap, y: v });
    // text always sits on the outer side of its line
    const outer: Pt = horizontal ? { x: 0, y: sign } : { x: sign, y: 0 };
    for (let i = 0; i + 1 < c.stops.length; i++) {
      out += measure(at(c.stops[i], g1), at(c.stops[i + 1], g1), fmtLen(c.stops[i + 1] - c.stops[i], o.units), o, color, outer);
    }
    const first = c.stops[0], last = c.stops[c.stops.length - 1];
    if (c.stops.length > 4) out += measure(at(first, g2), at(last, g2), fmtLen(last - first, o.units), o, color, outer);
    // short witness lines from the walls to the chain
    for (const v of [first, last]) {
      const p = at(v, 6 * o.font), q = at(v, (c.stops.length > 4 ? g2 : g1) + 6 * o.font);
      out += `<path d="M${f(p.x)} ${f(p.y)}L${f(q.x)} ${f(q.y)}" stroke="${color}" stroke-width="${f(0.6 * o.font)}" opacity="0.6"/>`;
    }
  }
  return out;
}

export function noteSvg(n: PlanNote, o: RenderOpt): string {
  const color = o.mono ? '#000000' : safeColor(n.color, '') || o.ink.text;
  const size = (n.size ?? 18) * o.font;
  const halo = `stroke="${o.ink.paper}" stroke-width="${f(size * 0.22)}" paint-order="stroke" stroke-linejoin="round"`;
  switch (n.kind) {
    case 'label': {
      const lines = String(n.text ?? '').split('\n');
      return lines.map((l, i) => `<text x="${f(n.x)}" y="${f(n.y + i * size * 1.25)}" font-size="${f(size)}" fill="${color}" text-anchor="middle" dominant-baseline="central" font-weight="600" ${halo}>${esc(l)}</text>`).join('');
    }
    case 'number': {
      const r = size * 0.9;
      return `<circle cx="${f(n.x)}" cy="${f(n.y)}" r="${f(r)}" fill="${o.ink.paper}" stroke="${color}" stroke-width="${f(1.5 * o.font)}"/>`
        + `<text x="${f(n.x)}" y="${f(n.y)}" font-size="${f(size)}" fill="${color}" text-anchor="middle" dominant-baseline="central" font-weight="650">${esc(String(n.text ?? ''))}</text>`;
    }
    case 'dim': return measure({ x: n.x, y: n.y }, { x: n.x2, y: n.y2 }, fmtLen(dist({ x: n.x, y: n.y }, { x: n.x2, y: n.y2 }), o.units), o, color);
    default: {
      const a = { x: n.x, y: n.y }, b = { x: n.x2, y: n.y2 }, lw = 1.8 * o.font;
      const dash = n.kind === 'dashed' ? ` stroke-dasharray="${f(lw * 5)} ${f(lw * 4)}"` : n.kind === 'dotted' ? ` stroke-dasharray="0 ${f(lw * 3.2)}"` : '';
      let out = `<path d="M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}" fill="none" stroke="${color}" stroke-width="${f(lw)}" stroke-linecap="round"${dash}/>`;
      if (n.kind === 'arrow') {
        const len = dist(a, b) || 1, u = mul(sub(b, a), 1 / len), s = Math.min(16 * o.font, len * 0.5), w = { x: -u.y, y: u.x };
        const p = sub(b, mul(u, s));
        out += `<path d="${poly([b, add(p, mul(w, s * 0.42)), sub(p, mul(w, s * 0.42))])}" fill="${color}"/>`;
      }
      return out;
    }
  }
}

/** The whole floor, ready to go inside an <svg> whose user units are centimetres. */
export function renderFloor(plan: Plan, floor: PlanFloor, o: RenderOpt): string {
  let out = '';
  const b = o.background && floor.bg && (!floor.bg.ref || o.backgroundOver) ? floor.bg : undefined;
  const picture = b ? `<image href="${esc(b.src)}" x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" opacity="${f(b.opacity)}" preserveAspectRatio="none"/>` : '';
  if (!o.backgroundOver) out += picture;
  if (o.ghost) {
    out += o.ghost.rooms.map((r) => `<path d="${poly(offsetPoly(r.pts, plan.wallThick))}" fill="none" stroke="${o.ink.ghost}" stroke-width="1.6" stroke-dasharray="9 7"/>`).join('');
  }
  const under = floor.items.filter((i) => SYMBOL[i.sym]?.under), over = floor.items.filter((i) => !SYMBOL[i.sym]?.under);
  // lawns and paving lie outside the rooms, so they go under the walls
  if (o.items) out += under.filter((i) => !floor.rooms.some((r) => inside(r, i))).map((i) => itemSvg(i, o, true)).join('');
  out += roomWalls(plan, floor, o) + roomFloors(floor, o);
  if (o.items) out += under.filter((i) => floor.rooms.some((r) => inside(r, i))).map((i) => itemSvg(i, o)).join('');
  out += freeWalls(plan, floor, o) + openings(plan, floor, o);
  if (o.items) out += over.map((i) => itemSvg(i, o, !floor.rooms.some((r) => inside(r, i)))).join('');
  if (o.labels) out += roomLabels(floor, o);
  out += wallLengths(floor, o);
  if (o.dims) out += dimensions(plan, floor, o);
  if (o.notes) out += floor.notes.map((n) => noteSvg(n, o)).join('');
  if (o.backgroundOver) out += picture;
  return out;
}

function inside(room: PlanRoom, item: PlanItem): boolean {
  const b = bbox(room.pts);
  return item.x > b.x0 && item.x < b.x1 && item.y > b.y0 && item.y < b.y1;
}

/** The box that holds everything drawn on a floor (an empty floor gets a room-sized box). */
export function floorBounds(plan: Plan, floor: PlanFloor, o: { dims: boolean; font: number; background?: boolean }): Box {
  const pts: Pt[] = [];
  for (const r of floor.rooms) pts.push(...offsetPoly(r.pts, plan.wallThick));
  if (floor.rooms.length && o.dims) {
    const b = bbox(pts), m = dimGap(o)[1] + 22 * o.font;
    pts.push({ x: b.x0 - m, y: b.y0 - m }, { x: b.x1 + m, y: b.y1 + m });
  }
  for (const w of floor.walls) pts.push({ x: w.a.x - w.thick, y: w.a.y - w.thick }, { x: w.b.x + w.thick, y: w.b.y + w.thick }, { x: w.a.x + w.thick, y: w.a.y + w.thick }, { x: w.b.x - w.thick, y: w.b.y - w.thick });
  for (const i of floor.items) pts.push(...itemCorners(i));
  for (const op of floor.openings) {
    const fr = openingFrame(plan, floor, op);
    if (fr && !isWindow(op.kind)) pts.push(add(fr.c, mul(fr.n, op.out ? fr.th + op.w : -op.w)));
  }
  for (const n of floor.notes) {
    pts.push({ x: n.x, y: n.y });
    if (n.kind === 'label' || n.kind === 'number') {
      const half = Math.max(20, (String(n.text ?? '').length * (n.size ?? 18) * 0.32));
      pts.push({ x: n.x - half, y: n.y - 24 }, { x: n.x + half, y: n.y + 24 });
    } else pts.push({ x: n.x2, y: n.y2 });
  }
  if (o.background && floor.bg && !floor.bg.ref) pts.push({ x: floor.bg.x, y: floor.bg.y }, { x: floor.bg.x + floor.bg.w, y: floor.bg.y + floor.bg.h });
  if (!pts.length) return { x0: -350, y0: -250, x1: 350, y1: 250 };
  return bbox(pts);
}

export interface SheetOpt extends RenderOpt {
  /** a strip under the drawing with the title, the floor, the total area and a scale bar */
  titleBlock: boolean;
  grid?: boolean;
}

/** A complete SVG file of one floor. `box` is returned so callers can size a picture or a printed page. */
export function sheetSvg(plan: Plan, floor: PlanFloor, o: SheetOpt, today: string): { svg: string; w: number; h: number } {
  const b = floorBounds(plan, floor, o), pad = 36, strip = o.titleBlock ? 62 * o.font : 0;
  const x = b.x0 - pad, y = b.y0 - pad, w = b.x1 - b.x0 + pad * 2, h = b.y1 - b.y0 + pad * 2 + strip;
  let body = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${o.ink.paper}"/>`;
  if (o.grid) {
    body += `<defs><pattern id="g" x="0" y="0" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="${o.ink.ghost}" stroke-width="0.5" opacity="0.5"/></pattern></defs>`
      + `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h - strip)}" fill="url(#g)"/>`;
  }
  body += renderFloor(plan, floor, o);
  if (o.titleBlock) {
    const ty = y + h - strip, small = 10 * o.font, big = 19 * o.font, ink = o.ink.text;
    const bar = Math.max(100, Math.round(w / 6 / 100) * 100);
    body += `<path d="M${f(x)} ${f(ty)}H${f(x + w)}" stroke="${ink}" stroke-width="1.4"/>`
      + `<text x="${f(x + 18)}" y="${f(ty + strip * 0.36)}" font-size="${f(small)}" fill="${ink}" opacity="0.65" letter-spacing="1.2">${esc((floor.name || '').toUpperCase())}${plan.address ? ' · ' + esc(plan.address.toUpperCase()) : ''}</text>`
      + `<text x="${f(x + 18)}" y="${f(ty + strip * 0.76)}" font-size="${f(big)}" fill="${ink}" font-weight="650">${esc(plan.title || '')}</text>`
      + `<text x="${f(x + w - 18)}" y="${f(ty + strip * 0.36)}" font-size="${f(small)}" fill="${ink}" opacity="0.65" text-anchor="end" letter-spacing="1.2">${esc(fmtArea(floorArea(floor), o.units))} · ${esc(today)}</text>`
      + `<path d="M${f(x + w - 18 - bar)} ${f(ty + strip * 0.7)}h${f(bar)}M${f(x + w - 18 - bar)} ${f(ty + strip * 0.6)}v${f(strip * 0.2)}M${f(x + w - 18)} ${f(ty + strip * 0.6)}v${f(strip * 0.2)}M${f(x + w - 18 - bar / 2)} ${f(ty + strip * 0.64)}v${f(strip * 0.12)}" stroke="${ink}" stroke-width="1.4" fill="none"/>`
      + `<text x="${f(x + w - 26 - bar)}" y="${f(ty + strip * 0.76)}" font-size="${f(small)}" fill="${ink}" text-anchor="end">${esc(fmtLen(bar, o.units))}${o.units === 'ft' || o.units === 'in' ? '' : ' ' + o.units}</text>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(x)} ${f(y)} ${f(w)} ${f(h)}" width="${f(w)}" height="${f(h)}" font-family="Helvetica, Arial, sans-serif">${body}</svg>`;
  return { svg, w, h };
}
