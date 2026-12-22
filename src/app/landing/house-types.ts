// What the landing page and the 3D house stage share. Kept apart from house-stage.ts so that the page can
// name these without pulling three.js into the first download: the stage itself is fetched afterwards.

export type HouseLevel = 'exterior' | 'upper' | 'ground';
export type HouseStyle = 'modern' | 'japandi' | 'boho' | 'coastal';

export const HOUSE_STYLES: { id: HouseStyle; label: string }[] = [
  { id: 'modern', label: 'Modern' },
  { id: 'japandi', label: 'Japandi' },
  { id: 'boho', label: 'Boho' },
  { id: 'coastal', label: 'Coastal' },
];

export const HOUSE_LEVELS: { id: HouseLevel; label: string }[] = [
  { id: 'exterior', label: 'Exterior' },
  { id: 'upper', label: 'First floor' },
  { id: 'ground', label: 'Ground floor' },
];

/** The rooms of each floor: name, floor area, and where the room's tag floats (x, z in metres). */
export const HOUSE_ROOMS: Record<'upper' | 'ground', { name: string; area: number; at: [number, number] }[]> = {
  ground: [
    { name: 'Living', area: 21, at: [-2.0, 1.7] },
    { name: 'Kitchen', area: 11, at: [-2.9, -2.1] },
    { name: 'Dining', area: 10, at: [1.5, -2.0] },
    { name: 'Entry', area: 4, at: [2.15, 2.5] },
  ],
  upper: [
    { name: 'Bedroom', area: 18, at: [-2.1, 1.6] },
    { name: 'Bath', area: 9, at: [-3.0, -2.0] },
    { name: 'Study', area: 10, at: [0.5, -1.9] },
    { name: "Kid's room", area: 9, at: [2.5, 2.3] },
  ],
};

export interface HouseState {
  level: HouseLevel;
  style: HouseStyle;
  night: boolean;
  /** The build-up has finished. */
  built: boolean;
  /** What is being built right now, in words. */
  phase: string;
  /** 0 … 100 */
  progress: number;
}

export interface HouseStageOptions {
  /** The visitor asked for less motion: the house stands finished, nothing turns by itself. */
  reduced?: boolean;
  /** Called once the first picture can be drawn. */
  onReady?: () => void;
  /** Called when the house could not be built after all (the graphics context was lost, say). */
  onFail?: () => void;
  /** Called when anything in HouseState changes (from inside the animation loop: outside Angular). */
  onChange?: (s: HouseState) => void;
}
