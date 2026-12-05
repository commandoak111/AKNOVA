import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Pencil } from 'lucide-angular';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminEnquiry } from '../../../core/models/api.models';
import { extractApiError } from '../../../core/utils/api-error';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-admin-enquiries',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, LucideAngularModule, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <h1>Website, Demo &amp; Support Enquiries</h1>
      <p>Track incoming customer enquiries and update resolution notes.</p>
    </div>

    @if (loadError()) {
      <div class="card load-error-card" style="margin-bottom: 1rem;">
        <div>
          <strong>Could not load enquiries</strong>
          <small>The server took too long or returned an error. Please retry.</small>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
      </div>
    }

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Type</th>
            <th>Contact</th>
            <th>Package / Company</th>
            <th>Message</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (i of [1, 2, 3, 4]; track i) {
              <tr><td colspan="7"><span class="skeleton skeleton-line"></span></td></tr>
            }
          } @else {
            @for (e of enquiries(); track e.id) {
              <tr>
                <td>{{ e.createdAt | date:'dd MMM yyyy' }}</td>
                <td><span class="badge badge-navy">{{ e.enquiryType }}</span></td>
                <td>
                  <strong>{{ e.name }}</strong>
                  <div class="sub">{{ e.phone }} • {{ e.email }}</div>
                </td>
                <td>
                  <div>{{ e.selectedPackage || '—' }}</div>
                  <div class="sub">{{ e.companyName || '' }}</div>
                </td>
                <td class="msg-col">{{ e.message }}</td>
                <td>
                  <span
                    class="badge"
                    [class.badge-warning]="e.status === 'New'"
                    [class.badge-purple]="e.status === 'InProgress'"
                    [class.badge-success]="e.status === 'Resolved'">
                    {{ e.status }}
                  </span>
                </td>
                <td>
                  <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Update Enquiry Status & Notes" (click)="openEdit(e)">
                    <lucide-icon [img]="Pencil" [size]="15" />
                  </button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty-row">No enquiries submitted yet.</td></tr>
            }
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="modalOpen()" title="Update Enquiry" (closed)="modalOpen.set(false)">
      @if (editing()) {
        <p class="lead"><strong>{{ editing()!.name }}</strong> ({{ editing()!.enquiryType }})</p>
        <div class="form-group">
          <label>Status</label>
          <select class="form-control" [ngModel]="statusInput()" (ngModelChange)="statusInput.set($event)">
            <option value="New">New</option>
            <option value="InProgress">InProgress</option>
            <option value="Resolved">Resolved</option>
          </select>
        </div>
        <div class="form-group">
          <label>Internal Admin Notes</label>
          <textarea rows="3" class="form-control" [ngModel]="notesInput()" (ngModelChange)="notesInput.set($event)"></textarea>
        </div>
      }
      <ng-container modal-footer>
        @if (editing()) {
          <button type="button" class="btn btn-outline" (click)="modalOpen.set(false)">Cancel</button>
          <button type="button" class="btn btn-primary" (click)="save()">Save Update</button>
        }
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .sub { font-size: 0.76rem; color: #64748b; }
    .msg-col { max-width: 280px; white-space: normal; font-size: 0.85rem; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .lead { margin: 0 0 1rem; color: #0f172a; }
  `]
})
export class AdminEnquiriesComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);

  readonly enquiries = signal<AdminEnquiry[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly modalOpen = signal(false);
  readonly editing = signal<AdminEnquiry | null>(null);
  readonly statusInput = signal('New');
  readonly Pencil = Pencil;
  readonly notesInput = signal('');

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getEnquiries().subscribe({
      next: (res) => {
        this.enquiries.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openEdit(e: AdminEnquiry): void {
    this.editing.set(e);
    this.statusInput.set(e.status);
    this.notesInput.set(e.adminNotes || '');
    this.modalOpen.set(true);
  }

  save(): void {
    const item = this.editing();
    if (!item) return;
    this.api.updateEnquiryStatus(item.id, this.statusInput(), this.notesInput()).subscribe({
      next: (updated) => {
        this.enquiries.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
        this.modalOpen.set(false);
        this.toast.success('Enquiry updated');
      },
      error: (err) => this.toast.error('Failed', extractApiError(err, 'Could not update enquiry.'))
    });
  }
}

