import { Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  LucideAngularModule,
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
  Wifi,
  WifiOff,
  Scale,
  KeyRound,
  Mail,
  TicketPercent
} from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ShopProfileService } from '../../../../core/services/shop-profile.service';
import { ToastService } from '../../../../core/services/toast.service';
import { OfflinePosService } from '../../../../core/services/offline-pos.service';
import { buildWhatsAppInvoiceUrl } from '../../../../core/utils/whatsapp-share';
import { downloadBlob } from '../../../../core/utils/download-blob';
import { extractApiError } from '../../../../core/utils/api-error';
import { isWebSerialSupported, kickCashDrawerEscPos, printEscPosReceipt, readWeightFromSerialScale } from '../../../../core/utils/escpos-printer';
import {
  AiParsedOrderResult,
  AiPosRecommendation,
  BusinessSettings,
  Customer,
  InvoiceDetail,
  PaymentMethod,
  Product,
  ValidateCouponResult
} from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { InvoiceSheetComponent } from '../../../../shared/components/invoice-sheet/invoice-sheet.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';
import { UpiQrComponent } from '../../../../shared/components/upi-qr/upi-qr.component';
import { PosCatalogPanelComponent } from './components/pos-catalog-panel.component';
import { PosScannerModalComponent } from './components/pos-scanner-modal.component';

