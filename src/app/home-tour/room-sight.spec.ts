import { ApartmentSpec } from '../models/apartment.model';
import { RoomSight } from './room-sight';

type Rect = [number, number, number, number];
type Line = [[number, number], [number, number], [string | null, string | null]];

function home(rooms: Record<string, Rect>, walls: Line[], doors: { wall: number; t: number; width: number }[]): ApartmentSpec {
  return {
    rooms: Object.entries(rooms).map(([id, r]) => ({ id, name: id, rects: [r] })),
    walls: walls.map(([a, b, between], i) => ({ id: `w${i}`, a, b, rooms: between, exterior: between.includes(null), thickness: 0.1, extend: [0, 0] })),
    openings: doors.map((d, i) => ({ id: `o${i}`, wall: `w${d.wall}`, type: 'door', t: d.t, width: d.width, height: 2, sill: 0 })),
  } as unknown as ApartmentSpec;
}

// kitchen and living room are one open space; the hall lies behind a doorway, the bathroom behind the hall's own
const SAMPLE = home(
  { kitchen: [0, 0, 4, 5], living: [4, 0, 9, 5], hall: [4, 5, 6, 8], bath: [6, 5, 9, 8] },
  [
    [[0, 5], [4, 5], ['kitchen', null]],
    [[4, 5], [6, 5], ['living', 'hall']],
    [[6, 5], [9, 5], ['living', 'bath']],
    [[6, 5], [6, 8], ['hall', 'bath']],
  ],
  [{ wall: 1, t: 1, width: 0.9 }, { wall: 3, t: 1.5, width: 0.8 }],
);

/** Can (x, z) be seen from (ex, ez), with nothing but doorways to look through? */
function clear(spec: ApartmentSpec, ex: number, ez: number, x: number, z: number): boolean {
  return !spec.walls.some((w) => {
    const ux = w.b[0] - w.a[0], uz = w.b[1] - w.a[1], dx = x - ex, dz = z - ez, len = Math.hypot(ux, uz);
    const det = dx * uz - dz * ux;
    if (Math.abs(det) < 1e-9) return false;
    const s = ((w.a[0] - ex) * uz - (w.a[1] - ez) * ux) / det, t = ((w.a[0] - ex) * dz - (w.a[1] - ez) * dx) / det;
    if (s < 0 || s > 1 || t < 0 || t > 1) return false;
    return !spec.openings.some((o) => o.wall === w.id && Math.abs(t * len - o.t) < o.width / 2);
  });
}

describe('RoomSight', () => {
  const sight = new RoomSight(SAMPLE);

  it('sees across an open border between two rooms', () => {
    expect(sight.from(1, 1, 'kitchen').has('living')).toBe(true);
    expect(sight.from(8, 4, 'living').has('kitchen')).toBe(true);
  });

  it('leaves out a room behind a wall', () => {
    expect(sight.from(8.5, 0.5, 'living').has('bath')).toBe(false);
    expect(sight.from(8.5, 6.5, 'bath').has('kitchen')).toBe(false);
  });

  it('never leaves out a room that shows', () => {
    let n = 7;
    const chance = () => (n = (n * 16807) % 2147483647) / 2147483647;
    const within = ([x0, z0, x1, z1]: Rect): [number, number] => [x0 + chance() * (x1 - x0), z0 + chance() * (z1 - z0)];
    const missed: string[] = [];
    for (let i = 0; i < 4000; i++) {
      const here = SAMPLE.rooms[Math.floor(chance() * 4)], there = SAMPLE.rooms[Math.floor(chance() * 4)];
      const [ex, ez] = within(here.rects[0]), [x, z] = within(there.rects[0]);
      if (clear(SAMPLE, ex, ez, x, z) && !sight.from(ex, ez, here.id).has(there.id)) missed.push(`${here.id} (${ex.toFixed(2)}, ${ez.toFixed(2)}) → ${there.id}`);
    }
    expect(missed).toEqual([]);
  });
});
