import { Component, Input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { InvoiceDetail } from '../../../core/models/api.models';
import { InrCurrencyPipe } from '../../pipes/inr-currency.pipe';

@Component({
  selector: 'app-invoice-sheet',
  standalone: true,
  imports: [DatePipe, InrCurrencyPipe],
  template: `
    @if (invoice) {
      @if (thermalMode) {
        <div class="invoice-sheet thermal-sheet card" [class.thermal-58]="thermalWidth === '58mm'">
          <div class="t-center">
            <strong>{{ invoice.businessName }}</strong>
            <div>{{ invoice.businessAddress }}</div>
            <div>Ph: {{ invoice.businessPhone }}</div>
            @if (invoice.isGstInvoice && invoice.businessGstin) {
              <div>GSTIN: {{ invoice.businessGstin }}</div>
            }
          </div>

          <div class="t-divider"></div>
          <div class="t-meta">
            <div><span>Bill #:</span><strong>{{ invoice.invoiceNumber }}</strong></div>
            <div><span>Date:</span><span>{{ invoice.invoiceDate | date:'dd/MM/yy hh:mm a' }}</span></div>
            <div><span>Cust:</span><span>{{ invoice.customerName }}</span></div>
            @if (invoice.status === 'Cancelled') {
              <div class="t-cancel">STATUS: CANCELLED</div>
            }
          </div>
          <div class="t-divider"></div>

          <table class="t-table">
            <thead>
              <tr>
                <th>Item</th>
                <th class="num">Qty</th>
                <th class="num">Amt</th>
              </tr>
            </thead>
            <tbody>
              @for (item of invoice.items; track item.id) {
                <tr>
                  <td>
                    {{ item.productName }}
                    @if (item.discountAmount > 0) {
                      <small>Disc: -{{ item.discountAmount | inr:true }}</small>
                    }
                  </td>
                  <td class="num">
                    {{ item.quantity }}
                    @if ((item.returnedQuantity ?? 0) > 0) {
                      <div style="font-size:10px;color:#b45309">(-{{ item.returnedQuantity }} ret)</div>
                    }
                  </td>
                  <td class="num">{{ item.lineTotal | inr:true }}</td>
                </tr>
              }
            </tbody>
          </table>

          <div class="t-divider"></div>
          <div class="t-totals">
            <div><span>Subtotal</span><span>{{ invoice.subtotal | inr:true }}</span></div>
            @if (invoice.discountAmount > 0) {
              <div><span>Discount</span><span>-{{ invoice.discountAmount | inr:true }}</span></div>
            }
            @if ((invoice.couponDiscountAmount ?? 0) > 0) {
              <div><span>Coupon ({{ invoice.couponCode }})</span><span>-{{ invoice.couponDiscountAmount | inr:true }}</span></div>
            }
            @if ((invoice.loyaltyDiscountAmount ?? 0) > 0) {
              <div><span>Loyalty ({{ invoice.loyaltyPointsRedeemed ?? 0 }} pts)</span><span>-{{ invoice.loyaltyDiscountAmount | inr:true }}</span></div>
            }
            @if (invoice.taxAmount > 0) {
              <div><span>{{ invoice.isInterState ? 'IGST (Inter-State)' : invoice.taxLabel }}</span><span>{{ invoice.taxAmount | inr:true }}</span></div>
            }
            @if ((invoice.roundOffAmount ?? 0) !== 0) {
              <div><span>Round Off</span><span>{{ (invoice.roundOffAmount ?? 0) > 0 ? '+' : '' }}{{ invoice.roundOffAmount | inr:true }}</span></div>
            }
            <div class="t-grand"><span>TOTAL</span><span>{{ invoice.grandTotal | inr:true }}</span></div>
            @if ((invoice.loyaltyPointsEarned ?? 0) > 0) {
              <div><span>Loyalty Earned</span><span>+{{ invoice.loyaltyPointsEarned }} pts</span></div>
            }
            @if ((invoice.returnedAmount ?? 0) > 0) {
              <div><span>Returned</span><span>-{{ invoice.returnedAmount | inr:true }}</span></div>
              <div class="t-grand"><span>NET TOTAL</span><span>{{ (invoice.grandTotal - (invoice.returnedAmount ?? 0)) | inr:true }}</span></div>
            }
          </div>

          <div class="t-divider"></div>
          <div class="t-payments">
            @for (p of invoice.payments; track p.id) {
              <div><span>Paid ({{ p.paymentMethod }})</span><span>{{ p.amount | inr:true }}</span></div>
            }
            @if (invoice.dueAmount > 0) {
              <div class="t-due"><span>BALANCE DUE</span><strong>{{ invoice.dueAmount | inr:true }}</strong></div>
            }
          </div>
          <div class="t-divider"></div>
          <div class="t-center t-foot">
            <div>{{ invoice.invoiceFooterNote }}</div>
            <small>AKNOVA POS</small>
          </div>
        </div>
      } @else {
        <div class="invoice-sheet card">
          <div class="sheet-header">
            <div class="biz-info">
              @if (invoice.businessLogoUrl) {
                <img [src]="invoice.businessLogoUrl" [alt]="invoice.businessName" class="biz-logo" />
              }
              <h2>{{ invoice.businessName }}</h2>
              <p>{{ invoice.businessAddress }}</p>
              <p>Phone: {{ invoice.businessPhone }} • {{ invoice.businessEmail }}</p>
              @if (invoice.isGstInvoice && invoice.businessGstin) {
                <p class="gstin">GSTIN: {{ invoice.businessGstin }}</p>
              }
            </div>

            <div class="inv-meta">
              <span class="inv-type">{{ invoice.isGstInvoice ? 'TAX INVOICE' : 'RETAIL INVOICE' }}</span>
              <div class="inv-no">#{{ invoice.invoiceNumber }}</div>
              <div>Date: {{ invoice.invoiceDate | date:'dd MMM yyyy, h:mm a' }}</div>
              <div>
                Status:
                <span
                  class="badge"
                  [class.badge-success]="invoice.status === 'Paid'"
                  [class.badge-warning]="invoice.status === 'PartiallyPaid'"
                  [class.badge-danger]="invoice.status === 'Cancelled' || invoice.status === 'Credit'">
                  {{ invoice.status }}
                </span>
              </div>
            </div>
          </div>

          <div class="cust-strip">
            <div>
              <small>Billed To</small>
              <strong>{{ invoice.customerName }}</strong>
              @if (invoice.customerPhone) {
                <span>• {{ invoice.customerPhone }}</span>
              }
              @if (invoice.isGstInvoice && invoice.customerGstin) {
                <span>• GSTIN: {{ invoice.customerGstin }}</span>
              }
            </div>
            @if (invoice.status === 'Cancelled' && invoice.cancellationReason) {
              <div class="cancel-note">
                Cancelled: {{ invoice.cancellationReason }}
              </div>
            }
          </div>

          <table class="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Item</th>
                <th class="num">Qty</th>
                <th class="num">Rate</th>
                <th class="num">Discount</th>
                <th class="num">{{ invoice.isInterState ? 'IGST' : invoice.taxLabel }}</th>
                <th class="num">Line Total</th>
              </tr>
            </thead>
            <tbody>
              @for (item of invoice.items; track item.id; let i = $index) {
                <tr>
                  <td>{{ i + 1 }}</td>
                  <td>
                    <strong>{{ item.productName }}</strong>
                    @if (item.hsnSac) {
                      <div class="hsn">HSN/SAC: {{ item.hsnSac }}</div>
                    }
                  </td>
                  <td class="num">
                    {{ item.quantity }}
                    @if ((item.returnedQuantity ?? 0) > 0) {
                      <div class="hsn" style="color:#b45309">Returned: {{ item.returnedQuantity }}</div>
                    }
                  </td>
                  <td class="num">{{ item.unitPrice | inr:true }}</td>
                  <td class="num">{{ item.discountAmount | inr:true }}</td>
                  <td class="num">{{ item.taxAmount | inr:true }} ({{ item.taxRate }}%)</td>
                  <td class="num"><strong>{{ item.lineTotal | inr:true }}</strong></td>
                </tr>
              }
            </tbody>
          </table>

          <div class="sheet-bottom">
            <div class="payments-box">
              <strong>Payments</strong>
              @for (p of invoice.payments; track p.id) {
                <div class="pay-line">
                  <span>{{ p.paymentMethod }}{{ p.referenceNumber ? ' (' + p.referenceNumber + ')' : '' }}</span>
                  <span>{{ p.amount | inr:true }}</span>
                </div>
              }
              @if (invoice.notes) {
                <div class="inv-notes">Notes: {{ invoice.notes }}</div>
              }
            </div>

            <div class="totals-box">
              <div><span>Subtotal</span><span>{{ invoice.subtotal | inr:true }}</span></div>
              <div><span>Discount</span><span>-{{ invoice.discountAmount | inr:true }}</span></div>
              @if ((invoice.couponDiscountAmount ?? 0) > 0) {
                <div class="paid-row" style="color:#047857"><span>Coupon ({{ invoice.couponCode }})</span><span>-{{ invoice.couponDiscountAmount | inr:true }}</span></div>
              }
              @if ((invoice.loyaltyDiscountAmount ?? 0) > 0) {
                <div><span>Loyalty ({{ invoice.loyaltyPointsRedeemed ?? 0 }} pts)</span><span>-{{ invoice.loyaltyDiscountAmount | inr:true }}</span></div>
              }
              <div><span>{{ invoice.isInterState ? 'IGST (Inter-State)' : invoice.taxLabel }}</span><span>{{ invoice.taxAmount | inr:true }}</span></div>
              @if ((invoice.roundOffAmount ?? 0) !== 0) {
                <div class="paid-row"><span>Round Off</span><span>{{ (invoice.roundOffAmount ?? 0) > 0 ? '+' : '' }}{{ invoice.roundOffAmount | inr:true }}</span></div>
              }
              <div class="grand"><span>Grand Total</span><span>{{ invoice.grandTotal | inr:true }}</span></div>
              @if ((invoice.loyaltyPointsEarned ?? 0) > 0) {
                <div class="paid-row" style="color:#047857"><span>Loyalty Earned</span><span>+{{ invoice.loyaltyPointsEarned }} pts</span></div>
              }
              @if ((invoice.returnedAmount ?? 0) > 0) {
                <div class="paid-row" style="color:#b45309"><span>Returned</span><span>-{{ invoice.returnedAmount | inr:true }}</span></div>
                <div class="grand"><span>Net Bill Total</span><span>{{ (invoice.grandTotal - (invoice.returnedAmount ?? 0)) | inr:true }}</span></div>
              }
              @if (invoice.dueAmount > 0) {
                <div class="paid-row"><span>Paid</span><span>{{ invoice.paidAmount | inr:true }}</span></div>
                <div class="due-row"><span>Balance Due</span><strong>{{ invoice.dueAmount | inr:true }}</strong></div>
              }
            </div>
          </div>

          <div class="sheet-footer">
            <span>{{ invoice.invoiceFooterNote }}</span>
            <small>Generated by AKNOVA Billing</small>
          </div>
        </div>
      }
    }
  `,
  styles: [`
    .invoice-sheet {
      padding: 1.75rem;
      background: #ffffff;
    }

    .thermal-sheet {
      width: 302px; /* ~80mm thermal roll width */
      margin-inline: auto;
      padding: 1rem 0.85rem;
      font-family: 'Courier New', Courier, monospace;
      font-size: 12px;
      line-height: 1.4;
      color: #000000;

      .t-center { text-align: center; strong { font-size: 14px; display: block; } }
      .t-divider { border-top: 1px dashed #334155; margin: 0.55rem 0; }
      .t-meta div, .t-totals div, .t-payments div { display: flex; justify-content: space-between; gap: 0.4rem; }
      .t-cancel { color: #b91c1c; font-weight: 700; justify-content: center !important; margin-top: 0.25rem; }
      .t-table {
        width: 100%;
        border-collapse: collapse;
        th, td { padding: 0.25rem 0; vertical-align: top; text-align: left; }
        th { border-bottom: 1px dashed #64748b; }
        small { display: block; font-size: 10px; }
      }
      .t-grand { font-size: 14px; font-weight: 800; padding-top: 0.25rem; }
      .t-due { color: #dc2626; font-weight: 700; margin-top: 0.15rem; }
      .t-foot { margin-top: 0.35rem; small { color: #475569; } }
    }

    .sheet-header {
      display: flex;
      justify-content: space-between;
      gap: 1.5rem;
      flex-wrap: wrap;
      padding-bottom: 1.25rem;
      border-bottom: 1px solid #e2e8f0;
    }

    .biz-logo {
      max-height: 44px;
      margin-bottom: 0.5rem;
    }

    .biz-info {
      h2 { margin: 0 0 0.25rem; color: #1e3a8a; font-size: 1.3rem; }
      p { margin: 0.1rem 0; font-size: 0.86rem; color: #475569; }
      .gstin { font-weight: 600; color: #0f172a; }
    }

    .inv-meta {
      text-align: right;
      font-size: 0.88rem;
      color: #475569;

      .inv-type {
        display: inline-block;
        font-weight: 700;
        font-size: 0.8rem;
        letter-spacing: 0.05em;
        color: #6d28d9;
      }

      .inv-no {
        font-size: 1.15rem;
        font-weight: 800;
        color: #0f172a;
        margin: 0.2rem 0;
      }
    }

    .cust-strip {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      padding: 0.9rem 0;
      font-size: 0.9rem;

      small { display: block; font-size: 0.75rem; color: #64748b; }
      span { margin-left: 0.4rem; color: #475569; }
      .cancel-note { color: #b91c1c; font-weight: 600; font-size: 0.85rem; }
    }

    .num { text-align: right !important; }
    .hsn { font-size: 0.76rem; color: #64748b; }

    .sheet-bottom {
      display: grid;
      grid-template-columns: 1fr 280px;
      gap: 1.5rem;
      margin-top: 1.25rem;

      @media (max-width: 640px) { grid-template-columns: 1fr; }
    }

    .payments-box {
      font-size: 0.88rem;
      color: #475569;

      strong { display: block; color: #0f172a; margin-bottom: 0.4rem; }
      .pay-line { display: flex; justify-content: space-between; max-width: 280px; padding: 0.15rem 0; }
      .inv-notes { margin-top: 0.75rem; font-style: italic; }
    }

    .totals-box {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      font-size: 0.9rem;

      div { display: flex; justify-content: space-between; color: #475569; }

      .grand {
        padding-top: 0.55rem;
        margin-top: 0.25rem;
        border-top: 1px solid #cbd5e1;
        font-size: 1.08rem;
        font-weight: 800;
        color: #1e3a8a;
      }

      .paid-row { color: #059669; font-size: 0.86rem; }
      .due-row { color: #dc2626; font-weight: 700; font-size: 0.94rem; }
    }

    .sheet-footer {
      margin-top: 1.5rem;
      padding-top: 0.9rem;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 0.84rem;
      color: #64748b;
    }

    .thermal-sheet.thermal-58 {
      max-width: 224px;
      font-size: 10.5px;
      padding: 0.65rem 0.5rem;
      margin-inline: auto;
      .t-center strong { font-size: 12px; }
      .t-table th, .t-table td { padding: 2px 1px; font-size: 10px; }
      .t-grand { font-size: 11.5px; }
    }
  `]
})
export class InvoiceSheetComponent {
  @Input() invoice: InvoiceDetail | null = null;
  @Input() thermalMode = false;
  @Input() thermalWidth: '80mm' | '58mm' = '80mm';
}
