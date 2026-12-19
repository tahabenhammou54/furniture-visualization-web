// Floor Plan Maker: a small furnished flat, so a first visit shows what a finished plan looks like.
import { Plan, PlanFloor, PlanItem, PlanOpening, PlanRoom, edgeOf, newPlan, uid } from './plan-model';
import { OPENING, SYMBOL } from './plan-symbols';

export interface ExampleNames { title: string; floor: string; living: string; kitchen: string; hall: string; bath: string; study: string; bedroom: string }

export function examplePlan(n: ExampleNames): Plan {
  const plan = newPlan(n.title, n.floor), floor: PlanFloor = plan.floors[0];

  const room = (name: string, x0: number, y0: number, x1: number, y1: number, color: string): PlanRoom => {
    const r: PlanRoom = { id: uid(), name, color, pts: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] };
    floor.rooms.push(r);
    return r;
  };
  // walls of a rectangle: 0 top, 1 right, 2 bottom, 3 left; `at` is measured from the start of the wall
  const open = (r: PlanRoom, edge: number, kind: PlanOpening['kind'], at: number, more: Partial<PlanOpening> = {}): void => {
    const def = OPENING[kind];
    floor.openings.push({ id: uid(), kind, room: r.id, edge, t: at / edgeOf(r.pts, edge).len, w: def.w, h: def.h, sill: def.sill, ...more });
  };
  const put = (sym: string, x: number, y: number, rot = 0, more: Partial<PlanItem> = {}): void => {
    const s = SYMBOL[sym];
    floor.items.push({ id: uid(), sym, x, y, w: s.w, d: s.d, h: s.h, rot, ...more });
  };

  const living = room(n.living, 0, 0, 520, 420, '#f3eee2');
  const kitchen = room(n.kitchen, 530, 0, 830, 420, '#e3ebe4');
  const hall = room(n.hall, 0, 430, 520, 560, '#ece6f0');
  const bath = room(n.bath, 0, 570, 240, 800, '#dfe8ee');
  const study = room(n.study, 250, 570, 520, 800, '#f4f1d6');
  const bedroom = room(n.bedroom, 530, 430, 830, 800, '#f0e2d8');

  open(living, 0, 'window-sliding', 170);
  open(living, 0, 'window', 420);
  open(living, 3, 'french-window', 210);
  open(living, 1, 'opening', 300, { w: 140 });
  open(kitchen, 0, 'window', 150);
  open(kitchen, 1, 'window', 250);
  open(hall, 3, 'door', 65, { w: 95, flip: true });
  open(hall, 0, 'door', 62, { out: true });
  open(bath, 0, 'door', 175, { w: 75 });
  open(study, 0, 'door', 70, { flip: true });
  open(bedroom, 3, 'door', 305, { flip: true });
  open(bedroom, 1, 'window', 200, { w: 140 });
  open(bath, 3, 'window', 130, { w: 60, h: 60, sill: 150 });
  open(study, 2, 'window', 135, { w: 120 });

  put('rug', 250, 225, 0, { w: 280, d: 190 });
  put('sofa-3', 250, 372, 180);
  put('coffee-table', 250, 240);
  put('armchair', 462, 140, 90);
  put('tv-unit', 250, 24);
  put('plant', 480, 40);
  put('floor-lamp', 40, 40);

  put('fridge', 568, 38);
  put('counter', 664, 34);
  put('sink', 769, 34);
  put('hob', 796, 112, 90);
  put('dining-4', 690, 290, 0, { color: '#d9cbb3' });

  put('bed-double', 680, 535);
  put('nightstand', 574, 454);
  put('nightstand', 786, 454);
  put('wardrobe', 680, 766, 180, { w: 220 });

  put('toilet', 40, 706, -90);
  put('basin', 72, 597);
  put('shower-corner', 192, 752, 180);
  put('washer', 33, 767);

  put('desk', 385, 762, 180);
  put('office-chair', 385, 700);
  put('bookshelf', 501, 690, 90);
  put('coat-rack', 486, 528);
  put('north', 930, 60);
  return plan;
}
