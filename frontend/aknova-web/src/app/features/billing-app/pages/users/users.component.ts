import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  Activity,
  ChevronDown,
  KeyRound,
  LucideAngularModule,
  Pencil,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX
} from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { RolePermissionMatrix, StaffActivitySummary, TenantUser, UserRole, UserSeatUsage } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [DatePipe, FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Users &amp; Role Management</h1>
        <p>Manage store staff, customize View/Edit permissions per role, track seats, and audit team activity.</p>
      </div>
      <div class="head-actions">
        @if (seatUsage()) {
          <span class="seat-pill" [class.full]="seatUsage()!.activeUsers >= seatUsage()!.maxUsers">
            Active Seats: <strong>{{ seatUsage()!.activeUsers }} / {{ seatUsage()!.maxUsers }}</strong> ({{ seatUsage()!.planName }})
          </span>
        }
        @if (canEditUsers) {
          <button type="button" class="btn btn-primary" (click)="openCreate()">
            <lucide-icon [img]="UserPlus" [size]="16" />
            <span>Add Staff</span>
          </button>
        }
      </div>
    </div>

    <div class="card filter-bar">
      <div class="search-wrap">
        <lucide-icon [img]="Search" [size]="15" class="search-icon" />
        <input
          type="text"
          class="form-control"
          placeholder="Search name, email, or phone..."
          [ngModel]="searchTerm()"
          (ngModelChange)="searchTerm.set($event)" />
      </div>
      <select class="form-control filter-sel" [ngModel]="roleFilter()" (ngModelChange)="roleFilter.set($event)">
        <option value="">All Roles</option>
        <option value="BusinessOwner">BusinessOwner</option>
        <option value="Manager">Manager</option>
        <option value="Cashier">Cashier</option>
        <option value="InventoryClerk">InventoryClerk</option>
        <option value="Accountant">Accountant</option>
      </select>
      <select class="form-control filter-sel" [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event)">
        <option value="">All Statuses</option>
        <option value="active">Active Only</option>
        <option value="inactive">Inactive Only</option>
      </select>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Staff Member</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Role</th>
            <th>Last Login</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          @for (u of filteredUsers(); track u.id) {
            <tr>
              <td>
                <strong>{{ u.fullName }}</strong>
                @if (u.hasCounterPin) {
                  <span class="pin-badge">Counter PIN</span>
                }
              </td>
              <td>{{ u.email }}</td>
              <td>{{ u.phone }}</td>
              <td><span class="badge badge-purple">{{ u.role }}</span></td>
              <td>{{ u.lastLoginAt ? (u.lastLoginAt | date:'dd MMM, h:mm a') : 'Never' }}</td>
              <td>
                <span class="badge" [class.badge-success]="u.isActive" [class.badge-danger]="!u.isActive">
                  {{ u.isActive ? 'Active' : 'Inactive' }}
                </span>
              </td>
              <td>
                <div class="row-actions">
                  <button
                    type="button"
                    class="btn btn-outline btn-icon-sm"
                    appTooltip="View Bills & Shift Activity"
                    (click)="openActivity(u)">
                    <lucide-icon [img]="Activity" [size]="15" />
                  </button>
                  @if (canEditUsers && u.role !== 'BusinessOwner') {
                    <button
                      type="button"
                      class="btn btn-outline btn-icon-sm"
                      appTooltip="Edit Name, Role & Counter PIN"
                      (click)="openEdit(u)">
                      <lucide-icon [img]="Pencil" [size]="15" />
                    </button>
                    <button
                      type="button"
                      class="btn btn-outline btn-icon-sm"
                      appTooltip="Reset Password & Revoke Sessions"
                      (click)="openResetPassword(u)">
                      <lucide-icon [img]="KeyRound" [size]="15" />
                    </button>
                  }
                  @if (canEditUsers && u.id !== currentUserId) {
                    <button
                      type="button"
                      class="btn btn-outline btn-icon-sm"
                      [appTooltip]="u.isActive ? 'Deactivate User & Revoke Session' : 'Re-Activate User'"
                      (click)="toggleStatus(u)">
                      <lucide-icon [img]="u.isActive ? UserX : UserCheck" [size]="15" />
                    </button>
                  } @else if (u.id === currentUserId) {
                    <span class="self-tag">You</span>
                  }
                </div>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty-row">No staff members match the active filters.</td></tr>
          }
        </tbody>
      </table>
    </div>

    <div class="card matrix-card">
      <button type="button" class="matrix-toggle" (click)="showMatrix.set(!showMatrix())">
        <span class="matrix-title">
          <lucide-icon [img]="ShieldCheck" [size]="17" />
          <strong>Editable Role Permissions (View &amp; Edit per Module)</strong>
        </span>
        <lucide-icon [img]="ChevronDown" [size]="16" class="chevron" [class.rotated]="showMatrix()" />
      </button>

      @if (showMatrix() && permissionMatrix()) {
        <div class="role-perm-toolbar">
          <div class="role-tabs">
            @for (rc of permissionMatrix()!.roles; track rc.roleName) {
              <button
                type="button"
                class="role-tab"
                [class.active]="selectedRole() === rc.roleName"
                (click)="selectRoleForEdit(rc.roleName)">
                <span>{{ rc.roleName }}</span>
                @if (rc.isCustomized) {
                  <span class="custom-dot">Custom</span>
                }
              </button>
            }
          </div>
          <small class="owner-note">BusinessOwner always keeps full View + Edit access.</small>
        </div>

        <div class="table-wrapper" style="margin-top: 0.75rem">
          <table class="data-table matrix-table">
            <thead>
              <tr>
                <th>Module</th>
                <th>Description</th>
                <th style="width:90px;text-align:center">View</th>
                <th style="width:90px;text-align:center">Edit</th>
              </tr>
            </thead>
            <tbody>
              @for (mod of permissionMatrix()!.modules; track mod.key) {
                <tr>
                  <td><strong>{{ mod.label }}</strong></td>
                  <td style="color:#64748b">{{ mod.description }}</td>
                  <td style="text-align:center">
                    <input
                      type="checkbox"
                      class="perm-check"
                      [checked]="draftPermissions().has(mod.viewPermission)"
                      [disabled]="!canEditUsers"
                      (change)="toggleModulePermission(mod.viewPermission, mod.editPermission, 'view', $any($event.target).checked)" />
                  </td>
                  <td style="text-align:center">
                    <input
                      type="checkbox"
                      class="perm-check"
                      [checked]="draftPermissions().has(mod.editPermission)"
                      [disabled]="!canEditUsers"
                      (change)="toggleModulePermission(mod.viewPermission, mod.editPermission, 'edit', $any($event.target).checked)" />
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        @if (canEditUsers) {
          <div class="perm-actions">
            @if (selectedRoleConfig()?.isCustomized) {
              <button type="button" class="btn btn-outline btn-sm" [disabled]="savingPermissions()" (click)="resetSelectedRolePermissions()">
                <lucide-icon [img]="RotateCcw" [size]="14" />
                <span>Reset {{ selectedRole() }} to Default</span>
              </button>
            }
            <button type="button" class="btn btn-primary btn-sm" [disabled]="savingPermissions() || !permissionsDirty()" (click)="saveSelectedRolePermissions()">
              <lucide-icon [img]="Save" [size]="14" />
              <span>{{ savingPermissions() ? 'Saving...' : 'Save ' + selectedRole() + ' Permissions' }}</span>
            </button>
          </div>
        }
      }
    </div>

    <!-- Create / Edit Staff Modal -->
    <app-modal
      [open]="modalOpen()"
      [title]="editingUser() ? 'Edit Staff Member' : 'Add Staff Member'"
      [subtitle]="editingUser() ? 'Changing a role immediately revokes old login sessions.' : 'Assign a store role and optional counter PIN for quick switching.'"
      (closed)="modalOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="saveUser()">
        <div class="form-group"><label>Full Name *</label><input type="text" class="form-control" formControlName="fullName" /></div>
        @if (!editingUser()) {
          <div class="form-group"><label>Email *</label><input type="email" class="form-control" formControlName="email" /></div>
        }
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" formControlName="phone" /></div>
        <div class="form-group">
          <label>Role *</label>
          <select class="form-control" formControlName="role">
            <option value="Cashier">Cashier (POS Billing, Quotations &amp; Shift Close)</option>
            <option value="Manager">Manager (Catalog, Inventory, Purchases &amp; Reports)</option>
            <option value="InventoryClerk">InventoryClerk (Products, Stock Batches &amp; Purchases)</option>
            <option value="Accountant">Accountant (Read-Only Reports, GST/ITC Exports &amp; Audit Logs)</option>
          </select>
        </div>
        @if (!editingUser()) {
          <div class="form-group"><label>Initial Password (min 8 chars) *</label><input type="password" class="form-control" formControlName="password" /></div>
        }
        <div class="form-group">
          <label>{{ editingUser() ? 'Update Counter Quick-Switch PIN (4-6 digits, optional)' : 'Counter Quick-Switch PIN (4-6 digits, optional)' }}</label>
          <input type="password" maxlength="6" class="form-control" formControlName="counterPin" placeholder="Leave blank to keep unchanged" />
        </div>
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          {{ saving() ? 'Saving...' : editingUser() ? 'Save Changes' : 'Create Staff Account' }}
        </button>
      </form>
    </app-modal>

    <!-- Reset Password Modal -->
    <app-modal
      [open]="!!resetTarget()"
      [title]="'Reset Password — ' + (resetTarget()?.fullName || '')"
      subtitle="Immediately signs out existing sessions for this user."
      maxWidth="420px"
      (closed)="resetTarget.set(null)">
      <form (ngSubmit)="submitResetPassword()">
        <div class="form-group">
          <label>New Temporary Password (min 8 chars) *</label>
          <input type="password" class="form-control" [(ngModel)]="resetPasswordValue" name="resetPasswordValue" minlength="8" required />
        </div>
        <button type="submit" class="btn btn-primary" [disabled]="saving() || resetPasswordValue.length < 8">
          {{ saving() ? 'Updating...' : 'Reset Password & Revoke Sessions' }}
        </button>
      </form>
    </app-modal>

    <!-- Staff Activity Modal -->
    <app-modal
      [open]="!!activitySummary() || activityLoading()"
      [title]="'Staff Activity — ' + (activitySummary()?.fullName || 'Loading...')"
      [subtitle]="activitySummary() ? activitySummary()!.role + ' performance snapshot' : ''"
      maxWidth="640px"
      (closed)="activitySummary.set(null)">
      @if (activityLoading()) {
        <p class="empty-row">Loading activity...</p>
      } @else if (activitySummary()) {
        <div class="activity-kpis">
          <div class="act-kpi"><small>Bills Generated</small><strong>{{ activitySummary()!.invoiceCount }}</strong></div>
          <div class="act-kpi"><small>Net Billed Volume</small><strong>{{ activitySummary()!.totalSalesAmount | inr:true }}</strong></div>
          <div class="act-kpi"><small>Shift Z-Reports</small><strong>{{ activitySummary()!.shiftCloseCount }}</strong></div>
        </div>
        @if (activitySummary()!.recentInvoices.length > 0) {
          <h3 class="act-sub">Recent Bills</h3>
          <div class="act-list">
            @for (inv of activitySummary()!.recentInvoices; track inv.id) {
              <div class="act-row">
                <span><strong>{{ inv.invoiceNumber }}</strong> • {{ inv.invoiceDate | date:'dd MMM, h:mm a' }}</span>
                <span>{{ inv.grandTotal | inr:true }} ({{ inv.status }})</span>
              </div>
            }
          </div>
        } @else {
          <p class="empty-row">No invoices created by this staff member yet.</p>
        }
      }
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .head-actions { display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; }
    .seat-pill { padding: 0.4rem 0.75rem; border-radius: 999px; background: #eff6ff; border: 1px solid #bfdbfe; color: #1e3a8a; font-size: 0.82rem; &.full { background: #fef3c7; border-color: #fde68a; color: #92400e; } }
    .filter-bar { display: flex; gap: 0.75rem; flex-wrap: wrap; padding: 0.85rem 1rem; margin-bottom: 1rem; align-items: center; }
    .search-wrap { position: relative; flex: 1; min-width: 210px; .search-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.2rem; } }
    .filter-sel { width: 170px; @media (max-width: 600px) { width: 100%; } }
    .pin-badge { margin-left: 0.4rem; padding: 0.12rem 0.45rem; border-radius: 999px; background: #ecfdf5; color: #047857; font-size: 0.68rem; font-weight: 700; }
    .row-actions { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; }
    .self-tag { font-size: 0.78rem; color: #64748b; padding-left: 0.2rem; }
    .empty-row { text-align: center; padding: 1.5rem; color: #64748b; }
    .matrix-card { margin-top: 1.25rem; }
    .matrix-toggle { width: 100%; display: flex; justify-content: space-between; align-items: center; background: transparent; border: none; padding: 0; cursor: pointer; color: #0f172a; }
    .matrix-title { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.98rem; }
    .chevron { transition: transform 0.18s ease; &.rotated { transform: rotate(180deg); } }
    .matrix-table td, .matrix-table th { font-size: 0.82rem; }
    .role-perm-toolbar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.9rem; }
    .role-tabs { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .role-tab {
      display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.4rem 0.85rem; border-radius: 999px;
      border: 1px solid #cbd5e1; background: #fff; font-size: 0.82rem; font-weight: 600; color: #334155; cursor: pointer;
      &.active { background: #1e3a8a; border-color: #1e3a8a; color: #fff; .custom-dot { background: rgba(255,255,255,0.22); color: #fff; } }
    }
    .custom-dot { padding: 0.08rem 0.42rem; border-radius: 999px; background: #fef3c7; color: #92400e; font-size: 0.68rem; }
    .owner-note { color: #64748b; font-size: 0.78rem; }
    .perm-check { width: 16px; height: 16px; accent-color: #6d28d9; cursor: pointer; }
    .perm-actions { display: flex; justify-content: flex-end; gap: 0.6rem; margin-top: 0.85rem; flex-wrap: wrap; }
    .activity-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; margin-bottom: 1rem; }
    .act-kpi { padding: 0.7rem; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; small { display: block; color: #64748b; font-size: 0.75rem; } strong { font-size: 1.15rem; color: #1e3a8a; } }
    .act-sub { margin: 0 0 0.5rem; font-size: 0.9rem; color: #334155; }
    .act-list { display: flex; flex-direction: column; gap: 0.4rem; max-height: 220px; overflow-y: auto; }
    .act-row { display: flex; justify-content: space-between; font-size: 0.84rem; padding: 0.45rem 0.65rem; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0; }
  `]
})
export class UsersComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly users = signal<TenantUser[]>([]);
  readonly seatUsage = signal<UserSeatUsage | null>(null);
  readonly searchTerm = signal('');
  readonly roleFilter = signal<string>('');
  readonly statusFilter = signal<string>('');
  readonly showMatrix = signal(true);

  readonly permissionMatrix = signal<RolePermissionMatrix | null>(null);
  readonly selectedRole = signal<UserRole>('Cashier');
  readonly draftPermissions = signal<Set<string>>(new Set());
  readonly savingPermissions = signal(false);

  readonly modalOpen = signal(false);
  readonly editingUser = signal<TenantUser | null>(null);
  readonly saving = signal(false);

  readonly resetTarget = signal<TenantUser | null>(null);
  resetPasswordValue = '';

  readonly activityLoading = signal(false);
  readonly activitySummary = signal<StaffActivitySummary | null>(null);

  readonly UserPlus = UserPlus;
  readonly UserCheck = UserCheck;
  readonly UserX = UserX;
  readonly Pencil = Pencil;
  readonly KeyRound = KeyRound;
  readonly Activity = Activity;
  readonly Search = Search;
  readonly ShieldCheck = ShieldCheck;
  readonly ChevronDown = ChevronDown;
  readonly Save = Save;
  readonly RotateCcw = RotateCcw;

  readonly selectedRoleConfig = computed(() =>
    this.permissionMatrix()?.roles.find((r) => r.roleName === this.selectedRole()) ?? null
  );

  readonly permissionsDirty = computed(() => {
    const saved = this.selectedRoleConfig()?.permissions ?? [];
    const draft = this.draftPermissions();
    if (saved.length !== draft.size) return true;
    return saved.some((p) => !draft.has(p));
  });

  readonly filteredUsers = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const role = this.roleFilter();
    const status = this.statusFilter();
    return this.users().filter((u) => {
      if (role && u.role !== role) return false;
      if (status === 'active' && !u.isActive) return false;
      if (status === 'inactive' && u.isActive) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q)
      );
    });
  });

  get currentUserId(): string | undefined {
    return this.auth.user()?.id;
  }

  get canEditUsers(): boolean {
    return this.auth.hasPermission('users.edit');
  }

  readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required]],
    role: ['Cashier' as UserRole, [Validators.required]],
    password: [''],
    counterPin: ['', [Validators.pattern(/^(\d{4,6})?$/)]]
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.getUsers().subscribe((res) => this.users.set(res));
    this.api.getUserSeatUsage().subscribe((u) => this.seatUsage.set(u));
    this.api.getRolePermissions().subscribe((m) => {
      this.permissionMatrix.set(m);
      this.syncDraftFromRole(this.selectedRole());
    });
  }

  openCreate(): void {
    this.editingUser.set(null);
    this.form.controls.email.setValidators([Validators.required, Validators.email]);
    this.form.controls.password.setValidators([Validators.required, Validators.minLength(8)]);
    this.form.reset({ fullName: '', email: '', phone: '', role: 'Cashier', password: '', counterPin: '' });
    this.modalOpen.set(true);
  }

  openEdit(u: TenantUser): void {
    this.editingUser.set(u);
    this.form.controls.email.clearValidators();
    this.form.controls.password.clearValidators();
    this.form.reset({
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      role: u.role,
      password: '',
      counterPin: ''
    });
    this.modalOpen.set(true);
  }

  saveUser(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const val = this.form.getRawValue();
    const pin = val.counterPin.trim() || undefined;
    const editing = this.editingUser();

    const req$ = editing
      ? this.api.updateUser(editing.id, { fullName: val.fullName, phone: val.phone, role: val.role, counterPin: pin })
      : this.api.createUser({
        fullName: val.fullName,
        email: val.email,
        phone: val.phone,
        role: val.role,
        password: val.password,
        counterPin: pin
      });

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success(editing ? 'Staff account updated' : 'Staff account created');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', err?.error?.detail || 'Could not save user.');
      }
    });
  }

  openResetPassword(u: TenantUser): void {
    this.resetPasswordValue = '';
    this.resetTarget.set(u);
  }

  submitResetPassword(): void {
    const target = this.resetTarget();
    if (!target || this.resetPasswordValue.length < 8) return;
    this.saving.set(true);
    this.api.resetUserPassword(target.id, this.resetPasswordValue).subscribe({
      next: () => {
        this.saving.set(false);
        this.resetTarget.set(null);
        this.toast.success('Password reset', `Existing sessions for ${target.fullName} were revoked.`);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Reset failed', err?.error?.detail || 'Could not reset password.');
      }
    });
  }

  openActivity(u: TenantUser): void {
    this.activitySummary.set(null);
    this.activityLoading.set(true);
    this.api.getUserActivity(u.id).subscribe({
      next: (res) => {
        this.activityLoading.set(false);
        this.activitySummary.set(res);
      },
      error: () => {
        this.activityLoading.set(false);
        this.toast.error('Load failed', 'Could not fetch staff activity.');
      }
    });
  }

  toggleStatus(user: TenantUser): void {
    this.api.updateUserStatus(user.id, !user.isActive).subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((u) => (u.id === updated.id ? updated : u)));
        this.api.getUserSeatUsage().subscribe((u) => this.seatUsage.set(u));
        this.toast.info(
          updated.isActive ? 'User activated' : 'User deactivated',
          updated.isActive ? `${updated.fullName} can sign in again.` : `${updated.fullName}'s active sessions were revoked.`
        );
      },
      error: (err) => this.toast.error('Update failed', err?.error?.detail || 'Could not update status.')
    });
  }

  selectRoleForEdit(role: UserRole): void {
    this.selectedRole.set(role);
    this.syncDraftFromRole(role);
  }

  private syncDraftFromRole(role: UserRole): void {
    const cfg = this.permissionMatrix()?.roles.find((r) => r.roleName === role);
    this.draftPermissions.set(new Set(cfg?.permissions ?? []));
  }

  toggleModulePermission(viewKey: string, editKey: string, kind: 'view' | 'edit', checked: boolean): void {
    this.draftPermissions.update((prev) => {
      const next = new Set(prev);
      if (kind === 'edit') {
        if (checked) {
          next.add(editKey);
          next.add(viewKey);
        } else {
          next.delete(editKey);
        }
      } else {
        if (checked) {
          next.add(viewKey);
        } else {
          next.delete(viewKey);
          next.delete(editKey);
        }
      }
      return next;
    });
  }

  saveSelectedRolePermissions(): void {
    if (this.savingPermissions()) return;
    this.savingPermissions.set(true);
    const role = this.selectedRole();
    this.api.updateRolePermissions(role, Array.from(this.draftPermissions())).subscribe({
      next: (updated) => {
        this.savingPermissions.set(false);
        this.permissionMatrix.update((m) =>
          m ? { ...m, roles: m.roles.map((r) => (r.roleName === updated.roleName ? updated : r)) } : m
        );
        this.syncDraftFromRole(role);
        this.auth.refreshProfile().subscribe({ error: () => {} });
        this.toast.success('Role permissions saved', `${role} access rules updated live.`);
      },
      error: (err) => {
        this.savingPermissions.set(false);
        this.toast.error('Save failed', err?.error?.detail || 'Could not update role permissions.');
      }
    });
  }

  resetSelectedRolePermissions(): void {
    if (this.savingPermissions()) return;
    this.savingPermissions.set(true);
    const role = this.selectedRole();
    this.api.resetRolePermissions(role).subscribe({
      next: (updated) => {
        this.savingPermissions.set(false);
        this.permissionMatrix.update((m) =>
          m ? { ...m, roles: m.roles.map((r) => (r.roleName === updated.roleName ? updated : r)) } : m
        );
        this.syncDraftFromRole(role);
        this.auth.refreshProfile().subscribe({ error: () => {} });
        this.toast.info('Reset to default', `${role} restored to default permissions.`);
      },
      error: (err) => {
        this.savingPermissions.set(false);
        this.toast.error('Reset failed', err?.error?.detail || 'Could not reset permissions.');
      }
    });
  }
}
