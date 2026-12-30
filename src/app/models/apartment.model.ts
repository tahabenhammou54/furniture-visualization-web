/**
 * 3D Home Tour apartments. Mirrors furniture-visualization-api/src/modules/apartment/apartment.types.ts
 * (ApartmentSpec) — keep the two in sync.
 *
 * Metres, Y up. Plan image x → +X, plan image y (down) → +Z. Models face +Z at yaw 0.
 */

export type RoomType =
  | 'living' | 'dining' | 'kitchen' | 'bedroom' | 'bathroom' | 'hallway' | 'closet' | 'laundry' | 'office' | 'garage'
  /** Everything under the open sky: balcony, terrace, patio, porch (the name tells which). */
  | 'balcony' | 'other';

export type FurnitureId =
  | 'sofa-3' | 'sofa-l' | 'armchair' | 'chair' | 'stool' | 'bench' | 'ottoman'
  | 'coffee-table' | 'dining-table' | 'round-table' | 'desk'
  | 'bed-double' | 'bed-single' | 'nightstand' | 'dresser' | 'wardrobe' | 'bookshelf' | 'tv-unit' | 'tv'
  | 'rug' | 'plant' | 'floor-lamp' | 'table-lamp' | 'picture-frame' | 'mirror'
  | 'kitchen-counter' | 'kitchen-island' | 'fridge' | 'toilet' | 'vanity' | 'bathtub' | 'shower' | 'washer'
  // decor and extras (decor-furniture.ts): added in the editor, and many are read from room photos (the API's PHOTO_DECOR)
  | 'office-chair' | 'bar-stool' | 'bean-bag' | 'side-table' | 'console-table' | 'crib' | 'sideboard' | 'shoe-rack' | 'coat-rack'
  | 'art-wide' | 'art-set' | 'mirror-round' | 'tv-wall' | 'clock' | 'wall-shelf' | 'curtain' | 'wall-lamp' | 'air-conditioner' | 'radiator'
  | 'pendant-lamp' | 'chandelier' | 'ceiling-light' | 'ceiling-fan'
  | 'rug-round' | 'plant-small' | 'tree-plant' | 'vase' | 'books' | 'candles' | 'floor-mirror' | 'fireplace' | 'piano' | 'aquarium' | 'speaker' | 'basket' | 'laptop'
  | 'stove' | 'dishwasher' | 'microwave' | 'towel-rail' | 'bath-mat' | 'laundry-basket';

export type FloorId = 'oak' | 'walnut' | 'light-wood' | 'marble' | 'terracotta' | 'grey-tile' | 'concrete' | 'carpet';

export type Rect = [number, number, number, number]; // x0, z0, x1, z1

/** A flight of stairs to the floor above: the floor it takes, and which way it climbs on the plan. */
export interface AptStairs {
  id: string;
  room: string;
  rect: Rect;
  up: 'up' | 'down' | 'left' | 'right';
  /** Turns back on itself over a landing. */
  turn?: boolean;
  /** Only leads to the floor below. */
  below?: boolean;
}

export interface AptRoom {
  id: string;
  name: string;
  type: RoomType;
  rects: Rect[];
  area: number;
  floor: FloorId;
  floorColor: string;
  wallColor: string;
  fromPhoto: boolean;
}

export interface AptWall {
  id: string;
  a: [number, number];
  b: [number, number];
  /** Rooms on the −normal / +normal side (an X-running wall has normal +Z, a Z-running wall normal +X). null = outside. */
  rooms: [string | null, string | null];
  exterior: boolean;
  thickness: number;
  extend: [number, number];
}

export type AptOpeningType = 'door' | 'sliding' | 'opening' | 'window' | 'garage';

export interface AptOpening {
  id: string;
  wall: string;
  type: AptOpeningType;
  t: number;
  width: number;
  height: number;
  sill: number;
  entrance?: boolean;
}

export interface AptFurniture {
  id: string;
  room: string;
  kind: FurnitureId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: [number, number, number];
  color: string;
  fromPhoto: boolean;
  /** An uploaded image shown in a frame or on a TV screen: a key of ApartmentDesign.art. */
  art?: string;
  /** Built from a recipe read off the user's photo (a key of ApartmentSpec.models) instead of the catalog shape. */
  model?: string;
  /** What the piece is, when it was detected ("low grey boucle sofa on oak legs"). */
  name?: string;
  /** Built mirrored, left for right (a corner sofa whose corner is on the other side). */
  flip?: boolean;
}

// ── Furniture recipes: build instructions the vision model wrote for a piece it saw in a photo ──

