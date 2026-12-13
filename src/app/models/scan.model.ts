/** Mirrors the manifest written by furniture-visualization-scan-worker (scene.json). */

export type ScanStatus = 'awaiting_upload' | 'queued' | 'processing' | 'ready' | 'failed';

export interface ScanWall {
  normal: [number, number];
  offset: number;
  start: [number, number];
  end: [number, number];
  inliers: number;
}

export interface ScanObject {
  id: string;            // "obj_3"
  index: number;
  label: string;         // "sofa", "bed", …
  score: number;
  center: [number, number, number];
  size: [number, number, number]; // width (local x), height, depth (local z) in metres
  yaw: number;           // three.js rotation.y
  num_splats: number;
  has_fill: boolean;
  splat: string | null;  // URL
  fill: string | null;   // URL of the floor/wall patch shown when the object is removed/moved
  color?: string;        // photo rooms: the object's colour (no splats to sample it from)
  model?: string | null; // photo rooms: URL of the object's own reconstructed GLB (front = +Z, faces `yaw`)
  modelTilt?: number;    // rotation about X applied to that GLB before fitting it into `size`
}

export interface ScanScene {
  version: number;
  /** 'photo' rooms are rebuilt from one picture: no splats, only the clean 3D model. */
  source?: 'video' | 'photo';
  units: 'meters';
  up: 'y';
  room: {
    width: number;
    depth: number;
    height: number;
    boundsMin: [number, number, number];
    boundsMax: [number, number, number];
    walls: ScanWall[];
    floorFound: boolean;
  };
  surfaces: { rest: string | null; floor: string | null; walls: string | null; ceiling: string | null };
  objects: ScanObject[];
  camera: { position: [number, number, number]; target: [number, number, number]; fovY: number };
  /** Doors / windows found in the scan, world space (centre of the opening on the wall). */
  openings?: { type: OpeningType; center: [number, number, number]; width: number; height: number }[];
  /** Room colours when there are no splat surfaces to sample them from. */
  colors?: { wall: string; floor: string; floorType?: string | null };
  thumbnail: string | null;
  sceneUrl?: string;
  stats: { frames: number; splats: number; objects: number; seconds: number; videoSeconds: number; cameraHeight: number };
}

/** A piece of furniture added by the user in the editor. */
export interface PlacedItem {
  uid: string;
  kind: 'procedural' | 'glb';
  catalogId?: string;    // procedural catalog id
  assetId?: string;      // FurnitureAsset id (glb)
  glbUrl?: string;
  name: string;
  color?: string;
  position: [number, number, number];
  rotationY: number;
  size: [number, number, number]; // target bounding size in metres
}

export interface ObjectEdit {
  hidden?: boolean;
  position?: [number, number, number]; // new world position of the object's centre (pivot)
  rotationY?: number;                  // extra rotation about +Y, radians
  color?: string;                      // colour of its model in the 3D model view
}

export type OpeningType = 'door' | 'window' | 'glass-door';

/** A door / window cut into a wall of the 3D model. */
export interface Opening {
  uid: string;
  type: OpeningType;
  wall: number;   // index of the wall = edge (i → i+1) of the room polygon
  t: number;      // distance from the wall's start corner to the opening's centre, metres
  width: number;
  height: number;
  sill: number;   // height of the bottom edge above the floor (0 for doors)
}

export type RenderMode = 'model' | 'scan';

export interface ScanEdits {
  objects: Record<string, ObjectEdit>;
  added: PlacedItem[];
  wallColor: string | null;
  floorMaterial: string | null;
  openings?: Opening[];
  savedAt?: string;
}

export interface Scan {
  _id: string;
  name: string;
  source?: 'video' | 'photo';
  status: ScanStatus;
  stage: string | null;
  progress: number;
  scene: ScanScene | null;
  edits: ScanEdits | null;
  thumbnailUrl: string | null;
  error: string | null;
  userError: boolean;
  videoSize: number;
  created_at: string;
  updated_at: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ScanQuota {
  plan: string;
  used: number;
  limit: number;
  remaining: number;
  /** Photo rooms have their own monthly allowance. */
  photo?: { used: number; limit: number; remaining: number };
}

export interface FurnitureAsset {
  _id: string;
  name: string;
  status: 'processing' | 'ready' | 'failed';
  sourceImageUrl: string | null;
  glbUrl: string | null;
  widthM: number;
  heightM: number | null;
  depthM: number | null;
  error: string | null;
  created_at: string;
}

export interface ScanRenderResponse {
  imageUrl: string;
  firebaseUrl: string | null;
  viewUrl: string | null;
}
