import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideAngularModule, Layers, LogIn, AlertTriangle, ArrowLeft, Sparkles } from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { extractApiError } from '../../../core/utils/api-error';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, LucideAngularModule],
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
              <lucide-icon [img]="Layers" [size]="20" />
            </div>
            <h1>Sign In to {{ brand.name }}</h1>
            <p>Access your retail billing workspace or platform admin portal.</p>
          </div>

          <form [formGroup]="form" (ngSubmit)="onSubmit()" novalidate>
            <div class="form-group">
              <label for="login-email">Email Address</label>
              <input id="login-email" type="email" class="form-control" formControlName="email" placeholder="owner@yourshop.in" />
            </div>

            <div class="form-group">
              <label for="login-password">Password</label>
              <input id="login-password" type="password" class="form-control" formControlName="password" placeholder="Enter your password" />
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
  private readonly toast = inject(ToastService);

  readonly brand = environment.brand;
  readonly Layers = Layers;
  readonly LogIn = LogIn;
  readonly AlertTriangle = AlertTriangle;
  readonly ArrowLeft = ArrowLeft;
  readonly Sparkles = Sparkles;

  readonly loading = signal(false);
  readonly demoLoading = signal(false);
  readonly errorMsg = signal('');

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]]
  });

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

