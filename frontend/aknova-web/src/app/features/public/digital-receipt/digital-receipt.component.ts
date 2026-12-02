import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LucideAngularModule, Printer, Receipt, AlertCircle } from 'lucide-angular';
import { BillingApiService } from '../../../core/services/billing-api.service';
import { InvoiceDetail } from '../../../core/models/api.models';
import { InvoiceSheetComponent } from '../../../shared/components/invoice-sheet/invoice-sheet.component';
import { UpiQrComponent } from '../../../shared/components/upi-qr/upi-qr.component';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';

@Component({
  selector: 'app-digital-receipt',
  standalone: true,
  imports: [LucideAngularModule, InvoiceSheetComponent, UpiQrComponent, InrCurrencyPipe],
  template: `
    <div class="receipt-page">
      <div class="receipt-container">
        <div class="top-bar no-print">
          <div class="brand-tag">
            <lucide-icon [img]="Receipt" [size]="18" />
            <span>AKNOVA Digital Bill</span>
          </div>
          @if (invoice()) {
            <button type="button" class="btn btn-primary btn-sm" (click)="printBill()">
              <lucide-icon [img]="Printer" [size]="15" />
              <span>Print / Save PDF</span>
            </button>
          }
        </div>

        @if (loading()) {
          <div class="card state-card">Loading digital bill...</div>
        } @else if (notFound()) {
          <div class="card state-card error">
            <lucide-icon [img]="AlertCircle" [size]="28" />
            <h2>Digital Receipt Not Found</h2>
            <p>This bill link may be invalid or expired.</p>
          </div>
        } @else if (invoice()) {
          @if (invoice()!.dueAmount > 0 && invoice()!.businessUpiId) {
            <div class="card pay-due-card no-print">
              <div class="due-info">
                <strong>Balance Due: {{ invoice()!.dueAmount | inr:true }}</strong>
                <small>Scan QR with any UPI app (GPay, PhonePe, Paytm) to settle this bill directly with {{ invoice()!.businessName }}.</small>
              </div>
              <app-upi-qr
                [upiId]="invoice()!.businessUpiId"
                [businessName]="invoice()!.businessName"
                [amount]="invoice()!.dueAmount"
                [note]="'Invoice ' + invoice()!.invoiceNumber"
                [compact]="true" />
            </div>
          }
          <app-invoice-sheet [invoice]="invoice()" [thermalMode]="false" />
        }
      </div>
    </div>
  `,
  styles: [`
    .receipt-page { min-height: 100vh; background: #f1f5f9; padding: 1.25rem; }
    .receipt-container { max-width: 820px; margin-inline: auto; display: flex; flex-direction: column; gap: 1rem; }
    .top-bar { display: flex; justify-content: space-between; align-items: center; }
    .brand-tag { display: inline-flex; align-items: center; gap: 0.45rem; font-weight: 700; color: #1e3a8a; font-size: 0.95rem; }
    .state-card { text-align: center; padding: 2.5rem 1.25rem; color: #475569; &.error { color: #b91c1c; } }
    .pay-due-card { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; border-left: 4px solid #7c3aed; }
    .due-info { flex: 1; min-width: 200px; strong { display: block; font-size: 1.05rem; color: #b91c1c; margin-bottom: 0.25rem; } small { color: #475569; } }
  `]
})
export class DigitalReceiptComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(BillingApiService);

  readonly invoice = signal<InvoiceDetail | null>(null);
  readonly loading = signal(true);
  readonly notFound = signal(false);

  readonly Printer = Printer;
  readonly Receipt = Receipt;
  readonly AlertCircle = AlertCircle;

  ngOnInit(): void {
    const token = this.route.snapshot.paramMap.get('token') || '';
    if (!token) {
      this.loading.set(false);
      this.notFound.set(true);
      return;
    }

    this.api.getPublicReceipt(token).subscribe({
      next: (inv) => {
        this.invoice.set(inv);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.notFound.set(true);
      }
    });
  }

  printBill(): void {
    window.print();
  }
}
