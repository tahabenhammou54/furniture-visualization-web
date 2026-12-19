import { FloorId, FurnitureId } from '../models/apartment.model';

/** Pieces the redesign editor can add. Sizes (w, h, d in metres) mirror the API's FURNITURE_SIZE. */
export interface CatalogPiece {
  kind: FurnitureId;
  name: string;
  category: (typeof CATEGORIES)[number];
  size: [number, number, number];
  color: string;
  /** rug: lies flat under things · top: stands on another piece · wall: hangs on a wall · ceiling: hangs from the ceiling */
  layer?: 'rug' | 'top' | 'wall' | 'ceiling';
  /** Wall pieces: how high their lower edge hangs (m). Default 1.05. */
  hang?: number;
  /** Wall pieces that go where a window is (curtains). */
  at?: 'window';
}

export const CATEGORIES = ['Seating', 'Tables', 'Beds', 'Storage', 'On the wall', 'Lighting', 'Decor', 'Kitchen', 'Bath'] as const;

export const APT_CATALOG: CatalogPiece[] = [
  { kind: 'sofa-3', name: 'Sofa', category: 'Seating', size: [2.1, 0.85, 0.92], color: '#7d8a7a' },
  { kind: 'sofa-l', name: 'Corner sofa', category: 'Seating', size: [2.6, 0.85, 1.7], color: '#b9ad99' },
  { kind: 'armchair', name: 'Armchair', category: 'Seating', size: [0.85, 0.9, 0.85], color: '#c98b5e' },
  { kind: 'chair', name: 'Chair', category: 'Seating', size: [0.46, 0.85, 0.5], color: '#8a6a4a' },
  { kind: 'office-chair', name: 'Office chair', category: 'Seating', size: [0.62, 1.0, 0.62], color: '#3f4a55' },
  { kind: 'stool', name: 'Stool', category: 'Seating', size: [0.4, 0.65, 0.4], color: '#a77b52' },
  { kind: 'bar-stool', name: 'Bar stool', category: 'Seating', size: [0.42, 0.95, 0.42], color: '#c2a68a' },
  { kind: 'bench', name: 'Bench', category: 'Seating', size: [1.2, 0.45, 0.38], color: '#a77b52' },
  { kind: 'ottoman', name: 'Ottoman', category: 'Seating', size: [0.55, 0.42, 0.55], color: '#c2a68a' },
  { kind: 'bean-bag', name: 'Bean bag', category: 'Seating', size: [0.85, 0.7, 0.85], color: '#c56b4a' },

  { kind: 'coffee-table', name: 'Coffee table', category: 'Tables', size: [1.1, 0.42, 0.6], color: '#a77b52' },
  { kind: 'side-table', name: 'Side table', category: 'Tables', size: [0.45, 0.52, 0.45], color: '#e7e1d7' },
  { kind: 'dining-table', name: 'Dining table', category: 'Tables', size: [1.6, 0.75, 0.9], color: '#9c7650' },
  { kind: 'round-table', name: 'Round table', category: 'Tables', size: [1.0, 0.75, 1.0], color: '#d8cbb5' },
  { kind: 'desk', name: 'Desk', category: 'Tables', size: [1.4, 0.75, 0.7], color: '#e7e1d7' },
  { kind: 'console-table', name: 'Console table', category: 'Tables', size: [1.2, 0.8, 0.35], color: '#a77b52' },

  { kind: 'bed-double', name: 'Double bed', category: 'Beds', size: [1.6, 1.0, 2.1], color: '#e9e4da' },
  { kind: 'bed-single', name: 'Single bed', category: 'Beds', size: [0.95, 0.9, 2.05], color: '#dfe6ea' },
  { kind: 'crib', name: 'Crib', category: 'Beds', size: [0.7, 0.95, 1.3], color: '#f4f1ea' },
  { kind: 'nightstand', name: 'Nightstand', category: 'Beds', size: [0.5, 0.55, 0.4], color: '#b08560' },

  { kind: 'dresser', name: 'Dresser', category: 'Storage', size: [1.2, 0.8, 0.48], color: '#e7e1d7' },
  { kind: 'sideboard', name: 'Sideboard', category: 'Storage', size: [1.6, 0.78, 0.45], color: '#a77b52' },
  { kind: 'wardrobe', name: 'Wardrobe', category: 'Storage', size: [1.5, 2.1, 0.6], color: '#efece6' },
  { kind: 'bookshelf', name: 'Bookshelf', category: 'Storage', size: [0.9, 1.9, 0.35], color: '#c7a17a' },
  { kind: 'tv-unit', name: 'TV unit', category: 'Storage', size: [1.8, 0.5, 0.42], color: '#3d3a37' },
  { kind: 'shoe-rack', name: 'Shoe rack', category: 'Storage', size: [0.8, 0.9, 0.32], color: '#c7a17a' },
  { kind: 'coat-rack', name: 'Coat stand', category: 'Storage', size: [0.5, 1.75, 0.5], color: '#6e4a30' },

  { kind: 'picture-frame', name: 'Artwork', category: 'On the wall', size: [0.7, 0.9, 0.03], color: '#c98b5e', layer: 'wall' },
  { kind: 'art-wide', name: 'Large canvas', category: 'On the wall', size: [1.4, 0.8, 0.035], color: '#7d8f7a', layer: 'wall', hang: 1.15 },
  { kind: 'art-set', name: 'Gallery set of three', category: 'On the wall', size: [1.5, 0.62, 0.03], color: '#4f6272', layer: 'wall', hang: 1.25 },
  { kind: 'tv-wall', name: 'Wall TV', category: 'On the wall', size: [1.45, 0.83, 0.05], color: '#1d1e20', layer: 'wall', hang: 1.0 },
  { kind: 'mirror', name: 'Mirror', category: 'On the wall', size: [0.6, 1.0, 0.03], color: '#b9a27a', layer: 'wall' },
  { kind: 'mirror-round', name: 'Round mirror', category: 'On the wall', size: [0.7, 0.7, 0.03], color: '#b9a27a', layer: 'wall', hang: 1.2 },
  { kind: 'clock', name: 'Wall clock', category: 'On the wall', size: [0.35, 0.35, 0.05], color: '#3d3a37', layer: 'wall', hang: 1.65 },
  { kind: 'wall-shelf', name: 'Wall shelf', category: 'On the wall', size: [0.9, 0.32, 0.22], color: '#a77b52', layer: 'wall', hang: 1.3 },
  { kind: 'curtain', name: 'Curtains', category: 'On the wall', size: [1.8, 2.35, 0.12], color: '#e8dcc8', layer: 'wall', hang: 0, at: 'window' },
  { kind: 'air-conditioner', name: 'Air conditioner', category: 'On the wall', size: [0.85, 0.3, 0.22], color: '#f4f4f2', layer: 'wall', hang: 2.05 },
  { kind: 'radiator', name: 'Radiator', category: 'On the wall', size: [1.0, 0.6, 0.1], color: '#f4f4f2', layer: 'wall', hang: 0.12 },

  { kind: 'floor-lamp', name: 'Floor lamp', category: 'Lighting', size: [0.4, 1.6, 0.4], color: '#e9dcc0' },
  { kind: 'table-lamp', name: 'Table lamp', category: 'Lighting', size: [0.3, 0.5, 0.3], color: '#e9dcc0', layer: 'top' },
  { kind: 'pendant-lamp', name: 'Pendant lamp', category: 'Lighting', size: [0.45, 0.9, 0.45], color: '#e9dcc0', layer: 'ceiling' },
  { kind: 'chandelier', name: 'Chandelier', category: 'Lighting', size: [0.8, 0.75, 0.8], color: '#b8975a', layer: 'ceiling' },
  { kind: 'ceiling-light', name: 'Ceiling light', category: 'Lighting', size: [0.42, 0.11, 0.42], color: '#f4f1ea', layer: 'ceiling' },
  { kind: 'ceiling-fan', name: 'Ceiling fan', category: 'Lighting', size: [1.25, 0.38, 1.25], color: '#a77b52', layer: 'ceiling' },
  { kind: 'wall-lamp', name: 'Wall light', category: 'Lighting', size: [0.16, 0.28, 0.2], color: '#f4f1ea', layer: 'wall', hang: 1.55 },

  { kind: 'tv', name: 'TV on a stand', category: 'Decor', size: [1.25, 0.78, 0.08], color: '#1d1e20', layer: 'top' },
  { kind: 'rug', name: 'Rug', category: 'Decor', size: [2.0, 0.015, 1.4], color: '#c2a68a', layer: 'rug' },
  { kind: 'rug-round', name: 'Round rug', category: 'Decor', size: [1.6, 0.015, 1.6], color: '#c2a68a', layer: 'rug' },
  { kind: 'plant', name: 'Plant', category: 'Decor', size: [0.5, 1.3, 0.5], color: '#4f7a4a' },
  { kind: 'tree-plant', name: 'Indoor tree', category: 'Decor', size: [0.8, 1.9, 0.8], color: '#4f7a4a' },
  { kind: 'plant-small', name: 'Small plant', category: 'Decor', size: [0.22, 0.3, 0.22], color: '#4f7a4a', layer: 'top' },
  { kind: 'vase', name: 'Vase of flowers', category: 'Decor', size: [0.18, 0.4, 0.18], color: '#e7e1d7', layer: 'top' },
  { kind: 'books', name: 'Stack of books', category: 'Decor', size: [0.26, 0.12, 0.2], color: '#4f6272', layer: 'top' },
  { kind: 'candles', name: 'Candles', category: 'Decor', size: [0.22, 0.2, 0.12], color: '#f4f1ea', layer: 'top' },
  { kind: 'laptop', name: 'Laptop', category: 'Decor', size: [0.34, 0.23, 0.24], color: '#b9bcbf', layer: 'top' },
  { kind: 'floor-mirror', name: 'Standing mirror', category: 'Decor', size: [0.55, 1.7, 0.4], color: '#3d3a37' },
  { kind: 'fireplace', name: 'Fireplace', category: 'Decor', size: [1.3, 1.1, 0.35], color: '#f4f1ea' },
  { kind: 'piano', name: 'Piano', category: 'Decor', size: [1.5, 1.2, 0.6], color: '#1d1e20' },
  { kind: 'aquarium', name: 'Aquarium', category: 'Decor', size: [1.0, 1.25, 0.4], color: '#3d3a37' },
  { kind: 'speaker', name: 'Speaker', category: 'Decor', size: [0.28, 1.0, 0.3], color: '#3d3a37' },
  { kind: 'basket', name: 'Basket', category: 'Decor', size: [0.42, 0.4, 0.42], color: '#c2a68a' },

  { kind: 'kitchen-counter', name: 'Kitchen counter', category: 'Kitchen', size: [2.4, 0.9, 0.62], color: '#e9e6e0' },
  { kind: 'kitchen-island', name: 'Kitchen island', category: 'Kitchen', size: [1.6, 0.92, 0.9], color: '#e9e6e0' },
  { kind: 'fridge', name: 'Fridge', category: 'Kitchen', size: [0.7, 1.85, 0.68], color: '#d9d9d6' },
  { kind: 'stove', name: 'Cooker', category: 'Kitchen', size: [0.6, 0.9, 0.62], color: '#d9d9d6' },
  { kind: 'dishwasher', name: 'Dishwasher', category: 'Kitchen', size: [0.6, 0.85, 0.6], color: '#d9d9d6' },
  { kind: 'washer', name: 'Washer', category: 'Kitchen', size: [0.6, 0.85, 0.6], color: '#f0f0ee' },
  { kind: 'microwave', name: 'Microwave', category: 'Kitchen', size: [0.5, 0.3, 0.38], color: '#3d3a37', layer: 'top' },

  { kind: 'toilet', name: 'Toilet', category: 'Bath', size: [0.4, 0.78, 0.68], color: '#f4f4f2' },
  { kind: 'vanity', name: 'Vanity', category: 'Bath', size: [0.8, 0.85, 0.48], color: '#efece6' },
  { kind: 'bathtub', name: 'Bathtub', category: 'Bath', size: [1.7, 0.58, 0.75], color: '#f4f4f2' },
  { kind: 'shower', name: 'Shower', category: 'Bath', size: [0.9, 2.0, 0.9], color: '#dfe7ea' },
  { kind: 'towel-rail', name: 'Towel rail', category: 'Bath', size: [0.5, 0.9, 0.1], color: '#e7e1d7', layer: 'wall', hang: 0.75 },
  { kind: 'bath-mat', name: 'Bath mat', category: 'Bath', size: [0.8, 0.012, 0.5], color: '#dfe6ea', layer: 'rug' },
  { kind: 'laundry-basket', name: 'Laundry basket', category: 'Bath', size: [0.42, 0.6, 0.42], color: '#c2a68a' },
];

