// Floor Plan Maker: files made from a plan. Everything is produced in the browser; nothing is uploaded.
import { Plan, PlanFloor, Pt, Units, add, fmtArea, itemCorners, labelPoint, mul, offsetPoly, openingCorners, openingFrame, polyArea, sub } from './plan-model';
import { SYMBOL, isWindow } from './plan-symbols';

/** Rasterises an SVG file; the longest side of the picture is `px` pixels. */
export function svgToPng(svg: string, w: number, h: number, px: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const k = px / Math.max(w, h), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * k));
      canvas.height = Math.max(1, Math.round(h * k));
      const ctx = canvas.getContext('2d');
      if (!ctx) { URL.revokeObjectURL(url); reject(new Error('no canvas')); return; }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('the drawing could not be rendered')); };
    img.src = url;
  });
}

export const PAPERS: Record<string, [number, number]> = {
  A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], Letter: [216, 279], Legal: [216, 356], Tabloid: [279, 432],
};

export interface PrintOpt { paper: string; orientation: 'auto' | 'portrait' | 'landscape'; /** 0 = fit the page, otherwise 1 : scale */ scale: number; title: string }

/** Opens the browser's print dialog with the sheet on one page (choose "Save as PDF" there for a PDF). */
export function printSheet(svg: string, wCm: number, hCm: number, o: PrintOpt): void {
  const land = o.orientation === 'landscape' || (o.orientation === 'auto' && wCm > hCm), margin = 10;
  const size = PAPERS[o.paper] ?? PAPERS['A4'];
  const css = o.scale > 0
    ? `width:${((wCm * 10) / o.scale).toFixed(2)}mm;height:${((hCm * 10) / o.scale).toFixed(2)}mm`
    : `width:${(land ? size[1] : size[0]) - margin * 2}mm;height:${(land ? size[0] : size[1]) - margin * 2 - 1}mm`;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) { frame.remove(); return; }
  const title = o.title.replace(/[<>&]/g, ' ');
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>@page{size:${o.paper} ${land ? 'landscape' : 'portrait'};margin:${margin}mm}`
    + `html,body{margin:0;padding:0}body{display:flex;align-items:center;justify-content:center}svg{${css};display:block}</style></head><body>${svg}</body></html>`);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 120000);
  }, 300);
}

// ── DXF ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Plain ASCII, with anything else written the way DXF R12 expects it. */
const dxfText = (s: string): string => [...String(s).replace(/[\r\n]+/g, ' ')].map((c) => (c.charCodeAt(0) < 128 ? c : `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)).join('');

/**
 * The floor as a DXF R12 drawing: walls, room outlines, openings, furniture outlines and room names, each on
 * its own layer. Millimetres for metric plans, inches for imperial ones; y points up as CAD programs expect.
 */
export function floorDxf(plan: Plan, floor: PlanFloor, units: Units): string {
  const imperial = units === 'ft' || units === 'in', k = imperial ? 1 / 2.54 : 10;
  const n = (v: number) => (Math.round(v * k * 1000) / 1000).toString();
  const out: string[] = [];
  const P = (p: Pt): [string, string] => [n(p.x), n(-p.y)];
  const closed = (layer: string, pts: Pt[], close = true) => {
    out.push('0', 'POLYLINE', '8', layer, '66', '1', '70', close ? '1' : '0');
    for (const p of pts) { const [x, y] = P(p); out.push('0', 'VERTEX', '8', layer, '10', x, '20', y); }
    out.push('0', 'SEQEND');
  };
  const label = (layer: string, p: Pt, height: number, s: string) => {
    const [x, y] = P(p);
    out.push('0', 'TEXT', '8', layer, '10', x, '20', y, '40', n(height), '1', dxfText(s), '72', '1', '11', x, '21', y);
  };

  const layers = ['WALLS', 'ROOMS', 'OPENINGS', 'FURNITURE', 'TEXT'];
  out.push('0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(layers.length));
  layers.forEach((l, i) => out.push('0', 'LAYER', '2', l, '70', '0', '62', String([7, 8, 5, 3, 1][i]), '6', 'CONTINUOUS'));
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

  for (const r of floor.rooms) {
    closed('WALLS', offsetPoly(r.pts, plan.wallThick));
    closed('ROOMS', r.pts);
    const c = labelPoint(r.pts);
    if (r.name) label('TEXT', { x: c.x, y: c.y - 12 }, 16, r.name);
    label('TEXT', { x: c.x, y: c.y + 12 }, 12, fmtArea(polyArea(r.pts), units).replace('²', '2'));
  }
  for (const w of floor.walls) {
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, h = { x: ((w.b.y - w.a.y) / len) * (w.thick / 2), y: (-(w.b.x - w.a.x) / len) * (w.thick / 2) };
    closed('WALLS', [add(w.a, h), add(w.b, h), sub(w.b, h), sub(w.a, h)]);
  }
  for (const o of floor.openings) {
    const fr = openingFrame(plan, floor, o);
    if (!fr) continue;
    closed('OPENINGS', openingCorners(fr, o.w));
    if (o.kind === 'door') {
      // the leaf and its swing, as a fan of short lines
      const side = o.out ? 1 : -1, hinge = add(add(fr.c, mul(fr.u, (o.flip ? 1 : -1) * (o.w / 2))), mul(fr.n, o.out ? fr.th : 0));
      const arc: Pt[] = [hinge];
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * (Math.PI / 2);
        arc.push(add(hinge, add(mul(fr.u, (o.flip ? -1 : 1) * Math.cos(a) * o.w), mul(fr.n, side * Math.sin(a) * o.w))));
      }
      closed('OPENINGS', arc);
    } else if (isWindow(o.kind)) {
      const m = mul(fr.n, fr.th / 2), h = mul(fr.u, o.w / 2);
      closed('OPENINGS', [add(sub(fr.c, h), m), add(add(fr.c, h), m)], false);
    }
  }
  for (const i of floor.items) {
    closed('FURNITURE', itemCorners(i));
    const name = i.name || SYMBOL[i.sym]?.en;
    if (name && Math.min(i.w, i.d) > 35) label('TEXT', { x: i.x, y: i.y }, 8, name);
  }
  for (const note of floor.notes) {
    if (note.kind === 'label' || note.kind === 'number') label('TEXT', { x: note.x, y: note.y }, note.size ?? 18, note.text ?? '');
    else closed('TEXT', [{ x: note.x, y: note.y }, { x: note.x2, y: note.y2 }], false);
  }
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\r\n') + '\r\n';
}

/** A safe file name made from the plan's title. */
export function fileName(title: string, floor: string, ext: string): string {
  const clean = (s: string) => s.trim().replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, '-').slice(0, 60);
  return [clean(title) || 'floor-plan', clean(floor)].filter(Boolean).join('-') + '.' + ext;
}
