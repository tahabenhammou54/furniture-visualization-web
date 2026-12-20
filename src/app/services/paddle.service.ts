import { Injectable, NgZone } from '@angular/core';
import { I18nService } from './i18n.service';
import { ThemeService } from './theme.service';

/** Answer of GET /subscription/config: the API decides whether payments are on. */
export interface CheckoutConfig {
  enabled: boolean;
  /** Who sells the plans: Paddle opens an overlay here, Creem a checkout page of its own. */
  provider?: 'paddle' | 'creem';
  /** The plans on sale (Creem sells no lifetime plan). */
  plans?: string[];
  environment?: 'production' | 'sandbox';
  clientToken?: string;
}

export interface PaddleEvent {
  name?: string; // checkout.loaded | checkout.completed | checkout.closed | checkout.error | …
  data?: { transaction_id?: string };
}

const SCRIPT = 'https://cdn.paddle.com/paddle/v2/paddle.js';

/**
 * Paddle.js, loaded once per visit. When the address carries `?_ptxn=…` (the payment links in
 * Paddle's emails), Paddle opens that checkout by itself as soon as it is loaded.
 */
@Injectable({ providedIn: 'root' })
export class PaddleService {
  private paddle: Promise<any> | null = null;
  private listener: ((event: PaddleEvent) => void) | null = null;

  constructor(private zone: NgZone, private i18n: I18nService, private theme: ThemeService) {}

  /** One listener at a time: the open plans page. */
  listen(listener: ((event: PaddleEvent) => void) | null): void {
    this.listener = listener;
  }

  load(config: CheckoutConfig): Promise<any> {
    this.paddle ??= this.loadScript()
      .then((paddle) => {
        if (config.environment === 'sandbox') paddle.Environment.set('sandbox');
        paddle.Initialize({
          token: config.clientToken,
          eventCallback: (event: PaddleEvent) => this.zone.run(() => this.listener?.(event)),
        });
        return paddle;
      })
      .catch((err) => {
        this.paddle = null; // the next click tries again
        throw err;
      });
    return this.paddle;
  }

  async open(config: CheckoutConfig, transactionId: string): Promise<void> {
    const paddle = await this.load(config);
    const lang = this.i18n.currentLang();
    paddle.Checkout.open({
      transactionId,
      settings: {
        displayMode: 'overlay',
        theme: this.theme.isDark() ? 'dark' : 'light',
        // Arabic: left out, Paddle then follows the browser's language.
        ...(lang === 'en' || lang === 'fr' ? { locale: lang } : {}),
      },
    });
  }

  async close(): Promise<void> {
    (await this.paddle)?.Checkout.close();
  }

  private loadScript(): Promise<any> {
    const w = window as any;
    if (w.Paddle) return Promise.resolve(w.Paddle);
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT;
      script.onload = () => (w.Paddle ? resolve(w.Paddle) : reject(new Error('Paddle.js is not available')));
      script.onerror = () => {
        script.remove();
        reject(new Error('Paddle.js could not be loaded'));
      };
      document.head.appendChild(script);
    });
  }
}
