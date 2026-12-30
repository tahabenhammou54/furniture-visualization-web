import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../environments/environment';

export type Who = 'free' | 'paid' | 'tester';
export type JobStatus = 'running' | 'done' | 'failed' | 'refused';

/** What some jobs add up to. Times in milliseconds, costs in US dollars (what Google charges us). */
export interface Sums { uses: number; failed: number; refused: number; cost: number; avgMs: number | null; maxMs: number | null }
export interface Named extends Sums { name: string }
export interface DayRow { day: string; uses: number; free: number; paid: number; tester: number; signups: number }
export interface ModelRow { name: string; calls: number; errors: number; cost: number; in: number; out: number; images: number; avgMs: number | null; maxMs: number | null }

export interface AdminStats {
  days: number;
  /** When the first use was written down; nothing before it can be counted. */
  recordedSince: string | null;
  users: { total: number; new: number; paying: number; active: number; plans: { name: string; n: number }[] };
  total: Sums;
  freeBudget: { spent: number; limit: number };
  series: DayRow[];
  features: Named[];
  models: ModelRow[];
  problems: { status: JobStatus; reason: string | null; n: number }[];
}

export interface AdminUser {
  id: string; email: string; name: string | null; image: string | null; plan: string; planUntil: string | null;
  tester: boolean; verified: boolean; google: boolean; joined: string | null; lastLogin: string | null; lastUse: string | null;
  uses: number; cost: number; designs: number; tours: number;
}
export interface AdminTour { id: string; name: string; status: string; error: string | null; photos: number; at: string; ms: number | null }
export interface AdminUserDetail { user: AdminUser; total: Sums; features: Named[]; freeTryUsed: boolean | null; tours: AdminTour[] }
export interface AdminDesign { id: string; before: string | null; after: string | null; model: string | null; style: string | null; kind: string | null; at: string }
export interface AdminJob {
  id: string; at: string; user: { id: string; email: string; name: string | null } | null; who: Who; plan: string | null; feature: string;
  status: JobStatus; reason: string | null; ms: number | null; cost: number; photos: number | null;
  models: { model: string; calls: number; errors: number; ms: number; cost: number }[];
}
interface Page { total: number; page: number; pages: number }

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/admin`;

  stats = (days: number) => this.http.get<AdminStats>(`${this.url}/stats`, this.with({ days }));
  users = (q: { search?: string; sort?: string; plan?: string; page?: number }) => this.http.get<Page & { users: AdminUser[] }>(`${this.url}/users`, this.with(q));
  user = (id: string) => this.http.get<AdminUserDetail>(`${this.url}/users/${id}`);
  designs = (id: string, page: number) => this.http.get<Page & { designs: AdminDesign[] }>(`${this.url}/users/${id}/designs`, this.with({ page }));
  jobs = (q: { user?: string; feature?: string; status?: string; page?: number }) => this.http.get<Page & { jobs: AdminJob[] }>(`${this.url}/jobs`, this.with(q));

  private with(q: Record<string, string | number | undefined>) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') params = params.set(k, v);
    return { params };
  }
}

const FEATURES: Record<string, string> = {
  replace: 'Furniture preview', cleanup: 'Object removal', 'style-transfer': 'Style transfer', walls: 'Walls', flooring: 'Flooring',
  'build-room': 'Interior design', sketch: 'Sketch & Place', exterior: 'Exterior & garden', cutout: 'Furniture cut-out', 'analyze-room': 'Room check',
  tour: '3D Home Tour', 'tour-reread': 'Tour read again', 'tour-furniture': 'Tour furniture', 'plan-import': 'Plan import', 'plan-ai': 'AI floor plan',
  copilot: 'Plan assistant', lab: 'Lab and tests',
};
/** How designs name their kind in the history. */
const KINDS: Record<string, string> = { furnish: 'Interior design', restyle: 'Interior design', empty: 'Interior design', exterior: 'Exterior & garden', outdoor: 'Exterior & garden' };
export const kindName = (id: string | null) => (id ? KINDS[id] ?? featureName(id) : 'Design');
export const FEATURE_LIST = Object.entries(FEATURES).map(([id, name]) => ({ id, name }));
export const featureName = (id: string) => FEATURES[id] ?? id;
export const whoName = (w: string) => ({ free: 'Free', paid: 'Paying', tester: 'Team' })[w] ?? w;

const REASONS: Record<string, string> = {
  FREE_TRY_USED: 'Free try already used', PLAN_NEEDED: 'Needs a plan (3D tour)', FREE_BUDGET: 'Free budget of the month used', IP_LIMIT: 'Too many accounts on one connection',
  EMAIL_NOT_VERIFIED: 'Email not confirmed',
};
export const reasonText = (r: string | null) => (r ? REASONS[r] ?? r : 'No reason given');

export const money = (n: number) => (n === 0 ? '$0' : n < 0.1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
export const time = (ms: number | null) => (ms === null || ms === undefined ? '–' : ms < 1000 ? `${Math.round(ms)} ms` : ms < 100_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);
export const count = (n: number) => (n < 10_000 ? n.toLocaleString('en-US') : n < 1e6 ? `${+(n / 1000).toFixed(1)}K` : `${+(n / 1e6).toFixed(1)}M`);
