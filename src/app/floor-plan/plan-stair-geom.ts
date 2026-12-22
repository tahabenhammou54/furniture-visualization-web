// Floor Plan Maker: where stairs are on the plan, without anything of the 3D view in it (the editor and the
// picture import use it too).
//
// Plan sizes are in centimetres with y down the page. A stairs symbol is drawn in its own box (0..w across,
// 0..d down): the straight flight climbs from the bottom of the box (y = d) to its top (y = 0), the L climbs its
// left leg, turns on the landing in the top left corner and leaves on the right, and the spiral starts at the
// bottom of the circle and turns clockwise on the page.
//
// Two straight flights drawn side by side that run opposite ways are one staircase that turns back on itself (a
// "U", the way a plan read from a picture stores it): the first climbs to a landing at half height, the second
// comes back from the landing to the floor above.
import { Plan, PlanFloor, PlanItem, Pt, bbox, flatMap, hitItem, inPoly, itemCorners, openingFrame, polyArea, rotate, segDist } from './plan-model';
import { isWindow } from './plan-symbols';

export const STAIRS = ['stairs', 'stairs-l', 'stairs-spiral'];
export const isStairs = (sym: string): boolean => STAIRS.includes(sym);

/** A point of the symbol's own box (sx 0..w, sy 0..d) on the plan. */
export function onPlan(item: PlanItem, sx: number, sy: number): Pt {
  const lx = (sx - item.w / 2) * (item.mirror ? -1 : 1), ly = sy - item.d / 2;
  return rotate({ x: item.x + lx, y: item.y + ly }, { x: item.x, y: item.y }, item.rot);
}

/** Leg width of the L-shaped stairs (cm), as the symbol draws it. */
export const legOf = (item: PlanItem): number => Math.min(item.w, item.d) * 0.48;

/** The spiral turns this far from bottom to top: a little short of a full turn, so there is headroom. */
export const SWEEP = Math.PI * 2 * 0.85;

/**
 * A stairwell in the floor above, on the plan: its outline, which of its edges are left open to step off, and
 * the convex pieces it is made of (what is cut out of the floors and the walls).
 */
export interface Well { pts: Pt[]; open: boolean[]; parts: Pt[][] }

/** The stairwell one flight of stairs needs in the floor above. */
export function stairWell(item: PlanItem): Well {
  const { w, d } = item, at = (pts: [number, number][]): Pt[] => pts.map(([sx, sy]) => onPlan(item, sx, sy));
  if (item.sym === 'stairs-l') {
    const s = legOf(item);
    // corners: (0,0) (w,0) (w,s) (s,s) (s,d) (0,d); edge 1 is the far end of the top leg
    return { pts: at([[0, 0], [w, 0], [w, s], [s, s], [s, d], [0, d]]), open: [false, true, false, false, false, false], parts: [at([[0, 0], [w, 0], [w, s], [0, s]]), at([[0, s], [s, s], [s, d], [0, d]])] };
  }
  if (item.sym === 'stairs-spiral') {
    const n = 28, ring: [number, number][] = [], open: boolean[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      ring.push([w / 2 + (Math.sin(a) * w) / 2, d / 2 + (Math.cos(a) * d) / 2]);
      // in the box, the angle runs from the bottom (+y) turning towards +x: the top step ends at SWEEP
      const after = (((i + 0.5) / n) * Math.PI * 2 - SWEEP + Math.PI * 4) % (Math.PI * 2);
      open.push(after < 1.0 || after > Math.PI * 2 - 0.45);
    }
    const pts = at(ring);
    return { pts, open, parts: [pts] };
  }
  // edge 0 is the top of the box: where the straight flight arrives
  const pts = at([[0, 0], [w, 0], [w, d], [0, d]]);
  return { pts, open: [true, false, false, false], parts: [pts] };
}

/** One flight of a staircase that turns back: which of the two it is, the other flight, the depth of the landing (cm). */
export interface Turn { role: 'lower' | 'upper'; mate: PlanItem; landing: number }

