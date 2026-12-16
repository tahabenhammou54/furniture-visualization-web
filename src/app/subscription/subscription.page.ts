import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  signal,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  checkmarkCircleOutline,
  checkmarkOutline,
  closeOutline,
  flashOutline,
  infiniteOutline,
  starOutline,
  calendarOutline,
  lockClosedOutline,
  personOutline,
  alertCircleOutline,
  refreshOutline,
} from 'ionicons/icons';
import { AuthService } from '../services/auth.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { environment } from '../../environments/environment';

export type SubscriptionPlan = 'free' | 'weekly' | 'monthly' | 'yearly' | 'lifetime';

/** One line of the payment history, as the API returns it. */
export interface PaymentRecord {
  id: string;
  date: string;
  amount: string;
  currency: string;
  plan: SubscriptionPlan | null;
  status: string;
}

const PAYMENT_STATUS: Record<string, string> = {
  completed: 'sub.pay.completed',
  pending: 'sub.pay.pending',
  refunded: 'sub.pay.refunded',
  partially_refunded: 'sub.pay.partially_refunded',
  declined: 'sub.pay.failed',
  denied: 'sub.pay.failed',
  failed: 'sub.pay.failed',
};

export interface PlanConfig {
  id: SubscriptionPlan;
  nameKey: string;
  price: string;
  priceSubKey: string;
  priceSub2Key?: string;
  ctaKey: string;
  badge?: string;
  savings?: string;
  popular?: boolean;
  icon: string;
  color: string;
  gradient: string;
}

@Component({
  selector: 'app-subscription',
  standalone: true,
  imports: [CommonModule, IonContent, IonIcon, TranslatePipe],
  templateUrl: './subscription.page.html',
  styleUrls: ['./subscription.page.scss'],
})
export class SubscriptionPage implements AfterViewInit, OnDestroy {
  @ViewChild('paypalContainer') paypalContainerRef!: ElementRef<HTMLDivElement>;
  @ViewChild('billing') billingRef?: ElementRef<HTMLDivElement>;

  readonly plans: PlanConfig[] = [
    {
      id: 'free',
      nameKey: 'sub.free.name',
      price: '$0',
      priceSubKey: 'sub.free.billing',
      ctaKey: 'sub.free.cta',
      icon: 'flash-outline',
      color: '#0b1f33',
      gradient: '#0b1f33',
    },
    {
      id: 'weekly',
      nameKey: 'sub.weekly.name',
      price: '$4.99',
      priceSubKey: 'sub.weekly.billing',
      ctaKey: 'sub.subscribe_now',
      icon: 'flash-outline',
      color: '#0b1f33',
      gradient: '#0b1f33',
    },
    {
      id: 'monthly',
      nameKey: 'sub.monthly.name',
      price: '$0.47',
      priceSubKey: 'sub.monthly.billing',
      ctaKey: 'sub.subscribe_now',
      icon: 'calendar-outline',
      color: '#0b1f33',
      gradient: '#0b1f33',
    },
    {
      id: 'yearly',
      nameKey: 'sub.yearly.name',
      price: '$3.50',
      priceSubKey: 'sub.yearly.billing',
      priceSub2Key: 'sub.yearly.billing2',
      ctaKey: 'sub.subscribe_now',
      badge: 'sub.most_popular',
      savings: 'sub.yearly.savings',
      popular: true,
      icon: 'star-outline',
      color: '#e8480c',
      gradient: '#e8480c',
    },
    {
      id: 'lifetime',
      nameKey: 'sub.lifetime.name',
      price: '$139.99',
      priceSubKey: 'sub.lifetime.billing',
      ctaKey: 'sub.buy_now',
      icon: 'infinite-outline',
      color: '#0b1f33',
      gradient: '#0b1f33',
    },
  ];

  readonly featureKeys = [
    'sub.feature.unlimited_gen',
    'sub.feature.unlimited_app',
    'sub.feature.style_transfer',
    'sub.feature.all_features',
    'sub.feature.faster',
    'sub.feature.no_watermark',
    'sub.feature.priority',
  ];

  selectedPlan = signal<SubscriptionPlan>('yearly');
  loading = signal(false);
  error = signal<string | null>(null);
  notice = signal<string | null>(null);
  cancelling = signal(false);
  confirmCancel = signal(false);

  /** Payment history: null until the first answer. */
  payments = signal<PaymentRecord[] | null>(null);
  paymentsLoading = signal(false);
  paymentsError = signal(false);

