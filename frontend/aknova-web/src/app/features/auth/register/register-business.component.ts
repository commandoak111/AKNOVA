import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideAngularModule, Layers, Building2, AlertTriangle, ArrowLeft, PackagePlus } from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { BillingApiService } from '../../../core/services/billing-api.service';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { StarterPack } from '../../../core/models/api.models';
import { extractApiError } from '../../../core/utils/api-error';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-register-business',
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
            <h1>Create Your Business Workspace</h1>
            <p>Start your 14-day free billing &amp; inventory trial with isolated tenant storage.</p>
          </div>

          <form [formGroup]="form" (ngSubmit)="onSubmit()" novalidate>
            <div class="grid-2">
              <div class="form-group">
                <label>Business / Shop Name *</label>
                <input type="text" class="form-control" formControlName="businessName" placeholder="e.g. Kaveri Fresh Mart" />
              </div>
              <div class="form-group">
                <label>Owner Full Name *</label>
                <input type="text" class="form-control" formControlName="ownerName" placeholder="e.g. Ramesh Nair" />
              </div>
            </div>

            <div class="grid-2">
              <div class="form-group">
                <label>Email Address *</label>
                <input type="email" class="form-control" formControlName="email" placeholder="owner@shop.in" />
              </div>
              <div class="form-group">
                <label>Phone Number *</label>
                <input type="tel" class="form-control" formControlName="phone" placeholder="+91 98765 43210" />
              </div>
            </div>

            <div class="grid-2">
              <div class="form-group">
                <label>City *</label>
                <input type="text" class="form-control" formControlName="city" placeholder="Bengaluru" />
              </div>
              <div class="form-group">
                <label>State *</label>
                <input type="text" class="form-control" formControlName="state" placeholder="Karnataka" />
              </div>
            </div>

            <div class="grid-2">
              <div class="form-group">
                <label>Starting Plan</label>
                <select class="form-control" formControlName="planCode">
                  @for (plan of plans(); track plan.code) {
                    <option [value]="plan.code">{{ plan.name }} (₹{{ plan.monthlyPrice }}/mo)</option>
                  }
                </select>
              </div>
              <div class="form-group">
                <label>Password (min 8 chars) *</label>
                <input type="password" class="form-control" formControlName="password" placeholder="Create strong password" />
              </div>
            </div>

            <div class="gst-toggle">
              <label class="checkbox-label">
                <input type="checkbox" formControlName="isGstRegistered" />
                <span>My business is GST registered</span>
              </label>

              @if (form.controls.isGstRegistered.value) {
                <div class="form-group gstin-field">
                  <label>GSTIN *</label>
                  <input type="text" class="form-control" formControlName="gstin" placeholder="e.g. 29ABCDE1234F1Z5" />
                </div>
              }
            </div>

            <div class="form-group">
              <label>Quick-Start Catalog Pack (Optional)</label>
              <select class="form-control" formControlName="starterPackCode">
                <option value="">Empty Catalog (Add products later)</option>
                @for (pack of starterPacks(); track pack.code) {
                  <option [value]="pack.code">{{ pack.name }} — {{ pack.itemCount }} ready SKUs ({{ pack.industry }})</option>
                }
              </select>
            </div>

            @if (errorMsg()) {
              <div class="error-box">
                <lucide-icon [img]="AlertTriangle" [size]="16" />
                <span>{{ errorMsg() }}</span>
              </div>
            }

            <button type="submit" class="btn btn-primary btn-lg submit-btn" [disabled]="loading()">
              <lucide-icon [img]="Building2" [size]="17" />
              <span>{{ loading() ? 'Creating Workspace...' : 'Register & Open Billing App' }}</span>
            </button>
          </form>

          <div class="auth-footer">
            <span>Already registered?</span>
            <a routerLink="/auth/login">Sign in here</a>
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
      padding: 2rem 1.25rem;
    }

    .auth-container {
      width: 100%;
      max-width: 660px;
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

    .auth-card { padding: 2rem; }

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

      h1 { margin: 0 0 0.35rem; font-size: 1.45rem; color: #0f172a; }
      p { margin: 0; font-size: 0.9rem; color: #64748b; }
    }

    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.9rem;

      @media (max-width: 640px) { grid-template-columns: 1fr; }
    }

    .gst-toggle {
      padding: 0.9rem 1rem;
      border-radius: 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      margin-bottom: 1rem;
    }

    .checkbox-label {
      display: flex;
      align-items: center;
      gap: 0.55rem;
      font-size: 0.9rem;
      font-weight: 600;
      color: #0f172a;
      cursor: pointer;
    }

    .gstin-field {
      margin-top: 0.75rem;
      margin-bottom: 0;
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

      a { color: #6d28d9; font-weight: 600; }
    }
  `]
})
export class RegisterBusinessComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly billingApi = inject(BillingApiService);
  private readonly siteConfig = inject(SiteConfigService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly brand = environment.brand;
  readonly plans = this.siteConfig.billingPlans;
  readonly Layers = Layers;
  readonly Building2 = Building2;
  readonly AlertTriangle = AlertTriangle;
  readonly ArrowLeft = ArrowLeft;
  readonly PackagePlus = PackagePlus;

  readonly starterPacks = signal<StarterPack[]>([]);
  readonly loading = signal(false);
  readonly errorMsg = signal('');

  readonly form = this.fb.nonNullable.group({
    businessName: ['', [Validators.required, Validators.minLength(2)]],
    ownerName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.minLength(8)]],
    city: ['', [Validators.required]],
    state: ['', [Validators.required]],
    planCode: ['STARTER'],
    starterPackCode: ['KIRANA'],
    password: ['', [Validators.required, Validators.minLength(8)]],
    isGstRegistered: [false],
    gstin: ['']
  });

  ngOnInit(): void {
    this.billingApi.getStarterPacks().subscribe({
      next: (packs) => this.starterPacks.set(packs),
      error: () => this.starterPacks.set([])
    });
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMsg.set('Please complete all required business fields (password min 8 characters).');
      return;
    }

    const raw = this.form.getRawValue();
    if (raw.isGstRegistered && !raw.gstin.trim()) {
      this.errorMsg.set('Please enter your GSTIN or uncheck GST registration.');
      return;
    }

    this.loading.set(true);
    this.errorMsg.set('');

    this.auth
      .registerBusiness({
        businessName: raw.businessName.trim(),
        ownerName: raw.ownerName.trim(),
        email: raw.email.trim(),
        phone: raw.phone.trim(),
        city: raw.city.trim(),
        state: raw.state.trim(),
        password: raw.password,
        isGstRegistered: raw.isGstRegistered,
        gstin: raw.isGstRegistered ? raw.gstin.trim() : undefined,
        planCode: raw.planCode,
        starterPackCode: raw.starterPackCode || undefined
      })
      .subscribe({
        next: () => {
          this.loading.set(false);
          this.toast.success('Workspace created!', 'Welcome to AKNOVA Cloud Billing.');
          this.router.navigate(['/app']);
        },
        error: (err) => {
          this.loading.set(false);
          this.errorMsg.set(extractApiError(err, 'Registration failed. Ensure the API and database are running.'));
        }
      });
  }
}

