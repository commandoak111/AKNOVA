import { Component, ElementRef, HostListener, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, Search, Plus, Minus, Trash2, Printer, Download, CheckCircle2, UserPlus, PauseCircle, PlayCircle } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import {
  BusinessSettings,
  Customer,
  InvoiceDetail,
  PaymentMethod,
  Product
} from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { InvoiceSheetComponent } from '../../../../shared/components/invoice-sheet/invoice-sheet.component';

interface CartLine {
  product: Product;
  quantity: number;
  discountAmount: number;
}

interface PaymentEntry {
  method: PaymentMethod;
  amount: number;
  referenceNumber: string;
}

interface HeldBill {
  id: string;
  label: string;
  savedAt: string;
  customerId: string;
  invoiceDiscount: number;
  notes: string;
  lines: { productId: string; quantity: number; discountAmount: number }[];
}

@Component({
  selector: 'app-pos-billing',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, InvoiceSheetComponent],
  template: `
    <div class="page-head no-print">
      <div>
        <h1>POS Sales Billing</h1>
        <p>Press <kbd>F2</kbd> to scan/search barcode, split payments, hold bills, or print A4 / 80mm thermal receipts.</p>
      </div>
      <div class="head-badges">
        @if (heldBills().length > 0) {
          <button type="button" class="btn btn-outline btn-sm" (click)="heldModalOpen.set(true)">
            <lucide-icon [img]="PlayCircle" [size]="15" />
            <span>Held Bills ({{ heldBills().length }})</span>
          </button>
        }
        @if (settings()) {
          <span class="badge" [class.badge-navy]="settings()!.isGstRegistered" [class.badge-neutral]="!settings()!.isGstRegistered">
            {{ settings()!.isGstRegistered ? 'GST (' + (settings()!.isTaxInclusive ? 'Inclusive' : 'Exclusive') + ')' : 'Non-GST' }}
          </span>
        }
      </div>
    </div>

    <div class="pos-layout no-print">
      <!-- Product Catalog Picker -->
      <div class="card catalog-panel">
        <div class="search-box">
          <lucide-icon [img]="Search" [size]="17" />
          <input
            #searchInput
            type="text"
            class="form-control"
            placeholder="Scan barcode or search name/SKU (Enter to quick-add)..."
            [ngModel]="searchTerm()"
            (ngModelChange)="searchTerm.set($event)"
            (keydown.enter)="handleSearchEnter()" />
        </div>

        <div class="product-grid">
          @for (p of filteredProducts(); track p.id) {
            <button
              type="button"
              class="product-tile"
              [disabled]="p.currentStock <= 0"
              (click)="addToCart(p)">
              <div class="tile-top">
                <span class="cat">{{ p.categoryName }}</span>
                <span class="stock" [class.low]="p.isLowStock">
                  {{ p.currentStock }} {{ p.unit }}
                </span>
              </div>
              <strong>{{ p.name }}</strong>
              <div class="tile-bottom">
                <span class="price">{{ p.sellingPrice | inr:true }}</span>
                @if (settings()?.isGstRegistered || p.taxRate > 0) {
                  <small>{{ settings()?.isTaxInclusive ? 'incl.' : '+' }}{{ p.taxRate || settings()?.defaultTaxRate || 0 }}%</small>
                }
              </div>
            </button>
          } @empty {
            <div class="empty-catalog">No matching active products found.</div>
          }
        </div>
      </div>

      <!-- Cart & Checkout -->
      <div class="card checkout-panel">
        <div class="customer-row">
          <div class="form-group cust-select-group">
            <label>Customer (Optional Walk-in)</label>
            <select class="form-control" [ngModel]="selectedCustomerId()" (ngModelChange)="selectedCustomerId.set($event)">
              <option value="">Walk-in Customer</option>
              @for (c of customers(); track c.id) {
                <option [value]="c.id">{{ c.name }} ({{ c.phone }})</option>
              }
            </select>
          </div>
          <button type="button" class="btn btn-outline btn-sm add-cust-btn" (click)="openQuickCustomer()">
            <lucide-icon [img]="UserPlus" [size]="15" />
            <span>New</span>
          </button>
        </div>

        <div class="cart-lines">
          @for (line of cart(); track line.product.id) {
            <div class="cart-item">
              <div class="cart-item-info">
                <strong>{{ line.product.name }}</strong>
                <small>{{ line.product.sellingPrice | inr:true }} / {{ line.product.unit }}</small>
              </div>
              <div class="qty-controls">
                <button type="button" (click)="changeQty(line.product.id, -1)" aria-label="Decrease">
                  <lucide-icon [img]="Minus" [size]="14" />
                </button>
                <input
                  type="number"
                  min="0.01"
                  [max]="line.product.currentStock"
                  [ngModel]="line.quantity"
                  (ngModelChange)="setQty(line.product.id, $event)" />
                <button type="button" (click)="changeQty(line.product.id, 1)" aria-label="Increase">
                  <lucide-icon [img]="Plus" [size]="14" />
                </button>
              </div>
              <div class="disc-col">
                <small>Disc ₹</small>
                <input
                  type="number"
                  min="0"
                  [ngModel]="line.discountAmount"
                  (ngModelChange)="setItemDiscount(line.product.id, $event)" />
              </div>
              <button type="button" class="remove-btn" (click)="removeLine(line.product.id)" aria-label="Remove">
                <lucide-icon [img]="Trash2" [size]="15" />
              </button>
            </div>
          } @empty {
            <div class="empty-cart">Click products or scan a barcode to add items.</div>
          }
        </div>

        <div class="bill-adjustments">
          <div class="form-group">
            <label>Invoice Discount (₹)</label>
            <input
              type="number"
              min="0"
              class="form-control"
              [ngModel]="invoiceDiscount()"
              (ngModelChange)="onInvoiceDiscountChange(+$event || 0)" />
          </div>
          <div class="form-group">
            <label>Bill Notes (Optional)</label>
            <input
              type="text"
              class="form-control"
              placeholder="e.g. Home delivery"
              [ngModel]="invoiceNotes()"
              (ngModelChange)="invoiceNotes.set($event)" />
          </div>
        </div>

        <!-- Split Payments -->
        <div class="payments-section">
          <div class="payments-head">
            <label>Payments (Split Supported)</label>
            <button type="button" class="link-add" (click)="addSplitPayment()" [disabled]="cart().length === 0">
              + Split Payment
            </button>
          </div>
          @for (pay of payments(); track $index; let i = $index) {
            <div class="pay-row">
              <select class="form-control pay-method" [ngModel]="pay.method" (ngModelChange)="updatePayment(i, 'method', $event)">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Card">Card</option>
              </select>
              <input
                type="number"
                step="0.01"
                min="0"
                class="form-control pay-amt"
                [ngModel]="pay.amount"
                (ngModelChange)="updatePayment(i, 'amount', +$event || 0)" />
              <input
                type="text"
                class="form-control pay-ref"
                placeholder="Ref #"
                [ngModel]="pay.referenceNumber"
                (ngModelChange)="updatePayment(i, 'referenceNumber', $event)" />
              @if (payments().length > 1) {
                <button type="button" class="remove-btn" (click)="removePayment(i)" aria-label="Remove payment">
                  <lucide-icon [img]="Trash2" [size]="14" />
                </button>
              }
            </div>
          }
          @if (cart().length > 0 && Math.abs(paymentBalance()) > 0.01) {
            <div class="pay-balance-warn">
              Remaining to allocate: <strong>{{ paymentBalance() | inr:true }}</strong>
              <button type="button" class="btn-link" (click)="autoBalancePayments()">Auto-fill</button>
            </div>
          }
        </div>

        <div class="totals-summary">
          <div><span>Subtotal</span><span>{{ totals().subtotal | inr:true }}</span></div>
          <div><span>Discount</span><span>-{{ totals().totalDiscount | inr:true }}</span></div>
          <div>
            <span>{{ settings()?.taxLabel || 'Tax' }} {{ settings()?.isTaxInclusive ? '(Included)' : '' }}</span>
            <span>{{ totals().taxAmount | inr:true }}</span>
          </div>
          <div class="grand"><span>Grand Total</span><span>{{ totals().grandTotal | inr:true }}</span></div>
        </div>

        <div class="checkout-actions">
          <button
            type="button"
            class="btn btn-outline"
            [disabled]="cart().length === 0"
            (click)="holdCurrentBill()">
            <lucide-icon [img]="PauseCircle" [size]="16" />
            <span>Hold</span>
          </button>
          <button
            type="button"
            class="btn btn-accent btn-lg complete-btn"
            [disabled]="cart().length === 0 || submitting()"
            (click)="submitInvoice()">
            <lucide-icon [img]="CheckCircle2" [size]="18" />
            <span>{{ submitting() ? 'Generating...' : 'Complete Sale' }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Quick Add Customer Modal -->
    <app-modal [open]="quickCustOpen()" title="Quick Add Customer" (closed)="quickCustOpen.set(false)">
      <form [formGroup]="custForm" (ngSubmit)="saveQuickCustomer()">
        <div class="form-group"><label>Name *</label><input type="text" class="form-control" formControlName="name" /></div>
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" formControlName="phone" /></div>
        <div class="form-group"><label>GSTIN (Optional)</label><input type="text" class="form-control" formControlName="gstin" /></div>
        <button type="submit" class="btn btn-primary" [disabled]="savingCust()">{{ savingCust() ? 'Saving...' : 'Add & Select Customer' }}</button>
      </form>
    </app-modal>

    <!-- Held Bills Modal -->
    <app-modal [open]="heldModalOpen()" title="Held / Parked Bills" (closed)="heldModalOpen.set(false)">
      @for (hb of heldBills(); track hb.id) {
        <div class="held-item">
          <div>
            <strong>{{ hb.label }}</strong>
            <small>{{ hb.lines.length }} item(s) • Saved {{ hb.savedAt }}</small>
          </div>
          <div class="held-actions">
            <button type="button" class="btn btn-primary btn-sm" (click)="resumeHeldBill(hb)">Resume</button>
            <button type="button" class="btn btn-outline btn-sm" (click)="discardHeldBill(hb.id)">Discard</button>
          </div>
        </div>
      } @empty {
        <p class="empty-cart">No held bills.</p>
      }
    </app-modal>

    <!-- Generated Invoice Modal -->
    <app-modal
      [open]="invoiceModalOpen()"
      title="Invoice Generated"
      subtitle="Switch between A4 and 80mm thermal receipt or download PDF."
      maxWidth="840px"
      (closed)="invoiceModalOpen.set(false)">
      @if (createdInvoice()) {
        <div class="modal-actions no-print">
          <div class="format-toggle">
            <button type="button" [class.active]="!thermalPreview()" (click)="thermalPreview.set(false)">A4 Invoice</button>
            <button type="button" [class.active]="thermalPreview()" (click)="thermalPreview.set(true)">80mm Thermal</button>
          </div>
          <button type="button" class="btn btn-primary btn-sm" (click)="printInvoice()">
            <lucide-icon [img]="Printer" [size]="15" />
            <span>Print</span>
          </button>
          <button type="button" class="btn btn-outline btn-sm" (click)="downloadPdf()">
            <lucide-icon [img]="Download" [size]="15" />
            <span>Download PDF</span>
          </button>
        </div>
        <app-invoice-sheet [invoice]="createdInvoice()" [thermalMode]="thermalPreview()" />
      }
    </app-modal>
  `,
  styles: [`
    .page-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 1.25rem;

      h1 { margin: 0 0 0.25rem; font-size: 1.5rem; color: #0f172a; }
      p { margin: 0; color: #64748b; font-size: 0.9rem; }
      kbd { padding: 0.1rem 0.35rem; border: 1px solid #cbd5e1; border-radius: 4px; background: #f8fafc; font-size: 0.78rem; }
    }

    .head-badges { display: flex; align-items: center; gap: 0.65rem; }

    .pos-layout {
      display: grid;
      grid-template-columns: 1.18fr 0.82fr;
      gap: 1.25rem;
      align-items: start;

      @media (max-width: 1024px) { grid-template-columns: 1fr; }
    }

    .checkout-panel {
      @media (min-width: 1025px) {
        position: sticky;
        top: 80px;
      }
    }

    .search-box {
      position: relative;
      margin-bottom: 1rem;

      lucide-icon { position: absolute; left: 0.8rem; top: 50%; transform: translateY(-50%); color: #64748b; }
      input { padding-left: 2.4rem; }
    }

    .product-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
      gap: 0.75rem;
      max-height: 610px;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding-right: 0.35rem;
    }

    .product-tile {
      text-align: left;
      padding: 0.85rem;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      min-width: 0;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;

      &:hover:not(:disabled) { border-color: #6d28d9; box-shadow: 0 4px 10px rgba(109, 40, 217, 0.08); }
      &:disabled { opacity: 0.5; cursor: not-allowed; }

      .tile-top {
        display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; font-size: 0.74rem;
        .cat { color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .stock { color: #059669; font-weight: 600; flex-shrink: 0; }
        .stock.low { color: #d97706; }
      }

      strong { font-size: 0.9rem; color: #0f172a; line-height: 1.3; }
      .tile-bottom {
        display: flex; justify-content: space-between; align-items: baseline; margin-top: auto;
        .price { font-weight: 700; color: #1e3a8a; }
        small { font-size: 0.72rem; color: #64748b; }
      }
    }

    .customer-row {
      display: flex;
      align-items: flex-end;
      gap: 0.5rem;
      margin-bottom: 0.75rem;

      .cust-select-group { flex: 1; min-width: 0; margin-bottom: 0; }
      .add-cust-btn { height: 40px; flex-shrink: 0; }
    }

    .cart-lines {
      display: flex;
      flex-direction: column;
      gap: 0.55rem;
      max-height: 240px;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding-right: 0.3rem;
      margin-bottom: 0.9rem;
    }

    .cart-item {
      display: grid;
      grid-template-columns: 1fr auto auto auto;
      align-items: center;
      gap: 0.55rem;
      padding: 0.6rem 0.7rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;

      &-info {
        min-width: 0;
        strong { display: block; font-size: 0.86rem; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        small { font-size: 0.74rem; color: #64748b; }
      }
    }

    .qty-controls {
      display: inline-flex; align-items: center; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff;
      button { background: transparent; border: none; padding: 0.3rem 0.45rem; cursor: pointer; color: #0f172a; &:hover { background: #f1f5f9; } }
      input {
        width: 38px; border: none; text-align: center; font-size: 0.84rem; font-weight: 600; outline: none;
        -moz-appearance: textfield;
        &::-webkit-outer-spin-button, &::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
      }
    }

    .disc-col {
      display: flex; flex-direction: column; align-items: center;
      small { font-size: 0.66rem; color: #64748b; }
      input {
        width: 52px; padding: 0.25rem 0.35rem; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.8rem; text-align: right;
        -moz-appearance: textfield;
        &::-webkit-outer-spin-button, &::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
      }
    }

    .remove-btn { background: transparent; border: none; color: #dc2626; cursor: pointer; padding: 0.2rem; }
    .empty-cart, .empty-catalog { padding: 1.25rem; text-align: center; color: #64748b; font-size: 0.88rem; }

    .bill-adjustments { display: grid; grid-template-columns: 1fr 1fr; gap: 0.7rem; @media (max-width: 480px) { grid-template-columns: 1fr; } }

    .payments-section {
      padding: 0.75rem;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      margin-bottom: 0.9rem;
      background: #ffffff;
    }

    .payments-head {
      display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;
      label { font-size: 0.82rem; font-weight: 600; color: #1e293b; }
      .link-add { background: transparent; border: none; color: #6d28d9; font-weight: 600; font-size: 0.8rem; cursor: pointer; }
    }

    .pay-row {
      display: grid;
      grid-template-columns: 92px minmax(0, 1fr) minmax(0, 1fr) auto;
      gap: 0.45rem;
      align-items: center;
      margin-bottom: 0.4rem;

      .form-control {
        min-width: 0;
        min-height: 36px;
        padding: 0.35rem 0.55rem;
        font-size: 0.84rem;
      }

      @media (max-width: 480px) {
        grid-template-columns: 1fr 1fr;
        .pay-ref { grid-column: 1 / -1; }
      }
    }

    .pay-balance-warn {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 0.8rem; color: #b45309; background: #fffbeb; padding: 0.35rem 0.6rem; border-radius: 6px;
      .btn-link { background: transparent; border: none; color: #1e3a8a; font-weight: 700; cursor: pointer; text-decoration: underline; }
    }

    .totals-summary {
      padding: 0.85rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      font-size: 0.88rem;
      margin-bottom: 0.9rem;

      div { display: flex; justify-content: space-between; color: #475569; }
      .grand { padding-top: 0.45rem; border-top: 1px solid #cbd5e1; font-size: 1.1rem; font-weight: 800; color: #1e3a8a; }
    }

    .checkout-actions {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.65rem;
    }

    .held-item {
      display: flex; justify-content: space-between; align-items: center; gap: 1rem;
      padding: 0.8rem; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 0.65rem;
      strong { display: block; color: #0f172a; }
      small { color: #64748b; font-size: 0.78rem; }
      .held-actions { display: flex; gap: 0.45rem; }
    }

    .modal-actions {
      display: flex; flex-wrap: wrap; align-items: center; gap: 0.65rem; margin-bottom: 1rem;
    }

    .format-toggle {
      display: inline-flex; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; margin-right: auto;
      button {
        padding: 0.35rem 0.75rem; border: none; background: #fff; font-size: 0.82rem; font-weight: 600; color: #475569; cursor: pointer;
        &.active { background: #1e3a8a; color: #fff; }
      }
    }
  `]
})
export class PosBillingComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;
  readonly Math = Math;

  readonly products = signal<Product[]>([]);
  readonly customers = signal<Customer[]>([]);
  readonly settings = signal<BusinessSettings | null>(null);
  readonly cart = signal<CartLine[]>([]);

  readonly searchTerm = signal('');
  readonly selectedCustomerId = signal('');
  readonly invoiceDiscount = signal(0);
  readonly invoiceNotes = signal('');
  readonly payments = signal<PaymentEntry[]>([{ method: 'Cash', amount: 0, referenceNumber: '' }]);
  readonly submitting = signal(false);

  readonly heldBills = signal<HeldBill[]>([]);
  readonly heldModalOpen = signal(false);

  readonly quickCustOpen = signal(false);
  readonly savingCust = signal(false);

  readonly invoiceModalOpen = signal(false);
  readonly createdInvoice = signal<InvoiceDetail | null>(null);
  readonly thermalPreview = signal(false);

  readonly Search = Search;
  readonly Plus = Plus;
  readonly Minus = Minus;
  readonly Trash2 = Trash2;
  readonly Printer = Printer;
  readonly Download = Download;
  readonly CheckCircle2 = CheckCircle2;
  readonly UserPlus = UserPlus;
  readonly PauseCircle = PauseCircle;
  readonly PlayCircle = PlayCircle;

  readonly custForm = this.fb.nonNullable.group({
    name: ['', [Validators.required]],
    phone: ['', [Validators.required]],
    gstin: ['']
  });

  readonly filteredProducts = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    return this.products().filter((p) => {
      if (!p.isActive) return false;
      if (!term) return true;
      return (
        p.name.toLowerCase().includes(term) ||
        (p.sku?.toLowerCase().includes(term) ?? false) ||
        (p.barcode?.toLowerCase().includes(term) ?? false)
      );
    });
  });

  readonly totals = computed(() => {
    const cfg = this.settings();
    const lines = this.cart();
    const applyTax = Boolean(cfg?.isGstRegistered || (cfg?.defaultTaxRate ?? 0) > 0 || lines.some((l) => l.product.taxRate > 0));
    const inclusive = Boolean(cfg?.isTaxInclusive);

    let subtotal = 0;
    let itemDisc = 0;
    const pre = lines.map((l) => {
      const gross = l.quantity * l.product.sellingPrice;
      const net = Math.max(0, gross - l.discountAmount);
      const rate = applyTax ? (l.product.taxRate > 0 ? l.product.taxRate : cfg?.defaultTaxRate ?? 0) : 0;
      subtotal += gross;
      itemDisc += l.discountAmount;
      return { net, rate };
    });

    const netBeforeInv = subtotal - itemDisc;
    const invDisc = Math.min(Math.max(0, this.invoiceDiscount()), netBeforeInv);
    let taxAmount = 0;
    for (const row of pre) {
      const share = netBeforeInv > 0 ? invDisc * (row.net / netBeforeInv) : 0;
      const netLine = row.net - share;
      if (row.rate > 0) {
        taxAmount += inclusive ? (netLine * row.rate) / (100 + row.rate) : netLine * (row.rate / 100);
      }
    }

    const totalDiscount = itemDisc + invDisc;
    const grandTotal = inclusive
      ? Math.max(0, subtotal - totalDiscount)
      : Math.max(0, subtotal - totalDiscount + taxAmount);

    return { subtotal, totalDiscount, taxAmount, grandTotal };
  });

  readonly paymentBalance = computed(() => {
    const allocated = this.payments().reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    return Number((this.totals().grandTotal - allocated).toFixed(2));
  });

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'F2') {
      event.preventDefault();
      this.searchInput?.nativeElement.focus();
    }
  }

  ngOnInit(): void {
    this.loadData();
    this.loadHeldBills();
  }

  private get heldStorageKey(): string {
    return `aknova_held_bills_${this.auth.user()?.businessId || 'default'}`;
  }

  loadData(): void {
    this.api.getProducts().subscribe((res) => this.products.set(res));
    this.api.getCustomers().subscribe((res) => this.customers.set(res));
    this.api.getBusinessSettings().subscribe((res) => this.settings.set(res));
  }

  handleSearchEnter(): void {
    const term = this.searchTerm().trim().toLowerCase();
    if (!term) return;
    const active = this.products().filter((p) => p.isActive && p.currentStock > 0);
    const exact = active.find(
      (p) => p.barcode?.toLowerCase() === term || p.sku?.toLowerCase() === term
    );
    const matches = this.filteredProducts().filter((p) => p.currentStock > 0);
    const target = exact ?? (matches.length === 1 ? matches[0] : undefined);

    if (target) {
      this.addToCart(target);
      this.searchTerm.set('');
    }
  }

  addToCart(product: Product): void {
    this.cart.update((lines) => {
      const existing = lines.find((l) => l.product.id === product.id);
      if (existing) {
        if (existing.quantity + 1 > product.currentStock) {
          this.toast.error('Stock limit reached', `Only ${product.currentStock} ${product.unit} available.`);
          return lines;
        }
        return lines.map((l) => (l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...lines, { product, quantity: 1, discountAmount: 0 }];
    });
    this.syncSinglePaymentAmount();
  }

  changeQty(productId: string, delta: number): void {
    this.cart.update((lines) =>
      lines
        .map((l) => {
          if (l.product.id !== productId) return l;
          const next = l.quantity + delta;
          if (next > l.product.currentStock) {
            this.toast.error('Insufficient stock', `Max available: ${l.product.currentStock}`);
            return l;
          }
          return { ...l, quantity: next };
        })
        .filter((l) => l.quantity > 0)
    );
    this.syncSinglePaymentAmount();
  }

  setQty(productId: string, rawQty: number): void {
    const qty = Number(rawQty);
    if (!qty || qty <= 0) return;
    this.cart.update((lines) =>
      lines.map((l) => (l.product.id === productId ? { ...l, quantity: Math.min(qty, l.product.currentStock) } : l))
    );
    this.syncSinglePaymentAmount();
  }

  setItemDiscount(productId: string, rawDisc: number): void {
    const disc = Math.max(0, Number(rawDisc) || 0);
    this.cart.update((lines) =>
      lines.map((l) => (l.product.id === productId ? { ...l, discountAmount: disc } : l))
    );
    this.syncSinglePaymentAmount();
  }

  removeLine(productId: string): void {
    this.cart.update((lines) => lines.filter((l) => l.product.id !== productId));
    this.syncSinglePaymentAmount();
  }

  onInvoiceDiscountChange(value: number): void {
    this.invoiceDiscount.set(Math.max(0, value));
    this.syncSinglePaymentAmount();
  }

  private syncSinglePaymentAmount(): void {
    if (this.payments().length === 1) {
      const grand = Number(this.totals().grandTotal.toFixed(2));
      this.payments.update((list) => [{ ...list[0], amount: grand }]);
    }
  }

  addSplitPayment(): void {
    const rem = Math.max(0, this.paymentBalance());
    this.payments.update((list) => [
      ...list,
      { method: list[0]?.method === 'Cash' ? 'UPI' : 'Cash', amount: rem, referenceNumber: '' }
    ]);
  }

  updatePayment(index: number, field: keyof PaymentEntry, value: string | number): void {
    this.payments.update((list) =>
      list.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    );
  }

  removePayment(index: number): void {
    this.payments.update((list) => list.filter((_, i) => i !== index));
    this.syncSinglePaymentAmount();
  }

  autoBalancePayments(): void {
    const rem = this.paymentBalance();
    this.payments.update((list) => {
      const last = list.length - 1;
      return list.map((p, i) => (i === last ? { ...p, amount: Number(Math.max(0, p.amount + rem).toFixed(2)) } : p));
    });
  }

  openQuickCustomer(): void {
    this.custForm.reset({ name: '', phone: '', gstin: '' });
    this.quickCustOpen.set(true);
  }

  saveQuickCustomer(): void {
    if (this.custForm.invalid) {
      this.custForm.markAllAsTouched();
      return;
    }
    this.savingCust.set(true);
    const val = this.custForm.getRawValue();
    this.api.createCustomer({ ...val, isActive: true }).subscribe({
      next: (cust) => {
        this.savingCust.set(false);
        this.quickCustOpen.set(false);
        this.customers.update((list) => [...list, cust]);
        this.selectedCustomerId.set(cust.id);
        this.toast.success('Customer added & selected', cust.name);
      },
      error: (err) => {
        this.savingCust.set(false);
        this.toast.error('Failed', err?.error?.detail || 'Could not add customer.');
      }
    });
  }

  holdCurrentBill(): void {
    const items = this.cart();
    if (items.length === 0) return;

    const customerName = this.customers().find((c) => c.id === this.selectedCustomerId())?.name || 'Walk-in';
    const next: HeldBill = {
      id: Date.now().toString(),
      label: `${customerName} (${items.length} items)`,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      customerId: this.selectedCustomerId(),
      invoiceDiscount: this.invoiceDiscount(),
      notes: this.invoiceNotes(),
      lines: items.map((l) => ({
        productId: l.product.id,
        quantity: l.quantity,
        discountAmount: l.discountAmount
      }))
    };

    const updated = [next, ...this.heldBills()];
    this.heldBills.set(updated);
    localStorage.setItem(this.heldStorageKey, JSON.stringify(updated));

    this.cart.set([]);
    this.selectedCustomerId.set('');
    this.invoiceDiscount.set(0);
    this.invoiceNotes.set('');
    this.payments.set([{ method: 'Cash', amount: 0, referenceNumber: '' }]);
    this.toast.success('Bill parked', 'Resume anytime from Held Bills.');
  }

  resumeHeldBill(bill: HeldBill): void {
    const productMap = new Map(this.products().map((p) => [p.id, p]));
    const restored: CartLine[] = [];
    for (const l of bill.lines) {
      const prod = productMap.get(l.productId);
      if (prod && prod.currentStock > 0) {
        restored.push({
          product: prod,
          quantity: Math.min(l.quantity, prod.currentStock),
          discountAmount: l.discountAmount
        });
      }
    }

    this.cart.set(restored);
    this.selectedCustomerId.set(bill.customerId);
    this.invoiceDiscount.set(bill.invoiceDiscount);
    this.invoiceNotes.set(bill.notes);
    this.payments.set([{ method: 'Cash', amount: 0, referenceNumber: '' }]);
    this.syncSinglePaymentAmount();
    this.discardHeldBill(bill.id);
    this.heldModalOpen.set(false);
  }

  discardHeldBill(id: string): void {
    const updated = this.heldBills().filter((b) => b.id !== id);
    this.heldBills.set(updated);
    localStorage.setItem(this.heldStorageKey, JSON.stringify(updated));
  }

  private loadHeldBills(): void {
    try {
      const raw = localStorage.getItem(this.heldStorageKey);
      if (raw) this.heldBills.set(JSON.parse(raw) as HeldBill[]);
    } catch {
      this.heldBills.set([]);
    }
  }

  submitInvoice(): void {
    const items = this.cart();
    if (items.length === 0) return;

    if (Math.abs(this.paymentBalance()) > 0.01) {
      this.toast.error('Payment mismatch', 'Payment total must match the Grand Total.');
      return;
    }

    const validPayments = this.payments().filter((p) => p.amount > 0);
    if (validPayments.length === 0) {
      this.toast.error('Payment required', 'Enter at least one payment amount.');
      return;
    }

    this.submitting.set(true);
    this.api
      .createInvoice({
        customerId: this.selectedCustomerId() || null,
        invoiceDiscountAmount: this.invoiceDiscount(),
        notes: this.invoiceNotes().trim() || undefined,
        items: items.map((l) => ({
          productId: l.product.id,
          quantity: l.quantity,
          discountAmount: l.discountAmount
        })),
        payments: validPayments.map((p) => ({
          paymentMethod: p.method,
          amount: Number(p.amount.toFixed(2)),
          referenceNumber: p.referenceNumber.trim() || undefined
        }))
      })
      .subscribe({
        next: (invoice) => {
          this.submitting.set(false);
          this.createdInvoice.set(invoice);
          this.invoiceModalOpen.set(true);
          this.cart.set([]);
          this.selectedCustomerId.set('');
          this.invoiceDiscount.set(0);
          this.invoiceNotes.set('');
          this.payments.set([{ method: 'Cash', amount: 0, referenceNumber: '' }]);
          this.loadData();
          this.toast.success('Invoice created', `#${invoice.invoiceNumber}`);
        },
        error: (err) => {
          this.submitting.set(false);
          this.toast.error('Billing failed', err?.error?.detail || 'Could not create invoice.');
        }
      });
  }

  printInvoice(): void {
    window.print();
  }

  downloadPdf(): void {
    const inv = this.createdInvoice();
    if (!inv) return;
    this.api.downloadInvoicePdf(inv.id).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${inv.invoiceNumber}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}
