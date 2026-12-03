import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthResponse, RegisterBusinessPayload, UserProfile, UserRole } from '../models/api.models';
import { ToastService } from './toast.service';

const TOKEN_KEY = 'aknova_access_token';
const USER_KEY = 'aknova_user_profile';

const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  Manager: ['pos.view', 'pos.edit', 'invoices.view', 'invoices.edit', 'customers.view', 'customers.edit', 'products.view', 'products.edit', 'inventory.view', 'inventory.edit', 'purchases.view', 'purchases.edit', 'expenses.view', 'expenses.edit', 'register.view', 'register.edit', 'reports.view', 'users.view', 'settings.view'],
  Cashier: ['pos.view', 'pos.edit', 'invoices.view', 'customers.view', 'customers.edit', 'products.view', 'inventory.view', 'expenses.view', 'expenses.edit', 'register.view', 'register.edit', 'settings.view'],
  InventoryClerk: ['products.view', 'products.edit', 'inventory.view', 'inventory.edit', 'purchases.view', 'purchases.edit', 'settings.view'],
  Accountant: ['invoices.view', 'products.view', 'inventory.view', 'purchases.view', 'purchases.edit', 'expenses.view', 'register.view', 'reports.view', 'settings.view']
};

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly apiUrl = `${environment.apiUrl}/auth`;

  private readonly _token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  private readonly _user = signal<UserProfile | null>(this.readStoredUser());

  readonly token = this._token.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => Boolean(this._token() && this._user()));
  readonly isSuperAdmin = computed(() => this._user()?.roles.includes('SuperAdmin') ?? false);
  readonly primaryRole = computed(() => this._user()?.roles[0] ?? null);

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/login`, { email, password })
      .pipe(tap((res) => this.setSession(res)));
  }

  demoLogin(): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/demo-login`, {})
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
      .post<AuthResponse>(`${this.apiUrl}/register-business`, payload)
      .pipe(tap((res) => this.setSession(res)));
  }

  changeOwnPassword(currentPassword: string, newPassword: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/change-password`, { currentPassword, newPassword })
      .pipe(tap((res) => this.setSession(res)));
  }

  setOwnCounterPin(pin: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/set-pin`, { pin });
  }

  quickSwitchCounter(userId: string, pin: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/quick-switch`, { userId, pin })
      .pipe(tap((res) => this.setSession(res)));
  }

  forgotPassword(email: string): Observable<{ message: string; devResetCode?: string | null }> {
    return this.http.post<{ message: string; devResetCode?: string | null }>(`${this.apiUrl}/forgot-password`, { email });
  }

  resetPassword(email: string, resetCode: string, newPassword: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/reset-password`, { email, resetCode, newPassword })
      .pipe(tap((res) => this.setSession(res)));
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
    if (user.roles.includes('BusinessOwner') || user.roles.includes('SuperAdmin')) return true;
    if (user.permissions) {
      return user.permissions.includes(permissionKey);
    }
    return DEFAULT_ROLE_PERMISSIONS[user.roles[0] ?? 'Cashier']?.includes(permissionKey) ?? false;
  }

  logout(redirectToLogin = true): void {
    this._token.set(null);
    this._user.set(null);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    if (redirectToLogin) {
      this.router.navigate(['/auth/login']);
    }
  }

  private setSession(res: AuthResponse): void {
    this._token.set(res.accessToken);
    this._user.set(res.user);
    localStorage.setItem(TOKEN_KEY, res.accessToken);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
  }

  private readStoredUser(): UserProfile | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as UserProfile;
    } catch {
      return null;
    }
  }
}

