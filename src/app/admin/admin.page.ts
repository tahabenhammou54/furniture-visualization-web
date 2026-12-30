import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { IonContent } from '@ionic/angular/standalone';
import { AdminService, AdminStats, AdminUser, DayRow, count, featureName, money, reasonText, time, whoName } from './admin.service';
import { JobsTableComponent } from './jobs-table.component';

const RANGES = [7, 30, 90, 365];
const SERIES = [{ id: 'free', name: 'Free' }, { id: 'paid', name: 'Paying' }, { id: 'tester', name: 'Team' }] as const;

/** The team's view of the app: who uses it, how much, how long it takes and what it costs. English only, and only reads. */
@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [DatePipe, RouterLink, IonContent, JobsTableComponent],
  templateUrl: './admin.page.html',
  styleUrls: ['./admin.scss'],
})
export class AdminPage {
  private readonly api = inject(AdminService);
  readonly ranges = RANGES;
  readonly series = SERIES;
  readonly money = money; readonly time = time; readonly count = count; readonly featureName = featureName; readonly reasonText = reasonText; readonly whoName = whoName;

  // ── the whole app ──
  readonly days = signal(30);
  readonly stats = signal<AdminStats | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly chartTable = signal(false);
  /** The day under the pointer or the keyboard. */
  readonly hover = signal<number | null>(null);

  /** Top of the chart: a clean number at or over the busiest day. */
  readonly top = computed(() => {
    const max = Math.max(4, ...(this.stats()?.series ?? []).map((d) => d.uses)), step = 10 ** Math.floor(Math.log10(max));
    return [1, 2, 4, 5, 8, 10].map((k) => k * step).find((v) => v >= max && v % 4 === 0) ?? Math.ceil(max / 4) * 4;
  });
  readonly ticks = computed(() => [1, 0.75, 0.5, 0.25, 0].map((k) => this.top() * k));
  readonly hovered = computed<DayRow | null>(() => ((i) => (i === null ? null : this.stats()?.series[i] ?? null))(this.hover()));
  readonly most = computed(() => Math.max(1, ...(this.stats()?.features ?? []).map((f) => f.uses)));
  readonly budgetPart = computed(() => ((b) => (b ? Math.min(100, (b.spent / b.limit) * 100) : 0))(this.stats()?.freeBudget));

  // ── accounts ──
  readonly users = signal<AdminUser[]>([]);
  readonly userTotal = signal(0);
  readonly userPages = signal(1);
  readonly userPage = signal(1);
  readonly search = signal('');
  readonly sort = signal('new');
  readonly plan = signal('');
  readonly usersError = signal('');
  readonly usersBusy = signal(false);
  private typing?: ReturnType<typeof setTimeout>;
  private asked = 0;
  /** Counts up on every refresh, so that the list of uses reloads as well. */
  readonly round = signal(0);

  ionViewWillEnter() {
    this.refresh();
  }

  refresh() {
    this.round.update((n) => n + 1);
    this.loadStats();
    this.loadUsers();
  }

  setDays(n: number) {
    this.days.set(n);
    this.hover.set(null);
    this.loadStats();
  }

  private async loadStats() {
    const days = this.days();
    this.busy.set(true);
    try {
      const s = await firstValueFrom(this.api.stats(days));
      if (days === this.days()) { this.stats.set(s); this.error.set(''); }
    } catch {
      this.error.set('The numbers could not be loaded.');
    } finally {
      if (days === this.days()) this.busy.set(false);
    }
  }

  // ── accounts ──
  onSearch(text: string) {
    this.search.set(text);
    clearTimeout(this.typing);
    this.typing = setTimeout(() => this.filterUsers(), 300);
  }

  filterUsers() {
    this.userPage.set(1);
    this.loadUsers();
  }

  goUsers(page: number) {
    this.userPage.set(page);
    this.loadUsers();
  }

  private async loadUsers() {
    const no = ++this.asked;
    this.usersBusy.set(true);
    try {
      const r = await firstValueFrom(this.api.users({ search: this.search().trim(), sort: this.sort(), plan: this.plan(), page: this.userPage() }));
      if (no !== this.asked) return; // a later search is on its way
      this.users.set(r.users);
      this.userTotal.set(r.total);
      this.userPages.set(Math.max(1, r.pages));
      this.usersError.set('');
    } catch {
      if (no === this.asked) this.usersError.set('The accounts could not be loaded.');
    } finally {
      if (no === this.asked) this.usersBusy.set(false);
    }
  }

  dayLabel(d: DayRow): string {
    return `${d.day}: ${d.uses} uses, ${d.free} free, ${d.paid} paying, ${d.tester} team, ${d.signups} new accounts`;
  }
}
