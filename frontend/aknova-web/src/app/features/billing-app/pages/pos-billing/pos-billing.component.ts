import { Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  LucideAngularModule,
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  FileDown,
  CheckCircle2,
  UserPlus,
  PauseCircle,
  PlayCircle,
  X,
  Banknote,
  QrCode,
  CreditCard,
  RotateCcw,
  MessageCircle,
  Clock,
  Split,
  RefreshCw,
  FileText,
  ScrollText,
  CirclePlus,
  Loader2,
  Sparkles,
  Wand2,
  Wallet,
  Mic,
  MicOff,
  Camera,
  Wifi,
  WifiOff
} from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { OfflinePosService } from '../../../../core/services/offline-pos.service';
import { buildWhatsAppInvoiceUrl } from '../../../../core/utils/whatsapp-share';
import {
  AiParsedOrderResult,
  AiPosRecommendation,
  BusinessSettings,
  Customer,
  InvoiceDetail,
  PaymentMethod,
  Product
} from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { InvoiceSheetComponent } from '../../../../shared/components/invoice-sheet/invoice-sheet.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';
import { UpiQrComponent } from '../../../../shared/components/upi-qr/upi-qr.component';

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
  imports: [FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, InvoiceSheetComponent, TooltipDirective, UpiQrComponent],
  template: `
    <div class="page-head no-print">
      <div>
        <h1>POS Sales Billing</h1>
        <p>Press <kbd>F2</kbd> to search, <kbd>F4</kbd> / <kbd>Alt+V</kbd> for voice add, <kbd>Ctrl+Enter</kbd> to complete sale.</p>
      </div>
      <div class="head-badges">
        <button
          type="button"
          class="btn btn-icon"
          [class.btn-primary]="autoPrint()"
          [class.btn-outline]="!autoPrint()"
          [appTooltip]="autoPrint() ? 'Auto-Print Receipt: ON' : 'Auto-Print Receipt: OFF'"
          tooltipPosition="bottom"
          (click)="toggleAutoPrint()">
          <lucide-icon [img]="Printer" [size]="16" />
        </button>
        @if (!offline.isOnline() || offline.queuedInvoices().length > 0) {
          <button
            type="button"
            class="btn btn-sm"
            [class.btn-danger]="!offline.isOnline()"
            [class.btn-accent]="offline.isOnline()"
            [disabled]="!offline.isOnline() || offline.syncing()"
            [appTooltip]="offline.isOnline() ? 'Sync Offline Bills Now' : 'Offline Mode Active — Bills Queue Locally'"
            tooltipPosition="bottom"
            (click)="syncOfflineNow()">
            <lucide-icon [img]="offline.isOnline() ? Wifi : WifiOff" [size]="14" />
            <span>
              {{ !offline.isOnline() ? 'Offline' : offline.syncing() ? 'Syncing...' : 'Sync' }}
              @if (offline.queuedInvoices().length > 0) { ({{ offline.queuedInvoices().length }}) }
            </span>
          </button>
        }
        <button
          type="button"
          class="btn btn-outline btn-icon"
          appTooltip="AI Paste Customer Order (WhatsApp / Text)"
          tooltipPosition="bottom"
          (click)="openPasteOrderModal()">
          <lucide-icon [img]="Wand2" [size]="17" />
        </button>
        @if (heldBills().length > 0) {
          <button
            type="button"
            class="btn btn-outline btn-icon badge-host"
            appTooltip="View Held / Parked Bills"
            tooltipPosition="bottom"
            (click)="heldModalOpen.set(true)">
            <lucide-icon [img]="Clock" [size]="17" />
            <span class="mini-count">{{ heldBills().length }}</span>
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
        <div class="catalog-toolbar">
          <div class="search-box">
            <lucide-icon [img]="Search" [size]="17" class="search-icon" />
            <input
              #searchInput
              type="text"
              class="form-control"
              placeholder="Scan barcode or search name/SKU (Enter to quick-add)..."
              [ngModel]="searchTerm()"
              (ngModelChange)="searchTerm.set($event)"
              (keydown.enter)="handleSearchEnter()" />
            @if (searchTerm()) {
              <button type="button" class="clear-search-btn" appTooltip="Clear Search" (click)="searchTerm.set('')">
                <lucide-icon [img]="X" [size]="15" />
              </button>
            }
          </div>
          <label class="stock-toggle">
            <input type="checkbox" [ngModel]="inStockOnly()" (ngModelChange)="inStockOnly.set($event)" />
            <span>In Stock</span>
          </label>
          <button
            type="button"
            class="btn btn-icon-sm"
            [class.btn-danger]="voiceListening()"
            [class.btn-outline]="!voiceListening()"
            [appTooltip]="voiceListening() ? 'Stop Voice Input (F4 / Alt+V)' : 'Voice Add Items (F4 / Alt+V)'"
            (click)="toggleVoiceOrder()">
            <lucide-icon [img]="voiceListening() ? MicOff : Mic" [size]="16" />
          </button>
          <button
            type="button"
            class="btn btn-outline btn-icon-sm"
            appTooltip="Camera Barcode Scanner"
            (click)="openBarcodeScanner()">
            <lucide-icon [img]="Camera" [size]="16" />
          </button>
        </div>

        @if (categories().length > 0) {
          <div class="category-pills" role="tablist" aria-label="Filter by category">
            <button
              type="button"
              class="cat-pill"
              [class.active]="selectedCategory() === ''"
              (click)="selectedCategory.set('')">
              All ({{ activeProductCount() }})
            </button>
            @for (cat of categories(); track cat) {
              <button
                type="button"
                class="cat-pill"
                [class.active]="selectedCategory() === cat"
                (click)="selectedCategory.set(cat)">
                {{ cat }}
              </button>
            }
          </div>
        }

        <div class="product-grid">
          @if (catalogLoading()) {
            @for (n of [1, 2, 3, 4, 5, 6]; track n) {
              <div class="product-tile">
                <div class="skeleton skeleton-line" style="width: 60%; margin-bottom: 0.4rem"></div>
                <div class="skeleton skeleton-line" style="height: 18px; margin-bottom: 0.4rem"></div>
                <div class="skeleton skeleton-line" style="width: 45%"></div>
              </div>
            }
          } @else if (catalogError()) {
            <div class="empty-catalog">
              <p>Could not load product catalog.</p>
              <button type="button" class="btn btn-primary btn-icon" appTooltip="Retry Loading Catalog" (click)="loadData()">
                <lucide-icon [img]="RefreshCw" [size]="16" />
              </button>
            </div>
          } @else {
            @for (p of filteredProducts(); track p.id) {
              @let inCartQty = cartQtyMap().get(p.id) || 0;
              <button
                type="button"
                class="product-tile"
                [class.in-cart]="inCartQty > 0"
                [disabled]="p.currentStock <= 0"
                (click)="addToCart(p)">
                <div class="tile-top">
                  <span class="cat">{{ p.categoryName }}</span>
                  @if (p.currentStock <= 0) {
                    <span class="stock out">Out</span>
                  } @else {
                    <span class="stock" [class.low]="p.isLowStock">
                      {{ p.currentStock }} {{ p.unit }}
                    </span>
                  }
                </div>
                <strong>{{ p.name }}</strong>
                <div class="tile-meta">
                  <span>{{ p.sku || p.barcode || 'Standard' }}</span>
                  @if (inCartQty > 0) {
                    <span class="in-cart-pill">{{ inCartQty }} in cart</span>
                  }
                </div>
                <div class="tile-bottom">
                  <span class="price">{{ p.sellingPrice | inr:true }}</span>
                  @if (settings()?.isGstRegistered || p.taxRate > 0) {
                    <small>{{ settings()?.isTaxInclusive ? 'incl.' : '+' }}{{ p.taxRate || settings()?.defaultTaxRate || 0 }}%</small>
                  }
                </div>
              </button>
            } @empty {
              <div class="empty-catalog">
                <p>No matching products found.</p>
                @if (searchTerm() || selectedCategory() || inStockOnly()) {
                  <button type="button" class="btn btn-outline btn-icon" appTooltip="Reset Catalog Filters" (click)="resetCatalogFilters()">
                    <lucide-icon [img]="RotateCcw" [size]="15" />
                  </button>
                }
              </div>
            }
          }
        </div>
      </div>

      <!-- Cart & Checkout -->
      <div class="card checkout-panel">
        <div class="cart-head">
          <div class="cart-title">
            <strong>Current Bill</strong>
            <span>{{ cart().length }} item(s) • {{ totalUnits() }} unit(s)</span>
          </div>
          @if (cart().length > 0) {
            <button type="button" class="clear-cart-btn btn-icon-sm" appTooltip="Clear Current Cart" (click)="clearCart()">
              <lucide-icon [img]="RotateCcw" [size]="14" />
            </button>
          }
        </div>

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
          <button type="button" class="btn btn-outline btn-icon add-cust-btn" appTooltip="Add New Customer" (click)="openQuickCustomer()">
            <lucide-icon [img]="UserPlus" [size]="17" />
          </button>
        </div>

        @if (selectedCustomer() && selectedCustomer()!.pendingDue > 0) {
          <div class="cust-due-banner">
            <div>
              <strong>Pending Credit Due: {{ selectedCustomer()!.pendingDue | inr:true }}</strong>
              <small>{{ selectedCustomer()!.name }} has unpaid bill balance</small>
            </div>
            <button type="button" class="btn btn-accent btn-sm" (click)="openPosCollectDue()">
              <lucide-icon [img]="Wallet" [size]="14" />
              <span>Settle Due</span>
            </button>
          </div>
        }

        <div class="cart-lines">
          @for (line of cart(); track line.product.id) {
            @let lineNet = Math.max(0, line.quantity * line.product.sellingPrice - line.discountAmount);
            <div class="cart-item">
              <div class="cart-item-info">
                <strong>{{ line.product.name }}</strong>
                <small>{{ line.product.sellingPrice | inr:true }} / {{ line.product.unit }} • Line: <b class="line-total">{{ lineNet | inr:true }}</b></small>
              </div>
              <div class="qty-controls">
                <button type="button" appTooltip="Decrease Quantity" (click)="changeQty(line.product.id, -1)">
                  <lucide-icon [img]="Minus" [size]="14" />
                </button>
                <input
                  type="number"
                  min="0.01"
                  [max]="line.product.currentStock"
                  [ngModel]="line.quantity"
                  (focus)="selectInputText($event)"
                  (ngModelChange)="setQty(line.product.id, $event)" />
                <button type="button" appTooltip="Increase Quantity" (click)="changeQty(line.product.id, 1)">
                  <lucide-icon [img]="Plus" [size]="14" />
                </button>
              </div>
              <div class="disc-col">
                <small>Disc ₹</small>
                <input
                  type="number"
                  min="0"
                  [ngModel]="line.discountAmount"
                  (focus)="selectInputText($event)"
                  (ngModelChange)="setItemDiscount(line.product.id, $event)" />
              </div>
              <button type="button" class="remove-btn" appTooltip="Remove Item from Cart" (click)="removeLine(line.product.id)">
                <lucide-icon [img]="Trash2" [size]="15" />
              </button>
            </div>
          } @empty {
            <div class="empty-cart">Click products on the left or scan a barcode (<kbd>F2</kbd>) to start billing.</div>
          }
        </div>

        @if (aiSuggestions().length > 0) {
          <div class="ai-suggest-box">
            <div class="ai-suggest-head">
              <lucide-icon [img]="Sparkles" [size]="13" />
              <span>AI Suggestions</span>
            </div>
            <div class="ai-suggest-pills">
              @for (rec of aiSuggestions(); track rec.productId) {
                <button
                  type="button"
                  class="ai-suggest-pill"
                  [appTooltip]="rec.reason"
                  (click)="addRecommendedProduct(rec.productId)">
                  + {{ rec.productName }} ({{ rec.sellingPrice | inr }})
                </button>
              }
            </div>
          </div>
        }

        <div class="bill-adjustments">
          <div class="form-group">
            <label>Extra Discount (₹)</label>
            <input
              type="number"
              min="0"
              class="form-control"
              [ngModel]="invoiceDiscount()"
              (focus)="selectInputText($event)"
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

        <!-- Payments -->
        <div class="payments-section">
          <div class="payments-head">
            <label>Payment Mode</label>
            <button
              type="button"
              class="btn btn-outline btn-icon-sm"
              appTooltip="Add Split Payment"
              [disabled]="cart().length === 0"
              (click)="addSplitPayment()">
              <lucide-icon [img]="Split" [size]="14" />
            </button>
          </div>

          @if (payments().length === 1) {
            <div class="quick-pay-tabs" role="group" aria-label="Quick payment method">
              <button
                type="button"
                class="pay-tab"
                [class.active]="payments()[0].method === 'Cash'"
                appTooltip="Pay by Cash"
                (click)="updatePayment(0, 'method', 'Cash')">
                <lucide-icon [img]="Banknote" [size]="18" />
              </button>
              <button
                type="button"
                class="pay-tab"
                [class.active]="payments()[0].method === 'UPI'"
                appTooltip="Pay by UPI / QR"
                (click)="updatePayment(0, 'method', 'UPI')">
                <lucide-icon [img]="QrCode" [size]="18" />
              </button>
              <button
                type="button"
                class="pay-tab"
                [class.active]="payments()[0].method === 'Card'"
                appTooltip="Pay by Card"
                (click)="updatePayment(0, 'method', 'Card')">
                <lucide-icon [img]="CreditCard" [size]="18" />
              </button>
            </div>
          }

          @for (pay of payments(); track $index; let i = $index) {
            <div class="pay-row">
              @if (payments().length > 1) {
                <select class="form-control pay-method" [ngModel]="pay.method" (ngModelChange)="updatePayment(i, 'method', $event)">
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                </select>
              }
              <input
                type="number"
                step="0.01"
                min="0"
                class="form-control pay-amt"
                [ngModel]="pay.amount"
                (focus)="selectInputText($event)"
                (ngModelChange)="updatePayment(i, 'amount', +$event || 0)" />
              <input
                type="text"
                class="form-control pay-ref"
                [placeholder]="pay.method === 'Cash' ? 'Note (optional)' : 'UPI / Card Ref #'"
                [ngModel]="pay.referenceNumber"
                (ngModelChange)="updatePayment(i, 'referenceNumber', $event)" />
              @if (payments().length > 1) {
                <button type="button" class="remove-btn" appTooltip="Remove Payment Row" (click)="removePayment(i)">
                  <lucide-icon [img]="Trash2" [size]="14" />
                </button>
              }
            </div>
          }

          @if (cart().length > 0 && upiAmountAllocated() > 0 && settings()?.upiId) {
            <div style="margin-top: 0.45rem">
              <app-upi-qr
                [upiId]="settings()!.upiId"
                [businessName]="settings()!.businessDisplayName"
                [amount]="upiAmountAllocated()"
                [note]="'POS Bill Payment'"
                [compact]="true" />
            </div>
          }

          @if (cart().length > 0 && cashAmountAllocated() > 0) {
            <div class="cash-tender-box">
              <div class="tender-top">
                <span>Cash Given:</span>
                <div class="tender-chips">
                  <button type="button" (click)="cashReceived.set(cashAmountAllocated())">Exact</button>
                  <button type="button" (click)="cashReceived.set(100)">₹100</button>
                  <button type="button" (click)="cashReceived.set(500)">₹500</button>
                  <button type="button" (click)="cashReceived.set(2000)">₹2000</button>
                </div>
              </div>
              <div class="tender-row">
                <input
                  type="number"
                  min="0"
                  step="1"
                  class="form-control tender-input"
                  placeholder="Enter cash received..."
                  [ngModel]="cashReceived()"
                  (focus)="selectInputText($event)"
                  (ngModelChange)="cashReceived.set($event === null || $event === '' ? null : +$event)" />
                @if (cashReceived() !== null && cashReceived()! >= cashAmountAllocated()) {
                  <span class="change-pill">Return: <strong>{{ cashChange() | inr:true }}</strong></span>
                } @else if (cashReceived() !== null && cashReceived()! < cashAmountAllocated()) {
                  <span class="short-pill">Short: <strong>{{ (cashAmountAllocated() - cashReceived()!) | inr:true }}</strong></span>
                }
              </div>
            </div>
          }

          @if (cart().length > 0 && Math.abs(paymentBalance()) > 0.01) {
            @if (selectedCustomerId() && paymentBalance() > 0) {
              <div class="due-box">
                <div>
                  <strong>Credit / Udhaar Due: {{ paymentBalance() | inr:true }}</strong>
                  <small>Recorded against selected customer balance</small>
                </div>
                <div class="due-chips">
                  <button type="button" (click)="autoBalancePayments()">Full Paid</button>
                  <button type="button" (click)="setPaidFraction(0.5)">50%</button>
                  <button type="button" (click)="setPaidFraction(0)">₹0 Credit</button>
                </div>
              </div>
            } @else {
              <div class="pay-balance-warn">
                <span>
                  {{ paymentBalance() > 0 ? 'Remaining: ' : 'Overpaid by: ' }}
                  <strong>{{ Math.abs(paymentBalance()) | inr:true }}</strong>
                  @if (paymentBalance() > 0) {
                    <small>(select customer for Credit/Due)</small>
                  }
                </span>
                <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Auto-Fill Exact Total" (click)="autoBalancePayments()">
                  <lucide-icon [img]="RefreshCw" [size]="13" />
                </button>
              </div>
            }
          } @else if (cart().length > 0 && selectedCustomerId() && payments().length === 1) {
            <div class="credit-hint-row">
              <span>Quick Credit:</span>
              <button type="button" (click)="setPaidFraction(0.5)">50% Paid</button>
              <button type="button" (click)="setPaidFraction(0)">Full Credit (₹0)</button>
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
            class="btn btn-outline btn-icon-lg"
            appTooltip="Hold / Park Current Bill"
            [disabled]="cart().length === 0"
            (click)="holdCurrentBill()">
            <lucide-icon [img]="PauseCircle" [size]="20" />
          </button>
          <button
            type="button"
            class="btn btn-accent btn-icon-lg complete-btn"
            appTooltip="Complete Sale & Generate Bill (Ctrl+Enter)"
            [disabled]="cart().length === 0 || submitting()"
            (click)="requestCompleteSale()">
            @if (submitting()) {
              <lucide-icon [img]="Loader2" [size]="20" class="spin-icon" />
            } @else {
              <lucide-icon [img]="CheckCircle2" [size]="22" />
            }
          </button>
        </div>
      </div>
    </div>

    <!-- Confirm Complete Sale Modal -->
    <app-modal
      [open]="confirmSaleModalOpen()"
      title="Confirm Complete Sale"
      [subtitle]="(selectedCustomer()?.name || 'Walk-in Customer') + ' • ' + cart().length + ' item(s) (' + totalUnits() + ' units)'"
      maxWidth="480px"
      (closed)="confirmSaleModalOpen.set(false)">
      <div class="confirm-sale-box">
        <div class="confirm-items-list">
          @for (line of cart(); track line.product.id) {
            <div class="confirm-item-row">
              <span>{{ line.quantity }} × {{ line.product.name }}</span>
              <strong>{{ ((line.quantity * line.product.sellingPrice) - line.discountAmount) | inr:true }}</strong>
            </div>
          }
        </div>

        <div class="confirm-totals-box">
          <div>
            <span>Payment Mode</span>
            <strong>{{ confirmPaymentSummary() }}</strong>
          </div>
          @if (cashChange() > 0) {
            <div class="confirm-change">
              <span>Cash Return</span>
              <strong>{{ cashChange() | inr:true }}</strong>
            </div>
          }
          @if (paymentBalance() > 0.01) {
            <div class="confirm-due">
              <span>Credit / Udhaar Due</span>
              <strong>{{ paymentBalance() | inr:true }}</strong>
            </div>
          }
          <div class="confirm-grand">
            <span>Grand Total</span>
            <strong>{{ totals().grandTotal | inr:true }}</strong>
          </div>
        </div>

        <div class="confirm-actions">
          <button type="button" class="btn btn-outline" [disabled]="submitting()" (click)="confirmSaleModalOpen.set(false)">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="submitting()" (click)="submitInvoice()">
            @if (submitting()) {
              <lucide-icon [img]="Loader2" [size]="16" class="spin-icon" />
            } @else {
              <lucide-icon [img]="CheckCircle2" [size]="16" />
            }
            <span>{{ submitting() ? 'Generating Bill...' : 'Confirm & Generate Bill' }}</span>
          </button>
        </div>
      </div>
    </app-modal>

    <!-- Quick Add Customer Modal -->
    <app-modal [open]="quickCustOpen()" title="Quick Add Customer" (closed)="quickCustOpen.set(false)">
      <form [formGroup]="custForm" (ngSubmit)="saveQuickCustomer()">
        <div class="form-group"><label>Name *</label><input type="text" class="form-control" formControlName="name" /></div>
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" formControlName="phone" /></div>
        <div class="form-group"><label>GSTIN (Optional)</label><input type="text" class="form-control" formControlName="gstin" /></div>
        <button type="submit" class="btn btn-primary btn-icon-lg" appTooltip="Save & Select Customer" [disabled]="savingCust()">
          @if (savingCust()) {
            <lucide-icon [img]="Loader2" [size]="18" class="spin-icon" />
          } @else {
            <lucide-icon [img]="UserPlus" [size]="18" />
          }
        </button>
      </form>
    </app-modal>

    <!-- POS Quick Collect Customer Due Modal -->
    <app-modal
      [open]="posDueModalOpen()"
      [title]="selectedCustomer() ? 'Settle Credit Due — ' + selectedCustomer()!.name : 'Settle Credit Due'"
      [subtitle]="selectedCustomer() ? 'Pending Balance: ₹' + selectedCustomer()!.pendingDue.toFixed(2) : ''"
      maxWidth="440px"
      (closed)="posDueModalOpen.set(false)">
      <div class="paste-order-box">
        <div class="form-group">
          <label>Amount Received (₹) *</label>
          <input type="number" step="0.01" min="0.01" class="form-control" [ngModel]="posDueAmount()" (ngModelChange)="posDueAmount.set(+$event || 0)" />
        </div>
        <div class="form-group">
          <label>Payment Mode</label>
          <select class="form-control" [ngModel]="posDueMethod()" (ngModelChange)="posDueMethod.set($event)">
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
          </select>
        </div>
        <div class="form-group">
          <label>Reference / Note (Optional)</label>
          <input type="text" class="form-control" [ngModel]="posDueRef()" (ngModelChange)="posDueRef.set($event)" placeholder="e.g. UPI Ref #" />
        </div>
        @if (settings()?.upiId && posDueAmount() > 0) {
          <app-upi-qr
            [upiId]="settings()!.upiId"
            [businessName]="settings()!.businessDisplayName"
            [amount]="posDueAmount()"
            [note]="'Credit settlement - ' + (selectedCustomer()?.name || '')"
            [compact]="true" />
        }
        <div class="paste-apply-row">
          <button type="button" class="btn btn-outline" (click)="posDueModalOpen.set(false)">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="posDueSaving() || posDueAmount() <= 0" (click)="submitPosCollectDue()">
            {{ posDueSaving() ? 'Recording...' : 'Record Payment' }}
          </button>
        </div>
      </div>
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
            <button type="button" class="btn btn-primary btn-icon-sm" appTooltip="Resume This Bill" (click)="resumeHeldBill(hb)">
              <lucide-icon [img]="PlayCircle" [size]="15" />
            </button>
            <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Discard Held Bill" (click)="discardHeldBill(hb.id)">
              <lucide-icon [img]="Trash2" [size]="15" />
            </button>
          </div>
        </div>
      } @empty {
        <p class="empty-cart">No held bills.</p>
      }
    </app-modal>

    <!-- AI Quick-Paste Order Modal -->
    <app-modal
      [open]="pasteOrderModalOpen()"
      title="AI Quick-Paste Order to Cart"
      subtitle="Paste a WhatsApp or text list (e.g. '2x bread, 1 cold pressed oil, atta 5kg - 3')."
      maxWidth="580px"
      (closed)="pasteOrderModalOpen.set(false)">
      <div class="paste-order-box">
        <div class="form-group">
          <label>Customer Order Message</label>
          <textarea
            rows="4"
            class="form-control"
            placeholder="2x Multigrain Loaf Bread&#10;1 Cold-Pressed Groundnut Oil&#10;Chakki Fresh Atta - 2"
            [ngModel]="pasteOrderText()"
            (ngModelChange)="pasteOrderText.set($event)"></textarea>
        </div>

        <div class="paste-order-actions">
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="parsingOrder() || !pasteOrderText().trim()"
            (click)="parseCustomerOrder()">
            <lucide-icon [img]="Sparkles" [size]="15" />
            <span>{{ parsingOrder() ? 'Parsing...' : 'Detect Items with AI' }}</span>
          </button>
        </div>

        @if (parsedOrderResult()) {
          <div class="parsed-preview">
            <strong>Matched Items ({{ parsedOrderResult()!.matchedItems.length }})</strong>
            @for (item of parsedOrderResult()!.matchedItems; track item.productId) {
              <div class="parsed-row">
                <div>
                  <strong>{{ item.productName }}</strong>
                  <small>Qty: {{ item.quantity }} {{ item.unit }} • Stock: {{ item.availableStock }} • Match: {{ Math.round(item.confidence * 100) }}%</small>
                </div>
                <span class="badge badge-navy">{{ item.unitPrice * item.quantity | inr }}</span>
              </div>
            } @empty {
              <p class="empty-cart">No catalog items matched this text.</p>
            }

            @if (parsedOrderResult()!.unmatchedLines.length > 0) {
              <div class="unmatched-box">
                <small>Unmatched lines: {{ parsedOrderResult()!.unmatchedLines.join(', ') }}</small>
              </div>
            }

            @if (parsedOrderResult()!.matchedItems.length > 0) {
              <div class="paste-apply-row">
                <button type="button" class="btn btn-accent" (click)="applyParsedOrderToCart()">
                  <lucide-icon [img]="CheckCircle2" [size]="16" />
                  <span>Add Matched Items to Cart</span>
                </button>
              </div>
            }
          </div>
        }
      </div>
    </app-modal>

    <!-- Camera Barcode Scanner Modal -->
    <app-modal
      [open]="scannerModalOpen()"
      title="Camera Barcode Scanner"
      subtitle="Point camera at product barcode / QR, or type/paste barcode below."
      maxWidth="460px"
      (closed)="closeBarcodeScanner()">
      <div class="paste-order-box">
        @if (scannerError()) {
          <div class="unmatched-box">
            <small>{{ scannerError() }}</small>
          </div>
        } @else {
          <div class="scanner-viewport">
            <video #scannerVideo autoplay playsinline muted class="scanner-video"></video>
          </div>
        }
        <div class="form-group" style="margin-bottom:0">
          <label>Manual Barcode / SKU Entry</label>
          <div style="display:flex;gap:0.5rem">
            <input
              type="text"
              class="form-control"
              placeholder="Scan or type barcode..."
              [ngModel]="manualBarcode()"
              (ngModelChange)="manualBarcode.set($event)"
              (keydown.enter)="submitManualBarcode()" />
            <button type="button" class="btn btn-primary btn-sm" (click)="submitManualBarcode()">Add</button>
          </div>
        </div>
      </div>
    </app-modal>

    <!-- Generated Invoice Modal -->
    <app-modal
      [open]="invoiceModalOpen()"
      title="Invoice Generated"
      subtitle="Switch between A4 and 80mm thermal receipt, print, download PDF, or share on WhatsApp."
      maxWidth="840px"
      (closed)="invoiceModalOpen.set(false)">
      @if (createdInvoice()) {
        <div class="modal-actions no-print">
          <div class="format-toggle">
            <button type="button" [class.active]="!thermalPreview()" appTooltip="A4 Full Invoice Format" (click)="thermalPreview.set(false)">
              <lucide-icon [img]="FileText" [size]="15" />
            </button>
            <button type="button" [class.active]="thermalPreview()" appTooltip="80mm Thermal Receipt Format" (click)="thermalPreview.set(true)">
              <lucide-icon [img]="ScrollText" [size]="15" />
            </button>
          </div>
          <button type="button" class="btn btn-primary btn-icon" appTooltip="Print Invoice" (click)="printInvoice()">
            <lucide-icon [img]="Printer" [size]="16" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Download PDF" (click)="downloadPdf()">
            <lucide-icon [img]="FileDown" [size]="16" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Share Bill on WhatsApp" (click)="shareOnWhatsApp()">
            <lucide-icon [img]="MessageCircle" [size]="16" />
          </button>
          <button type="button" class="btn btn-accent btn-icon" appTooltip="Start New Sale" (click)="invoiceModalOpen.set(false)">
            <lucide-icon [img]="CirclePlus" [size]="17" />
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
    .badge-host { position: relative; }
    .mini-count {
      position: absolute; top: -6px; right: -6px; min-width: 18px; height: 18px;
      padding: 0 4px; border-radius: 999px; background: #6d28d9; color: #fff;
      font-size: 0.68rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center;
    }
    .spin-icon { animation: spin 1s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }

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
        top: 54px;
      }
    }

    .catalog-toolbar {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 0.75rem;
      flex-wrap: wrap;
    }

    .search-box {
      position: relative;
      flex: 1;
      min-width: 210px;

      .search-icon { position: absolute; left: 0.8rem; top: 50%; transform: translateY(-50%); color: #64748b; }
      input { padding-left: 2.4rem; padding-right: 2.2rem; }
    }

    .clear-search-btn {
      position: absolute;
      right: 0.55rem;
      top: 50%;
      transform: translateY(-50%);
      background: #f1f5f9;
      border: none;
      border-radius: 999px;
      width: 24px;
      height: 24px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #475569;
      cursor: pointer;

      &:hover { background: #e2e8f0; color: #0f172a; }
    }

    .stock-toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.45rem 0.75rem;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #f8fafc;
      font-size: 0.84rem;
      font-weight: 600;
      color: #334155;
      cursor: pointer;
      user-select: none;
    }

    .category-pills {
      display: flex;
      gap: 0.4rem;
      overflow-x: auto;
      padding-bottom: 0.45rem;
      margin-bottom: 0.75rem;
      scrollbar-width: thin;
    }

    .cat-pill {
      flex-shrink: 0;
      padding: 0.35rem 0.75rem;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #475569;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;

      &:hover { border-color: #6d28d9; color: #6d28d9; }
      &.active { background: #1e3a8a; border-color: #1e3a8a; color: #ffffff; }
    }

    .product-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
      gap: 0.55rem;
      max-height: clamp(380px, calc(100 * var(--app-vh) - 245px), 780px);
      overflow-y: auto;
      overscroll-behavior: contain;
      padding-right: 0.35rem;

      @media (max-width: 1024px) {
        max-height: 400px;
      }

      @media (max-width: 520px) {
        grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      }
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
      &.in-cart { border-color: #6d28d9; background: #faf5ff; }
      &:disabled { opacity: 0.55; cursor: not-allowed; }

      .tile-top {
        display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; font-size: 0.74rem;
        .cat { color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .stock { color: #059669; font-weight: 600; flex-shrink: 0; }
        .stock.low { color: #d97706; }
        .stock.out { color: #dc2626; }
      }

      strong { font-size: 0.9rem; color: #0f172a; line-height: 1.3; }
      .tile-meta {
        display: flex; justify-content: space-between; align-items: center; gap: 0.35rem; font-size: 0.72rem; color: #64748b;
        .in-cart-pill {
          padding: 0.1rem 0.45rem;
          border-radius: 999px;
          background: #6d28d9;
          color: #ffffff;
          font-weight: 700;
          font-size: 0.68rem;
          flex-shrink: 0;
        }
      }
      .tile-bottom {
        display: flex; justify-content: space-between; align-items: baseline; margin-top: auto;
        .price { font-weight: 700; color: #1e3a8a; }
        small { font-size: 0.72rem; color: #64748b; }
      }
    }

    .cart-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 0.75rem;
      margin-bottom: 0.75rem;
      border-bottom: 1px solid #e2e8f0;

      .cart-title {
        strong { display: block; font-size: 1rem; color: #0f172a; }
        span { font-size: 0.78rem; color: #64748b; }
      }
    }

    .clear-cart-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      border-radius: 8px;
      border: 1px solid #fecaca;
      background: #fef2f2;
      color: #b91c1c;
      font-size: 0.76rem;
      font-weight: 600;
      cursor: pointer;

      &:hover { background: #fee2e2; }
    }

    .line-total { color: #1e3a8a; font-weight: 700; }

    .customer-row {
      display: flex;
      align-items: flex-end;
      gap: 0.45rem;
      margin-bottom: 0.6rem;

      .cust-select-group { flex: 1; min-width: 0; margin-bottom: 0; }
      .add-cust-btn { width: 28px; height: 28px; flex-shrink: 0; }
    }

    .cart-lines {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      max-height: clamp(195px, calc(32 * var(--app-vh)), 360px);
      overflow-y: auto;
      overscroll-behavior: contain;
      padding-right: 0.1rem;
      margin-bottom: 0.65rem;
    }

    .cart-item {
      width: 100%;
      box-sizing: border-box;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto auto;
      align-items: center;
      gap: 0.45rem;
      padding: 0.5rem 0.6rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;

      &-info {
        min-width: 0;
        strong { display: block; font-size: 0.85rem; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        small { font-size: 0.74rem; color: #64748b; white-space: nowrap; display: block; overflow: hidden; text-overflow: ellipsis; }
      }

      @media (max-width: 520px) {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;

        &-info {
          flex: 1 1 calc(100% - 34px);
          order: 1;
        }

        .remove-btn {
          order: 2;
        }

        .qty-controls {
          order: 3;
        }

        .disc-col {
          order: 4;
        }
      }
    }

    .qty-controls {
      display: inline-flex;
      align-items: center;
      height: 28px;
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      background: #fff;
      overflow: hidden;
      flex-shrink: 0;

      button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 100%;
        background: transparent;
        border: none;
        padding: 0 0.4rem;
        cursor: pointer;
        color: #0f172a;
        &:hover { background: #f1f5f9; }
      }

      input {
        width: 32px;
        border: none;
        text-align: center;
        font-size: 0.82rem;
        font-weight: 600;
        outline: none;
        padding: 0;
        background: transparent;
        -moz-appearance: textfield;
        &::-webkit-outer-spin-button, &::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
      }
    }

    .disc-col {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      height: 28px;
      padding: 0 0.4rem;
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      background: #fff;
      flex-shrink: 0;

      small {
        font-size: 0.68rem;
        font-weight: 600;
        color: #64748b;
        white-space: nowrap;
      }

      input {
        width: 36px;
        border: none;
        padding: 0;
        font-size: 0.8rem;
        font-weight: 600;
        text-align: right;
        outline: none;
        background: transparent;
        -moz-appearance: textfield;
        &::-webkit-outer-spin-button, &::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
      }
    }

    .remove-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border-radius: 6px;
      background: transparent;
      border: none;
      color: #dc2626;
      cursor: pointer;
      flex-shrink: 0;

      &:hover { background: #fee2e2; }
    }
    .empty-cart, .empty-catalog { padding: 1.1rem; text-align: center; color: #64748b; font-size: 0.86rem; }

    .bill-adjustments {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.6rem;
      margin-bottom: 0.6rem;
      .form-group { margin-bottom: 0; }
      @media (max-width: 480px) { grid-template-columns: 1fr; }
    }

    .payments-section {
      padding: 0.6rem 0.7rem;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      margin-bottom: 0.65rem;
      background: #ffffff;
    }

    .payments-head {
      display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.4rem;
      label { font-size: 0.8rem; font-weight: 600; color: #1e293b; }
      .link-add { background: transparent; border: none; color: #6d28d9; font-weight: 600; font-size: 0.78rem; cursor: pointer; }
    }

    .pay-row {
      display: grid;
      grid-template-columns: 88px minmax(0, 1fr) minmax(0, 1fr) auto;
      gap: 0.4rem;
      align-items: center;
      margin-bottom: 0.35rem;

      &:not(:has(.pay-method)) {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
      }

      .form-control {
        min-width: 0;
        min-height: 28px;
        padding: 0.25rem 0.5rem;
        font-size: 0.84rem;
      }

      @media (max-width: 480px) {
        grid-template-columns: 1fr 1fr;
        .pay-ref { grid-column: 1 / -1; }
      }
    }

    .quick-pay-tabs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.4rem;
      margin-bottom: 0.45rem;
    }

    .pay-tab {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
      padding: 0.32rem 0.5rem;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #334155;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;

      &:hover { border-color: #1e3a8a; color: #1e3a8a; }
      &.active { background: #1e3a8a; border-color: #1e3a8a; color: #ffffff; }
    }

    .cash-tender-box {
      margin-top: 0.45rem;
      padding: 0.5rem 0.6rem;
      border-radius: 8px;
      background: #f8fafc;
      border: 1px dashed #cbd5e1;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }

    .tender-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.4rem;
      flex-wrap: wrap;
      font-size: 0.76rem;
      font-weight: 600;
      color: #475569;
    }

    .tender-chips {
      display: flex;
      gap: 0.3rem;
      flex-wrap: wrap;

      button {
        padding: 0.14rem 0.45rem;
        border-radius: 6px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #1e3a8a;
        font-size: 0.72rem;
        font-weight: 700;
        cursor: pointer;

        &:hover { background: #eff6ff; border-color: #1e3a8a; }
      }
    }

    .tender-row {
      display: flex;
      align-items: center;
      gap: 0.45rem;

      .tender-input { min-height: 28px; font-size: 0.82rem; padding: 0.25rem 0.5rem; }
      .change-pill {
        flex-shrink: 0; padding: 0.2rem 0.5rem; border-radius: 6px;
        background: #dcfce7; color: #166534; font-size: 0.76rem;
      }
      .short-pill {
        flex-shrink: 0; padding: 0.2rem 0.5rem; border-radius: 6px;
        background: #fee2e2; color: #991b1b; font-size: 0.76rem;
      }
    }

    .pay-balance-warn {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 0.78rem; color: #b45309; background: #fffbeb; padding: 0.35rem 0.55rem; border-radius: 7px;
      small { color: #92400e; font-weight: 500; }
      .btn-link { background: transparent; border: none; color: #1e3a8a; font-weight: 700; cursor: pointer; text-decoration: underline; }
    }

    .due-box {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.45rem;
      padding: 0.45rem 0.6rem;
      border-radius: 8px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
      margin-top: 0.35rem;

      strong { display: block; font-size: 0.8rem; }
      small { display: block; font-size: 0.71rem; color: #b91c1c; }
    }

    .due-chips, .credit-hint-row {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      flex-wrap: wrap;

      span { font-size: 0.72rem; font-weight: 600; color: #64748b; }

      button {
        padding: 0.14rem 0.45rem;
        border-radius: 6px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #1e3a8a;
        font-size: 0.71rem;
        font-weight: 700;
        cursor: pointer;

        &:hover { background: #eff6ff; border-color: #1e3a8a; }
      }
    }

    .credit-hint-row {
      margin-top: 0.35rem;
      justify-content: flex-end;
    }

    .cust-due-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
      padding: 0.45rem 0.65rem;
      border-radius: 9px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
      margin-bottom: 0.6rem;

      strong { display: block; font-size: 0.8rem; }
      small { display: block; font-size: 0.72rem; color: #b91c1c; }
    }

    .totals-summary {
      padding: 0.65rem 0.75rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      font-size: 0.86rem;
      margin-bottom: 0.65rem;

      div { display: flex; justify-content: space-between; color: #475569; }
      .grand { padding-top: 0.35rem; border-top: 1px solid #cbd5e1; font-size: 1.05rem; font-weight: 800; color: #1e3a8a; }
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

    .ai-suggest-box {
      padding: 0.55rem 0.65rem;
      border-radius: 10px;
      border: 1px solid #ddd6fe;
      background: #f5f3ff;
      margin-bottom: 0.7rem;
    }

    .ai-suggest-head {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.74rem;
      font-weight: 700;
      color: #5b21b6;
      margin-bottom: 0.4rem;
    }

    .ai-suggest-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }

    .ai-suggest-pill {
      padding: 0.25rem 0.55rem;
      border-radius: 999px;
      border: 1px solid #c4b5fd;
      background: #ffffff;
      color: #4c1d95;
      font-size: 0.74rem;
      font-weight: 600;
      cursor: pointer;

      &:hover {
        background: #6d28d9;
        border-color: #6d28d9;
        color: #ffffff;
      }
    }

    .paste-order-box {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .paste-order-actions {
      display: flex;
      justify-content: flex-end;
    }

    .parsed-preview {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding-top: 0.65rem;
      border-top: 1px solid #e2e8f0;
    }

    .parsed-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      padding: 0.5rem 0.7rem;
      border-radius: 9px;
      border: 1px solid #e2e8f0;
      background: #f8fafc;

      strong { display: block; font-size: 0.86rem; color: #0f172a; }
      small { display: block; font-size: 0.74rem; color: #64748b; }
    }

    .unmatched-box {
      padding: 0.45rem 0.65rem;
      border-radius: 8px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #92400e;
    }

    .paste-apply-row {
      display: flex;
      justify-content: flex-end;
      margin-top: 0.35rem;
    }

    .scanner-viewport {
      border-radius: 10px;
      overflow: hidden;
      background: #0f172a;
      aspect-ratio: 4 / 3;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .scanner-video {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .confirm-sale-box {
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
    }

    .confirm-items-list {
      max-height: 185px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      padding: 0.65rem 0.75rem;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
    }

    .confirm-item-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      font-size: 0.86rem;
      color: #0f172a;
    }

    .confirm-totals-box {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      font-size: 0.88rem;
      color: #475569;

      > div {
        display: flex;
        justify-content: space-between;
        align-items: center;
      }

      .confirm-change strong { color: #059669; }
      .confirm-due strong { color: #b45309; }

      .confirm-grand {
        margin-top: 0.25rem;
        padding-top: 0.5rem;
        border-top: 1px dashed #cbd5e1;
        font-size: 1.05rem;
        font-weight: 800;
        color: #1e3a8a;
      }
    }

    .confirm-actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.65rem;
      padding-top: 0.25rem;
    }
  `]
})
export class PosBillingComponent implements OnInit, OnDestroy {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly zone = inject(NgZone);
  readonly offline = inject(OfflinePosService);

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('scannerVideo') scannerVideo?: ElementRef<HTMLVideoElement>;
  readonly Math = Math;
  readonly autoPrint = signal(localStorage.getItem('aknova_pos_autoprint') === '1');

