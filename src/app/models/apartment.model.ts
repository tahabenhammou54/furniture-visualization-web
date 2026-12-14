/**
 * 3D Home Tour apartments. Mirrors furniture-visualization-api/src/modules/apartment/apartment.types.ts
 * (ApartmentSpec) — keep the two in sync.
 *
 * Metres, Y up. Plan image x → +X, plan image y (down) → +Z. Models face +Z at yaw 0.
 */

export type RoomType =
  | 'living' | 'dining' | 'kitchen' | 'bedroom' | 'bathroom' | 'hallway' | 'closet' | 'laundry' | 'office' | 'balcony' | 'other';

export type FurnitureId =
  | 'sofa-3' | 'sofa-l' | 'armchair' | 'chair' | 'stool' | 'bench' | 'ottoman'
  | 'coffee-table' | 'dining-table' | 'round-table' | 'desk'
  | 'bed-double' | 'bed-single' | 'nightstand' | 'dresser' | 'wardrobe' | 'bookshelf' | 'tv-unit' | 'tv'
  | 'rug' | 'plant' | 'floor-lamp' | 'table-lamp' | 'picture-frame' | 'mirror'
  | 'kitchen-counter' | 'kitchen-island' | 'fridge' | 'toilet' | 'vanity' | 'bathtub' | 'shower' | 'washer';

export type FloorId = 'oak' | 'walnut' | 'light-wood' | 'marble' | 'terracotta' | 'grey-tile' | 'concrete' | 'carpet';

export type Rect = [number, number, number, number]; // x0, z0, x1, z1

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

export type AptOpeningType = 'door' | 'sliding' | 'opening' | 'window';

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
  /** Uploaded artwork shown in a picture frame: a key of ApartmentDesign.art. */
  art?: string;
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
  openings: AptOpening[];
  furniture: AptFurniture[];
  cameras: AptCamera[];
  warnings: string[];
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

/** New tours allowed per rolling 30 days (GET /apartment/quota). */
export interface TourQuota {
  plan: string;
  used: number;
  limit: number;
  remaining: number;
}
