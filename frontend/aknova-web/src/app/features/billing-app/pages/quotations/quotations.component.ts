import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LucideAngularModule, Plus, ArrowRightLeft, MessageCircle, ShoppingCart, Ban, X, FileDown } from 'lucide-angular';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { extractApiError } from '../../../../core/utils/api-error';
import { normalizeWhatsAppPhone } from '../../../../core/utils/whatsapp-share';
import { downloadBlob } from '../../../../core/utils/download-blob';
import { Customer, Product, Quotation } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

interface QuoteDraftLine {
  productId: string;
  quantity: number;
  discountAmount: number;
}

@Component({
  selector: 'app-quotations',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Quotations &amp; Estimates</h1>
        <p>Create price quotes without touching stock, share on WhatsApp, and convert to POS bills in 1 click.</p>
      </div>
      @if (canEdit) {
        <button type="button" class="btn btn-primary" (click)="openCreate()">
          <lucide-icon [img]="Plus" [size]="16" />
          <span>New Quotation</span>
        </button>
      }
    </div>

    @if (loadError()) {
      <div class="card load-error-card" style="margin-bottom: 1rem;">
        <div>
          <strong>Could not load quotations</strong>
          <small>The server took too long or returned an error. Please retry.</small>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
      </div>
    }

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Quote #</th>
            <th>Date</th>
            <th>Valid Until</th>
            <th>Customer</th>
            <th>Status</th>
            <th class="num">Total</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (i of [1, 2, 3, 4]; track i) {
              <tr><td colspan="7"><span class="skeleton skeleton-line"></span></td></tr>
            }
          } @else {
          @for (q of quotations(); track q.id) {
            <tr>
              <td><strong>{{ q.quotationNumber }}</strong></td>
              <td>{{ q.quotationDate | date:'dd MMM yyyy' }}</td>
              <td>{{ q.validUntil }}</td>
              <td>{{ q.customerName }}</td>
              <td>
                <span class="badge"
                  [class.badge-navy]="q.status === 'Open'"
                  [class.badge-success]="q.status === 'Converted'"
                  [class.badge-danger]="q.status === 'Cancelled'">
                  {{ q.status }}
                </span>
              </td>
              <td class="num"><strong>{{ q.grandTotal | inr:true }}</strong></td>
              <td>
                <div class="row-actions">
                  <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Download Quotation PDF" (click)="downloadPdf(q)">
                    <lucide-icon [img]="FileDown" [size]="14" />
                  </button>
                  <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Share Estimate on WhatsApp" (click)="shareQuote(q)">
                    <lucide-icon [img]="MessageCircle" [size]="14" />
                  </button>
                  @if (q.status === 'Open' && canEdit) {
                    <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Load into POS Cart" (click)="loadInPos(q)">
                      <lucide-icon [img]="ShoppingCart" [size]="14" />
                    </button>
                    <button type="button" class="btn btn-accent btn-icon-sm" appTooltip="Convert Directly to Paid Invoice" (click)="convertDirectly(q)">
                      <lucide-icon [img]="ArrowRightLeft" [size]="14" />
                    </button>
                    <button type="button" class="btn btn-danger btn-icon-sm" appTooltip="Cancel Quotation" (click)="cancelQuote(q.id)">
                      <lucide-icon [img]="Ban" [size]="14" />
                    </button>
                  }
                </div>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty-row">No quotations created yet.</td></tr>
          }
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="modalOpen()" title="New Customer Quotation" subtitle="Prices & taxes match POS billing without deducting inventory." maxWidth="700px" (closed)="modalOpen.set(false)">
      <div class="form-box">
        <div class="grid-3">
          <div class="form-group">
            <label>Customer</label>
            <select class="form-control" [ngModel]="customerId()" (ngModelChange)="customerId.set($event)">
              <option value="">Walk-in Customer</option>
              @for (c of customers(); track c.id) {
                <option [value]="c.id">{{ c.name }}</option>
              }
            </select>
          </div>
          <div class="form-group">
            <label>Validity (Days)</label>
            <input type="number" min="1" max="365" class="form-control" [ngModel]="validDays()" (ngModelChange)="validDays.set(+$event || 15)" />
          </div>
          <div class="form-group">
            <label>Extra Discount (₹)</label>
            <input type="number" min="0" class="form-control" [ngModel]="extraDiscount()" (ngModelChange)="extraDiscount.set(+$event || 0)" />
          </div>
        </div>

        <div class="lines-box">
          @for (line of draftLines(); track $index; let i = $index) {
            <div class="line-row">
              <div class="field-col">
                <label class="line-lbl">Product *</label>
                <select class="form-control" [ngModel]="line.productId" (ngModelChange)="updateLine(i, 'productId', $event)">
                  <option value="">Select product...</option>
                  @for (p of products(); track p.id) {
                    <option [value]="p.id">{{ p.name }} — ₹{{ p.sellingPrice }}</option>
                  }
                </select>
              </div>
              <div class="field-col">
                <label class="line-lbl">Qty *</label>
                <input type="number" min="0.01" step="1" class="form-control" [ngModel]="line.quantity" (ngModelChange)="updateLine(i, 'quantity', +$event || 0)" />
              </div>
              <div class="field-col">
                <label class="line-lbl">Discount (₹)</label>
                <input type="number" min="0" class="form-control" [ngModel]="line.discountAmount" (ngModelChange)="updateLine(i, 'discountAmount', +$event || 0)" />
              </div>
              @if (draftLines().length > 1) {
                <button type="button" class="btn btn-outline btn-icon-sm" (click)="removeLine(i)"><lucide-icon [img]="X" [size]="14" /></button>
              }
            </div>
          }
          <button type="button" class="btn btn-outline btn-sm" (click)="addLine()">+ Add Item</button>
        </div>
      </div>
      <ng-container modal-footer>
        <strong style="margin-right:auto">Subtotal Estimate: {{ draftEstimate() | inr:true }}</strong>
        <button type="button" class="btn btn-outline" (click)="modalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="saveQuote()">
          {{ saving() ? 'Creating...' : 'Create Quotation' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.1rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .row-actions { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .form-box { display: flex; flex-direction: column; gap: 0.85rem; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .lines-box { display: flex; flex-direction: column; gap: 0.65rem; background: #f8fafc; padding: 0.8rem; border-radius: 10px; border: 1px solid #e2e8f0; }
    .line-row { display: grid; grid-template-columns: 2fr 92px 104px auto; gap: 0.5rem; align-items: end; @media (max-width: 600px) { grid-template-columns: 1fr 1fr; } }
    .field-col { display: flex; flex-direction: column; gap: 0.22rem; min-width: 0; }
    .line-lbl { font-size: 0.72rem; font-weight: 700; color: #475569; margin: 0; }
    .quote-foot { display: flex; justify-content: space-between; align-items: center; padding-top: 0.4rem; }
  `]
})
export class QuotationsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  get canEdit(): boolean {
    return this.auth.hasPermission('pos.edit');
  }

  readonly quotations = signal<Quotation[]>([]);
  readonly products = signal<Product[]>([]);
  readonly customers = signal<Customer[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly modalOpen = signal(false);
  readonly saving = signal(false);

  readonly customerId = signal('');
  readonly validDays = signal(15);
  readonly extraDiscount = signal(0);
  readonly draftLines = signal<QuoteDraftLine[]>([{ productId: '', quantity: 1, discountAmount: 0 }]);

  readonly Plus = Plus;
  readonly ArrowRightLeft = ArrowRightLeft;
  readonly MessageCircle = MessageCircle;
  readonly ShoppingCart = ShoppingCart;
  readonly Ban = Ban;
  readonly X = X;
  readonly FileDown = FileDown;

  readonly draftEstimate = computed(() => {
    const map = new Map(this.products().map((p) => [p.id, p]));
    const sum = this.draftLines().reduce((acc, l) => {
      const p = map.get(l.productId);
      if (!p) return acc;
      return acc + Math.max(0, l.quantity * p.sellingPrice - l.discountAmount);
    }, 0);
    return Math.max(0, sum - this.extraDiscount());
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    forkJoin({
      quotations: this.api.getQuotations(),
      products: this.api.getProducts(),
      customers: this.api.getCustomers()
    }).subscribe({
      next: ({ quotations, products, customers }) => {
        this.quotations.set(quotations);
        this.products.set(products.filter((p) => p.isActive));
        this.customers.set(customers);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openCreate(): void {
    this.customerId.set('');
    this.validDays.set(15);
    this.extraDiscount.set(0);
    this.draftLines.set([{ productId: '', quantity: 1, discountAmount: 0 }]);
    this.modalOpen.set(true);
  }

  updateLine<K extends keyof QuoteDraftLine>(idx: number, key: K, val: QuoteDraftLine[K]): void {
    this.draftLines.update((list) => list.map((l, i) => (i === idx ? { ...l, [key]: val } : l)));
  }

  addLine(): void {
    this.draftLines.update((list) => [...list, { productId: '', quantity: 1, discountAmount: 0 }]);
  }

  removeLine(idx: number): void {
    this.draftLines.update((list) => list.filter((_, i) => i !== idx));
  }

  saveQuote(): void {
    const valid = this.draftLines().filter((l) => l.productId && l.quantity > 0);
    if (valid.length === 0) {
      this.toast.error('Items required', 'Add at least one item to the quotation.');
      return;
    }
    this.saving.set(true);
    this.api.createQuotation({
      customerId: this.customerId() || null,
      validDays: this.validDays(),
      discountAmount: this.extraDiscount(),
      items: valid
    }).subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success('Quotation created');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Create failed', extractApiError(err, 'Could not create quotation.'));
      }
    });
  }

  loadInPos(q: Quotation): void {
    this.router.navigate(['/app/pos'], { queryParams: { quotationId: q.id } });
  }

  convertDirectly(q: Quotation): void {
    this.api.convertQuotationToInvoice(q.id).subscribe({
      next: (inv) => {
        this.toast.success('Converted to Invoice', `#${inv.invoiceNumber}`);
        this.load();
      },
      error: (err) => this.toast.error('Conversion failed', extractApiError(err, 'Could not convert quotation.'))
    });
  }

  cancelQuote(id: string): void {
    this.api.cancelQuotation(id).subscribe({
      next: () => {
        this.toast.info('Quotation cancelled');
        this.load();
      },
      error: () => this.toast.error('Action failed', 'Could not cancel quotation.')
    });
  }

  shareQuote(q: Quotation): void {
    const lines = [
      `*Quotation ${q.quotationNumber}* (Valid until ${q.validUntil})`,
      `Customer: ${q.customerName}`,
      ...q.items.map((i) => `• ${i.productName} × ${i.quantity} = ₹${i.lineTotal.toFixed(2)}`),
      `*Estimated Total: ₹${q.grandTotal.toFixed(2)}*`
    ];
    const phone = normalizeWhatsAppPhone(q.customerPhone);
    const text = encodeURIComponent(lines.join('\n'));
    window.open(phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`, '_blank', 'noopener');
  }

  downloadPdf(q: Quotation): void {
    this.api.downloadQuotationPdf(q.id).subscribe({
      next: (blob) => downloadBlob(blob, `${q.quotationNumber}.pdf`),
      error: () => this.toast.error('PDF failed', 'Could not download quotation PDF.')
    });
  }
}
