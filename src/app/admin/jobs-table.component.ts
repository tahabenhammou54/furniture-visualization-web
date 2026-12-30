import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AdminJob, AdminService, FEATURE_LIST, featureName, money, reasonText, time } from './admin.service';

/** Uses of the AI one by one, with the time, the models and the cost of each: of everyone, or of one account. */
@Component({
  selector: 'app-jobs-table',
  standalone: true,
  imports: [DatePipe, RouterLink],
  styleUrls: ['./admin.scss'],
  template: `
    <div class="ad-filters">
      <select aria-label="Tool" [value]="feature()" (change)="feature.set($any($event.target).value); go(1)">
        <option value="">Every tool</option>@for (f of features; track f.id) { <option [value]="f.id">{{ f.name }}</option> }
      </select>
      <select aria-label="Result" [value]="status()" (change)="status.set($any($event.target).value); go(1)">
        <option value="">Every result</option><option value="done">Done</option><option value="failed">Failed</option><option value="refused">Refused</option><option value="running">Running</option>
      </select>
    </div>
    @if (error()) { <p class="ad-error" role="alert">The uses could not be loaded.</p> }
    <div class="ad-scroll" [class.ad-old]="busy()"><table>
      <thead><tr><th>When</th>@if (!user()) { <th>Account</th> }<th>Tool</th><th>Result</th><th class="n">Time</th><th>Models, with the time of each</th><th class="n">Cost</th></tr></thead>
      <tbody>
        @for (j of jobs(); track j.id) {
          <tr>
            <td class="nw">{{ j.at | date: 'd MMM, HH:mm' }}</td>
            @if (!user()) { <td>@if (j.user; as u) { <a [routerLink]="['/tabs/admin/user', u.id]">{{ u.email }}</a> } @else { – }</td> }
            <td>{{ name(j.feature) }}@if (j.photos) { <small>{{ j.photos }} photos</small> }</td>
            <td><span class="st st--{{ j.status }}">{{ j.status }}</span>@if (j.reason) { <small>{{ why(j.reason) }}</small> }</td>
            <td class="n nw">{{ time(j.ms) }}</td>
            <td>@for (m of j.models; track m.model) { <span class="mod"><code>{{ m.model }}</code> {{ time(m.ms) }}{{ m.calls > 1 ? ', ' + m.calls + ' calls' : '' }}{{ m.errors ? ', ' + m.errors + ' failed' : '' }}</span> } @empty { – }</td>
            <td class="n">{{ j.cost ? money(j.cost) : '–' }}</td>
          </tr>
        } @empty { <tr><td [attr.colspan]="user() ? 6 : 7" class="ad-none">{{ busy() ? 'Loading…' : 'Nothing yet. Uses are written down from the moment this version is live.' }}</td></tr> }
      </tbody>
    </table></div>
    @if (pages() > 1) {
      <div class="ad-pages"><button type="button" class="ad-btn" [disabled]="page() <= 1" (click)="go(page() - 1)">Back</button><span>{{ page() }} of {{ pages() }}</span><button type="button" class="ad-btn" [disabled]="page() >= pages()" (click)="go(page() + 1)">Next</button></div>
    }
  `,
})
export class JobsTableComponent {
  private readonly api = inject(AdminService);
  /** One account only. */
  readonly user = input<string>();
  /** Reloads whenever it changes; nothing is loaded while it is 0. */
  readonly round = input(0);

  readonly features = FEATURE_LIST;
  readonly name = featureName; readonly why = reasonText; readonly time = time; readonly money = money;
  readonly feature = signal('');
  readonly status = signal('');
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly jobs = signal<AdminJob[]>([]);
  readonly busy = signal(false);
  readonly error = signal(false);
  private readonly ready = computed(() => this.round() > 0);
  private asked = 0;

  constructor() {
    effect(() => { this.round(); this.user(); if (this.ready()) untracked(() => this.load()); });
  }

  go(page: number) {
    this.page.set(page);
    this.load();
  }

  private async load() {
    const no = ++this.asked;
    this.busy.set(true);
    try {
      const r = await firstValueFrom(this.api.jobs({ user: this.user(), feature: this.feature(), status: this.status(), page: this.page() }));
      if (no !== this.asked) return;
      this.jobs.set(r.jobs);
      this.pages.set(Math.max(1, r.pages));
      this.error.set(false);
    } catch {
      if (no === this.asked) this.error.set(true);
    } finally {
      if (no === this.asked) this.busy.set(false);
    }
  }
}
