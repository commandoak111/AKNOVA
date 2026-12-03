import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, Save } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';

@Component({
  selector: 'app-business-settings',
  standalone: true,
  imports: [ReactiveFormsModule, LucideAngularModule],
  template: `
    <div class="page-head">
      <div>
        <h1>Business Profile &amp; Invoice Settings</h1>
        <p>Configure shop details, invoice logo, numbering prefix, and GST/non-GST tax behavior.</p>
      </div>
    </div>

    <div class="card settings-card">
      <form [formGroup]="form" (ngSubmit)="save()">
        <div class="grid-2">
          <div class="form-group"><label>Business Display Name *</label><input type="text" class="form-control" formControlName="businessDisplayName" /></div>
          <div class="form-group"><label>Contact Email *</label><input type="email" class="form-control" formControlName="email" /></div>
        </div>

        <div class="grid-2">
          <div class="form-group"><label>Phone Number *</label><input type="tel" class="form-control" formControlName="phone" /></div>
          <div class="form-group"><label>Logo Image URL (Optional)</label><input type="url" class="form-control" formControlName="logoUrl" placeholder="https://..." /></div>
        </div>

        <div class="form-group"><label>Shop Address *</label><input type="text" class="form-control" formControlName="address" /></div>

        <div class="grid-2">
          <div class="form-group"><label>City *</label><input type="text" class="form-control" formControlName="city" /></div>
          <div class="form-group"><label>State *</label><input type="text" class="form-control" formControlName="state" /></div>
        </div>

        <div class="tax-box">
          <label class="check-row">
            <input type="checkbox" formControlName="isGstRegistered" />
            <span>Business is GST Registered (prints TAX INVOICE &amp; GSTIN fields)</span>
          </label>

          <label class="check-row">
            <input type="checkbox" formControlName="isTaxInclusive" />
            <span>Tax-Inclusive Pricing (MRP mode: selling prices already include tax)</span>
          </label>

          <div class="grid-3 tax-fields">
            @if (form.controls.isGstRegistered.value) {
              <div class="form-group"><label>GSTIN *</label><input type="text" class="form-control" formControlName="gstin" /></div>
            }
            <div class="form-group"><label>Tax Label *</label><input type="text" class="form-control" formControlName="taxLabel" placeholder="GST / Tax" /></div>
            <div class="form-group"><label>Default Tax Rate (%)</label><input type="number" step="0.01" class="form-control" formControlName="defaultTaxRate" /></div>
          </div>
        </div>

        <div class="grid-3">
          <div class="form-group"><label>Invoice Prefix *</label><input type="text" class="form-control" formControlName="invoicePrefix" placeholder="INV" /></div>
          <div class="form-group"><label>Merchant UPI ID (For QR &amp; Reminders)</label><input type="text" class="form-control" formControlName="upiId" placeholder="e.g. yourshop@okicici" /></div>
          <div class="form-group">
            <label>Shop Timezone *</label>
            <select class="form-control" formControlName="timeZoneId">
              <option value="Asia/Kolkata">India Standard Time (Asia/Kolkata)</option>
              <option value="UTC">UTC</option>
              <option value="Asia/Dubai">Dubai (Asia/Dubai)</option>
              <option value="Asia/Singapore">Singapore (Asia/Singapore)</option>
            </select>
          </div>
        </div>

        <div class="tax-box">
          <label class="check-row">
            <input type="checkbox" formControlName="enableLoyaltyPoints" />
            <span>Enable Customer Loyalty Points (earn &amp; redeem points at POS billing)</span>
          </label>
          <div class="grid-2 tax-fields" style="margin-bottom: 0.9rem">
            <div class="form-group"><label>Points Earned per ₹100 Spent</label><input type="number" step="0.01" min="0" class="form-control" formControlName="loyaltyEarnPer100" /></div>
            <div class="form-group"><label>Value per Point (₹ Discount)</label><input type="number" step="0.01" min="0" class="form-control" formControlName="loyaltyPointValue" /></div>
          </div>

          <div class="grid-2 tax-fields">
            <div class="form-group"><label>Cashier Max Discount Cap (%)</label><input type="number" step="0.5" min="0" max="100" class="form-control" formControlName="maxCashierDiscountPercent" /></div>
            <div class="form-group"><label>Manager Override PIN (When Exceeding Cap)</label><input type="password" class="form-control" formControlName="managerOverridePin" placeholder="e.g. 1234" /></div>
          </div>
        </div>

        <div class="form-group"><label>Invoice Footer Note</label><input type="text" class="form-control" formControlName="invoiceFooterNote" /></div>

        @if (canEdit) {
          <button type="submit" class="btn btn-primary btn-lg" [disabled]="saving()">
            <lucide-icon [img]="Save" [size]="17" />
            <span>{{ saving() ? 'Saving...' : 'Save Settings' }}</span>
          </button>
        }
      </form>
    </div>
  `,
  styles: [`
    .page-head { margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .settings-card { max-width: 860px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .tax-box { padding: 1rem; border-radius: 12px; background: #f8fafc; border: 1px solid #e2e8f0; margin-bottom: 1rem; }
    .check-row { display: flex; align-items: center; gap: 0.55rem; font-weight: 600; color: #0f172a; cursor: pointer; margin-bottom: 0.85rem; }
    .tax-fields .form-group { margin-bottom: 0; }
  `]
})
export class BusinessSettingsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  get canEdit(): boolean {
    return this.auth.hasPermission('settings.edit');
  }

  readonly saving = signal(false);
  readonly Save = Save;

  readonly form = this.fb.nonNullable.group({
    businessDisplayName: ['', [Validators.required]],
    address: ['', [Validators.required]],
    phone: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    logoUrl: [''],
    isGstRegistered: [false],
    isTaxInclusive: [false],
    gstin: [''],
    taxLabel: ['Tax', [Validators.required]],
    defaultTaxRate: [0, [Validators.min(0)]],
    invoicePrefix: ['INV', [Validators.required]],
    invoiceFooterNote: [''],
    timeZoneId: ['Asia/Kolkata', [Validators.required]],
    city: ['', [Validators.required]],
    state: ['', [Validators.required]],
    upiId: [''],
    enableLoyaltyPoints: [true],
    loyaltyEarnPer100: [1, [Validators.min(0)]],
    loyaltyPointValue: [1, [Validators.min(0)]],
    maxCashierDiscountPercent: [10, [Validators.min(0), Validators.max(100)]],
    managerOverridePin: ['1234']
  });

  ngOnInit(): void {
    this.api.getBusinessSettings().subscribe((s) => {
      this.form.reset({
        businessDisplayName: s.businessDisplayName,
        address: s.address,
        phone: s.phone,
        email: s.email,
        logoUrl: s.logoUrl || '',
        isGstRegistered: s.isGstRegistered,
        isTaxInclusive: s.isTaxInclusive,
        gstin: s.gstin || '',
        taxLabel: s.taxLabel,
        defaultTaxRate: s.defaultTaxRate,
        invoicePrefix: s.invoicePrefix,
        invoiceFooterNote: s.invoiceFooterNote,
        timeZoneId: s.timeZoneId || 'Asia/Kolkata',
        city: s.city,
        state: s.state,
        upiId: s.upiId || '',
        enableLoyaltyPoints: s.enableLoyaltyPoints ?? true,
        loyaltyEarnPer100: s.loyaltyEarnPer100 ?? 1,
        loyaltyPointValue: s.loyaltyPointValue ?? 1,
        maxCashierDiscountPercent: s.maxCashierDiscountPercent ?? 10,
        managerOverridePin: s.managerOverridePin || '1234'
      });
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.api.updateBusinessSettings(this.form.getRawValue()).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.success('Business settings updated');
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Update failed', err?.error?.detail || 'Could not save settings.');
      }
    });
  }
}

