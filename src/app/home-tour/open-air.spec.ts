import { AptRoom, AptWall, ApartmentSpec, Rect } from '../models/apartment.model';
import { cutOut, OpenAir } from './open-air';
import { RoomSight } from './room-sight';

const room = (id: string, type: AptRoom['type'], name: string, r: Rect) => ({ id, type, name, rects: [r] }) as unknown as AptRoom;
const wall = (id: string, a: [number, number], b: [number, number], rooms: [string | null, string | null]) =>
  ({ id, a, b, rooms, exterior: rooms.includes(null), thickness: 0.1, extend: [0, 0] }) as AptWall;

// a living room with a balcony below it, a bedroom beside the living room that looks onto the same balcony, a store behind it
const SPEC = (name = 'Balcony') => ({
  rooms: [room('liv', 'living', 'Living', [0, 0, 5, 4]), room('bed', 'bedroom', 'Bedroom', [5, 0, 8, 4]), room('bal', 'balcony', name, [0, 4, 8, 5.5]), room('store', 'closet', 'Store', [0, -2, 5, 0])],
  walls: [
    wall('w1', [0, 4], [5, 4], ['liv', 'bal']), wall('w2', [5, 4], [8, 4], ['bed', 'bal']), wall('w3', [0, 5.5], [8, 5.5], ['bal', null]),
    wall('w4', [5, 0], [5, 4], ['liv', 'bed']), wall('w5', [0, 0], [5, 0], ['store', 'liv']),
  ],
  openings: [
    { id: 'o1', wall: 'w1', type: 'sliding', t: 2, width: 2, height: 2.1, sill: 0 },
    { id: 'o2', wall: 'w2', type: 'window', t: 1.5, width: 1.2, height: 1.4, sill: 0.85 },
  ],
}) as unknown as ApartmentSpec;

describe('OpenAir', () => {
  const at = (spec: ApartmentSpec, id: string) => spec.walls.find((w) => w.id === id)!;

  it('puts a facade behind a balcony and a railing in front of it', () => {
    const spec = SPEC(), air = new OpenAir(spec);
    expect(spec.walls.map((w) => air.role(w))).toEqual(['facade', 'facade', 'railing', 'inside', 'inside']);
    expect(air.indoorSide(at(spec, 'w1'))).toBe(0);
    expect(air.indoorSide(at(spec, 'w4'))).toBe(null);
    expect(air.tall(at(spec, 'w3'))).toBe(false);
    expect(air.sky('bal')).toBe(true);
    expect(air.sky('liv')).toBe(false);
  });

  it('leaves a patio open to the garden and a covered porch under its roof', () => {
    const patio = SPEC('Patio'), porch = SPEC('Covered front porch');
    expect(new OpenAir(patio).role(at(patio, 'w3'))).toBe('edge');
    expect(new OpenAir(patio).sky('bal')).toBe(true);
    expect(new OpenAir(porch).role(at(porch, 'w3'))).toBe('edge');
    expect(new OpenAir(porch).sky('bal')).toBe(false);
  });

  it('sees from the balcony into the rooms that look onto it, and from them onto the balcony', () => {
    const sight = new RoomSight(SPEC());
    const from = (x: number, z: number, r: string) => [...sight.from(x, z, r)].sort();
    expect(from(2, 5, 'bal')).toEqual(['bal', 'bed', 'liv']);
    expect(from(6, 1, 'bed')).toEqual(['bal', 'bed']);
    expect(from(2, -1, 'store')).toEqual(['store']);
  });
});

describe('cutOut', () => {
  const size = (r: Rect[]) => r.reduce((s, q) => s + (q[2] - q[0]) * (q[3] - q[1]), 0);

  it('cuts a hole and keeps the rest', () => {
    const left = cutOut([[0, 0, 4, 4]], [[1, 1, 2, 3]]);
    expect(size(left)).toBeCloseTo(14, 6);
    expect(left.length).toBe(4);
  });

  it('leaves what is not touched as it is', () => {
    expect(cutOut([[0, 0, 1, 1]], [[1, 0, 2, 1]])).toEqual([[0, 0, 1, 1]]);
    expect(cutOut([[0, 0, 1, 1]], [[-1, -1, 2, 2]])).toEqual([]);
  });
});
