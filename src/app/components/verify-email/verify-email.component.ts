import { Component, HostListener, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonIcon, IonSpinner } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { closeOutline, mailOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { I18nService } from '../../services/i18n.service';
import { ToastService } from '../../services/toast.service';
import { TranslatePipe } from '../../pipes/translate.pipe';

/** Seconds before another email can be asked for (the server waits as long). */
const RESEND_SECONDS = 45;

/**
 * Asks a new account for the code sent to its email address: free tries need a confirmed one. Opens by itself after
 * signing up, and again when a tool is refused for want of it. It lies over the page, so nothing chosen there is lost.
 */
@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [FormsModule, IonIcon, IonSpinner, TranslatePipe],
  templateUrl: './verify-email.component.html',
})
export class VerifyEmailComponent implements OnDestroy {
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  readonly code = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly wait = signal(0);
  readonly ready = computed(() => /^\d{6}$/.test(this.code()));
  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    addIcons({ closeOutline, mailOutline });
    effect(() => {
      if (!this.auth.verifyOpen()) return;
      untracked(() => { this.code.set(''); this.error.set(''); void this.send(false); });
    });
  }

  ngOnDestroy(): void { clearInterval(this.timer); }

  /** The button in the email was pressed in another window: close when coming back. */
  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  async onReturn(): Promise<void> {
    if (!this.auth.verifyOpen() || document.hidden || this.busy()) return;
    await this.auth.refreshUser();
    if (this.auth.verifyOpen() && !this.auth.emailPending()) this.done();
  }

  type(value: string): void {
    // digits of other scripts (Arabic keyboards) count too
    const digits = value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 15)).replace(/\D/g, '').slice(0, 6);
    this.code.set(digits);
    this.error.set('');
    if (digits.length === 6) void this.confirm();
  }

  /** Sends a code; the server answers `sent: false` when one went out a moment ago (at sign-up). */
  async send(asked = true): Promise<void> {
    if (this.wait() > 0 && asked) return;
    try {
      const r = await firstValueFrom(this.auth.sendEmailCode());
      if (r.verified) { await this.auth.refreshUser(); return this.done(); }
      if (asked && r.sent) this.toast.success(this.i18n.t('verify.sent'));
      this.countDown();
    } catch (e: any) {
      this.error.set(this.words(e));
    }
  }

  async confirm(): Promise<void> {
    if (!this.ready() || this.busy()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.auth.confirmEmail(this.code()));
      await this.auth.refreshUser();
      this.done();
    } catch (e: any) {
      this.error.set(this.words(e));
      this.code.set('');
    } finally {
      this.busy.set(false);
    }
  }

  close(): void { this.auth.verifyOpen.set(false); }

  private done(): void {
    this.close();
    this.toast.success(this.i18n.t('verify.done'));
  }

  private words(e: any): string {
    const msg = e?.error?.message;
    return typeof msg === 'string' ? msg : this.i18n.t('verify.failed');
  }

  private countDown(): void {
    clearInterval(this.timer);
    this.wait.set(RESEND_SECONDS);
    this.timer = setInterval(() => {
      this.wait.update((s) => s - 1);
      if (this.wait() <= 0) clearInterval(this.timer);
    }, 1000);
  }
}
