import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, of, shareReplay, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthResponse, RegisterBusinessPayload, UserProfile, UserRole } from '../models/api.models';
import { ToastService } from './toast.service';

const LEGACY_TOKEN_KEY = 'aknova_access_token';
const LEGACY_REFRESH_KEY = 'aknova_refresh_token';
const USER_KEY = 'aknova_user_profile';
const SESSION_HINT_KEY = 'aknova_has_session';

const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  Manager: ['pos.view', 'pos.edit', 'invoices.view', 'invoices.edit', 'customers.view', 'customers.edit', 'products.view', 'products.edit', 'inventory.view', 'inventory.edit', 'purchases.view', 'purchases.edit', 'expenses.view', 'expenses.edit', 'register.view', 'register.edit', 'reports.view', 'users.view', 'settings.view'],
  Cashier: ['pos.view', 'pos.edit', 'invoices.view', 'customers.view', 'customers.edit', 'products.view', 'inventory.view', 'expenses.view', 'expenses.edit', 'register.view', 'register.edit', 'settings.view'],
  InventoryClerk: ['products.view', 'products.edit', 'inventory.view', 'inventory.edit', 'purchases.view', 'purchases.edit', 'settings.view'],
  Accountant: ['invoices.view', 'products.view', 'inventory.view', 'purchases.view', 'purchases.edit', 'expenses.view', 'register.view', 'reports.view', 'settings.view']
};

function parseJwtExpiryMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly apiUrl = `${environment.apiUrl}/auth`;

  // Access token is kept strictly in memory; refresh token is managed by HttpOnly cookie.
  private readonly _token = signal<string | null>(null);
  private readonly _user = signal<UserProfile | null>(this.readStoredUser());
  private refreshInFlight$: Observable<AuthResponse> | null = null;

  constructor() {
    // Purge legacy localStorage token keys from earlier versions on startup
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(LEGACY_REFRESH_KEY);
  }

  readonly token = this._token.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => Boolean(this._token() && this._user() && !this.isTokenExpired()));
  readonly isSuperAdmin = computed(() => this._user()?.roles.includes('SuperAdmin') ?? false);
  readonly primaryRole = computed(() => this._user()?.roles[0] ?? null);

  hasSessionHint(): boolean {
    return localStorage.getItem(SESSION_HINT_KEY) === '1';
  }

  isTokenExpired(bufferSeconds = 15): boolean {
    const tok = this._token();
    if (!tok) return true;
    const expMs = parseJwtExpiryMs(tok);
    if (expMs === null) return false;
    return Date.now() + bufferSeconds * 1000 >= expMs;
  }

  restoreSession(): Observable<boolean> {
    if (this.isAuthenticated()) {
      return of(true);
    }
    if (!this.hasSessionHint()) {
      return of(false);
    }
    return this.refreshSession().pipe(
      map(() => true),
      catchError(() => {
        this.clearLocalSession();
        return of(false);
      })
    );
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/login`, { email, password }, { withCredentials: true })
      .pipe(tap((res) => this.setSession(res)));
  }

  demoLogin(): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/demo-login`, {}, { withCredentials: true })
      .pipe(tap((res) => this.setSession(res)));
  }

  /**
   * Authenticates as the public demo business and navigates into the workspace.
   */
  launchDemo(busy?: { set(v: boolean): void }, redirectTo = '/app/dashboard'): void {
    busy?.set(true);
    this.demoLogin().subscribe({
      next: () => {
        busy?.set(false);
        this.router.navigate([redirectTo]);
      },
      error: () => {
        busy?.set(false);
        this.toast.error('Demo unavailable', 'Could not reach the billing server. Please try again.');
      }
    });
  }

  registerBusiness(payload: RegisterBusinessPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/register-business`, payload, { withCredentials: true })
      .pipe(tap((res) => this.setSession(res)));
  }

  changeOwnPassword(currentPassword: string, newPassword: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/change-password`, { currentPassword, newPassword }, { withCredentials: true })
      .pipe(tap((res) => this.setSession(res)));
  }

  setOwnCounterPin(pin: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/set-pin`, { pin });
  }

  quickSwitchCounter(userId: string, pin: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/quick-switch`, { userId, pin }, { withCredentials: true })
      .pipe(tap((res) => this.setSession(res)));
  }

  forgotPassword(email: string): Observable<{ message: string; devResetCode?: string | null }> {
    return this.http.post<{ message: string; devResetCode?: string | null }>(`${this.apiUrl}/forgot-password`, { email });
  }

  resetPassword(email: string, resetCode: string, newPassword: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/reset-password`, { email, resetCode, newPassword }, { withCredentials: true })
      .pipe(tap((res) => this.setSession(res)));
  }

  refreshSession(): Observable<AuthResponse> {
    if (this.refreshInFlight$) {
      return this.refreshInFlight$;
    }

    this.refreshInFlight$ = this.http
      .post<AuthResponse>(`${this.apiUrl}/refresh`, {}, { withCredentials: true })
      .pipe(
        tap((res) => this.setSession(res)),
        catchError((err) => {
          this.clearLocalSession();
          return throwError(() => err);
        }),
        finalize(() => {
          this.refreshInFlight$ = null;
        }),
        shareReplay(1)
      );
    return this.refreshInFlight$;
  }

  resendVerification(): Observable<{ message: string; devVerificationCode?: string | null }> {
    return this.http.post<{ message: string; devVerificationCode?: string | null }>(`${this.apiUrl}/resend-verification`, {});
  }

  verifyEmail(code: string): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${this.apiUrl}/verify-email`, { code }).pipe(
      tap((user) => {
        this._user.set(user);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
      })
    );
  }

  refreshProfile(): Observable<UserProfile> {
    return this.http.get<UserProfile>(`${this.apiUrl}/me`).pipe(
      tap((user) => {
        this._user.set(user);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
      })
    );
  }

  hasAnyRole(roles: UserRole[]): boolean {
    const userRoles = this._user()?.roles ?? [];
    return roles.some((r) => userRoles.includes(r));
  }

  hasPermission(permissionKey: string): boolean {
    const user = this._user();
    if (!user) return false;
    if (user.roles.includes('SuperAdmin')) return true;
    if (user.permissions) {
      return user.permissions.includes(permissionKey);
    }
    if (user.roles.includes('BusinessOwner')) return true;
    return DEFAULT_ROLE_PERMISSIONS[user.roles[0] ?? 'Cashier']?.includes(permissionKey) ?? false;
  }

  hasFeature(moduleKey: string): boolean {
    const disabled = this._user()?.disabledModules;
    return !disabled || !disabled.includes(moduleKey);
  }

  logout(redirectToLogin = true): void {
    const hadSession = Boolean(this._token() || this._user() || this.hasSessionHint());
    if (!hadSession) {
      if (redirectToLogin) {
        this.router.navigate(['/auth/login']);
      }
      return;
    }

    this.clearLocalSession();
    this.http.post(`${this.apiUrl}/logout`, {}, { withCredentials: true }).subscribe({ error: () => {} });

    if (redirectToLogin) {
      this.router.navigate(['/auth/login']);
    }
  }

  private setSession(res: AuthResponse): void {
    this._token.set(res.accessToken);
    this._user.set(res.user);
    localStorage.setItem(SESSION_HINT_KEY, '1');
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
  }

  private clearLocalSession(): void {
    this._token.set(null);
    this._user.set(null);
    localStorage.removeItem(SESSION_HINT_KEY);
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(LEGACY_REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem('aknova_active_branch_id');
  }

  private readStoredUser(): UserProfile | null {
    if (!this.hasSessionHint()) return null;
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as UserProfile;
    } catch {
      return null;
    }
  }
}
