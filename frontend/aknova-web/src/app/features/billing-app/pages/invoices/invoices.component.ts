import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Search, Eye, Printer, Download, XCircle } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { InvoiceDetail, InvoiceSummary } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { InvoiceSheetComponent } from '../../../../shared/components/invoice-sheet/invoice-sheet.component';

@Component({
  selector: 'app-invoices',
  standalone: true,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, InvoiceSheetComponent],
  template: `
    <div class="page-head no-print">
      <div>
        <h1>Invoices</h1>
        <p>Search bills, print or download PDF copies, and process authorized cancellations.</p>
      </div>
    </div>

    <div class="card filter-bar no-print">
      <div class="search-wrap">
        <lucide-icon [img]="Search" [size]="16" />
        <input
          type="text"
          class="form-control"
          placeholder="Search invoice # or customer..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
          (keyup.enter)="load()" />
      </div>
      <input type="date" class="form-control date-input" [ngModel]="fromDate()" (ngModelChange)="fromDate.set($event)" />
      <input type="date" class="form-control date-input" [ngModel]="toDate()" (ngModelChange)="toDate.set($event)" />
      <button type="button" class="btn btn-primary btn-sm" (click)="load()">Apply Filter</button>
    </div>

    <div class="table-wrapper no-print">
      <table class="data-table">
        <thead>
          <tr>
            <th>Invoice #</th>
            <th>Date</th>
            <th>Customer</th>
            <th>Payment</th>
            <th>Status</th>
            <th>Grand Total</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          @for (inv of invoices(); track inv.id) {
            <tr>
              <td><strong>{{ inv.invoiceNumber }}</strong></td>
              <td>{{ inv.invoiceDate | date:'dd MMM yyyy, h:mm a' }}</td>
              <td>{{ inv.customerName }}</td>
              <td>{{ inv.paymentMethodsSummary }}</td>
              <td>
                <span class="badge" [class.badge-success]="inv.status === 'Paid'" [class.badge-danger]="inv.status === 'Cancelled'">
                  {{ inv.status }}
                </span>
              </td>
              <td><strong>{{ inv.grandTotal | inr:true }}</strong></td>
              <td>
                <div class="row-actions">
                  <button type="button" class="btn btn-outline btn-sm" (click)="openDetail(inv.id)">
                    <lucide-icon [img]="Eye" [size]="14" />
                    <span>View</span>
                  </button>
                  <button type="button" class="btn btn-outline btn-sm" (click)="downloadPdf(inv.id, inv.invoiceNumber)">
                    <lucide-icon [img]="Download" [size]="14" />
                    <span>PDF</span>
                  </button>
                  @if (inv.status === 'Paid' && canCancel) {
                    <button type="button" class="btn btn-danger btn-sm" (click)="openCancel(inv)">
                      <lucide-icon [img]="XCircle" [size]="14" />
                      <span>Cancel</span>
                    </button>
                  }
                </div>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty-row">No invoices found.</td></tr>
          }
        </tbody>
      </table>
    </div>

    <app-modal
      [open]="detailModalOpen()"
      title="Invoice Preview"
      maxWidth="840px"
      (closed)="detailModalOpen.set(false)">
      @if (selectedInvoice()) {
        <div class="modal-actions no-print">
          <div class="format-toggle">
            <button type="button" [class.active]="!thermalPreview()" (click)="thermalPreview.set(false)">A4 Invoice</button>
            <button type="button" [class.active]="thermalPreview()" (click)="thermalPreview.set(true)">80mm Thermal</button>
          </div>
          <button type="button" class="btn btn-primary btn-sm" (click)="printSheet()">
            <lucide-icon [img]="Printer" [size]="15" />
            <span>Print</span>
          </button>
          <button type="button" class="btn btn-outline btn-sm" (click)="downloadPdf(selectedInvoice()!.id, selectedInvoice()!.invoiceNumber)">
            <lucide-icon [img]="Download" [size]="15" />
            <span>Download PDF</span>
          </button>
        </div>
        <app-invoice-sheet [invoice]="selectedInvoice()" [thermalMode]="thermalPreview()" />
      }
    </app-modal>

    <app-modal
      [open]="cancelModalOpen()"
      title="Cancel Invoice"
      subtitle="Cancelling restores product stock and records an audit entry."
      (closed)="cancelModalOpen.set(false)">
      @if (cancelTarget()) {
        <p class="cancel-summary">
          Invoice <strong>{{ cancelTarget()!.invoiceNumber }}</strong> ({{ cancelTarget()!.grandTotal | inr:true }})
        </p>
        <div class="form-group">
          <label>Cancellation Reason *</label>
          <textarea
            rows="3"
            class="form-control"
            [ngModel]="cancelReason()"
            (ngModelChange)="cancelReason.set($event)"
            placeholder="e.g. Customer returned items / duplicate entry"></textarea>
        </div>
        <div class="cancel-actions">
          <button type="button" class="btn btn-outline" (click)="cancelModalOpen.set(false)">Close</button>
          <button type="button" class="btn btn-danger" [disabled]="cancelling()" (click)="confirmCancel()">
            {{ cancelling() ? 'Cancelling...' : 'Confirm Cancellation' }}
          </button>
        </div>
      }
    </app-modal>
  `,
  styles: [`
    .page-head { margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; color: #0f172a; } p { margin: 0; color: #64748b; } }
    .filter-bar { padding: 0.9rem 1.15rem; display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; margin-bottom: 1.25rem; }
    .search-wrap { position: relative; flex: 1; min-width: 200px; lucide-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.3rem; } }
    .date-input { width: 165px; @media (max-width: 600px) { width: 100%; } }
    .row-actions { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .modal-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-bottom: 1rem; }
    .format-toggle {
      display: inline-flex; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; margin-right: auto;
      button {
        padding: 0.35rem 0.75rem; border: none; background: #fff; font-size: 0.82rem; font-weight: 600; color: #475569; cursor: pointer;
        &.active { background: #1e3a8a; color: #fff; }
      }
    }
    .cancel-summary { margin: 0 0 1rem; color: #0f172a; }
    .cancel-actions { display: flex; justify-content: flex-end; gap: 0.75rem; }
  `]
})
export class InvoicesComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly invoices = signal<InvoiceSummary[]>([]);
  readonly search = signal('');
  readonly fromDate = signal('');
  readonly toDate = signal('');

  readonly detailModalOpen = signal(false);
  readonly selectedInvoice = signal<InvoiceDetail | null>(null);
  readonly thermalPreview = signal(false);

  readonly cancelModalOpen = signal(false);
  readonly cancelTarget = signal<InvoiceSummary | null>(null);
  readonly cancelReason = signal('');
  readonly cancelling = signal(false);

  readonly Search = Search;
  readonly Eye = Eye;
  readonly Printer = Printer;
  readonly Download = Download;
  readonly XCircle = XCircle;

  get canCancel(): boolean {
    return this.auth.hasAnyRole(['BusinessOwner', 'Manager']);
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.getInvoices(this.search(), this.fromDate(), this.toDate()).subscribe((res) => this.invoices.set(res));
  }

  openDetail(id: string): void {
    this.api.getInvoice(id).subscribe((detail) => {
      this.selectedInvoice.set(detail);
      this.detailModalOpen.set(true);
    });
  }

  openCancel(inv: InvoiceSummary): void {
    this.cancelTarget.set(inv);
    this.cancelReason.set('');
    this.cancelModalOpen.set(true);
  }

  confirmCancel(): void {
    const target = this.cancelTarget();
    const reason = this.cancelReason().trim();
    if (!target || reason.length < 3) {
      this.toast.error('Reason required', 'Please enter at least 3 characters explaining the cancellation.');
      return;
    }

    this.cancelling.set(true);
    this.api.cancelInvoice(target.id, reason).subscribe({
      next: () => {
        this.cancelling.set(false);
        this.cancelModalOpen.set(false);
        this.toast.success('Invoice cancelled', 'Stock quantities have been restored.');
        this.load();
      },
      error: (err) => {
        this.cancelling.set(false);
        this.toast.error('Cancellation failed', err?.error?.detail || 'Could not cancel invoice.');
      }
    });
  }

  printSheet(): void {
    window.print();
  }

  downloadPdf(id: string, invoiceNumber: string): void {
    this.api.downloadInvoicePdf(id).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${invoiceNumber}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}