  readonly products = signal<Product[]>([]);
  readonly customers = signal<Customer[]>([]);
  readonly settings = signal<BusinessSettings | null>(null);
  readonly catalogLoading = signal(true);
  readonly catalogError = signal(false);
  readonly cart = signal<CartLine[]>([]);

  readonly searchTerm = signal('');
  readonly selectedCategory = signal('');
  readonly inStockOnly = signal(false);
  readonly selectedCustomerId = signal('');
  readonly invoiceDiscount = signal(0);
  readonly invoiceNotes = signal('');
  readonly payments = signal<PaymentEntry[]>([{ method: 'Cash', amount: 0, referenceNumber: '' }]);
  readonly cashReceived = signal<number | null>(null);
  readonly submitting = signal(false);
  readonly confirmSaleModalOpen = signal(false);

  readonly confirmPaymentSummary = computed(() => {
    const active = this.payments().filter((p) => p.amount > 0);
    if (active.length === 0) return 'Full Credit';
    return active.map((p) => `${p.method} (₹${Number(p.amount).toFixed(2)})`).join(' + ');
  });

  readonly heldBills = signal<HeldBill[]>([]);
  readonly heldModalOpen = signal(false);

  readonly quickCustOpen = signal(false);
  readonly savingCust = signal(false);

