import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, FileSpreadsheet, HardDriveDownload, BarChart3, RefreshCw } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { SalesReport } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, InrCurrencyPipe, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Sales Reports &amp; Data Backup</h1>
        <p>Inspect daily and monthly revenue, profit margin, tax totals, and export CSV/JSON.</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-primary btn-icon" appTooltip="Export Sales Report CSV" (click)="exportCsv()">
          <lucide-icon [img]="FileSpreadsheet" [size]="17" />
        </button>
        @if (isOwner) {
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Download Full JSON Backup" (click)="downloadBackup()">
            <lucide-icon [img]="HardDriveDownload" [size]="17" />
          </button>
        }
      </div>
    </div>

    <div class="card mode-bar">
      <div class="mode-tabs">
        <button type="button" [class.active]="mode() === 'daily'" (click)="switchMode('daily')">Daily Report</button>
        <button type="button" [class.active]="mode() === 'monthly'" (click)="switchMode('monthly')">Monthly Report</button>
      </div>

      @if (mode() === 'daily') {
        <div class="controls">
          <input type="date" class="form-control" [ngModel]="selectedDate()" (ngModelChange)="selectedDate.set($event)" />
          <button type="button" class="btn btn-primary btn-icon" appTooltip="Load Daily Report" (click)="loadReport()">
            <lucide-icon [img]="RefreshCw" [size]="16" />
          </button>
        </div>
      } @else {
        <div class="controls">
          <input type="number" class="form-control year-in" [ngModel]="selectedYear()" (ngModelChange)="selectedYear.set(+$event)" />
          <select class="form-control" [ngModel]="selectedMonth()" (ngModelChange)="selectedMonth.set(+$event)">
            @for (m of months; track m.value) {
              <option [value]="m.value">{{ m.label }}</option>
            }
          </select>
          <button type="button" class="btn btn-primary btn-icon" appTooltip="Load Monthly Report" (click)="loadReport()">
            <lucide-icon [img]="RefreshCw" [size]="16" />
          </button>
        </div>
      }
    </div>

    @if (loading()) {
      <div class="kpi-grid">
        @for (n of [1, 2, 3, 4, 5]; track n) {
          <div class="card kpi">
            <div class="skeleton skeleton-line" style="width: 55%; margin-bottom: 0.65rem"></div>
            <div class="skeleton skeleton-title" style="margin-bottom: 0.45rem"></div>
            <div class="skeleton skeleton-line" style="width: 70%"></div>
          </div>
        }
      </div>
    } @else if (loadError()) {
      <div class="card load-error-card">
        <div>
          <strong>Could not load sales report</strong>
          <small>The server may be waking up. Try reloading in a moment.</small>
        </div>
        <button type="button" class="btn btn-primary btn-sm" (click)="loadReport()">Retry</button>
      </div>
    } @else if (report()) {
      <div class="kpi-grid">
        <div class="card kpi">
          <small>Net Revenue ({{ report()!.periodLabel }})</small>
          <strong>{{ report()!.netRevenue | inr:true }}</strong>
          <span>{{ report()!.paidInvoiceCount }} paid • {{ report()!.cancelledInvoiceCount }} cancelled</span>
        </div>
        <div class="card kpi">
          <small>Gross Sales</small>
          <strong>{{ report()!.grossSales | inr:true }}</strong>
          <span>Before discounts &amp; tax</span>
        </div>
        <div class="card kpi">
          <small>Discounts Given</small>
          <strong>{{ report()!.totalDiscounts | inr:true }}</strong>
          <span>Line &amp; invoice discounts</span>
        </div>
        <div class="card kpi">
          <small>Tax Collected</small>
          <strong>{{ report()!.totalTax | inr:true }}</strong>
          <span>Configured invoice tax</span>
        </div>
        <div class="card kpi profit-kpi">
          <small>Est. Gross Profit</small>
          <strong>{{ report()!.estimatedProfit | inr:true }}</strong>
          <span>COGS: {{ report()!.costOfGoodsSold | inr:true }}</span>
        </div>
      </div>

      <div class="report-grid">
        <div class="card">
          <h2><lucide-icon [img]="BarChart3" [size]="18" /> Payment Methods</h2>
          @if (report()!.paymentBreakdown.length === 0) {
            <p class="empty">No paid invoices in this period.</p>
          } @else {
            <div class="table-wrapper">
              <table class="data-table">
                <thead><tr><th>Method</th><th>Transactions</th><th>Total</th></tr></thead>
                <tbody>
                  @for (p of report()!.paymentBreakdown; track p.paymentMethod) {
                    <tr>
                      <td><strong>{{ p.paymentMethod }}</strong></td>
                      <td>{{ p.count }}</td>
                      <td><strong>{{ p.amount | inr:true }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

        <div class="card">
          <h2>Top-Selling Products</h2>
          @if (report()!.topProducts.length === 0) {
            <p class="empty">No product sales in this period.</p>
          } @else {
            <div class="table-wrapper">
              <table class="data-table">
                <thead><tr><th>Product</th><th>Qty Sold</th><th>Revenue</th></tr></thead>
                <tbody>
                  @for (item of report()!.topProducts; track item.productId) {
                    <tr>
                      <td><strong>{{ item.productName }}</strong></td>
                      <td>{{ item.quantitySold }}</td>
                      <td><strong>{{ item.revenue | inr:true }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .head-actions { display: flex; gap: 0.55rem; flex-wrap: wrap; }
    .mode-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; }
    .mode-tabs { display: flex; gap: 0.4rem; flex-wrap: wrap; button { padding: 0.45rem 0.9rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; cursor: pointer; &.active { background: #1e3a8a; border-color: #1e3a8a; color: #fff; } } }
    .controls { display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; max-width: 100%; }
    .year-in { width: 96px; min-width: 80px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1.25rem; @media (max-width: 1200px) { grid-template-columns: repeat(3, minmax(0, 1fr)); } @media (max-width: 768px) { grid-template-columns: repeat(2, minmax(0, 1fr)); } @media (max-width: 480px) { grid-template-columns: 1fr; } }
    .profit-kpi strong { color: #059669; }
    .kpi { small { display: block; font-size: 0.8rem; color: #64748b; margin-bottom: 0.35rem; } strong { display: block; font-size: 1.45rem; color: #0f172a; margin-bottom: 0.2rem; } span { font-size: 0.78rem; color: #64748b; } }
    .report-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1.25rem; @media (max-width: 900px) { grid-template-columns: 1fr; } h2 { display: flex; align-items: center; gap: 0.5rem; margin: 0 0 1rem; font-size: 1.05rem; } }
    .empty { color: #64748b; font-size: 0.9rem; }
  `]
})
export class ReportsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);

  readonly mode = signal<'daily' | 'monthly'>('daily');
  readonly selectedDate = signal(new Date().toISOString().slice(0, 10));
  readonly selectedYear = signal(new Date().getFullYear());
  readonly selectedMonth = signal(new Date().getMonth() + 1);
  readonly report = signal<SalesReport | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);

  readonly FileSpreadsheet = FileSpreadsheet;
  readonly HardDriveDownload = HardDriveDownload;
  readonly BarChart3 = BarChart3;
  readonly RefreshCw = RefreshCw;

  readonly months = [
    { value: 1, label: 'January' }, { value: 2, label: 'February' }, { value: 3, label: 'March' },
    { value: 4, label: 'April' }, { value: 5, label: 'May' }, { value: 6, label: 'June' },
    { value: 7, label: 'July' }, { value: 8, label: 'August' }, { value: 9, label: 'September' },
    { value: 10, label: 'October' }, { value: 11, label: 'November' }, { value: 12, label: 'December' }
  ];

  get isOwner(): boolean {
    return this.auth.hasAnyRole(['BusinessOwner']);
  }

  ngOnInit(): void {
    this.loadReport();
  }

  switchMode(next: 'daily' | 'monthly'): void {
    this.mode.set(next);
    this.loadReport();
  }

  loadReport(): void {
    this.loading.set(true);
    this.loadError.set(false);
    const req$ =
      this.mode() === 'daily'
        ? this.api.getDailyReport(this.selectedDate())
        : this.api.getMonthlyReport(this.selectedYear(), this.selectedMonth());

    req$.subscribe({
      next: (res) => {
        this.report.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  exportCsv(): void {
    const req$ =
      this.mode() === 'daily'
        ? this.api.exportSalesCsv(this.selectedDate())
        : this.api.exportSalesCsv(undefined, this.selectedYear(), this.selectedMonth());

    req$.subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        this.mode() === 'daily'
          ? `aknova-sales-${this.selectedDate()}.csv`
          : `aknova-sales-${this.selectedYear()}-${this.selectedMonth()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  downloadBackup(): void {
    this.api.downloadBackup().subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aknova-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}

