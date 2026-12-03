import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, LockKeyhole, Printer, RefreshCw, FileDown } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { downloadBlob } from '../../../../core/utils/download-blob';
import { extractApiError } from '../../../../core/utils/api-error';
import { CurrentShiftSummary, ShiftClose } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-shifts',
  standalone: true,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Cash Register &amp; Shift Close (Z-Report)</h1>
        <p>Verify expected cash drawer vs physical count, track UPI/Card tenders, and close shifts with variance logging.</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-outline btn-icon" appTooltip="Refresh Live Drawer Totals" (click)="load()">
          <lucide-icon [img]="RefreshCw" [size]="16" />
        </button>
        <button type="button" class="btn btn-outline btn-icon" appTooltip="Print Z-Report Summary" (click)="printReport()">
          <lucide-icon [img]="Printer" [size]="16" />
        </button>
      </div>
    </div>

    @if (summary()) {
      <div class="shift-grid">
        <div class="card">
          <h2>Current Shift Breakdown (Since {{ summary()!.periodStartUtc | date:'dd MMM, h:mm a' }})</h2>
          <div class="drawer-rows">
            <div><span>Direct Cash POS Sales</span><strong>{{ summary()!.cashSales | inr:true }}</strong></div>
            <div><span>Credit Due Collected (Cash)</span><strong>{{ summary()!.creditCollectedCash | inr:true }}</strong></div>
            <div><span>UPI Collected</span><strong>{{ summary()!.upiSales | inr:true }}</strong></div>
            <div><span>Card Collected</span><strong>{{ summary()!.cardSales | inr:true }}</strong></div>
            <div class="out"><span>Cash Refunds / Returns</span><strong>-{{ summary()!.cashRefunds | inr:true }}</strong></div>
            <div class="out"><span>Cash Expenses Paid Out</span><strong>-{{ summary()!.cashExpenses | inr:true }}</strong></div>
            <div class="net"><span>Net Shift Cash Delta</span><strong>{{ summary()!.netExpectedCashBeforeFloat | inr:true }}</strong></div>
          </div>
        </div>

        @if (canEdit) {
          <div class="card">
            <h2>Close Counter Shift</h2>
            <div class="close-form">
              <div class="form-group">
                <label>Opening Drawer Float (₹)</label>
                <input type="number" min="0" step="0.01" class="form-control" [ngModel]="openingFloat()" (ngModelChange)="openingFloat.set(+$event || 0)" />
              </div>
              <div class="expected-banner">
                <span>Expected Cash in Drawer:</span>
                <strong>{{ expectedDrawerCash() | inr:true }}</strong>
              </div>
              <div class="form-group">
                <label>Actual Physical Counted Cash (₹) *</label>
                <input type="number" min="0" step="0.01" class="form-control" [ngModel]="countedCash()" (ngModelChange)="countedCash.set(+$event || 0)" />
              </div>
              <div class="variance-banner" [class.short]="variance() < -0.5" [class.over]="variance() > 0.5">
                <span>Drawer Variance:</span>
                <strong>{{ variance() >= 0 ? '+' : '' }}{{ variance() | inr:true }}</strong>
              </div>
              <div class="form-group">
                <label>Handover Notes (Optional)</label>
                <input type="text" class="form-control" placeholder="e.g. Evening shift closed by manager" [ngModel]="notes()" (ngModelChange)="notes.set($event)" />
              </div>
              <button type="button" class="btn btn-primary" [disabled]="closing()" (click)="closeShift()">
                <lucide-icon [img]="LockKeyhole" [size]="16" />
                <span>{{ closing() ? 'Closing Shift...' : 'Close Shift & Save Z-Report' }}</span>
              </button>
            </div>
          </div>
        }
      </div>
    }

    <div class="card">
      <h2>Shift Close History</h2>
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Closed At</th>
              <th>Closed By</th>
              <th class="num">Opening</th>
              <th class="num">Cash Sales</th>
              <th class="num">Expected</th>
              <th class="num">Counted</th>
              <th class="num">Variance</th>
              <th>PDF</th>
            </tr>
          </thead>
          <tbody>
            @for (h of history(); track h.id) {
              <tr>
                <td>{{ h.closedAt | date:'dd MMM yyyy, h:mm a' }}</td>
                <td>{{ h.closedByName }}</td>
                <td class="num">{{ h.openingFloat | inr:true }}</td>
                <td class="num">{{ (h.cashSales + h.creditCollectedCash) | inr:true }}</td>
                <td class="num">{{ h.expectedCash | inr:true }}</td>
                <td class="num"><strong>{{ h.countedCash | inr:true }}</strong></td>
                <td class="num">
                  <span class="badge" [class.badge-success]="h.variance === 0" [class.badge-danger]="h.variance !== 0">
                    {{ h.variance | inr:true }}
                  </span>
                </td>
                <td>
                  <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Download Z-Report PDF" (click)="downloadPdf(h)">
                    <lucide-icon [img]="FileDown" [size]="14" />
                  </button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="8" class="empty-row">No shift closings recorded yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.15rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .head-actions { display: flex; gap: 0.5rem; }
    .shift-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1.2rem; margin-bottom: 1.25rem; @media (max-width: 900px) { grid-template-columns: 1fr; } h2 { margin: 0 0 0.9rem; font-size: 1.02rem; } }
    .drawer-rows { display: flex; flex-direction: column; gap: 0.55rem; font-size: 0.9rem; > div { display: flex; justify-content: space-between; color: #334155; } .out strong { color: #dc2626; } .net { padding-top: 0.55rem; border-top: 1px dashed #cbd5e1; font-size: 1rem; color: #1e3a8a; } }
    .close-form { display: flex; flex-direction: column; gap: 0.75rem; }
    .expected-banner, .variance-banner { display: flex; justify-content: space-between; padding: 0.6rem 0.85rem; border-radius: 8px; background: #eff6ff; color: #1e3a8a; font-size: 0.9rem; }
    .variance-banner { background: #ecfdf5; color: #047857; &.short { background: #fef2f2; color: #b91c1c; } &.over { background: #fffbeb; color: #b45309; } }
    .empty-row { text-align: center; padding: 1.5rem; color: #64748b; }
  `]
})
export class ShiftsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  get canEdit(): boolean {
    return this.auth.hasPermission('register.edit');
  }

  readonly summary = signal<CurrentShiftSummary | null>(null);
  readonly history = signal<ShiftClose[]>([]);
  readonly openingFloat = signal(0);
  readonly countedCash = signal(0);
  readonly notes = signal('');
  readonly closing = signal(false);

  readonly LockKeyhole = LockKeyhole;
  readonly Printer = Printer;
  readonly RefreshCw = RefreshCw;
  readonly FileDown = FileDown;

  readonly expectedDrawerCash = computed(() =>
    Number((this.openingFloat() + (this.summary()?.netExpectedCashBeforeFloat ?? 0)).toFixed(2))
  );

  readonly variance = computed(() =>
    Number((this.countedCash() - this.expectedDrawerCash()).toFixed(2))
  );

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.getCurrentShiftSummary().subscribe((s) => {
      this.summary.set(s);
      if (s.lastCountedCash != null && this.openingFloat() === 0) {
        this.openingFloat.set(s.lastCountedCash);
      }
      this.countedCash.set(Math.max(0, Number((this.openingFloat() + s.netExpectedCashBeforeFloat).toFixed(2))));
    });
    this.api.getShiftHistory().subscribe((h) => this.history.set(h));
  }

  closeShift(): void {
    if (this.closing()) return;
    this.closing.set(true);
    this.api.closeShift({
      openingFloat: this.openingFloat(),
      countedCash: this.countedCash(),
      notes: this.notes().trim() || undefined
    }).subscribe({
      next: () => {
        this.closing.set(false);
        this.notes.set('');
        this.toast.success('Shift Closed', 'Z-Report snapshot saved cleanly.');
        this.load();
      },
      error: (err) => {
        this.closing.set(false);
        this.toast.error('Close failed', extractApiError(err, 'Could not close shift.'));
      }
    });
  }

  printReport(): void {
    window.print();
  }

  downloadPdf(shift: ShiftClose): void {
    this.api.downloadShiftPdf(shift.id).subscribe({
      next: (blob) => downloadBlob(blob, `shift-zreport-${shift.id.slice(0, 8)}.pdf`),
      error: () => this.toast.error('PDF failed', 'Could not download Z-Report PDF.')
    });
  }
}
