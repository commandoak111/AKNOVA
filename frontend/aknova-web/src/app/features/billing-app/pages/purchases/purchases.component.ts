import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { LucideAngularModule, Truck, Plus, FilePlus2, Wallet, RefreshCw, X, ClipboardList, RotateCcw, Trash2, PackageCheck, Pencil, Eye, Ban } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Product, PurchaseBill, PurchaseOrder, PurchaseReturn, Supplier } from '../../../../core/models/api.models';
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
  purchaseInBulk?: boolean;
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
          <button type="button" class="btn btn-outline" (click)="openPoModal()">
            <lucide-icon [img]="ClipboardList" [size]="16" />
            <span>New Purchase Order</span>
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
      <button type="button" [class.active]="tab() === 'orders'" (click)="tab.set('orders')">Purchase Orders ({{ orders().length }})</button>
      <button type="button" [class.active]="tab() === 'returns'" (click)="tab.set('returns')">Debit Notes / Returns ({{ returns().length }})</button>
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
            @if (loading()) {
              @for (n of [1, 2, 3]; track n) {
                <tr><td colspan="8"><div class="skeleton skeleton-line"></div></td></tr>
              }
            } @else if (loadError()) {
              <tr>
                <td colspan="8" class="empty-row">
                  Could not load purchase bills.
                  <button type="button" class="btn btn-outline btn-icon-sm" style="margin-left:0.5rem" appTooltip="Retry" (click)="loadAll()">
                    <lucide-icon [img]="RefreshCw" [size]="14" />
                  </button>
                </td>
              </tr>
            } @else {
              @for (b of bills(); track b.id) {
                <tr>
                  <td><strong>{{ b.billNumber }}</strong>{{ b.branchName ? ' • ' + b.branchName : '' }}</td>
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
                    <div class="row-actions">
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="View Bill Line Items" (click)="detailBill.set(b)">
                        <lucide-icon [img]="Eye" [size]="15" />
                      </button>
                      @if (b.dueAmount > 0 && canPay) {
                        <button type="button" class="btn btn-accent btn-icon-sm" appTooltip="Pay Supplier Due" (click)="openPayModal(b)">
                          <lucide-icon [img]="Wallet" [size]="15" />
                        </button>
                      }
                      @if (canCreate && b.items.length > 0) {
                        <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Purchase Return / Debit Note" (click)="openReturnModal(b)">
                          <lucide-icon [img]="RotateCcw" [size]="15" />
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="8" class="empty-row">No purchase bills recorded yet.</td></tr>
              }
            }
          </tbody>
        </table>
      </div>
    } @else if (tab() === 'orders') {
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>PO #</th>
              <th>Date</th>
              <th>Supplier</th>
              <th>Expected</th>
              <th class="num">Total</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            @for (o of orders(); track o.id) {
              <tr>
                <td><strong>{{ o.orderNumber }}</strong></td>
                <td>{{ o.orderDate | date:'dd MMM yyyy' }}</td>
                <td>{{ o.supplierName }}</td>
                <td>{{ o.expectedDate ? (o.expectedDate | date:'dd MMM yyyy') : '—' }}</td>
                <td class="num"><strong>{{ o.grandTotal | inr:true }}</strong></td>
                <td>
                  <span class="badge" [class.badge-success]="o.status === 'Received'" [class.badge-warning]="o.status === 'Draft'" [class.badge-danger]="o.status === 'Cancelled'">
                    {{ o.status }}
                  </span>
                </td>
                <td>
                  <div class="row-actions">
                    <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="View PO Line Items" (click)="detailOrder.set(o)">
                      <lucide-icon [img]="Eye" [size]="15" />
                    </button>
                    @if (o.status === 'Draft' && canCreate) {
                      <button type="button" class="btn btn-primary btn-sm" [disabled]="saving()" (click)="receivePo(o)">
                        <lucide-icon [img]="PackageCheck" [size]="14" />
                        <span>Receive</span>
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Cancel Draft PO" [disabled]="saving()" (click)="cancelPo(o)">
                        <lucide-icon [img]="Ban" [size]="14" />
                      </button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty-row">No purchase orders created yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    } @else if (tab() === 'returns') {
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Debit Note #</th>
              <th>Date</th>
              <th>Purchase Bill #</th>
              <th>Supplier</th>
              <th>Reason</th>
              <th class="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            @for (r of returns(); track r.id) {
              <tr>
                <td><strong>{{ r.returnNumber }}</strong></td>
                <td>{{ r.returnDate | date:'dd MMM yyyy' }}</td>
                <td>{{ r.billNumber }}</td>
                <td>{{ r.supplierName }}</td>
                <td>{{ r.reason || '—' }}</td>
                <td class="num"><strong>{{ r.totalAmount | inr:true }}</strong></td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="empty-row">No purchase returns recorded yet.</td></tr>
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
              @if (canCreate) { <th>Actions</th> }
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
                @if (canCreate) {
                  <td>
                    <div class="row-actions">
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Supplier" (click)="openSupplierModal(s)">
                        <lucide-icon [img]="Pencil" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Delete Supplier" (click)="deleteSupplier(s)">
                        <lucide-icon [img]="Trash2" [size]="15" />
                      </button>
                    </div>
                  </td>
                }
              </tr>
            } @empty {
              <tr><td [attr.colspan]="canCreate ? 6 : 5" class="empty-row">No suppliers saved yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    <app-modal [open]="supplierModalOpen()" [title]="editingSupplierId() ? 'Edit Supplier' : 'Add Supplier'" maxWidth="460px" (closed)="supplierModalOpen.set(false)">
      <div class="form-box">
        <div class="form-group"><label>Supplier Name *</label><input type="text" class="form-control" [ngModel]="supName()" (ngModelChange)="supName.set($event)" /></div>
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" [ngModel]="supPhone()" (ngModelChange)="supPhone.set($event)" /></div>
        <div class="form-group"><label>GSTIN (Optional)</label><input type="text" class="form-control" [ngModel]="supGstin()" (ngModelChange)="supGstin.set($event)" /></div>
        <div class="form-group"><label>Address (Optional)</label><input type="text" class="form-control" [ngModel]="supAddress()" (ngModelChange)="supAddress.set($event)" /></div>
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="supplierModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="saveSupplier()">
          {{ saving() ? 'Saving...' : 'Save Supplier' }}
        </button>
      </ng-container>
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
              <div class="field-col">
                <label class="line-lbl">Product *</label>
                <select class="form-control" [ngModel]="line.productId" (ngModelChange)="onProductPick(i, $event)">
                  <option value="">Select product...</option>
                  @for (p of products(); track p.id) {
                    <option [value]="p.id">{{ p.name }} ({{ p.unit }})</option>
                  }
                </select>
                @let pickedProd = productForLine(line.productId);
                @if (pickedProd?.bulkUnitName && pickedProd?.unitsPerBulk) {
                  <label style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.72rem;font-weight:600;color:#1e3a8a;margin-top:0.2rem">
                    <input type="checkbox" [ngModel]="!!line.purchaseInBulk" (ngModelChange)="updateLine(i, 'purchaseInBulk', $event)" />
                    <span>Buy in {{ pickedProd!.bulkUnitName }} (1 = {{ pickedProd!.unitsPerBulk }} {{ pickedProd!.unit }})</span>
                  </label>
                }
              </div>
              <div class="field-col">
                <label class="line-lbl">Qty *</label>
                <input type="number" min="0.01" step="1" class="form-control" [ngModel]="line.quantity" (ngModelChange)="updateLine(i, 'quantity', +$event || 0)" />
              </div>
              <div class="field-col">
                <label class="line-lbl">Cost (₹) *</label>
                <input type="number" min="0" step="0.01" class="form-control" [ngModel]="line.unitCost" (ngModelChange)="updateLine(i, 'unitCost', +$event || 0)" />
              </div>
              <div class="field-col">
                <label class="line-lbl">GST %</label>
                <input type="number" min="0" max="100" class="form-control" [ngModel]="line.taxRate" (ngModelChange)="updateLine(i, 'taxRate', +$event || 0)" />
              </div>
              <div class="field-col">
                <label class="line-lbl">Batch #</label>
                <input type="text" class="form-control" placeholder="Optional" [ngModel]="line.batchNumber" (ngModelChange)="updateLine(i, 'batchNumber', $event)" />
              </div>
              <div class="field-col">
                <label class="line-lbl">Expiry</label>
                <input type="date" class="form-control" [ngModel]="line.expiryDate" (ngModelChange)="updateLine(i, 'expiryDate', $event)" />
              </div>
              @if (billLines().length > 1) {
                <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Remove Line" (click)="removeBillLine(i)"><lucide-icon [img]="X" [size]="14" /></button>
              }
            </div>
          }
          <button type="button" class="btn btn-outline btn-sm" (click)="addBillLine()">+ Add Line Item</button>
        </div>
      </div>
      <ng-container modal-footer>
        <strong style="margin-right:auto">Estimated Bill Total: {{ estimatedBillTotal() | inr:true }}</strong>
        <button type="button" class="btn btn-outline" (click)="billModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="savePurchaseBill()">
          {{ saving() ? 'Recording...' : 'Save Purchase & Stock In' }}
        </button>
      </ng-container>
    </app-modal>

    <app-modal [open]="payModalOpen()" [title]="'Pay Supplier Due — ' + (payTarget()?.billNumber || '')" maxWidth="420px" (closed)="payModalOpen.set(false)">
      @if (payTarget()) {
        <div class="form-box">
          <p>Pending Due: <strong>{{ payTarget()!.dueAmount | inr:true }}</strong></p>
          <div class="form-group">
            <label>Payment Amount (₹)</label>
            <input type="number" min="0.01" step="0.01" class="form-control" [ngModel]="payAmount()" (ngModelChange)="payAmount.set(+$event || 0)" />
          </div>
        </div>
      }
      <ng-container modal-footer>
        @if (payTarget()) {
          <button type="button" class="btn btn-outline" (click)="payModalOpen.set(false)">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="saving() || payAmount() <= 0" (click)="submitBillPay()">
            {{ saving() ? 'Recording...' : 'Confirm Supplier Payment' }}
          </button>
        }
      </ng-container>
    </app-modal>

    <app-modal [open]="poModalOpen()" title="Create Purchase Order" subtitle="Draft an order to your supplier and receive it directly into stock upon delivery." maxWidth="720px" (closed)="poModalOpen.set(false)">
      <div class="form-box">
        <div class="grid-3">
          <div class="form-group">
            <label>Supplier *</label>
            <select class="form-control" [ngModel]="poSupplierId()" (ngModelChange)="poSupplierId.set($event)">
              <option value="">Select supplier...</option>
              @for (s of suppliers(); track s.id) {
                <option [value]="s.id">{{ s.name }}</option>
              }
            </select>
          </div>
          <div class="form-group">
            <label>Expected Delivery Date</label>
            <input type="date" class="form-control" [ngModel]="poExpectedDate()" (ngModelChange)="poExpectedDate.set($event)" />
          </div>
          <div class="form-group">
            <label>Notes</label>
            <input type="text" class="form-control" placeholder="Optional PO notes" [ngModel]="poNotes()" (ngModelChange)="poNotes.set($event)" />
          </div>
        </div>
        <div class="lines-box">
          @for (line of poLines(); track $index; let i = $index) {
            <div class="po-line-row">
              <div class="field-col">
                <label class="line-lbl">Product *</label>
                <select class="form-control" [ngModel]="line.productId" (ngModelChange)="onPoProductPick(i, $event)">
                  <option value="">Select product...</option>
                  @for (p of products(); track p.id) {
                    <option [value]="p.id">{{ p.name }} ({{ p.unit }})</option>
                  }
                </select>
              </div>
              <div class="field-col">
                <label class="line-lbl">Qty *</label>
                <input type="number" min="0.01" step="1" class="form-control" [ngModel]="line.quantity" (ngModelChange)="updatePoLine(i, 'quantity', +$event || 0)" />
              </div>
              <div class="field-col">
                <label class="line-lbl">Cost (₹) *</label>
                <input type="number" min="0" step="0.01" class="form-control" [ngModel]="line.unitCost" (ngModelChange)="updatePoLine(i, 'unitCost', +$event || 0)" />
              </div>
              <div class="field-col">
                <label class="line-lbl">GST %</label>
                <input type="number" min="0" max="100" class="form-control" [ngModel]="line.taxRate" (ngModelChange)="updatePoLine(i, 'taxRate', +$event || 0)" />
              </div>
              @if (poLines().length > 1) {
                <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Remove Line" (click)="removePoLine(i)"><lucide-icon [img]="X" [size]="14" /></button>
              }
            </div>
          }
          <button type="button" class="btn btn-outline btn-sm" (click)="addPoLine()">+ Add Order Line</button>
        </div>
      </div>
      <ng-container modal-footer>
        <strong style="margin-right:auto">PO Total: {{ estimatedPoTotal() | inr:true }}</strong>
        <button type="button" class="btn btn-outline" (click)="poModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="savePurchaseOrder()">
          {{ saving() ? 'Creating...' : 'Create Purchase Order' }}
        </button>
      </ng-container>
    </app-modal>

    <app-modal [open]="returnModalOpen()" [title]="'Purchase Return / Debit Note — ' + (returnTarget()?.billNumber || '')" maxWidth="640px" (closed)="returnModalOpen.set(false)">
      @if (returnTarget()) {
        <div class="form-box">
          <div class="form-group">
            <label>Return Reason (Optional)</label>
            <input type="text" class="form-control" placeholder="e.g. Damaged stock or short expiry" [ngModel]="returnReason()" (ngModelChange)="returnReason.set($event)" />
          </div>
          <div class="lines-box">
            @for (it of returnTarget()!.items; track it.id) {
              @let rem = Math.max(0, it.quantity - (it.returnedQuantity ?? 0));
              <div class="ret-row">
                <span><strong>{{ it.productName }}</strong> <small>(Returnable: {{ rem }} of {{ it.quantity }} &#64; {{ it.unitCost | inr:true }})</small></span>
                <div class="field-col">
                  <label class="line-lbl">Return Qty</label>
                  <input type="number" min="0" [max]="rem" step="1" class="form-control num-sm" [ngModel]="returnQtys()[it.id] || 0" (ngModelChange)="setReturnQty(it.id, +$event || 0)" />
                </div>
              </div>
            }
          </div>
        </div>
      }
      <ng-container modal-footer>
        @if (returnTarget()) {
          <button type="button" class="btn btn-outline" (click)="returnModalOpen.set(false)">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="submitPurchaseReturn()">
            {{ saving() ? 'Processing...' : 'Create Debit Note & Deduct Stock' }}
          </button>
        }
      </ng-container>
    </app-modal>

    <app-modal [open]="!!detailBill()" [title]="'Purchase Bill — ' + (detailBill()?.billNumber || '')" maxWidth="680px" (closed)="detailBill.set(null)">
      @if (detailBill(); as b) {
        <div class="form-box">
          <div class="detail-meta">
            <span>Supplier: <strong>{{ b.supplierName }}</strong></span>
            <span>Date: <strong>{{ b.billDate | date:'dd MMM yyyy' }}</strong></span>
            @if (b.branchName) { <span>Outlet: <strong>{{ b.branchName }}</strong></span> }
          </div>
          <table class="data-table">
            <thead><tr><th>Product</th><th class="num">Qty</th><th class="num">Returned</th><th class="num">Cost</th><th class="num">Total</th></tr></thead>
            <tbody>
              @for (it of b.items; track it.id) {
                <tr>
                  <td>{{ it.productName }}{{ it.batchNumber ? ' (' + it.batchNumber + ')' : '' }}</td>
                  <td class="num">{{ it.quantity }}</td>
                  <td class="num">{{ it.returnedQuantity ?? 0 }}</td>
                  <td class="num">{{ it.unitCost | inr:true }}</td>
                  <td class="num"><strong>{{ it.lineTotal | inr:true }}</strong></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-modal>

    <app-modal [open]="!!detailOrder()" [title]="'Purchase Order — ' + (detailOrder()?.orderNumber || '')" maxWidth="680px" (closed)="detailOrder.set(null)">
      @if (detailOrder(); as o) {
        <div class="form-box">
          <div class="detail-meta">
            <span>Supplier: <strong>{{ o.supplierName }}</strong></span>
            <span>Status: <strong>{{ o.status }}</strong></span>
          </div>
          <table class="data-table">
            <thead><tr><th>Product</th><th class="num">Qty</th><th class="num">Unit Cost</th><th class="num">GST%</th><th class="num">Total</th></tr></thead>
            <tbody>
              @for (it of o.items; track it.id) {
                <tr>
                  <td>{{ it.productName }}</td>
                  <td class="num">{{ it.quantity }}</td>
                  <td class="num">{{ it.unitCost | inr:true }}</td>
                  <td class="num">{{ it.taxRate }}%</td>
                  <td class="num"><strong>{{ it.lineTotal | inr:true }}</strong></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.1rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .head-actions, .row-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; }
    .detail-meta { display: flex; flex-wrap: wrap; gap: 1rem; font-size: 0.86rem; color: #475569; }
    .ret-row { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; span small { color: #64748b; } .num-sm { width: 96px; } }
    .tabs-bar { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1rem; button { padding: 0.45rem 0.95rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; cursor: pointer; &.active { background: #1e3a8a; border-color: #1e3a8a; color: #fff; } } }
    .due-text { color: #dc2626; }
    .muted { color: #94a3b8; font-size: 0.8rem; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .form-box { display: flex; flex-direction: column; gap: 0.85rem; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .lines-box { display: flex; flex-direction: column; gap: 0.65rem; background: #f8fafc; padding: 0.8rem; border-radius: 10px; border: 1px solid #e2e8f0; }
    .line-row { display: grid; grid-template-columns: 2fr 80px 92px 74px 96px 136px auto; gap: 0.5rem; align-items: end; @media (max-width: 768px) { grid-template-columns: 1fr 1fr; } }
    .po-line-row { display: grid; grid-template-columns: 2fr 92px 105px 82px auto; gap: 0.5rem; align-items: end; @media (max-width: 768px) { grid-template-columns: 1fr 1fr; } }
    .field-col { display: flex; flex-direction: column; gap: 0.22rem; min-width: 0; }
    .line-lbl { font-size: 0.72rem; font-weight: 700; color: #475569; margin: 0; }
    .bill-foot { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; padding-top: 0.5rem; }
  `]
})
export class PurchasesComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly branchCtx = inject(BranchContextService);
  private readonly confirmDlg = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  readonly Math = Math;

  get canCreate(): boolean {
    return this.auth.hasPermission('purchases.edit');
  }

  get canPay(): boolean {
    return this.auth.hasPermission('purchases.edit');
  }

  readonly tab = signal<'bills' | 'orders' | 'returns' | 'suppliers'>('bills');
  readonly suppliers = signal<Supplier[]>([]);
  readonly bills = signal<PurchaseBill[]>([]);
  readonly orders = signal<PurchaseOrder[]>([]);
  readonly returns = signal<PurchaseReturn[]>([]);
  readonly products = signal<Product[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly saving = signal(false);

  readonly detailBill = signal<PurchaseBill | null>(null);
  readonly detailOrder = signal<PurchaseOrder | null>(null);
  readonly editingSupplierId = signal<string | null>(null);

  readonly Pencil = Pencil;
  readonly Eye = Eye;
  readonly Ban = Ban;

  readonly poModalOpen = signal(false);
  readonly poSupplierId = signal('');
  readonly poExpectedDate = signal('');
  readonly poNotes = signal('');
  readonly poLines = signal<PurchaseLineDraft[]>([{ productId: '', quantity: 1, unitCost: 0, taxRate: 0, batchNumber: '', expiryDate: '' }]);

  readonly returnModalOpen = signal(false);
  readonly returnTarget = signal<PurchaseBill | null>(null);
  readonly returnReason = signal('');
  readonly returnQtys = signal<Record<string, number>>({});

  readonly ClipboardList = ClipboardList;
  readonly RotateCcw = RotateCcw;
  readonly Trash2 = Trash2;
  readonly PackageCheck = PackageCheck;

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

  readonly estimatedPoTotal = computed(() =>
    this.poLines().reduce((sum, l) => {
      const sub = (Number(l.quantity) || 0) * (Number(l.unitCost) || 0);
      const tax = sub * ((Number(l.taxRate) || 0) / 100);
      return sum + sub + tax;
    }, 0)
  );

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    this.loadError.set(false);
    forkJoin({
      suppliers: this.api.getSuppliers(),
      bills: this.api.getPurchaseBills(),
      orders: this.api.getPurchaseOrders(),
      returns: this.api.getPurchaseReturns(),
      products: this.api.getProducts()
    }).subscribe({
      next: ({ suppliers, bills, orders, returns, products }) => {
        this.suppliers.set(suppliers);
        this.bills.set(bills);
        this.orders.set(orders);
        this.returns.set(returns);
        this.products.set(products.filter((p) => p.isActive));
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openPoModal(): void {
    this.poSupplierId.set(this.suppliers()[0]?.id || '');
    this.poExpectedDate.set('');
    this.poNotes.set('');
    this.poLines.set([{ productId: '', quantity: 1, unitCost: 0, taxRate: 0, batchNumber: '', expiryDate: '' }]);
    this.poModalOpen.set(true);
  }

  onPoProductPick(idx: number, productId: string): void {
    const prod = this.products().find((p) => p.id === productId);
    this.poLines.update((list) =>
      list.map((l, i) => (i === idx ? { ...l, productId, unitCost: prod?.costPrice ?? l.unitCost, taxRate: prod?.taxRate ?? l.taxRate } : l))
    );
  }

  updatePoLine<K extends keyof PurchaseLineDraft>(idx: number, key: K, val: PurchaseLineDraft[K]): void {
    this.poLines.update((list) => list.map((l, i) => (i === idx ? { ...l, [key]: val } : l)));
  }

  addPoLine(): void {
    this.poLines.update((list) => [...list, { productId: '', quantity: 1, unitCost: 0, taxRate: 0, batchNumber: '', expiryDate: '' }]);
  }

  removePoLine(idx: number): void {
    this.poLines.update((list) => list.filter((_, i) => i !== idx));
  }

  savePurchaseOrder(): void {
    const valid = this.poLines().filter((l) => l.productId && l.quantity > 0);
    if (!this.poSupplierId() || valid.length === 0) {
      this.toast.error('Invalid PO', 'Select a supplier and at least one product.');
      return;
    }
    this.saving.set(true);
    this.api.createPurchaseOrder({
      supplierId: this.poSupplierId(),
      expectedDate: this.poExpectedDate() || null,
      notes: this.poNotes().trim() || undefined,
      items: valid.map((l) => ({ productId: l.productId, quantity: l.quantity, unitCost: l.unitCost, taxRate: l.taxRate }))
    }).subscribe({
      next: (po) => {
        this.saving.set(false);
        this.poModalOpen.set(false);
        this.toast.success('PO Created', `Purchase Order ${po.orderNumber} created.`);
        this.loadAll();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('PO failed', extractApiError(err, 'Could not create purchase order.'));
      }
    });
  }

  receivePo(po: PurchaseOrder): void {
    this.saving.set(true);
    this.api.receivePurchaseOrder(po.id, { branchId: this.branchCtx.selectedBranchId() }).subscribe({
      next: (bill) => {
        this.saving.set(false);
        this.toast.success('Stock Received', `Converted ${po.orderNumber} into bill ${bill.billNumber}.`);
        this.loadAll();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Receive failed', extractApiError(err, 'Could not receive purchase order.'));
      }
    });
  }

  async cancelPo(po: PurchaseOrder): Promise<void> {
    const ok = await this.confirmDlg.confirm({
      title: 'Cancel Purchase Order',
      message: `Cancel draft Purchase Order ${po.orderNumber}? This cannot be undone.`,
      confirmLabel: 'Cancel PO'
    });
    if (!ok) return;
    this.saving.set(true);
    this.api.cancelPurchaseOrder(po.id).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.success('Purchase Order Cancelled', po.orderNumber);
        this.loadAll();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Cancel failed', extractApiError(err, 'Could not cancel purchase order.'));
      }
    });
  }

  openReturnModal(bill: PurchaseBill): void {
    this.returnTarget.set(bill);
    this.returnReason.set('');
    const init: Record<string, number> = {};
    for (const it of bill.items) init[it.id] = 0;
    this.returnQtys.set(init);
    this.returnModalOpen.set(true);
  }

  setReturnQty(itemId: string, qty: number): void {
    this.returnQtys.update((m) => ({ ...m, [itemId]: qty }));
  }

  submitPurchaseReturn(): void {
    const target = this.returnTarget();
    if (!target) return;
    const qtys = this.returnQtys();
    const items = target.items
      .filter((i) => (qtys[i.id] || 0) > 0)
      .map((i) => ({ purchaseBillItemId: i.id, quantity: qtys[i.id] }));
    if (items.length === 0) {
      this.toast.error('No items', 'Enter return quantity for at least one line.');
      return;
    }
    this.saving.set(true);
    this.api.returnPurchaseBill(target.id, { reason: this.returnReason().trim() || undefined, items }).subscribe({
      next: (ret) => {
        this.saving.set(false);
        this.returnModalOpen.set(false);
        this.toast.success('Debit Note Created', `${ret.returnNumber} recorded and stock deducted.`);
        this.loadAll();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Return failed', extractApiError(err, 'Could not process purchase return.'));
      }
    });
  }

  async deleteSupplier(s: Supplier): Promise<void> {
    const ok = await this.confirmDlg.confirm({
      title: 'Delete Supplier',
      message: `Delete supplier "${s.name}"? Suppliers with bills or POs cannot be deleted.`,
      confirmLabel: 'Delete'
    });
    if (!ok) return;
    this.api.deleteSupplier(s.id).subscribe({
      next: () => {
        this.toast.success('Supplier deleted');
        this.loadAll();
      },
      error: (err) => this.toast.error('Delete failed', extractApiError(err, 'Could not delete supplier.'))
    });
  }

  openSupplierModal(s?: Supplier): void {
    this.editingSupplierId.set(s?.id ?? null);
    this.supName.set(s?.name ?? '');
    this.supPhone.set(s?.phone ?? '');
    this.supGstin.set(s?.gstin ?? '');
    this.supAddress.set(s?.address ?? '');
    this.supplierModalOpen.set(true);
  }

  saveSupplier(): void {
    if (!this.supName().trim() || !this.supPhone().trim()) {
      this.toast.error('Required fields', 'Enter supplier name and phone.');
      return;
    }
    this.saving.set(true);
    const payload = {
      name: this.supName().trim(),
      phone: this.supPhone().trim(),
      gstin: this.supGstin().trim() || undefined,
      address: this.supAddress().trim() || undefined
    };
    const editId = this.editingSupplierId();
    const req$ = editId ? this.api.updateSupplier(editId, payload) : this.api.createSupplier(payload);
    req$.subscribe({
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

  productForLine(productId: string): Product | undefined {
    return this.products().find((p) => p.id === productId);
  }

  addBillLine(): void {
    this.billLines.update((list) => [...list, { productId: '', quantity: 1, unitCost: 0, taxRate: 0, batchNumber: '', expiryDate: '', purchaseInBulk: false }]);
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
      branchId: this.branchCtx.selectedBranchId(),
      items: valid.map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        unitCost: l.unitCost,
        taxRate: l.taxRate,
        batchNumber: l.batchNumber.trim() || undefined,
        expiryDate: l.expiryDate || null,
        purchaseInBulk: Boolean(l.purchaseInBulk)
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
