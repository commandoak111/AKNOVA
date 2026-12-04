import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  Building2,
  CreditCard,
  KeyRound,
  LucideAngularModule,
  Save,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
  UserX
} from 'lucide-angular';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AdminBusinessDetail,
  AdminClientUser,
  AdminFeatureModule,
  SubscriptionPlan
} from '../../../core/models/api.models';
import { extractApiError } from '../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../shared/components/modal/modal.component';

type ClientControlTab = 'controls' | 'subscription' | 'settings' | 'users';

@Component({
  selector: 'app-admin-client-control-modal',
  standalone: true,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent],
  template: `
    <app-modal
      [open]="open"
      [title]="detail() ? 'Control Center — ' + detail()!.name : 'Loading Client...'"
      [subtitle]="detail() ? detail()!.ownerName + ' • ' + detail()!.email : ''"
      maxWidth="960px"
      (closed)="closed.emit()">

      @if (loading()) {
        <div class="loading-box">Loading client workspace details...</div>
      } @else {
        @if (detail(); as d) {
        <div class="usage-strip">
          <span><strong>Users:</strong> {{ d.usage.activeUsers }} / {{ d.usage.effectiveMaxUsers }}</span>
          <span><strong>Products:</strong> {{ d.usage.activeProducts }} / {{ d.usage.effectiveMaxProducts }}</span>
          <span><strong>Branches:</strong> {{ d.usage.activeBranches }}</span>
          <span><strong>Invoices:</strong> {{ d.usage.totalInvoices }}</span>
          <span><strong>Volume:</strong> {{ d.usage.billedVolume | inr:true }}</span>
        </div>

        <div class="app-tabs" role="tablist" aria-label="Client control sections">
          <button type="button" role="tab" [class.active]="tab() === 'controls'" (click)="tab.set('controls')">
            <lucide-icon [img]="SlidersHorizontal" [size]="15" />
            <span>Profile, Quotas &amp; Modules</span>
          </button>
          <button type="button" role="tab" [class.active]="tab() === 'subscription'" (click)="tab.set('subscription')">
            <lucide-icon [img]="CreditCard" [size]="15" />
            <span>Plan &amp; Subscription</span>
          </button>
          <button type="button" role="tab" [class.active]="tab() === 'settings'" (click)="tab.set('settings')">
            <lucide-icon [img]="Settings" [size]="15" />
            <span>Store, Tax &amp; POS Rules</span>
          </button>
          <button type="button" role="tab" [class.active]="tab() === 'users'" (click)="tab.set('users')">
            <lucide-icon [img]="Users" [size]="15" />
            <span>Users ({{ d.users.length }})</span>
          </button>
        </div>

        @if (tab() === 'controls') {
          <div class="panel-box">
            <div class="grid-3">
              <div class="form-group"><label>Business Name *</label><input type="text" class="form-control" [(ngModel)]="ctrlName" /></div>
              <div class="form-group"><label>Owner Name *</label><input type="text" class="form-control" [(ngModel)]="ctrlOwnerName" /></div>
              <div class="form-group"><label>Email *</label><input type="email" class="form-control" [(ngModel)]="ctrlEmail" /></div>
            </div>

            <div class="grid-3">
              <div class="form-group"><label>Phone *</label><input type="text" class="form-control" [(ngModel)]="ctrlPhone" /></div>
              <div class="form-group"><label>City *</label><input type="text" class="form-control" [(ngModel)]="ctrlCity" /></div>
              <div class="form-group"><label>State *</label><input type="text" class="form-control" [(ngModel)]="ctrlState" /></div>
            </div>

            <div class="grid-3">
              <div class="form-group">
                <label>Max Users Override (Plan default: {{ d.subscription?.planMaxUsers ?? 1 }})</label>
                <input type="number" min="1" class="form-control" [(ngModel)]="ctrlMaxUsers" placeholder="Blank = use plan limit" />
              </div>
              <div class="form-group">
                <label>Max Products Override (Plan default: {{ d.subscription?.planMaxProducts ?? 250 }})</label>
                <input type="number" min="1" class="form-control" [(ngModel)]="ctrlMaxProducts" placeholder="Blank = use plan limit" />
              </div>
              <div class="form-group toggle-align">
                <label class="check-row"><input type="checkbox" [(ngModel)]="ctrlIsActive" /> <span>Workspace Active (Uncheck to suspend)</span></label>
              </div>
            </div>

            <div class="form-group">
              <label>Private SuperAdmin Notes</label>
              <input type="text" class="form-control" [(ngModel)]="ctrlNotes" placeholder="Internal notes, SLA terms, custom pricing..." />
            </div>

            <div class="modules-box">
              <div class="modules-head">
                <div>
                  <strong>Module &amp; Feature Entitlements</strong>
                  <small>Disabled modules are blocked on the API and hidden for the client's owner and staff.</small>
                </div>
                <div class="quick-btns">
                  <button type="button" class="btn btn-outline btn-sm" (click)="setAllModules(true)">Enable All</button>
                  <button type="button" class="btn btn-outline btn-sm" (click)="setAllModules(false)">Lock Down All</button>
                </div>
              </div>

              <div class="modules-grid">
                @for (m of modulesDraft(); track m.key) {
                  <label class="mod-tile" [class.off]="!m.enabled || m.lockedByPlan">
                    <input type="checkbox" [checked]="m.enabled && !m.lockedByPlan" [disabled]="!!m.lockedByPlan" (change)="toggleModule(m.key, $any($event.target).checked)" />
                    <div>
                      <strong>{{ m.label }}</strong>
                      <small>{{ m.description }}</small>
                      @if (m.lockedByPlan) {
                        <small style="display:block;color:#b45309;font-weight:700;margin-top:2px">Disabled by current Plan</small>
                      }
                    </div>
                  </label>
                }
              </div>
            </div>
          </div>
        } @else if (tab() === 'subscription') {
          <div class="panel-box">
            <div class="grid-2">
              <div class="form-group">
                <label>Assigned SaaS Plan *</label>
                <select class="form-control" [(ngModel)]="subPlanCode">
                  @for (p of plans; track p.code) {
                    <option [value]="p.code">{{ p.name }} ({{ p.code }}) — {{ p.maxUsers }} users / {{ p.maxProducts }} SKUs</option>
                  }
                </select>
              </div>
              <div class="form-group">
                <label>Subscription Status *</label>
                <select class="form-control" [(ngModel)]="subStatus">
                  <option value="Trial">Trial</option>
                  <option value="Active">Active</option>
                  <option value="Expired">Expired</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div class="grid-2">
              <div class="form-group"><label>Start Date *</label><input type="date" class="form-control" [(ngModel)]="subStartDate" /></div>
              <div class="form-group"><label>End / Expiry Date *</label><input type="date" class="form-control" [(ngModel)]="subEndDate" /></div>
            </div>

            <div class="extend-row">
              <span>Quick Extend End Date:</span>
              <button type="button" class="btn btn-outline btn-sm" (click)="extendDays(30)">+30 Days</button>
              <button type="button" class="btn btn-outline btn-sm" (click)="extendDays(90)">+90 Days</button>
              <button type="button" class="btn btn-outline btn-sm" (click)="extendDays(365)">+1 Year</button>
              <label class="check-row" style="margin-left:auto"><input type="checkbox" [(ngModel)]="subAutoRenew" /> <span>Auto Renew</span></label>
            </div>
          </div>
        } @else if (tab() === 'settings') {
          <div class="panel-box">
            <div class="grid-3">
              <div class="form-group"><label>Display Name *</label><input type="text" class="form-control" [(ngModel)]="setDisplayName" /></div>
              <div class="form-group"><label>Store Email *</label><input type="email" class="form-control" [(ngModel)]="setEmail" /></div>
              <div class="form-group"><label>Store Phone *</label><input type="text" class="form-control" [(ngModel)]="setPhone" /></div>
            </div>

            <div class="grid-3">
              <div class="form-group"><label>City *</label><input type="text" class="form-control" [(ngModel)]="setCity" /></div>
              <div class="form-group"><label>State *</label><input type="text" class="form-control" [(ngModel)]="setState" /></div>
              <div class="form-group"><label>Time Zone *</label><input type="text" class="form-control" [(ngModel)]="setTimeZone" /></div>
            </div>

            <div class="grid-2">
              <div class="form-group"><label>Address *</label><input type="text" class="form-control" [(ngModel)]="setAddress" /></div>
              <div class="form-group"><label>Logo URL</label><input type="text" class="form-control" [(ngModel)]="setLogoUrl" /></div>
            </div>

            <div class="grid-4">
              <div class="form-group"><label>Tax Label *</label><input type="text" class="form-control" [(ngModel)]="setTaxLabel" /></div>
              <div class="form-group"><label>Default Tax Rate (%)</label><input type="number" min="0" max="100" step="0.01" class="form-control" [(ngModel)]="setDefaultTaxRate" /></div>
              <div class="form-group"><label>GSTIN</label><input type="text" class="form-control" [(ngModel)]="setGstin" /></div>
              <div class="form-group"><label>Invoice Prefix *</label><input type="text" class="form-control" [(ngModel)]="setInvoicePrefix" /></div>
            </div>

            <div class="grid-4">
              <div class="form-group"><label>Merchant UPI ID</label><input type="text" class="form-control" [(ngModel)]="setUpiId" /></div>
              <div class="form-group"><label>Earn Pts / ₹100</label><input type="number" min="0" step="0.1" class="form-control" [(ngModel)]="setLoyaltyEarn" /></div>
              <div class="form-group"><label>₹ Value / Point</label><input type="number" min="0" step="0.1" class="form-control" [(ngModel)]="setLoyaltyValue" /></div>
              <div class="form-group"><label>Max Cashier Disc (%)</label><input type="number" min="0" max="100" class="form-control" [(ngModel)]="setMaxCashierDiscount" /></div>
            </div>

            <div class="grid-2">
              <div class="form-group"><label>Manager Override PIN</label><input type="text" class="form-control" [(ngModel)]="setManagerPin" /></div>
              <div class="form-group"><label>Invoice Footer Note</label><input type="text" class="form-control" [(ngModel)]="setFooterNote" /></div>
            </div>

            <div class="checks-wrap">
              <label class="check-row"><input type="checkbox" [(ngModel)]="setIsGst" /> <span>GST Registered</span></label>
              <label class="check-row"><input type="checkbox" [(ngModel)]="setTaxInclusive" /> <span>Tax-Inclusive Pricing</span></label>
              <label class="check-row"><input type="checkbox" [(ngModel)]="setEnableLoyalty" /> <span>Loyalty Points Enabled</span></label>
              <label class="check-row"><input type="checkbox" [(ngModel)]="setAutoReminders" /> <span>Automated Due Reminders &amp; Expiry Alerts</span></label>
            </div>
          </div>
        } @else {
          <div class="panel-box">
            <div class="table-wrapper">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Staff Member</th>
                    <th>Role</th>
                    <th>Assigned Branch</th>
                    <th>Email Verified</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (u of d.users; track u.id) {
                    <tr>
                      <td>
                        <strong>{{ u.fullName }}</strong>
                        <div class="sub">{{ u.email }} • {{ u.phone }}</div>
                        @if (u.lastLoginAt) {
                          <div class="sub">Last login: {{ u.lastLoginAt | date:'dd MMM yyyy, h:mm a' }}</div>
                        }
                      </td>
                      <td>
                        <select class="form-control compact-sel" aria-label="User role" [ngModel]="userDraftRole(u)" (ngModelChange)="setDraftRole(u.id, $event)">
                          <option value="BusinessOwner">BusinessOwner</option>
                          <option value="Manager">Manager</option>
                          <option value="Cashier">Cashier</option>
                          <option value="InventoryClerk">InventoryClerk</option>
                          <option value="Accountant">Accountant</option>
                        </select>
                      </td>
                      <td>
                        <select class="form-control compact-sel" aria-label="Assigned branch" [ngModel]="userDraftBranch(u)" (ngModelChange)="setDraftBranch(u.id, $event)">
                          <option value="">All Branches</option>
                          @for (b of d.branches; track b.id) {
                            <option [value]="b.id">{{ b.name }} ({{ b.code }})</option>
                          }
                        </select>
                      </td>
                      <td>
                        <label class="check-row">
                          <input type="checkbox" [checked]="userDraftVerified(u)" (change)="setDraftVerified(u.id, $any($event.target).checked)" />
                          <span>{{ userDraftVerified(u) ? 'Verified' : 'Unverified' }}</span>
                        </label>
                      </td>
                      <td>
                        <span class="badge" [class.badge-success]="u.isActive" [class.badge-danger]="!u.isActive">
                          {{ u.isActive ? 'Active' : 'Disabled' }}
                        </span>
                      </td>
                      <td>
                        <div class="row-actions">
                          <button type="button" class="btn btn-primary btn-sm" [disabled]="saving()" (click)="saveUserAccess(u)">Apply</button>
                          <button type="button" class="btn btn-outline btn-icon-sm" title="Reset Password" (click)="openResetPw(u)">
                            <lucide-icon [img]="KeyRound" [size]="14" />
                          </button>
                          <button
                            type="button"
                            class="btn btn-icon-sm"
                            [class.btn-danger]="u.isActive"
                            [class.btn-outline]="!u.isActive"
                            [title]="u.isActive ? 'Deactivate User' : 'Activate User'"
                            (click)="toggleUserStatus(u)">
                            <lucide-icon [img]="u.isActive ? UserX : UserCheck" [size]="14" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            @if (resetUserTarget(); as target) {
              <div class="reset-bar">
                <span>Set new password for <strong>{{ target.fullName }}</strong> ({{ target.email }}):</span>
                <input type="password" class="form-control pw-in" [(ngModel)]="resetNewPw" placeholder="Min 8 characters" />
                <button type="button" class="btn btn-primary btn-sm" [disabled]="saving() || resetNewPw.length < 8" (click)="submitResetPw()">Confirm Reset</button>
                <button type="button" class="btn btn-outline btn-sm" (click)="resetUserTarget.set(null)">Cancel</button>
              </div>
            }
          </div>
        }
        }
      }
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="closed.emit()">Close</button>
        @if (!loading() && detail()) {
          @if (tab() === 'controls') {
            <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="saveControls()">
              <lucide-icon [img]="Save" [size]="16" />
              <span>{{ saving() ? 'Saving...' : 'Save Workspace, Quotas & Modules' }}</span>
            </button>
          } @else if (tab() === 'subscription') {
            <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="saveSubscription()">
              <lucide-icon [img]="Save" [size]="16" />
              <span>{{ saving() ? 'Updating...' : 'Save Subscription Changes' }}</span>
            </button>
          } @else if (tab() === 'settings') {
            <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="saveSettings()">
              <lucide-icon [img]="Save" [size]="16" />
              <span>{{ saving() ? 'Saving...' : 'Save Client Settings' }}</span>
            </button>
          }
        }
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .loading-box { padding: 2rem; text-align: center; color: #64748b; }
    .usage-strip {
      display: flex; flex-wrap: wrap; gap: 0.9rem; padding: 0.65rem 0.9rem;
      background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;
      font-size: 0.82rem; color: #334155; margin-bottom: 1rem;
    }
    .panel-box { display: flex; flex-direction: column; gap: 0.85rem; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.8rem; @media (max-width: 720px) { grid-template-columns: 1fr; } }
    .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.8rem; @media (max-width: 760px) { grid-template-columns: 1fr 1fr; } }
    .toggle-align { display: flex; align-items: flex-end; padding-bottom: 0.45rem; }
    .check-row { display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.84rem; font-weight: 600; cursor: pointer; }
    .checks-wrap { display: flex; flex-wrap: wrap; gap: 1rem 1.4rem; padding: 0.4rem 0; }
    .modules-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.9rem; background: #f8fafc; }
    .modules-head {
      display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.75rem;
      strong { display: block; color: #0f172a; }
      small { color: #64748b; font-size: 0.78rem; }
    }
    .quick-btns { display: flex; gap: 0.45rem; }
    .modules-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.55rem; @media (max-width: 680px) { grid-template-columns: 1fr; } }
    .mod-tile {
      display: flex; align-items: flex-start; gap: 0.55rem; padding: 0.55rem 0.7rem;
      background: #fff; border: 1px solid #cbd5e1; border-radius: 9px; cursor: pointer;
      strong { display: block; font-size: 0.84rem; color: #0f172a; }
      small { display: block; font-size: 0.73rem; color: #64748b; line-height: 1.3; }
      &.off { background: #fef2f2; border-color: #fecaca; strong { color: #991b1b; } }
    }
    .extend-row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; font-size: 0.84rem; font-weight: 600; }
    .actions-end { display: flex; justify-content: flex-end; padding-top: 0.35rem; }
    .compact-sel { min-width: 135px; padding: 0.35rem 0.5rem; font-size: 0.8rem; }
    .sub { font-size: 0.75rem; color: #64748b; }
    .row-actions { display: flex; gap: 0.35rem; align-items: center; }
    .reset-bar {
      display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap;
      padding: 0.75rem 0.9rem; border-radius: 10px; background: #eff6ff; border: 1px solid #bfdbfe;
      .pw-in { width: 200px; }
    }
  `]
})
export class AdminClientControlModalComponent implements OnChanges {
  private readonly adminApi = inject(AdminApiService);
  private readonly toast = inject(ToastService);