export type ModelShape = 'box' | 'cushion' | 'cyl' | 'sphere' | 'torus' | 'lathe' | 'tube' | 'prism' | 'leaves';
export type ModelMaterial =
  | 'fabric' | 'boucle' | 'velvet' | 'linen' | 'leather' | 'wood' | 'painted' | 'metal' | 'chrome' | 'brass'
  | 'glass' | 'mirror' | 'marble' | 'stone' | 'ceramic' | 'plastic' | 'rattan' | 'shade' | 'leaf' | 'soil'
  /** Pale cloth with a dark zigzag. Only the sample home uses it: the photo reading does not know it. */
  | 'print';

/**
 * One part of a recipe. Metres, in the piece's own frame: origin on the floor under the middle of the piece,
 * X across, Y up, +Z the front. `p` is the part's centre and `d` its extent before `rot` (degrees, XYZ order).
 * cyl: d = [top diameter, height, bottom diameter] · torus: d = [outer diameter, tube thickness, ·] ·
 * lathe: pts = [radius, height] from p upwards · tube: pts = [x, y, z] path, r = rod radius ·
 * prism: pts = [x, z] outline around p, d[1] thick · leaves: foliage filling d, k = habit.
 */
export interface ModelPart {
  s: ModelShape;
  p?: [number, number, number];
  d?: [number, number, number];
  r?: number;
  rot?: [number, number, number];
  pts?: number[][];
  k?: string;
  m: ModelMaterial;
  /** '#rrggbb', or 'main' for the piece's own (recolourable) colour. */
  c: string;
  mx?: boolean;
  mz?: boolean;
  n?: number;
  step?: [number, number, number];
}

export interface FurnitureModel {
  v: 1;
  name: string;
  /** Natural width, height, depth of the piece. */
  size: [number, number, number];
  main: string;
  parts: ModelPart[];
}

/** A piece found on the plan or in a photo: listed in the editor so it can be added (again) or used as a look. */
export interface AptDetected {
  id: string;
  source: 'photo' | 'plan';
  room: string | null;
  kind: FurnitureId;
  name: string;
  color: string;
  size: [number, number, number];
  count: number;
  model?: string;
  /** Plan pieces: where the plan draws it. */
  at?: { x: number; z: number; yaw: number };
}

export interface AptCamera {
  room: string;
  position: [number, number, number];
  target: [number, number, number];
}

export interface ApartmentSpec {
  version: 1;
  units: 'meters';
  name: string;
  wallHeight: number;
  bounds: Rect;
  scale: { metersPerPx: number; source: 'overall' | 'printed' | 'area' | 'doors' | 'default'; samples: number };
  plan: { width: number; height: number; offsetX: number; offsetZ: number };
  rooms: AptRoom[];
  walls: AptWall[];
  solids: Rect[];
  /** Free-standing columns inside rooms. */
  columns?: Rect[];
  stairs?: AptStairs[];
  openings: AptOpening[];
  furniture: AptFurniture[];
  cameras: AptCamera[];
  warnings: string[];
  /** Furniture recipes by key (see AptFurniture.model). */
  models?: Record<string, FurnitureModel>;
  /** Everything found on the plan and in the photos. Absent on tours built before furniture was read. */
  detected?: AptDetected[];
}

export type ApartmentStatus = 'processing' | 'ready' | 'failed';

export interface Apartment {
  _id: string;
  name: string;
  status: ApartmentStatus;
  stage: string | null;
  progress: number;
  error: string | null;
  photoCount: number;
  areaM2: number | null;
  spec: ApartmentSpec | null;
  roomCount?: number;
  cached?: boolean;
  /** GET /apartment/:id only: the uploaded plan (data URL), for the overlay. */
  planImage?: string | null;
  design?: ApartmentDesign | null;
  /** GET /apartment/:id only: the furniture on the plan and in the photos is being read (see POST :id/scan). */
  scanning?: boolean;
  scanError?: string | null;
  /** The whole home is being read and built again (see POST :id/reread); `scanning` is true as well. */
  rereading?: boolean;
  /** It was read by an earlier, less exact version: it can be read again once, free of charge. */
  canReread?: boolean;
  created_at: string;
  updated_at: string;
}

/** The user's redesign on top of a built apartment. Replaces spec.furniture and the rooms' finishes. */
export interface ApartmentDesign {
  furniture: AptFurniture[];
  rooms: { id: string; wallColor: string; floor: FloorId; floorColor: string }[];
  time?: 'day' | 'golden';
  savedAt?: string;
  /** Uploaded artwork images (small JPEG data URLs) by key. */
  art?: Record<string, string>;
  /** The style preset + palette last applied (for the UI). */
  style?: { preset: string; palette: string };
}

/** GET /apartment/:id/media: what the user uploaded. */
export interface ApartmentMedia {
  plan: string | null;
  photos: { image: string; room: string | null }[];
  photoCount: number;
}

/** New tours the plan allows in its period (GET /apartment/quota). `days` is null for the one free tour. */
export interface TourQuota {
  plan: string;
  used: number;
  limit: number;
  remaining: number;
  days?: number | null;
  /** Photos one tour may have. */
  maxPhotos?: number;
}