export const pieceOf = (kind: FurnitureId) => APT_CATALOG.find((p) => p.kind === kind);
/** Frames that can show an uploaded image, and screens that can. */
export const isFrame = (kind: FurnitureId): boolean => kind === 'picture-frame' || kind === 'art-wide';
export const isScreen = (kind: FurnitureId): boolean => kind === 'tv' || kind === 'tv-wall';
/** Pieces that stand in for one another (mirrors the API's family()). */
export const familyOf = (kind: FurnitureId): string =>
  kind === 'sofa-3' || kind === 'sofa-l' ? 'sofa'
    : kind === 'bed-double' || kind === 'bed-single' ? 'bed'
    : kind === 'dining-table' || kind === 'round-table' ? 'table'
    : kind === 'bathtub' || kind === 'shower' ? 'bath'
    : kind === 'office-chair' ? 'chair'
    : kind === 'bar-stool' ? 'stool'
    : kind === 'side-table' ? 'nightstand'
    : kind === 'sideboard' || kind === 'console-table' ? 'dresser'
    : kind === 'tree-plant' ? 'plant'
    : kind === 'tv-wall' ? 'tv'
    : kind === 'mirror-round' || kind === 'floor-mirror' ? 'mirror'
    : kind === 'art-wide' || kind === 'art-set' ? 'picture-frame'
    : kind === 'rug-round' ? 'rug'
    : kind === 'pendant-lamp' || kind === 'chandelier' || kind === 'ceiling-light' ? 'ceiling-lamp'
    : kind;

export const PIECE_COLORS = ['#f4f1ea', '#e7e1d7', '#c2a68a', '#a77b52', '#6e4a30', '#7d8a7a', '#4f6272', '#c98b5e', '#c56b4a', '#8e8680', '#3d3a37', '#1d1e20'];
export const WALL_PAINTS = ['#f4f1ea', '#ffffff', '#e8dcc8', '#c9d4c1', '#a9c0cc', '#d9b7a6', '#7d8f7a', '#4f6272', '#c56b4a', '#3b3b3b'];
export const FLOORS: { id: FloorId; name: string; swatch: string }[] = [
  { id: 'oak', name: 'Oak', swatch: '#c49a6c' }, { id: 'light-wood', name: 'Light wood', swatch: '#e3cfae' },
  { id: 'walnut', name: 'Walnut', swatch: '#6e4a30' }, { id: 'marble', name: 'Marble', swatch: '#ecebe8' },
  { id: 'grey-tile', name: 'Grey tile', swatch: '#8f9193' }, { id: 'terracotta', name: 'Terracotta', swatch: '#b8653f' },
  { id: 'concrete', name: 'Concrete', swatch: '#a7a49e' }, { id: 'carpet', name: 'Carpet', swatch: '#b9b0a2' },
];
