import { Component, Input, OnChanges, signal } from '@angular/core';
import QRCode from 'qrcode';
import { InrCurrencyPipe } from '../../pipes/inr-currency.pipe';

export function buildUpiPaymentUri(
  upiId: string,
  payeeName: string,
  amount?: number,
  note?: string
): string {
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: payeeName.trim() || 'Store',
    cu: 'INR'
  });
  if (amount && amount > 0) {
    params.set('am', amount.toFixed(2));
  }
  if (note?.trim()) {
    params.set('tn', note.trim().slice(0, 60));
  }
  return `upi://pay?${params.toString()}`;
}

@Component({
  selector: 'app-upi-qr',
  standalone: true,
  imports: [InrCurrencyPipe],
  template: `
    @if (upiId && dataUrl()) {
      <div class="upi-qr-box" [class.compact]="compact">
        <img [src]="dataUrl()" [alt]="'UPI QR for ' + upiId" />
        <div class="upi-qr-meta">
          <strong>Scan &amp; Pay via UPI</strong>
          <span>{{ upiId }}</span>
          @if (amount > 0) {
            <span class="amt">{{ amount | inr:true }}</span>
          }
        </div>
      </div>
    }
  `,
  styles: [`
    .upi-qr-box {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.55rem 0.7rem;
      border-radius: 10px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;

      img {
        width: 86px;
        height: 86px;
        border-radius: 8px;
        background: #ffffff;
        padding: 3px;
        border: 1px solid #e2e8f0;
        flex-shrink: 0;
      }

      &.compact img {
        width: 68px;
        height: 68px;
      }
    }

    .upi-qr-meta {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.12rem;

      strong { font-size: 0.8rem; color: #0f172a; }
      span { font-size: 0.74rem; color: #475569; word-break: break-all; }
      .amt { font-size: 0.88rem; font-weight: 800; color: #1e3a8a; }
    }
  `]
})
export class UpiQrComponent implements OnChanges {
  @Input() upiId?: string | null;
  @Input() businessName = 'Store';
  @Input() amount = 0;
  @Input() note = '';
  @Input() compact = false;

  readonly dataUrl = signal<string>('');

  async ngOnChanges(): Promise<void> {
    if (!this.upiId?.trim()) {
      this.dataUrl.set('');
      return;
    }

    try {
      const uri = buildUpiPaymentUri(this.upiId, this.businessName, this.amount, this.note);
      const url = await QRCode.toDataURL(uri, {
        width: 220,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' }
      });
      this.dataUrl.set(url);
    } catch {
      this.dataUrl.set('');
    }
  }
}
