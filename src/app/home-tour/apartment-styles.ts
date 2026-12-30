import { ApartmentDesign, ApartmentSpec, FloorId, FurnitureId, RoomType } from '../models/apartment.model';
import { FLOORS } from './apartment-catalog';

/**
 * Style presets and colour palettes for the redesign panel.
 *
 * The presets follow the looks that short-stay rentals are staged in (the app's main clients): each sets
 * the wall paint, the floor, the colour of every kind of furniture, and a few finishing pieces. A palette
 * is the accent on top (armchairs, rugs, art, the tinted rooms), so any preset can be tried in any accent.
 * `styleDesign` is pure: same apartment + preset + palette → same design.
 */
export interface Palette {
  id: string;
  name: string;
  /** armchairs, ottomans, art */
  accent: string;
  /** wall tint for the preset's accent rooms */
  soft: string;
  /** rugs */
  rug: string;
}

export interface StylePreset {
  id: string;
  name: string;
  /** who it sells to, in a line */
  tagline: string;
  /** default palette id */
  palette: string;
  wall: string;
  wallBath: string;
  /** room types painted in the palette's soft tint instead of `wall` */
  accentRooms: RoomType[];
  floor: FloorId;
  sofa: string;
  /** tables, nightstands, shelves, chairs */
  wood: string;
  /** wardrobes, TV units, dressers */
  storage: string;
  bed: string;
  lamp: string;
  /** kitchen counters, islands, vanities */
  cabinet: string;
  /** finishing pieces added where they fit and the room has none yet */
  extras: Partial<Record<RoomType, FurnitureId[]>>;
}

export const PALETTES: Palette[] = [
  { id: 'ochre', name: 'Ochre', accent: '#c8963e', soft: '#efe2c6', rug: '#d9c29a' },
  { id: 'terracotta', name: 'Terracotta', accent: '#c0623f', soft: '#f0d9cb', rug: '#d8a98c' },
  { id: 'sage', name: 'Sage', accent: '#8a9a7b', soft: '#dfe6d8', rug: '#c5cdb9' },
  { id: 'ocean', name: 'Ocean', accent: '#3f6f8f', soft: '#d9e6ee', rug: '#b7cad6' },
  { id: 'olive', name: 'Olive', accent: '#6f7140', soft: '#e3e3cf', rug: '#bdbd9c' },
  { id: 'blush', name: 'Blush', accent: '#cf8f86', soft: '#f3dfda', rug: '#e3c3bc' },
  { id: 'majorelle', name: 'Majorelle blue', accent: '#3a4fb0', soft: '#dde1f3', rug: '#aab3dd' },
  { id: 'charcoal', name: 'Charcoal', accent: '#3d3f42', soft: '#dcdcda', rug: '#a9a8a4' },
];

