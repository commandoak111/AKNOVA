import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertCircle, Building2, Gift, LucideAngularModule, MailCheck, Percent, Receipt, Save } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ShopProfileService, ShopType } from '../../../../core/services/shop-profile.service';
import { ToastService } from '../../../../core/services/toast.service';
import { extractApiError } from '../../../../core/utils/api-error';

type SettingsTab = 'profile' | 'tax' | 'invoicing' | 'pos';

@Component({
  selector: 'app-business-settings',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, LucideAngularModule],
  template: `
    <div class="page-head">
      <div>
        <h1>Business Settings</h1>
        <p>Organized into shop profile, tax compliance, invoicing, and POS counter controls.</p>
      </div>
      @if (form.dirty && canEdit) {
        <span class="unsaved-pill">Unsaved changes</span>
      }
    </div>

    <div class="app-tabs" role="tablist" aria-label="Business settings sections">
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="activeTab() === 'profile'"
        [class.active]="activeTab() === 'profile'"
        (click)="activeTab.set('profile')">
        <lucide-icon [img]="Building2" [size]="15" />
        <span>Business Profile</span>
        @if (tabHasErrors('profile')) { <span class="tab-dot" title="Missing required fields"></span> }
      </button>
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="activeTab() === 'tax'"
        [class.active]="activeTab() === 'tax'"
        (click)="activeTab.set('tax')">
        <lucide-icon [img]="Percent" [size]="15" />
        <span>Tax &amp; GST</span>
        @if (tabHasErrors('tax')) { <span class="tab-dot" title="Missing required fields"></span> }
      </button>
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="activeTab() === 'invoicing'"
        [class.active]="activeTab() === 'invoicing'"
        (click)="activeTab.set('invoicing')">
        <lucide-icon [img]="Receipt" [size]="15" />
        <span>Invoicing &amp; Payments</span>
        @if (tabHasErrors('invoicing')) { <span class="tab-dot" title="Missing required fields"></span> }
      </button>
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="activeTab() === 'pos'"
        [class.active]="activeTab() === 'pos'"
        (click)="activeTab.set('pos')">
        <lucide-icon [img]="Gift" [size]="15" />
        <span>POS, Loyalty &amp; Controls</span>
        @if (tabHasErrors('pos')) { <span class="tab-dot" title="Missing required fields"></span> }
      </button>
    </div>

    <div class="card settings-card">
      @if (loading()) {
        <div class="skeleton-stack">
          <div class="skeleton skeleton-line" style="width: 38%; height: 18px"></div>
          <div class="skeleton skeleton-line" style="height: 40px"></div>
          <div class="skeleton skeleton-line" style="height: 40px"></div>
          <div class="skeleton skeleton-line" style="width: 72%; height: 40px"></div>
        </div>
      } @else {
        <form [formGroup]="form" (ngSubmit)="save()">
          @switch (activeTab()) {
            @case ('profile') {
              <div class="section-head">
                <h2>Shop Identity &amp; Location</h2>
                <p>Shown on bills, PDFs, quotations, and customer digital receipts.</p>
              </div>

              @if (authUser && authUser.emailVerified === false) {
                <div class="verify-box">
                  <div class="verify-top">
                    <lucide-icon [img]="MailCheck" [size]="17" />
                    <div>
                      <strong>Verify your account email ({{ authUser.email }})</strong>
                      <small>Confirm email ownership to protect password recovery and account notices.</small>
                    </div>
                    <button type="button" class="btn btn-outline btn-sm" [disabled]="verifyingEmail()" (click)="sendVerificationCode()">
                      Send Code
                    </button>
                  </div>
                  @if (devVerifyCode()) {
                    <div class="dev-verify-hint">Development verification code: <strong>{{ devVerifyCode() }}</strong></div>
                  }
                  <div class="verify-inputs">
                    <input type="text" aria-label="Verification code" class="form-control" [ngModel]="verifyCodeInput()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="verifyCodeInput.set($event)" placeholder="Verification code (8 chars)" />
                    <button type="button" class="btn btn-primary btn-sm" [disabled]="verifyingEmail() || !verifyCodeInput().trim()" (click)="confirmEmailCode()">
                      Verify Email
                    </button>
                  </div>
                </div>
              }

              <div class="grid-2">
                <div class="form-group">
                  <label>Business Display Name *</label>
                  <input type="text" class="form-control" formControlName="businessDisplayName" />
                </div>
                <div class="form-group">
                  <label>Contact Email *</label>
                  <input type="email" class="form-control" formControlName="email" />
                </div>
              </div>

              <div class="grid-2">
                <div class="form-group">
                  <label>Phone Number *</label>
                  <input type="tel" class="form-control" formControlName="phone" />
                </div>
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

              <div class="logo-row">
                <div class="form-group" style="flex:1">
                  <label>Store Logo (Upload Image or Paste URL)</label>
                  <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap">
                    <input type="text" class="form-control" style="flex:1;min-width:180px" formControlName="logoUrl" placeholder="https://... or upload PNG/JPG" />
                    @if (canEdit) {
                      <label class="btn btn-outline btn-sm" style="cursor:pointer;margin:0">
                        <span>Upload Logo</span>
                        <input type="file" accept="image/png,image/jpeg,image/webp" hidden (change)="onLogoFileSelected($event)" />
                      </label>
                      @if (form.controls.logoUrl.value) {
                        <button type="button" class="btn btn-ghost btn-sm" (click)="clearLogo()">Remove</button>
                      }
                    }
                  </div>
                </div>
                @if (form.controls.logoUrl.value) {
                  <img [src]="form.controls.logoUrl.value" alt="Store logo preview" class="logo-preview" />
                }
              </div>

              <div class="form-group">
                <label>Shop Address *</label>
                <input type="text" class="form-control" formControlName="address" />
              </div>

              <div class="grid-2">
                <div class="form-group"><label>City *</label><input type="text" class="form-control" formControlName="city" /></div>
                <div class="form-group"><label>State *</label><input type="text" class="form-control" formControlName="state" /></div>
              </div>

              <div class="preset-section">
                <label class="preset-heading">Shop Type Workspace Preset (Synced Across All Devices &amp; Cashiers)</label>
                <p class="preset-sub">Tailors POS controls, Add Product defaults, barcode tag layout, and dashboard alerts for your store.</p>
                <div class="preset-cards">
                  @for (opt of shopProfile.options; track opt.value) {
                    <button
                      type="button"
                      class="preset-card"
                      [class.active]="form.controls.shopType.value === opt.value"
                      [disabled]="!canEdit"
                      (click)="selectShopType(opt.value)">
                      <div class="preset-card-top">
                        <strong>{{ opt.label }}</strong>
                        <span class="badge" [class.badge-indigo]="form.controls.shopType.value === opt.value" [class.badge-neutral]="form.controls.shopType.value !== opt.value">
                          {{ opt.badge }}
                        </span>
                      </div>
                      <small>{{ opt.hint }}</small>
                      <div class="preset-tags">
                        @for (tag of opt.featureTags; track tag.label) {
                          <span [class.on]="tag.enabled" [class.off]="!tag.enabled">
                            {{ tag.enabled ? '✓' : '✕' }} {{ tag.label }}
                          </span>
                        }
                      </div>
                    </button>
                  }
                </div>
              </div>
            }

            @case ('tax') {
              <div class="section-head">
                <h2>Tax &amp; GST Registration</h2>
                <p>Controls whether invoices print as TAX INVOICE with CGST/SGST/IGST splits and how MRP tax is calculated.</p>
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
                    <div class="form-group"><label>GSTIN *</label><input type="text" class="form-control" formControlName="gstin" placeholder="e.g. 29ABCDE1234F1Z5" /></div>
                  }
                  <div class="form-group"><label>Tax Label *</label><input type="text" class="form-control" formControlName="taxLabel" placeholder="GST / Tax" /></div>
                  <div class="form-group"><label>Default Tax Rate (%)</label><input type="number" step="0.01" class="form-control" formControlName="defaultTaxRate" /></div>
                </div>
              </div>
            }

            @case ('invoicing') {
              <div class="section-head">
                <h2>Invoicing, Prefix &amp; UPI Collection</h2>
                <p>Configure invoice numbering format, QR collection VPA, and bill footer terms.</p>
              </div>

              <div class="grid-2">
                <div class="form-group">
                  <label>Invoice Prefix *</label>
                  <input type="text" class="form-control" formControlName="invoicePrefix" placeholder="INV" />
                  <small class="hint">Preview: <strong>{{ (form.controls.invoicePrefix.value || 'INV').toUpperCase() }}-0001</strong></small>
                </div>
                <div class="form-group">
                  <label>Merchant UPI ID (For QR &amp; Reminders)</label>
                  <input type="text" class="form-control" formControlName="upiId" placeholder="e.g. yourshop@okicici" />
                </div>
              </div>

              <div class="form-group">
                <label>Invoice Footer &amp; Return / Exchange Policy Note</label>
                <textarea rows="3" class="form-control" formControlName="invoiceFooterNote" placeholder="Thank you for your business!"></textarea>
                @if (canEdit) {
                  <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.35rem">
                    <button type="button" class="btn btn-outline btn-sm" style="font-size:0.72rem;padding:0.18rem 0.55rem" (click)="applyFooterTemplate('Exchange within 7 days with original bill & intact tag. No cash refund.')">
                      + 7-Day Exchange Policy
                    </button>
                    <button type="button" class="btn btn-outline btn-sm" style="font-size:0.72rem;padding:0.18rem 0.55rem" (click)="applyFooterTemplate('Goods once sold will not be taken back or exchanged. Thank you for shopping!')">
                      + No Return Policy
                    </button>
                  </div>
                }
              </div>
            }

            @case ('pos') {
              <div class="section-head">
                <h2>POS Loyalty Rewards &amp; Counter Guardrails</h2>
                <p>Configure customer loyalty point accrual/redemption and cashier discount approval controls.</p>
              </div>

              <div class="tax-box">
                <label class="check-row">
                  <input type="checkbox" formControlName="enableLoyaltyPoints" />
                  <span>Enable Customer Loyalty Points (earn &amp; redeem points at POS billing)</span>
                </label>

                <div class="grid-2 tax-fields">
                  <div class="form-group">
                    <label>Points Earned per ₹100 Spent</label>
                    <input type="number" step="0.01" min="0" class="form-control" formControlName="loyaltyEarnPer100" />
                  </div>
                  <div class="form-group">
                    <label>Value per Point (₹ Discount)</label>
                    <input type="number" step="0.01" min="0" class="form-control" formControlName="loyaltyPointValue" />
                  </div>
                </div>
              </div>

              <div class="tax-box">
                <div class="sub-head">
                  <strong>Discount &amp; Supervisor Override</strong>
                  <small>Cashiers exceeding the discount cap at POS must enter the Manager Override PIN.</small>
                </div>
                <div class="grid-2 tax-fields">
                  <div class="form-group">
                    <label>Cashier Max Discount Cap (%)</label>
                    <input type="number" step="0.5" min="0" max="100" class="form-control" formControlName="maxCashierDiscountPercent" />
                  </div>
                  <div class="form-group">
                    <label for="settings-manager-pin">Manager Override PIN</label>
                    <input
                      id="settings-manager-pin"
                      type="password"
                      autocomplete="new-password"
                      class="form-control"
                      formControlName="managerOverridePin"
                      [placeholder]="hasManagerPin() ? 'PIN configured (leave blank to keep)' : 'Enter 4-8 digit PIN (optional)'" />
                  </div>
                </div>
              </div>

              <div class="tax-box">
                <div class="sub-head">
                  <strong>POS Round-Off &amp; Monthly Sales Goal</strong>
                  <small>Automatically round invoice totals to the nearest rupee and track your monthly revenue target.</small>
                </div>
                <label class="check-row">
                  <input type="checkbox" formControlName="enableAutoRoundOff" />
                  <span>Auto Round-Off Invoice Grand Total to Nearest ₹1</span>
                </label>
                <div class="form-group" style="max-width:280px;margin-bottom:0">
                  <label>Monthly Sales Target (₹ Optional)</label>
                  <input type="number" min="0" step="1000" class="form-control" formControlName="monthlySalesTarget" placeholder="e.g. 250000" />
                </div>
              </div>

              <div class="tax-box">
                <div class="sub-head">
                  <strong>Automated Operations</strong>
                  <small>Automate overdue credit reminders and near-expiry alerts across your store.</small>
                </div>
                <label class="check-row" style="margin-bottom:0">
                  <input type="checkbox" formControlName="autoDueRemindersEnabled" />
                  <span>Run Daily Automated Customer Due Reminders &amp; 7-Day Expiry Alerts</span>
                </label>
              </div>
            }
          }

          @if (saveError()) {
            <div class="save-error" role="alert">
              <lucide-icon [img]="AlertCircle" [size]="16" />
              <span>{{ saveError() }}</span>
            </div>
          }

          @if (canEdit) {
            <div class="save-bar">
              <span class="save-note">Saving applies changes across all 4 settings sections.</span>
              <button type="submit" class="btn btn-primary btn-lg" [disabled]="saving()">
                <lucide-icon [img]="Save" [size]="17" />
                <span>{{ saving() ? 'Saving...' : 'Save Settings' }}</span>
              </button>
            </div>
          }
        </form>
      }
    </div>
  `,
  styles: [`
    .page-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-bottom: 1rem;
      h1 { margin: 0 0 0.2rem; font-size: 1.5rem; }
      p { margin: 0; color: #64748b; font-size: 0.9rem; }
      @media (max-width: 640px) {
        h1 { font-size: 1.25rem; }
        p { font-size: 0.82rem; }
      }
    }
    .unsaved-pill { padding: 0.25rem 0.65rem; border-radius: 999px; background: #fef3c7; border: 1px solid #fde68a; color: #92400e; font-size: 0.78rem; font-weight: 700; }
    .settings-card { width: 100%; max-width: 100%; }
    .section-head { margin-bottom: 1.15rem; padding-bottom: 0.75rem; border-bottom: 1px solid #f1f5f9; h2 { margin: 0 0 0.2rem; font-size: 1.08rem; color: #0f172a; } p { margin: 0; color: #64748b; font-size: 0.84rem; } }
    .sub-head { margin-bottom: 0.85rem; strong { display: block; font-size: 0.92rem; color: #0f172a; } small { color: #64748b; font-size: 0.8rem; } }
    .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; @media (max-width: 768px) { grid-template-columns: 1fr; gap: 0.75rem; } }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; @media (max-width: 960px) { grid-template-columns: repeat(2, minmax(0, 1fr)); } @media (max-width: 640px) { grid-template-columns: 1fr; gap: 0.75rem; } }
    .logo-row { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .logo-preview { width: 52px; height: 52px; object-fit: contain; border-radius: 10px; border: 1px solid #e2e8f0; background: #fff; padding: 4px; }
    .tax-box { padding: 1rem; border-radius: 12px; background: #f8fafc; border: 1px solid #e2e8f0; margin-bottom: 1rem; @media (max-width: 640px) { padding: 0.8rem; } }
    .check-row { display: flex; align-items: center; gap: 0.55rem; font-weight: 600; color: #0f172a; cursor: pointer; margin-bottom: 0.85rem; }
    .tax-fields .form-group { margin-bottom: 0; }
    .hint { display: block; margin-top: 0.3rem; color: #64748b; font-size: 0.78rem; }
    .save-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-top: 1.25rem;
      padding-top: 1rem;
      border-top: 1px solid #e2e8f0;
      @media (max-width: 640px) {
        flex-direction: column;
        align-items: stretch;
        .btn { width: 100%; justify-content: center; }
      }
    }
    .save-note { font-size: 0.82rem; color: #64748b; }
    .save-error { display: flex; align-items: flex-start; gap: 0.55rem; margin-top: 1rem; padding: 0.75rem 0.9rem; border-radius: 10px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; font-size: 0.85rem; font-weight: 600; lucide-icon { flex-shrink: 0; margin-top: 1px; } }
    .verify-box { padding: 0.85rem 1rem; border-radius: 12px; background: #eff6ff; border: 1px solid #bfdbfe; margin-bottom: 1rem; }
    .verify-top { display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; lucide-icon { color: #1d4ed8; flex-shrink: 0; } div { flex: 1; min-width: 180px; } strong { display: block; font-size: 0.88rem; color: #1e3a8a; } small { color: #334155; font-size: 0.78rem; } }
    .dev-verify-hint { margin-top: 0.55rem; font-size: 0.8rem; color: #1e3a8a; strong { font-family: monospace; } }
    .verify-inputs { display: flex; gap: 0.5rem; margin-top: 0.65rem; flex-wrap: wrap; input { max-width: 240px; flex: 1; min-width: 150px; } }
    .skeleton-stack { display: flex; flex-direction: column; gap: 0.9rem; }
    .preset-section { margin-top: 0.5rem; padding-top: 1rem; border-top: 1px solid #e2e8f0; }
    .preset-heading { display: block; font-size: 0.9rem; font-weight: 700; color: #0f172a; margin-bottom: 0.2rem; }
    .preset-sub { margin: 0 0 0.75rem; font-size: 0.8rem; color: #64748b; }
    .preset-cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 0.75rem;
      @media (max-width: 560px) { grid-template-columns: 1fr; }
    }
    .preset-card {
      text-align: left;
      padding: 0.75rem 0.85rem;
      border-radius: 12px;
      border: 1.5px solid #e2e8f0;
      background: #ffffff;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      transition: border-color 0.14s ease, background-color 0.14s ease, box-shadow 0.14s ease;

      &:hover:not(:disabled) { border-color: #6366f1; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.08); }
      &.active { border-color: #4f46e5; background: linear-gradient(180deg, #ffffff 0%, #eef2ff 100%); box-shadow: 0 0 0 2px rgba(79, 70, 229, 0.14); }
      &:disabled { opacity: 0.65; cursor: not-allowed; }
      small { font-size: 0.76rem; color: #475569; line-height: 1.35; }
    }
    .preset-card-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.4rem;
      strong { font-size: 0.85rem; color: #0f172a; }
    }
    .preset-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.3rem;
      margin-top: 0.15rem;
      span {
        font-size: 0.68rem;
        font-weight: 700;
        padding: 0.1rem 0.42rem;
        border-radius: 999px;
        &.on { background: #ecfdf5; color: #047857; }
        &.off { background: #f1f5f9; color: #64748b; }
      }
    }
  `]
})
export class BusinessSettingsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  readonly shopProfile = inject(ShopProfileService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  private readonly tabFields: Record<SettingsTab, string[]> = {
    profile: ['businessDisplayName', 'email', 'phone', 'timeZoneId', 'logoUrl', 'address', 'city', 'state'],
    tax: ['isGstRegistered', 'isTaxInclusive', 'gstin', 'taxLabel', 'defaultTaxRate'],
    invoicing: ['invoicePrefix', 'upiId', 'invoiceFooterNote'],
    pos: ['enableLoyaltyPoints', 'loyaltyEarnPer100', 'loyaltyPointValue', 'maxCashierDiscountPercent', 'managerOverridePin', 'autoDueRemindersEnabled', 'enableAutoRoundOff', 'monthlySalesTarget']
  };

  get canEdit(): boolean {
    return this.auth.hasPermission('settings.edit');
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && this.canEdit;
  }

  get authUser() {
    return this.auth.user();
  }

  readonly activeTab = signal<SettingsTab>('profile');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly verifyingEmail = signal(false);
  readonly verifyCodeInput = signal('');
  readonly devVerifyCode = signal<string | null>(null);
  readonly hasManagerPin = signal(false);

  readonly Save = Save;
  readonly AlertCircle = AlertCircle;
  readonly MailCheck = MailCheck;
  readonly Building2 = Building2;
  readonly Percent = Percent;
  readonly Receipt = Receipt;
  readonly Gift = Gift;

  readonly form = this.fb.nonNullable.group({
    businessDisplayName: ['', [Validators.required, Validators.maxLength(150)]],
    address: ['', [Validators.required, Validators.maxLength(350)]],
    phone: ['', [Validators.required, Validators.maxLength(25)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(180)]],
    logoUrl: ['', [Validators.maxLength(500)]],
    isGstRegistered: [false],
    isTaxInclusive: [false],
    gstin: ['', [Validators.maxLength(20)]],
    taxLabel: ['Tax', [Validators.required, Validators.maxLength(30)]],
    defaultTaxRate: [0, [Validators.min(0), Validators.max(100)]],
    invoicePrefix: ['INV', [Validators.required, Validators.maxLength(12)]],
    invoiceFooterNote: ['', [Validators.maxLength(400)]],
    timeZoneId: ['Asia/Kolkata', [Validators.required, Validators.maxLength(64)]],
    city: ['', [Validators.required, Validators.maxLength(80)]],
    state: ['', [Validators.required, Validators.maxLength(80)]],
    upiId: ['', [Validators.maxLength(100)]],
    enableLoyaltyPoints: [true],
    loyaltyEarnPer100: [1, [Validators.min(0), Validators.max(100)]],
    loyaltyPointValue: [1, [Validators.min(0), Validators.max(1000)]],
    maxCashierDiscountPercent: [10, [Validators.min(0), Validators.max(100)]],
    managerOverridePin: ['', [Validators.maxLength(20)]],
    autoDueRemindersEnabled: [false],
    enableAutoRoundOff: [false],
    monthlySalesTarget: [null as number | null, [Validators.min(0)]],
    shopType: ['general' as ShopType]
  });

  ngOnInit(): void {
    this.loading.set(true);
    this.api.getBusinessSettings().subscribe({
      next: (s) => {
        this.hasManagerPin.set(Boolean(s.hasManagerOverridePin));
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
          managerOverridePin: '',
          autoDueRemindersEnabled: s.autoDueRemindersEnabled ?? false,
          enableAutoRoundOff: s.enableAutoRoundOff ?? false,
          monthlySalesTarget: s.monthlySalesTarget ?? null,
          shopType: (s.shopType as ShopType) || this.shopProfile.shopType()
        });
        this.shopProfile.applyFromServer(s.shopType);
        if (!this.canEdit) {
          this.form.disable({ emitEvent: false });
        }
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Failed to load settings');
      }
    });
  }

  tabHasErrors(tab: SettingsTab): boolean {
    return this.tabFields[tab].some((field) => {
      const ctrl = this.form.get(field);
      return Boolean(ctrl && ctrl.invalid && (ctrl.touched || ctrl.dirty));
    });
  }

  sendVerificationCode(): void {
    this.verifyingEmail.set(true);
    this.auth.resendVerification().subscribe({
      next: (res) => {
        this.verifyingEmail.set(false);
        this.devVerifyCode.set(res.devVerificationCode || null);
        if (res.devVerificationCode) {
          this.verifyCodeInput.set(res.devVerificationCode);
        }
        this.toast.info('Verification code sent', res.message);
      },
      error: (err) => {
        this.verifyingEmail.set(false);
        this.toast.error('Failed', extractApiError(err, 'Could not send verification code.'));
      }
    });
  }

  confirmEmailCode(): void {
    const code = this.verifyCodeInput().trim();
    if (!code) return;
    this.verifyingEmail.set(true);
    this.auth.verifyEmail(code).subscribe({
      next: () => {
        this.verifyingEmail.set(false);
        this.devVerifyCode.set(null);
        this.toast.success('Email verified');
      },
      error: (err) => {
        this.verifyingEmail.set(false);
        this.toast.error('Verification failed', extractApiError(err, 'Invalid verification code.'));
      }
    });
  }

  save(): void {
    this.saveError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const firstInvalidTab = (Object.keys(this.tabFields) as SettingsTab[]).find((tab) =>
        this.tabFields[tab].some((field) => this.form.get(field)?.invalid)
      );
      if (firstInvalidTab) {
        this.activeTab.set(firstInvalidTab);
      }
      const msg = 'Please review the highlighted required or out-of-range fields before saving.';
      this.saveError.set(msg);
      this.toast.error('Invalid settings', msg);
      return;
    }

    const val = this.form.getRawValue();
    if (val.isGstRegistered && !val.gstin.trim()) {
      this.activeTab.set('tax');
      const msg = 'GSTIN is required when GST registration is enabled.';
      this.saveError.set(msg);
      this.toast.error('GSTIN required', msg);
      return;
    }

    if (val.enableLoyaltyPoints && Number(val.loyaltyPointValue) <= 0) {
      this.activeTab.set('pos');
      const msg = 'Value per point must be greater than ₹0 when loyalty points are enabled.';
      this.saveError.set(msg);
      this.toast.error('Invalid loyalty settings', msg);
      return;
    }

    this.saving.set(true);
    const payload = {
      ...val,
      managerOverridePin: val.managerOverridePin.trim() || null
    };
    this.api.updateBusinessSettings(payload).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.saveError.set(null);
        this.hasManagerPin.set(Boolean(saved.hasManagerOverridePin));
        this.shopProfile.applyFromServer(saved.shopType);
        this.form.controls.managerOverridePin.setValue('', { emitEvent: false });
        this.form.markAsPristine();
        try {
          const bizId = this.auth.user()?.businessId ?? 'default';
          localStorage.setItem(`aknova_settings_done:${bizId}`, '1');
        } catch { /* ignore */ }
        this.toast.success('Business settings updated');
      },
      error: (err) => {
        this.saving.set(false);
        const msg = extractApiError(err, 'Could not save settings.');
        const errorFields = Object.keys(err?.error?.errors ?? {}).map((k) => k.toLowerCase());
        const matchedTab = (Object.keys(this.tabFields) as SettingsTab[]).find((tab) =>
          this.tabFields[tab].some((f) => errorFields.includes(f.toLowerCase()))
        );
        if (matchedTab) {
          this.activeTab.set(matchedTab);
        }
        this.saveError.set(msg);
        this.toast.error('Update failed', msg);
      }
    });
  }

  selectShopType(type: ShopType): void {
    this.form.controls.shopType.setValue(type);
    this.form.controls.shopType.markAsDirty();
    this.shopProfile.setShopType(type);
  }

  applyFooterTemplate(text: string): void {
    this.form.controls.invoiceFooterNote.setValue(text);
    this.form.controls.invoiceFooterNote.markAsDirty();
  }

  clearLogo(): void {
    this.form.controls.logoUrl.setValue('');
    this.form.controls.logoUrl.markAsDirty();
  }

  onLogoFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      this.toast.error('Unsupported format', 'Please select a PNG, JPG, or WebP logo image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 240;
        const maxH = 120;
        const ratio = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/webp', 0.86);
        const finalUrl = dataUrl.startsWith('data:image/webp') ? dataUrl : canvas.toDataURL('image/png');
        if (finalUrl.length > 44_000) {
          this.toast.error('Image too large', 'Please pick a simpler or smaller logo file.');
          return;
        }
        this.form.controls.logoUrl.setValue(finalUrl);
        this.form.controls.logoUrl.markAsDirty();
        this.toast.success('Logo loaded', 'Click Save Settings to apply your uploaded logo.');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    input.value = '';
  }
}
