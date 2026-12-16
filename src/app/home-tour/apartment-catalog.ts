import { FloorId, FurnitureId } from '../models/apartment.model';

/** Pieces the redesign editor can add. Sizes (w, h, d in metres) mirror the API's FURNITURE_SIZE. */
export interface CatalogPiece {
  kind: FurnitureId;
  name: string;
  category: 'Seating' | 'Tables' | 'Beds' | 'Storage' | 'Decor' | 'Kitchen' | 'Bath';
  size: [number, number, number];
  color: string;
  /** rug: lies flat under things · top: stands on another piece · wall: hangs on a wall */
  layer?: 'rug' | 'top' | 'wall';
}

export const APT_CATALOG: CatalogPiece[] = [
  { kind: 'sofa-3', name: 'Sofa', category: 'Seating', size: [2.1, 0.85, 0.92], color: '#7d8a7a' },
  { kind: 'sofa-l', name: 'Corner sofa', category: 'Seating', size: [2.6, 0.85, 1.7], color: '#b9ad99' },
  { kind: 'armchair', name: 'Armchair', category: 'Seating', size: [0.85, 0.9, 0.85], color: '#c98b5e' },
  { kind: 'chair', name: 'Chair', category: 'Seating', size: [0.46, 0.85, 0.5], color: '#8a6a4a' },
  { kind: 'stool', name: 'Stool', category: 'Seating', size: [0.4, 0.65, 0.4], color: '#a77b52' },
  { kind: 'bench', name: 'Bench', category: 'Seating', size: [1.2, 0.45, 0.38], color: '#a77b52' },
  { kind: 'ottoman', name: 'Ottoman', category: 'Seating', size: [0.55, 0.42, 0.55], color: '#c2a68a' },
  { kind: 'coffee-table', name: 'Coffee table', category: 'Tables', size: [1.1, 0.42, 0.6], color: '#a77b52' },
  { kind: 'dining-table', name: 'Dining table', category: 'Tables', size: [1.6, 0.75, 0.9], color: '#9c7650' },
  { kind: 'round-table', name: 'Round table', category: 'Tables', size: [1.0, 0.75, 1.0], color: '#d8cbb5' },
  { kind: 'desk', name: 'Desk', category: 'Tables', size: [1.4, 0.75, 0.7], color: '#e7e1d7' },
  { kind: 'bed-double', name: 'Double bed', category: 'Beds', size: [1.6, 1.0, 2.1], color: '#e9e4da' },
  { kind: 'bed-single', name: 'Single bed', category: 'Beds', size: [0.95, 0.9, 2.05], color: '#dfe6ea' },
  { kind: 'nightstand', name: 'Nightstand', category: 'Beds', size: [0.5, 0.55, 0.4], color: '#b08560' },
  { kind: 'dresser', name: 'Dresser', category: 'Storage', size: [1.2, 0.8, 0.48], color: '#e7e1d7' },
  { kind: 'wardrobe', name: 'Wardrobe', category: 'Storage', size: [1.5, 2.1, 0.6], color: '#efece6' },
  { kind: 'bookshelf', name: 'Bookshelf', category: 'Storage', size: [0.9, 1.9, 0.35], color: '#c7a17a' },
  { kind: 'tv-unit', name: 'TV unit', category: 'Storage', size: [1.8, 0.5, 0.42], color: '#3d3a37' },
  { kind: 'tv', name: 'TV', category: 'Decor', size: [1.25, 0.78, 0.08], color: '#1d1e20', layer: 'top' },
  { kind: 'rug', name: 'Rug', category: 'Decor', size: [2.0, 0.015, 1.4], color: '#c2a68a', layer: 'rug' },
  { kind: 'plant', name: 'Plant', category: 'Decor', size: [0.5, 1.3, 0.5], color: '#4f7a4a' },
  { kind: 'floor-lamp', name: 'Floor lamp', category: 'Decor', size: [0.4, 1.6, 0.4], color: '#e9dcc0' },
  { kind: 'table-lamp', name: 'Table lamp', category: 'Decor', size: [0.3, 0.5, 0.3], color: '#e9dcc0', layer: 'top' },
  { kind: 'picture-frame', name: 'Artwork', category: 'Decor', size: [0.7, 0.9, 0.03], color: '#c98b5e', layer: 'wall' },
  { kind: 'mirror', name: 'Mirror', category: 'Decor', size: [0.6, 1.0, 0.03], color: '#b9a27a', layer: 'wall' },
  { kind: 'kitchen-counter', name: 'Kitchen counter', category: 'Kitchen', size: [2.4, 0.9, 0.62], color: '#e9e6e0' },
  { kind: 'kitchen-island', name: 'Kitchen island', category: 'Kitchen', size: [1.6, 0.92, 0.9], color: '#e9e6e0' },
  { kind: 'fridge', name: 'Fridge', category: 'Kitchen', size: [0.7, 1.85, 0.68], color: '#d9d9d6' },
  { kind: 'washer', name: 'Washer', category: 'Kitchen', size: [0.6, 0.85, 0.6], color: '#f0f0ee' },
  { kind: 'toilet', name: 'Toilet', category: 'Bath', size: [0.4, 0.78, 0.68], color: '#f4f4f2' },
  { kind: 'vanity', name: 'Vanity', category: 'Bath', size: [0.8, 0.85, 0.48], color: '#efece6' },
  { kind: 'bathtub', name: 'Bathtub', category: 'Bath', size: [1.7, 0.58, 0.75], color: '#f4f4f2' },
  { kind: 'shower', name: 'Shower', category: 'Bath', size: [0.9, 2.0, 0.9], color: '#dfe7ea' },
];

export const CATEGORIES = ['Seating', 'Tables', 'Beds', 'Storage', 'Decor', 'Kitchen', 'Bath'] as const;
export const pieceOf = (kind: FurnitureId) => APT_CATALOG.find((p) => p.kind === kind);
/** Pieces that stand in for one another (mirrors the API's family()). */
export const familyOf = (kind: FurnitureId): string =>
  kind === 'sofa-3' || kind === 'sofa-l' ? 'sofa'
    : kind === 'bed-double' || kind === 'bed-single' ? 'bed'
    : kind === 'dining-table' || kind === 'round-table' ? 'table'
    : kind === 'bathtub' || kind === 'shower' ? 'bath'
    : kind;

export const PIECE_COLORS = ['#f4f1ea', '#e7e1d7', '#c2a68a', '#a77b52', '#6e4a30', '#7d8a7a', '#4f6272', '#c98b5e', '#c56b4a', '#8e8680', '#3d3a37', '#1d1e20'];
export const WALL_PAINTS = ['#f4f1ea', '#ffffff', '#e8dcc8', '#c9d4c1', '#a9c0cc', '#d9b7a6', '#7d8f7a', '#4f6272', '#c56b4a', '#3b3b3b'];
export const FLOORS: { id: FloorId; name: string; swatch: string }[] = [
  { id: 'oak', name: 'Oak', swatch: '#c49a6c' }, { id: 'light-wood', name: 'Light wood', swatch: '#e3cfae' },
  { id: 'walnut', name: 'Walnut', swatch: '#6e4a30' }, { id: 'marble', name: 'Marble', swatch: '#ecebe8' },
  { id: 'grey-tile', name: 'Grey tile', swatch: '#8f9193' }, { id: 'terracotta', name: 'Terracotta', swatch: '#b8653f' },
  { id: 'concrete', name: 'Concrete', swatch: '#a7a49e' }, { id: 'carpet', name: 'Carpet', swatch: '#b9b0a2' },
];
