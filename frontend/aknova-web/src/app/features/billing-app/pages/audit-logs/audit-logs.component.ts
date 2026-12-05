import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { LucideAngularModule, History } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuditLog } from '../../../../core/models/api.models';
import { TablePaginationComponent } from '../../../../shared/components/table-pagination/table-pagination.component';

@Component({
  selector: 'app-audit-logs',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, LucideAngularModule, TablePaginationComponent],
  template: `
    <div class="page-head">
      <div>
        <h1><lucide-icon [img]="History" [size]="22" /> Audit Logs</h1>
        <p>Immutable security and financial activity trail for your business tenant.</p>
      </div>
    </div>

    @if (loadError()) {
      <div class="card load-error-card" style="margin-bottom: 1rem;">
        <div>
          <strong>Could not load audit logs</strong>
          <small>The server took too long or returned an error. Please retry.</small>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
      </div>
    }

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Timestamp</th>
            <th>Action</th>
            <th>Entity</th>
            <th>Performed By</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (i of [1, 2, 3, 4, 5]; track i) {
              <tr>
                <td colspan="5"><span class="skeleton skeleton-line"></span></td>
              </tr>
            }
          } @else {
            @for (log of pagedLogs(); track log.id) {
              <tr>
                <td>{{ log.createdAt | date:'dd MMM yyyy, h:mm:ss a' }}</td>
                <td><span class="badge badge-navy">{{ log.action }}</span></td>
                <td>{{ log.entityName }}</td>
                <td>{{ log.performedByName || 'System' }}</td>
                <td class="details-col">
                  @if (log.newValuesJson) {
                    <code>{{ log.newValuesJson }}</code>
                  } @else {
                    —
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="empty-row">No audit entries recorded yet.</td></tr>
            }
          }
        </tbody>
      </table>
    </div>
    <app-table-pagination
      [totalItems]="logs().length"
      [page]="page()"
      [pageSize]="pageSize()"
      itemLabel="audit entries"
      (pageChange)="page.set($event)"
      (pageSizeChange)="pageSize.set($event)" />
  `,
  styles: [`
    .page-head {
      margin-bottom: 1.25rem;
      h1 { display: flex; align-items: center; gap: 0.5rem; margin: 0 0 0.2rem; font-size: 1.5rem; }
      p { margin: 0; color: #64748b; }
    }
    .details-col {
      max-width: 380px;
      white-space: normal;
      code { font-size: 0.75rem; color: #334155; word-break: break-word; }
    }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
  `]
})
export class AuditLogsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  readonly logs = signal<AuditLog[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly page = signal(1);
  readonly pageSize = signal(25);
  readonly pagedLogs = computed(() => {
    const list = this.logs();
    const size = Math.max(1, this.pageSize());
    const maxPage = Math.max(1, Math.ceil(list.length / size));
    const current = Math.min(Math.max(1, this.page()), maxPage);
    const start = (current - 1) * size;
    return list.slice(start, start + size);
  });
  readonly History = History;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getAuditLogs().subscribe({
      next: (res) => {
        this.logs.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }
}
