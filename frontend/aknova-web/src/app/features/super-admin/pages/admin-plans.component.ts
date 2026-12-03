import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, CirclePlus, Pencil } from 'lucide-angular';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminSubscription, SubscriptionPlan } from '../../../core/models/api.models';
import { extractApiError } from '../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-admin-plans',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Subscription Plans &amp; Active Subscriptions</h1>
        <p>Configure SaaS plan limits and monitor business subscriptions across the platform.</p>
      </div>
      <button type="button" class="btn btn-primary btn-icon" appTooltip="Create New Subscription Plan" (click)="openCreatePlan()">
        <lucide-icon [img]="CirclePlus" [size]="18" />
      </button>
    </div>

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
          <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Subscription Plan" (click)="openEditPlan(plan)">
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
          </tr>
        </thead>
        <tbody>
          @for (sub of subscriptions(); track sub.id) {
            <tr>
              <td><strong>{{ sub.businessName }}</strong></td>
              <td><span class="badge badge-purple">{{ sub.planName }}</span></td>
              <td>{{ sub.monthlyPrice | inr }}/mo</td>
              <td><span class="badge badge-navy">{{ sub.status }}</span></td>
              <td>{{ sub.startDate | date:'dd MMM yyyy' }}</td>
              <td>{{ sub.endDate | date:'dd MMM yyyy' }}</td>
            </tr>
          } @empty {
            <tr><td colspan="6" class="empty-row">No subscriptions found.</td></tr>
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="modalOpen()" [title]="editingId() ? 'Edit Plan' : 'Create Plan'" (closed)="modalOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="savePlan()">
        <div class="grid-2">
          <div class="form-group"><label>Code *</label><input type="text" class="form-control" formControlName="code" /></div>
          <div class="form-group"><label>Name *</label><input type="text" class="form-control" formControlName="name" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>Monthly Price (₹)</label><input type="number" class="form-control" formControlName="monthlyPrice" /></div>
          <div class="form-group"><label>Max Users</label><input type="number" class="form-control" formControlName="maxUsers" /></div>
          <div class="form-group"><label>Max Products</label><input type="number" class="form-control" formControlName="maxProducts" /></div>
        </div>
        <div class="form-group">
          <label>Features (one per line)</label>
          <textarea rows="4" class="form-control" formControlName="featuresText"></textarea>
        </div>
        <div class="form-group">
          <label class="check-row"><input type="checkbox" formControlName="isActive" /> Active Plan</label>
        </div>
        <button type="submit" class="btn btn-primary" [disabled]="saving()">{{ saving() ? 'Saving...' : 'Save Plan' }}</button>
      </form>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .plans-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin-bottom: 2rem; @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); } @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .plan-card {
      .plan-top { display: flex; justify-content: space-between; align-items: flex-start; strong { display: block; color: #0f172a; } small { color: #64748b; font-size: 0.75rem; } }
      .price { font-size: 1.55rem; font-weight: 800; color: #1e3a8a; margin: 0.75rem 0 0.25rem; span { font-size: 0.82rem; font-weight: 500; color: #64748b; } }
      .limits { margin: 0 0 1rem; font-size: 0.82rem; color: #475569; }
    }
    .sub-heading { margin: 0 0 0.9rem; font-size: 1.15rem; color: #0f172a; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.85rem; }
    .check-row { display: flex; align-items: center; gap: 0.45rem; cursor: pointer; }
  `]
})
export class AdminPlansComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly siteConfig = inject(SiteConfigService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly plans = signal<SubscriptionPlan[]>([]);
  readonly subscriptions = signal<AdminSubscription[]>([]);
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);

  readonly CirclePlus = CirclePlus;
  readonly Pencil = Pencil;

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
    this.api.getPlans().subscribe((res) => this.plans.set(res));
    this.api.getSubscriptions().subscribe((res) => this.subscriptions.set(res));
  }

  openCreatePlan(): void {
    this.editingId.set(null);
    this.form.reset({ code: '', name: '', monthlyPrice: 299, maxUsers: 1, maxProducts: 250, featuresText: '', isActive: true });
    this.modalOpen.set(true);
  }

  openEditPlan(p: SubscriptionPlan): void {
    this.editingId.set(p.id);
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
      isActive: val.isActive
    };

    const id = this.editingId();
    const req$ = id ? this.api.updatePlan(id, payload) : this.api.createPlan(payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.siteConfig.refresh();
        this.toast.success('Subscription plan saved');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Failed', extractApiError(err, 'Could not save plan.'));
      }
    });
  }
}

