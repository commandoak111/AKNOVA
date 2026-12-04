import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, Pencil, Plus, RefreshCw, TicketPercent, Trash2 } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Coupon } from '../../../../core/models/api.models';
import { extractApiError } from '../../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-coupons',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Promo Codes &amp; Coupons</h1>
        <p>Create discount codes with validity dates, minimum bill value, and usage caps for POS checkout.</p>
      </div>
      @if (canEdit) {
        <button type="button" class="btn btn-primary" (click)="openCreate()">
          <lucide-icon [img]="Plus" [size]="17" />
          <span>New Coupon</span>
        </button>
      }
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Code &amp; Offer</th>
            <th>Discount</th>
            <th>Min Bill</th>
            <th>Validity</th>
            <th>Usage</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (n of [1, 2, 3]; track n) {
              <tr><td colspan="7"><div class="skeleton skeleton-line"></div></td></tr>
            }
          } @else if (loadError()) {
            <tr>
              <td colspan="7" class="empty-row">
                Could not load coupons.
                <button type="button" class="btn btn-outline btn-icon-sm" style="margin-left:0.5rem" appTooltip="Retry" (click)="load()">
                  <lucide-icon [img]="RefreshCw" [size]="14" />
                </button>
              </td>
            </tr>
          } @else {
            @for (c of coupons(); track c.id) {
              <tr>
                <td>
                  <div class="code-pill"><lucide-icon [img]="TicketPercent" [size]="13" /> {{ c.code }}</div>
                  <div class="sub">{{ c.title }}</div>
                </td>
                <td>
                  <strong>
                    @if (c.discountType === 'Percent') {
                      {{ c.discountValue }}% OFF
                    } @else {
                      {{ c.discountValue | inr:true }} OFF
                    }
                  </strong>
                  @if (c.maxDiscountAmount) {
                    <div class="sub">Max {{ c.maxDiscountAmount | inr:true }}</div>
                  }
                </td>
                <td>{{ c.minOrderAmount > 0 ? (c.minOrderAmount | inr:true) : 'No min' }}</td>
                <td>
                  @if (c.validFrom || c.validUntil) {
                    <span>{{ c.validFrom ? (c.validFrom | date:'dd MMM') : 'Now' }} – {{ c.validUntil ? (c.validUntil | date:'dd MMM yy') : 'Open' }}</span>
                  } @else {
                    <span>Always</span>
                  }
                </td>
                <td>
                  <strong>{{ c.usedCount }}</strong>
                  @if (c.usageLimit) {
                    <span> / {{ c.usageLimit }}</span>
                  } @else {
                    <span> uses</span>
                  }
                </td>
                <td>
                  <span class="badge" [class.badge-success]="c.isActive" [class.badge-neutral]="!c.isActive">
                    {{ c.isActive ? 'Active' : 'Inactive' }}
                  </span>
                </td>
                <td>
                  @if (canEdit) {
                    <div style="display:flex;gap:0.35rem">
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Coupon" (click)="openEdit(c)">
                        <lucide-icon [img]="Pencil" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Delete Coupon" (click)="deleteCoupon(c)">
                        <lucide-icon [img]="Trash2" [size]="15" />
                      </button>
                    </div>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty-row">No coupons yet. Create your first festival or loyalty promo code.</td></tr>
            }
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="modalOpen()" [title]="editingId() ? 'Edit Coupon' : 'Create Promo Coupon'" (closed)="modalOpen.set(false)">
      <form id="couponForm" [formGroup]="form" (ngSubmit)="save()">
        <div class="grid-2">
          <div class="form-group">
            <label>Coupon Code *</label>
            <input type="text" class="form-control" formControlName="code" placeholder="e.g. FEST10" style="text-transform:uppercase" />
          </div>
          <div class="form-group">
            <label>Offer Title *</label>
            <input type="text" class="form-control" formControlName="title" placeholder="e.g. Festival 10% Off" />
          </div>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label>Discount Type *</label>
            <select class="form-control" formControlName="discountType">
              <option value="Percent">Percentage (%)</option>
              <option value="Flat">Flat Amount (₹)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Discount Value *</label>
            <input type="number" step="0.01" min="0.01" class="form-control" formControlName="discountValue" />
          </div>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label>Min Order Amount (₹)</label>
            <input type="number" step="1" min="0" class="form-control" formControlName="minOrderAmount" />
          </div>
          <div class="form-group">
            <label>Max Discount Cap (₹, optional)</label>
            <input type="number" step="1" min="0" class="form-control" formControlName="maxDiscountAmount" placeholder="Unlimited" />
          </div>
        </div>

        <div class="grid-3">
          <div class="form-group">
            <label>Valid From</label>
            <input type="date" class="form-control" formControlName="validFrom" />
          </div>
          <div class="form-group">
            <label>Valid Until</label>
            <input type="date" class="form-control" formControlName="validUntil" />
          </div>
          <div class="form-group">
            <label>Total Usage Limit</label>
            <input type="number" step="1" min="1" class="form-control" formControlName="usageLimit" placeholder="Unlimited" />
          </div>
        </div>

        <label class="check-row">
          <input type="checkbox" formControlName="isActive" />
          <span>Active (cashiers can redeem at POS)</span>
        </label>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="modalOpen.set(false)">Cancel</button>
        <button type="submit" form="couponForm" class="btn btn-primary" [disabled]="saving()">
          {{ saving() ? 'Saving...' : 'Save Coupon' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .code-pill { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.22rem 0.55rem; border-radius: 6px; background: #ede9fe; color: #5b21b6; font-weight: 800; font-size: 0.82rem; font-family: monospace; }
    .sub { font-size: 0.78rem; color: #64748b; margin-top: 0.15rem; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem; @media (max-width: 560px) { grid-template-columns: 1fr; } }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.85rem; @media (max-width: 560px) { grid-template-columns: 1fr; } }
    .check-row { display: flex; align-items: center; gap: 0.55rem; font-weight: 600; color: #0f172a; margin-top: 0.25rem; cursor: pointer; }
  `]
})
export class CouponsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  readonly coupons = signal<Coupon[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly modalOpen = signal(false);
  readonly saving = signal(false);
  readonly editingId = signal<string | null>(null);

  readonly Plus = Plus;
  readonly Pencil = Pencil;
  readonly Trash2 = Trash2;
  readonly RefreshCw = RefreshCw;
  readonly TicketPercent = TicketPercent;

  readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.maxLength(30)]],
    title: ['', [Validators.required, Validators.maxLength(120)]],
    discountType: ['Percent', [Validators.required]],
    discountValue: [10, [Validators.required, Validators.min(0.01)]],
    minOrderAmount: [0, [Validators.min(0)]],
    maxDiscountAmount: [null as number | null],
    validFrom: [''],
    validUntil: [''],
    usageLimit: [null as number | null],
    isActive: [true]
  });

  get canEdit(): boolean {
    return this.auth.hasPermission('pos.edit');
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getCoupons().subscribe({
      next: (res) => {
        this.coupons.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openCreate(): void {
    this.editingId.set(null);
    this.form.reset({
      code: '',
      title: '',
      discountType: 'Percent',
      discountValue: 10,
      minOrderAmount: 0,
      maxDiscountAmount: null,
      validFrom: '',
      validUntil: '',
      usageLimit: null,
      isActive: true
    });
    this.modalOpen.set(true);
  }

  openEdit(c: Coupon): void {
    this.editingId.set(c.id);
    this.form.reset({
      code: c.code,
      title: c.title,
      discountType: c.discountType,
      discountValue: c.discountValue,
      minOrderAmount: c.minOrderAmount,
      maxDiscountAmount: c.maxDiscountAmount ?? null,
      validFrom: c.validFrom ?? '',
      validUntil: c.validUntil ?? '',
      usageLimit: c.usageLimit ?? null,
      isActive: c.isActive
    });
    this.modalOpen.set(true);
  }

  save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    const v = this.form.getRawValue();
    const payload = {
      code: (v.code || '').trim().toUpperCase(),
      title: (v.title || '').trim(),
      discountType: v.discountType || 'Percent',
      discountValue: Number(v.discountValue) || 0,
      minOrderAmount: Number(v.minOrderAmount) || 0,
      maxDiscountAmount: v.maxDiscountAmount ? Number(v.maxDiscountAmount) : null,
      validFrom: v.validFrom || null,
      validUntil: v.validUntil || null,
      usageLimit: v.usageLimit ? Number(v.usageLimit) : null,
      isActive: Boolean(v.isActive)
    };

    this.saving.set(true);
    const id = this.editingId();
    const req$ = id ? this.api.updateCoupon(id, payload) : this.api.createCoupon(payload);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success(id ? 'Coupon updated' : 'Coupon created');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not save coupon.'));
      }
    });
  }

  async deleteCoupon(c: Coupon): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Delete Coupon',
      message: `Remove promo code ${c.code} (${c.title})? Existing invoices keep their applied discount.`,
      confirmLabel: 'Delete',
      danger: true
    });
    if (!ok) return;

    this.api.deleteCoupon(c.id).subscribe({
      next: () => {
        this.toast.success('Coupon deleted');
        this.load();
      },
      error: (err) => this.toast.error('Delete failed', extractApiError(err, 'Could not delete coupon.'))
    });
  }
}
