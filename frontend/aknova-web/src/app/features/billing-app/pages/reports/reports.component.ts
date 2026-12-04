import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, FileSpreadsheet, HardDriveDownload, BarChart3, RefreshCw, Receipt, TrendingUp, Building2, FileCheck } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ToastService } from '../../../../core/services/toast.service';
import { SalesReport } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';
import { toLocalDateInputValue } from '../../../../core/utils/date-input';
import { downloadBlob } from '../../../../core/utils/download-blob';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Sales Reports &amp; GST Summary</h1>
        <p>Inspect net revenue after returns, GST slab split (CGST/SGST/IGST), payment mix, and CA exports.</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-primary btn-icon" appTooltip="Export Sales Report CSV" (click)="exportCsv()">
          <lucide-icon [img]="FileSpreadsheet" [size]="17" />
        </button>
        <button type="button" class="btn btn-outline btn-icon" appTooltip="Export CA-Ready GST HSN CSV" (click)="exportGstCsv()">
          <lucide-icon [img]="Receipt" [size]="17" />
        </button>
        <button type="button" class="btn btn-outline btn-icon" appTooltip="Export B2B GSTIN Invoices CSV" (click)="exportB2BCsv()">
          <lucide-icon [img]="Building2" [size]="17" />
        </button>
        <button type="button" class="btn btn-outline btn-icon" appTooltip="Export Purchase ITC Register CSV" (click)="exportPurchaseItcCsv()">
          <lucide-icon [img]="FileCheck" [size]="17" />
        </button>
        <button type="button" class="btn btn-outline btn-sm" appTooltip="Download GST Portal GSTR-1 JSON" (click)="exportGstr1Json()">
          GSTR-1 JSON
        </button>
        <button type="button" class="btn btn-outline btn-sm" appTooltip="Download Tally Prime XML Sales Vouchers" (click)="exportTallyXml()">
          Tally XML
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
        <button type="button" [class.active]="mode() === 'range'" (click)="switchMode('range')">Custom Range</button>
      </div>

      <div style="display:flex;gap:0.65rem;align-items:center;flex-wrap:wrap">
        @if (auth.hasFeature('branches') && branchCtx.branches().length > 0) {
          <label class="inline-ctrl">
            <span>Branch</span>
            <select
              class="form-control"
              [disabled]="branchCtx.isBranchLocked()"
              [ngModel]="branchFilter()"
              (ngModelChange)="branchFilter.set($event); loadReport()">
              @if (!branchCtx.isBranchLocked()) {
                <option value="">All Branches</option>
              }
              @for (b of branchCtx.branches(); track b.id) {
                <option [value]="b.id">{{ b.name }} ({{ b.code }})</option>
              }
            </select>
          </label>
        }
        @if (mode() === 'daily') {
        <div class="controls">
          <label class="inline-ctrl"><span>Date</span><input type="date" class="form-control" [ngModel]="selectedDate()" (ngModelChange)="selectedDate.set($event)" /></label>
          <button type="button" class="btn btn-primary btn-icon" appTooltip="Load Daily Report" (click)="loadReport()">
            <lucide-icon [img]="RefreshCw" [size]="16" />
          </button>
        </div>
      } @else if (mode() === 'monthly') {
        <div class="controls">
          <label class="inline-ctrl"><span>Year</span><input type="number" class="form-control year-in" [ngModel]="selectedYear()" (ngModelChange)="selectedYear.set(+$event)" /></label>
          <label class="inline-ctrl"><span>Month</span><select class="form-control" [ngModel]="selectedMonth()" (ngModelChange)="selectedMonth.set(+$event)">
            @for (m of months; track m.value) {
              <option [value]="m.value">{{ m.label }}</option>
            }
          </select></label>
          <button type="button" class="btn btn-primary btn-icon" appTooltip="Load Monthly Report" (click)="loadReport()">
            <lucide-icon [img]="RefreshCw" [size]="16" />
          </button>
        </div>
      } @else {
        <div class="controls">
          <label class="inline-ctrl"><span>From</span><input type="date" class="form-control" [ngModel]="rangeFrom()" (ngModelChange)="rangeFrom.set($event)" /></label>
          <label class="inline-ctrl"><span>To</span><input type="date" class="form-control" [ngModel]="rangeTo()" (ngModelChange)="rangeTo.set($event)" /></label>
          <button type="button" class="btn btn-primary btn-icon" appTooltip="Load Range Report" (click)="loadReport()">
            <lucide-icon [img]="RefreshCw" [size]="16" />
          </button>
        </div>
      }
      </div>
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

      <div class="kpi-grid pnl-grid">
        <div class="card kpi">
          <small>Purchase GST (ITC)</small>
          <strong>{{ (report()!.inputTaxCredit ?? 0) | inr:true }}</strong>
          <span>Input tax credit from supplier bills</span>
        </div>
        <div class="card kpi">
          <small>Net GST Payable</small>
          <strong>{{ (report()!.netGstPayable ?? report()!.totalTax) | inr:true }}</strong>
          <span>Output GST − Input Tax Credit</span>
        </div>
        <div class="card kpi">
          <small>Store Expenses</small>
          <strong>{{ (report()!.totalExpenses ?? 0) | inr:true }}</strong>
          <span>Cash Expenses: {{ (report()!.cashExpenses ?? 0) | inr:true }}</span>
        </div>
        <div class="card kpi profit-kpi">
          <small>Net Profit (After Expenses)</small>
          <strong>{{ (report()!.netProfitAfterExpenses ?? report()!.estimatedProfit) | inr:true }}</strong>
          <span>Gross Profit − Store Expenses</span>
        </div>
      </div>

      <div class="report-grid">
        <div class="card">
          <h2><lucide-icon [img]="TrendingUp" [size]="18" /> Daily Revenue Trend</h2>
          @if (chartBars().length === 0) {
            <p class="empty">No paid revenue in this period.</p>
          } @else {
            <div class="bar-chart">
              @for (b of chartBars(); track b.date) {
                <div class="bar-col" [appTooltip]="b.date + ': ₹' + b.totalSales.toFixed(0) + ' (' + b.invoiceCount + ' bills)'">
                  <div class="bar-val">₹{{ b.compactValue }}</div>
                  <div class="bar-track">
                    <div class="bar-fill" [style.height.%]="b.heightPct"></div>
                  </div>
                  <div class="bar-lbl">{{ b.date | date:'dd MMM' }}</div>
                </div>
              }
            </div>
          }
        </div>

        <div class="card">
          <h2><lucide-icon [img]="BarChart3" [size]="18" /> Payment Methods Mix</h2>
          @if (paymentMix().length === 0) {
            <p class="empty">No paid invoices in this period.</p>
          } @else {
            <div class="mix-bars">
              @for (p of paymentMix(); track p.paymentMethod) {
                <div class="mix-row">
                  <div class="mix-head">
                    <strong>{{ p.paymentMethod }} <small>({{ p.count }} txns)</small></strong>
                    <span>{{ p.amount | inr:true }} ({{ p.pct }}%)</span>
                  </div>
                  <div class="mix-track">
                    <div class="mix-fill" [style.width.%]="p.pct"></div>
                  </div>
                </div>
              }
            </div>
          }
        </div>

        <div class="card full-span">
          <div class="card-head-row">
            <h2><lucide-icon [img]="Receipt" [size]="18" /> GST Tax-Slab Breakdown (Net of Returns)</h2>
            <button type="button" class="btn btn-outline btn-sm" (click)="exportGstCsv()">Export HSN CSV</button>
          </div>
          @if ((report()!.taxBreakdown ?? []).length === 0) {
            <p class="empty">No taxable sales in this period.</p>
          } @else {
            <div class="table-wrapper">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>GST Slab</th>
                    <th class="num">Taxable Value</th>
                    <th class="num">CGST</th>
                    <th class="num">SGST</th>
                    <th class="num">IGST</th>
                    <th class="num">Total GST</th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of report()!.taxBreakdown!; track s.taxRate) {
                    <tr>
                      <td><strong>{{ s.taxRate }}%</strong></td>
                      <td class="num">{{ s.taxableValue | inr:true }}</td>
                      <td class="num">{{ s.cgstAmount | inr:true }}</td>
                      <td class="num">{{ s.sgstAmount | inr:true }}</td>
                      <td class="num">{{ (s.igstAmount ?? 0) | inr:true }}</td>
                      <td class="num"><strong>{{ s.taxAmount | inr:true }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

        <div class="card full-span">
          <h2>Top-Selling Products (Net Units)</h2>
          @if (report()!.topProducts.length === 0) {
            <p class="empty">No product sales in this period.</p>
          } @else {
            <div class="table-wrapper">
              <table class="data-table">
                <thead><tr><th>Product</th><th class="num">Net Qty Sold</th><th class="num">Net Revenue</th></tr></thead>
                <tbody>
                  @for (item of report()!.topProducts; track item.productId) {
                    <tr>
                      <td><strong>{{ item.productName }}</strong></td>
                      <td class="num">{{ item.quantitySold }}</td>
                      <td class="num"><strong>{{ item.revenue | inr:true }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

        <div class="card">
          <h2>Cashier Performance</h2>
          @if ((report()!.cashierBreakdown ?? []).length === 0) {
            <p class="empty">No cashier billing activity in this period.</p>
          } @else {
            <div class="table-wrapper">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Staff Member</th>
                    <th class="num">Bills</th>
                    <th class="num">Net Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of report()!.cashierBreakdown!; track c.userId) {
                    <tr>
                      <td><strong>{{ c.staffName }}</strong></td>
                      <td class="num">{{ c.invoiceCount }}</td>
                      <td class="num"><strong>{{ c.netRevenue | inr:true }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

        <div class="card">
          <h2>Category Revenue Breakdown</h2>
          @if ((report()!.categoryBreakdown ?? []).length === 0) {
            <p class="empty">No category sales recorded in this period.</p>
          } @else {
            <div class="table-wrapper">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th class="num">Units</th>
                    <th class="num">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  @for (cat of report()!.categoryBreakdown!; track cat.categoryId) {
                    <tr>
                      <td><strong>{{ cat.categoryName }}</strong></td>
                      <td class="num">{{ cat.quantitySold }}</td>
                      <td class="num"><strong>{{ cat.revenue | inr:true }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

        <div class="card">
          <h2>Expense Breakdown by Category</h2>
          @if ((report()!.expenseCategoryBreakdown ?? []).length === 0) {
            <p class="empty">No expenses recorded in this period.</p>
          } @else {
            <div class="mix-bars">
              @for (exp of report()!.expenseCategoryBreakdown!; track exp.category) {
                <div class="mix-item">
                  <div class="mix-head">
                    <strong>{{ exp.category }} <small>({{ exp.count }} entries)</small></strong>
                    <span>{{ exp.amount | inr:true }} ({{ exp.sharePercent }}%)</span>
                  </div>
                  <div class="mix-track">
                    <div class="mix-fill" [style.width.%]="exp.sharePercent" style="background:linear-gradient(90deg, #b91c1c, #f97316)"></div>
                  </div>
                </div>
              }
            </div>
          }
        </div>

        @if (report()!.creditAgeing) {
          <div class="card full-span">
            <h2>Customer Credit Ageing (Total Pending Udhaar across {{ report()!.creditAgeing!.customersWithDue }} customer(s))</h2>
            <div class="ageing-grid">
              <div class="ageing-box ok">
                <small>0 – 30 Days (Current)</small>
                <strong>{{ report()!.creditAgeing!.current0To30Days | inr:true }}</strong>
              </div>
              <div class="ageing-box warn">
                <small>31 – 60 Days (Overdue)</small>
                <strong>{{ report()!.creditAgeing!.days31To60 | inr:true }}</strong>
              </div>
              <div class="ageing-box danger">
                <small>61+ Days (Critical)</small>
                <strong>{{ report()!.creditAgeing!.days61Plus | inr:true }}</strong>
              </div>
            </div>
          </div>
        }

        @if ((report()!.branchBreakdown ?? []).length > 0) {
          <div class="card full-span">
            <h2><lucide-icon [img]="Building2" [size]="18" /> Branch Outlet Comparison</h2>
            <div class="table-wrapper">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Outlet / Branch</th>
                    <th class="num">Invoices</th>
                    <th class="num">Net Revenue</th>
                    <th class="num">GST Tax</th>
                    <th class="num">Cash</th>
                    <th class="num">UPI</th>
                    <th class="num">Card</th>
                  </tr>
                </thead>
                <tbody>
                  @for (b of report()!.branchBreakdown!; track b.branchName) {
                    <tr>
                      <td><strong>{{ b.branchName }}</strong></td>
                      <td class="num">{{ b.invoiceCount }}</td>
                      <td class="num"><strong>{{ b.netRevenue | inr:true }}</strong></td>
                      <td class="num">{{ b.taxAmount | inr:true }}</td>
                      <td class="num">{{ b.cashCollected | inr:true }}</td>
                      <td class="num">{{ b.upiCollected | inr:true }}</td>
                      <td class="num">{{ b.cardCollected | inr:true }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        }
      </div>
    }
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .head-actions { display: flex; gap: 0.55rem; flex-wrap: wrap; }
    .mode-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; }
    .mode-tabs { display: flex; gap: 0.4rem; flex-wrap: wrap; button { padding: 0.45rem 0.9rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; cursor: pointer; &.active { background: #1e3a8a; border-color: #1e3a8a; color: #fff; } } }
    .controls { display: flex; gap: 0.65rem; align-items: center; flex-wrap: wrap; max-width: 100%; }
    .inline-ctrl { display: inline-flex; align-items: center; gap: 0.4rem; span { font-size: 0.78rem; font-weight: 600; color: #64748b; } }
    .range-sep { color: #64748b; font-size: 0.85rem; font-weight: 600; }
    .year-in { width: 96px; min-width: 80px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1.25rem; @media (max-width: 1200px) { grid-template-columns: repeat(3, minmax(0, 1fr)); } @media (max-width: 768px) { grid-template-columns: repeat(2, minmax(0, 1fr)); } @media (max-width: 480px) { grid-template-columns: 1fr; } }
    .profit-kpi strong { color: #059669; }
    .kpi { small { display: block; font-size: 0.8rem; color: #64748b; margin-bottom: 0.35rem; } strong { display: block; font-size: 1.45rem; color: #0f172a; margin-bottom: 0.2rem; } span { font-size: 0.78rem; color: #64748b; } }
    .report-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1.25rem; @media (max-width: 900px) { grid-template-columns: 1fr; } h2 { display: flex; align-items: center; gap: 0.5rem; margin: 0 0 1rem; font-size: 1.05rem; } }
    .full-span { grid-column: 1 / -1; }
    .card-head-row { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.9rem; h2 { margin: 0; } }
    .bar-chart { display: flex; align-items: flex-end; gap: 0.5rem; height: 175px; padding-top: 0.75rem; overflow-x: auto; }
    .bar-col { flex: 1; min-width: 40px; max-width: 68px; display: flex; flex-direction: column; align-items: center; gap: 0.3rem; height: 100%; }
    .bar-val { font-size: 0.7rem; color: #475569; font-weight: 600; white-space: nowrap; }
    .bar-track { flex: 1; width: 100%; max-width: 30px; background: #f1f5f9; border-radius: 6px 6px 2px 2px; display: flex; align-items: flex-end; overflow: hidden; }
    .bar-fill { width: 100%; min-height: 4px; background: linear-gradient(180deg, #7c3aed 0%, #1e3a8a 100%); border-radius: 6px 6px 0 0; transition: height 0.25s ease; }
    .bar-lbl { font-size: 0.68rem; color: #64748b; white-space: nowrap; }
    .mix-bars { display: flex; flex-direction: column; gap: 0.85rem; }
    .mix-head { display: flex; justify-content: space-between; align-items: center; font-size: 0.85rem; margin-bottom: 0.3rem; small { color: #64748b; font-weight: 500; } span { font-weight: 700; color: #0f172a; } }
    .mix-track { height: 10px; border-radius: 999px; background: #f1f5f9; overflow: hidden; }
    .mix-fill { height: 100%; background: linear-gradient(90deg, #1e3a8a, #7c3aed); border-radius: 999px; }
    .ageing-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.9rem; @media (max-width: 700px) { grid-template-columns: 1fr; } }
    .ageing-box { padding: 0.85rem 1rem; border-radius: 10px; border: 1px solid #e2e8f0; background: #f8fafc; small { display: block; font-size: 0.78rem; color: #64748b; margin-bottom: 0.25rem; } strong { font-size: 1.25rem; color: #0f172a; } &.ok { border-color: #bbf7d0; background: #f0fdf4; strong { color: #047857; } } &.warn { border-color: #fde68a; background: #fffbeb; strong { color: #b45309; } } &.danger { border-color: #fecaca; background: #fef2f2; strong { color: #b91c1c; } } }
    .empty { color: #64748b; font-size: 0.9rem; }
  `]
})
export class ReportsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  readonly auth = inject(AuthService);
  readonly branchCtx = inject(BranchContextService);
  private readonly toast = inject(ToastService);

  readonly branchFilter = signal('');
  readonly mode = signal<'daily' | 'monthly' | 'range'>('daily');
  readonly selectedDate = signal(toLocalDateInputValue(new Date()));
  readonly rangeFrom = signal(toLocalDateInputValue(new Date(Date.now() - 6 * 86_400_000)));
  readonly rangeTo = signal(toLocalDateInputValue(new Date()));
  readonly selectedYear = signal(new Date().getFullYear());
  readonly selectedMonth = signal(new Date().getMonth() + 1);
  readonly report = signal<SalesReport | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);

  readonly FileSpreadsheet = FileSpreadsheet;
  readonly HardDriveDownload = HardDriveDownload;
  readonly BarChart3 = BarChart3;
  readonly RefreshCw = RefreshCw;
  readonly Receipt = Receipt;
  readonly TrendingUp = TrendingUp;
  readonly Building2 = Building2;
  readonly FileCheck = FileCheck;

  readonly chartBars = computed(() => {
    const series = this.report()?.dailySeries ?? [];
    if (series.length === 0) return [];
    const maxVal = Math.max(...series.map((s) => s.totalSales), 1);
    return series.slice(-14).map((s) => ({
      ...s,
      heightPct: Math.max(6, Math.round((s.totalSales / maxVal) * 100)),
      compactValue: s.totalSales >= 1000 ? `${(s.totalSales / 1000).toFixed(1)}k` : `${Math.round(s.totalSales)}`
    }));
  });

  readonly paymentMix = computed(() => {
    const breakdown = this.report()?.paymentBreakdown ?? [];
    const total = breakdown.reduce((sum, p) => sum + p.amount, 0) || 1;
    return breakdown.map((p) => ({
      ...p,
      pct: Math.round((p.amount / total) * 100)
    }));
  });

  readonly months = [
    { value: 1, label: 'January' }, { value: 2, label: 'February' }, { value: 3, label: 'March' },
    { value: 4, label: 'April' }, { value: 5, label: 'May' }, { value: 6, label: 'June' },
    { value: 7, label: 'July' }, { value: 8, label: 'August' }, { value: 9, label: 'September' },
    { value: 10, label: 'October' }, { value: 11, label: 'November' }, { value: 12, label: 'December' }
  ];

  get isOwner(): boolean {
    return this.auth.hasPermission('reports.edit');
  }

  ngOnInit(): void {
    const lockedId = this.branchCtx.isBranchLocked() ? this.branchCtx.selectedBranchId() : null;
    if (lockedId) this.branchFilter.set(lockedId);
    this.loadReport();
  }

  switchMode(next: 'daily' | 'monthly' | 'range'): void {
    this.mode.set(next);
    this.loadReport();
  }

  loadReport(): void {
    this.loading.set(true);
    this.loadError.set(false);
    const m = this.mode();
    const bid = this.branchFilter();
    const req$ =
      m === 'daily'
        ? this.api.getDailyReport(this.selectedDate(), bid)
        : m === 'monthly'
          ? this.api.getMonthlyReport(this.selectedYear(), this.selectedMonth(), bid)
          : this.api.getRangeReport(this.rangeFrom(), this.rangeTo(), bid);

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
    this.runExport('sales', 'csv', (d, y, m, f, t, b) => this.api.exportSalesCsv(d, y, m, f, t, b), 'sales CSV');
  }

  exportGstCsv(): void {
    this.runExport('gst-hsn', 'csv', (d, y, m, f, t, b) => this.api.exportGstSummaryCsv(d, y, m, f, t, b), 'GST HSN CSV');
  }

  exportB2BCsv(): void {
    this.runExport('b2b-gstin', 'csv', (d, y, m, f, t, b) => this.api.exportB2BCsv(d, y, m, f, t, b), 'B2B GSTIN CSV');
  }

  exportPurchaseItcCsv(): void {
    this.runExport('purchase-itc', 'csv', (d, y, m, f, t, b) => this.api.exportPurchaseItcCsv(d, y, m, f, t, b), 'Purchase ITC CSV');
  }

  exportGstr1Json(): void {
    this.runExport('gstr1', 'json', (d, y, m, f, t, b) => this.api.exportGstr1Json(d, y, m, f, t, b), 'GSTR-1 JSON');
  }

  exportTallyXml(): void {
    this.runExport('tally-vouchers', 'xml', (d, y, m, f, t, b) => this.api.exportTallyXml(d, y, m, f, t, b), 'Tally Prime XML');
  }

  private runExport(
    prefix: string,
    ext: string,
    fetcher: (date?: string, year?: number, month?: number, fromDate?: string, toDate?: string, branchId?: string) => ReturnType<BillingApiService['exportSalesCsv']>,
    label: string
  ): void {
    const mode = this.mode();
    const bid = this.branchFilter() || undefined;
    const req$ =
      mode === 'daily'
        ? fetcher(this.selectedDate(), undefined, undefined, undefined, undefined, bid)
        : mode === 'monthly'
          ? fetcher(undefined, this.selectedYear(), this.selectedMonth(), undefined, undefined, bid)
          : fetcher(undefined, undefined, undefined, this.rangeFrom(), this.rangeTo(), bid);

    const fileName =
      mode === 'daily'
        ? `aknova-${prefix}-${this.selectedDate()}.${ext}`
        : mode === 'monthly'
          ? `aknova-${prefix}-${this.selectedYear()}-${this.selectedMonth()}.${ext}`
          : `aknova-${prefix}-${this.rangeFrom()}-to-${this.rangeTo()}.${ext}`;

    req$.subscribe({
      next: (blob) => downloadBlob(blob, fileName),
      error: () => this.toast.error('Export failed', `Could not download ${label}.`)
    });
  }

  downloadBackup(): void {
    this.api.downloadBackup().subscribe({
      next: (blob) => downloadBlob(blob, `aknova-backup-${new Date().toISOString().slice(0, 10)}.json`),
      error: () => this.toast.error('Backup failed', 'Could not download JSON backup.')
    });
  }
}

