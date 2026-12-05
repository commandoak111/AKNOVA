import { ChangeDetectionStrategy, Component, input, output, signal, inject } from '@angular/core';
import { LucideAngularModule, Printer, FileDown, MessageCircle, Cpu } from 'lucide-angular';
import { InvoiceDetail } from '../../../core/models/api.models';
import { BillingApiService } from '../../../core/services/billing-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { downloadBlob } from '../../../core/utils/download-blob';
import { buildWhatsAppInvoiceUrl } from '../../../core/utils/whatsapp-share';
import { isWebSerialSupported, printEscPosReceipt } from '../../../core/utils/escpos-printer';
import { ModalComponent } from '../modal/modal.component';
import { InvoiceSheetComponent } from '../invoice-sheet/invoice-sheet.component';
import { TooltipDirective } from '../../directives/tooltip.directive';

@Component({
  selector: 'app-invoice-preview-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalComponent, InvoiceSheetComponent, TooltipDirective],
  template: `
    <app-modal
      [open]="open()"
      [title]="invoice() ? 'Invoice ' + invoice()!.invoiceNumber : 'Invoice Preview'"
      [subtitle]="invoice() ? invoice()!.customerName + ' • ' + invoice()!.status : ''"
      maxWidth="780px"
      (closed)="closed.emit()">
      @if (invoice(); as inv) {
        <div class="preview-toolbar no-print">
          <div class="mode-switch" role="group" aria-label="Invoice Print Format">
            <button type="button" class="mode-btn" [class.active]="!thermalMode()" (click)="thermalMode.set(false)">
              A4 / PDF Sheet
            </button>
            <button type="button" class="mode-btn" [class.active]="thermalMode()" (click)="thermalMode.set(true)">
              80mm Thermal
            </button>
          </div>
          <div class="action-btns">
            <button type="button" class="btn btn-primary btn-sm" (click)="printSheet()">
              <lucide-icon [img]="Printer" [size]="15" />
              <span>Print</span>
            </button>
            <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="ESC/POS Thermal USB Print" (click)="printEscPos()">
              <lucide-icon [img]="Cpu" [size]="15" />
            </button>
            <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Download PDF" (click)="downloadPdf()">
              <lucide-icon [img]="FileDown" [size]="15" />
            </button>
            <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Share on WhatsApp" (click)="shareWhatsApp()">
              <lucide-icon [img]="MessageCircle" [size]="15" />
            </button>
          </div>
        </div>
        <ng-content select="[preview-extra]" />
        <app-invoice-sheet [invoice]="inv" [thermalMode]="thermalMode()" />
      }
    </app-modal>
  `,
  styles: [`
    .preview-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-bottom: 0.9rem;
    }
    .mode-switch {
      display: inline-flex;
      padding: 3px;
      background: #e2e8f0;
      border-radius: 9px;
      gap: 3px;
    }
    .mode-btn {
      border: none;
      background: transparent;
      padding: 0.35rem 0.75rem;
      border-radius: 7px;
      font-size: 0.8rem;
      font-weight: 600;
      color: #475569;
      cursor: pointer;

      &.active {
        background: #ffffff;
        color: #1e3a8a;
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1);
      }
    }
    .action-btns {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      flex-wrap: wrap;
    }
  `]
})
export class InvoicePreviewModalComponent {
  private readonly api = inject(BillingApiService);
  private readonly toast = inject(ToastService);

  readonly open = input.required<boolean>();
  readonly invoice = input<InvoiceDetail | null>(null);
  readonly closed = output<void>();

  readonly thermalMode = signal(false);

  readonly Printer = Printer;
  readonly FileDown = FileDown;
  readonly MessageCircle = MessageCircle;
  readonly Cpu = Cpu;

  printSheet(): void {
    window.print();
  }

  async printEscPos(): Promise<void> {
    const inv = this.invoice();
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

  downloadPdf(): void {
    const inv = this.invoice();
    if (!inv) return;
    this.api.downloadInvoicePdf(inv.id).subscribe({
      next: (blob) => downloadBlob(blob, `${inv.invoiceNumber}.pdf`),
      error: () => this.toast.error('PDF failed', 'Could not download invoice PDF.')
    });
  }

  shareWhatsApp(): void {
    const inv = this.invoice();
    if (!inv) return;
    window.open(buildWhatsAppInvoiceUrl(inv), '_blank', 'noopener');
  }
}
