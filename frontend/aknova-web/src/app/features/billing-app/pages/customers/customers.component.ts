import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, UserPlus, Pencil, Search, ShoppingCart, X, Receipt, Eye, FileDown, Printer, MessageCircle, ArrowLeft, FileText, ScrollText, RefreshCw, Wallet, Trash2, Mail } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { extractApiError } from '../../../../core/utils/api-error';
import { createPagination } from '../../../../core/utils/pagination';
import { Customer, InvoiceDetail, InvoiceSummary, PaymentMethod } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { InvoiceSheetComponent } from '../../../../shared/components/invoice-sheet/invoice-sheet.component';
import { buildWhatsAppDueReminderUrl, buildWhatsAppInvoiceUrl } from '../../../../core/utils/whatsapp-share';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';
import { UpiQrComponent } from '../../../../shared/components/upi-qr/upi-qr.component';

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [DatePipe, RouterLink, FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, InvoiceSheetComponent, TooltipDirective, UpiQrComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Customers</h1>
        <p>Track repeat shoppers, contact details, optional GSTINs, and purchase totals.</p>
      </div>
      @if (canEdit) {
        <button type="button" class="btn btn-primary btn-icon" appTooltip="Add New Customer" (click)="openCreate()">
          <lucide-icon [img]="UserPlus" [size]="18" />
        </button>
      }
    </div>

    <div class="card filter-bar">
      <div class="search-wrap">
        <lucide-icon [img]="Search" [size]="16" class="search-icon" />
        <input
          type="text"
          class="form-control"
          placeholder="Search customer name, phone, or GSTIN..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
          (keyup.enter)="load()" />
        @if (search()) {
          <button type="button" class="clear-btn" (click)="search.set('')" aria-label="Clear search">
            <lucide-icon [img]="X" [size]="14" />
          </button>
        }
      </div>
      <label class="due-toggle">
        <input type="checkbox" [ngModel]="duesOnly()" (ngModelChange)="duesOnly.set($event)" />
        <span>Pending Dues Only</span>
      </label>
      @if (totalPendingDues() > 0) {
        <span class="badge badge-danger">Pending Udhaar: {{ totalPendingDues() | inr:true }}</span>
        @if (canEdit) {
          <button type="button" class="btn btn-outline btn-sm" [disabled]="sendingReminders()" (click)="sendAllDueReminders()">
            <lucide-icon [img]="Mail" [size]="14" />
            <span>{{ sendingReminders() ? 'Sending...' : 'Send Email Reminders' }}</span>
          </button>
        }
      }
      <span class="count-hint">{{ visibleCustomers().length }} customer(s)</span>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Phone</th>
            <th>Email</th>
            <th>GSTIN</th>
            <th>Invoices</th>
            <th>Total Spent</th>
            <th>Pending Due</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (n of [1, 2, 3, 4]; track n) {
              <tr><td colspan="8"><div class="skeleton skeleton-line"></div></td></tr>
            }
          } @else if (loadError()) {
            <tr>
              <td colspan="8" class="empty-row">
                Could not load customers.
                <button type="button" class="btn btn-outline btn-icon-sm" style="margin-left: 0.5rem" appTooltip="Retry Loading Customers" (click)="load()">
                  <lucide-icon [img]="RefreshCw" [size]="14" />
                </button>
              </td>
            </tr>
          } @else {
            @for (c of pager.items(); track c.id) {
              <tr>
                <td><strong>{{ c.name }}</strong></td>
                <td>{{ c.phone }}</td>
                <td>{{ c.email || '—' }}</td>
                <td>{{ c.gstin || '—' }}</td>
                <td>{{ c.invoiceCount }}</td>
                <td><strong>{{ c.totalSpent | inr:true }}</strong></td>
                <td>
                  @if (c.pendingDue > 0) {
                    <span class="badge badge-danger">{{ c.pendingDue | inr:true }}</span>
                  } @else {
                    <span class="badge badge-success">Settled</span>
                  }
                </td>
                <td>
                  <div class="row-actions">
                    @if (auth.hasPermission('pos.view')) {
                      <a [routerLink]="['/app/pos']" [queryParams]="{ customerId: c.id }" class="btn btn-primary btn-icon-sm" appTooltip="Start New POS Bill for Customer">
                        <lucide-icon [img]="ShoppingCart" [size]="15" />
                      </a>
                    }
                    @if (c.pendingDue > 0) {
                      @if (canEdit) {
                        <button type="button" class="btn btn-accent btn-icon-sm" appTooltip="Collect Credit / Due Payment" (click)="openCollectDue(c)">
                          <lucide-icon [img]="Wallet" [size]="15" />
                        </button>
                      }
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Send WhatsApp Due Reminder" (click)="sendDueReminder(c)">
                        <lucide-icon [img]="MessageCircle" [size]="15" />
                      </button>
                    }
                    <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="View Purchase History" (click)="openHistory(c)">
                      <lucide-icon [img]="Receipt" [size]="15" />
                    </button>
                    @if (canEdit) {
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Customer" (click)="openEdit(c)">
                        <lucide-icon [img]="Pencil" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Delete Customer" (click)="deleteCustomer(c)">
                        <lucide-icon [img]="Trash2" [size]="15" />
                      </button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="8" class="empty-row">No customers found.</td></tr>
            }
          }
        </tbody>
      </table>
    </div>

    @if (pager.totalPages() > 1) {
      <div class="pager-bar">
        <span>Showing {{ pager.startIndex() }}–{{ pager.endIndex() }} of {{ pager.total() }} customers</span>
        <div class="pager-actions">
          <button type="button" class="btn btn-outline btn-sm" [disabled]="pager.page() <= 1" (click)="pager.prev()">Previous</button>
          <span>Page {{ pager.page() }} / {{ pager.totalPages() }}</span>
          <button type="button" class="btn btn-outline btn-sm" [disabled]="pager.page() >= pager.totalPages()" (click)="pager.next()">Next</button>
        </div>
      </div>
    }

    <app-modal
      [open]="collectOpen()"
      [title]="collectCustomer() ? 'Collect Credit Due — ' + collectCustomer()!.name : 'Collect Credit Due'"
      [subtitle]="collectCustomer() ? 'Pending Balance: ₹' + collectCustomer()!.pendingDue.toFixed(2) + ' • Settled oldest bill first (FIFO)' : ''"
      maxWidth="460px"
      (closed)="collectOpen.set(false)">
      <form id="collectDueForm" [formGroup]="collectForm" (ngSubmit)="submitDueCollection()">
        <div class="form-group">
          <label>Collection Amount (₹) *</label>
          <input type="number" step="0.01" min="0.01" class="form-control" formControlName="amount" />
        </div>
        <div class="form-group">
          <label>Payment Mode *</label>
          <select class="form-control" formControlName="paymentMethod">
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
          </select>
        </div>
        <div class="form-group">
          <label>Reference / Note (Optional)</label>
          <input type="text" class="form-control" formControlName="referenceNumber" placeholder="e.g. UPI Ref or Cash receipt" />
        </div>
        @if (businessUpiId() && (+collectForm.controls.amount.value || 0) > 0) {
          <div style="margin-bottom: 0.85rem">
            <app-upi-qr
              [upiId]="businessUpiId()"
              [businessName]="businessName()"
              [amount]="+collectForm.controls.amount.value || 0"
              [note]="'Credit settlement - ' + (collectCustomer()?.name || 'Customer')"
              [compact]="true" />
          </div>
        }
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="collectOpen.set(false)">Cancel</button>
        <button type="submit" form="collectDueForm" class="btn btn-primary" [disabled]="collecting()">
          {{ collecting() ? 'Recording...' : 'Record Payment' }}
        </button>
      </ng-container>
    </app-modal>

    <app-modal [open]="modalOpen()" [title]="editingId() ? 'Edit Customer' : 'Add Customer'" (closed)="modalOpen.set(false)">
      <form id="customerForm" [formGroup]="form" (ngSubmit)="save()">
        <div class="form-group"><label>Customer Name *</label><input type="text" class="form-control" formControlName="name" /></div>
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" formControlName="phone" /></div>
        <div class="form-group"><label>Email</label><input type="email" class="form-control" formControlName="email" /></div>
        <div class="form-group"><label>Address</label><input type="text" class="form-control" formControlName="address" /></div>
        <div class="form-group"><label>Customer GSTIN (Optional)</label><input type="text" class="form-control" formControlName="gstin" /></div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="modalOpen.set(false)">Cancel</button>
        <button type="submit" form="customerForm" class="btn btn-primary" [disabled]="saving()">{{ saving() ? 'Saving...' : 'Save Customer' }}</button>
      </ng-container>
    </app-modal>

    <app-modal
      [open]="historyOpen()"
      [title]="historyCustomer() ? historyCustomer()!.name + ' — Purchase History' : 'Purchase History'"
      [subtitle]="historyCustomer() ? historyCustomer()!.phone + ' • ' + historyCustomer()!.invoiceCount + ' invoice(s) • ' + (historyCustomer()!.totalSpent | inr:true) : ''"
      maxWidth="840px"
      (closed)="historyOpen.set(false)">
      @if (historyLoading()) {
        <div class="skeleton skeleton-line" style="margin-bottom: 0.65rem"></div>
        <div class="skeleton skeleton-line" style="margin-bottom: 0.65rem"></div>
        <div class="skeleton skeleton-line" style="width: 75%"></div>
      } @else if (selectedInvoice()) {
        <div class="modal-actions no-print">
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Back to Purchase History" (click)="selectedInvoice.set(null)">
            <lucide-icon [img]="ArrowLeft" [size]="16" />
          </button>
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
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Download PDF" (click)="downloadPdf(selectedInvoice()!.id, selectedInvoice()!.invoiceNumber)">
            <lucide-icon [img]="FileDown" [size]="16" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Share Bill on WhatsApp" (click)="shareOnWhatsApp(selectedInvoice()!)">
            <lucide-icon [img]="MessageCircle" [size]="16" />
          </button>
        </div>
        <app-invoice-sheet [invoice]="selectedInvoice()" [thermalMode]="thermalPreview()" />
      } @else {
        @if (historyInvoices().length > 0 && historyCustomer()) {
          <div style="display:flex;justify-content:flex-end;margin-bottom:0.65rem">
            <button type="button" class="btn btn-outline btn-sm" (click)="printCustomerStatement()">
              <lucide-icon [img]="Printer" [size]="14" />
              <span>Print / PDF Khata Statement</span>
            </button>
          </div>
        }
        <div class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Date</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Total</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (inv of historyInvoices(); track inv.id) {
                <tr>
                  <td><strong>{{ inv.invoiceNumber }}</strong></td>
                  <td>{{ inv.invoiceDate | date:'dd MMM yyyy, h:mm a' }}</td>
                  <td>{{ inv.paymentMethodsSummary }}</td>
                  <td>
                    <span class="badge" [class.badge-success]="inv.status === 'Paid'" [class.badge-danger]="inv.status === 'Cancelled'">
                      {{ inv.status }}
                    </span>
                  </td>
                  <td><strong>{{ inv.grandTotal | inr:true }}</strong></td>
                  <td>
                    <div class="row-actions">
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="View & Print Invoice" (click)="viewInvoice(inv.id)">
                        <lucide-icon [img]="Eye" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Download PDF" (click)="downloadPdf(inv.id, inv.invoiceNumber)">
                        <lucide-icon [img]="FileDown" [size]="15" />
                      </button>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="empty-row">No invoices recorded for this customer yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .filter-bar { padding: 0.9rem 1.15rem; display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; margin-bottom: 1.25rem; }
    .search-wrap { position: relative; flex: 1; min-width: 165px; .search-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.3rem; padding-right: 2.1rem; } }
    .clear-btn { position: absolute; right: 0.5rem; top: 50%; transform: translateY(-50%); background: #f1f5f9; border: none; border-radius: 999px; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; color: #475569; cursor: pointer; }
    .due-toggle { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; font-weight: 600; color: #334155; cursor: pointer; }
    .cancel-actions { display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.5rem; }
    .count-hint { font-size: 0.84rem; color: #64748b; font-weight: 600; }
    .row-actions { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .modal-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.65rem; margin-bottom: 1rem; }
    .format-toggle {
      display: inline-flex; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; margin-right: auto;
      button {
        padding: 0.35rem 0.75rem; border: none; background: #fff; font-size: 0.82rem; font-weight: 600; color: #475569; cursor: pointer;
        &.active { background: #1e3a8a; color: #fff; }
      }
    }
  `]
})
export class CustomersComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  readonly auth = inject(AuthService);
  private readonly confirmDlg = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly customers = signal<Customer[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly search = signal('');
  readonly duesOnly = signal(false);
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);

  readonly collectOpen = signal(false);
  readonly collecting = signal(false);
  readonly collectCustomer = signal<Customer | null>(null);
  readonly businessUpiId = signal<string | null>(null);
  readonly businessName = signal('AKNOVA Store');

  readonly historyOpen = signal(false);
  readonly historyLoading = signal(false);
  readonly historyCustomer = signal<Customer | null>(null);
  readonly historyInvoices = signal<InvoiceSummary[]>([]);
  readonly selectedInvoice = signal<InvoiceDetail | null>(null);
  readonly thermalPreview = signal(false);

  readonly totalPendingDues = computed(() =>
    this.customers().reduce((sum, c) => sum + (c.pendingDue || 0), 0)
  );

  readonly visibleCustomers = computed(() => {
    const q = this.search().trim().toLowerCase();
    const onlyDue = this.duesOnly();
    return this.customers().filter((c) => {
      if (onlyDue && c.pendingDue <= 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.gstin?.toLowerCase().includes(q) ?? false)
      );
    });
  });

  readonly pager = createPagination(this.visibleCustomers, 25);

  readonly UserPlus = UserPlus;
  readonly Pencil = Pencil;
  readonly Search = Search;
  readonly ShoppingCart = ShoppingCart;
  readonly X = X;
  readonly Receipt = Receipt;
  readonly Eye = Eye;
  readonly FileDown = FileDown;
  readonly Printer = Printer;
  readonly MessageCircle = MessageCircle;
  readonly ArrowLeft = ArrowLeft;
  readonly FileText = FileText;
  readonly ScrollText = ScrollText;
  readonly RefreshCw = RefreshCw;
  readonly Wallet = Wallet;
  readonly Trash2 = Trash2;
  readonly Mail = Mail;
  readonly sendingReminders = signal(false);

  get canEdit(): boolean {
    return this.auth.hasPermission('customers.edit');
  }

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required]],
    phone: ['', [Validators.required]],
    email: [''],
    address: [''],
    gstin: [''],
    isActive: [true]
  });

  readonly collectForm = this.fb.nonNullable.group({
    amount: [0, [Validators.min(0.01)]],
    paymentMethod: ['Cash' as PaymentMethod, [Validators.required]],
    referenceNumber: ['']
  });

  ngOnInit(): void {
    this.load();
    this.api.getBusinessSettings().subscribe({
      next: (s) => {
        this.businessUpiId.set(s.upiId || null);
        this.businessName.set(s.businessDisplayName || this.auth.user()?.businessName || 'AKNOVA Store');
      },
      error: () => {}
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getCustomers().subscribe({
      next: (res) => {
        this.customers.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openCreate(): void {
    this.editingId.set(null);
    this.form.reset({ name: '', phone: '', email: '', address: '', gstin: '', isActive: true });
    this.modalOpen.set(true);
  }

  openEdit(c: Customer): void {
    this.editingId.set(c.id);
    this.form.reset({
      name: c.name,
      phone: c.phone,
      email: c.email || '',
      address: c.address || '',
      gstin: c.gstin || '',
      isActive: c.isActive
    });
    this.modalOpen.set(true);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const val = this.form.getRawValue();
    const id = this.editingId();
    const req$ = id ? this.api.updateCustomer(id, val) : this.api.createCustomer(val);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success('Customer saved');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not save customer.'));
      }
    });
  }

  openCollectDue(customer: Customer): void {
    this.collectCustomer.set(customer);
    this.collectForm.reset({
      amount: customer.pendingDue,
      paymentMethod: 'Cash',
      referenceNumber: ''
    });
    this.collectOpen.set(true);
  }

  submitDueCollection(): void {
    const target = this.collectCustomer();
    if (!target || this.collectForm.invalid) {
      this.collectForm.markAllAsTouched();
      return;
    }

    const val = this.collectForm.getRawValue();
    this.collecting.set(true);
    this.api.collectCustomerDue(target.id, {
      amount: Number(val.amount),
      paymentMethod: val.paymentMethod,
      referenceNumber: val.referenceNumber.trim() || undefined
    }).subscribe({
      next: (updated) => {
        this.collecting.set(false);
        this.collectOpen.set(false);
        this.toast.success('Payment recorded', `${updated.name} remaining due: ₹${updated.pendingDue.toFixed(2)}`);
        this.load();
      },
      error: (err) => {
        this.collecting.set(false);
        this.toast.error('Collection failed', extractApiError(err, 'Could not record credit payment.'));
      }
    });
  }

  sendDueReminder(customer: Customer): void {
    const bizName = this.businessName() || this.auth.user()?.businessName || 'AKNOVA Store';
    window.open(buildWhatsAppDueReminderUrl(customer, bizName, this.businessUpiId()), '_blank', 'noopener');
  }

  openHistory(customer: Customer): void {
    this.historyCustomer.set(customer);
    this.selectedInvoice.set(null);
    this.historyInvoices.set([]);
    this.historyLoading.set(true);
    this.historyOpen.set(true);

    this.api.getInvoices('', '', '', customer.id).subscribe({
      next: (res) => {
        this.historyInvoices.set(res);
        this.historyLoading.set(false);
      },
      error: () => {
        this.historyLoading.set(false);
        this.toast.error('Failed to load', 'Could not fetch customer purchase history.');
      }
    });
  }

  viewInvoice(id: string): void {
    this.api.getInvoice(id).subscribe((detail) => this.selectedInvoice.set(detail));
  }

  printSheet(): void {
    window.print();
  }

  printCustomerStatement(): void {
    const cust = this.historyCustomer();
    const list = this.historyInvoices();
    if (!cust) return;
    const win = window.open('', '_blank', 'width=860,height=700');
    if (!win) {
      window.print();
      return;
    }
    const fmt = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rows = list.map((inv) => `<tr>
      <td><strong>${esc(inv.invoiceNumber)}</strong></td>
      <td>${new Date(inv.invoiceDate).toLocaleDateString('en-IN')}</td>
      <td>${esc(inv.status)}</td>
      <td class="num">${fmt(inv.grandTotal)}</td>
      <td class="num">${fmt(inv.paidAmount)}</td>
      <td class="num" style="color:${inv.dueAmount > 0 ? '#dc2626' : '#059669'};font-weight:700">${fmt(inv.dueAmount)}</td>
    </tr>`).join('');
    win.document.write(`<!doctype html><html><head><title>Customer Statement — ${esc(cust.name)}</title><style>
      body { font-family: Inter, -apple-system, sans-serif; color: #0f172a; padding: 24px; max-width: 800px; margin: 0 auto; }
      h1 { margin: 0 0 4px; font-size: 20px; } p.sub { margin: 0 0 16px; color: #64748b; font-size: 13px; }
      .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 16px; }
      .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; }
      .box small { display: block; color: #64748b; font-size: 11px; } .box strong { font-size: 16px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      th, td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; }
      th.num, td.num { text-align: right; }
    </style></head><body>
      <h1>Customer Ledger / Khata Statement</h1>
      <p class="sub">${esc(cust.name)} (${esc(cust.phone)}) • Generated ${new Date().toLocaleString('en-IN')}</p>
      <div class="summary">
        <div class="box"><small>Total Invoices</small><strong>${cust.invoiceCount}</strong></div>
        <div class="box"><small>Total Billed</small><strong>${fmt(cust.totalSpent)}</strong></div>
        <div class="box"><small>Pending Balance Due</small><strong style="color:${cust.pendingDue > 0 ? '#dc2626' : '#059669'}">${fmt(cust.pendingDue)}</strong></div>
      </div>
      <table><thead><tr><th>Invoice #</th><th>Date</th><th>Status</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Due</th></tr></thead><tbody>${rows}</tbody></table>
      <script>window.onload=function(){window.print();};</script>
    </body></html>`);
    win.document.close();
  }

  shareOnWhatsApp(invoice: InvoiceDetail): void {
    window.open(buildWhatsAppInvoiceUrl(invoice), '_blank', 'noopener');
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

  sendAllDueReminders(): void {
    this.sendingReminders.set(true);
    this.api.sendDueReminders().subscribe({
      next: (res) => {
        this.sendingReminders.set(false);
        this.toast.success(
          'Due Reminders Processed',
          `${res.emailsSent} email(s) sent out of ${res.totalCustomersWithDue} due customer(s). ${res.whatsAppOnlyCount} phone-only customer(s) skipped.`
        );
      },
      error: (err) => {
        this.sendingReminders.set(false);
        this.toast.error('Reminder failed', extractApiError(err, 'Could not send due reminders.'));
      }
    });
  }

  async deleteCustomer(c: Customer): Promise<void> {
    const ok = await this.confirmDlg.confirm({
      title: 'Delete Customer',
      message: `Delete customer "${c.name}"? Customers with existing invoices cannot be deleted.`,
      confirmLabel: 'Delete'
    });
    if (!ok) return;
    this.api.deleteCustomer(c.id).subscribe({
      next: () => {
        this.toast.success('Customer deleted');
        this.load();
      },
      error: (err) => this.toast.error('Delete failed', extractApiError(err, 'Could not delete customer.'))
    });
  }
}