export const PRESETS: StylePreset[] = [
  {
    id: 'scandi', name: 'Scandi calm', tagline: 'Bright and uncluttered. Photographs well, suits city breaks.', palette: 'sage',
    wall: '#fbfaf6', wallBath: '#ffffff', accentRooms: [], floor: 'light-wood',
    sofa: '#d9d6cf', wood: '#d8bf98', storage: '#f4f1ea', bed: '#f1eee8', lamp: '#f4f1ea', cabinet: '#f4f1ea',
    extras: { living: ['plant', 'floor-lamp'], bedroom: ['plant'] },
  },
  {
    id: 'boho', name: 'Boho retreat', tagline: 'Warm, layered, plant-filled. A favourite with couples.', palette: 'terracotta',
    wall: '#f7f0e4', wallBath: '#fbf6ee', accentRooms: ['bedroom'], floor: 'oak',
    sofa: '#ece2d0', wood: '#b98a56', storage: '#c9a273', bed: '#f3ead9', lamp: '#d9b98a', cabinet: '#efe6d6',
    extras: { living: ['plant', 'plant', 'ottoman', 'floor-lamp'], bedroom: ['plant', 'ottoman'], dining: ['plant'] },
  },
  {
    id: 'coastal', name: 'Coastal escape', tagline: 'Airy whites and sea blues for beach and lake stays.', palette: 'ocean',
    wall: '#fdfcf8', wallBath: '#ffffff', accentRooms: ['bedroom'], floor: 'light-wood',
    sofa: '#ebe5d8', wood: '#e2d3b8', storage: '#ffffff', bed: '#ffffff', lamp: '#e9dcc0', cabinet: '#ffffff',
    extras: { living: ['plant', 'bench'], bedroom: ['plant'] },
  },
  {
    id: 'farmhouse', name: 'Modern farmhouse', tagline: 'Homely and solid. Works for families and longer stays.', palette: 'olive',
    wall: '#f6f2ea', wallBath: '#f8f6f1', accentRooms: [], floor: 'oak',
    sofa: '#e4dccd', wood: '#9a6f45', storage: '#f1ede4', bed: '#f1ece2', lamp: '#2b2b2b', cabinet: '#f1ede4',
    extras: { living: ['plant', 'floor-lamp', 'bench'], dining: ['plant'], bedroom: ['bench'] },
  },
  {
    id: 'industrial', name: 'Industrial loft', tagline: 'Dark woods, leather and metal. Reads as a city loft.', palette: 'charcoal',
    wall: '#e4e2de', wallBath: '#ecebe8', accentRooms: ['living'], floor: 'concrete',
    sofa: '#8a5a38', wood: '#5a3f2b', storage: '#2f2e2d', bed: '#cfcbc4', lamp: '#1d1e20', cabinet: '#3a3a39',
    extras: { living: ['floor-lamp', 'bookshelf', 'plant'], bedroom: ['floor-lamp'] },
  },
  {
    id: 'midcentury', name: 'Mid-century', tagline: 'Walnut and a confident accent. Design-led guests book it.', palette: 'ochre',
    wall: '#f8f4ea', wallBath: '#fbf8f1', accentRooms: ['living'], floor: 'walnut',
    sofa: '#6f7f76', wood: '#7a5234', storage: '#7a5234', bed: '#efe8da', lamp: '#c9a24a', cabinet: '#ece6da',
    extras: { living: ['floor-lamp', 'plant'], bedroom: ['plant'] },
  },
  {
    id: 'japandi', name: 'Japandi', tagline: 'Low, quiet and natural. Sells rest and wellness.', palette: 'sage',
    wall: '#f1ebe0', wallBath: '#f5f0e8', accentRooms: [], floor: 'light-wood',
    sofa: '#d8cdbb', wood: '#c9ad85', storage: '#3a3632', bed: '#e9e1d2', lamp: '#f0e8d8', cabinet: '#e9e1d2',
    extras: { living: ['plant', 'bench'], bedroom: ['plant', 'bench'] },
  },
  {
    id: 'riad', name: 'Moroccan riad', tagline: 'Tadelakt creams, carved wood and zellige colour.', palette: 'majorelle',
    wall: '#f4e9d6', wallBath: '#f7efe0', accentRooms: ['bedroom', 'dining'], floor: 'terracotta',
    sofa: '#efe3cc', wood: '#6e4a30', storage: '#6e4a30', bed: '#f6eedd', lamp: '#b88a3e', cabinet: '#e9dcc4',
    extras: { living: ['ottoman', 'ottoman', 'plant', 'floor-lamp'], bedroom: ['ottoman', 'plant'], dining: ['plant'] },
  },
  {
    id: 'desert', name: 'Desert modern', tagline: 'Sand, clay and light wood. Calm and very photogenic.', palette: 'terracotta',
    wall: '#f3e9da', wallBath: '#f7f0e4', accentRooms: [], floor: 'concrete',
    sofa: '#e6d8c2', wood: '#c8a376', storage: '#d9c3a2', bed: '#f3eadb', lamp: '#d9b98a', cabinet: '#eadfcd',
    extras: { living: ['plant', 'ottoman'], bedroom: ['plant'] },
  },
  {
    id: 'hotel', name: 'Boutique hotel', tagline: 'Deep tones and brass. Justifies a higher nightly rate.', palette: 'ocean',
    wall: '#ece8e1', wallBath: '#f1efe9', accentRooms: ['bedroom', 'living'], floor: 'walnut',
    sofa: '#3f4a55', wood: '#4a3526', storage: '#33302d', bed: '#f4f1ea', lamp: '#b8923f', cabinet: '#3b3a38',
    extras: { living: ['floor-lamp', 'plant'], bedroom: ['bench', 'floor-lamp'] },
  },
];

