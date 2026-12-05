import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Search, Eye, Printer, FileDown, Ban, X, MessageCircle, CalendarCheck, FileText, ScrollText, RefreshCw, Wallet, RotateCcw, Mail } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ToastService } from '../../../../core/services/toast.service';
import { buildWhatsAppInvoiceUrl } from '../../../../core/utils/whatsapp-share';
import { extractApiError } from '../../../../core/utils/api-error';
import { toLocalDateInputValue } from '../../../../core/utils/date-input';
import { printEscPosReceipt, isWebSerialSupported } from '../../../../core/utils/escpos-printer';
import { InvoiceDetail, InvoiceSummary, PaymentMethod } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { InvoiceSheetComponent } from '../../../../shared/components/invoice-sheet/invoice-sheet.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';
import { UpiQrComponent } from '../../../../shared/components/upi-qr/upi-qr.component';
import { TablePaginationComponent } from '../../../../shared/components/table-pagination/table-pagination.component';

@Component({
  selector: 'app-invoices',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, InvoiceSheetComponent, TooltipDirective, UpiQrComponent, TablePaginationComponent],
  template: `
    <div class="page-head no-print">
      <div>
        <h1>Invoices</h1>
        <p>Search bills, print or download PDF copies, and process authorized cancellations.</p>
      </div>
    </div>

    <div class="card filter-bar no-print">
      <div class="search-wrap">
        <lucide-icon [img]="Search" [size]="16" class="search-icon" />
        <input
          type="text"
          class="form-control"
          placeholder="Search invoice # or customer..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
          (keyup.enter)="load()" />
        @if (search()) {
          <button type="button" class="clear-btn" (click)="search.set('')" aria-label="Clear search">
            <lucide-icon [img]="X" [size]="14" />
          </button>
        }
      </div>
      <label class="date-filter-grp">
        <span>From</span>
        <input type="date" class="form-control date-input" aria-label="From date" [ngModel]="fromDate()" (ngModelChange)="fromDate.set($event)" />
      </label>
      <label class="date-filter-grp">
        <span>To</span>
        <input type="date" class="form-control date-input" aria-label="To date" [ngModel]="toDate()" (ngModelChange)="toDate.set($event)" />
      </label>
      <button type="button" class="btn btn-primary btn-icon" appTooltip="Apply Date Filter" (click)="load()">
        <lucide-icon [img]="CalendarCheck" [size]="16" />
      </button>
      <div class="preset-row">
        <button type="button" class="chip-btn" [class.active]="datePreset() === 'all'" (click)="applyDatePreset('all')">All</button>
        <button type="button" class="chip-btn" [class.active]="datePreset() === 'today'" (click)="applyDatePreset('today')">Today</button>
        <button type="button" class="chip-btn" [class.active]="datePreset() === '7d'" (click)="applyDatePreset('7d')">Last 7 Days</button>
        <button type="button" class="chip-btn" [class.active]="datePreset() === 'month'" (click)="applyDatePreset('month')">This Month</button>
        <span class="sep">|</span>
        <button type="button" class="chip-btn" [class.active]="statusFilter() === 'ALL'" (click)="statusFilter.set('ALL')">All Status</button>
        <button type="button" class="chip-btn" [class.active]="statusFilter() === 'Paid'" (click)="statusFilter.set('Paid')">Paid</button>
        <button type="button" class="chip-btn" [class.active]="statusFilter() === 'DUES'" (click)="statusFilter.set('DUES')">Pending Due</button>
        <button type="button" class="chip-btn" [class.active]="statusFilter() === 'Cancelled'" (click)="statusFilter.set('Cancelled')">Cancelled</button>
      </div>
    </div>

    @if (!loading() && !loadError()) {
      <div class="summary-strip no-print">
        <span>Showing <strong>{{ visibleInvoices().length }}</strong> invoice(s)</span>
        <span>Paid Total: <strong>{{ visiblePaidTotal() | inr:true }}</strong></span>
      </div>
    }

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
          @if (loading()) {
            @for (n of [1, 2, 3, 4]; track n) {
              <tr>
                <td colspan="7"><div class="skeleton skeleton-line"></div></td>
              </tr>
            }
          } @else if (loadError()) {
            <tr>
              <td colspan="7" class="empty-row">
                Could not load invoices.
                <button type="button" class="btn btn-outline btn-icon-sm" style="margin-left: 0.5rem" appTooltip="Retry Loading Invoices" (click)="load()">
                  <lucide-icon [img]="RefreshCw" [size]="14" />
                </button>
              </td>
            </tr>
          } @else {
            @for (inv of pagedInvoices(); track inv.id) {
              <tr>
                <td>
                  <strong>{{ inv.invoiceNumber }}</strong>
                  @if (inv.branchName) {
                    <div class="ret-sub" style="color:#1e40af">{{ inv.branchName }}</div>
                  }
                </td>
                <td>{{ inv.invoiceDate | date:'dd MMM yyyy, h:mm a' }}</td>
                <td>{{ inv.customerName }}</td>
                <td>{{ inv.paymentMethodsSummary }}</td>
                <td>
                  <span
                    class="badge"
                    [class.badge-success]="inv.status === 'Paid'"
                    [class.badge-warning]="inv.status === 'PartiallyPaid'"
                    [class.badge-danger]="inv.status === 'Cancelled' || inv.status === 'Credit'">
                    {{ inv.status }}
                  </span>
                </td>
                <td>
                  <strong>{{ inv.grandTotal | inr:true }}</strong>
                  @if ((inv.returnedAmount ?? 0) > 0) {
                    <div class="ret-sub">Returned: -{{ inv.returnedAmount | inr:true }}</div>
                  }
                  @if (inv.dueAmount > 0 && inv.status !== 'Cancelled') {
                    <div class="due-sub">Due: {{ inv.dueAmount | inr:true }}</div>
                  }
                </td>
                <td>
                  <div class="row-actions">
                    <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="View & Print Invoice" (click)="openDetail(inv.id)">
                      <lucide-icon [img]="Eye" [size]="15" />
                    </button>
                    @if (inv.dueAmount > 0 && inv.customerId && inv.status !== 'Cancelled' && auth.hasPermission('customers.edit')) {
                      <button type="button" class="btn btn-accent btn-icon-sm" appTooltip="Collect Credit Due" (click)="openCollectDue(inv)">
                        <lucide-icon [img]="Wallet" [size]="15" />
                      </button>
                    }
                    <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Download PDF" (click)="downloadPdf(inv.id, inv.invoiceNumber)">
                      <lucide-icon [img]="FileDown" [size]="15" />
                    </button>
                    <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Email Invoice PDF" (click)="openEmailModal(inv.id, inv.invoiceNumber, inv.customerId)">
                      <lucide-icon [img]="Mail" [size]="15" />
                    </button>
                    @if (inv.status !== 'Cancelled' && canCancel) {
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Return Items (Partial)" (click)="openReturn(inv)">
                        <lucide-icon [img]="RotateCcw" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-danger btn-icon-sm" appTooltip="Cancel Invoice & Restore Stock" (click)="openCancel(inv)">
                        <lucide-icon [img]="Ban" [size]="15" />
                      </button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty-row">No invoices found.</td></tr>
            }
          }
        </tbody>
      </table>
    </div>
    <app-table-pagination
      [totalItems]="visibleInvoices().length"
      [page]="page()"
      [pageSize]="pageSize()"
      itemLabel="invoices"
      (pageChange)="page.set($event)"
      (pageSizeChange)="pageSize.set($event)" />

    <app-modal
      [open]="detailModalOpen()"
      title="Invoice Preview"
      maxWidth="840px"
      (closed)="detailModalOpen.set(false)">
      @if (selectedInvoice()) {
        <div class="modal-actions no-print">
          <div class="format-toggle">
            <button type="button" [class.active]="!thermalPreview()" appTooltip="A4 Full Invoice Format" (click)="thermalPreview.set(false)">
              <lucide-icon [img]="FileText" [size]="15" />
            </button>
            <button type="button" [class.active]="thermalPreview()" appTooltip="80mm Thermal Receipt Format" (click)="thermalPreview.set(true)">
              <lucide-icon [img]="ScrollText" [size]="15" />
            </button>
          </div>
          <button type="button" class="btn btn-primary btn-icon" appTooltip="Print Invoice" (click)="printSheet()">
            <lucide-icon [img]="Printer" [size]="16" />
          </button>
          <button type="button" class="btn btn-outline btn-sm" appTooltip="Direct USB/Serial 80mm ESC/POS Print" (click)="printEscPos()">
            ESC/POS 80mm
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Download PDF" (click)="downloadPdf(selectedInvoice()!.id, selectedInvoice()!.invoiceNumber)">
            <lucide-icon [img]="FileDown" [size]="16" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Email PDF Receipt" (click)="openEmailModal(selectedInvoice()!.id, selectedInvoice()!.invoiceNumber, selectedInvoice()!.customerId)">
            <lucide-icon [img]="Mail" [size]="16" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Share Bill on WhatsApp" (click)="shareOnWhatsApp()">
            <lucide-icon [img]="MessageCircle" [size]="16" />
          </button>
          @if (selectedInvoice()!.isGstInvoice && !selectedInvoice()!.irn && canCancel && selectedInvoice()!.status !== 'Cancelled') {
            <button type="button" class="btn btn-outline btn-sm" [disabled]="generatingIrn()" (click)="generateIrn()">
              {{ generatingIrn() ? 'Generating IRN...' : 'Generate E-Invoice IRN' }}
            </button>
          }
        </div>
        @if (selectedInvoice()!.irn || selectedInvoice()!.eWayBillNumber || (selectedInvoice()!.isGstInvoice && canCancel && selectedInvoice()!.status !== 'Cancelled')) {
          <div class="no-print" style="margin-bottom:0.8rem;padding:0.65rem 0.85rem;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;font-size:0.82rem">
            <div>
              @if (selectedInvoice()!.irn) {
                <div><strong>E-Invoice IRN:</strong> <code style="word-break:break-all">{{ selectedInvoice()!.irn }}</code></div>
                <div><strong>Ack #:</strong> {{ selectedInvoice()!.ackNumber }}</div>
              }
              @if (selectedInvoice()!.eWayBillNumber) {
                <div><strong>E-Waybill #:</strong> {{ selectedInvoice()!.eWayBillNumber }}</div>
              }
            </div>
            @if (selectedInvoice()!.isGstInvoice && canCancel && selectedInvoice()!.status !== 'Cancelled') {
              <div style="display:flex;gap:0.4rem;align-items:center">
                <input
                  type="text"
                  class="form-control"
                  style="width:170px"
                  aria-label="E-Waybill Number"
                  placeholder="E-Waybill # (12-digit)"
                  [ngModel]="ewayInput()"
                  (ngModelChange)="ewayInput.set($event)" />
                <button type="button" class="btn btn-outline btn-sm" [disabled]="savingEway()" (click)="saveEWayBill()">
                  {{ savingEway() ? 'Saving...' : 'Save E-Waybill' }}
                </button>
              </div>
            }
          </div>
        }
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
      }
      <ng-container modal-footer>
        @if (cancelTarget()) {
          <button type="button" class="btn btn-outline" (click)="cancelModalOpen.set(false)">Close</button>
          <button type="button" class="btn btn-danger" [disabled]="cancelling()" (click)="confirmCancel()">
            {{ cancelling() ? 'Cancelling...' : 'Confirm Cancellation' }}
          </button>
        }
      </ng-container>
    </app-modal>

    <app-modal
      [open]="collectModalOpen()"
      [title]="collectTarget() ? 'Collect Credit Due — ' + collectTarget()!.invoiceNumber : 'Collect Credit Due'"
      [subtitle]="collectTarget() ? collectTarget()!.customerName + ' • Invoice Due: ₹' + collectTarget()!.dueAmount.toFixed(2) : ''"
      maxWidth="440px"
      (closed)="collectModalOpen.set(false)">
      @if (collectTarget()) {
        <div class="collect-box">
          <div class="form-group">
            <label>Amount Received (₹) *</label>
            <input type="number" step="0.01" min="0.01" class="form-control" [ngModel]="collectAmount()" (ngModelChange)="collectAmount.set(+$event || 0)" />
          </div>
          <div class="form-group">
            <label>Payment Mode</label>
            <select class="form-control" [ngModel]="collectMethod()" (ngModelChange)="collectMethod.set($event)">
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
            </select>
          </div>
          <div class="form-group">
            <label>Reference / Note (Optional)</label>
            <input type="text" class="form-control" [ngModel]="collectRef()" (ngModelChange)="collectRef.set($event)" placeholder="e.g. UPI Ref #" />
          </div>
          @if (businessUpiId() && collectAmount() > 0) {
            <app-upi-qr
              [upiId]="businessUpiId()"
              [businessName]="businessName()"
              [amount]="collectAmount()"
              [note]="'Invoice ' + collectTarget()!.invoiceNumber"
              [compact]="true" />
          }
        </div>
      }
      <ng-container modal-footer>
        @if (collectTarget()) {
          <button type="button" class="btn btn-outline" (click)="collectModalOpen.set(false)">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="collecting() || collectAmount() <= 0" (click)="submitCollectDue()">
            {{ collecting() ? 'Recording...' : 'Record Payment' }}
          </button>
        }
      </ng-container>
    </app-modal>

    <app-modal
      [open]="returnModalOpen()"
      [title]="returnTarget() ? 'Partial / Item Return — #' + returnTarget()!.invoiceNumber : 'Return Items'"
      subtitle="Returned quantities restore stock immediately and reduce credit due before cash/UPI refund."
      maxWidth="700px"
      (closed)="returnModalOpen.set(false)">
      @if (returnTarget()) {
        <div class="return-box">
          <table class="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th class="num">Billed</th>
                <th class="num">Returned</th>
                <th class="num">Return Qty</th>
                <th class="num">Credit Value</th>
              </tr>
            </thead>
            <tbody>
              @for (item of returnTarget()!.items; track item.id) {
                <tr>
                  <td>
                    <strong>{{ item.productName }}</strong>
                    <div class="item-rate">{{ (item.lineTotal / item.quantity) | inr:true }} / unit</div>
                  </td>
                  <td class="num">{{ item.quantity }}</td>
                  <td class="num">{{ item.returnedQuantity ?? 0 }}</td>
                  <td class="num" style="width:110px">
                    @if (returnableQty(item) > 0) {
                      <input
                        type="number"
                        class="form-control qty-ret-input"
                        min="0"
                        step="1"
                        [max]="returnableQty(item)"
                        [ngModel]="returnQtys()[item.id] || 0"
                        (ngModelChange)="setReturnQty(item.id, +$event || 0, returnableQty(item))" />
                    } @else {
                      <span class="ret-done">Fully returned</span>
                    }
                  </td>
                  <td class="num">
                    <strong>{{ estimateLineRefund(item) | inr:true }}</strong>
                  </td>
                </tr>
              }
            </tbody>
          </table>

          <div class="return-summary">
            <span>Estimated Refund / Due Reduction:</span>
            <strong>{{ totalEstimatedRefund() | inr:true }}</strong>
          </div>

          <div class="form-group">
            <label>Return Reason *</label>
            <input
              type="text"
              class="form-control"
              [ngModel]="returnReason()"
              (ngModelChange)="returnReason.set($event)"
              placeholder="e.g. Damaged pack / size exchange / unused" />
          </div>
        </div>
      }
      <ng-container modal-footer>
        @if (returnTarget()) {
          <button type="button" class="btn btn-outline" (click)="returnModalOpen.set(false)">Close</button>
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="returning() || totalEstimatedRefund() <= 0"
            (click)="confirmReturn()">
            {{ returning() ? 'Processing...' : 'Confirm Item Return' }}
          </button>
        }
      </ng-container>
    </app-modal>

    <app-modal
      [open]="emailModalOpen()"
      [title]="'Email Invoice PDF — #' + emailTargetInvoiceNo()"
      subtitle="Sends the PDF tax/retail invoice as an email attachment."
      maxWidth="460px"
      (closed)="emailModalOpen.set(false)">
      <form id="emailPdfForm" (ngSubmit)="submitEmailPdf()">
        <div class="form-group">
          <label>Recipient Email *</label>
          <input
            type="email"
            required
            class="form-control"
            placeholder="customer@example.com"
            [ngModel]="emailRecipient()"
            (ngModelChange)="emailRecipient.set($event)"
            name="emailRecipient" />
        </div>
        <div class="form-group" style="margin-bottom:0">
          <label>Custom Note (Optional)</label>
          <textarea
            rows="2"
            class="form-control"
            placeholder="Thank you for your business!"
            [ngModel]="emailMessage()"
            (ngModelChange)="emailMessage.set($event)"
            name="emailMessage"></textarea>
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="emailModalOpen.set(false)">Cancel</button>
        <button type="submit" form="emailPdfForm" class="btn btn-primary" [disabled]="sendingEmail()">
          {{ sendingEmail() ? 'Sending...' : 'Send Invoice PDF' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; color: #0f172a; } p { margin: 0; color: #64748b; } }
    .filter-bar { padding: 0.9rem 1.15rem; display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; margin-bottom: 0.85rem; }
    .search-wrap { position: relative; flex: 1; min-width: 165px; .search-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.3rem; padding-right: 2.1rem; } }
    .clear-btn { position: absolute; right: 0.5rem; top: 50%; transform: translateY(-50%); background: #f1f5f9; border: none; border-radius: 999px; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; color: #475569; cursor: pointer; &:hover { background: #e2e8f0; color: #0f172a; } }
    .preset-row { width: 100%; display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; padding-top: 0.2rem; }
    .chip-btn { padding: 0.28rem 0.65rem; border-radius: 999px; border: 1px solid #cbd5e1; background: #fff; color: #475569; font-size: 0.78rem; font-weight: 600; cursor: pointer; &.active { background: #1e3a8a; border-color: #1e3a8a; color: #fff; } }
    .sep { color: #cbd5e1; margin-inline: 0.2rem; }
    .summary-strip { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.75rem; font-size: 0.85rem; color: #475569; strong { color: #0f172a; } }
    .date-filter-grp { display: inline-flex; align-items: center; gap: 0.4rem; span { font-size: 0.78rem; font-weight: 600; color: #64748b; } @media (max-width: 600px) { width: 100%; .date-input { flex: 1; } } }
    .date-input { width: 155px; @media (max-width: 600px) { width: 100%; } }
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
    .collect-box { display: flex; flex-direction: column; gap: 0.75rem; }
    .return-box { display: flex; flex-direction: column; gap: 0.85rem; }
    .qty-ret-input { width: 88px; text-align: right; padding: 0.35rem 0.5rem; margin-left: auto; }
    .item-rate { font-size: 0.74rem; color: #64748b; }
    .ret-done { font-size: 0.75rem; color: #94a3b8; }
    .return-summary {
      display: flex; justify-content: space-between; align-items: center;
      padding: 0.65rem 0.9rem; border-radius: 8px; background: #fffbeb; border: 1px solid #fde68a;
      color: #92400e; font-size: 0.9rem;
    }
    .due-sub { font-size: 0.74rem; color: #dc2626; font-weight: 700; margin-top: 0.1rem; }
    .ret-sub { font-size: 0.74rem; color: #b45309; font-weight: 700; margin-top: 0.1rem; }
  `]
})
export class InvoicesComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  readonly auth = inject(AuthService);
  readonly branchCtx = inject(BranchContextService);
  private readonly toast = inject(ToastService);
  private initialized = false;

  constructor() {
    effect(() => {
      this.branchCtx.selectedBranchId();
      if (this.initialized) {
        this.load();
      }
    }, { allowSignalWrites: true });
  }

  readonly invoices = signal<InvoiceSummary[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly search = signal('');
  readonly fromDate = signal('');
  readonly toDate = signal('');
  readonly datePreset = signal<'all' | 'today' | '7d' | 'month'>('all');
  readonly statusFilter = signal<'ALL' | 'Paid' | 'DUES' | 'Cancelled'>('ALL');
  readonly page = signal(1);
  readonly pageSize = signal(25);

  readonly visibleInvoices = computed(() => {
    const q = this.search().trim().toLowerCase();
    const status = this.statusFilter();
    return this.invoices().filter((inv) => {
      if (status === 'DUES') {
        if (inv.status === 'Cancelled' || inv.dueAmount <= 0) return false;
      } else if (status !== 'ALL' && inv.status !== status) {
        return false;
      }
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.paymentMethodsSummary.toLowerCase().includes(q)
      );
    });
  });

  readonly visiblePaidTotal = computed(() =>
    this.visibleInvoices()
      .filter((inv) => inv.status !== 'Cancelled')
      .reduce((sum, inv) => sum + Math.max(0, inv.grandTotal - (inv.returnedAmount ?? 0)), 0)
  );

  readonly pagedInvoices = computed(() => {
    const list = this.visibleInvoices();
    const size = Math.max(1, this.pageSize());
    const maxPage = Math.max(1, Math.ceil(list.length / size));
    const current = Math.min(Math.max(1, this.page()), maxPage);
    const start = (current - 1) * size;
    return list.slice(start, start + size);
  });

  readonly detailModalOpen = signal(false);
  readonly selectedInvoice = signal<InvoiceDetail | null>(null);
  readonly thermalPreview = signal(false);

  readonly cancelModalOpen = signal(false);
  readonly cancelTarget = signal<InvoiceSummary | null>(null);
  readonly cancelReason = signal('');
  readonly cancelling = signal(false);

  readonly returnModalOpen = signal(false);
  readonly returnTarget = signal<InvoiceDetail | null>(null);
  readonly returnQtys = signal<Record<string, number>>({});
  readonly returnReason = signal('');
  readonly returning = signal(false);

  readonly totalEstimatedRefund = computed(() => {
    const target = this.returnTarget();
    if (!target) return 0;
    return target.items.reduce((sum, item) => sum + this.estimateLineRefund(item), 0);
  });

  readonly collectModalOpen = signal(false);
  readonly collectTarget = signal<InvoiceSummary | null>(null);
  readonly collectAmount = signal(0);
  readonly collectMethod = signal<PaymentMethod>('Cash');
  readonly collectRef = signal('');
  readonly collecting = signal(false);
  readonly businessUpiId = signal<string | null>(null);
  readonly businessName = signal('AKNOVA Store');
  readonly generatingIrn = signal(false);
  readonly savingEway = signal(false);
  readonly ewayInput = signal('');

  readonly Search = Search;
  readonly Eye = Eye;
  readonly Printer = Printer;
  readonly FileDown = FileDown;
  readonly Ban = Ban;
  readonly X = X;
  readonly MessageCircle = MessageCircle;
  readonly CalendarCheck = CalendarCheck;
  readonly FileText = FileText;
  readonly ScrollText = ScrollText;
  readonly RefreshCw = RefreshCw;
  readonly Wallet = Wallet;
  readonly RotateCcw = RotateCcw;
  readonly Mail = Mail;

  readonly emailModalOpen = signal(false);
  readonly emailTargetInvoiceId = signal<string | null>(null);
  readonly emailTargetInvoiceNo = signal('');
  readonly emailRecipient = signal('');
  readonly emailMessage = signal('');
  readonly sendingEmail = signal(false);

  get canCancel(): boolean {
    return this.auth.hasPermission('invoices.edit');
  }

  ngOnInit(): void {
    this.initialized = true;
    this.load();
    this.api.getBusinessSettings().subscribe({
      next: (s) => {
        this.businessUpiId.set(s.upiId || null);
        this.businessName.set(s.businessDisplayName || this.auth.user()?.businessName || 'AKNOVA Store');
      },
      error: () => {}
    });
  }

  applyDatePreset(preset: 'all' | 'today' | '7d' | 'month'): void {
    this.datePreset.set(preset);
    const now = new Date();
    const toIso = (d: Date) => toLocalDateInputValue(d);
    if (preset === 'all') {
      this.fromDate.set('');
      this.toDate.set('');
    } else if (preset === 'today') {
      const today = toIso(now);
      this.fromDate.set(today);
      this.toDate.set(today);
    } else if (preset === '7d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      this.fromDate.set(toIso(start));
      this.toDate.set(toIso(now));
    } else {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      this.fromDate.set(toIso(start));
      this.toDate.set(toIso(now));
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    const branchId = this.branchCtx.selectedBranchId() ?? '';
    this.api.getInvoices(this.search(), this.fromDate(), this.toDate(), '', branchId).subscribe({
      next: (res) => {
        this.invoices.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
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

  openReturn(inv: InvoiceSummary): void {
    this.api.getInvoice(inv.id).subscribe({
      next: (detail) => {
        this.returnTarget.set(detail);
        this.returnQtys.set({});
        this.returnReason.set('');
        this.returnModalOpen.set(true);
      },
      error: () => this.toast.error('Load failed', 'Could not fetch invoice items for return.')
    });
  }

  returnableQty(item: { quantity: number; returnedQuantity?: number }): number {
    return Math.max(0, Number((item.quantity - (item.returnedQuantity ?? 0)).toFixed(3)));
  }

  setReturnQty(itemId: string, qty: number, maxQty: number): void {
    const clamped = Math.max(0, Math.min(maxQty, qty));
    this.returnQtys.update((prev) => ({ ...prev, [itemId]: clamped }));
  }

  estimateLineRefund(item: { id: string; quantity: number; lineTotal: number }): number {
    const retQty = this.returnQtys()[item.id] ?? 0;
    if (retQty <= 0 || item.quantity <= 0) return 0;
    return Number(((item.lineTotal / item.quantity) * retQty).toFixed(2));
  }

  confirmReturn(): void {
    const target = this.returnTarget();
    if (!target || this.returning()) return;

    const items = target.items
      .map((item) => ({ invoiceItemId: item.id, quantity: this.returnQtys()[item.id] ?? 0 }))
      .filter((x) => x.quantity > 0);

    if (items.length === 0) {
      this.toast.error('Quantity needed', 'Enter return quantity for at least one item.');
      return;
    }

    const reason = this.returnReason().trim();
    if (reason.length < 3) {
      this.toast.error('Reason required', 'Enter a brief return reason (at least 3 characters).');
      return;
    }

    this.returning.set(true);
    this.api.returnInvoiceItems(target.id, { items, reason }).subscribe({
      next: () => {
        this.returning.set(false);
        this.returnModalOpen.set(false);
        this.toast.success('Items returned', 'Stock restored and invoice totals updated.');
        this.load();
      },
      error: (err) => {
        this.returning.set(false);
        this.toast.error('Return failed', extractApiError(err, 'Could not process partial return.'));
      }
    });
  }

  openCollectDue(inv: InvoiceSummary): void {
    this.collectTarget.set(inv);
    this.collectAmount.set(inv.dueAmount);
    this.collectMethod.set('Cash');
    this.collectRef.set('');
    this.collectModalOpen.set(true);
  }

  submitCollectDue(): void {
    const inv = this.collectTarget();
    const amount = Number(this.collectAmount());
    if (!inv || !inv.customerId || amount <= 0 || this.collecting()) return;

    this.collecting.set(true);
    this.api.collectCustomerDue(inv.customerId, {
      amount,
      paymentMethod: this.collectMethod(),
      referenceNumber: this.collectRef().trim() || undefined,
      invoiceId: inv.id
    }).subscribe({
      next: () => {
        this.collecting.set(false);
        this.collectModalOpen.set(false);
        this.toast.success('Due collected', `Recorded ₹${amount.toFixed(2)} for #${inv.invoiceNumber}.`);
        this.load();
      },
      error: (err) => {
        this.collecting.set(false);
        this.toast.error('Collection failed', extractApiError(err, 'Could not record due payment.'));
      }
    });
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
        this.toast.error('Cancellation failed', extractApiError(err, 'Could not cancel invoice.'));
      }
    });
  }

  generateIrn(): void {
    const inv = this.selectedInvoice();
    if (!inv || this.generatingIrn()) return;
    this.generatingIrn.set(true);
    this.api.generateInvoiceIrn(inv.id).subscribe({
      next: (updated) => {
        this.generatingIrn.set(false);
        this.selectedInvoice.set(updated);
        this.toast.success('E-Invoice IRN Generated', `Ack # ${updated.ackNumber}`);
      },
      error: (err) => {
        this.generatingIrn.set(false);
        this.toast.error('IRN failed', extractApiError(err, 'Could not generate E-Invoice IRN.'));
      }
    });
  }

  saveEWayBill(): void {
    const inv = this.selectedInvoice();
    const num = this.ewayInput().trim();
    if (!inv || !num || this.savingEway()) return;
    this.savingEway.set(true);
    this.api.attachInvoiceEWayBill(inv.id, num).subscribe({
      next: (updated) => {
        this.savingEway.set(false);
        this.selectedInvoice.set(updated);
        this.ewayInput.set('');
        this.toast.success('E-Waybill Saved', updated.eWayBillNumber ?? num);
      },
      error: (err) => {
        this.savingEway.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not attach E-Waybill.'));
      }
    });
  }

  async printEscPos(): Promise<void> {
    const inv = this.selectedInvoice();
    if (!inv) return;
    if (!isWebSerialSupported()) {
      this.toast.info('WebSerial Unavailable', 'Open in Chrome or Edge on desktop for USB/Serial thermal printing.');
      return;
    }
    try {
      await printEscPosReceipt(inv, false);
      this.toast.success('Printed via ESC/POS', `${inv.invoiceNumber} sent to 80mm thermal printer.`);
    } catch (err) {
      this.toast.error('Printer error', err instanceof Error ? err.message : 'Could not write to thermal printer.');
    }
  }

  printSheet(): void {
    window.print();
  }

  shareOnWhatsApp(): void {
    const inv = this.selectedInvoice();
    if (!inv) return;
    window.open(buildWhatsAppInvoiceUrl(inv), '_blank', 'noopener');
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

  openEmailModal(id: string, invoiceNumber: string, customerId?: string | null): void {
    this.emailTargetInvoiceId.set(id);
    this.emailTargetInvoiceNo.set(invoiceNumber);
    this.emailRecipient.set('');
    this.emailMessage.set('');
    this.emailModalOpen.set(true);

    if (customerId) {
      this.api.getCustomers().subscribe({
        next: (customers) => {
          const match = customers.find((c) => c.id === customerId);
          if (match?.email && !this.emailRecipient()) {
            this.emailRecipient.set(match.email);
          }
        },
        error: () => {}
      });
    }
  }

  submitEmailPdf(): void {
    const id = this.emailTargetInvoiceId();
    const email = this.emailRecipient().trim();
    if (!id || !email || this.sendingEmail()) {
      this.toast.error('Email required', 'Enter a valid recipient email address.');
      return;
    }

    this.sendingEmail.set(true);
    this.api.emailInvoicePdf(id, { email, message: this.emailMessage().trim() || undefined }).subscribe({
      next: (res) => {
        this.sendingEmail.set(false);
        this.emailModalOpen.set(false);
        this.toast.success(res.deliveredViaSmtp ? 'Invoice Emailed' : 'Email Logged (Dev Mode)', res.message);
      },
      error: (err) => {
        this.sendingEmail.set(false);
        this.toast.error('Email failed', extractApiError(err, 'Could not email invoice PDF.'));
      }
    });
  }
}