  readonly invoiceModalOpen = signal(false);
  readonly createdInvoice = signal<InvoiceDetail | null>(null);
  readonly thermalPreview = signal(false);

  readonly aiSuggestions = signal<AiPosRecommendation[]>([]);
  readonly pasteOrderModalOpen = signal(false);
  readonly pasteOrderText = signal('');
  readonly parsingOrder = signal(false);
  readonly parsedOrderResult = signal<AiParsedOrderResult | null>(null);

  readonly voiceListening = signal(false);
  readonly scannerModalOpen = signal(false);
  readonly scannerError = signal('');
  readonly manualBarcode = signal('');
  private speechRecognition: { stop: () => void; abort: () => void } | null = null;
  private cameraStream: MediaStream | null = null;
  private barcodePollTimer: ReturnType<typeof setInterval> | null = null;

  readonly posDueModalOpen = signal(false);
  readonly posDueAmount = signal(0);
  readonly posDueMethod = signal<PaymentMethod>('Cash');
  readonly posDueRef = signal('');
  readonly posDueSaving = signal(false);

  readonly Search = Search;
  readonly Plus = Plus;
  readonly Minus = Minus;
  readonly Trash2 = Trash2;
  readonly Printer = Printer;
  readonly FileDown = FileDown;
  readonly CheckCircle2 = CheckCircle2;
  readonly UserPlus = UserPlus;
  readonly PauseCircle = PauseCircle;
  readonly PlayCircle = PlayCircle;
  readonly X = X;
  readonly Banknote = Banknote;
  readonly QrCode = QrCode;
  readonly CreditCard = CreditCard;
  readonly RotateCcw = RotateCcw;
  readonly MessageCircle = MessageCircle;
  readonly Clock = Clock;
  readonly Split = Split;
  readonly RefreshCw = RefreshCw;
  readonly FileText = FileText;
  readonly ScrollText = ScrollText;
  readonly CirclePlus = CirclePlus;
  readonly Loader2 = Loader2;
  readonly Sparkles = Sparkles;
  readonly Wand2 = Wand2;
  readonly Wallet = Wallet;
  readonly Mic = Mic;
  readonly MicOff = MicOff;
  readonly Camera = Camera;
  readonly Wifi = Wifi;
  readonly WifiOff = WifiOff;