/** Just the accent of a palette (armchairs, ottomans, art, rugs), for a design with no preset applied. */
export function accentDesign(current: ApartmentDesign, palette: Palette): ApartmentDesign {
  const accent: FurnitureId[] = ['armchair', 'ottoman', 'picture-frame', 'art-wide', 'art-set', 'bean-bag'];
  return {
    ...current,
    furniture: current.furniture.map((f) => ({ ...f, size: [...f.size] as [number, number, number], color: accent.includes(f.kind) ? palette.accent : f.kind === 'rug' || f.kind === 'rug-round' ? palette.rug : f.color })),
  };
}

export const presetOf = (id: string | undefined) => PRESETS.find((p) => p.id === id);
export const paletteOf = (id: string | undefined) => PALETTES.find((p) => p.id === id);

export interface StyleExtra { room: string; kind: FurnitureId; color: string }

const WET: RoomType[] = ['bathroom', 'laundry'];
const KEEP_FLOOR: RoomType[] = ['bathroom', 'laundry', 'balcony', 'garage'];

/** The colour a preset + palette gives a piece, or null to leave it as it is (fixtures, plants, TVs…). */
function colorFor(kind: FurnitureId, p: StylePreset, pal: Palette): string | null {
  switch (kind) {
    case 'sofa-3': case 'sofa-l': return p.sofa;
    case 'armchair': case 'ottoman': case 'picture-frame': case 'art-wide': case 'art-set': case 'bean-bag': return pal.accent;
    case 'rug': case 'rug-round': return pal.rug;
    case 'side-table': case 'console-table': case 'shoe-rack': case 'coat-rack': case 'wall-shelf': case 'bar-stool': return p.wood;
    case 'sideboard': return p.storage;
    case 'pendant-lamp': case 'wall-lamp': case 'mirror-round': case 'floor-mirror': return p.lamp;
    case 'chair': case 'stool': case 'bench': case 'coffee-table': case 'dining-table': case 'round-table':
    case 'desk': case 'nightstand': case 'bookshelf': return p.wood;
    case 'wardrobe': case 'tv-unit': case 'dresser': return p.storage;
    case 'bed-double': case 'bed-single': return p.bed;
    case 'floor-lamp': case 'table-lamp': case 'mirror': return p.lamp;
    case 'kitchen-counter': case 'kitchen-island': case 'vanity': return p.cabinet;
    default: return null;
  }
}

/**
 * Restyles `current` (furniture stays where it is): new paint, floors and colours, plus the list of
 * finishing pieces to add where they fit (the engine places them: it knows what is free).
 */
export function styleDesign(spec: ApartmentSpec, current: ApartmentDesign, preset: StylePreset, palette: Palette): { design: ApartmentDesign; extras: StyleExtra[] } {
  const floorSwatch = FLOORS.find((f) => f.id === preset.floor)?.swatch ?? '#c49a6c';
  const rooms = spec.rooms.map((r) => {
    const cur = current.rooms.find((x) => x.id === r.id) ?? { id: r.id, wallColor: r.wallColor, floor: r.floor, floorColor: r.floorColor };
    const keepFloor = KEEP_FLOOR.includes(r.type);
    return {
      id: r.id,
      wallColor: r.type === 'balcony' ? cur.wallColor : WET.includes(r.type) ? preset.wallBath : preset.accentRooms.includes(r.type) ? palette.soft : preset.wall,
      floor: keepFloor ? cur.floor : preset.floor,
      floorColor: keepFloor ? cur.floorColor : floorSwatch,
    };
  });
  const furniture = current.furniture.map((f) => ({ ...f, size: [...f.size] as [number, number, number], color: colorFor(f.kind, preset, palette) ?? f.color }));
  const extras: StyleExtra[] = [];
  for (const r of spec.rooms) {
    const have = new Map<FurnitureId, number>();
    for (const f of furniture) if (f.room === r.id) have.set(f.kind, (have.get(f.kind) ?? 0) + 1);
    const want = new Map<FurnitureId, number>();
    for (const kind of preset.extras[r.type] ?? []) {
      want.set(kind, (want.get(kind) ?? 0) + 1);
      if ((have.get(kind) ?? 0) >= want.get(kind)!) continue;
      extras.push({ room: r.id, kind, color: colorFor(kind, preset, palette) ?? '' });
    }
  }
  return { design: { ...current, furniture, rooms, style: { preset: preset.id, palette: palette.id } }, extras };
}
