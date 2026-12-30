import { Component, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { I18nService } from '../../services/i18n.service';
import { TranslatePipe } from '../../pipes/translate.pipe';

/** Where the button in the confirmation email leads. Needs no sign-in: the email may be opened on another device. */
@Component({
  selector: 'app-confirm-email',
  standalone: true,
  imports: [IonContent, IonSpinner, RouterLink, TranslatePipe],
  template: `
    <ion-content [fullscreen]="true" class="ion-no-padding">
      <div class="min-h-screen flex flex-col items-center justify-center gap-5 px-6 text-center">
        <img src="assets/icon/icon.png" class="w-16 h-16 rounded-2xl" alt="HomeSketch AI logo">
        @if (state() === 'busy') {
          <ion-spinner name="crescent" class="text-primary w-8 h-8"></ion-spinner>
        } @else {
          <h1 class="text-2xl font-bold text-[#0b1f33] dark:text-cream">{{ 'verify.title' | t }}</h1>
          <p class="max-w-sm text-[#57697a] dark:text-cream/60">{{ state() === 'done' ? ('verify.link_done' | t) : error() }}</p>
          <a routerLink="/tabs/home" class="bg-primary text-white rounded-2xl px-8 py-3.5 font-semibold text-sm">{{ 'verify.continue' | t }}</a>
        }
      </div>
    </ion-content>
  `,
})
export class ConfirmEmailPage implements OnInit {
  readonly state = signal<'busy' | 'done' | 'failed'>('busy');
  readonly error = signal('');

  constructor(private route: ActivatedRoute, private auth: AuthService, private i18n: I18nService) {}

  async ngOnInit(): Promise<void> {
    this.auth.verifyOpen.set(false);
    try {
      await firstValueFrom(this.auth.confirmEmailLink(this.route.snapshot.queryParamMap.get('t') ?? ''));
      this.state.set('done');
      if (this.auth.token) await this.auth.refreshUser();
    } catch (e: any) {
      const msg = e?.error?.message;
      this.error.set(typeof msg === 'string' ? msg : this.i18n.t('verify.failed'));
      this.state.set('failed');
    }
  }
}
