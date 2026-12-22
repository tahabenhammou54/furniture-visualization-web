import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Plan, Units, isPlan, repairPlan } from '../floor-plan/plan-model';
import type { BriefFloor, PlanBrief } from '../floor-plan/plan-generate';
import type { CopilotOp, Scene } from '../floor-plan/plan-copilot';
import type { PlanReading } from '../floor-plan/plan-import';

/** One turn of the chat with the copilot, as the server is reminded of it. */
export interface CopilotTurn { role: 'user' | 'assistant'; text: string }
/** What the copilot answers: a reply with the edits to make, or the brief of a whole new home or of one more storey. */
export interface CopilotReply { say: string; ops: CopilotOp[]; brief?: PlanBrief; storey?: { name: string; floor: BriefFloor }; designFailed?: boolean; left: number }

/** Where the reading of a plan picture stands: asked again every few seconds until it is ready. */
export interface PlanImportState { id: string; status: 'reading' | 'ready' | 'failed'; reading?: PlanReading; error?: string; cached?: boolean; left?: number }
/** Pictures the account can still have read in these 30 days. */
export interface PlanImportQuota { plan: string; used: number; limit: number; remaining: number }

/** A saved plan as the list shows it. */
export interface SavedPlan { _id: string; title: string; floors: number; rooms: number; areaM2: number; updatedAt: string }

/** How the editor behaves and what it shows: kept on this device, the same for every plan. */
export interface PlanSettings {
  units: Units;
  grid: 'none' | 'lines';
  /** centimetres; 0 = no snapping to the grid */
  gridSnap: number;
  objectSnap: boolean;
  dims: boolean;
  labels: boolean;
  names: boolean;
  items: boolean;
  notes: boolean;
  ghost: boolean;
  background: boolean;
  /** 1 normal, 1.25 medium, 1.5 large */
  font: number;
  /** centimetres an arrow key moves the selection */
  step: number;
  // export
  imageSize: number;
  paper: string;
  orientation: 'auto' | 'portrait' | 'landscape';
  /** 0 = fit the page */
  scale: number;
  mono: boolean;
  titleBlock: boolean;
  exportGrid: boolean;
}

export const DEFAULT_SETTINGS: PlanSettings = {
  units: 'cm', grid: 'lines', gridSnap: 5, objectSnap: true, dims: true, labels: true, names: true, items: true, notes: true, ghost: true,
  background: true, font: 1, step: 1, imageSize: 2048, paper: 'A4', orientation: 'auto', scale: 0, mono: false, titleBlock: true, exportGrid: false,
};

const DRAFT_KEY = 'hs_floor_plan_draft';
const SETTINGS_KEY = 'hs_floor_plan_settings';

/** The plan being worked on, kept on this device so nothing is lost on a refresh or without an account. */
export interface PlanDraft { id: string | null; plan: Plan; dirty: boolean }

@Injectable({ providedIn: 'root' })
export class FloorPlanService {
  private readonly api = `${environment.apiUrl}/floor-plans`;

  constructor(private http: HttpClient) {}

  list(): Observable<SavedPlan[]> { return this.http.get<SavedPlan[]>(this.api); }
  get(id: string): Observable<SavedPlan & { data: Plan }> { return this.http.get<SavedPlan & { data: Plan }>(`${this.api}/${id}`); }
  create(plan: Plan): Observable<SavedPlan> { return this.http.post<SavedPlan>(this.api, { data: plan }); }
  update(id: string, plan: Plan): Observable<SavedPlan> { return this.http.put<SavedPlan>(`${this.api}/${id}`, { data: plan }); }
  remove(id: string): Observable<{ deleted: boolean }> { return this.http.delete<{ deleted: boolean }>(`${this.api}/${id}`); }

  /** A description of a home → the brief of a plan (rooms, doors, windows, furniture). Needs an account. */
  generate(prompt: string, furnish: boolean): Observable<{ brief: PlanBrief; left: number }> {
    return this.http.post<{ brief: PlanBrief; left: number }>(`${this.api}/generate`, { prompt, furnish });
  }

  /**
   * One message to the copilot, with what is on the sheet and the last turns of the chat. `retry` holds the edits
   * of the first answer that could not be carried out, for one correction round. Needs an account.
   */
  copilot(message: string, history: CopilotTurn[], scene: Scene, retry: { ops: string; problems: string[] } | null): Observable<CopilotReply> {
    return this.http.post<CopilotReply>(`${this.api}/copilot`, { message, history, scene, retry });
  }

  /**
   * A picture of an existing floor plan → the start of its reading. The reading takes two to three minutes:
   * ask `importState` until it is ready. The same picture sent again answers with the reading already made.
   * Needs an account.
   */
  importPlan(file: File, areaM2: number | null): Observable<PlanImportState> {
    const fd = new FormData();
    fd.append('image', file, file.name);
    if (areaM2) fd.append('areaM2', String(areaM2));
    return this.http.post<PlanImportState>(`${this.api}/import`, fd);
  }

  importState(id: string): Observable<PlanImportState> { return this.http.get<PlanImportState>(`${this.api}/import/${id}`); }
  importQuota(): Observable<PlanImportQuota> { return this.http.get<PlanImportQuota>(`${this.api}/import/quota`); }

  loadDraft(): PlanDraft | null {
    try {
      const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
      if (!raw || !isPlan(raw.plan)) return null;
      return { id: typeof raw.id === 'string' ? raw.id : null, plan: repairPlan(raw.plan), dirty: !!raw.dirty };
    } catch { return null; }
  }

  /** Returns false when the device has no room left for it (a very large background picture). */
  saveDraft(draft: PlanDraft): boolean {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); return true; } catch { return false; }
  }

  clearDraft(): void {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* private mode */ }
  }

  loadSettings(): PlanSettings {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
      const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) } as PlanSettings;
      if (!['cm', 'm', 'mm', 'ft', 'in'].includes(s.units)) s.units = 'cm';
      for (const k of ['gridSnap', 'font', 'step', 'imageSize', 'scale'] as const) if (typeof s[k] !== 'number' || !isFinite(s[k])) s[k] = DEFAULT_SETTINGS[k];
      return s;
    } catch { return { ...DEFAULT_SETTINGS }; }
  }

  saveSettings(s: PlanSettings): void {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* private mode */ }
  }
}
