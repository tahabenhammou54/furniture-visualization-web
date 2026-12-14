export interface GenerationItem {
  id: string;
  _id?: string;
  imageUrl: string;
  outputImage: string;
  furnitureImageUrl?: string;
  roomImageUrl?: string;
  roomImage?: string;
  outputImageUrl?: string;
  roomId?: string;
  prompt?: string;
  created_at: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
}

export interface GenerateRequest {
  furnitureImage: File;
  roomImage?: File;
  prompt?: string;
  userId: string;
}

export interface BuildRoomApiRequest {
  roomImage?: File;
  furnitureItems: File[];
  roomType: string;
  styleId: string;
  styleName: string;
  stylePrompt: string;
  autoComplete: boolean;
  prompt?: string;
  userId: string;
  fromSketch?: boolean;
  /** Sketch mode: the clean room photo (the composite goes in roomImage). */
  sketchBackground?: File;
  /** Sketch mode: JSON of SketchLayoutEntry[] (one per furnitureItems file, same order). */
  sketchLayout?: string;
  /** How strictly the AI must follow the user's placement. */
  fidelity?: 'exact' | 'balanced' | 'creative';
  /** Lighting mood for the render. */
  lighting?: 'keep' | 'daylight' | 'golden' | 'evening';
}

/** What the API reads from a room photo before generating. */
export interface RoomAnalysis {
  roomType: string | null;
  confidence: number;
  summary: string;
}

export interface GenerateResponse {
  id: string;
  imageUrl: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
}

export interface CleanupRequest {
  roomImage: File;
  maskImage: File;
  userId: string;
}

export interface StyleTransferRequest {
  roomImage: File;
  maskImage: File;
  styleDescription?: string;
  objectImage?: File;
  userId: string;
}

export interface PresetRoom {
  id: string;
  name: string;
  thumbnailUrl: string;
  /** Higher-resolution source sent to the AI (falls back to thumbnailUrl). */
  fullUrl?: string;
  category: 'living' | 'bedroom' | 'kitchen' | 'office' | 'dining' | 'outdoor' | 'empty' | 'gaming' | 'bathroom' | 'buildings' | 'gardens';
}