/** Where the centre of `b` lies seen from the box of `a`: cm from a's centre, x across the flight, y along it. */
export function inFrame(a: PlanItem, b: PlanItem): Pt {
  const q = rotate({ x: b.x, y: b.y }, { x: a.x, y: a.y }, -a.rot);
  return { x: (q.x - a.x) * (a.mirror ? -1 : 1), y: q.y - a.y };
}

/**
 * The straight flights that belong together as stairs that turn back: side by side, as long as each other,
 * running opposite ways. The one drawn first is the lower flight.
 */
export function stairTurns(items: PlanItem[]): Map<string, Turn> {
  const out = new Map<string, Turn>(), flights = items.filter((i) => i.sym === 'stairs');
  for (let i = 0; i < flights.length; i++) {
    const a = flights[i];
    if (out.has(a.id)) continue;
    for (let j = i + 1; j < flights.length; j++) {
      const b = flights[j];
      if (out.has(b.id)) continue;
      if (Math.abs(((((a.rot - b.rot) % 360) + 360) % 360) - 180) > 3) continue;
      if (Math.abs(a.d - b.d) > Math.max(a.d, b.d) * 0.2) continue;
      const q = inFrame(a, b), gap = Math.abs(q.x) - (a.w + b.w) / 2;
      if (Math.abs(q.y) > a.d * 0.2 || gap < -12 || gap > 30) continue;
      const landing = Math.min(Math.max(a.w, b.w), Math.min(a.d, b.d) * 0.35);
      out.set(a.id, { role: 'lower', mate: b, landing });
      out.set(b.id, { role: 'upper', mate: a, landing });
      break;
    }
  }
  return out;
}

/** The stairwell of stairs that turn back: one opening over both flights, open where the upper flight arrives. */
function turnWell(lower: PlanItem, upper: PlanItem): Well {
  const q = inFrame(lower, upper), W = lower.w, D = lower.d;
  const u0 = q.x + W / 2 - upper.w / 2, u1 = q.x + W / 2 + upper.w / 2, x0 = Math.min(0, u0), x1 = Math.max(W, u1);
  // the upper flight ends beside the foot of the lower one: that part of the bottom edge is the way out
  const right = q.x > 0, m = right ? (W + u0) / 2 : u1 / 2;
  const at = (pts: [number, number][]): Pt[] => pts.map(([sx, sy]) => onPlan(lower, sx, sy));
  return { pts: at([[x0, 0], [x1, 0], [x1, D], [m, D], [x0, D]]), open: [false, false, right, !right, false], parts: [at([[x0, 0], [x1, 0], [x1, D], [x0, D]])] };
}

/** The stairwells a floor needs for the stairs that come up from the floor below. */
export function stairWells(items: PlanItem[]): Well[] {
  const stairs = items.filter((i) => isStairs(i.sym)), turns = stairTurns(stairs), out: Well[] = [];
  for (const it of stairs) {
    const t = turns.get(it.id);
    if (!t) out.push(stairWell(it));
    else if (t.role === 'lower') out.push(turnWell(it, t.mate));
  }
  return out;
}

/**
 * True when a point of the plan is within the box of these stairs. The box, not the outline: the middle of an
 * L-shaped stairs' box is in the notch of the L.
 */
export function onStairs(item: PlanItem, p: Pt): boolean {
  return hitItem(item, p, 10);
}

/** Says whether a stretch of the plan (two points) runs along a wall, where a handrail is not wanted. */
export type WallTest = (a: Pt, b: Pt) => boolean;

/** A side of the stairs runs along a wall when both its ends and its middle are close to the same wall line. */
export function nearWall(segments: [Pt, Pt][], reach = 22): WallTest {
  return (a, b) => {
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    return segments.some(([p, q]) => {
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      if (Math.abs((u.x * (q.x - p.x) + u.y * (q.y - p.y)) / l) < 0.97) return false; // not parallel
      return segDist(a, p, q).d < reach && segDist(b, p, q).d < reach && segDist(m, p, q).d < reach;
    });
  };
}

// ── cutting the stairwell out ───────────────────────────────────────────────────────────────────────────

const middle = (pts: Pt[]): Pt => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });

/** `poly` cut along the line a→b: what lies on the side where cross(b - a, p - a) has the sign of `keep`. */
function clipHalf(poly: Pt[], a: Pt, b: Pt, keep: number): Pt[] {
  const side = (p: Pt): number => keep * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const t = sp / (sp - sq); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); }
  }
  return out.filter((p, i) => { const q = out[(i + 1) % out.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 0.01; });
}

