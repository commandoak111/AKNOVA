import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, UserPlus, UserCheck, UserX } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { TenantUser } from '../../../../core/models/api.models';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, LucideAngularModule, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Users &amp; Role Management</h1>
        <p>Create Manager and Cashier accounts within your business tenant.</p>
      </div>
      <button type="button" class="btn btn-primary btn-icon" appTooltip="Add Staff Member" (click)="openCreate()">
        <lucide-icon [img]="UserPlus" [size]="18" />
      </button>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Role</th>
            <th>Last Login</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          @for (u of users(); track u.id) {
            <tr>
              <td><strong>{{ u.fullName }}</strong></td>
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
                @if (u.id !== currentUserId) {
                  <button
                    type="button"
                    class="btn btn-outline btn-icon-sm"
                    [appTooltip]="u.isActive ? 'Deactivate Staff User' : 'Activate Staff User'"
                    (click)="toggleStatus(u)">
                    <lucide-icon [img]="u.isActive ? UserX : UserCheck" [size]="15" />
                  </button>
                } @else {
                  <span class="self-tag">Current User</span>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="modalOpen()" title="Add Staff Member" (closed)="modalOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="createUser()">
        <div class="form-group"><label>Full Name *</label><input type="text" class="form-control" formControlName="fullName" /></div>
        <div class="form-group"><label>Email *</label><input type="email" class="form-control" formControlName="email" /></div>
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" formControlName="phone" /></div>
        <div class="form-group">
          <label>Role *</label>
          <select class="form-control" formControlName="role">
            <option value="Cashier">Cashier (POS Billing &amp; Customers)</option>
            <option value="Manager">Manager (Catalog, Inventory, Reports &amp; Cancellations)</option>
          </select>
        </div>
        <div class="form-group"><label>Password (min 8 chars) *</label><input type="password" class="form-control" formControlName="password" /></div>
        <button type="submit" class="btn btn-primary" [disabled]="saving()">{{ saving() ? 'Creating...' : 'Create Staff Account' }}</button>
      </form>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .self-tag { font-size: 0.8rem; color: #64748b; }
  `]
})
export class UsersComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly users = signal<TenantUser[]>([]);
  readonly modalOpen = signal(false);
  readonly saving = signal(false);
  readonly UserPlus = UserPlus;
  readonly UserCheck = UserCheck;
  readonly UserX = UserX;

  get currentUserId(): string | undefined {
    return this.auth.user()?.id;
  }

  readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required]],
    role: ['Cashier', [Validators.required]],
    password: ['', [Validators.required, Validators.minLength(8)]]
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.getUsers().subscribe((res) => this.users.set(res));
  }

  openCreate(): void {
    this.form.reset({ fullName: '', email: '', phone: '', role: 'Cashier', password: '' });
    this.modalOpen.set(true);
  }

  createUser(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.api.createUser(this.form.getRawValue()).subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success('Staff user created');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Failed', err?.error?.detail || 'Could not create user.');
      }
    });
  }

  toggleStatus(u: TenantUser): void {
    this.api.updateUserStatus(u.id, !u.isActive).subscribe({
      next: () => {
        this.toast.success(`User ${u.isActive ? 'deactivated' : 'activated'}`);
        this.load();
      },
      error: (err) => this.toast.error('Update failed', err?.error?.detail || 'Could not update user.')
    });
  }
}

