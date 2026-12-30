import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { StorageService } from './storage.service';
import { AuthResponse } from '../models/api-response.model';
import { AuthCredentials, FreeFeature, RegisterDto, User } from '../models/user.model';

const TOKEN_KEY = 'auth_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly apiUrl = environment.apiUrl;
  private _token: string | null = null;
  private _currentUser$ = new BehaviorSubject<User | null>(null);

  currentUser$ = this._currentUser$.asObservable();
  readonly credits = signal<number | null>(null);
  private readonly user = signal<User | null>(null);

  /** The team's admin section is open to this account (the server checks every request again). */
  readonly isAdmin = computed(() => this.user()?.admin === true);

  readonly isPro = computed(() => (this.user()?.subscription || 'free') !== 'free');

  /**
   * A free account may try one AI tool, once, ever: the uses left of each feature (GET /auth/me). null for accounts
   * that are not held by this (a plan, a test account) and while nobody is signed in.
   */
  readonly freeTries = computed(() => this.user()?.freeTries ?? null);
  /** The one free try is still there, for any tool. */
  readonly tryOpen = computed(() => ((t) => !!t && t.replace > 0 && t.cleanup > 0)(this.freeTries()));

  /** A free account that cannot use this feature any more: its try is used, or went to another tool. */
  tryUsed(feature: FreeFeature): boolean {
    const tries = this.freeTries();
    return !!tries && !(tries[feature] > 0);
  }

  /** Free tries wait until the email address is confirmed. */
  readonly emailPending = computed(() => this.user()?.emailVerified === false && !!this.freeTries());
  /** The window that asks for the code (VerifyEmailComponent). */
  readonly verifyOpen = signal(false);
  /** The account it opened for by itself: once is enough. */
  private askedFor?: string;

  isAuthenticated$ = this._currentUser$.asObservable().pipe(
    // map to boolean — consumers can use !!user
  );

  constructor(
    private http: HttpClient,
    private router: Router,
    private storage: StorageService
  ) {}

  get token(): string | null {
    return this._token;
  }

  get currentUser(): User | null {
    return this._currentUser$.value;
  }

  async initialize(): Promise<void> {
    const token = await this.storage.get(TOKEN_KEY);
    if (token) {
      this._token = token;
      // Optionally fetch profile here; keep lightweight for startup
      try {
        const user = await this.http
          .get<User>(`${this.apiUrl}/auth/me`)
          .toPromise();
        if (user) this.setUser(user);
      } catch {
        // Token expired or invalid — clear it
        await this.clearSession();
      }
    }
  }

  login(credentials: AuthCredentials): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/auth/login`, credentials)
      .pipe(tap((res) => this.handleAuthResponse(res)));
  }

  register(dto: RegisterDto): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/auth/register`, dto)
      .pipe(tap((res) => this.handleAuthResponse(res)));
  }

  async refreshUser(): Promise<void> {
    try {
      const user = await this.http
        .get<User>(`${this.apiUrl}/auth/me`)
        .toPromise();
      if (user) this.setUser(user);
    } catch {
      // Non-critical — ignore
    }
  }

  sendEmailCode(): Observable<{ sent: boolean; verified: boolean }> {
    return this.http.post<{ sent: boolean; verified: boolean }>(`${this.apiUrl}/auth/email-code`, {});
  }

  confirmEmail(code: string): Observable<{ verified: boolean }> {
    return this.http.post<{ verified: boolean }>(`${this.apiUrl}/auth/confirm-email`, { code });
  }

  /** The button in the email carries the code itself. */
  confirmEmailLink(t: string): Observable<{ verified: boolean }> {
    return this.http.post<{ verified: boolean }>(`${this.apiUrl}/auth/confirm-email-link`, { t });
  }

  forgotPassword(email: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/users/forgot-password`, { email });
  }

  verifyPin(email: string, pin: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/users/verify-pin`, { email, pin });
  }

  resetPasswordWithPin(email: string, pin: string, password: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/auth/reset-password`, { email, pin, password });
  }

  /** Redirect the browser to the API's Google OAuth endpoint */
  loginWithGoogle(): void {
    window.location.href = `${this.apiUrl}/auth/google`;
  }

  /** Open Google OAuth in a popup; calls onSuccess() after token is stored */
  loginWithGooglePopup(onSuccess: () => void): void {
    const url = `${this.apiUrl}/auth/google`;
    const w = 500, h = 620;
    const left = window.screenX + (window.outerWidth - w) / 2;
    const top = window.screenY + (window.outerHeight - h) / 2;
    window.open(url, 'google-oauth', `width=${w},height=${h},top=${top},left=${left}`);

    const handler = async (event: StorageEvent) => {
      if (event.key !== 'google_auth_token' || !event.newValue) return;
      window.removeEventListener('storage', handler);
      localStorage.removeItem('google_auth_token');
      await this.handleGoogleToken(event.newValue);
      onSuccess();
    };
    window.addEventListener('storage', handler);
  }

  /** Called by the google-success page after the OAuth redirect */
  async handleGoogleToken(token: string): Promise<void> {
    this._token = token;
    await this.storage.set(TOKEN_KEY, token);
    try {
      const user = await this.http
        .get<User>(`${this.apiUrl}/auth/me`)
        .toPromise();
      if (user) this.setUser(user);
    } catch {
      // Non-critical
    }
  }

  /** The plans page. `why` is the server's reason for sending someone there. */
  openPlans(why?: string): void {
    this.router.navigate(['/tabs/subscription'], { queryParams: why ? { why } : {} });
  }

  logout(): void {
    this.clearSession().then(() => {
      this.router.navigate(['/auth/login'], { replaceUrl: true });
    });
  }

  private async handleAuthResponse(res: AuthResponse): Promise<void> {
    this._token = res.accessToken;
    await this.storage.set(TOKEN_KEY, res.accessToken);
    // Fetch user profile after auth
    try {
      const user = await this.http
        .get<User>(`${this.apiUrl}/auth/me`)
        .toPromise();
      if (user) this.setUser(user);
    } catch {
      // Profile fetch failed — not critical
    }
  }

  private setUser(user: User | null): void {
    this._currentUser$.next(user);
    this.credits.set(user?.credits ?? null);
    this.user.set(user);
    if (user && this.emailPending() && this.askedFor !== user._id) {
      this.askedFor = user._id;
      this.verifyOpen.set(true);
    }
    if (!user) this.verifyOpen.set(false);
  }

  private async clearSession(): Promise<void> {
    this._token = null;
    this.setUser(null);
    await this.storage.remove(TOKEN_KEY);
  }
}
