import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { IonContent } from '@ionic/angular/standalone';
import { AdminDesign, AdminService, AdminUserDetail, count, featureName, kindName, money, time } from './admin.service';
import { JobsTableComponent } from './jobs-table.component';

/** One account: its plan, everything it used, its pictures and its tours. */
@Component({
  selector: 'app-admin-user',
  standalone: true,
  imports: [DatePipe, RouterLink, IonContent, JobsTableComponent],
  templateUrl: './admin-user.page.html',
  styleUrls: ['./admin.scss'],
})
export class AdminUserPage {
  private readonly api = inject(AdminService);
  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  readonly money = money; readonly time = time; readonly count = count; readonly featureName = featureName; readonly kindName = kindName;

  readonly data = signal<AdminUserDetail | null>(null);
  readonly error = signal('');
  readonly designs = signal<AdminDesign[]>([]);
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly designsError = signal(false);
  readonly round = signal(0);

  ionViewWillEnter() {
    this.refresh();
  }

  async refresh() {
    this.round.update((n) => n + 1);
    this.go(this.page());
    try {
      this.data.set(await firstValueFrom(this.api.user(this.id)));
      this.error.set('');
    } catch (e: any) {
      this.error.set(e?.status === 404 ? 'This account does not exist any more.' : 'This account could not be loaded.');
    }
  }

  async go(page: number) {
    try {
      const r = await firstValueFrom(this.api.designs(this.id, page));
      this.designs.set(r.designs);
      this.page.set(r.page);
      this.pages.set(Math.max(1, r.pages));
      this.designsError.set(false);
    } catch {
      this.designsError.set(true);
    }
  }
}
