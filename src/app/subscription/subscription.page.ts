import {
  AfterViewInit,
  Component,
  computed,
  ElementRef,
  OnDestroy,
  signal,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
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
  informationCircleOutline,
} from 'ionicons/icons';
import { AuthService } from '../services/auth.service';
import { CheckoutConfig, PaddleEvent, PaddleService } from '../services/paddle.service';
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

const WHY = ['FREE_TRY_USED', 'PLAN_NEEDED', 'FREE_BUDGET', 'IP_LIMIT'];

const PAYMENT_STATUS: Record<string, string> = {
  completed: 'sub.pay.completed',
  pending: 'sub.pay.pending',
  refunded: 'sub.pay.refunded',
  partially_refunded: 'sub.pay.partially_refunded',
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
  imports: [CommonModule, RouterLink, IonContent, IonIcon, TranslatePipe],
  templateUrl: './subscription.page.html',
  styleUrls: ['./subscription.page.scss'],
})
export class SubscriptionPage implements AfterViewInit, OnDestroy {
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
      price: '$5.99',
      priceSubKey: 'sub.weekly.billing',
      ctaKey: 'sub.subscribe_now',
      icon: 'flash-outline',
      color: '#0b1f33',
      gradient: '#0b1f33',
    },
    {
      id: 'monthly',
      nameKey: 'sub.monthly.name',
      price: '$14.99',
      priceSubKey: 'sub.monthly.billing',
      ctaKey: 'sub.subscribe_now',
      icon: 'calendar-outline',
      color: '#0b1f33',
      gradient: '#0b1f33',
    },
    {
      id: 'yearly',
      nameKey: 'sub.yearly.name',
      price: '$10.83',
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

  /** What the selected paid plan gives. Same limits as the API (DAILY_LIMITS, TOUR_MONTHLY_LIMITS). */
  readonly featureKeys = computed(() => [
    ['weekly', 'monthly', 'yearly'].includes(this.selectedPlan()) ? `sub.feature.credits_${this.selectedPlan()}` : 'sub.feature.daily',
    this.selectedPlan() === 'weekly' ? 'sub.feature.tours_10' : 'sub.feature.tours_30',
    'sub.feature.all_tools',
    'sub.feature.everywhere',
  ]);

  /** Why a tool sent the person here (the server's code), said above the plans. */
  private readonly query = toSignal(this.route.queryParamMap);
  readonly why = computed(() => ((w) => (w && WHY.includes(w) ? `why.${w}` : null))(this.query()?.get('why')));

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

  /** Whether plans can be bought right now; the API decides. */
  checkout = signal<'loading' | 'on' | 'off'>('loading');
  private config: CheckoutConfig = { enabled: false };
  /** The plans on sale (all until the API says otherwise). */
  private onSale = signal<string[] | null>(null);
  /** Design credits left in a Creem plan's wallet this period; null without one. */
  credits = signal<number | null>(null);
  /** Who sells the plans, named on the page and in the payment history. */
  seller = signal<'Creem' | 'Paddle'>('Paddle');

  /** The plan cards shown: the free plan, the plans on sale, and the user's own plan. */
  get shownPlans(): PlanConfig[] {
    const sale = this.onSale();
    return sale ? this.plans.filter((p) => p.id === 'free' || sale.includes(p.id) || p.id === this.currentPlan) : this.plans;
  }

  constructor(
    public auth: AuthService,
    private http: HttpClient,
    private router: Router,
    private route: ActivatedRoute,
    private paddle: PaddleService,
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
      informationCircleOutline,
    });
  }

  ngAfterViewInit(): void {
    this.setUpCheckout();
    // Make sure renewal state is fresh (the server re-checks Paddle if needed).
    if (this.isLoggedIn) {
      this.auth.refreshUser();
      this.loadPayments();
      this.loadCredits();
    }
    // Back from Creem's checkout page: it adds checkout_id to the return address.
    const checkoutId = this.route.snapshot.queryParamMap.get('checkout_id');
    if (checkoutId?.startsWith('ch_')) {
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
      this.confirmPayment(checkoutId);
    }
    // "Manage plan" on the profile opens this page at the current plan and payments.
    if (this.route.snapshot.queryParamMap.get('view') === 'billing') {
      this.showBilling();
    }
  }

  ngOnDestroy(): void {
    this.paddle.listen(null);
  }

  private showBilling(): void {
    setTimeout(() => this.billingRef?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
  }

  get isLoggedIn(): boolean {
    return !!this.auth.token;
  }

  private get user() {
    return this.auth.currentUser;
  }

  get isSubscribed(): boolean {
    const sub = this.user?.subscription;
    return !!sub && sub !== 'free';
  }

  /** Current paid plan, if any. */
  get currentPlan(): SubscriptionPlan {
    return this.user?.subscription || 'free';
  }

  get autoRenew(): boolean {
    return !!this.user?.subscriptionAutoRenew && this.currentPlan !== 'lifetime';
  }

  get expiresAt(): Date | null {
    const d = this.user?.subscriptionExpiresAt;
    return d ? new Date(d) : null;
  }

  /** Day of the next charge. */
  get renewsAt(): Date | null {
    const d = this.user?.subscriptionRenewsAt ?? this.user?.subscriptionExpiresAt;
    return d ? new Date(d) : null;
  }

  /** The last renewal was refused; Paddle is retrying the card. */
  get pastDue(): boolean {
    return this.autoRenew && this.user?.subscriptionStatus === 'past_due';
  }

  /** Auto-renew was turned off and the paid period is still running: it can be turned back on. */
  get canResume(): boolean {
    return (
      this.isRecurring(this.currentPlan) &&
      !this.autoRenew &&
      (this.user?.subscriptionProvider === 'paddle' || this.user?.subscriptionProvider === 'creem') &&
      !!this.expiresAt &&
      this.expiresAt > new Date()
    );
  }

  /** The selected plan is the one already running: nothing to buy. */
  get selectedIsCurrent(): boolean {
    const p = this.selectedPlan();
    if (this.currentPlan === 'lifetime') return p !== 'free';
    return p === this.currentPlan && (this.autoRenew || this.canResume);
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

  private async loadCredits(): Promise<void> {
    try {
      const status = await firstValueFrom(this.http.get<{ credits?: number | null }>(`${environment.apiUrl}/subscription/status`));
      this.credits.set(typeof status?.credits === 'number' ? status.credits : null);
    } catch {
      this.credits.set(null);
    }
  }

  // ── Auto-renew ─────────────────────────────────────
  async cancelAutoRenew(): Promise<void> {
    if (!this.confirmCancel()) { this.confirmCancel.set(true); return; }
    await this.changeAutoRenew('cancel', 'sub.cancelled_ok', 'sub.cancel_error');
    this.confirmCancel.set(false);
  }

  resumeAutoRenew(): Promise<void> {
    return this.changeAutoRenew('resume', 'sub.resumed_ok', 'sub.resume_error');
  }

  private async changeAutoRenew(action: 'cancel' | 'resume', done: string, failed: string): Promise<void> {
    this.cancelling.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await firstValueFrom(this.http.post(`${environment.apiUrl}/subscription/${action}`, {}));
      await this.auth.refreshUser();
      this.notice.set(done);
    } catch (err: any) {
      this.error.set(err?.error?.message || failed);
    } finally {
      this.cancelling.set(false);
    }
  }

  // ── Checkout ──────────────────────────────────────────────
  private async setUpCheckout(): Promise<void> {
    this.paddle.listen((event) => this.onPaddleEvent(event));
    try {
      this.config = await firstValueFrom(this.http.get<CheckoutConfig>(`${environment.apiUrl}/subscription/config`));
    } catch {
      this.config = { enabled: false };
    }
    this.checkout.set(this.config?.enabled ? 'on' : 'off');
    if (this.config?.provider === 'creem') this.seller.set('Creem');
    if (this.config?.enabled && this.config.plans) {
      this.onSale.set(this.config.plans);
      if (!this.config.plans.includes(this.selectedPlan())) this.selectedPlan.set('yearly');
    }
    // Loaded now rather than on the click: payment links from Paddle's emails open by themselves.
    if (this.config?.enabled && this.config.provider !== 'creem') this.paddle.load(this.config).catch(() => {});
  }

  async buy(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      if (this.config.provider === 'creem') {
        // Creem's own checkout page; it sends the browser back here with checkout_id.
        const { checkoutUrl } = await firstValueFrom(
          this.http.post<{ checkoutUrl: string }>(`${environment.apiUrl}/subscription/checkout`, { plan: this.selectedPlan() }),
        );
        window.location.href = checkoutUrl;
        return;
      }
      await this.paddle.load(this.config); // before creating a payment that could not be shown
      const { transactionId } = await firstValueFrom(
        this.http.post<{ transactionId: string }>(`${environment.apiUrl}/subscription/checkout`, { plan: this.selectedPlan() }),
      );
      await this.paddle.open(this.config, transactionId);
    } catch (err: any) {
      this.error.set(err?.error?.message || 'sub.checkout_error');
      // Refused because the plan is already there (an earlier payment has just been found): show it.
      if (err?.status === 409) await this.refreshPlan();
    } finally {
      this.loading.set(false);
    }
  }

  private onPaddleEvent(event: PaddleEvent): void {
    if (event.name === 'checkout.completed' && event.data?.transaction_id) this.confirmPayment(event.data.transaction_id);
    else if (event.name === 'checkout.error') this.error.set('sub.checkout_error');
  }

  private async confirmPayment(transactionId: string): Promise<void> {
    this.paddle.close().catch(() => {});
    this.error.set(null);
    if (!this.isLoggedIn) {
      // A payment link opened without signing in: the API hears about it from Paddle directly.
      this.notice.set('sub.paid_signed_out');
      return;
    }
    this.loading.set(true);
    try {
      await firstValueFrom(this.http.post(`${environment.apiUrl}/subscription/confirm`, { transactionId }));
      await this.refreshPlan();
      this.notice.set('sub.paid_ok');
      this.showBilling();
    } catch (err: any) {
      this.error.set(err?.error?.message || 'sub.confirm_error');
    } finally {
      this.loading.set(false);
    }
  }

  private async refreshPlan(): Promise<void> {
    await this.auth.refreshUser();
    this.loadPayments();
    this.loadCredits();
  }
}