/** What is left of an outline when the convex outline `hole` is taken out of it, as pieces that lie side by side. */
function minus(poly: Pt[], hole: Pt[]): Pt[][] {
  const c = middle(hole), n = hole.length;
  const inside = (a: Pt, b: Pt): number => ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) >= 0 ? 1 : -1);
  // the two do not meet: the outline stays whole
  let both = poly;
  for (let i = 0; i < n && both.length >= 3; i++) both = clipHalf(both, hole[i], hole[(i + 1) % n], inside(hole[i], hole[(i + 1) % n]));
  if (both.length < 3 || polyArea(both) < 4) return [poly];
  // outside the first edge; inside the first and outside the second; and so on round the hole
  const out: Pt[][] = [];
  let rest = poly;
  for (let i = 0; i < n && rest.length >= 3; i++) {
    const a = hole[i], b = hole[(i + 1) % n], s = inside(a, b), piece = clipHalf(rest, a, b, -s);
    if (piece.length >= 3 && polyArea(piece) > 4) out.push(piece);
    rest = clipHalf(rest, a, b, s);
  }
  return out;
}

/**
 * A room's floor with the stairwells cut out of it: the pieces of floor that are left, side by side. A stairwell
 * need not lie in one room: every room it reaches into loses that part of its floor.
 */
export function cutWells(room: Pt[], wells: Well[]): Pt[][] {
  let pieces: Pt[][] = [room];
  const rb = bbox(room);
  for (const well of wells) for (const part of well.parts) {
    const pb = bbox(part);
    if (pb.x1 <= rb.x0 || pb.x0 >= rb.x1 || pb.y1 <= rb.y0 || pb.y0 >= rb.y1) continue;
    pieces = flatMap(pieces, (p) => minus(p, part));
  }
  return pieces;
}

/**
 * The stretches of the line a + u·s (s0 ≤ s ≤ s1) that run through a stairwell, at least `margin` cm in from its
 * edge: a wall cannot stand there. A wall along the edge of the stairwell is not touched.
 */
