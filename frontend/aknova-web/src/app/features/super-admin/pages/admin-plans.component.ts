import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, CirclePlus, CreditCard, Pencil, SlidersHorizontal } from 'lucide-angular';
import { forkJoin } from 'rxjs';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminFeatureModule, AdminSubscription, SubscriptionPlan } from '../../../core/models/api.models';
import { extractApiError } from '../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';

const CORE_POS_MODULES = new Set(['pos', 'invoices', 'customers', 'products', 'inventory', 'register', 'settings']);

@Component({
  selector: 'app-admin-plans',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Subscription Plans &amp; Active Subscriptions</h1>
        <p>Configure SaaS plan limits, selectable app features per tier, and manage client subscriptions.</p>
      </div>
      <button type="button" class="btn btn-primary btn-icon" appTooltip="Create New Subscription Plan" (click)="openCreatePlan()">
        <lucide-icon [img]="CirclePlus" [size]="18" />
      </button>
    </div>

    @if (loadError()) {
      <div class="card load-error-card" style="margin-bottom: 1rem;">
        <div>
          <strong>Could not load plans and subscriptions</strong>
          <small>The server took too long or returned an error. Please retry.</small>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
      </div>
    }

    <div class="plans-grid">
      @for (plan of plans(); track plan.id) {
        <div class="card plan-card">
          <div class="plan-top">
            <div>
              <strong>{{ plan.name }}</strong>
              <small>{{ plan.code }}</small>
            </div>
            <span class="badge" [class.badge-success]="plan.isActive" [class.badge-neutral]="!plan.isActive">
              {{ plan.isActive ? 'Active' : 'Disabled' }}
            </span>
          </div>
          <div class="price">{{ plan.monthlyPrice | inr }}<span>/mo</span></div>
          <p class="limits">{{ plan.maxUsers }} Users • {{ plan.maxProducts }} Products</p>
          <div class="module-summary">
            <span class="badge" [class.badge-navy]="(plan.disabledModules?.length ?? 0) === 0" [class.badge-purple]="(plan.disabledModules?.length ?? 0) > 0">
              {{ enabledModulesLabel(plan) }}
            </span>
            @if ((plan.disabledModules?.length ?? 0) > 0) {
              <small class="restricted-hint">Off: {{ formatDisabledNames(plan.disabledModules!) }}</small>
            }
          </div>
          <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Plan & Features" (click)="openEditPlan(plan)">
            <lucide-icon [img]="Pencil" [size]="15" />
          </button>
        </div>
      }
    </div>

    <h2 class="sub-heading">Tenant Subscriptions</h2>
    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Business</th>
            <th>Plan</th>
            <th>Price</th>
            <th>Status</th>
            <th>Start Date</th>
            <th>End Date</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          @for (sub of subscriptions(); track sub.id) {
            <tr>
              <td><strong>{{ sub.businessName }}</strong></td>
              <td><span class="badge badge-purple">{{ sub.planName }}</span></td>
              <td>{{ sub.monthlyPrice | inr }}/mo</td>
              <td>
                <span class="badge" [class.badge-success]="sub.status === 'Active'" [class.badge-navy]="sub.status === 'Trial'" [class.badge-neutral]="sub.status === 'Expired' || sub.status === 'Cancelled'">
                  {{ sub.status }}
                </span>
              </td>
              <td>{{ sub.startDate | date:'dd MMM yyyy' }}</td>
              <td>{{ sub.endDate | date:'dd MMM yyyy' }}</td>
              <td>
                <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Client Subscription" (click)="openEditSubscription(sub)">
                  <lucide-icon [img]="CreditCard" [size]="15" />
                </button>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty-row">No subscriptions found.</td></tr>
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="modalOpen()" [title]="editingId() ? 'Edit Plan & Enabled Features' : 'Create Plan'" maxWidth="780px" (closed)="modalOpen.set(false)">
      <form id="adminPlanForm" [formGroup]="form" (ngSubmit)="savePlan()">
        <div class="grid-2">
          <div class="form-group"><label>Code *</label><input type="text" class="form-control" formControlName="code" /></div>
          <div class="form-group"><label>Name *</label><input type="text" class="form-control" formControlName="name" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>Monthly Price (₹)</label><input type="number" class="form-control" formControlName="monthlyPrice" /></div>
          <div class="form-group"><label>Max Users</label><input type="number" class="form-control" formControlName="maxUsers" /></div>
          <div class="form-group"><label>Max Products</label><input type="number" class="form-control" formControlName="maxProducts" /></div>
        </div>

        <div class="features-panel">
          <div class="features-head">
            <div>
              <strong><lucide-icon [img]="SlidersHorizontal" [size]="15" /> Enabled App Modules &amp; Features ({{ enabledDraftCount() }} / {{ featureModules().length }})</strong>
              <small>Unchecked features are automatically hidden &amp; blocked on API routes for all tenants on this plan.</small>
            </div>
            <div class="preset-btns">
              <button type="button" class="btn btn-outline btn-xs" (click)="enableAllPlanModules()">Enable All</button>
              <button type="button" class="btn btn-outline btn-xs" (click)="setCorePosPreset()">Core POS Only</button>
            </div>
          </div>
          <div class="modules-grid">
            @for (mod of featureModules(); track mod.key) {
              <label class="mod-tile" [class.off]="isPlanModuleDisabled(mod.key)">
                <input
                  type="checkbox"
                  [checked]="!isPlanModuleDisabled(mod.key)"
                  (change)="togglePlanModule(mod.key, $any($event.target).checked)" />
                <div>
                  <strong>{{ mod.label }}</strong>
                  <small>{{ mod.description }}</small>
                </div>
              </label>
            }
          </div>
        </div>

        <div class="form-group">
          <label>Marketing Bullet Points (one per line, shown on pricing page)</label>
          <textarea rows="3" class="form-control" formControlName="featuresText"></textarea>
        </div>
        <div class="form-group">
          <label class="check-row"><input type="checkbox" formControlName="isActive" /> Active Plan</label>
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="modalOpen.set(false)">Cancel</button>
        <button type="submit" form="adminPlanForm" class="btn btn-primary" [disabled]="saving()">{{ saving() ? 'Saving...' : 'Save Plan' }}</button>
      </ng-container>
    </app-modal>

    <app-modal [open]="subModalOpen()" [title]="editingSub() ? 'Manage Subscription — ' + editingSub()!.businessName : 'Manage Subscription'" maxWidth="540px" (closed)="subModalOpen.set(false)">
      <div class="sub-edit-form">
        <div class="grid-2">
          <div class="form-group">
            <label>Assigned Plan</label>
            <select class="form-control" [(ngModel)]="subPlanCode">
              @for (p of plans(); track p.id) {
                <option [value]="p.code">{{ p.name }} ({{ p.monthlyPrice | inr }}/mo)</option>
              }
            </select>
          </div>
          <div class="form-group">
            <label>Subscription Status</label>
            <select class="form-control" [(ngModel)]="subStatus">
              <option value="Trial">Trial</option>
              <option value="Active">Active</option>
              <option value="Expired">Expired</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>
        </div>
        <div class="grid-2">
          <div class="form-group">
            <label>Start Date</label>
            <input type="date" class="form-control" [(ngModel)]="subStartDate" />
          </div>
          <div class="form-group">
            <label>End Date</label>
            <input type="date" class="form-control" [(ngModel)]="subEndDate" />
          </div>
        </div>
        <div class="extend-row">
          <span>Quick extend:</span>
          <button type="button" class="btn btn-outline btn-xs" (click)="extendSubDays(30)">+30 Days</button>
          <button type="button" class="btn btn-outline btn-xs" (click)="extendSubDays(90)">+90 Days</button>
          <button type="button" class="btn btn-outline btn-xs" (click)="extendSubDays(365)">+1 Year</button>
        </div>
        <div class="form-group">
          <label class="check-row"><input type="checkbox" [(ngModel)]="subAutoRenew" /> Auto-renew enabled</label>
        </div>
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="subModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="savingSub()" (click)="saveSubscription()">
          {{ savingSub() ? 'Updating...' : 'Update Subscription' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .plans-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin-bottom: 2rem; @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); } @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .plan-card {
      display: flex; flex-direction: column;
      .plan-top { display: flex; justify-content: space-between; align-items: flex-start; strong { display: block; color: #0f172a; } small { color: #64748b; font-size: 0.75rem; } }
      .price { font-size: 1.55rem; font-weight: 800; color: #1e3a8a; margin: 0.75rem 0 0.25rem; span { font-size: 0.82rem; font-weight: 500; color: #64748b; } }
      .limits { margin: 0 0 0.65rem; font-size: 0.82rem; color: #475569; }
      .module-summary { margin-bottom: 0.9rem; display: flex; flex-direction: column; gap: 0.35rem; align-items: flex-start; .restricted-hint { color: #b45309; font-size: 0.74rem; line-height: 1.3; } }
      button { align-self: flex-start; margin-top: auto; }
    }
    .sub-heading { margin: 0 0 0.9rem; font-size: 1.15rem; color: #0f172a; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem; @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.85rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .check-row { display: flex; align-items: center; gap: 0.45rem; cursor: pointer; }
    .features-panel { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 0.75rem; padding: 0.9rem; margin: 0.25rem 0 1rem; }
    .features-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.75rem; strong { display: flex; align-items: center; gap: 0.35rem; font-size: 0.9rem; color: #0f172a; } small { display: block; color: #64748b; font-size: 0.76rem; margin-top: 0.15rem; } }
    .preset-btns { display: flex; gap: 0.45rem; }
    .btn-xs { padding: 0.28rem 0.6rem; font-size: 0.75rem; }
    .modules-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.55rem; max-height: 290px; overflow-y: auto; padding-right: 0.25rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .mod-tile {
      display: flex; align-items: flex-start; gap: 0.55rem; padding: 0.6rem 0.7rem; border-radius: 0.55rem;
      border: 1px solid #cbd5e1; background: #fff; cursor: pointer; transition: 0.15s ease;
      input { margin-top: 0.2rem; accent-color: #2563eb; }
      strong { display: block; font-size: 0.83rem; color: #0f172a; }
      small { display: block; font-size: 0.72rem; color: #64748b; line-height: 1.3; }
      &.off { background: #fff7ed; border-color: #fed7aa; strong { color: #9a3412; text-decoration: line-through; } }
    }
    .extend-row { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.9rem; span { font-size: 0.8rem; color: #64748b; font-weight: 600; } }
  `]
})
export class AdminPlansComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly siteConfig = inject(SiteConfigService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly plans = signal<SubscriptionPlan[]>([]);
  readonly subscriptions = signal<AdminSubscription[]>([]);
  readonly featureModules = signal<AdminFeatureModule[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);

  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);
  readonly planDisabledDraft = signal<Set<string>>(new Set());

  readonly subModalOpen = signal(false);
  readonly editingSub = signal<AdminSubscription | null>(null);
  readonly savingSub = signal(false);
  subPlanCode = '';
  subStatus = 'Active';
  subStartDate = '';
  subEndDate = '';
  subAutoRenew = true;

  readonly CirclePlus = CirclePlus;
  readonly Pencil = Pencil;
  readonly SlidersHorizontal = SlidersHorizontal;
  readonly CreditCard = CreditCard;

  readonly form = this.fb.nonNullable.group({
    code: ['', [Validators.required]],
    name: ['', [Validators.required]],
    monthlyPrice: [299, [Validators.min(0)]],
    maxUsers: [1, [Validators.min(1)]],
    maxProducts: [250, [Validators.min(1)]],
    featuresText: [''],
    isActive: [true]
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    forkJoin({
      plans: this.api.getPlans(),
      subscriptions: this.api.getSubscriptions(),
      modules: this.api.getFeatureModules()
    }).subscribe({
      next: ({ plans, subscriptions, modules }) => {
        this.plans.set(plans);
        this.subscriptions.set(subscriptions);
        this.featureModules.set(modules);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  isPlanModuleDisabled(key: string): boolean {
    return this.planDisabledDraft().has(key);
  }

  enabledDraftCount(): number {
    const disabled = this.planDisabledDraft();
    return this.featureModules().filter((m) => !disabled.has(m.key)).length;
  }

  togglePlanModule(key: string, enabled: boolean): void {
    this.planDisabledDraft.update((prev) => {
      const next = new Set(prev);
      if (enabled) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  enableAllPlanModules(): void {
    this.planDisabledDraft.set(new Set());
  }

  setCorePosPreset(): void {
    const next = new Set<string>();
    for (const m of this.featureModules()) {
      if (!CORE_POS_MODULES.has(m.key)) {
        next.add(m.key);
      }
    }
    this.planDisabledDraft.set(next);
  }

  enabledModulesLabel(plan: SubscriptionPlan): string {
    const total = this.featureModules().length;
    const disabledCount = plan.disabledModules?.length ?? 0;
    if (disabledCount === 0) return total > 0 ? `All ${total} Features` : 'All Features';
    return total > 0 ? `${Math.max(0, total - disabledCount)} / ${total} Features` : `${disabledCount} Restricted`;
  }

  formatDisabledNames(keys: string[]): string {
    const labelMap = new Map(this.featureModules().map((m) => [m.key, m.label]));
    return keys.map((k) => labelMap.get(k) ?? k).join(', ');
  }

  openCreatePlan(): void {
    this.editingId.set(null);
    this.planDisabledDraft.set(new Set());
    this.form.reset({ code: '', name: '', monthlyPrice: 299, maxUsers: 1, maxProducts: 250, featuresText: '', isActive: true });
    this.modalOpen.set(true);
  }

  openEditPlan(p: SubscriptionPlan): void {
    this.editingId.set(p.id);
    this.planDisabledDraft.set(new Set(p.disabledModules ?? []));
    this.form.reset({
      code: p.code,
      name: p.name,
      monthlyPrice: p.monthlyPrice,
      maxUsers: p.maxUsers,
      maxProducts: p.maxProducts,
      featuresText: p.features.join('\n'),
      isActive: p.isActive
    });
    this.modalOpen.set(true);
  }

  savePlan(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const val = this.form.getRawValue();
    const payload = {
      code: val.code,
      name: val.name,
      monthlyPrice: val.monthlyPrice,
      maxUsers: val.maxUsers,
      maxProducts: val.maxProducts,
      features: val.featuresText.split('\n').map((s) => s.trim()).filter(Boolean),
      disabledModules: Array.from(this.planDisabledDraft()),
      isActive: val.isActive
    };

    const id = this.editingId();
    const req$ = id ? this.api.updatePlan(id, payload) : this.api.createPlan(payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.siteConfig.refresh();
        this.toast.success('Subscription plan & features saved');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Failed', extractApiError(err, 'Could not save plan.'));
      }
    });
  }

  openEditSubscription(sub: AdminSubscription): void {
    this.editingSub.set(sub);
    this.subPlanCode = sub.planCode;
    this.subStatus = sub.status;
    this.subStartDate = sub.startDate.slice(0, 10);
    this.subEndDate = sub.endDate.slice(0, 10);
    this.subAutoRenew = sub.autoRenew ?? true;
    this.subModalOpen.set(true);
  }

  extendSubDays(days: number): void {
    const base = this.subEndDate ? new Date(`${this.subEndDate}T00:00:00Z`) : new Date();
    const effective = base.getTime() < Date.now() ? new Date() : base;
    effective.setUTCDate(effective.getUTCDate() + days);
    this.subEndDate = effective.toISOString().slice(0, 10);
    if (this.subStatus === 'Expired') this.subStatus = 'Active';
  }

  saveSubscription(): void {
    const sub = this.editingSub();
    if (!sub) return;
    this.savingSub.set(true);
    this.api.updateBusinessSubscription(sub.businessId, {
      planCode: this.subPlanCode,
      status: this.subStatus,
      startDate: `${this.subStartDate}T00:00:00Z`,
      endDate: `${this.subEndDate}T23:59:59Z`,
      autoRenew: this.subAutoRenew
    }).subscribe({
      next: () => {
        this.savingSub.set(false);
        this.subModalOpen.set(false);
        this.toast.success('Client subscription updated', sub.businessName);
        this.load();
      },
      error: (err) => {
        this.savingSub.set(false);
        this.toast.error('Update failed', extractApiError(err, 'Could not update client subscription.'));
      }
    });
  }
}