  @Input() open = false;
  @Input() businessId: string | null = null;
  @Input() plans: SubscriptionPlan[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() updated = new EventEmitter<void>();

  readonly tab = signal<ClientControlTab>('controls');
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly detail = signal<AdminBusinessDetail | null>(null);
  readonly modulesDraft = signal<AdminFeatureModule[]>([]);

  readonly Building2 = Building2;
  readonly SlidersHorizontal = SlidersHorizontal;
  readonly CreditCard = CreditCard;
  readonly Settings = Settings;
  readonly Users = Users;
  readonly Save = Save;
  readonly KeyRound = KeyRound;
  readonly UserCheck = UserCheck;
  readonly UserX = UserX;
  readonly ShieldCheck = ShieldCheck;

  // Tab 1: Controls
  ctrlName = '';
  ctrlOwnerName = '';
  ctrlEmail = '';
  ctrlPhone = '';
  ctrlCity = '';
  ctrlState = '';
  ctrlIsActive = true;
  ctrlMaxUsers: number | null = null;
  ctrlMaxProducts: number | null = null;
  ctrlNotes = '';

  // Tab 2: Subscription
  subPlanCode = '';
  subStatus = 'Active';
  subStartDate = '';
  subEndDate = '';
  subAutoRenew = true;

  // Tab 3: Settings
  setDisplayName = '';
  setEmail = '';
  setPhone = '';
  setCity = '';
  setState = '';
  setAddress = '';
  setLogoUrl = '';
  setTimeZone = 'Asia/Kolkata';
  setTaxLabel = 'GST';
  setDefaultTaxRate = 0;
  setGstin = '';
  setInvoicePrefix = 'INV';
  setFooterNote = '';
  setUpiId = '';
  setIsGst = false;
  setTaxInclusive = false;
  setEnableLoyalty = true;
  setLoyaltyEarn = 1;
  setLoyaltyValue = 1;
  setMaxCashierDiscount = 10;
  setManagerPin = '1234';
  setAutoReminders = false;

  // Tab 4: User drafts & reset password
  private readonly userDrafts = signal<Record<string, { role: string; branchId: string; verified: boolean }>>({});
  readonly resetUserTarget = signal<AdminClientUser | null>(null);
  resetNewPw = '';

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['open'] || changes['businessId']) && this.open && this.businessId) {
      this.tab.set('controls');
      this.resetUserTarget.set(null);
      this.loadDetail(this.businessId);
    }
  }

  private loadDetail(id: string): void {
    this.loading.set(true);
    this.adminApi.getBusinessDetail(id).subscribe({
      next: (d) => {
        this.applyDetail(d);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error('Failed to load client', extractApiError(err, 'Could not inspect client workspace.'));
      }
    });
  }

  private applyDetail(d: AdminBusinessDetail): void {
    this.detail.set(d);
    this.modulesDraft.set(d.modules.map((m) => ({ ...m })));

    this.ctrlName = d.name;
    this.ctrlOwnerName = d.ownerName;
    this.ctrlEmail = d.email;
    this.ctrlPhone = d.phone;
    this.ctrlCity = d.city;
    this.ctrlState = d.state;
    this.ctrlIsActive = d.isActive;
    this.ctrlMaxUsers = d.maxUsersOverride ?? null;
    this.ctrlMaxProducts = d.maxProductsOverride ?? null;
    this.ctrlNotes = d.adminNotes ?? '';

    this.subPlanCode = d.subscription?.planCode ?? this.plans[0]?.code ?? 'BASIC';
    this.subStatus = d.subscription?.status ?? 'Active';
    this.subStartDate = d.subscription ? d.subscription.startDate.slice(0, 10) : new Date().toISOString().slice(0, 10);
    this.subEndDate = d.subscription ? d.subscription.endDate.slice(0, 10) : new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    this.subAutoRenew = d.subscription?.autoRenew ?? true;

    const s = d.settings;
    this.setDisplayName = s?.businessDisplayName ?? d.name;
    this.setEmail = s?.email ?? d.email;
    this.setPhone = s?.phone ?? d.phone;
    this.setCity = s?.city ?? d.city;
    this.setState = s?.state ?? d.state;
    this.setAddress = s?.address ?? `${d.city}, ${d.state}`;
    this.setLogoUrl = s?.logoUrl ?? '';
    this.setTimeZone = s?.timeZoneId ?? 'Asia/Kolkata';
    this.setTaxLabel = s?.taxLabel ?? 'GST';
    this.setDefaultTaxRate = s?.defaultTaxRate ?? 0;
    this.setGstin = s?.gstin ?? '';
    this.setInvoicePrefix = s?.invoicePrefix ?? 'INV';
    this.setFooterNote = s?.invoiceFooterNote ?? '';
    this.setUpiId = s?.upiId ?? '';
    this.setIsGst = s?.isGstRegistered ?? false;
    this.setTaxInclusive = s?.isTaxInclusive ?? false;
    this.setEnableLoyalty = s?.enableLoyaltyPoints ?? true;
    this.setLoyaltyEarn = s?.loyaltyEarnPer100 ?? 1;
    this.setLoyaltyValue = s?.loyaltyPointValue ?? 1;
    this.setMaxCashierDiscount = s?.maxCashierDiscountPercent ?? 10;
    this.setManagerPin = s?.managerOverridePin ?? '';
    this.setAutoReminders = s?.autoDueRemindersEnabled ?? false;

    const drafts: Record<string, { role: string; branchId: string; verified: boolean }> = {};
    for (const u of d.users) {
      drafts[u.id] = { role: u.role, branchId: u.assignedBranchId ?? '', verified: u.emailVerified };
    }
    this.userDrafts.set(drafts);
  }

  toggleModule(key: string, enabled: boolean): void {
    this.modulesDraft.update((list) => list.map((m) => (m.key === key && !m.lockedByPlan ? { ...m, enabled } : m)));
  }

  setAllModules(enabled: boolean): void {
    this.modulesDraft.update((list) => list.map((m) => ({ ...m, enabled: m.lockedByPlan ? false : enabled })));
  }

  saveControls(): void {
    const id = this.detail()?.id;
    if (!id) return;
    this.saving.set(true);
    const disabledModules = this.modulesDraft().filter((m) => !m.enabled && !m.lockedByPlan).map((m) => m.key);
    this.adminApi.updateBusinessControls(id, {
      name: this.ctrlName,
      ownerName: this.ctrlOwnerName,
      email: this.ctrlEmail,
      phone: this.ctrlPhone,
      city: this.ctrlCity,
      state: this.ctrlState,
      isActive: this.ctrlIsActive,
      maxUsersOverride: this.ctrlMaxUsers ? Number(this.ctrlMaxUsers) : null,
      maxProductsOverride: this.ctrlMaxProducts ? Number(this.ctrlMaxProducts) : null,
      disabledModules,
      adminNotes: this.ctrlNotes || null
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.applyDetail(res);
        this.toast.success('Client controls updated', `${res.name} permissions & limits saved.`);
        this.updated.emit();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Update failed', extractApiError(err, 'Could not update client controls.'));
      }
    });
  }

  extendDays(days: number): void {
    const base = this.subEndDate ? new Date(`${this.subEndDate}T00:00:00Z`) : new Date();
    const effectiveBase = base.getTime() < Date.now() ? new Date() : base;
    effectiveBase.setUTCDate(effectiveBase.getUTCDate() + days);
    this.subEndDate = effectiveBase.toISOString().slice(0, 10);
    if (this.subStatus === 'Expired') this.subStatus = 'Active';
  }

  saveSubscription(): void {
    const id = this.detail()?.id;
    if (!id) return;
    this.saving.set(true);
    this.adminApi.updateBusinessSubscription(id, {
      planCode: this.subPlanCode,
      status: this.subStatus,
      startDate: `${this.subStartDate}T00:00:00Z`,
      endDate: `${this.subEndDate}T23:59:59Z`,
      autoRenew: this.subAutoRenew
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.applyDetail(res);
        this.toast.success('Subscription updated', `${res.subscription?.planName} (${res.subscription?.status})`);
        this.updated.emit();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Update failed', extractApiError(err, 'Could not update subscription.'));
      }
    });
  }

  saveSettings(): void {
    const id = this.detail()?.id;
    if (!id) return;
    this.saving.set(true);
    this.adminApi.updateBusinessSettings(id, {
      businessDisplayName: this.setDisplayName,
      address: this.setAddress,
      phone: this.setPhone,
      email: this.setEmail,
      logoUrl: this.setLogoUrl || null,
      isGstRegistered: this.setIsGst,
      isTaxInclusive: this.setTaxInclusive,
      gstin: this.setIsGst ? this.setGstin : null,
      taxLabel: this.setTaxLabel,
      defaultTaxRate: Number(this.setDefaultTaxRate) || 0,
      invoicePrefix: this.setInvoicePrefix,
      invoiceFooterNote: this.setFooterNote,
      timeZoneId: this.setTimeZone,
      city: this.setCity,
      state: this.setState,
      upiId: this.setUpiId || null,
      enableLoyaltyPoints: this.setEnableLoyalty,
      loyaltyEarnPer100: Number(this.setLoyaltyEarn) || 0,
      loyaltyPointValue: Number(this.setLoyaltyValue) || 0,
      maxCashierDiscountPercent: Number(this.setMaxCashierDiscount) || 0,
      managerOverridePin: this.setManagerPin || null,
      autoDueRemindersEnabled: this.setAutoReminders
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.applyDetail(res);
        this.toast.success('Client settings saved', res.name);
        this.updated.emit();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not update client store settings.'));
      }
    });
  }

  userDraftRole(u: AdminClientUser): string {
    return this.userDrafts()[u.id]?.role ?? u.role;
  }

  userDraftBranch(u: AdminClientUser): string {
    return this.userDrafts()[u.id]?.branchId ?? (u.assignedBranchId ?? '');
  }

  userDraftVerified(u: AdminClientUser): boolean {
    return this.userDrafts()[u.id]?.verified ?? u.emailVerified;
  }

  setDraftRole(userId: string, role: string): void {
    this.userDrafts.update((m) => ({ ...m, [userId]: { ...(m[userId] ?? { branchId: '', verified: true }), role } }));
  }

  setDraftBranch(userId: string, branchId: string): void {
    this.userDrafts.update((m) => ({ ...m, [userId]: { ...(m[userId] ?? { role: 'Cashier', verified: true }), branchId } }));
  }

  setDraftVerified(userId: string, verified: boolean): void {
    this.userDrafts.update((m) => ({ ...m, [userId]: { ...(m[userId] ?? { role: 'Cashier', branchId: '' }), verified } }));
  }

  saveUserAccess(u: AdminClientUser): void {
    const bizId = this.detail()?.id;
    if (!bizId) return;
    const draft = this.userDrafts()[u.id];
    if (!draft) return;
    this.saving.set(true);
    this.adminApi.updateClientUserAccess(bizId, u.id, {
      role: draft.role,
      assignedBranchId: draft.branchId || null,
      emailVerified: draft.verified
    }).subscribe({
      next: (updatedUser) => {
        this.saving.set(false);
        this.detail.update((d) => d ? { ...d, users: d.users.map((x) => (x.id === updatedUser.id ? updatedUser : x)) } : d);
        this.toast.success('User access updated', updatedUser.fullName);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Failed', extractApiError(err, 'Could not update user access.'));
      }
    });
  }

  toggleUserStatus(u: AdminClientUser): void {
    const bizId = this.detail()?.id;
    if (!bizId) return;
    this.adminApi.updateClientUserStatus(bizId, u.id, !u.isActive).subscribe({
      next: (updatedUser) => {
        this.detail.update((d) => d ? { ...d, users: d.users.map((x) => (x.id === updatedUser.id ? updatedUser : x)) } : d);
        this.toast.success(updatedUser.isActive ? 'User activated' : 'User deactivated', updatedUser.fullName);
        this.updated.emit();
      },
      error: (err) => this.toast.error('Failed', extractApiError(err, 'Could not update user status.'))
    });
  }

  openResetPw(u: AdminClientUser): void {
    this.resetUserTarget.set(u);
    this.resetNewPw = '';
  }

  submitResetPw(): void {
    const bizId = this.detail()?.id;
    const target = this.resetUserTarget();
    if (!bizId || !target || this.resetNewPw.length < 8) return;
    this.saving.set(true);
    this.adminApi.resetClientUserPassword(bizId, target.id, this.resetNewPw).subscribe({
      next: () => {
        this.saving.set(false);
        this.resetUserTarget.set(null);
        this.resetNewPw = '';
        this.toast.success('Password reset', `Active sessions revoked for ${target.fullName}.`);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Reset failed', extractApiError(err, 'Could not reset password.'));
      }
    });
  }
}
