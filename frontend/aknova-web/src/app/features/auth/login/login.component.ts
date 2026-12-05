import { Component, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideAngularModule, Layers, LogIn, AlertTriangle, ArrowLeft, Sparkles, KeyRound } from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { extractApiError } from '../../../core/utils/api-error';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, RouterLink, LucideAngularModule],
  template: `
    <div class="auth-page">
      <div class="auth-container">
        <a routerLink="/" class="back-link">
          <lucide-icon [img]="ArrowLeft" [size]="15" />
          <span>Back to {{ brand.name }} Website</span>
        </a>

        <div class="card auth-card">
          <div class="auth-header">
            <div class="brand-mark">
              <lucide-icon [img]="forgotMode() ? KeyRound : Layers" [size]="20" />
            </div>
            <h1>{{ forgotMode() ? 'Reset Password' : 'Sign In to ' + brand.name }}</h1>
            <p>{{ forgotMode() ? 'Recover your account using an email reset code.' : 'Access your retail billing workspace or platform admin portal.' }}</p>
          </div>

          @if (!forgotMode()) {
            <form [formGroup]="form" (ngSubmit)="onSubmit()" novalidate>
              <div class="form-group">
                <label for="login-email">Email Address</label>
                <input id="login-email" type="email" autocomplete="email" class="form-control" formControlName="email" placeholder="owner@yourshop.in" />
              </div>

              <div class="form-group">
                <div class="label-row">
                  <label for="login-password">Password</label>
                  <button type="button" class="forgot-link" (click)="openForgot()">Forgot password?</button>
                </div>
                <input id="login-password" type="password" autocomplete="current-password" class="form-control" formControlName="password" placeholder="Enter your password" />
              </div>

              @if (errorMsg()) {
                <div class="error-box">
                  <lucide-icon [img]="AlertTriangle" [size]="16" />
                  <span>{{ errorMsg() }}</span>
                </div>
              }

              <button type="submit" class="btn btn-primary btn-lg submit-btn" [disabled]="loading() || demoLoading()">
                <lucide-icon [img]="LogIn" [size]="17" />
                <span>{{ loading() ? 'Signing in...' : 'Sign In' }}</span>
              </button>
            </form>

            <div class="demo-box">
              <div class="demo-info">
                <strong>Interactive Live Store Demo</strong>
                <small>Instant 1-click access to Kaveri Fresh Mart (sample products, GST bills &amp; AI).</small>
              </div>
              <button type="button" class="btn btn-accent demo-btn" [disabled]="loading() || demoLoading()" (click)="tryDemo()">
                <lucide-icon [img]="Sparkles" [size]="15" />
                <span>{{ demoLoading() ? 'Opening Demo...' : 'Launch Live Demo' }}</span>
              </button>
            </div>
          } @else {
            <form (ngSubmit)="resetStep() === 'request' ? sendResetCode() : confirmReset()" novalidate>
              @if (resetStep() === 'request') {
                <div class="form-group">
                  <label for="reset-email">Account Email Address</label>
                  <input id="reset-email" name="resetEmail" type="email" autocomplete="email" class="form-control" [(ngModel)]="resetEmail" placeholder="owner@yourshop.in" />
                </div>
              } @else {
                @if (devResetCode()) {
                  <div class="dev-code-box">
                    <span>Development Reset Code:</span>
                    <strong>{{ devResetCode() }}</strong>
                  </div>
                }
                <div class="form-group">
                  <label for="reset-code">Reset Code *</label>
                  <input id="reset-code" name="resetCode" type="text" autocomplete="one-time-code" class="form-control" [(ngModel)]="resetCode" placeholder="8-character code" />
                </div>
                <div class="form-group">
                  <label for="reset-new-pw">New Password *</label>
                  <input id="reset-new-pw" name="resetNewPassword" type="password" autocomplete="new-password" class="form-control" [(ngModel)]="resetNewPassword" placeholder="Minimum 8 characters" />
                </div>
              }

              @if (errorMsg()) {
                <div class="error-box" role="alert">
                  <lucide-icon [img]="AlertTriangle" [size]="16" />
                  <span>{{ errorMsg() }}</span>
                </div>
              }

              <div class="reset-actions">
                <button type="submit" class="btn btn-primary btn-lg submit-btn" [disabled]="resetBusy()">
                  @if (resetStep() === 'request') {
                    {{ resetBusy() ? 'Sending...' : 'Send Reset Code' }}
                  } @else {
                    {{ resetBusy() ? 'Updating...' : 'Reset Password & Sign In' }}
                  }
                </button>
                <button type="button" class="btn btn-outline submit-btn" (click)="closeForgot()">Back to Sign In</button>
              </div>
            </form>
          }

          <div class="auth-footer">
            <span>New retail shop?</span>
            <a routerLink="/auth/register">Register your business</a>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .auth-page {
      min-height: calc(100 * var(--app-vh));
      background: #f8fafc;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
    }

    .auth-container {
      width: 100%;
      max-width: 440px;
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.86rem;
      font-weight: 500;
      color: #475569;
      margin-bottom: 1rem;

      &:hover { color: #0f172a; }
    }

    .auth-card {
      padding: 2rem;
    }

    .auth-header {
      text-align: center;
      margin-bottom: 1.75rem;

      .brand-mark {
        width: 44px;
        height: 44px;
        margin: 0 auto 0.9rem;
        border-radius: 12px;
        background: #1e3a8a;
        color: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      h1 {
        margin: 0 0 0.35rem;
        font-size: 1.45rem;
        color: #0f172a;
      }

      p {
        margin: 0;
        font-size: 0.9rem;
        color: #64748b;
      }
    }

    .error-box {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.7rem 0.85rem;
      border-radius: 10px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #b91c1c;
      font-size: 0.85rem;
      margin-bottom: 1rem;
    }

    .submit-btn { width: 100%; }
    .label-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem; label { margin-bottom: 0; } }
    .forgot-link { background: transparent; border: none; padding: 0; color: #2563eb; font-size: 0.8rem; font-weight: 600; cursor: pointer; &:hover { text-decoration: underline; } }
    .reset-actions { display: flex; flex-direction: column; gap: 0.6rem; }
    .dev-code-box { display: flex; justify-content: space-between; align-items: center; padding: 0.6rem 0.8rem; border-radius: 10px; background: #eff6ff; border: 1px solid #bfdbfe; color: #1e3a8a; font-size: 0.82rem; margin-bottom: 0.9rem; strong { font-family: monospace; font-size: 0.95rem; letter-spacing: 0.08em; } }

    .auth-footer {
      margin-top: 1.5rem;
      padding-top: 1.25rem;
      border-top: 1px solid #e2e8f0;
      text-align: center;
      font-size: 0.9rem;
      color: #64748b;
      display: flex;
      justify-content: center;
      gap: 0.4rem;

      a {
        color: #6d28d9;
        font-weight: 600;
      }
    }

    .demo-box {
      margin-top: 1.15rem;
      padding: 0.9rem 1rem;
      border-radius: 12px;
      border: 1px solid #ddd6fe;
      background: linear-gradient(135deg, #f5f3ff 0%, #eff6ff 100%);
      display: flex;
      flex-direction: column;
      gap: 0.65rem;

      .demo-info {
        strong { display: block; font-size: 0.88rem; color: #0f172a; }
        small { display: block; font-size: 0.78rem; color: #475569; margin-top: 0.1rem; }
      }

      .demo-btn {
        width: 100%;
      }
    }
  `]
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  readonly brand = environment.brand;
  readonly Layers = Layers;
  readonly LogIn = LogIn;
  readonly AlertTriangle = AlertTriangle;
  readonly ArrowLeft = ArrowLeft;
  readonly Sparkles = Sparkles;
  readonly KeyRound = KeyRound;

  readonly loading = signal(false);
  readonly demoLoading = signal(false);
  readonly errorMsg = signal('');

  readonly forgotMode = signal(false);
  readonly resetStep = signal<'request' | 'confirm'>('request');
  readonly resetBusy = signal(false);
  readonly devResetCode = signal<string | null>(null);
  resetEmail = '';
  resetCode = '';
  resetNewPassword = '';

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]]
  });

  openForgot(): void {
    this.errorMsg.set('');
    this.resetEmail = this.form.controls.email.value || '';
    this.resetCode = '';
    this.resetNewPassword = '';
    this.devResetCode.set(null);
    this.resetStep.set('request');
    this.forgotMode.set(true);
  }

  closeForgot(): void {
    this.errorMsg.set('');
    this.forgotMode.set(false);
  }

  sendResetCode(): void {
    const email = this.resetEmail.trim();
    if (!email) {
      this.errorMsg.set('Please enter your account email address.');
      return;
    }
    this.resetBusy.set(true);
    this.errorMsg.set('');
    this.auth.forgotPassword(email).subscribe({
      next: (res) => {
        this.resetBusy.set(false);
        this.devResetCode.set(res.devResetCode || null);
        if (res.devResetCode) {
          this.resetCode = res.devResetCode;
        }
        this.resetStep.set('confirm');
        this.toast.info('Reset code sent', res.message);
      },
      error: (err) => {
        this.resetBusy.set(false);
        this.errorMsg.set(extractApiError(err, 'Could not request password reset.'));
      }
    });
  }

  confirmReset(): void {
    if (!this.resetCode.trim() || this.resetNewPassword.length < 8) {
      this.errorMsg.set('Enter your reset code and a new password (min 8 characters).');
      return;
    }
    this.resetBusy.set(true);
    this.errorMsg.set('');
    this.auth.resetPassword(this.resetEmail.trim(), this.resetCode.trim(), this.resetNewPassword).subscribe({
      next: (res) => {
        this.resetBusy.set(false);
        this.toast.success('Password updated', `Signed in as ${res.user.fullName}`);
        this.router.navigate([res.user.roles.includes('SuperAdmin') ? '/admin' : '/app']);
      },
      error: (err) => {
        this.resetBusy.set(false);
        this.errorMsg.set(extractApiError(err, 'Invalid or expired reset code.'));
      }
    });
  }

  tryDemo(): void {
    if (this.loading() || this.demoLoading()) return;
    this.demoLoading.set(true);
    this.errorMsg.set('');

    this.auth.demoLogin().subscribe({
      next: (res) => {
        this.demoLoading.set(false);
        this.toast.success(`Live Demo Ready (${res.user.businessName || 'AKNOVA'})`);
        this.router.navigate(['/app/dashboard']);
      },
      error: (err) => {
        this.demoLoading.set(false);
        this.errorMsg.set(extractApiError(err, 'Could not start demo session.'));
      }
    });
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMsg.set('Please enter a valid email and password.');
      return;
    }

    this.loading.set(true);
    this.errorMsg.set('');
    const { email, password } = this.form.getRawValue();

    this.auth.login(email, password).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.toast.success(`Welcome back, ${res.user.fullName}`);
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
        if (returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//')) {
          this.router.navigateByUrl(returnUrl);
          return;
        }
        if (res.user.roles.includes('SuperAdmin')) {
          this.router.navigate(['/admin']);
        } else {
          this.router.navigate(['/app']);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(extractApiError(err, 'Invalid credentials or API unavailable.'));
      }
    });
  }
}

