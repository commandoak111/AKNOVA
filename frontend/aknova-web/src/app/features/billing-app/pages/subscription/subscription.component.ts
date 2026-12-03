import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { LucideAngularModule, Check, CreditCard } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { SubscriptionPlan, TenantSubscription } from '../../../../core/models/api.models';
import { extractApiError } from '../../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';

@Component({
  selector: 'app-subscription',
  standalone: true,
  imports: [DatePipe, LucideAngularModule, InrCurrencyPipe],
  template: `
    <div class="page-head">
      <div>
        <h1>Subscription Management</h1>
        <p>Monitor your plan limits and switch plans as your store grows.</p>
      </div>
    </div>

    @if (current()) {
      <div class="card current-card">
        <div class="curr-head">
          <div>
            <span class="badge badge-purple">{{ current()!.status }}</span>
            <h2>{{ current()!.planName }} Plan</h2>
            <p>Valid until {{ current()!.endDate | date:'dd MMM yyyy' }}</p>
          </div>
          <div class="curr-price">
            <strong>{{ current()!.monthlyPrice | inr }}</strong>
            <span>/month</span>
          </div>
        </div>

        <div class="usage-grid">
          <div class="usage-box">
            <small>Active Users</small>
            <strong>{{ current()!.currentUsers }} / {{ current()!.maxUsers }}</strong>
          </div>
          <div class="usage-box">
            <small>Active Products</small>
            <strong>{{ current()!.currentProducts }} / {{ current()!.maxProducts }}</strong>
          </div>
        </div>
      </div>
    }

    <h2 class="plans-title"><lucide-icon [img]="CreditCard" [size]="18" /> Available Plans</h2>
    <div class="plans-grid">
      @for (plan of plans(); track plan.id) {
        <div class="card plan-card" [class.active-plan]="current()?.planCode === plan.code">
          <h3>{{ plan.name }}</h3>
          <div class="plan-price">{{ plan.monthlyPrice | inr }}<span>/month</span></div>
          <p class="limits">{{ plan.maxUsers }} Users • {{ plan.maxProducts }} Products</p>
          <ul>
            @for (f of plan.features; track f) {
              <li><lucide-icon [img]="Check" [size]="14" /> {{ f }}</li>
            }
          </ul>
          @if (isOwner) {
            <button
              type="button"
              class="btn"
              [class.btn-primary]="current()?.planCode !== plan.code"
              [class.btn-outline]="current()?.planCode === plan.code"
              [disabled]="current()?.planCode === plan.code || switching()"
              (click)="switchPlan(plan.code)">
              {{ current()?.planCode === plan.code ? 'Current Plan' : 'Switch to ' + plan.name }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .page-head { margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .current-card { margin-bottom: 1.75rem; }
    .curr-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.25rem; h2 { margin: 0.45rem 0 0.2rem; } p { margin: 0; color: #64748b; font-size: 0.9rem; } }
    .curr-price { text-align: right; strong { font-size: 1.8rem; color: #1e3a8a; } span { color: #64748b; font-size: 0.85rem; } }
    .usage-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .usage-box { padding: 0.85rem 1rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; small { display: block; color: #64748b; font-size: 0.8rem; } strong { font-size: 1.2rem; color: #0f172a; } }
    .plans-title { display: flex; align-items: center; gap: 0.5rem; margin: 0 0 1rem; font-size: 1.1rem; }
    .plans-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); } @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .plan-card { display: flex; flex-direction: column; &.active-plan { border-color: #6d28d9; } h3 { margin: 0 0 0.4rem; } }
    .plan-price { font-size: 1.6rem; font-weight: 800; color: #0f172a; span { font-size: 0.82rem; font-weight: 500; color: #64748b; } }
    .limits { font-size: 0.8rem; font-weight: 600; color: #1e3a8a; margin: 0.35rem 0 0.9rem; }
    ul { list-style: none; padding: 0; margin: 0 0 1.25rem; display: flex; flex-direction: column; gap: 0.45rem; flex: 1; li { display: flex; gap: 0.4rem; font-size: 0.83rem; color: #475569; lucide-icon { color: #6d28d9; flex-shrink: 0; margin-top: 2px; } } }
  `]
})
export class SubscriptionComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly current = signal<TenantSubscription | null>(null);
  readonly plans = signal<SubscriptionPlan[]>([]);
  readonly switching = signal(false);

  readonly Check = Check;
  readonly CreditCard = CreditCard;

  get isOwner(): boolean {
    return this.auth.hasPermission('settings.edit');
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.getCurrentSubscription().subscribe((res) => this.current.set(res));
    this.api.getAvailablePlans().subscribe((res) => this.plans.set(res));
  }

  switchPlan(code: string): void {
    this.switching.set(true);
    this.api.changePlan(code).subscribe({
      next: (res) => {
        this.switching.set(false);
        this.current.set(res);
        this.toast.success('Subscription updated', `Switched to ${res.planName} plan.`);
      },
      error: (err) => {
        this.switching.set(false);
        this.toast.error('Switch failed', extractApiError(err, 'Could not change plan.'));
      }
    });
  }
}