  private paypalButtons: any = null;
  private renderToken = 0;

  constructor(
    public auth: AuthService,
    private http: HttpClient,
    private router: Router,
    private route: ActivatedRoute,
    private ngZone: NgZone,
  ) {
    addIcons({
      checkmarkCircleOutline,
      checkmarkOutline,
      closeOutline,
      flashOutline,
      infiniteOutline,
      starOutline,
      calendarOutline,
      lockClosedOutline,
      personOutline,
      alertCircleOutline,
      refreshOutline,
    });
  }

  ngAfterViewInit(): void {
    this.renderPayPalButtons();
    // Make sure renewal state is fresh (the server re-checks PayPal if needed).
    if (this.isLoggedIn) {
      this.auth.refreshUser();
      this.loadPayments();
    }
    // "Manage plan" on the profile opens this page at the current plan and payments.
    if (this.route.snapshot.queryParamMap.get('view') === 'billing') {
      setTimeout(() => this.billingRef?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
    }
  }

  ngOnDestroy(): void {
    this.destroyPayPalButtons();
  }

  get isLoggedIn(): boolean {
    return !!this.auth.token;
  }

  private get user(): any {
    return this.auth.currentUser as any;
  }

  get isSubscribed(): boolean {
    const sub = this.user?.subscription;
    return !!sub && sub !== 'free';
  }

  /** Current paid plan, if any. */
  get currentPlan(): SubscriptionPlan {
    return (this.user?.subscription as SubscriptionPlan) || 'free';
  }

  get autoRenew(): boolean {
    return !!this.user?.subscriptionAutoRenew && this.currentPlan !== 'lifetime';
  }

  get expiresAt(): Date | null {
    const d = this.user?.subscriptionExpiresAt;
    return d ? new Date(d) : null;
  }

  /** The selected plan is the one already running: nothing to buy. */
  get selectedIsCurrent(): boolean {
    const p = this.selectedPlan();
    if (this.currentPlan === 'lifetime') return p !== 'free';
    return p === this.currentPlan && this.autoRenew;
  }

  isRecurring(plan: SubscriptionPlan): boolean {
    return plan === 'weekly' || plan === 'monthly' || plan === 'yearly';
  }

  navigateToLogin(): void {
    this.router.navigate(['/auth/login'], {
      queryParams: { returnUrl: '/tabs/subscription' },
    });
  }

  select(plan: SubscriptionPlan): void {
    this.selectedPlan.set(plan);
    this.error.set(null);
    this.notice.set(null);
    this.renderPayPalButtons();
  }

  close(): void {
    const nav = this.router.lastSuccessfulNavigation;
    const from = (nav?.extras?.state as any)?.from;
    if (from) {
      this.router.navigateByUrl(from);
    } else {
      this.router.navigate(['/tabs/home']);
    }
  }

  // Called for the free plan only
  continueWithFree(): void {
    this.close();
  }

  // ── Payment history ───────────────────────────────────────
  async loadPayments(): Promise<void> {
    this.paymentsLoading.set(true);
    this.paymentsError.set(false);
    try {
      const res = await firstValueFrom(
        this.http.get<{ payments: PaymentRecord[] }>(`${environment.apiUrl}/subscription/payments`),
      );
      this.payments.set(res?.payments ?? []);
    } catch {
      this.paymentsError.set(true);
    } finally {
      this.paymentsLoading.set(false);
    }
  }

  /** Shown to anyone with a paid plan or at least one past payment. */
  get showPayments(): boolean {
    return this.isLoggedIn && (this.isSubscribed || !!this.payments()?.length);
  }

  paymentPlanKey(plan: SubscriptionPlan | null): string {
    return plan ? `sub.${plan}.name` : 'sub.your_plan';
  }

  paymentStatusKey(status: string): string {
    return PAYMENT_STATUS[status] ?? status;
  }

  // ── Cancel auto-renew ─────────────────────────────────────
  async cancelAutoRenew(): Promise<void> {
    if (!this.confirmCancel()) { this.confirmCancel.set(true); return; }
    this.cancelling.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.http.post(`${environment.apiUrl}/subscription/cancel`, {}));
      await this.auth.refreshUser();
      this.notice.set('sub.cancelled_ok');
      this.renderPayPalButtons();
    } catch (err: any) {
      this.error.set(err?.error?.message || 'Could not cancel. Please try again.');
    } finally {
      this.cancelling.set(false);
      this.confirmCancel.set(false);
    }
  }

  // ── PayPal ────────────────────────────────────────────────
  /** Recurring plans and one-time payments need the SDK loaded with different
   *  options, so each gets its own namespace (window.paypalSub / window.paypalOnce). */
  private loadPayPal(kind: 'sub' | 'once'): Promise<any> {
    const ns = kind === 'sub' ? 'paypalSub' : 'paypalOnce';
    const w = window as any;
    if (w[ns]) return Promise.resolve(w[ns]);
    const id = `paypal-sdk-${kind}`;
    return new Promise((resolve, reject) => {
      let script = document.getElementById(id) as HTMLScriptElement | null;
      const done = () => (w[ns] ? resolve(w[ns]) : reject(new Error('PayPal SDK not available')));
      if (script) {
        script.addEventListener('load', done, { once: true });
        script.addEventListener('error', () => reject(new Error('Failed to load PayPal SDK')), { once: true });
        return;
      }
      const params = kind === 'sub'
        ? 'vault=true&intent=subscription'
        : 'currency=USD&intent=capture&enable-funding=card';
      script = document.createElement('script');
      script.id = id;
      script.src = `https://www.paypal.com/sdk/js?client-id=${environment.paypalClientId}&components=buttons&${params}`;
      script.setAttribute('data-namespace', ns);
      script.onload = done;
      script.onerror = () => reject(new Error('Failed to load PayPal SDK'));
      document.head.appendChild(script);
    });
  }

  private destroyPayPalButtons(): void {
    if (this.paypalButtons) {
      try {
        this.paypalButtons.close();
      } catch (_) {}
      this.paypalButtons = null;
    }
    const el = this.paypalContainerRef?.nativeElement;
    if (el) el.innerHTML = '';
  }

  private async renderPayPalButtons(): Promise<void> {
    const plan = this.selectedPlan();
    const token = ++this.renderToken; // ignore renders overtaken by a newer selection
    this.destroyPayPalButtons();
    if (plan === 'free' || !this.isLoggedIn || this.selectedIsCurrent) return;

    const recurring = this.isRecurring(plan);
    let paypal: any;
    try {
      paypal = await this.loadPayPal(recurring ? 'sub' : 'once');
    } catch {
      if (token === this.renderToken) this.ngZone.run(() => this.error.set('Could not load PayPal. Check your connection and try again.'));
      return;
    }
    const el = this.paypalContainerRef?.nativeElement;
    if (token !== this.renderToken || !el) return;

    const onError = (err: any) => this.ngZone.run(() => {
      console.error('PayPal error:', err);
      this.error.set(err?.error?.message || err?.message || 'Payment failed. Please try again.');
    });

    const common = {
      style: { layout: 'vertical', color: 'gold', shape: 'rect', label: recurring ? 'subscribe' : 'pay', height: 48 },
      onError,
      onCancel: () => this.ngZone.run(() => this.error.set(null)),
    };

    const finish = async (call: () => Promise<unknown>) => {
      this.ngZone.run(async () => {
        this.loading.set(true);
        this.error.set(null);
        try {
          await call();
          await this.auth.refreshUser();
          this.router.navigate(['/tabs/home'], { replaceUrl: true });
        } catch (err: any) {
          this.error.set(err?.error?.message || 'Payment failed. Please try again.');
        } finally {
          this.loading.set(false);
        }
      });
    };

    this.paypalButtons = recurring
      ? paypal.Buttons({
          ...common,
          createSubscription: () =>
            firstValueFrom(
              this.http.post<{ subscriptionId: string }>(`${environment.apiUrl}/subscription/create-subscription`, { plan }),
            ).then((res) => res.subscriptionId),
          onApprove: (data: { subscriptionID: string }) =>
            finish(() =>
              firstValueFrom(this.http.post(`${environment.apiUrl}/subscription/activate-subscription`, { subscriptionId: data.subscriptionID })),
            ),
        })
      : paypal.Buttons({
          ...common,
          createOrder: () =>
            firstValueFrom(
              this.http.post<{ orderId: string }>(`${environment.apiUrl}/subscription/create-order`, { plan }),
            ).then((res) => res.orderId),
          onApprove: (data: { orderID: string }) =>
            finish(() =>
              firstValueFrom(this.http.post(`${environment.apiUrl}/subscription/capture-order`, { orderId: data.orderID, plan })),
            ),
        });

    if (this.paypalButtons.isEligible()) {
      this.paypalButtons.render(el);
    }
  }
}