interface CartLine {
  product: Product;
  quantity: number;
  discountAmount: number;
  isCustom?: boolean;
  overrideUnitPrice?: number | null;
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
  imports: [
    FormsModule,
    ReactiveFormsModule,
    LucideAngularModule,
    InrCurrencyPipe,
    ModalComponent,
    InvoiceSheetComponent,
    TooltipDirective,
    UpiQrComponent,
    PosCatalogPanelComponent,
    PosScannerModalComponent
  ],
  template: `
    <div class="page-head no-print">
      <div>
        <h1>POS Sales Billing</h1>
        <p><kbd>F2</kbd> search • <kbd>F4</kbd> voice • <kbd>F8</kbd> hold • <kbd>F9</kbd> resume • <kbd>F10</kbd> quick cash • <kbd>Ctrl+Enter</kbd> complete.</p>
      </div>
      <div class="head-badges">
        @if (auth.hasFeature('branches') && branchCtx.branches().length > 0) {
          <select
            class="btn btn-outline btn-sm"
            aria-label="POS Store Branch"
            [disabled]="branchCtx.isBranchLocked()"
            [ngModel]="branchCtx.selectedBranchId()"
            (ngModelChange)="branchCtx.selectBranch($event)">
            @for (b of branchCtx.branches(); track b.id) {
              <option [value]="b.id">Store: {{ b.name }} ({{ b.code }})</option>
            }
          </select>
        }
        <button
          type="button"
          class="btn btn-outline btn-icon"
          appTooltip="Open Cash Drawer (ESC/POS RJ11 Kick)"
          tooltipPosition="bottom"
          (click)="kickDrawer()">
          <lucide-icon [img]="KeyRound" [size]="16" />
        </button>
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
        @if (auth.hasFeature('ai')) {
          <button
            type="button"
            class="btn btn-outline btn-icon"
            appTooltip="AI Paste Customer Order (WhatsApp / Text)"
            tooltipPosition="bottom"
            (click)="openPasteOrderModal()">
            <lucide-icon [img]="Wand2" [size]="17" />
          </button>
        }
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
      <app-pos-catalog-panel
        [products]="filteredProducts()"
        [activeProductCount]="activeProductCount()"
        [categories]="categories()"
        [cartQtyMap]="cartQtyMap()"
        [settings]="settings()"
        [loading]="catalogLoading()"
        [error]="catalogError()"
        [searchTerm]="searchTerm()"
        [selectedCategory]="selectedCategory()"
        [inStockOnly]="inStockOnly()"
        [voiceListening]="voiceListening()"
        [aiEnabled]="auth.hasFeature('ai')"
        (searchTermChange)="searchTerm.set($event)"
        (selectedCategoryChange)="selectedCategory.set($event)"
        (inStockOnlyChange)="inStockOnly.set($event)"
        (searchEnter)="handleSearchEnter()"
        (voiceToggle)="toggleVoiceOrder()"
        (openScanner)="scannerModalOpen.set(true)"
        (productSelected)="addToCart($event)"
        (retryLoad)="loadData()"
        (resetFilters)="resetCatalogFilters()" />

      <!-- Cart & Checkout (3-Zone Retail Terminal) -->
      <div class="card checkout-panel">
        <!-- Zone 1: Sticky Header & Customer -->
        <div class="cart-zone-top">
          <div class="cart-head">
            <div class="cart-title">
              <strong>Current Bill</strong>
              <span class="cart-count-pill">{{ cart().length }} item(s) • {{ totalUnits() }} qty</span>
            </div>
            <div class="cart-head-actions">
              <button type="button" class="btn btn-outline btn-sm" (click)="openCustomChargeModal()">
                <lucide-icon [img]="Plus" [size]="13" />
                <span>Service</span>
              </button>
              @if (cart().length > 0) {
                <button type="button" class="clear-cart-btn btn-icon-sm" appTooltip="Clear Current Cart" (click)="clearCart()">
                  <lucide-icon [img]="RotateCcw" [size]="14" />
                </button>
              }
            </div>
          </div>

          <div class="customer-row">
            <div class="form-group cust-select-group">
              <select class="form-control" aria-label="Customer" [ngModel]="selectedCustomerId()" (ngModelChange)="onCustomerChange($event)">
                <option value="">Walk-in Customer</option>
                @for (c of customers(); track c.id) {
                  <option [value]="c.id">{{ c.name }} ({{ c.phone }})</option>
                }
              </select>
            </div>
            @if (auth.hasPermission('customers.edit')) {
              <button type="button" class="btn btn-outline btn-icon add-cust-btn" appTooltip="Add New Customer" (click)="openQuickCustomer()">
                <lucide-icon [img]="UserPlus" [size]="16" />
              </button>
            }
          </div>
        </div>

        <!-- Zone 2: Scrollable Cart Items, Extras & Payment -->
        <div class="cart-zone-scroll">
        @if (selectedCustomer() && selectedCustomer()!.pendingDue > 0) {
          <div class="cust-due-banner">
            <div>
              <strong>Pending Credit Due: {{ selectedCustomer()!.pendingDue | inr:true }}</strong>
              <small>{{ selectedCustomer()!.name }} has unpaid bill balance</small>
            </div>
            @if (auth.hasPermission('customers.edit')) {
              <button type="button" class="btn btn-accent btn-sm" (click)="openPosCollectDue()">
                <lucide-icon [img]="Wallet" [size]="14" />
                <span>Settle Due</span>
              </button>
            }
          </div>
        }

        @if (settings()?.enableLoyaltyPoints && selectedCustomer()) {
          <div class="loyalty-banner">
            <div>
              <strong>Loyalty Points: {{ selectedCustomer()!.loyaltyPoints ?? 0 }}</strong>
              <small>1 pt = {{ (settings()?.loyaltyPointValue ?? 1) | inr:true }} discount</small>
            </div>
            @if ((selectedCustomer()!.loyaltyPoints ?? 0) > 0) {
              <div class="loyalty-redeem">
                <label>Redeem</label>
                <input
                  type="number"
                  min="0"
                  [max]="selectedCustomer()!.loyaltyPoints ?? 0"
                  class="form-control"
                  [ngModel]="redeemPoints()"
                  (ngModelChange)="onRedeemPointsChange(+$event || 0)" />
              </div>
            }
          </div>
        }

        <div class="cart-lines">
          @for (line of cart(); track line.product.id) {
            @let unitPrice = effectiveUnitPrice(line);
            @let lineNet = Math.max(0, line.quantity * unitPrice - line.discountAmount);
            <div class="cart-item">
              <div class="cart-item-top">
                <div class="cart-item-info">
                  <strong>
                    {{ line.product.name }}
                    @if (line.isCustom) {
                      <span class="badge badge-purple" style="margin-left:0.3rem;font-size:0.65rem">Service</span>
                    } @else if (line.overrideUnitPrice !== null && line.overrideUnitPrice !== undefined) {
                      <span class="badge badge-warning" style="margin-left:0.3rem;font-size:0.65rem">Custom Rate</span>
                    } @else if (line.product.variantLabel) {
                      <span class="badge badge-neutral" style="margin-left:0.3rem;font-size:0.65rem">{{ line.product.variantLabel }}</span>
                    }
                    @if (!line.isCustom && line.overrideUnitPrice == null && unitPrice < line.product.sellingPrice) {
                      <span class="badge badge-navy" style="margin-left:0.35rem;font-size:0.65rem">Wholesale</span>
                    }
                  </strong>
                  <small>{{ unitPrice | inr:true }} / {{ line.product.unit }}</small>
                </div>
                <div class="cart-item-end">
                  <b class="line-total">{{ lineNet | inr:true }}</b>
                  <button type="button" class="remove-btn" appTooltip="Remove Item from Cart" (click)="removeLine(line.product.id)">
                    <lucide-icon [img]="Trash2" [size]="14" />
                  </button>
                </div>
              </div>
              <div class="cart-item-controls">
                <div class="qty-controls">
                  <button type="button" appTooltip="Decrease Quantity" (click)="changeQty(line.product.id, -1)">
                    <lucide-icon [img]="Minus" [size]="14" />
                  </button>
                  <input
                    type="number"
                    min="0.01"
                    [step]="isLengthUnit(line.product.unit) ? 0.25 : 1"
                    [max]="line.isCustom ? 100000 : line.product.currentStock"
                    [ngModel]="line.quantity"
                    (focus)="selectInputText($event)"
                    (ngModelChange)="setQty(line.product.id, $event)" />
                  <button type="button" appTooltip="Increase Quantity" (click)="changeQty(line.product.id, 1)">
                    <lucide-icon [img]="Plus" [size]="14" />
                  </button>
                  @if (!line.isCustom && shopProfile.showWeighingScale()) {
                    <button type="button" appTooltip="Read Weight from Serial Scale" (click)="readScaleQty(line.product.id)">
                      <lucide-icon [img]="Scale" [size]="14" />
                    </button>
                  }
                </div>
                <div class="disc-col" title="Custom unit rate override">
                  <small>Rate ₹</small>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    style="width:52px"
                    [ngModel]="unitPrice"
                    (focus)="selectInputText($event)"
                    (ngModelChange)="setLineUnitPrice(line.product.id, $event)" />
                </div>
                <div class="disc-col">
                  <small>Disc ₹</small>
                  <input
                    type="number"
                    min="0"
                    [ngModel]="line.discountAmount"
                    (focus)="selectInputText($event)"
                    (ngModelChange)="setItemDiscount(line.product.id, $event)" />
                  <button type="button" class="pct-mini-btn" appTooltip="Apply 5% Line Discount" (click)="applyLineDiscountPct(line.product.id, 5)">5%</button>
                  <button type="button" class="pct-mini-btn" appTooltip="Apply 10% Line Discount" (click)="applyLineDiscountPct(line.product.id, 10)">10%</button>
                </div>
              </div>
              @if (isLengthUnit(line.product.unit)) {
                <div class="cut-chips">
                  @for (cut of [1.25, 1.5, 2, 2.5]; track cut) {
                    <button type="button" (click)="setQty(line.product.id, cut)">{{ cut }}{{ line.product.unit.toLowerCase() }}</button>
                  }
                </div>
              }
            </div>
          } @empty {
            <div class="empty-cart">Click products on the left, scan barcode (<kbd>F2</kbd>), or add a Custom Charge.</div>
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

        <details class="extras-drawer" [attr.open]="(invoiceDiscount() > 0 || !!appliedCoupon() || !!invoiceNotes() || shopProfile.expandShowroomTools()) ? '' : null">
          <summary>
            <span>Discounts, Coupon &amp; Bill Notes</span>
            @if (invoiceDiscount() > 0 || appliedCoupon() || invoiceNotes()) {
              <span class="badge badge-indigo">Active</span>
            }
          </summary>
          <div class="extras-body">
            <div class="bill-adjustments">
              <div class="form-group">
                <div class="disc-lbl-row">
                  <label>Extra Discount ({{ invoiceDiscountMode() === 'pct' ? '%' : '₹' }})</label>
                  <div class="disc-mode-seg" role="group" aria-label="Discount mode">
                    <button type="button" [class.active]="invoiceDiscountMode() === 'flat'" (click)="setInvoiceDiscountMode('flat')">₹</button>
                    <button type="button" [class.active]="invoiceDiscountMode() === 'pct'" (click)="setInvoiceDiscountMode('pct')">%</button>
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  [max]="invoiceDiscountMode() === 'pct' ? 100 : null"
                  class="form-control"
                  [ngModel]="invoiceDiscountMode() === 'pct' ? invoiceDiscountPct() : invoiceDiscount()"
                  (focus)="selectInputText($event)"
                  (ngModelChange)="onInvoiceDiscountInput(+$event || 0)" />
                <div class="cut-chips" style="margin-top:0.25rem">
                  @for (pct of [5, 10, 15]; track pct) {
                    <button type="button" (click)="applyQuickBillDiscountPct(pct)">{{ pct }}% off</button>
                  }
                </div>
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

            <div class="showroom-notes">
              <div class="showroom-grid">
                <input
                  type="text"
                  class="form-control"
                  placeholder="Salesperson (e.g. Ravi)"
                  [ngModel]="salespersonName()"
                  (ngModelChange)="salespersonName.set($event)" />
                <input
                  type="text"
                  class="form-control"
                  placeholder="Alteration / Delivery note"
                  [ngModel]="alterationNote()"
                  (ngModelChange)="alterationNote.set($event)" />
                <button type="button" class="btn btn-outline btn-sm" (click)="applyShowroomNotes()">
                  + Note
                </button>
              </div>
            </div>

            <div class="coupon-bar" style="margin-bottom:0">
              @if (appliedCoupon()) {
                <div class="coupon-applied">
                  <span>
                    <lucide-icon [img]="TicketPercent" [size]="14" />
                    <strong>{{ appliedCoupon()!.code }}</strong> — -{{ totals().couponDiscount | inr:true }} ({{ appliedCoupon()!.title }})
                  </span>
                  <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Remove Coupon" (click)="removeCoupon()">
                    <lucide-icon [img]="X" [size]="13" />
                  </button>
                </div>
              } @else {
                <div class="coupon-entry">
                  <input
                    type="text"
                    class="form-control"
                    placeholder="Promo / Coupon code (e.g. FEST10)"
                    style="text-transform:uppercase"
                    [ngModel]="couponInput()"
                    (ngModelChange)="couponInput.set($event)"
                    (keydown.enter)="$event.preventDefault(); applyCouponCode()" />
                  <button
                    type="button"
                    class="btn btn-outline btn-sm"
                    [disabled]="validatingCoupon() || cart().length === 0 || !couponInput().trim()"
                    (click)="applyCouponCode()">
                    {{ validatingCoupon() ? 'Checking...' : 'Apply' }}
                  </button>
                </div>
              }
            </div>
          </div>
        </details>

        @if (cashierDiscountExceeded()) {
          <div class="pin-override-box">
            <label>Manager Override PIN (exceeds {{ settings()?.maxCashierDiscountPercent ?? 10 }}% cap)</label>
            <input
              type="password"
              class="form-control"
              placeholder="Enter Manager PIN"
              [ngModel]="managerPin()"
              (ngModelChange)="managerPin.set($event)" />
          </div>
        }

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
                class="pay-tab pay-cash"
                [class.active]="payments()[0].method === 'Cash'"
                (click)="updatePayment(0, 'method', 'Cash')">
                <lucide-icon [img]="Banknote" [size]="16" />
                <span>Cash</span>
              </button>
              <button
                type="button"
                class="pay-tab pay-upi"
                [class.active]="payments()[0].method === 'UPI'"
                (click)="updatePayment(0, 'method', 'UPI')">
                <lucide-icon [img]="QrCode" [size]="16" />
                <span>UPI</span>
              </button>
              <button
                type="button"
                class="pay-tab pay-card"
                [class.active]="payments()[0].method === 'Card'"
                (click)="updatePayment(0, 'method', 'Card')">
                <lucide-icon [img]="CreditCard" [size]="16" />
                <span>Card</span>
              </button>
            </div>
          }

          @for (pay of payments(); track $index; let i = $index) {
            <div class="pay-row">
              @if (payments().length > 1) {
                <div class="pay-field">
                  <label class="pay-lbl">Mode</label>
                  <select class="form-control pay-method" [ngModel]="pay.method" (ngModelChange)="updatePayment(i, 'method', $event)">
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                  </select>
                </div>
              }
              <div class="pay-field">
                <label class="pay-lbl">Amount (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  class="form-control pay-amt"
                  [ngModel]="pay.amount"
                  (focus)="selectInputText($event)"
                  (ngModelChange)="updatePayment(i, 'amount', +$event || 0)" />
              </div>
              <div class="pay-field pay-ref">
                <label class="pay-lbl">{{ pay.method === 'Cash' ? 'Note' : 'Ref #' }}</label>
                <input
                  type="text"
                  class="form-control"
                  [placeholder]="pay.method === 'Cash' ? 'Optional note' : 'UPI / Card Ref #'"
                  [ngModel]="pay.referenceNumber"
                  (ngModelChange)="updatePayment(i, 'referenceNumber', $event)" />
              </div>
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
        </div>

        <!-- Zone 3: Pinned Totals & Pay CTA Footer -->
        <div class="cart-zone-footer">
          <div class="totals-summary">
            <div class="totals-mini-row">
              <span>Subtotal <b>{{ totals().subtotal | inr:true }}</b></span>
              @if (totals().manualDiscount > 0) {
                <span class="disc-val">Disc <b>-{{ totals().manualDiscount | inr:true }}</b></span>
              }
              @if (totals().couponDiscount > 0) {
                <span class="coupon-val">{{ appliedCoupon()?.code }} <b>-{{ totals().couponDiscount | inr:true }}</b></span>
              }
              @if (totals().loyaltyDiscount > 0) {
                <span class="coupon-val">Pts <b>-{{ totals().loyaltyDiscount | inr:true }}</b></span>
              }
              <span>{{ settings()?.taxLabel || 'Tax' }} <b>{{ totals().taxAmount | inr:true }}</b></span>
              @if (totals().roundOffAmount !== 0) {
                <span>Rnd <b>{{ totals().roundOffAmount > 0 ? '+' : '' }}{{ totals().roundOffAmount | inr:true }}</b></span>
              }
            </div>
            <div class="grand">
              <span>Grand Total</span>
              <strong>{{ totals().grandTotal | inr:true }}</strong>
            </div>
          </div>

          <div class="checkout-actions">
            <button
              type="button"
              class="btn btn-outline hold-btn"
              appTooltip="Hold / Park Current Bill (F8)"
              [disabled]="cart().length === 0"
              (click)="holdCurrentBill()">
              <lucide-icon [img]="PauseCircle" [size]="17" />
              <span>Hold</span>
            </button>
            <button
              type="button"
              class="btn complete-btn"
              appTooltip="Complete Sale & Generate Bill (Ctrl+Enter)"
              [disabled]="cart().length === 0 || submitting()"
              (click)="requestCompleteSale()">
              @if (submitting()) {
                <lucide-icon [img]="Loader2" [size]="18" class="spin-icon" />
                <span>Generating...</span>
              } @else {
                <lucide-icon [img]="CheckCircle2" [size]="18" />
                <span>Complete Bill • {{ totals().grandTotal | inr:true }}</span>
              }
            </button>
          </div>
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
            @let unitPrice = effectiveUnitPrice(line);
            <div class="confirm-item-row">
              <span>{{ line.quantity }} × {{ line.product.name }}</span>
              <strong>{{ Math.max(0, (line.quantity * unitPrice) - line.discountAmount) | inr:true }}</strong>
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
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" [disabled]="submitting()" (click)="confirmSaleModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="submitting()" (click)="submitInvoice()">
          @if (submitting()) {
            <lucide-icon [img]="Loader2" [size]="16" class="spin-icon" />
          } @else {
            <lucide-icon [img]="CheckCircle2" [size]="16" />
          }
          <span>{{ submitting() ? 'Generating Bill...' : 'Confirm & Generate Bill' }}</span>
        </button>
      </ng-container>
    </app-modal>

    <!-- Quick Add Customer Modal -->
    <app-modal [open]="quickCustOpen()" title="Quick Add Customer" (closed)="quickCustOpen.set(false)">
      <form id="posQuickCustForm" [formGroup]="custForm" (ngSubmit)="saveQuickCustomer()">
        <div class="form-group"><label>Name *</label><input type="text" class="form-control" formControlName="name" /></div>
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" formControlName="phone" /></div>
        <div class="form-group"><label>GSTIN (Optional)</label><input type="text" class="form-control" formControlName="gstin" /></div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="quickCustOpen.set(false)">Cancel</button>
        <button type="submit" form="posQuickCustForm" class="btn btn-primary" [disabled]="savingCust()">
          @if (savingCust()) {
            <lucide-icon [img]="Loader2" [size]="16" class="spin-icon" />
          } @else {
            <lucide-icon [img]="UserPlus" [size]="16" />
          }
          <span>{{ savingCust() ? 'Saving...' : 'Save Customer' }}</span>
        </button>
      </ng-container>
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
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="posDueModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="posDueSaving() || posDueAmount() <= 0" (click)="submitPosCollectDue()">
          {{ posDueSaving() ? 'Recording...' : 'Record Payment' }}
        </button>
      </ng-container>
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
          </div>
        }
      </div>
      <ng-container modal-footer>
        @if (parsedOrderResult()?.matchedItems?.length) {
          <button type="button" class="btn btn-outline" (click)="pasteOrderModalOpen.set(false)">Cancel</button>
          <button type="button" class="btn btn-accent" (click)="applyParsedOrderToCart()">
            <lucide-icon [img]="CheckCircle2" [size]="16" />
            <span>Add Matched Items to Cart</span>
          </button>
        }
      </ng-container>
    </app-modal>

    <!-- Camera Barcode Scanner Modal -->
    <app-pos-scanner-modal
      [open]="scannerModalOpen()"
      (closed)="scannerModalOpen.set(false)"
      (codeScanned)="onBarcodeScanned($event)" />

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
            <button type="button" [class.active]="receiptFormat() === 'a4'" appTooltip="A4 Full Invoice Format" (click)="receiptFormat.set('a4')">
              <lucide-icon [img]="FileText" [size]="15" />
              <span>A4</span>
            </button>
            <button type="button" [class.active]="receiptFormat() === '80mm'" appTooltip="80mm Thermal Receipt" (click)="receiptFormat.set('80mm')">
              <lucide-icon [img]="ScrollText" [size]="15" />
              <span>80mm</span>
            </button>
            <button type="button" [class.active]="receiptFormat() === '58mm'" appTooltip="58mm Compact Thermal Receipt" (click)="receiptFormat.set('58mm')">
              <lucide-icon [img]="ScrollText" [size]="14" />
              <span>58mm</span>
            </button>
          </div>
          <button type="button" class="btn btn-primary btn-icon" appTooltip="Print Invoice" (click)="printInvoice()">
            <lucide-icon [img]="Printer" [size]="16" />
          </button>
          <button type="button" class="btn btn-outline btn-sm" appTooltip="USB/Serial 80mm ESC/POS Print + Kick Cash Drawer" (click)="printEscPos()">
            ESC/POS 80mm
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Download PDF" (click)="downloadPdf()">
            <lucide-icon [img]="FileDown" [size]="16" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Email Invoice PDF" (click)="openPosEmailModal()">
            <lucide-icon [img]="Mail" [size]="16" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Share Bill on WhatsApp" (click)="shareOnWhatsApp()">
            <lucide-icon [img]="MessageCircle" [size]="16" />
          </button>
          <button type="button" class="btn btn-accent btn-icon" appTooltip="Start New Sale" (click)="invoiceModalOpen.set(false)">
            <lucide-icon [img]="CirclePlus" [size]="17" />
          </button>
        </div>
        <app-invoice-sheet
          [invoice]="createdInvoice()"
          [thermalMode]="receiptFormat() !== 'a4'"
          [thermalWidth]="receiptFormat() === '58mm' ? '58mm' : '80mm'" />
      }
    </app-modal>

    <!-- Custom Charge / Non-Inventory Service Modal -->
    <app-modal
      [open]="customChargeModalOpen()"
      title="Add Custom Charge / Service Line"
      subtitle="Adds delivery, installation, repair, or misc charge to the bill without affecting stock."
      maxWidth="440px"
      (closed)="customChargeModalOpen.set(false)">
      <form id="customChargeForm" (ngSubmit)="addCustomChargeLine()">
        @if (shopProfile.servicePresets().length > 0) {
          <div class="service-preset-row">
            <small>Quick Presets ({{ shopProfile.activeOption().badge }}):</small>
            <div class="cut-chips">
              @for (sp of shopProfile.servicePresets(); track sp.name) {
                <button type="button" (click)="applyServicePreset(sp.name, sp.rate, sp.taxRate)">
                  {{ sp.name }} (₹{{ sp.rate }})
                </button>
              }
            </div>
          </div>
        }
        <div class="form-group">
          <label>Service / Charge Description *</label>
          <input
            type="text"
            required
            class="form-control"
            placeholder="e.g. Home Delivery Fee / Alteration"
            [ngModel]="customName()"
            (ngModelChange)="customName.set($event)"
            name="customName" />
        </div>
        <div class="bill-adjustments">
          <div class="form-group">
            <label>Quantity</label>
            <input type="number" min="0.01" step="0.01" class="form-control" [ngModel]="customQty()" (ngModelChange)="customQty.set(+$event || 1)" name="customQty" />
          </div>
          <div class="form-group">
            <label>Unit Rate (₹) *</label>
            <input type="number" min="0.01" step="0.01" class="form-control" [ngModel]="customRate()" (ngModelChange)="customRate.set(+$event || 0)" name="customRate" />
          </div>
        </div>
        <div class="form-group" style="margin-top:0.65rem;margin-bottom:0">
          <label>Tax Rate (%)</label>
          <input type="number" min="0" max="100" step="0.01" class="form-control" [ngModel]="customTaxRate()" (ngModelChange)="customTaxRate.set(+$event || 0)" name="customTaxRate" />
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="customChargeModalOpen.set(false)">Cancel</button>
        <button type="submit" form="customChargeForm" class="btn btn-primary">Add to Bill</button>
      </ng-container>
    </app-modal>

    <!-- Email Invoice PDF Modal -->
    <app-modal
      [open]="posEmailModalOpen()"
      [title]="'Email Invoice PDF — #' + (createdInvoice()?.invoiceNumber || '')"
      maxWidth="440px"
      (closed)="posEmailModalOpen.set(false)">
      <form id="posEmailPdfForm" (ngSubmit)="submitPosEmailPdf()">
        <div class="form-group">
          <label>Recipient Email *</label>
          <input
            type="email"
            required
            class="form-control"
            placeholder="customer@example.com"
            [ngModel]="posEmailRecipient()"
            (ngModelChange)="posEmailRecipient.set($event)"
            name="posEmailRecipient" />
        </div>
        <div class="form-group" style="margin-bottom:0">
          <label>Note (Optional)</label>
          <input
            type="text"
            class="form-control"
            placeholder="Thank you for visiting!"
            [ngModel]="posEmailNote()"
            (ngModelChange)="posEmailNote.set($event)"
            name="posEmailNote" />
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="posEmailModalOpen.set(false)">Cancel</button>
        <button type="submit" form="posEmailPdfForm" class="btn btn-primary" [disabled]="posSendingEmail()">
          {{ posSendingEmail() ? 'Sending...' : 'Send Invoice PDF' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-bottom: 0.8rem;

      h1 { margin: 0 0 0.1rem; font-size: 1.38rem; color: #0f172a; }
      p { margin: 0; color: #64748b; font-size: 0.8rem; }
      kbd { padding: 0.08rem 0.32rem; border: 1px solid #cbd5e1; border-radius: 4px; background: #ffffff; font-size: 0.72rem; font-weight: 700; color: #334155; }
    }

    .head-badges { display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; }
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
      grid-template-columns: minmax(0, 1.15fr) minmax(390px, 0.85fr);
      gap: 1rem;
      align-items: start;
      width: 100%;
      min-width: 0;

      @media (max-width: 980px) { grid-template-columns: minmax(0, 1fr); }
    }

    .checkout-panel {
      min-width: 0;
      width: 100%;
      padding: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border: 1px solid #cbd5e1;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
      @media (min-width: 981px) {
        height: calc(100 * var(--app-vh) - 122px);
      }
    }

    .cart-zone-top {
      flex-shrink: 0;
      padding: 0.8rem 0.95rem 0.7rem;
      background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
      border-bottom: 1px solid #e2e8f0;
    }

    .cart-zone-scroll {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0.75rem 0.95rem;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
    }

    .cart-zone-footer {
      flex-shrink: 0;
      padding: 0.75rem 0.95rem 0.85rem;
      background: #f8fafc;
      border-top: 1.5px solid #e2e8f0;
    }

    .cart-head-actions {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
    }

    .cart-count-pill {
      display: inline-block;
      margin-top: 0.15rem;
      padding: 0.08rem 0.5rem;
      border-radius: 999px;
      background: #eef2ff;
      color: #4338ca;
      font-size: 0.72rem;
      font-weight: 700;
    }

    .extras-drawer {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #f8fafc;
      padding: 0.45rem 0.65rem;
      summary {
        display: flex;
        justify-content: space-between;
        align-items: center;
        cursor: pointer;
        font-size: 0.78rem;
        font-weight: 700;
        color: #334155;
        user-select: none;
      }
      .extras-body {
        margin-top: 0.6rem;
        display: flex;
        flex-direction: column;
        gap: 0.55rem;
      }
    }

    .loyalty-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      padding: 0.55rem 0.75rem;
      margin-bottom: 0.65rem;
      border-radius: 10px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      strong { display: block; font-size: 0.82rem; color: #047857; }
      small { font-size: 0.72rem; color: #065f46; }
    }

    .loyalty-redeem {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      label { margin: 0; font-size: 0.75rem; font-weight: 600; color: #065f46; }
      input { width: 76px; padding: 0.3rem 0.45rem; font-size: 0.82rem; }
    }

    .pin-override-box {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.65rem;
      padding: 0.55rem 0.75rem;
      margin-bottom: 0.75rem;
      border-radius: 9px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      small { font-size: 0.76rem; color: #991b1b; font-weight: 600; }
      input { width: 120px; flex-shrink: 0; padding: 0.35rem 0.5rem; font-size: 0.84rem; }
    }

    .cart-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.55rem;

      .cart-title {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        strong { font-size: 1rem; color: #0f172a; }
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
    }

    .cart-item {
      width: 100%;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      padding: 0.55rem 0.65rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;

      &-top {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 0.5rem;
      }

      &-info {
        flex: 1;
        min-width: 0;
        strong { display: block; font-size: 0.86rem; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        small { font-size: 0.74rem; color: #64748b; display: block; }
      }

      &-end {
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
        flex-shrink: 0;
      }

      &-controls {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        flex-wrap: wrap;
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

    .pct-mini-btn {
      border: none;
      background: #eef2ff;
      color: #4338ca;
      border-radius: 4px;
      padding: 0.08rem 0.28rem;
      font-size: 0.66rem;
      font-weight: 700;
      cursor: pointer;
      &:hover { background: #4f46e5; color: #fff; }
    }
    .disc-lbl-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.35rem;
    }
    .disc-mode-seg {
      display: inline-flex;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
      button {
        border: none;
        background: #fff;
        color: #475569;
        padding: 0.08rem 0.42rem;
        font-size: 0.72rem;
        font-weight: 700;
        cursor: pointer;
        &.active { background: #4f46e5; color: #fff; }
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

    .coupon-bar {
      margin-bottom: 0.6rem;
    }
    .coupon-entry {
      display: flex;
      gap: 0.45rem;
      align-items: center;
      input { flex: 1; font-size: 0.84rem; min-height: 32px; padding: 0.3rem 0.55rem; }
    }
    .coupon-applied {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      padding: 0.38rem 0.65rem;
      border-radius: 8px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      font-size: 0.82rem;
      span { display: inline-flex; align-items: center; gap: 0.35rem; }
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
      align-items: end;
      margin-bottom: 0.4rem;

      &:not(:has(.pay-method)) {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
      }

      .pay-field {
        display: flex;
        flex-direction: column;
        gap: 0.16rem;
        min-width: 0;
      }

      .pay-lbl {
        font-size: 0.68rem;
        font-weight: 700;
        color: #64748b;
        margin: 0;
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
      gap: 0.38rem;
      padding: 0.42rem 0.6rem;
      border-radius: 9px;
      border: 1.5px solid #cbd5e1;
      background: #f8fafc;
      color: #334155;
      font-size: 0.82rem;
      font-weight: 700;
      cursor: pointer;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;

      &:hover { border-color: #4f46e5; color: #4f46e5; }
      &.active { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }
      &.pay-cash.active { background: #059669; border-color: #059669; color: #ffffff; }
      &.pay-upi.active { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }
      &.pay-card.active { background: #0284c7; border-color: #0284c7; color: #ffffff; }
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
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      margin-bottom: 0.65rem;

      .totals-mini-row {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem 0.85rem;
        font-size: 0.77rem;
        color: #64748b;
        b { color: #1e293b; font-weight: 700; }
        .disc-val b { color: #dc2626; }
        .coupon-val b { color: #059669; }
      }

      .grand {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        padding-top: 0.35rem;
        border-top: 1px dashed #cbd5e1;
        span { font-size: 0.88rem; font-weight: 700; color: #334155; }
        strong { font-size: 1.38rem; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
      }
    }

    .checkout-actions {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.55rem;
    }

    .hold-btn {
      height: 42px;
      padding: 0 0.9rem;
      border-radius: 10px;
    }

    .complete-btn {
      height: 42px;
      border-radius: 10px;
      background: linear-gradient(135deg, #059669, #047857);
      color: #ffffff;
      font-size: 0.94rem;
      font-weight: 700;
      box-shadow: 0 6px 14px rgba(5, 150, 105, 0.25);

      &:hover:not(:disabled) {
        background: linear-gradient(135deg, #047857, #065f46);
      }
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

    .cut-chips {
      display: flex;
      gap: 0.28rem;
      flex-wrap: wrap;
      margin-top: 0.25rem;
      button {
        border: 1px solid #c7d2fe;
        background: #eef2ff;
        color: #3730a3;
        border-radius: 999px;
        padding: 0.08rem 0.42rem;
        font-size: 0.68rem;
        font-weight: 700;
        cursor: pointer;
        &:hover { background: #4f46e5; color: #ffffff; border-color: #4f46e5; }
      }
    }

    .service-preset-row {
      margin-bottom: 0.75rem;
      small { display: block; font-size: 0.75rem; font-weight: 600; color: #64748b; margin-bottom: 0.2rem; }
    }

    .showroom-notes {
      margin-bottom: 0.55rem;
      padding: 0.4rem 0.65rem;
      border-radius: 9px;
      border: 1px dashed #cbd5e1;
      background: #f8fafc;
      summary {
        cursor: pointer;
        font-size: 0.76rem;
        font-weight: 600;
        color: #475569;
        user-select: none;
      }
      .showroom-grid {
        display: grid;
        grid-template-columns: 1fr 1.3fr auto;
        gap: 0.45rem;
        margin-top: 0.5rem;
        align-items: center;
        @media (max-width: 640px) { grid-template-columns: 1fr; }
      }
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
  readonly auth = inject(AuthService);
  readonly branchCtx = inject(BranchContextService);
  readonly shopProfile = inject(ShopProfileService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly zone = inject(NgZone);
  readonly offline = inject(OfflinePosService);

  private branchWatchReady = false;

  constructor() {
    effect(() => {
      this.branchCtx.selectedBranchId();
      if (this.branchWatchReady) {
        untracked(() => this.loadData());
      }
    }, { allowSignalWrites: true });
  }

  @ViewChild(PosCatalogPanelComponent) catalogPanel?: PosCatalogPanelComponent;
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
  readonly redeemPoints = signal(0);
  readonly couponInput = signal('');
  readonly appliedCoupon = signal<ValidateCouponResult | null>(null);
  readonly validatingCoupon = signal(false);
  private couponCheckSeq = 0;
  private lastCouponOrderBase: number | null = null;

  readonly customChargeModalOpen = signal(false);
  readonly customName = signal('');
  readonly customQty = signal(1);
  readonly customRate = signal(0);
  readonly customTaxRate = signal(0);

  readonly posEmailModalOpen = signal(false);
  readonly posEmailRecipient = signal('');
  readonly posEmailNote = signal('');
  readonly posSendingEmail = signal(false);

  readonly Mail = Mail;
  readonly TicketPercent = TicketPercent;
  readonly managerPin = signal('');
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
  readonly receiptFormat = signal<'a4' | '80mm' | '58mm'>('a4');
  readonly invoiceDiscountMode = signal<'flat' | 'pct'>('flat');
  readonly invoiceDiscountPct = signal(0);

  readonly aiSuggestions = signal<AiPosRecommendation[]>([]);
  readonly pasteOrderModalOpen = signal(false);
  readonly pasteOrderText = signal('');
  readonly parsingOrder = signal(false);
  readonly parsedOrderResult = signal<AiParsedOrderResult | null>(null);

  readonly voiceListening = signal(false);
  readonly scannerModalOpen = signal(false);
  private speechRecognition: { stop: () => void; abort: () => void } | null = null;

  readonly posDueModalOpen = signal(false);
  readonly posDueAmount = signal(0);
  readonly posDueMethod = signal<PaymentMethod>('Cash');
  readonly posDueRef = signal('');
  readonly posDueSaving = signal(false);

  readonly salespersonName = signal('');
  readonly alterationNote = signal('');

  isLengthUnit(unit?: string | null): boolean {
    const u = (unit ?? '').trim().toUpperCase();
    return u === 'MTR' || u === 'M' || u === 'METER' || u === 'METERS' || u === 'YD' || u === 'YDS';
  }

  applyServicePreset(name: string, rate: number, taxRate: number): void {
    this.customName.set(name);
    this.customQty.set(1);
    this.customRate.set(rate);
    this.customTaxRate.set(taxRate);
  }

  applyLineDiscountPct(productId: string, pct: number): void {
    const line = this.cart().find((l) => l.product.id === productId);
    if (!line) return;
    const gross = line.quantity * this.effectiveUnitPrice(line);
    const amount = Number(((gross * pct) / 100).toFixed(2));
    this.setItemDiscount(productId, amount);
  }

  setInvoiceDiscountMode(mode: 'flat' | 'pct'): void {
    this.invoiceDiscountMode.set(mode);
    if (mode === 'pct') {
      const base = this.totals().netBeforeInv;
      const pct = base > 0 ? Number(((this.invoiceDiscount() / base) * 100).toFixed(2)) : 0;
      this.invoiceDiscountPct.set(pct);
    }
  }

  onInvoiceDiscountInput(val: number): void {
    if (this.invoiceDiscountMode() === 'pct') {
      const clampedPct = Math.max(0, Math.min(100, val));
      this.invoiceDiscountPct.set(clampedPct);
      const base = this.totals().netBeforeInv;
      this.onInvoiceDiscountChange(Number(((base * clampedPct) / 100).toFixed(2)));
    } else {
      this.onInvoiceDiscountChange(val);
    }
  }

  applyQuickBillDiscountPct(pct: number): void {
    this.invoiceDiscountMode.set('pct');
    this.onInvoiceDiscountInput(pct);
  }

  applyShowroomNotes(): void {
    const parts: string[] = [];
    const sp = this.salespersonName().trim();
    const alt = this.alterationNote().trim();
    if (sp) parts.push(`Salesperson: ${sp}`);
    if (alt) parts.push(`Alteration: ${alt}`);
    if (parts.length === 0) return;
    const existing = this.invoiceNotes().trim();
    const combined = parts.join(' | ');
    this.invoiceNotes.set(existing ? `${existing} | ${combined}` : combined);
    this.salespersonName.set('');
    this.alterationNote.set('');
  }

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
  readonly Wifi = Wifi;
  readonly WifiOff = WifiOff;
  readonly Scale = Scale;
  readonly KeyRound = KeyRound;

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

  effectiveUnitPrice(line: CartLine): number {
    if (line.overrideUnitPrice !== null && line.overrideUnitPrice !== undefined && line.overrideUnitPrice > 0) {
      return line.overrideUnitPrice;
    }
    const product = line.product;
    const qty = line.quantity;
    if (!line.isCustom && (product.wholesalePrice ?? 0) > 0 && (product.wholesaleMinQty ?? 0) > 0 && qty >= product.wholesaleMinQty!) {
      return product.wholesalePrice!;
    }
    return product.sellingPrice;
  }

  readonly totals = computed(() => {
    const cfg = this.settings();
    const lines = this.cart();
    const cust = this.selectedCustomer();
    const applyTax = Boolean(cfg?.isGstRegistered || (cfg?.defaultTaxRate ?? 0) > 0 || lines.some((l) => l.product.taxRate > 0));
    const inclusive = Boolean(cfg?.isTaxInclusive);

    let subtotal = 0;
    let catalogBaseSubtotal = 0;
    let priceOverrideDiscount = 0;
    let itemDisc = 0;
    const pre = lines.map((l) => {
      const unitPrice = this.effectiveUnitPrice(l);
      const gross = l.quantity * unitPrice;
      const net = Math.max(0, gross - l.discountAmount);
      const rate = applyTax ? (l.product.taxRate > 0 ? l.product.taxRate : (l.isCustom ? 0 : cfg?.defaultTaxRate ?? 0)) : 0;
      subtotal += gross;
      if (!l.isCustom) {
        const catalogPrice = ((l.product.wholesalePrice ?? 0) > 0 && (l.product.wholesaleMinQty ?? 0) > 0 && l.quantity >= l.product.wholesaleMinQty!)
          ? l.product.wholesalePrice!
          : l.product.sellingPrice;
        catalogBaseSubtotal += l.quantity * catalogPrice;
        if (unitPrice < catalogPrice) {
          priceOverrideDiscount += (catalogPrice - unitPrice) * l.quantity;
        }
      }
      itemDisc += l.discountAmount;
      return { net, rate };
    });

    const netBeforeInv = subtotal - itemDisc;
    const manualInvDisc = Math.min(Math.max(0, this.invoiceDiscount()), netBeforeInv);
    const eligiblePts = cfg?.enableLoyaltyPoints && cust ? Math.min(Math.max(0, this.redeemPoints()), cust.loyaltyPoints ?? 0) : 0;
    const rawLoyaltyDisc = Number((eligiblePts * (cfg?.loyaltyPointValue ?? 1)).toFixed(2));
    const loyaltyDiscount = Math.min(Math.max(0, netBeforeInv - manualInvDisc), rawLoyaltyDisc);
    const couponDiscount = Math.min(
      Math.max(0, netBeforeInv - manualInvDisc - loyaltyDiscount),
      Math.max(0, this.appliedCoupon()?.discountAmount ?? 0)
    );
    const invDisc = manualInvDisc + loyaltyDiscount + couponDiscount;

    let taxAmount = 0;
    for (const row of pre) {
      const share = netBeforeInv > 0 ? invDisc * (row.net / netBeforeInv) : 0;
      const netLine = row.net - share;
      if (row.rate > 0) {
        taxAmount += inclusive ? (netLine * row.rate) / (100 + row.rate) : netLine * (row.rate / 100);
      }
    }

    const manualDiscount = itemDisc + manualInvDisc;
    const totalDiscount = itemDisc + invDisc;
    const rawGrand = inclusive
      ? Math.max(0, subtotal - totalDiscount)
      : Math.max(0, subtotal - totalDiscount + taxAmount);
    const roundOffAmount = cfg?.enableAutoRoundOff
      ? Number((Math.round(rawGrand) - rawGrand).toFixed(2))
      : 0;
    const grandTotal = cfg?.enableAutoRoundOff ? Math.round(rawGrand) : rawGrand;

    return {
      subtotal: Number(subtotal.toFixed(2)),
      catalogBaseSubtotal: Number(catalogBaseSubtotal.toFixed(2)),
      priceOverrideDiscount: Number(priceOverrideDiscount.toFixed(2)),
      netBeforeInv: Number(netBeforeInv.toFixed(2)),
      manualDiscount: Number(manualDiscount.toFixed(2)),
      loyaltyDiscount: Number(loyaltyDiscount.toFixed(2)),
      couponDiscount: Number(couponDiscount.toFixed(2)),
      totalDiscount: Number(totalDiscount.toFixed(2)),
      taxAmount: Number(taxAmount.toFixed(2)),
      roundOffAmount,
      grandTotal: Number(grandTotal.toFixed(2))
    };
  });

  readonly cashierDiscountExceeded = computed(() => {
    const isCashierOnly = !this.auth.hasAnyRole(['BusinessOwner', 'Manager', 'SuperAdmin']);
    if (!isCashierOnly) return false;
    const t = this.totals();
    const base = Math.max(t.subtotal, t.catalogBaseSubtotal);
    if (base <= 0) return false;
    const effectiveManualDiscount = t.manualDiscount + t.priceOverrideDiscount;
    const pct = (effectiveManualDiscount / base) * 100;
    return pct > (this.settings()?.maxCashierDiscountPercent ?? 100);
  });

  hasUnsavedChanges(): boolean {
    return this.cart().length > 0;
  }

  readonly paymentBalance = computed(() => {
    const allocated = this.payments().reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    return Number((this.totals().grandTotal - allocated).toFixed(2));
  });

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'F2') {
      event.preventDefault();
      this.catalogPanel?.focusSearch();
    } else if (
      (event.key === 'F4' || (event.altKey && event.key.toLowerCase() === 'v')) &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      this.toggleVoiceOrder();
    } else if (event.key === 'F8' && this.cart().length > 0) {
      event.preventDefault();
      this.holdCurrentBill();
    } else if (event.key === 'F9') {
      event.preventDefault();
      if (this.heldBills().length === 1) {
        this.resumeHeldBill(this.heldBills()[0]);
      } else {
        this.heldModalOpen.set(true);
      }
    } else if (event.key === 'F10' && this.cart().length > 0 && !this.submitting()) {
      event.preventDefault();
      const grand = Number(this.totals().grandTotal.toFixed(2));
      this.payments.set([{ method: 'Cash', amount: grand, referenceNumber: '' }]);
      this.requestCompleteSale();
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
    this.branchWatchReady = true;
    const preselectedCustomer = this.route.snapshot.queryParamMap.get('customerId');
    if (preselectedCustomer) {
      this.selectedCustomerId.set(preselectedCustomer);
    }
    this.loadData();
    this.loadHeldBills();
  }

  private get heldStorageKey(): string {
    const bizId = this.auth.user()?.businessId || 'default';
    const branchId = this.branchCtx.selectedBranchId() || 'default';
    return `aknova_held_bills_${bizId}_${branchId}`;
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
    const branchId = this.branchCtx.selectedBranchId() || '';
    this.api.getProducts('', '', false, undefined, undefined, branchId).subscribe({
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

  onCustomerChange(customerId: string): void {
    this.selectedCustomerId.set(customerId);
    this.redeemPoints.set(0);
    this.syncSinglePaymentAmount();
  }

  onRedeemPointsChange(rawPoints: number): void {
    const maxPts = this.selectedCustomer()?.loyaltyPoints ?? 0;
    const clamped = Math.min(maxPts, Math.max(0, Number(rawPoints) || 0));
    this.redeemPoints.set(clamped);
    this.syncSinglePaymentAmount();
  }

  clearCart(): void {
    this.cart.set([]);
    this.invoiceDiscount.set(0);
    this.redeemPoints.set(0);
    this.couponCheckSeq += 1;
    this.lastCouponOrderBase = null;
    this.appliedCoupon.set(null);
    this.couponInput.set('');
    this.managerPin.set('');
    this.invoiceNotes.set('');
    this.cashReceived.set(null);
    this.payments.set([{ method: 'Cash', amount: 0, referenceNumber: '' }]);
    this.refreshAiSuggestions(true);
    this.toast.info('Cart cleared');
  }

  ngOnDestroy(): void {
    this.stopVoiceRecognition();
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
      lines.map((l) => (l.product.id === productId ? { ...l, quantity: l.isCustom ? qty : Math.min(qty, l.product.currentStock) } : l))
    );
    this.syncSinglePaymentAmount();
  }

  setLineUnitPrice(productId: string, rawPrice: number): void {
    const price = Number(rawPrice);
    if (!price || price <= 0) return;
    this.cart.update((lines) =>
      lines.map((l) => (l.product.id === productId ? { ...l, overrideUnitPrice: Number(price.toFixed(2)) } : l))
    );
    this.syncSinglePaymentAmount();
  }

  openCustomChargeModal(): void {
    this.customName.set('');
    this.customQty.set(1);
    this.customRate.set(0);
    this.customTaxRate.set(0);
    this.customChargeModalOpen.set(true);
  }

  addCustomChargeLine(): void {
    const name = this.customName().trim();
    const qty = Number(this.customQty()) || 0;
    const rate = Number(this.customRate()) || 0;
    const taxRate = Math.max(0, Number(this.customTaxRate()) || 0);
    if (!name || qty <= 0 || rate <= 0) {
      this.toast.error('Invalid custom charge', 'Enter description, quantity > 0, and unit rate > 0.');
      return;
    }

    const customId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const virtualProd: Product = {
      id: customId,
      categoryId: '',
      categoryName: 'Service / Custom',
      name,
      sku: 'SVC',
      barcode: null,
      hsnSacCode: '9997',
      unit: 'SVC',
      costPrice: 0,
      sellingPrice: rate,
      taxRate,
      currentStock: 999999,
      reorderLevel: 0,
      isLowStock: false,
      isActive: true
    };

    this.cart.update((lines) => [
      ...lines,
      { product: virtualProd, quantity: qty, discountAmount: 0, isCustom: true, overrideUnitPrice: rate }
    ]);
    this.customChargeModalOpen.set(false);
    this.syncSinglePaymentAmount();
  }

  applyCouponCode(): void {
    const code = this.couponInput().trim().toUpperCase();
    const orderBase = this.totals().netBeforeInv;
    if (!code || orderBase <= 0 || this.validatingCoupon()) return;

    const seq = ++this.couponCheckSeq;
    this.validatingCoupon.set(true);
    this.api.validateCoupon(code, orderBase).subscribe({
      next: (res) => {
        if (seq !== this.couponCheckSeq) return;
        this.validatingCoupon.set(false);
        if (!res.isValid) {
          this.toast.error('Coupon not applicable', res.message);
          return;
        }
        this.lastCouponOrderBase = orderBase;
        this.appliedCoupon.set(res);
        this.couponInput.set(res.code);
        this.syncSinglePaymentOnly();
        this.toast.success('Coupon Applied', res.message);
      },
      error: (err) => {
        if (seq !== this.couponCheckSeq) return;
        this.validatingCoupon.set(false);
        this.toast.error('Validation failed', extractApiError(err, 'Could not validate coupon code.'));
      }
    });
  }

  removeCoupon(): void {
    this.couponCheckSeq += 1;
    this.lastCouponOrderBase = null;
    this.appliedCoupon.set(null);
    this.couponInput.set('');
    this.syncSinglePaymentOnly();
  }

  private revalidateAppliedCoupon(): void {
    const current = this.appliedCoupon();
    if (!current) return;

    const orderBase = this.totals().netBeforeInv;
    if (this.cart().length === 0 || orderBase <= 0) {
      this.couponCheckSeq += 1;
      this.lastCouponOrderBase = null;
      this.appliedCoupon.set(null);
      this.syncSinglePaymentOnly();
      return;
    }

    if (this.lastCouponOrderBase === orderBase) return;
    this.lastCouponOrderBase = orderBase;
    const seq = ++this.couponCheckSeq;

    this.api.validateCoupon(current.code, orderBase).subscribe({
      next: (res) => {
        if (seq !== this.couponCheckSeq) return;
        if (!res.isValid) {
          this.lastCouponOrderBase = null;
          this.appliedCoupon.set(null);
          this.couponInput.set(current.code);
          this.syncSinglePaymentOnly();
          this.toast.info('Coupon Removed', res.message);
          return;
        }
        this.appliedCoupon.set(res);
        this.syncSinglePaymentOnly();
      },
      error: () => {
        // Keep existing coupon state on transient offline/network error; backend still enforces rules at submit
      }
    });
  }

  openPosEmailModal(): void {
    const inv = this.createdInvoice();
    if (!inv) return;
    const cust = inv.customerId ? this.customers().find((c) => c.id === inv.customerId) : undefined;
    this.posEmailRecipient.set(cust?.email || '');
    this.posEmailNote.set('');
    this.posEmailModalOpen.set(true);
  }

  submitPosEmailPdf(): void {
    const inv = this.createdInvoice();
    const email = this.posEmailRecipient().trim();
    if (!inv || !email || this.posSendingEmail()) {
      this.toast.error('Email required', 'Enter a valid recipient email address.');
      return;
    }
    this.posSendingEmail.set(true);
    this.api.emailInvoicePdf(inv.id, { email, message: this.posEmailNote().trim() || undefined }).subscribe({
      next: (res) => {
        this.posSendingEmail.set(false);
        this.posEmailModalOpen.set(false);
        this.toast.success(res.deliveredViaSmtp ? 'Invoice Emailed' : 'Email Logged (Dev Mode)', res.message);
      },
      error: (err) => {
        this.posSendingEmail.set(false);
        this.toast.error('Email failed', extractApiError(err, 'Could not email invoice PDF.'));
      }
    });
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
    this.syncSinglePaymentOnly();
    this.revalidateAppliedCoupon();
  }

  private syncSinglePaymentOnly(): void {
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
        this.toast.error('Failed', extractApiError(err, 'Could not add customer.'));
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

    if (this.cashierDiscountExceeded() && !this.managerPin().trim()) {
      this.toast.error('Manager PIN required', 'Enter the Manager Override PIN because discount exceeds your cashier cap.');
      return null;
    }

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
      branchId: this.branchCtx.selectedBranchId() || null,
      invoiceDiscountAmount: this.invoiceDiscount(),
      notes: this.invoiceNotes().trim() || undefined,
      redeemLoyaltyPoints: this.redeemPoints() > 0 ? this.redeemPoints() : undefined,
      managerPin: this.managerPin().trim() || undefined,
      couponCode: this.appliedCoupon()?.code || undefined,
      items: items.map((l) => ({
        productId: l.isCustom ? null : l.product.id,
        quantity: l.quantity,
        discountAmount: l.discountAmount,
        customName: l.isCustom ? l.product.name : undefined,
        unitPrice: l.isCustom || l.overrideUnitPrice != null ? this.effectiveUnitPrice(l) : undefined,
        taxRate: l.isCustom ? l.product.taxRate : undefined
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
        this.toast.error('Billing failed', extractApiError(err, 'Could not create invoice.'));
      }
    });
  }

  private async queueOfflineSale(
    payload: {
      customerId?: string | null;
      branchId?: string | null;
      invoiceDiscountAmount: number;
      notes?: string;
      redeemLoyaltyPoints?: number;
      managerPin?: string;
      couponCode?: string | null;
      items: {
        productId?: string | null;
        quantity: number;
        discountAmount: number;
        customName?: string | null;
        unitPrice?: number | null;
        taxRate?: number | null;
      }[];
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
      loyaltyPointsRedeemed: this.redeemPoints(),
      loyaltyDiscountAmount: t.loyaltyDiscount,
      taxAmount: t.taxAmount,
      grandTotal: t.grandTotal,
      notes: payload.notes,
      couponCode: this.appliedCoupon()?.code || null,
      couponDiscountAmount: t.couponDiscount,
      roundOffAmount: t.roundOffAmount,
      items: items.map((l, idx) => {
        const unitPrice = this.effectiveUnitPrice(l);
        return {
          id: `off-it-${idx}`,
          productId: l.isCustom ? null : l.product.id,
          productName: l.product.name,
          hsnSac: l.product.hsnSacCode,
          quantity: l.quantity,
          unitPrice,
          discountAmount: l.discountAmount,
          taxRate: l.product.taxRate,
          taxAmount: 0,
          lineTotal: Math.max(0, l.quantity * unitPrice - l.discountAmount)
        };
      }),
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

    const { managerPin: _ignoredPin, ...offlineSafePayload } = payload;
    const offlineReceipt = await this.offline.enqueueInvoice(
      {
        payload: offlineSafePayload,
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
        const used = items.find((i) => !i.isCustom && i.product.id === p.id)?.quantity ?? 0;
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
    this.redeemPoints.set(0);
    this.couponCheckSeq += 1;
    this.lastCouponOrderBase = null;
    this.appliedCoupon.set(null);
    this.couponInput.set('');
    this.managerPin.set('');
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

  async printEscPos(): Promise<void> {
    const inv = this.createdInvoice();
    if (!inv) return;
    if (!isWebSerialSupported()) {
      this.toast.info('WebSerial Unavailable', 'Open in Chrome or Edge on desktop for USB/Serial thermal printing.');
      return;
    }
    try {
      await printEscPosReceipt(inv, true);
      this.toast.success('Printed 80mm ESC/POS', `${inv.invoiceNumber} sent to printer.`);
    } catch (err) {
      this.toast.error('Printer error', err instanceof Error ? err.message : 'Could not communicate with thermal printer.');
    }
  }

  async kickDrawer(): Promise<void> {
    if (!isWebSerialSupported()) {
      this.toast.info('WebSerial Unavailable', 'Open in Chrome or Edge on desktop to trigger RJ11 cash drawer kick.');
      return;
    }
    try {
      await kickCashDrawerEscPos();
      this.toast.success('Cash Drawer Opened');
    } catch (err) {
      this.toast.error('Drawer kick failed', err instanceof Error ? err.message : 'Could not open cash drawer.');
    }
  }

  async readScaleQty(productId: string): Promise<void> {
    if (!isWebSerialSupported()) {
      this.toast.info('WebSerial Unavailable', 'Connect a digital weighing scale in Chrome or Edge on desktop.');
      return;
    }
    try {
      const weight = await readWeightFromSerialScale();
      this.setQty(productId, weight);
      this.toast.success('Weight Read', `Quantity set to ${weight}.`);
    } catch (err) {
      this.toast.error('Scale read failed', err instanceof Error ? err.message : 'Could not read serial scale.');
    }
  }

  shareOnWhatsApp(): void {
    const inv = this.createdInvoice();
    if (!inv) return;
    window.open(buildWhatsAppInvoiceUrl(inv), '_blank', 'noopener');
  }

  downloadPdf(): void {
    const inv = this.createdInvoice();
    if (!inv) return;
    if (inv.id.startsWith('offline-')) {
      this.toast.info('Offline receipt pending sync', 'Sync this offline bill to download a cloud PDF, or use Print Receipt.');
      return;
    }
    this.api.downloadInvoicePdf(inv.id).subscribe({
      next: (blob) => downloadBlob(blob, `${inv.invoiceNumber}.pdf`),
      error: () => this.toast.error('Download failed', 'Could not download invoice PDF.')
    });
  }

  private lastCartSignature = '__init__';

  private refreshAiSuggestions(force = false): void {
    if (!this.auth.hasFeature('ai')) {
      this.aiSuggestions.set([]);
      return;
    }
    const ids = this.cart().filter((l) => !l.isCustom).map((l) => l.product.id).sort();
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
        this.toast.error('AI parse failed', extractApiError(err, 'Could not parse order text.'));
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
    if (!this.auth.hasFeature('ai')) return;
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

  onBarcodeScanned(rawCode: string): void {
    if (this.tryAddByCodeOrSingleMatch(rawCode, false)) {
      this.toast.success('Barcode Scanned', `Added item matching "${rawCode}"`);
    } else {
      this.toast.error('Not found / out of stock', `No active stock match for "${rawCode}"`);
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
        this.toast.error('Collection failed', extractApiError(err, 'Could not record due payment.'));
      }
    });
  }
}