export function wellSpans(a: Pt, u: Pt, s0: number, s1: number, wells: Well[], margin = 15): [number, number][] {
  const out: [number, number][] = [];
  for (const well of wells) for (const part of well.parts) {
    const c = middle(part), n = part.length;
    let lo = s0, hi = s1;
    for (let i = 0; i < n && lo < hi; i++) {
      const p = part[i], q = part[(i + 1) % n], l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      // the unit normal of this edge that points into the stairwell
      let m = { x: -(q.y - p.y) / l, y: (q.x - p.x) / l };
      if (m.x * (c.x - p.x) + m.y * (c.y - p.y) < 0) m = { x: -m.x, y: -m.y };
      const k = m.x * u.x + m.y * u.y, c0 = m.x * (a.x - p.x) + m.y * (a.y - p.y) - margin;
      if (Math.abs(k) < 1e-9) { if (c0 < 0) lo = hi; } else if (k > 0) lo = Math.max(lo, -c0 / k); else hi = Math.min(hi, -c0 / k);
    }
    if (hi - lo > 2) out.push([lo, hi]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}

// ── stairs that can be used ─────────────────────────────────────────────────────────────────────────────

/**
 * The floor's stairs, put where they can be used (copies: the plan is not changed). A plan read from a picture
 * can leave stairs sticking through the wall of their room, or starting against a wall:
 *  - stairs that reach through a wall of the room they stand in are slid back inside it;
 *  - stairs whose foot is against a wall, with room to step on at their other end, are turned end for end.
 * Stairs that turn back (two flights) are moved and turned as one.
 */
export function settledStairs(plan: Plan, floor: PlanFloor): PlanItem[] {
  const stairs = floor.items.filter((i) => isStairs(i.sym)).map((i) => ({ ...i }));
  if (!stairs.length || !floor.rooms.length) return stairs;
  const turns = stairTurns(stairs), byId = new Map(stairs.map((s) => [s.id, s]));
  const lines: [Pt, Pt][] = [
    ...flatMap(floor.rooms, (r) => r.pts.map((p, i): [Pt, Pt] => [p, r.pts[(i + 1) % r.pts.length]])),
    ...floor.walls.map((w): [Pt, Pt] => [w.a, w.b]),
  ];
  // the doorways: a wall with a door in it is not in the way there
  const doors = floor.openings.filter((o) => !isWindow(o.kind)).map((o) => ({ o, f: openingFrame(plan, floor, o) })).filter((x) => !!x.f);
  const inDoor = (p: Pt): boolean => doors.some(({ o, f }) => {
    const dx = p.x - f!.c.x, dy = p.y - f!.c.y;
    return Math.abs(dx * f!.u.x + dy * f!.u.y) <= o.w / 2 && Math.abs(dx * f!.n.x + dy * f!.n.y) <= f!.th + 20;
  });
  /** How far one can walk from `from` in the direction `dir` before a wall (cm). */
  const free = (from: Pt, dir: Pt): number => {
    let best = Infinity;
    for (const [p, q] of lines) {
      const ex = q.x - p.x, ey = q.y - p.y, den = dir.x * ey - dir.y * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((p.x - from.x) * ey - (p.y - from.y) * ex) / den, s = ((p.x - from.x) * dir.y - (p.y - from.y) * dir.x) / den;
      if (t < -3 || s < 0 || s > 1 || t >= best) continue;
      if (inDoor({ x: from.x + dir.x * t, y: from.y + dir.y * t })) continue;
      best = Math.max(0, t);
    }
    return best;
  };

  const done = new Set<string>();
  for (const st of stairs) {
    if (done.has(st.id)) continue;
    const turn = turns.get(st.id), group = turn ? [st, byId.get(turn.mate.id) ?? st] : [st];
    for (const g of group) done.add(g.id);
    const lower = turn && turn.role === 'upper' ? group[1] : group[0];

    // back inside the room
    const corners = flatMap(group, (g) => itemCorners(g)), c = middle(group.map((g) => ({ x: g.x, y: g.y })));
    const room = floor.rooms.find((r) => inPoly(c, r.pts));
    if (room) {
      const within = (dx: number, dy: number): boolean => corners.every((p) => {
        const l = Math.hypot(p.x - c.x, p.y - c.y) || 1;
        return inPoly({ x: p.x + dx - ((p.x - c.x) / l) * 3, y: p.y + dy - ((p.y - c.y) / l) * 3 }, room.pts);
      });
      if (!within(0, 0)) {
        const hb = bbox(corners), rb = bbox(room.pts);
        const slide = (h0: number, h1: number, r0: number, r1: number): number => (h1 - h0 > r1 - r0 ? (r0 + r1) / 2 - (h0 + h1) / 2 : h0 < r0 ? r0 - h0 : h1 > r1 ? r1 - h1 : 0);
        const dx = slide(hb.x0, hb.x1, rb.x0, rb.x1), dy = slide(hb.y0, hb.y1, rb.y0, rb.y1);
        // only a slip of the hand or of the reading: stairs drawn half in another room are meant to be there
        if ((dx || dy) && Math.abs(dx) <= (hb.x1 - hb.x0) * 0.45 && Math.abs(dy) <= (hb.y1 - hb.y0) * 0.45 && within(dx, dy)) {
          for (const g of group) { g.x += dx; g.y += dy; }
        }
      }
    }

    // the foot where there is room to step on
    if (st.sym !== 'stairs') continue;
    const up = rotate({ x: 0, y: -1 }, { x: 0, y: 0 }, lower.rot);                       // the way the (lower) flight climbs
    const mid = middle(group.map((g) => ({ x: g.x, y: g.y }))), half = lower.d / 2;
    const foot = free({ x: mid.x - up.x * half, y: mid.y - up.y * half }, { x: -up.x, y: -up.y });
    const far = free({ x: mid.x + up.x * half, y: mid.y + up.y * half }, up);
    if (foot < 45 && far > foot + 25) {
      for (const g of group) { g.x = 2 * mid.x - g.x; g.y = 2 * mid.y - g.y; g.rot = (g.rot + 180) % 360; }
    }
  }
  return stairs;
}
