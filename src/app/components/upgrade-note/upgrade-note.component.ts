import { Component, Input } from '@angular/core';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { flashOutline, lockClosedOutline } from 'ionicons/icons';
import { AuthService } from '../../services/auth.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { FreeFeature } from '../../models/user.model';
import { CAN_UPGRADE } from '../../home-tour/platform';

/**
 * Tells a free account, inside a tool, where it stands: this uses its one free try, or the try is used and a plan
 * is needed. Nothing for paid plans and test accounts. Without `feature` it speaks for the whole studio.
 */
@Component({
  selector: 'app-upgrade-note',
  standalone: true,
  imports: [IonIcon, TranslatePipe],
  template: `
    @if (state(); as s) {
      <aside class="un" [class.un--used]="s === 'used'" role="note">
        <ion-icon [name]="s === 'used' ? 'lock-closed-outline' : 'flash-outline'" aria-hidden="true"></ion-icon>
        <div class="un__text">
          <strong>{{ 'un.' + (s === 'open' && !feature ? 'studio' : s) + '_t' | t }}</strong>
          <span>{{ 'un.' + (s === 'open' && !feature ? 'studio' : s) | t }}</span>
        </div>
        @if (canUpgrade) {
          <button type="button" class="un__go" (click)="auth.openPlans()">{{ (s === 'used' ? 'un.upgrade' : 'un.plans') | t }}</button>
        }
      </aside>
    }
  `,
  styles: [`
    :host { display: block; }
    .un {
      display: flex; align-items: center; gap: 12px; padding: 12px 14px; margin: 14px 0; text-align: start;
      background: var(--hs-panel); border: 1px solid var(--hs-line-2); border-radius: var(--hs-r); color: var(--hs-ink-1);
    }
    .un > ion-icon { flex: none; font-size: 18px; color: var(--hs-flare); }
    .un--used { border-color: var(--hs-flare); background: color-mix(in srgb, var(--hs-flare) 7%, var(--hs-panel)); }
    .un__text { flex: 1; min-width: 0; font-size: 12.5px; line-height: 1.5; }
    .un__text strong { display: block; font-size: 13.5px; font-weight: 650; letter-spacing: -0.01em; }
    .un__text span { color: var(--hs-ink-2); }
    .un__go {
      flex: none; min-height: 40px; padding: 0 14px; border-radius: var(--hs-r); font-size: 13px; font-weight: 600;
      color: var(--hs-ink-1); background: transparent; box-shadow: inset 0 0 0 1px var(--hs-line-2);
    }
    .un--used .un__go { color: #fff; background: var(--hs-flare-ink); box-shadow: none; }
    .un__go:hover { background: var(--hs-ink-1); color: var(--hs-cloth); }
    @media (max-width: 520px) { .un { flex-wrap: wrap; } .un__text { flex-basis: calc(100% - 32px); } .un__go { width: 100%; } }
  `],
})
export class UpgradeNoteComponent {
  @Input() feature?: FreeFeature;
  readonly canUpgrade = CAN_UPGRADE;

  constructor(readonly auth: AuthService) {
    addIcons({ flashOutline, lockClosedOutline });
  }

  state(): 'guest' | 'open' | 'used' | null {
    if (!this.auth.token) return 'guest';
    if (!this.auth.freeTries()) return null;
    if (this.auth.tryOpen()) return 'open';
    return !this.feature || this.auth.tryUsed(this.feature) ? 'used' : 'open';
  }
}
