import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Truck, Plus, FilePlus2, Wallet, RefreshCw, X } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Product, PurchaseBill, Supplier } from '../../../../core/models/api.models';
import { extractApiError } from '../../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

interface PurchaseLineDraft {
  productId: string;
  quantity: number;
  unitCost: number;
  taxRate: number;
  batchNumber: string;
  expiryDate: string;
}

@Component({
  selector: 'app-purchases',
  standalone: true,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Suppliers &amp; Purchase Inward</h1>
        <p>Record supplier bills to auto-increment stock, update cost/expiry, and track vendor payables &amp; GST ITC.</p>
      </div>
      @if (canCreate) {
        <div class="head-actions">
          <button type="button" class="btn btn-outline" (click)="openSupplierModal()">
            <lucide-icon [img]="Plus" [size]="16" />
            <span>Add Supplier</span>
          </button>
          <button type="button" class="btn btn-primary" (click)="openBillModal()">
            <lucide-icon [img]="FilePlus2" [size]="16" />
            <span>New Purchase Bill</span>
          </button>
        </div>
      }
    </div>

    <div class="tabs-bar">
      <button type="button" [class.active]="tab() === 'bills'" (click)="tab.set('bills')">Purchase Bills ({{ bills().length }})</button>
      <button type="button" [class.active]="tab() === 'suppliers'" (click)="tab.set('suppliers')">Suppliers ({{ suppliers().length }})</button>
    </div>

    @if (tab() === 'bills') {
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Bill #</th>
              <th>Date</th>
              <th>Supplier</th>
              <th class="num">Tax (ITC)</th>
              <th class="num">Total</th>
              <th class="num">Payable</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            @for (b of bills(); track b.id) {
              <tr>
                <td><strong>{{ b.billNumber }}</strong></td>
                <td>{{ b.billDate | date:'dd MMM yyyy' }}</td>
                <td>{{ b.supplierName }}</td>
                <td class="num">{{ b.taxAmount | inr:true }}</td>
                <td class="num"><strong>{{ b.grandTotal | inr:true }}</strong></td>
                <td class="num">
                  @if (b.dueAmount > 0) {
                    <strong class="due-text">{{ b.dueAmount | inr:true }}</strong>
                  } @else {
                    <span>₹0.00</span>
                  }
                </td>
                <td>
                  <span class="badge"
                    [class.badge-success]="b.status === 'Paid'"
                    [class.badge-warning]="b.status === 'PartiallyPaid'"
                    [class.badge-danger]="b.status === 'Credit'">
                    {{ b.status }}
                  </span>
                </td>
                <td>
                  @if (b.dueAmount > 0 && canPay) {
                    <button type="button" class="btn btn-accent btn-icon-sm" appTooltip="Pay Supplier Due" (click)="openPayModal(b)">
                      <lucide-icon [img]="Wallet" [size]="15" />
                    </button>
                  } @else if (b.dueAmount > 0) {
                    <span class="muted">Due</span>
                  } @else {
                    <span class="muted">Settled</span>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="8" class="empty-row">No purchase bills recorded yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Supplier</th>
              <th>Phone / GSTIN</th>
              <th class="num">Bills</th>
              <th class="num">Total Purchased</th>
              <th class="num">Pending Payable</th>
            </tr>
          </thead>
          <tbody>
            @for (s of suppliers(); track s.id) {
              <tr>
                <td><strong>{{ s.name }}</strong></td>
                <td>{{ s.phone }}{{ s.gstin ? ' • ' + s.gstin : '' }}</td>
                <td class="num">{{ s.billCount }}</td>
                <td class="num">{{ s.totalPurchased | inr:true }}</td>
                <td class="num"><strong [class.due-text]="s.pendingPayable > 0">{{ s.pendingPayable | inr:true }}</strong></td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="empty-row">No suppliers saved yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    <app-modal [open]="supplierModalOpen()" title="Add Supplier" maxWidth="460px" (closed)="supplierModalOpen.set(false)">
      <div class="form-box">
        <div class="form-group"><label>Supplier Name *</label><input type="text" class="form-control" [ngModel]="supName()" (ngModelChange)="supName.set($event)" /></div>
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" [ngModel]="supPhone()" (ngModelChange)="supPhone.set($event)" /></div>
        <div class="form-group"><label>GSTIN (Optional)</label><input type="text" class="form-control" [ngModel]="supGstin()" (ngModelChange)="supGstin.set($event)" /></div>
        <div class="form-group"><label>Address (Optional)</label><input type="text" class="form-control" [ngModel]="supAddress()" (ngModelChange)="supAddress.set($event)" /></div>
        <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="saveSupplier()">
          {{ saving() ? 'Saving...' : 'Save Supplier' }}
        </button>
      </div>
    </app-modal>

    <app-modal [open]="billModalOpen()" title="Record Purchase Inward Bill" subtitle="Updates stock quantities, latest cost price, batch/expiry, and GST ITC." maxWidth="780px" (closed)="billModalOpen.set(false)">
      <div class="form-box">
        <div class="grid-3">
          <div class="form-group">
            <label>Supplier *</label>
            <select class="form-control" [ngModel]="billSupplierId()" (ngModelChange)="billSupplierId.set($event)">
              <option value="">Select supplier...</option>
              @for (s of suppliers(); track s.id) {
                <option [value]="s.id">{{ s.name }}</option>
              }
            </select>
          </div>
          <div class="form-group">
            <label>Supplier Bill #</label>
            <input type="text" class="form-control" placeholder="Auto-generated if blank" [ngModel]="billNumber()" (ngModelChange)="billNumber.set($event)" />
          </div>
          <div class="form-group">
            <label>Paid Now (₹)</label>
            <input type="number" min="0" step="0.01" class="form-control" [ngModel]="billPaidAmount()" (ngModelChange)="billPaidAmount.set(+$event || 0)" />
          </div>
        </div>

        <div class="lines-box">
          @for (line of billLines(); track $index; let i = $index) {
            <div class="line-row">
              <select class="form-control" [ngModel]="line.productId" (ngModelChange)="onProductPick(i, $event)">
                <option value="">Select product...</option>
                @for (p of products(); track p.id) {
                  <option [value]="p.id">{{ p.name }} ({{ p.unit }})</option>
                }
              </select>
              <input type="number" min="0.01" step="1" class="form-control num-sm" placeholder="Qty" [ngModel]="line.quantity" (ngModelChange)="updateLine(i, 'quantity', +$event || 0)" />
              <input type="number" min="0" step="0.01" class="form-control num-sm" placeholder="Cost" [ngModel]="line.unitCost" (ngModelChange)="updateLine(i, 'unitCost', +$event || 0)" />
              <input type="number" min="0" max="100" class="form-control num-xs" placeholder="GST%" [ngModel]="line.taxRate" (ngModelChange)="updateLine(i, 'taxRate', +$event || 0)" />
              <input type="text" class="form-control num-sm" placeholder="Batch" [ngModel]="line.batchNumber" (ngModelChange)="updateLine(i, 'batchNumber', $event)" />
              <input type="date" class="form-control date-sm" [ngModel]="line.expiryDate" (ngModelChange)="updateLine(i, 'expiryDate', $event)" />
              @if (billLines().length > 1) {
                <button type="button" class="btn btn-outline btn-icon-sm" (click)="removeBillLine(i)"><lucide-icon [img]="X" [size]="14" /></button>
              }
            </div>
          }
          <button type="button" class="btn btn-outline btn-sm" (click)="addBillLine()">+ Add Line Item</button>
        </div>

        <div class="bill-foot">
          <strong>Estimated Bill Total: {{ estimatedBillTotal() | inr:true }}</strong>
          <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="savePurchaseBill()">
            {{ saving() ? 'Recording...' : 'Save Purchase & Stock In' }}
          </button>
        </div>
      </div>
    </app-modal>

    <app-modal [open]="payModalOpen()" [title]="'Pay Supplier Due — ' + (payTarget()?.billNumber || '')" maxWidth="420px" (closed)="payModalOpen.set(false)">
      @if (payTarget()) {
        <div class="form-box">
          <p>Pending Due: <strong>{{ payTarget()!.dueAmount | inr:true }}</strong></p>
          <div class="form-group">
            <label>Payment Amount (₹)</label>
            <input type="number" min="0.01" step="0.01" class="form-control" [ngModel]="payAmount()" (ngModelChange)="payAmount.set(+$event || 0)" />
          </div>
          <button type="button" class="btn btn-primary" [disabled]="saving() || payAmount() <= 0" (click)="submitBillPay()">
            {{ saving() ? 'Recording...' : 'Confirm Supplier Payment' }}
          </button>
        </div>
      }
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.1rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .head-actions { display: flex; gap: 0.6rem; flex-wrap: wrap; }
    .tabs-bar { display: flex; gap: 0.5rem; margin-bottom: 1rem; button { padding: 0.45rem 0.95rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; cursor: pointer; &.active { background: #1e3a8a; border-color: #1e3a8a; color: #fff; } } }
    .due-text { color: #dc2626; }
    .muted { color: #94a3b8; font-size: 0.8rem; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .form-box { display: flex; flex-direction: column; gap: 0.85rem; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .lines-box { display: flex; flex-direction: column; gap: 0.55rem; background: #f8fafc; padding: 0.75rem; border-radius: 10px; border: 1px solid #e2e8f0; }
    .line-row { display: grid; grid-template-columns: 2fr 80px 90px 72px 95px 135px auto; gap: 0.45rem; align-items: center; @media (max-width: 768px) { grid-template-columns: 1fr 1fr; } }
    .bill-foot { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; padding-top: 0.5rem; }
  `]
})
export class PurchasesComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  get canCreate(): boolean {
    return this.auth.hasPermission('purchases.edit');
  }

  get canPay(): boolean {
    return this.auth.hasPermission('purchases.edit');
  }

  readonly tab = signal<'bills' | 'suppliers'>('bills');
  readonly suppliers = signal<Supplier[]>([]);
  readonly bills = signal<PurchaseBill[]>([]);
  readonly products = signal<Product[]>([]);
  readonly saving = signal(false);

  readonly supplierModalOpen = signal(false);
  readonly supName = signal('');
  readonly supPhone = signal('');
  readonly supGstin = signal('');
  readonly supAddress = signal('');

  readonly billModalOpen = signal(false);
  readonly billSupplierId = signal('');
  readonly billNumber = signal('');
  readonly billPaidAmount = signal(0);
  readonly billLines = signal<PurchaseLineDraft[]>([{ productId: '', quantity: 1, unitCost: 0, taxRate: 0, batchNumber: '', expiryDate: '' }]);

  readonly payModalOpen = signal(false);
  readonly payTarget = signal<PurchaseBill | null>(null);
  readonly payAmount = signal(0);

  readonly Truck = Truck;
  readonly Plus = Plus;
  readonly FilePlus2 = FilePlus2;
  readonly Wallet = Wallet;
  readonly RefreshCw = RefreshCw;
  readonly X = X;

  readonly estimatedBillTotal = computed(() =>
    this.billLines().reduce((sum, l) => {
      const sub = (Number(l.quantity) || 0) * (Number(l.unitCost) || 0);
      const tax = sub * ((Number(l.taxRate) || 0) / 100);
      return sum + sub + tax;
    }, 0)
  );

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.api.getSuppliers().subscribe((res) => this.suppliers.set(res));
    this.api.getPurchaseBills().subscribe((res) => this.bills.set(res));
    this.api.getProducts().subscribe((res) => this.products.set(res.filter((p) => p.isActive)));
  }

  openSupplierModal(): void {
    this.supName.set('');
    this.supPhone.set('');
    this.supGstin.set('');
    this.supAddress.set('');
    this.supplierModalOpen.set(true);
  }

  saveSupplier(): void {
    if (!this.supName().trim() || !this.supPhone().trim()) {
      this.toast.error('Required fields', 'Enter supplier name and phone.');
      return;
    }
    this.saving.set(true);
    this.api.createSupplier({
      name: this.supName().trim(),
      phone: this.supPhone().trim(),
      gstin: this.supGstin().trim() || undefined,
      address: this.supAddress().trim() || undefined
    }).subscribe({
      next: () => {
        this.saving.set(false);
        this.supplierModalOpen.set(false);
        this.toast.success('Supplier saved');
        this.loadAll();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not save supplier.'));
      }
    });
  }

  openBillModal(): void {
    this.billSupplierId.set(this.suppliers()[0]?.id || '');
    this.billNumber.set('');
    this.billPaidAmount.set(0);
    this.billLines.set([{ productId: '', quantity: 1, unitCost: 0, taxRate: 0, batchNumber: '', expiryDate: '' }]);
    this.billModalOpen.set(true);
  }

  onProductPick(idx: number, productId: string): void {
    const prod = this.products().find((p) => p.id === productId);
    this.billLines.update((list) =>
      list.map((l, i) =>
        i === idx
          ? {
              ...l,
              productId,
              unitCost: prod?.costPrice ?? l.unitCost,
              taxRate: prod?.taxRate ?? l.taxRate
            }
          : l
      )
    );
  }

  updateLine<K extends keyof PurchaseLineDraft>(idx: number, key: K, val: PurchaseLineDraft[K]): void {
    this.billLines.update((list) => list.map((l, i) => (i === idx ? { ...l, [key]: val } : l)));
  }

  addBillLine(): void {
    this.billLines.update((list) => [...list, { productId: '', quantity: 1, unitCost: 0, taxRate: 0, batchNumber: '', expiryDate: '' }]);
  }

  removeBillLine(idx: number): void {
    this.billLines.update((list) => list.filter((_, i) => i !== idx));
  }

  savePurchaseBill(): void {
    const valid = this.billLines().filter((l) => l.productId && l.quantity > 0);
    if (!this.billSupplierId() || valid.length === 0) {
      this.toast.error('Invalid purchase', 'Select a supplier and at least one product.');
      return;
    }
    this.saving.set(true);
    this.api.createPurchaseBill({
      supplierId: this.billSupplierId(),
      billNumber: this.billNumber().trim() || undefined,
      paidAmount: Number(this.billPaidAmount()) || 0,
      items: valid.map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        unitCost: l.unitCost,
        taxRate: l.taxRate,
        batchNumber: l.batchNumber.trim() || undefined,
        expiryDate: l.expiryDate || null
      }))
    }).subscribe({
      next: (created) => {
        this.saving.set(false);
        this.billModalOpen.set(false);
        this.toast.success('Stock Updated', `Purchase ${created.billNumber} recorded.`);
        this.loadAll();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not record purchase bill.'));
      }
    });
  }

  openPayModal(bill: PurchaseBill): void {
    this.payTarget.set(bill);
    this.payAmount.set(bill.dueAmount);
    this.payModalOpen.set(true);
  }

  submitBillPay(): void {
    const target = this.payTarget();
    if (!target || this.payAmount() <= 0) return;
    this.saving.set(true);
    this.api.payPurchaseBill(target.id, this.payAmount()).subscribe({
      next: () => {
        this.saving.set(false);
        this.payModalOpen.set(false);
        this.toast.success('Supplier payment recorded');
        this.loadAll();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Payment failed', extractApiError(err, 'Could not record supplier payment.'));
      }
    });
  }
}
