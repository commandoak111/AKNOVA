import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { LucideAngularModule, ShieldCheck, ShieldOff } from 'lucide-angular';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminBusiness } from '../../../core/models/api.models';
import { extractApiError } from '../../../core/utils/api-error';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-admin-businesses',
  standalone: true,
  imports: [DatePipe, LucideAngularModule, TooltipDirective],
  template: `
    <div class="page-head">
      <h1>Registered Businesses</h1>
      <p>View tenant workspaces and activate or deactivate business access.</p>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Business</th>
            <th>Owner</th>
            <th>Location</th>
            <th>Plan</th>
            <th>Users / Invoices</th>
            <th>Registered</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          @for (b of businesses(); track b.id) {
            <tr>
              <td>
                <strong>{{ b.name }}</strong>
                <div class="sub">{{ b.email }}</div>
              </td>
              <td>
                {{ b.ownerName }}
                <div class="sub">{{ b.phone }}</div>
              </td>
              <td>{{ b.city }}, {{ b.state }}</td>
              <td>
                <span class="badge badge-purple">{{ b.planName || 'None' }}</span>
                <div class="sub">{{ b.subscriptionStatus || '—' }}</div>
              </td>
              <td>{{ b.userCount }} users • {{ b.invoiceCount }} bills</td>
              <td>{{ b.createdAt | date:'dd MMM yyyy' }}</td>
              <td>
                <span class="badge" [class.badge-success]="b.isActive" [class.badge-danger]="!b.isActive">
                  {{ b.isActive ? 'Active' : 'Inactive' }}
                </span>
              </td>
              <td>
                <button
                  type="button"
                  class="btn btn-icon-sm"
                  [class.btn-danger]="b.isActive"
                  [class.btn-primary]="!b.isActive"
                  [appTooltip]="b.isActive ? 'Deactivate Business Access' : 'Activate Business Access'"
                  (click)="toggleBusiness(b)">
                  <lucide-icon [img]="b.isActive ? ShieldOff : ShieldCheck" [size]="15" />
                </button>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="8" class="empty-row">No businesses registered yet.</td></tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: [`
    .page-head { margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .sub { font-size: 0.76rem; color: #64748b; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
  `]
})
export class AdminBusinessesComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);

  readonly businesses = signal<AdminBusiness[]>([]);
  readonly ShieldCheck = ShieldCheck;
  readonly ShieldOff = ShieldOff;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.getBusinesses().subscribe((res) => this.businesses.set(res));
  }

  toggleBusiness(b: AdminBusiness): void {
    this.api.updateBusinessStatus(b.id, !b.isActive).subscribe({
      next: (updated) => {
        this.businesses.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
        this.toast.success(`Business ${updated.isActive ? 'activated' : 'deactivated'}`, updated.name);
      },
      error: (err) => this.toast.error('Failed', extractApiError(err, 'Could not update business status.'))
    });
  }
}