  readonly custForm = this.fb.nonNullable.group({
    name: ['', [Validators.required]],
    phone: ['', [Validators.required]],
    gstin: ['']
  });

  readonly activeProductCount = computed(() => this.products().filter((p) => p.isActive).length);

  readonly categories = computed(() => {
    const names = new Set<string>();
    for (const p of this.products()) {
      if (p.isActive && p.categoryName) names.add(p.categoryName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  });

  readonly cartQtyMap = computed(() => {
    const map = new Map<string, number>();
    for (const line of this.cart()) {
      map.set(line.product.id, line.quantity);
    }
    return map;
  });

  readonly totalUnits = computed(() =>
    Number(this.cart().reduce((sum, l) => sum + l.quantity, 0).toFixed(2))
  );

  readonly selectedCustomer = computed(() => {
    const id = this.selectedCustomerId();
    if (!id) return null;
    return this.customers().find((c) => c.id === id) ?? null;
  });

  readonly cashAmountAllocated = computed(() =>
    this.payments()
      .filter((p) => p.method === 'Cash')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  );

  readonly upiAmountAllocated = computed(() =>
    this.payments()
      .filter((p) => p.method === 'UPI')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  );

  readonly cashChange = computed(() => {
    const received = this.cashReceived();
    const due = this.cashAmountAllocated();
    if (received === null || received <= due) return 0;
    return Number((received - due).toFixed(2));
  });

  readonly filteredProducts = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const cat = this.selectedCategory();
    const onlyStock = this.inStockOnly();
    return this.products().filter((p) => {
      if (!p.isActive) return false;
      if (cat && p.categoryName !== cat) return false;
      if (onlyStock && p.currentStock <= 0) return false;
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
    } else if (
      (event.key === 'F4' || (event.altKey && event.key.toLowerCase() === 'v')) &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      this.toggleVoiceOrder();
    } else if (event.ctrlKey && event.key === 'Enter' && this.cart().length > 0 && !this.submitting()) {
      event.preventDefault();
      if (this.confirmSaleModalOpen()) {
        this.submitInvoice();
      } else {
        this.requestCompleteSale();
      }
    }
  }

  ngOnInit(): void {
    const preselectedCustomer = this.route.snapshot.queryParamMap.get('customerId');
    if (preselectedCustomer) {
      this.selectedCustomerId.set(preselectedCustomer);
    }
    this.loadData();
    this.loadHeldBills();
  }

  private get heldStorageKey(): string {
    return `aknova_held_bills_${this.auth.user()?.businessId || 'default'}`;
  }

  selectInputText(event: FocusEvent): void {
    const el = event.target as HTMLInputElement | null;
    el?.select();
  }

  toggleAutoPrint(): void {
    const next = !this.autoPrint();
    this.autoPrint.set(next);
    localStorage.setItem('aknova_pos_autoprint', next ? '1' : '0');
    this.toast.info(next ? 'Auto-Print Enabled' : 'Auto-Print Disabled');
  }

  async syncOfflineNow(): Promise<void> {
    await this.offline.syncQueuedInvoices();
    this.loadData();
  }

  loadData(): void {
    this.catalogLoading.set(true);
    this.catalogError.set(false);
    this.api.getProducts().subscribe({
      next: (res) => {
        this.products.set(res);
        this.catalogLoading.set(false);
        void this.offline.saveCatalogSnapshot(res, this.customers(), this.settings());
        this.maybePreloadQuotation();
      },
      error: () => {
        void this.offline.loadCatalogSnapshot().then((snap) => {
          if (snap && snap.products.length > 0) {
            this.products.set(snap.products);
            if (snap.customers.length > 0) this.customers.set(snap.customers);
            if (snap.settings) this.settings.set(snap.settings);
            this.catalogLoading.set(false);
            this.catalogError.set(false);
            this.toast.info('Loaded Offline Catalog', 'Billing works offline and syncs automatically later.');
          } else {
            this.catalogLoading.set(false);
            this.catalogError.set(true);
          }
        });
      }
    });
    this.api.getCustomers().subscribe({
      next: (res) => {
        this.customers.set(res);
        void this.offline.saveCatalogSnapshot(this.products(), res, this.settings());
      },
      error: () => {}
    });
    this.api.getBusinessSettings().subscribe({
      next: (res) => {
        this.settings.set(res);
        void this.offline.saveCatalogSnapshot(this.products(), this.customers(), res);
      },
      error: () => {}
    });
    this.refreshAiSuggestions(true);
  }

  private maybePreloadQuotation(): void {
    const quoteId = this.route.snapshot.queryParamMap.get('quotationId');
    if (!quoteId || this.cart().length > 0) return;

    this.api.getQuotation(quoteId).subscribe({
      next: (q) => {
        const map = new Map(this.products().map((p) => [p.id, p]));
        const lines: CartLine[] = [];
        for (const item of q.items) {
          const prod = map.get(item.productId);
          if (prod && prod.currentStock > 0) {
            lines.push({
              product: prod,
              quantity: Math.min(item.quantity, prod.currentStock),
              discountAmount: item.discountAmount
            });
          }
        }
        if (lines.length > 0) {
          this.cart.set(lines);
          if (q.customerId) this.selectedCustomerId.set(q.customerId);
          this.invoiceNotes.set(`From ${q.quotationNumber}`);
          this.syncSinglePaymentAmount();
          this.toast.info('Quotation Loaded', `${q.quotationNumber} items added to POS cart.`);
        }
      },
      error: () => {}
    });
  }

  resetCatalogFilters(): void {
    this.searchTerm.set('');
    this.selectedCategory.set('');
    this.inStockOnly.set(false);
  }

  clearCart(): void {
    this.cart.set([]);
    this.invoiceDiscount.set(0);
    this.invoiceNotes.set('');
    this.cashReceived.set(null);
    this.payments.set([{ method: 'Cash', amount: 0, referenceNumber: '' }]);
    this.refreshAiSuggestions(true);
    this.toast.info('Cart cleared');
  }

  ngOnDestroy(): void {
    this.stopVoiceRecognition();
    this.stopCameraStream();
  }

  handleSearchEnter(): void {
    const term = this.searchTerm().trim();
    if (!term) return;
    if (this.tryAddByCodeOrSingleMatch(term, true)) {
      this.searchTerm.set('');
    }
  }

  private tryAddByCodeOrSingleMatch(rawCode: string, allowFilteredFallback: boolean): boolean {
    const term = rawCode.trim().toLowerCase();
    if (!term) return false;
    const active = this.products().filter((p) => p.isActive && p.currentStock > 0);
    const exact = active.find(
      (p) => p.barcode?.toLowerCase() === term || p.sku?.toLowerCase() === term
    );
    const matches = allowFilteredFallback
      ? this.filteredProducts().filter((p) => p.currentStock > 0)
      : active.filter((p) => p.name.toLowerCase().includes(term));
    const target = exact ?? (matches.length === 1 ? matches[0] : undefined);
    if (!target) return false;
    this.addToCart(target);
    return true;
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
    this.refreshAiSuggestions();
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

  setPaidFraction(fraction: number): void {
    const target = Number((this.totals().grandTotal * fraction).toFixed(2));
    const method = this.payments()[0]?.method ?? 'Cash';
    const ref = this.payments()[0]?.referenceNumber ?? '';
    this.payments.set([{ method, amount: target, referenceNumber: ref }]);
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
    this.cashReceived.set(null);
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

  requestCompleteSale(): void {
    if (this.submitting()) return;
    if (this.validateBeforeSubmit()) {
      this.confirmSaleModalOpen.set(true);
    }
  }

  private validateBeforeSubmit(): PaymentEntry[] | null {
    const items = this.cart();
    if (items.length === 0) return null;

    const balance = this.paymentBalance();
    const hasCustomer = Boolean(this.selectedCustomerId());

    if (balance < -0.01) {
      this.toast.error('Overpayment', 'Payment total cannot exceed the Grand Total.');
      return null;
    }

    if (balance > 0.01 && !hasCustomer) {
      this.toast.error('Customer required for credit', 'Select or add a customer to allow partial payment / due billing.');
      return null;
    }

    const validPayments = this.payments().filter((p) => p.amount > 0);
    if (validPayments.length === 0 && !hasCustomer) {
      this.toast.error('Payment required', 'Enter at least one payment amount.');
      return null;
    }

    return validPayments;
  }

  submitInvoice(): void {
    const validPayments = this.validateBeforeSubmit();
    if (!validPayments) return;
    const items = this.cart();

    const payload = {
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
    };

    if (!this.offline.isOnline()) {
      void this.queueOfflineSale(payload, items, validPayments);
      return;
    }

    this.submitting.set(true);
    this.api.createInvoice(payload).subscribe({
      next: (invoice) => {
        this.completeSaleReset(invoice, true);
        this.toast.success('Invoice created', `#${invoice.invoiceNumber}`);
      },
      error: (err) => {
        if (err?.status === 0 || !navigator.onLine) {
          void this.queueOfflineSale(payload, items, validPayments);
          return;
        }
        this.submitting.set(false);
        this.toast.error('Billing failed', err?.error?.detail || 'Could not create invoice.');
      }
    });
  }

  private async queueOfflineSale(
    payload: {
      customerId?: string | null;
      invoiceDiscountAmount: number;
      notes?: string;
      items: { productId: string; quantity: number; discountAmount: number }[];
      payments: { paymentMethod: PaymentMethod; amount: number; referenceNumber?: string }[];
    },
    items: CartLine[],
    validPayments: PaymentEntry[]
  ): Promise<void> {
    const t = this.totals();
    const cfg = this.settings();
    const cust = this.selectedCustomer();
    const paidAmount = Number(validPayments.reduce((s, p) => s + p.amount, 0).toFixed(2));
    const dueAmount = Math.max(0, Number((t.grandTotal - paidAmount).toFixed(2)));

    const preview: InvoiceDetail = {
      id: `offline-${Date.now()}`,
      invoiceNumber: 'OFFLINE-PENDING',
      invoiceDate: new Date().toISOString(),
      status: dueAmount <= 0.01 ? 'Paid' : paidAmount > 0 ? 'PartiallyPaid' : 'Credit',
      isGstInvoice: Boolean(cfg?.isGstRegistered),
      businessName: cfg?.businessDisplayName || this.auth.user()?.businessName || 'AKNOVA Store',
      businessAddress: cfg?.address || '',
      businessPhone: cfg?.phone || '',
      businessEmail: cfg?.email || '',
      businessLogoUrl: cfg?.logoUrl,
      businessGstin: cfg?.gstin,
      taxLabel: cfg?.taxLabel || 'GST',
      invoiceFooterNote: cfg?.invoiceFooterNote || 'Thank you for shopping!',
      customerId: cust?.id ?? null,
      customerName: cust?.name || 'Walk-in Customer',
      customerPhone: cust?.phone,
      customerGstin: cust?.gstin,
      subtotal: t.subtotal,
      discountAmount: t.totalDiscount,
      taxAmount: t.taxAmount,
      grandTotal: t.grandTotal,
      notes: payload.notes,
      items: items.map((l, idx) => ({
        id: `off-it-${idx}`,
        productId: l.product.id,
        productName: l.product.name,
        hsnSac: l.product.hsnSacCode,
        quantity: l.quantity,
        unitPrice: l.product.sellingPrice,
        discountAmount: l.discountAmount,
        taxRate: l.product.taxRate,
        taxAmount: 0,
        lineTotal: Math.max(0, l.quantity * l.product.sellingPrice - l.discountAmount)
      })),
      payments: validPayments.map((p, idx) => ({
        id: `off-pay-${idx}`,
        paymentMethod: p.method,
        amount: p.amount,
        referenceNumber: p.referenceNumber || null,
        paidAt: new Date().toISOString()
      })),
      paidAmount,
      dueAmount,
      businessUpiId: cfg?.upiId
    };

    const offlineReceipt = await this.offline.enqueueInvoice(
      {
        payload,
        previewSummary: {
          customerName: preview.customerName,
          grandTotal: t.grandTotal,
          itemCount: items.length
        }
      },
      preview
    );

    // Deduct cached product stock locally until synced
    this.products.update((prods) =>
      prods.map((p) => {
        const used = items.find((i) => i.product.id === p.id)?.quantity ?? 0;
        return used > 0 ? { ...p, currentStock: Math.max(0, p.currentStock - used) } : p;
      })
    );
    void this.offline.saveCatalogSnapshot(this.products(), this.customers(), this.settings());
    this.completeSaleReset(offlineReceipt, false);
    this.toast.info('Saved Offline', `Bill #${offlineReceipt.invoiceNumber} will auto-sync when online.`);
  }

  private completeSaleReset(invoice: InvoiceDetail, reloadCatalog: boolean): void {
    this.submitting.set(false);
    this.confirmSaleModalOpen.set(false);
    this.createdInvoice.set(invoice);
    this.invoiceModalOpen.set(true);
    this.cart.set([]);
    this.selectedCustomerId.set('');
    this.invoiceDiscount.set(0);
    this.invoiceNotes.set('');
    this.cashReceived.set(null);
    this.payments.set([{ method: 'Cash', amount: 0, referenceNumber: '' }]);
    if (reloadCatalog) {
      this.loadData();
    }
    if (this.autoPrint()) {
      setTimeout(() => window.print(), 260);
    }
  }

  printInvoice(): void {
    window.print();
  }

  shareOnWhatsApp(): void {
    const inv = this.createdInvoice();
    if (!inv) return;
    window.open(buildWhatsAppInvoiceUrl(inv), '_blank', 'noopener');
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

  private lastCartSignature = '__init__';

  private refreshAiSuggestions(force = false): void {
    const ids = this.cart().map((l) => l.product.id).sort();
    const signature = ids.join(',');
    if (!force && signature === this.lastCartSignature) return;
    this.lastCartSignature = signature;

    this.api.getPosAiRecommendations(ids).subscribe({
      next: (recs) => this.aiSuggestions.set(recs),
      error: () => this.aiSuggestions.set([])
    });
  }

  addRecommendedProduct(productId: string): void {
    const prod = this.products().find((p) => p.id === productId);
    if (!prod) return;
    this.addToCart(prod);
  }

  openPasteOrderModal(): void {
    this.parsedOrderResult.set(null);
    this.pasteOrderModalOpen.set(true);
  }

  parseCustomerOrder(): void {
    const text = this.pasteOrderText().trim();
    if (!text || this.parsingOrder()) return;
    this.parsingOrder.set(true);
    this.api.parseNaturalOrder(text).subscribe({
      next: (res) => {
        this.parsingOrder.set(false);
        this.parsedOrderResult.set(res);
      },
      error: (err) => {
        this.parsingOrder.set(false);
        this.toast.error('AI parse failed', err?.error?.detail || 'Could not parse order text.');
      }
    });
  }

  applyParsedOrderToCart(): void {
    const res = this.parsedOrderResult();
    if (!res || res.matchedItems.length === 0) return;

    const addedCount = this.applyAiMatchesToCart(res);
    this.pasteOrderModalOpen.set(false);
    this.pasteOrderText.set('');
    this.parsedOrderResult.set(null);

    if (addedCount > 0) {
      this.toast.success('AI Order Applied', `Added ${addedCount} matched product(s) to cart.`);
    } else {
      this.toast.error('Out of stock', 'None of the matched items currently have available stock.');
    }
  }

  private applyAiMatchesToCart(res: AiParsedOrderResult): number {
    const productMap = new Map(this.products().map((p) => [p.id, p]));
    let addedCount = 0;

    for (const item of res.matchedItems) {
      const prod = productMap.get(item.productId);
      if (!prod || prod.currentStock <= 0) continue;

      const qtyToAdd = Math.min(item.quantity, prod.currentStock);
      this.cart.update((lines) => {
        const existing = lines.find((l) => l.product.id === prod.id);
        if (existing) {
          const nextQty = Math.min(existing.quantity + qtyToAdd, prod.currentStock);
          return lines.map((l) => (l.product.id === prod.id ? { ...l, quantity: nextQty } : l));
        }
        return [...lines, { product: prod, quantity: qtyToAdd, discountAmount: 0 }];
      });
      addedCount++;
    }

    if (addedCount > 0) {
      this.syncSinglePaymentAmount();
    }
    return addedCount;
  }

  toggleVoiceOrder(): void {
    if (this.voiceListening()) {
      this.stopVoiceRecognition();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
    };

    const RecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      this.toast.info('Voice unsupported in this browser', 'Opening AI text order entry instead.');
      this.openPasteOrderModal();
      return;
    }

    const recognition = new RecognitionCtor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    this.speechRecognition = recognition;
    this.voiceListening.set(true);
    this.toast.info('Listening...', 'Speak items clearly (e.g. "two bread and 3 oil").');

    recognition.onresult = (event) => {
      const spoken = event.results[0]?.[0]?.transcript?.trim() ?? '';
      this.zone.run(() => {
        this.voiceListening.set(false);
        if (!spoken) return;

        this.api.parseNaturalOrder(spoken).subscribe({
          next: (res) => {
            const added = this.applyAiMatchesToCart(res);
            if (added > 0) {
              const summary = res.matchedItems
                .map((m) => `${m.quantity}× ${m.productName}`)
                .slice(0, 4)
                .join(', ');
              this.toast.success('Voice Added', summary);
            } else {
              this.pasteOrderText.set(spoken);
              this.parsedOrderResult.set(res);
              this.pasteOrderModalOpen.set(true);
            }
          },
          error: () => this.toast.error('Voice parse failed', `Heard "${spoken}" but could not match items.`)
        });
      });
    };

    recognition.onerror = () => {
      this.zone.run(() => {
        this.voiceListening.set(false);
        this.toast.error('Microphone error', 'Allow microphone permission or try AI text order.');
      });
    };

    recognition.onend = () => {
      this.zone.run(() => {
        this.voiceListening.set(false);
      });
    };

    recognition.start();
  }

  private stopVoiceRecognition(): void {
    try {
      this.speechRecognition?.stop();
    } catch {
      // Ignore already stopped speech recognition instances
    }
    this.speechRecognition = null;
    this.voiceListening.set(false);
  }

  async openBarcodeScanner(): Promise<void> {
    this.scannerError.set('');
    this.manualBarcode.set('');
    this.scannerModalOpen.set(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      this.scannerError.set('Camera access is unavailable here. Use manual barcode entry below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      this.cameraStream = stream;
      setTimeout(() => {
        const videoEl = this.scannerVideo?.nativeElement;
        if (!videoEl || !this.cameraStream) return;
        videoEl.srcObject = this.cameraStream;
        void videoEl.play();
        this.startBarcodePolling(videoEl);
      }, 60);
    } catch {
      this.scannerError.set('Camera permission denied or no camera found. Use manual barcode entry below.');
    }
  }

  private startBarcodePolling(videoEl: HTMLVideoElement): void {
    const Detector = (window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => {
        detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
      };
    }).BarcodeDetector;

    if (!Detector) {
      this.scannerError.set('Camera live preview active (browser lacks BarcodeDetector). Enter barcode below.');
      return;
    }

    const detector = new Detector({
      formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code']
    });
    let lastCode = '';
    let lastScannedAt = 0;

    this.barcodePollTimer = setInterval(async () => {
      if (videoEl.readyState < 2) return;
      try {
        const codes = await detector.detect(videoEl);
        const raw = codes[0]?.rawValue?.trim();
        if (!raw) return;
        const now = Date.now();
        if (raw === lastCode && now - lastScannedAt < 1200) return;
        lastCode = raw;
        lastScannedAt = now;
        this.handleScannedCode(raw);
      } catch {
        // Skip transient frame decode errors
      }
    }, 260);
  }

  submitManualBarcode(): void {
    const code = this.manualBarcode().trim();
    if (!code) return;
    if (this.handleScannedCode(code)) {
      this.manualBarcode.set('');
    }
  }

  private handleScannedCode(rawCode: string): boolean {
    if (this.tryAddByCodeOrSingleMatch(rawCode, false)) {
      this.toast.success('Barcode Scanned', `Added item matching "${rawCode}"`);
      return true;
    }
    this.toast.error('Not found / out of stock', `No active stock match for "${rawCode}"`);
    return false;
  }

  closeBarcodeScanner(): void {
    this.stopCameraStream();
    this.scannerModalOpen.set(false);
  }

  private stopCameraStream(): void {
    if (this.barcodePollTimer) {
      clearInterval(this.barcodePollTimer);
      this.barcodePollTimer = null;
    }
    if (this.cameraStream) {
      for (const track of this.cameraStream.getTracks()) {
        track.stop();
      }
      this.cameraStream = null;
    }
  }

  openPosCollectDue(): void {
    const cust = this.selectedCustomer();
    if (!cust || cust.pendingDue <= 0) return;
    this.posDueAmount.set(cust.pendingDue);
    this.posDueMethod.set('Cash');
    this.posDueRef.set('');
    this.posDueModalOpen.set(true);
  }

  submitPosCollectDue(): void {
    const cust = this.selectedCustomer();
    const amount = Number(this.posDueAmount());
    if (!cust || amount <= 0 || this.posDueSaving()) return;

    this.posDueSaving.set(true);
    this.api.collectCustomerDue(cust.id, {
      amount,
      paymentMethod: this.posDueMethod(),
      referenceNumber: this.posDueRef().trim() || undefined
    }).subscribe({
      next: (updated) => {
        this.posDueSaving.set(false);
        this.posDueModalOpen.set(false);
        this.customers.update((list) => list.map((c) => (c.id === updated.id ? updated : c)));
        this.toast.success('Credit Due Collected', `${updated.name} remaining due: ₹${updated.pendingDue.toFixed(2)}`);
      },
      error: (err) => {
        this.posDueSaving.set(false);
        this.toast.error('Collection failed', err?.error?.detail || 'Could not record due payment.');
      }
    });
  }
}
