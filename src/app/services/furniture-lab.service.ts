import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { FurnitureId, FurnitureModel, Rect } from '../models/apartment.model';

export type LabVerdict = 'match' | 'close' | 'wrong';

/** A piece of furniture found in a lab photo. */
export interface LabPiece {
  id: string;
  kind: FurnitureId;
  name: string;
  count: number;
  /** Where it is in the photo: [ymin, xmin, ymax, xmax] in thousandths of the image, when the reading gave it. */
  box: number[] | null;
  /** Camera angle around the piece (0 = straight at its front, 90 = from its +X side) and above it, in degrees. */
  view: number;
  pitch: number;
}

export interface LabScore { overall: number; proportions: number; parts: number; colour: number; material: number }
export interface LabCheckEntry extends LabScore { differences: string[]; at: string }

export interface LabSummary {
  count: number;
  /** Pieces a person has judged, and how. */
  judged: number;
  matches: number;
  close: number;
  wrong: number;
  /** Mean of each piece's latest AI score, or null when nothing was checked yet. */
  meanScore: number | null;
}

export interface LabPhoto extends LabSummary {
  hash: string;
  name: string;
  /** The tour this photo came from, when it did. */
  source: { id: string; index: number } | null;
  image: string;
  width: number;
  height: number;
  pieces: LabPiece[];
  /** Recipe of each piece as first read, and as it is now. */
  originals: Record<string, FurnitureModel>;
  models: Record<string, FurnitureModel>;
  verdicts: Record<string, LabVerdict | null>;
  checks: Record<string, LabCheckEntry[]>;
}

export interface LabPhotoListItem extends LabSummary {
  hash: string;
  name: string;
  source: { id: string; index: number } | null;
  updated_at: string;
}

export interface LabCheckResult {
  piece: string;
  score: LabScore;
  differences: string[];
  /** The corrected recipe the check proposes (null when it wrote none that can be built). */
  model: FurnitureModel | null;
  changed: boolean;
}

export type PlanFront = 'up' | 'down' | 'left' | 'right' | 'up-left' | 'up-right' | 'down-left' | 'down-right';

/** A furniture symbol read from a tour's floor plan, and what the builder made of it. */
export interface LabSymbol {
  i: number;
  label: string;
  kind: FurnitureId | null;
  /** [ymin, xmin, ymax, xmax] in thousandths of the plan image. */
  box_2d: number[] | null;
  front: PlanFront | null;
  /** A person checked this symbol. */
  fixed: boolean;
  /** Where the piece stands in the 3D home (metres, yaw in radians; faces +Z at 0). Null: the builder dropped it. */
  placed: { kind: FurnitureId; room: string; x: number; z: number; yaw: number; size: [number, number, number] } | null;
}

export interface LabPlan {
  tour: string;
  name: string;
  image: string;
  width: number;
  height: number;
  /** World metres → plan pixels: px = (metres + offset) / metersPerPx. */
  frame: { metersPerPx: number; offsetX: number; offsetZ: number };
  rooms: { id: string; name: string; type: string; rects: Rect[] }[];
  /** False when the plan's furniture was never read (a tour from before that existed). */
  read: boolean;
  symbols: LabSymbol[];
  confirmed: number;
  labels: FurnitureId[];
  fronts: PlanFront[];
}

/** One entry of the corrected plan reading sent back to the server. */
export interface LabPlanEntry { label: string; box_2d: number[]; front: PlanFront | null; fixed?: boolean }

/** Furniture Lab: measures and corrects how furniture is rebuilt from photos and floor plans (team accounts only). */
@Injectable({ providedIn: 'root' })
export class FurnitureLabService {
  private readonly api = `${environment.apiUrl}/apartment-lab`;

  constructor(private http: HttpClient) {}

  access(): Observable<{ allowed: boolean }> {
    return this.http.get<{ allowed: boolean }>(`${this.api}/access`);
  }

  /** Reads the furniture of an uploaded photo (stored by its content: the same photo is read once). */
  readFile(photo: File, fresh = false): Observable<LabPhoto> {
    const fd = new FormData();
    fd.append('photo', photo);
    fd.append('name', photo.name.replace(/\.[^.]+$/, '').slice(0, 80));
    if (fresh) fd.append('fresh', 'true');
    return this.http.post<LabPhoto>(`${this.api}/photo`, fd);
  }

  /** Reads photo `index` of one of the user's tours. */
  readTourPhoto(tour: string, index: number, fresh = false): Observable<LabPhoto> {
    return this.http.post<LabPhoto>(`${this.api}/photo`, { tour, index, fresh });
  }

  photos(): Observable<LabPhotoListItem[]> {
    return this.http.get<LabPhotoListItem[]>(`${this.api}/photos`);
  }

  photo(hash: string): Observable<LabPhoto> {
    return this.http.get<LabPhoto>(`${this.api}/photo/${hash}`);
  }

  /** Scores `render` (a picture of `model`, built here) against the photo and returns a corrected recipe. */
  check(hash: string, piece: string, model: FurnitureModel, render: Blob): Observable<LabCheckResult> {
    const fd = new FormData();
    fd.append('render', render, 'render.jpg');
    fd.append('piece', piece);
    fd.append('model', JSON.stringify(model));
    return this.http.post<LabCheckResult>(`${this.api}/photo/${hash}/check`, fd);
  }

  /** Finds the side the photo shows the piece from: `sheet` holds numbered renders of its model, one per angle in `views`. */
  angle(hash: string, piece: string, views: number[], sheet: Blob): Observable<{ piece: string; view: number; pitch: number; why: string }> {
    const fd = new FormData();
    fd.append('sheet', sheet, 'sides.jpg');
    fd.append('piece', piece);
    fd.append('views', JSON.stringify(views));
    return this.http.post<{ piece: string; view: number; pitch: number; why: string }>(`${this.api}/photo/${hash}/angle`, fd);
  }

  save(hash: string, body: { models?: Record<string, FurnitureModel>; verdicts?: Record<string, LabVerdict | null>; views?: Record<string, { view: number; pitch: number }> }): Observable<LabPhoto> {
    return this.http.put<LabPhoto>(`${this.api}/photo/${hash}`, body);
  }

  /** Writes the photo's current recipes into the tour it came from and rebuilds that tour. */
  apply(hash: string): Observable<{ ok: boolean; tour: string; pieces: number }> {
    return this.http.post<{ ok: boolean; tour: string; pieces: number }>(`${this.api}/photo/${hash}/apply`, {});
  }

  remove(hash: string): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>(`${this.api}/photo/${hash}`);
  }

  plan(tour: string): Observable<LabPlan> {
    return this.http.get<LabPlan>(`${this.api}/plan/${tour}`);
  }

  /** Stores the corrected reading and rebuilds the tour from it. */
  savePlan(tour: string, furniture: LabPlanEntry[]): Observable<LabPlan> {
    return this.http.put<LabPlan>(`${this.api}/plan/${tour}`, { furniture });
  }

  /** Reads the plan's furniture again with the AI (confirmed symbols are kept) and rebuilds the tour. */
  readPlan(tour: string): Observable<LabPlan> {
    return this.http.post<LabPlan>(`${this.api}/plan/${tour}/read`, {});
  }
}
