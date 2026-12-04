import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  Activity,
  KeyRound,
  Lock,
  LucideAngularModule,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users
} from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { RolePermissionConfig, RolePermissionMatrix, StaffActivitySummary, TenantUser, UserRole, UserSeatUsage } from '../../../../core/models/api.models';
import { extractApiError } from '../../../../core/utils/api-error';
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
        <h1>Users &amp; Roles</h1>
        <p>Manage staff members, create custom roles, and customize View &amp; Edit access per module.</p>
      </div>
      <div class="head-actions">
        @if (seatUsage()) {
          <span class="seat-pill" [class.full]="seatUsage()!.activeUsers >= seatUsage()!.maxUsers">
            Active Seats: <strong>{{ seatUsage()!.activeUsers }} / {{ seatUsage()!.maxUsers }}</strong> ({{ seatUsage()!.planName }})
          </span>
        }
        @if (canEditUsers) {
          @if (activeTab() === 'users') {
            <button type="button" class="btn btn-primary" (click)="openCreateUser()">
              <lucide-icon [img]="UserPlus" [size]="16" />
              <span>Add Staff</span>
            </button>
          } @else {
            <button type="button" class="btn btn-primary" (click)="openCreateRole()">
              <lucide-icon [img]="Plus" [size]="16" />
              <span>Create Role</span>
            </button>
          }
        }
      </div>
    </div>

    <div class="view-tabs">
      <button type="button" [class.active]="activeTab() === 'users'" (click)="activeTab.set('users')">
        <lucide-icon [img]="UsersIcon" [size]="15" />
        <span>Staff Users ({{ users().length }})</span>
      </button>
      <button type="button" [class.active]="activeTab() === 'roles'" (click)="activeTab.set('roles')">
        <lucide-icon [img]="ShieldCheck" [size]="15" />
        <span>Roles &amp; Permissions ({{ (permissionMatrix()?.roles?.length || 0) }})</span>
      </button>
    </div>

    @if (activeTab() === 'users') {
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
        <label class="inline-filter">
          <span>Role</span>
          <select class="form-control filter-sel" [ngModel]="roleFilter()" (ngModelChange)="roleFilter.set($event)">
            <option value="">All Roles</option>
            <option value="BusinessOwner">BusinessOwner</option>
            @for (rc of permissionMatrix()?.roles ?? []; track rc.roleName) {
              <option [value]="rc.roleName">{{ rc.roleName }}</option>
            }
          </select>
        </label>
        <label class="inline-filter">
          <span>Status</span>
          <select class="form-control filter-sel" [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event)">
            <option value="">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </label>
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
                <td>
                  <span class="badge badge-purple">{{ u.role }}</span>
                  @if (u.assignedBranchName) {
                    <span class="badge badge-navy" style="margin-left:0.3rem">{{ u.assignedBranchName }}</span>
                  }
                </td>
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
                        (click)="openEditUser(u)">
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
              <tr>
                <td colspan="7" class="empty-row">
                  {{ usersLoading() ? 'Loading staff members...' : 'No staff members match the active filters.' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <div class="roles-layout">
        <div class="card role-list-card">
          <div class="role-list-head">
            <strong>Store Roles</strong>
            @if (canEditUsers) {
              <button type="button" class="btn btn-outline btn-sm" (click)="openCreateRole()">
                <lucide-icon [img]="Plus" [size]="13" />
                <span>New</span>
              </button>
            }
          </div>

          <div class="role-item locked">
            <div class="role-item-top">
              <strong>BusinessOwner</strong>
              <span class="role-tag system"><lucide-icon [img]="Lock" [size]="11" /> Full Access</span>
            </div>
            <small>Owner always keeps full View &amp; Edit access across all modules.</small>
          </div>

          @for (rc of permissionMatrix()?.roles ?? []; track rc.roleName) {
            <button
              type="button"
              class="role-item"
              [class.active]="selectedRole() === rc.roleName"
              (click)="selectRoleForEdit(rc.roleName)">
              <div class="role-item-top">
                <strong>{{ rc.roleName }}</strong>
                <span class="role-tag" [class.custom]="rc.isCustom" [class.modified]="!rc.isCustom && rc.isCustomized">
                  {{ rc.isCustom ? 'Custom' : rc.isCustomized ? 'Modified' : 'Default' }}
                </span>
              </div>
              <small>{{ rc.description || 'Store staff role' }} • {{ rc.assignedUserCount ?? 0 }} user(s)</small>
            </button>
          }
        </div>

        @if (permissionMatrix() && selectedRoleConfig()) {
          <div class="card role-editor-card">
            <div class="role-editor-head">
              <div>
                <div class="editor-title-row">
                  <h2>{{ selectedRoleConfig()!.roleName }}</h2>
                  @if (selectedRoleConfig()!.isCustom) {
                    <span class="badge badge-purple">Custom Role</span>
                  } @else if (selectedRoleConfig()!.isCustomized) {
                    <span class="badge badge-warning">Customized Default</span>
                  }
                </div>
                <p>{{ selectedRoleConfig()!.description || 'Configure View and Edit module access for this role.' }}</p>
              </div>
              @if (canEditUsers) {
                <div class="editor-actions">
                  @if (selectedRoleConfig()!.isCustom) {
                    <button type="button" class="btn btn-outline btn-sm" (click)="openEditRoleModal(selectedRoleConfig()!)">
                      <lucide-icon [img]="Pencil" [size]="14" />
                      <span>Rename / Edit</span>
                    </button>
                    <button
                      type="button"
                      class="btn btn-danger btn-sm"
                      [disabled]="(selectedRoleConfig()!.assignedUserCount ?? 0) > 0 || savingPermissions()"
                      [appTooltip]="(selectedRoleConfig()!.assignedUserCount ?? 0) > 0 ? 'Reassign users from this role before deleting' : 'Delete Custom Role'"
                      (click)="deleteSelectedCustomRole()">
                      <lucide-icon [img]="Trash2" [size]="14" />
                      <span>Delete</span>
                    </button>
                  } @else if (selectedRoleConfig()!.isCustomized) {
                    <button type="button" class="btn btn-outline btn-sm" [disabled]="savingPermissions()" (click)="resetSelectedRolePermissions()">
                      <lucide-icon [img]="RotateCcw" [size]="14" />
                      <span>Reset Default</span>
                    </button>
                  }
                  <button type="button" class="btn btn-primary btn-sm" [disabled]="savingPermissions() || !permissionsDirty()" (click)="saveSelectedRolePermissions()">
                    <lucide-icon [img]="Save" [size]="14" />
                    <span>{{ savingPermissions() ? 'Saving...' : 'Save Access' }}</span>
                  </button>
                </div>
              }
            </div>

            <div class="table-wrapper">
              <table class="data-table matrix-table">
                <thead>
                  <tr>
                    <th>Module</th>
                    <th>Capabilities</th>
                    <th style="width:84px;text-align:center">View</th>
                    <th style="width:84px;text-align:center">Edit</th>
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
          </div>
        }
      </div>
    }

    <!-- Create / Edit Staff Modal -->
    <app-modal
      [open]="modalOpen()"
      [title]="editingUser() ? 'Edit Staff Member' : 'Add Staff Member'"
      [subtitle]="editingUser() ? 'Changing a role immediately revokes old login sessions.' : 'Assign a store or custom role and optional counter PIN.'"
      (closed)="modalOpen.set(false)">
      <form id="staffUserForm" [formGroup]="form" (ngSubmit)="saveUser()">
        <div class="form-group"><label>Full Name *</label><input type="text" class="form-control" formControlName="fullName" /></div>
        @if (!editingUser()) {
          <div class="form-group"><label>Email *</label><input type="email" class="form-control" formControlName="email" /></div>
        }
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" formControlName="phone" /></div>
        <div class="form-group">
          <label>Role *</label>
          <select class="form-control" formControlName="role">
            @for (rc of permissionMatrix()?.roles ?? []; track rc.roleName) {
              <option [value]="rc.roleName">{{ rc.roleName }}{{ rc.isCustom ? ' (Custom)' : '' }}</option>
            }
          </select>
        </div>
        @if (auth.hasFeature('branches')) {
          <div class="form-group">
            <label>Assigned Store Branch Lock (Optional)</label>
            <select class="form-control" formControlName="assignedBranchId">
              <option value="">All Branches (Unrestricted)</option>
              @for (b of branchCtx.branches(); track b.id) {
                <option [value]="b.id">Lock to {{ b.name }} ({{ b.code }})</option>
              }
            </select>
          </div>
        }
        @if (!editingUser()) {
          <div class="form-group"><label>Initial Password (min 8 chars) *</label><input type="password" class="form-control" formControlName="password" /></div>
        }
        <div class="form-group">
          <label>{{ editingUser() ? 'Update Counter Quick-Switch PIN (4-6 digits, optional)' : 'Counter Quick-Switch PIN (4-6 digits, optional)' }}</label>
          <input type="password" maxlength="6" class="form-control" formControlName="counterPin" placeholder="Leave blank to keep unchanged" />
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="modalOpen.set(false)">Cancel</button>
        <button type="submit" form="staffUserForm" class="btn btn-primary" [disabled]="saving()">
          {{ saving() ? 'Saving...' : editingUser() ? 'Save Changes' : 'Create Staff Account' }}
        </button>
      </ng-container>
    </app-modal>

    <!-- Create / Rename Custom Role Modal -->
    <app-modal
      [open]="roleModalOpen()"
      [title]="editingRoleName() ? 'Edit Custom Role — ' + editingRoleName() : 'Create Custom Role'"
      subtitle="Give the role a name, choose a starter template, then toggle View/Edit access."
      maxWidth="460px"
      (closed)="roleModalOpen.set(false)">
      <form id="customRoleForm" (ngSubmit)="saveCustomRoleModal()">
        <div class="form-group">
          <label>Role Name *</label>
          <input type="text" class="form-control" [(ngModel)]="roleFormName" name="roleFormName" maxlength="50" placeholder="e.g. Shift Supervisor" required />
        </div>
        <div class="form-group">
          <label>Description</label>
          <input type="text" class="form-control" [(ngModel)]="roleFormDesc" name="roleFormDesc" maxlength="250" placeholder="e.g. Senior cashier with refund approval" />
        </div>
        @if (!editingRoleName()) {
          <div class="form-group">
            <label>Copy Initial Permissions From</label>
            <select class="form-control" [(ngModel)]="roleTemplateSource" name="roleTemplateSource">
              <option value="">Blank (None — Pick manually after creating)</option>
              @for (rc of permissionMatrix()?.roles ?? []; track rc.roleName) {
                <option [value]="rc.roleName">{{ rc.roleName }}</option>
              }
            </select>
          </div>
        }
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="roleModalOpen.set(false)">Cancel</button>
        <button type="submit" form="customRoleForm" class="btn btn-primary" [disabled]="savingPermissions() || roleFormName.trim().length < 2">
          {{ savingPermissions() ? 'Saving...' : editingRoleName() ? 'Update Role' : 'Create Role' }}
        </button>
      </ng-container>
    </app-modal>

    <!-- Reset Password Modal -->
    <app-modal
      [open]="!!resetTarget()"
      [title]="'Reset Password — ' + (resetTarget()?.fullName || '')"
      subtitle="Immediately signs out existing sessions for this user."
      maxWidth="420px"
      (closed)="resetTarget.set(null)">
      <form id="resetUserPwForm" (ngSubmit)="submitResetPassword()">
        <div class="form-group">
          <label>New Temporary Password (min 8 chars) *</label>
          <input type="password" class="form-control" [(ngModel)]="resetPasswordValue" name="resetPasswordValue" minlength="8" required />
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="resetTarget.set(null)">Cancel</button>
        <button type="submit" form="resetUserPwForm" class="btn btn-primary" [disabled]="saving() || resetPasswordValue.length < 8">
          {{ saving() ? 'Updating...' : 'Reset Password & Revoke Sessions' }}
        </button>
      </ng-container>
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
    .view-tabs {
      display: flex; gap: 0.5rem; margin-bottom: 1rem; flex-wrap: wrap;
      button {
        display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.52rem 1rem; border-radius: 10px;
        border: 1px solid #cbd5e1; background: #fff; font-weight: 600; font-size: 0.86rem; color: #475569; cursor: pointer;
        &.active { background: #1e3a8a; border-color: #1e3a8a; color: #fff; }
      }
    }
    .filter-bar { display: flex; gap: 0.75rem; flex-wrap: wrap; padding: 0.85rem 1rem; margin-bottom: 1rem; align-items: center; }
    .search-wrap { position: relative; flex: 1; min-width: 210px; .search-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.2rem; } }
    .inline-filter { display: inline-flex; align-items: center; gap: 0.4rem; span { font-size: 0.78rem; font-weight: 600; color: #64748b; } @media (max-width: 600px) { width: 100%; } }
    .filter-sel { width: 165px; @media (max-width: 600px) { flex: 1; width: 100%; } }
    .pin-badge { margin-left: 0.4rem; padding: 0.12rem 0.45rem; border-radius: 999px; background: #ecfdf5; color: #047857; font-size: 0.68rem; font-weight: 700; }
    .row-actions { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; }
    .self-tag { font-size: 0.78rem; color: #64748b; padding-left: 0.2rem; }
    .empty-row { text-align: center; padding: 1.5rem; color: #64748b; }

    .roles-layout { display: grid; grid-template-columns: 270px 1fr; gap: 1.15rem; align-items: start; @media (max-width: 900px) { grid-template-columns: 1fr; } }
    .role-list-card { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.9rem; }
    .role-list-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem; }
    .role-item {
      text-align: left; width: 100%; padding: 0.68rem 0.78rem; border-radius: 10px; border: 1px solid #e2e8f0; background: #fff; cursor: pointer;
      display: flex; flex-direction: column; gap: 0.2rem; transition: border-color 0.14s ease, background-color 0.14s ease;
      &:hover:not(.locked) { border-color: #6d28d9; }
      &.active { background: #f5f3ff; border-color: #6d28d9; }
      &.locked { background: #f8fafc; cursor: default; }
      strong { font-size: 0.88rem; color: #0f172a; }
      small { font-size: 0.74rem; color: #64748b; line-height: 1.3; }
    }
    .role-item-top { display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; }
    .role-tag {
      padding: 0.1rem 0.42rem; border-radius: 999px; font-size: 0.66rem; font-weight: 700; background: #f1f5f9; color: #475569;
      display: inline-flex; align-items: center; gap: 0.22rem;
      &.custom { background: #f3e8ff; color: #6d28d9; }
      &.modified { background: #fef3c7; color: #92400e; }
      &.system { background: #e0f2fe; color: #0369a1; }
    }

    .role-editor-head { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 0.85rem; margin-bottom: 1rem;
      h2 { margin: 0; font-size: 1.2rem; }
      p { margin: 0.2rem 0 0; font-size: 0.85rem; color: #64748b; }
    }
    .editor-title-row { display: flex; align-items: center; gap: 0.55rem; }
    .editor-actions { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
    .matrix-table td, .matrix-table th { font-size: 0.82rem; }
    .perm-check { width: 16px; height: 16px; accent-color: #6d28d9; cursor: pointer; }

    .activity-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; margin-bottom: 1rem; }
    .act-kpi { padding: 0.7rem; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; small { display: block; color: #64748b; font-size: 0.75rem; } strong { font-size: 1.15rem; color: #1e3a8a; } }
    .act-sub { margin: 0 0 0.5rem; font-size: 0.9rem; color: #334155; }
    .act-list { display: flex; flex-direction: column; gap: 0.4rem; max-height: 220px; overflow-y: auto; }
    .act-row { display: flex; justify-content: space-between; font-size: 0.84rem; padding: 0.45rem 0.65rem; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0; }
  `]
})
export class UsersComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly confirmDlg = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  readonly activeTab = signal<'users' | 'roles'>('users');
  readonly usersLoading = signal(true);
  readonly users = signal<TenantUser[]>([]);
  readonly seatUsage = signal<UserSeatUsage | null>(null);
  readonly searchTerm = signal('');
  readonly roleFilter = signal<string>('');
  readonly statusFilter = signal<string>('');

  readonly permissionMatrix = signal<RolePermissionMatrix | null>(null);
  readonly selectedRole = signal<UserRole>('Cashier');
  readonly draftPermissions = signal<Set<string>>(new Set());
  readonly savingPermissions = signal(false);

  readonly roleModalOpen = signal(false);
  readonly editingRoleName = signal<string | null>(null);
  roleFormName = '';
  roleFormDesc = '';
  roleTemplateSource = 'Cashier';

  readonly modalOpen = signal(false);
  readonly editingUser = signal<TenantUser | null>(null);
  readonly saving = signal(false);

  readonly resetTarget = signal<TenantUser | null>(null);
  resetPasswordValue = '';

  readonly activityLoading = signal(false);
  readonly activitySummary = signal<StaffActivitySummary | null>(null);

  readonly UsersIcon = Users;
  readonly UserPlus = UserPlus;
  readonly UserCheck = UserCheck;
  readonly UserX = UserX;
  readonly Pencil = Pencil;
  readonly KeyRound = KeyRound;
  readonly Activity = Activity;
  readonly Search = Search;
  readonly ShieldCheck = ShieldCheck;
  readonly Plus = Plus;
  readonly Save = Save;
  readonly RotateCcw = RotateCcw;
  readonly Trash2 = Trash2;
  readonly Lock = Lock;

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

  hasUnsavedChanges(): boolean {
    return this.permissionsDirty() && this.canEditUsers;
  }

  readonly branchCtx = inject(BranchContextService);

  readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required]],
    role: ['Cashier' as UserRole, [Validators.required]],
    assignedBranchId: [''],
    password: [''],
    counterPin: ['', [Validators.pattern(/^(\d{4,6})?$/)]]
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.usersLoading.set(true);
    this.api.getUsers().subscribe({
      next: (res) => {
        this.users.set(res);
        this.usersLoading.set(false);
      },
      error: () => this.usersLoading.set(false)
    });
    this.api.getUserSeatUsage().subscribe((u) => this.seatUsage.set(u));
    this.api.getRolePermissions().subscribe((m) => {
      this.permissionMatrix.set(m);
      const current = m.roles.some((r) => r.roleName === this.selectedRole())
        ? this.selectedRole()
        : (m.roles[0]?.roleName ?? 'Cashier');
      this.selectRoleForEdit(current);
    });
  }

  openCreateUser(): void {
    this.editingUser.set(null);
    this.form.controls.email.setValidators([Validators.required, Validators.email]);
    this.form.controls.password.setValidators([Validators.required, Validators.minLength(8)]);
    this.form.reset({ fullName: '', email: '', phone: '', role: 'Cashier', assignedBranchId: '', password: '', counterPin: '' });
    this.modalOpen.set(true);
  }

  openEditUser(u: TenantUser): void {
    this.editingUser.set(u);
    this.form.controls.email.clearValidators();
    this.form.controls.password.clearValidators();
    this.form.reset({
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      role: u.role,
      assignedBranchId: u.assignedBranchId || '',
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
    const assignedBranchId = val.assignedBranchId || null;
    const editing = this.editingUser();

    const req$ = editing
      ? this.api.updateUser(editing.id, { fullName: val.fullName, phone: val.phone, role: val.role, counterPin: pin, assignedBranchId })
      : this.api.createUser({
          fullName: val.fullName,
          email: val.email,
          phone: val.phone,
          role: val.role,
          password: val.password,
          counterPin: pin,
          assignedBranchId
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
        this.toast.error('Save failed', extractApiError(err, 'Could not save user.'));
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
        this.toast.error('Reset failed', extractApiError(err, 'Could not reset password.'));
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
      error: (err) => this.toast.error('Update failed', extractApiError(err, 'Could not update status.'))
    });
  }

  openCreateRole(): void {
    this.editingRoleName.set(null);
    this.roleFormName = '';
    this.roleFormDesc = '';
    this.roleTemplateSource = 'Cashier';
    this.roleModalOpen.set(true);
  }

  openEditRoleModal(rc: RolePermissionConfig): void {
    this.editingRoleName.set(rc.roleName);
    this.roleFormName = rc.roleName;
    this.roleFormDesc = rc.description || '';
    this.roleModalOpen.set(true);
  }

  saveCustomRoleModal(): void {
    const cleanName = this.roleFormName.trim();
    if (cleanName.length < 2 || this.savingPermissions()) return;
    this.savingPermissions.set(true);
    const oldName = this.editingRoleName();

    if (oldName) {
      this.api.updateCustomRole(oldName, {
        name: cleanName,
        description: this.roleFormDesc.trim() || undefined
      }).subscribe({
        next: (updated) => {
          this.savingPermissions.set(false);
          this.roleModalOpen.set(false);
          this.selectedRole.set(updated.roleName);
          this.toast.success('Role updated', `${updated.roleName} saved.`);
          this.load();
        },
        error: (err) => {
          this.savingPermissions.set(false);
          this.toast.error('Update failed', extractApiError(err, 'Could not update role.'));
        }
      });
      return;
    }

    const templatePerms = this.permissionMatrix()?.roles.find((r) => r.roleName === this.roleTemplateSource)?.permissions ?? [];
    this.api.createCustomRole({
      name: cleanName,
      description: this.roleFormDesc.trim() || undefined,
      permissions: templatePerms
    }).subscribe({
      next: (created) => {
        this.savingPermissions.set(false);
        this.roleModalOpen.set(false);
        this.selectedRole.set(created.roleName);
        this.toast.success('Role created', `Configure View & Edit access for ${created.roleName}.`);
        this.load();
      },
      error: (err) => {
        this.savingPermissions.set(false);
        this.toast.error('Create failed', extractApiError(err, 'Could not create custom role.'));
      }
    });
  }

  async deleteSelectedCustomRole(): Promise<void> {
    const cfg = this.selectedRoleConfig();
    if (!cfg || !cfg.isCustom || this.savingPermissions()) return;
    const ok = await this.confirmDlg.confirm({
      title: 'Delete Custom Role',
      message: `Delete custom role "${cfg.roleName}"? Any staff assigned to it should be reassigned.`,
      confirmLabel: 'Delete Role'
    });
    if (!ok) return;
    this.savingPermissions.set(true);
    this.api.deleteCustomRole(cfg.roleName).subscribe({
      next: () => {
        this.savingPermissions.set(false);
        this.selectedRole.set('Cashier');
        this.toast.info('Custom role deleted', `${cfg.roleName} removed.`);
        this.load();
      },
      error: (err) => {
        this.savingPermissions.set(false);
        this.toast.error('Delete failed', extractApiError(err, 'Could not delete role.'));
      }
    });
  }

  selectRoleForEdit(role: UserRole): void {
    this.selectedRole.set(role);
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
        this.selectRoleForEdit(role);
        this.auth.refreshProfile().subscribe({ error: () => {} });
        this.toast.success('Role permissions saved', `${role} access rules updated live.`);
      },
      error: (err) => {
        this.savingPermissions.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not update role permissions.'));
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
        this.selectRoleForEdit(role);
        this.auth.refreshProfile().subscribe({ error: () => {} });
        this.toast.info('Reset to default', `${role} restored to default permissions.`);
      },
      error: (err) => {
        this.savingPermissions.set(false);
        this.toast.error('Reset failed', extractApiError(err, 'Could not reset permissions.'));
      }
    });
  }
}
