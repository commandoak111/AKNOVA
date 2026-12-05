import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AlertTriangle, Check, CreditCard, LucideAngularModule, Receipt } from 'lucide-angular';
import { forkJoin } from 'rxjs';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { extractApiError } from '../../../../core/utils/api-error';
import { CheckoutOrder, SubscriptionPayment, SubscriptionPlan, TenantSubscription } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { RadialGaugeComponent } from '../../../../shared/components/charts/radial-gauge.component';
import { getQuotaColors } from '../../../../shared/components/charts/chart-palette';

@Component({
  selector: 'app-subscription',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, RadialGaugeComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Subscription &amp; Billing</h1>
        <p>Monitor seat/product limits, renew or upgrade via checkout, and view payment history.</p>
      </div>
    </div>

    @if (loadError()) {
      <div class="card load-error-card" style="margin-bottom: 1rem;">
        <div>
          <strong>Could not load subscription details</strong>
          <small>The server took too long or returned an error. Please retry.</small>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
      </div>
    } @else if (loading()) {
      <div class="card current-card">
        <span class="skeleton skeleton-title" style="margin-bottom: 0.75rem;"></span>
        <span class="skeleton skeleton-line" style="width: 60%;"></span>
      </div>
    }

    @if (current()?.isExpired) {
      <div class="expired-banner" role="alert">
        <lucide-icon [img]="AlertTriangle" [size]="18" />
        <div>
          <strong>Subscription Expired</strong>
          <small>Mutating workspace actions are paused until you renew or switch your plan below.</small>
        </div>
      </div>
    }

    @if (current()) {
      <div class="card current-card">
        <div class="curr-head">
          <div>
            <span class="badge" [class.badge-purple]="!current()!.isExpired" [class.badge-danger]="current()!.isExpired">
              {{ current()!.status }}
            </span>
            <h2>{{ current()!.planName }} Plan</h2>
            <p>Valid until {{ current()!.endDate | date:'dd MMM yyyy' }}</p>
          </div>
          <div class="curr-price">
            <strong>{{ current()!.monthlyPrice | inr }}</strong>
            <span>/month</span>
          </div>
        </div>

        <div class="usage-grid">
          @let userPct = usagePct(current()!.currentUsers, current()!.maxUsers);
          @let userColors = quotaColors(userPct);
          <div class="usage-box" [class.usage-danger]="userPct >= 90" [class.usage-warn]="userPct >= 70 && userPct < 90" [class.usage-ok]="userPct < 70">
            <app-radial-gauge
              [percentage]="userPct"
              [size]="88"
              [strokeWidth]="10"
              [color]="userColors.color"
              [accentColor]="userColors.accent"
              [valueText]="current()!.currentUsers + '/' + current()!.maxUsers"
              label="Active Users Quota"
              [subText]="quotaRemaining(current()!.currentUsers, current()!.maxUsers) + ' seat(s) remaining'" />
          </div>
          @let prodPct = usagePct(current()!.currentProducts, current()!.maxProducts);
          @let prodColors = quotaColors(prodPct);
          <div class="usage-box" [class.usage-danger]="prodPct >= 90" [class.usage-warn]="prodPct >= 70 && prodPct < 90" [class.usage-ok]="prodPct < 70">
            <app-radial-gauge
              [percentage]="prodPct"
              [size]="88"
              [strokeWidth]="10"
              [color]="prodColors.color"
              [accentColor]="prodColors.accent"
              [valueText]="current()!.currentProducts + '/' + current()!.maxProducts"
              label="Active Products Quota"
              [subText]="quotaRemaining(current()!.currentProducts, current()!.maxProducts) + ' SKU slot(s) left'" />
          </div>
        </div>
      </div>
    }

    <div class="app-tabs">
      <button type="button" [class.active]="tab() === 'plans'" (click)="tab.set('plans')">
        <lucide-icon [img]="CreditCard" [size]="15" />
        <span>Plans &amp; Renewal</span>
      </button>
      <button type="button" [class.active]="tab() === 'payments'" (click)="tab.set('payments')">
        <lucide-icon [img]="Receipt" [size]="15" />
        <span>Payment History</span>
        <span class="tab-pill">{{ payments().length }}</span>
      </button>
    </div>

    @if (tab() === 'plans') {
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
              @let isCurrentValid = current()?.planCode === plan.code && !current()?.isExpired;
              <button
                type="button"
                class="btn"
                [class.btn-primary]="!isCurrentValid"
                [class.btn-outline]="isCurrentValid"
                [disabled]="isCurrentValid || switching()"
                (click)="startCheckout(plan.code)">
                {{ isCurrentValid ? 'Current Plan' : current()?.planCode === plan.code ? 'Renew ' + plan.name : 'Upgrade to ' + plan.name }}
              </button>
            }
          </div>
        }
      </div>
    } @else {
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Plan</th>
              <th>Order Ref</th>
              <th>Provider</th>
              <th class="num">Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            @for (p of payments(); track p.id) {
              <tr>
                <td>{{ (p.paidAt || p.createdAt) | date:'dd MMM yyyy, h:mm a' }}</td>
                <td><strong>{{ p.planCode }}</strong></td>
                <td><code>{{ p.providerOrderId }}</code></td>
                <td>{{ p.provider }}</td>
                <td class="num"><strong>{{ p.amount | inr:true }}</strong></td>
                <td>
                  <span class="badge" [class.badge-success]="p.status === 'Paid'" [class.badge-warning]="p.status === 'Pending'" [class.badge-danger]="p.status === 'Failed'">
                    {{ p.status }}
                  </span>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="empty-row">No subscription payments recorded yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    <app-modal [open]="!!checkoutOrder()" title="Complete Plan Checkout" maxWidth="460px" (closed)="checkoutOrder.set(null)">
      @if (checkoutOrder()) {
        <div class="checkout-box">
          <div class="checkout-row"><span>Plan</span><strong>{{ checkoutOrder()!.planName }} ({{ checkoutOrder()!.planCode }})</strong></div>
          <div class="checkout-row"><span>Total Payable</span><strong>{{ checkoutOrder()!.amount | inr:true }}</strong></div>
          <div class="checkout-row"><span>Gateway Mode</span><span>{{ checkoutOrder()!.provider }}</span></div>

          @if (checkoutOrder()!.requiresGatewayPayment) {
            <button type="button" class="btn btn-accent" [disabled]="switching()" (click)="launchRazorpayPopup()">
              Open Razorpay Checkout
            </button>
            <div class="form-group">
              <label>Gateway Payment ID *</label>
              <input type="text" class="form-control" [ngModel]="gatewayPaymentId()" (ngModelChange)="gatewayPaymentId.set($event)" placeholder="pay_..." />
            </div>
            <div class="form-group">
              <label>Gateway Signature *</label>
              <input type="text" class="form-control" [ngModel]="gatewaySignature()" (ngModelChange)="gatewaySignature.set($event)" />
            </div>
          } @else {
            <p class="sandbox-note">Razorpay live keys are not configured; confirming activates the plan immediately in sandbox billing mode and creates a payment receipt.</p>
          }
        </div>
      }
      <ng-container modal-footer>
        @if (checkoutOrder()) {
          <button type="button" class="btn btn-outline" (click)="checkoutOrder.set(null)">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="switching()" (click)="confirmPayment()">
            {{ switching() ? 'Activating...' : 'Confirm & Activate Plan' }}
          </button>
        }
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .expired-banner { display: flex; align-items: center; gap: 0.75rem; padding: 0.85rem 1rem; margin-bottom: 1rem; border-radius: 12px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; strong { display: block; font-size: 0.92rem; } small { font-size: 0.82rem; } }
    .current-card { margin-bottom: 1.25rem; }
    .curr-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.25rem; h2 { margin: 0.45rem 0 0.2rem; } p { margin: 0; color: #64748b; font-size: 0.9rem; } }
    .curr-price { text-align: right; strong { font-size: 1.8rem; color: #1e3a8a; } span { color: #64748b; font-size: 0.85rem; } }
    .usage-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .usage-box {
      padding: 0.9rem 1rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      &.usage-ok { background: linear-gradient(135deg, #ffffff 0%, #ecfdf5 100%); border-color: #a7f3d0; }
      &.usage-warn { background: linear-gradient(135deg, #ffffff 0%, #fffbeb 100%); border-color: #fde68a; }
      &.usage-danger { background: linear-gradient(135deg, #ffffff 0%, #fef2f2 100%); border-color: #fecaca; }
    }
    .plans-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); } @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .plan-card { display: flex; flex-direction: column; &.active-plan { border-color: #6d28d9; } h3 { margin: 0 0 0.4rem; } }
    .plan-price { font-size: 1.6rem; font-weight: 800; color: #0f172a; span { font-size: 0.82rem; font-weight: 500; color: #64748b; } }
    .limits { font-size: 0.8rem; font-weight: 600; color: #1e3a8a; margin: 0.35rem 0 0.9rem; }
    ul { list-style: none; padding: 0; margin: 0 0 1.25rem; display: flex; flex-direction: column; gap: 0.45rem; flex: 1; li { display: flex; gap: 0.4rem; font-size: 0.83rem; color: #475569; lucide-icon { color: #6d28d9; flex-shrink: 0; margin-top: 2px; } } }
    .checkout-box { display: flex; flex-direction: column; gap: 0.8rem; }
    .checkout-row { display: flex; justify-content: space-between; font-size: 0.9rem; padding-bottom: 0.45rem; border-bottom: 1px solid #f1f5f9; }
    .sandbox-note { margin: 0; font-size: 0.82rem; color: #475569; background: #f8fafc; padding: 0.65rem 0.8rem; border-radius: 8px; }
    .empty-row { text-align: center; padding: 1.5rem; color: #64748b; }
  `]
})
export class SubscriptionComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly tab = signal<'plans' | 'payments'>('plans');
  readonly current = signal<TenantSubscription | null>(null);
  readonly plans = signal<SubscriptionPlan[]>([]);
  readonly payments = signal<SubscriptionPayment[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly switching = signal(false);
  private razorpayScriptPromise: Promise<boolean> | null = null;

  readonly checkoutOrder = signal<CheckoutOrder | null>(null);
  readonly gatewayPaymentId = signal('');
  readonly gatewaySignature = signal('');

  readonly Check = Check;
  readonly CreditCard = CreditCard;
  readonly Receipt = Receipt;
  readonly AlertTriangle = AlertTriangle;

  get isOwner(): boolean {
    return this.auth.hasPermission('settings.edit');
  }

  usagePct(current: number, max: number): number {
    if (max <= 0) return 0;
    return Math.min(100, Math.round((current / max) * 100));
  }

  quotaRemaining(current: number, max: number): number {
    return Math.max(0, max - current);
  }

  quotaColors(pct: number): { color: string; accent: string } {
    return getQuotaColors(pct);
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    forkJoin({
      current: this.api.getCurrentSubscription(),
      plans: this.api.getAvailablePlans(),
      payments: this.api.getSubscriptionPayments()
    }).subscribe({
      next: ({ current, plans, payments }) => {
        this.current.set(current);
        this.plans.set(plans);
        this.payments.set(payments);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  startCheckout(code: string): void {
    this.switching.set(true);
    this.api.createSubscriptionCheckout(code).subscribe({
      next: (order) => {
        this.switching.set(false);
        this.gatewayPaymentId.set('');
        this.gatewaySignature.set('');
        this.checkoutOrder.set(order);
      },
      error: (err) => {
        this.switching.set(false);
        this.toast.error('Checkout failed', extractApiError(err, 'Could not start plan checkout.'));
      }
    });
  }

  private loadRazorpayScript(): Promise<boolean> {
    if (typeof window !== 'undefined' && (window as unknown as { Razorpay?: unknown }).Razorpay) {
      return Promise.resolve(true);
    }
    if (this.razorpayScriptPromise) {
      return this.razorpayScriptPromise;
    }
    this.razorpayScriptPromise = new Promise<boolean>((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      const timer = setTimeout(() => {
        this.razorpayScriptPromise = null;
        resolve(false);
      }, 15_000);
      script.onload = () => {
        clearTimeout(timer);
        resolve(true);
      };
      script.onerror = () => {
        clearTimeout(timer);
        this.razorpayScriptPromise = null;
        resolve(false);
      };
      document.body.appendChild(script);
    });
    return this.razorpayScriptPromise;
  }

  async launchRazorpayPopup(): Promise<void> {
    const order = this.checkoutOrder();
    if (!order?.gatewayKeyId) return;
    const loaded = await this.loadRazorpayScript();
    const ctor = (window as unknown as {
      Razorpay?: new (opts: Record<string, unknown>) => { open(): void };
    }).Razorpay;
    if (!loaded || !ctor) {
      this.toast.error('Checkout unavailable', 'Could not load Razorpay SDK. Enter Payment ID & Signature manually if paid externally.');
      return;
    }
    const rzp = new ctor({
      key: order.gatewayKeyId,
      amount: Math.round(order.amount * 100),
      currency: order.currency,
      name: 'AKNOVA Billing',
      description: `${order.planName} Plan`,
      order_id: order.orderId,
      handler: (resp: { razorpay_payment_id: string; razorpay_signature: string }) => {
        this.gatewayPaymentId.set(resp.razorpay_payment_id);
        this.gatewaySignature.set(resp.razorpay_signature);
        this.confirmPayment();
      }
    });
    rzp.open();
  }

  confirmPayment(): void {
    const order = this.checkoutOrder();
    if (!order) return;
    this.switching.set(true);
    this.api.verifySubscriptionPayment({
      orderId: order.orderId,
      paymentId: this.gatewayPaymentId().trim() || undefined,
      signature: this.gatewaySignature().trim() || undefined
    }).subscribe({
      next: (res) => {
        this.switching.set(false);
        this.checkoutOrder.set(null);
        this.current.set(res);
        this.auth.refreshProfile().subscribe({ error: () => {} });
        this.api.getSubscriptionPayments().subscribe((list) => this.payments.set(list));
        this.toast.success('Subscription active', `Switched to ${res.planName} plan.`);
      },
      error: (err) => {
        this.switching.set(false);
        this.toast.error('Activation failed', extractApiError(err, 'Could not verify subscription payment.'));
      }
    });
  }
}
