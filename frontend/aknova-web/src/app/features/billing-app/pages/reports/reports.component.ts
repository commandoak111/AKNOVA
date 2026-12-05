import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideAngularModule,
  FileSpreadsheet,
  HardDriveDownload,
  BarChart3,
  RefreshCw,
  Receipt,
  TrendingUp,
  Building2,
  FileCheck,
  PieChart,
  Award,
  Printer
} from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ToastService } from '../../../../core/services/toast.service';
import { SalesReport } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';
import { toLocalDateInputValue } from '../../../../core/utils/date-input';
import { downloadBlob } from '../../../../core/utils/download-blob';
import { AreaTrendChartComponent, TrendChartPoint } from '../../../../shared/components/charts/area-trend-chart.component';
import { DonutChartComponent, DonutChartItem } from '../../../../shared/components/charts/donut-chart.component';
import { HorizontalBarChartComponent, HBarChartItem } from '../../../../shared/components/charts/hbar-chart.component';
import { getPaymentMethodColor, pickChartColor } from '../../../../shared/components/charts/chart-palette';

@Component({
  selector: 'app-reports',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    LucideAngularModule,
    InrCurrencyPipe,
    TooltipDirective,
    AreaTrendChartComponent,
    DonutChartComponent,
    HorizontalBarChartComponent
  ],
  template: `
    <div class="page-head">
      <div>
        <h1>Sales Reports &amp; GST Summary</h1>
        <p>Inspect net revenue after returns, visual analytics, GST slab split, payment mix, and CA exports.</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-outline btn-icon" appTooltip="Print / Save PDF Summary Report" [disabled]="!report()" (click)="printReportSummary()">
          <lucide-icon [img]="Printer" [size]="17" />
        </button>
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
        <div class="card kpi" [class.kpi-indigo]="report()!.netRevenue >= 0" [class.kpi-danger]="report()!.netRevenue < 0">
          <small>Net Revenue ({{ report()!.periodLabel }})</small>
          <strong [class.val-neg]="report()!.netRevenue < 0">{{ report()!.netRevenue | inr:true }}</strong>
          <span>{{ report()!.paidInvoiceCount }} paid • {{ report()!.cancelledInvoiceCount }} cancelled</span>
        </div>
        <div class="card kpi" [class.kpi-sky]="report()!.grossSales >= 0" [class.kpi-danger]="report()!.grossSales < 0">
          <small>Gross Sales</small>
          <strong [class.val-neg]="report()!.grossSales < 0">{{ report()!.grossSales | inr:true }}</strong>
          <span>Before discounts &amp; tax</span>
        </div>
        <div class="card kpi" [class.kpi-amber]="report()!.totalDiscounts > 0">
          <small>Discounts Given</small>
          <strong [class.val-warn]="report()!.totalDiscounts > 0">{{ report()!.totalDiscounts | inr:true }}</strong>
          <span>Line &amp; invoice discounts</span>
        </div>
        <div class="card kpi kpi-violet">
          <small>Tax Collected</small>
          <strong>{{ report()!.totalTax | inr:true }}</strong>
          <span>Configured invoice tax</span>
        </div>
        <div class="card kpi" [class.kpi-emerald]="report()!.estimatedProfit >= 0" [class.kpi-danger]="report()!.estimatedProfit < 0">
          <small>Est. Gross Profit</small>
          <strong [class.val-pos]="report()!.estimatedProfit > 0" [class.val-neg]="report()!.estimatedProfit < 0">
            {{ report()!.estimatedProfit | inr:true }}
          </strong>
          <span>COGS: {{ report()!.costOfGoodsSold | inr:true }}</span>
        </div>
      </div>

      <div class="kpi-grid pnl-grid">
        <div class="card kpi kpi-sky">
          <small>Purchase GST (ITC)</small>
          <strong>{{ (report()!.inputTaxCredit ?? 0) | inr:true }}</strong>
          <span>Input tax credit from supplier bills</span>
        </div>
        @let gstPayable = report()!.netGstPayable ?? report()!.totalTax;
        <div class="card kpi" [class.kpi-emerald]="gstPayable < 0" [class.kpi-indigo]="gstPayable >= 0">
          <small>Net GST Payable</small>
          <strong [class.val-pos]="gstPayable < 0">{{ gstPayable | inr:true }}</strong>
          <span>{{ gstPayable < 0 ? 'Net ITC credit balance' : 'Output GST − Input Tax Credit' }}</span>
        </div>
        <div class="card kpi" [class.kpi-danger]="(report()!.totalExpenses ?? 0) > 0">
          <small>Store Expenses</small>
          <strong [class.val-neg]="(report()!.totalExpenses ?? 0) > 0">{{ (report()!.totalExpenses ?? 0) | inr:true }}</strong>
          <span>Cash Expenses: {{ (report()!.cashExpenses ?? 0) | inr:true }}</span>
        </div>
        @let netProfit = report()!.netProfitAfterExpenses ?? report()!.estimatedProfit;
        <div class="card kpi" [class.kpi-emerald]="netProfit >= 0" [class.kpi-danger]="netProfit < 0">
          <small>Net Profit (After Expenses)</small>
          <strong [class.val-pos]="netProfit > 0" [class.val-neg]="netProfit < 0">
            {{ netProfit | inr:true }}
          </strong>
          <span>{{ netProfit < 0 ? 'Net operating loss for period' : 'Gross Profit − Store Expenses' }}</span>
        </div>
      </div>

      <div class="report-grid">
        <div class="card">
          <div class="card-head-row">
            <h2><lucide-icon [img]="TrendingUp" [size]="18" /> Daily Revenue Trend</h2>
            <div class="mini-seg" role="group" aria-label="Trend display mode">
              <button type="button" [class.active]="trendMode() === 'area'" (click)="trendMode.set('area')">Area</button>
              <button type="button" [class.active]="trendMode() === 'bar'" (click)="trendMode.set('bar')">Bars</button>
            </div>
          </div>
          <app-area-trend-chart
            [points]="trendPoints()"
            [chartMode]="trendMode()"
            [isCurrency]="true"
            primaryColor="#4f46e5"
            secondaryColor="#0284c7"
            emptyText="No paid revenue in this period."
            ariaLabel="Daily sales revenue trend" />
        </div>

        <div class="card">
          <h2><lucide-icon [img]="PieChart" [size]="18" /> Payment Methods Mix</h2>
          <app-donut-chart
            [items]="paymentDonutItems()"
            centerLabel="Collected"
            [isCurrency]="true"
            [size]="170"
            [thickness]="22"
            emptyText="No paid invoices in this period."
            ariaLabel="Payment method mix donut chart" />
        </div>

        <div class="card">
          <h2><lucide-icon [img]="BarChart3" [size]="18" /> Top Products Ranking</h2>
          <app-hbar-chart
            [items]="topProductBars()"
            [maxItems]="6"
            [isCurrency]="true"
            emptyText="No product sales in this period."
            ariaLabel="Top selling products" />
        </div>

        <div class="card">
          <h2><lucide-icon [img]="PieChart" [size]="18" /> Category Revenue Share</h2>
          <app-donut-chart
            [items]="categoryDonutItems()"
            centerLabel="Categories"
            [isCurrency]="true"
            [size]="168"
            [thickness]="22"
            emptyText="No category sales recorded in this period."
            ariaLabel="Category revenue donut chart" />
        </div>

        <div class="card full-span">
          <div class="card-head-row">
            <h2><lucide-icon [img]="Receipt" [size]="18" /> GST Tax-Slab Breakdown (Net of Returns)</h2>
            <button type="button" class="btn btn-outline btn-sm" (click)="exportGstCsv()">Export HSN CSV</button>
          </div>
          @if ((report()!.taxBreakdown ?? []).length === 0) {
            <p class="empty">No taxable sales in this period.</p>
          } @else {
            @if (gstMixBar().length > 0) {
              <div class="stacked-section">
                <div class="stacked-bar" role="img" aria-label="CGST, SGST and IGST share">
                  @for (seg of gstMixBar(); track seg.label) {
                    <div
                      class="stacked-seg"
                      [style.width.%]="seg.pct"
                      [style.background]="seg.color"
                      [appTooltip]="seg.label + ': ₹' + seg.amount.toFixed(2) + ' (' + seg.pct + '%)'">
                    </div>
                  }
                </div>
                <div class="stacked-legend">
                  @for (seg of gstMixBar(); track seg.label) {
                    <span>
                      <i [style.background]="seg.color"></i>
                      {{ seg.label }}: <strong>{{ seg.amount | inr:true }}</strong> ({{ seg.pct }}%)
                    </span>
                  }
                </div>
              </div>
            }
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
                      <td><span class="badge badge-indigo">{{ s.taxRate }}% GST</span></td>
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

        <div class="card">
          <h2><lucide-icon [img]="Award" [size]="18" /> Cashier Performance</h2>
          <app-hbar-chart
            [items]="cashierBars()"
            [maxItems]="6"
            [isCurrency]="true"
            emptyText="No cashier billing activity in this period."
            ariaLabel="Cashier net revenue comparison" />
        </div>

        <div class="card">
          <h2>Expense Breakdown by Category</h2>
          <app-donut-chart
            [items]="expenseDonutItems()"
            centerLabel="Outflow"
            [isCurrency]="true"
            [size]="168"
            [thickness]="22"
            emptyText="No expenses recorded in this period."
            ariaLabel="Expense category share donut" />
        </div>

        <div class="card full-span">
          <h2>Top-Selling Products (Detailed Ledger)</h2>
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

        @if (report()!.creditAgeing) {
          <div class="card full-span">
            <h2>Customer Credit Ageing (Total Pending Udhaar across {{ report()!.creditAgeing!.customersWithDue }} customer(s))</h2>
            @if (creditAgeingMix().length > 0) {
              <div class="stacked-bar" style="margin-bottom:0.85rem" role="img" aria-label="Customer credit ageing distribution">
                @for (seg of creditAgeingMix(); track seg.label) {
                  <div
                    class="stacked-seg"
                    [style.width.%]="seg.pct"
                    [style.background]="seg.color"
                    [appTooltip]="seg.label + ': ₹' + seg.amount.toFixed(0) + ' (' + seg.pct + '%)'">
                  </div>
                }
              </div>
            }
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
            <div style="margin-bottom: 1rem">
              <app-hbar-chart
                [items]="branchBars()"
                [maxItems]="8"
                [isCurrency]="true"
                ariaLabel="Branch revenue comparison" />
            </div>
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
    .mode-tabs { display: flex; gap: 0.4rem; flex-wrap: wrap; button { padding: 0.45rem 0.9rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; cursor: pointer; &.active { background: linear-gradient(135deg, #4338ca, #6d28d9); border-color: #4338ca; color: #fff; } } }
    .controls { display: flex; gap: 0.65rem; align-items: center; flex-wrap: wrap; max-width: 100%; }
    .inline-ctrl { display: inline-flex; align-items: center; gap: 0.4rem; span { font-size: 0.78rem; font-weight: 600; color: #64748b; } }
    .year-in { width: 96px; min-width: 80px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1.15rem; @media (max-width: 1200px) { grid-template-columns: repeat(3, minmax(0, 1fr)); } @media (max-width: 768px) { grid-template-columns: repeat(2, minmax(0, 1fr)); } @media (max-width: 480px) { grid-template-columns: 1fr; } }
    .pnl-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); } @media (max-width: 480px) { grid-template-columns: 1fr; } }
    .kpi {
      border-top: 3px solid #cbd5e1;
      small { display: block; font-size: 0.8rem; color: #475569; font-weight: 600; margin-bottom: 0.35rem; }
      strong { display: block; font-size: 1.42rem; color: #0f172a; margin-bottom: 0.2rem; }
      span { font-size: 0.78rem; color: #64748b; }

      &.kpi-indigo { border-top-color: #4f46e5; background: linear-gradient(180deg, #fff 0%, #f5f7ff 100%); }
      &.kpi-sky { border-top-color: #0284c7; background: linear-gradient(180deg, #fff 0%, #f0f9ff 100%); }
      &.kpi-amber { border-top-color: #d97706; background: linear-gradient(180deg, #fff 0%, #fffbeb 100%); }
      &.kpi-violet { border-top-color: #7c3aed; background: linear-gradient(180deg, #fff 0%, #f5f3ff 100%); }
      &.kpi-emerald { border-top-color: #059669; background: linear-gradient(180deg, #fff 0%, #ecfdf5 100%); }
      &.kpi-danger { border-top-color: #dc2626; background: linear-gradient(180deg, #fff 0%, #fef2f2 100%); }
    }
    .val-pos { color: #059669 !important; }
    .val-neg { color: #dc2626 !important; }
    .val-warn { color: #b45309 !important; }
    .report-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1.25rem; @media (max-width: 960px) { grid-template-columns: 1fr; } h2 { display: flex; align-items: center; gap: 0.5rem; margin: 0 0 1rem; font-size: 1.05rem; color: #0f172a; lucide-icon { color: #6366f1; } } }
    .full-span { grid-column: 1 / -1; }
    .card-head-row { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.9rem; h2 { margin: 0; } }
    .mini-seg {
      display: inline-flex;
      padding: 0.2rem;
      border-radius: 8px;
      background: #f1f5f9;
      gap: 0.15rem;
      button {
        border: none;
        background: transparent;
        padding: 0.24rem 0.6rem;
        border-radius: 6px;
        font-size: 0.75rem;
        font-weight: 600;
        color: #64748b;
        cursor: pointer;
        &.active { background: #fff; color: #4338ca; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08); }
      }
    }
    .stacked-section { margin-bottom: 1rem; }
    .stacked-bar {
      display: flex;
      height: 12px;
      border-radius: 999px;
      overflow: hidden;
      background: #f1f5f9;
      gap: 2px;
    }
    .stacked-seg { height: 100%; min-width: 4px; transition: width 0.35s ease; }
    .stacked-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 0.9rem;
      margin-top: 0.5rem;
      font-size: 0.8rem;
      color: #475569;
      span { display: inline-flex; align-items: center; gap: 0.35rem; }
      i { width: 9px; height: 9px; border-radius: 999px; display: inline-block; }
    }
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
  readonly trendMode = signal<'area' | 'bar'>('area');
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
  readonly PieChart = PieChart;
  readonly Award = Award;
  readonly Printer = Printer;

  private readonly shortDateFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short' });

  readonly trendPoints = computed<TrendChartPoint[]>(() => {
    const series = this.report()?.dailySeries ?? [];
    return series.slice(-14).map((s) => {
      const d = new Date(s.date);
      return {
        label: Number.isNaN(d.getTime()) ? s.date : this.shortDateFmt.format(d),
        value: s.totalSales,
        secondaryLabel: `${s.invoiceCount} bill(s)`
      };
    });
  });

  readonly paymentDonutItems = computed<DonutChartItem[]>(() => {
    const breakdown = this.report()?.paymentBreakdown ?? [];
    return breakdown
      .filter((p) => p.amount > 0)
      .map((p, idx) => ({
        label: p.paymentMethod,
        value: p.amount,
        subtitle: `${p.count} txns`,
        color: getPaymentMethodColor(p.paymentMethod, idx)
      }));
  });

  readonly categoryDonutItems = computed<DonutChartItem[]>(() => {
    const cats = this.report()?.categoryBreakdown ?? [];
    return cats
      .filter((c) => c.revenue > 0)
      .map((c, idx) => ({
        label: c.categoryName,
        value: c.revenue,
        subtitle: `${c.quantitySold} units`,
        color: pickChartColor(idx)
      }));
  });

  readonly expenseDonutItems = computed<DonutChartItem[]>(() => {
    const exps = this.report()?.expenseCategoryBreakdown ?? [];
    return exps
      .filter((e) => e.amount > 0)
      .map((e, idx) => ({
        label: e.category,
        value: e.amount,
        subtitle: `${e.count} entries`,
        color: pickChartColor(idx + 3)
      }));
  });

  readonly topProductBars = computed<HBarChartItem[]>(() => {
    const prods = this.report()?.topProducts ?? [];
    return prods.slice(0, 6).map((p, idx) => ({
      label: p.productName,
      value: p.revenue,
      subLabel: `${p.quantitySold} units sold`,
      color: pickChartColor(idx)
    }));
  });

  readonly cashierBars = computed<HBarChartItem[]>(() => {
    const list = this.report()?.cashierBreakdown ?? [];
    return list.map((c, idx) => ({
      label: c.staffName,
      value: c.netRevenue,
      subLabel: `${c.invoiceCount} bill(s)`,
      color: pickChartColor(idx + 2)
    }));
  });

  readonly branchBars = computed<HBarChartItem[]>(() => {
    const list = this.report()?.branchBreakdown ?? [];
    return list.map((b, idx) => ({
      label: b.branchName,
      value: b.netRevenue,
      subLabel: `${b.invoiceCount} bills • Tax ₹${Math.round(b.taxAmount)}`,
      color: pickChartColor(idx)
    }));
  });

  readonly gstMixBar = computed(() => {
    const slabs = this.report()?.taxBreakdown ?? [];
    const cgst = slabs.reduce((sum, s) => sum + s.cgstAmount, 0);
    const sgst = slabs.reduce((sum, s) => sum + s.sgstAmount, 0);
    const igst = slabs.reduce((sum, s) => sum + (s.igstAmount ?? 0), 0);
    const total = cgst + sgst + igst;
    if (total <= 0) return [];
    return [
      { label: 'CGST', amount: cgst, pct: Math.round((cgst / total) * 100), color: '#6366f1' },
      { label: 'SGST', amount: sgst, pct: Math.round((sgst / total) * 100), color: '#0ea5e9' },
      { label: 'IGST', amount: igst, pct: Math.round((igst / total) * 100), color: '#f59e0b' }
    ].filter((s) => s.amount > 0);
  });

  readonly creditAgeingMix = computed(() => {
    const c = this.report()?.creditAgeing;
    if (!c) return [];
    const total = c.current0To30Days + c.days31To60 + c.days61Plus;
    if (total <= 0) return [];
    return [
      { label: '0–30 Days', amount: c.current0To30Days, pct: Math.round((c.current0To30Days / total) * 100), color: '#059669' },
      { label: '31–60 Days', amount: c.days31To60, pct: Math.round((c.days31To60 / total) * 100), color: '#d97706' },
      { label: '61+ Days', amount: c.days61Plus, pct: Math.round((c.days61Plus / total) * 100), color: '#dc2626' }
    ].filter((s) => s.amount > 0);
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

  printReportSummary(): void {
    const r = this.report();
    if (!r) return;
    const win = window.open('', '_blank', 'width=900,height=720');
    if (!win) {
      window.print();
      return;
    }
    const fmt = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const netProfit = r.netProfitAfterExpenses ?? r.estimatedProfit;
    const payRows = (r.paymentBreakdown ?? []).map((p) => `<tr><td>${esc(p.paymentMethod)}</td><td class="num">${p.count}</td><td class="num">${fmt(p.amount)}</td></tr>`).join('');
    const prodRows = (r.topProducts ?? []).slice(0, 10).map((p) => `<tr><td>${esc(p.productName)}</td><td class="num">${p.quantitySold}</td><td class="num">${fmt(p.revenue)}</td></tr>`).join('');
    win.document.write(`<!doctype html><html><head><title>Sales Report — ${esc(r.periodLabel)}</title><style>
      body { font-family: Inter, -apple-system, sans-serif; color: #0f172a; padding: 24px; max-width: 820px; margin: 0 auto; }
      h1 { margin: 0 0 4px; font-size: 20px; } p.sub { margin: 0 0 18px; color: #64748b; font-size: 13px; }
      .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
      .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; }
      .box small { display: block; color: #64748b; font-size: 11px; } .box strong { font-size: 16px; }
      .neg { color: #dc2626; } .pos { color: #059669; }
      h2 { font-size: 14px; margin: 18px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      th, td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; }
      th.num, td.num { text-align: right; }
    </style></head><body>
      <h1>Sales &amp; Profit Summary — ${esc(r.periodLabel)}</h1>
      <p class="sub">${esc(this.auth.user()?.businessName || 'Workspace')} • Generated ${new Date().toLocaleString('en-IN')}</p>
      <div class="grid">
        <div class="box"><small>Net Revenue</small><strong>${fmt(r.netRevenue)}</strong></div>
        <div class="box"><small>Tax Collected</small><strong>${fmt(r.totalTax)}</strong></div>
        <div class="box"><small>Store Expenses</small><strong class="${(r.totalExpenses ?? 0) > 0 ? 'neg' : ''}">${fmt(r.totalExpenses ?? 0)}</strong></div>
        <div class="box"><small>Net Profit</small><strong class="${netProfit < 0 ? 'neg' : 'pos'}">${fmt(netProfit)}</strong></div>
      </div>
      <h2>Payment Methods Mix</h2>
      <table><thead><tr><th>Method</th><th class="num">Txns</th><th class="num">Amount</th></tr></thead><tbody>${payRows || '<tr><td colspan="3">None</td></tr>'}</tbody></table>
      <h2>Top Products</h2>
      <table><thead><tr><th>Product</th><th class="num">Qty</th><th class="num">Revenue</th></tr></thead><tbody>${prodRows || '<tr><td colspan="3">None</td></tr>'}</tbody></table>
      <script>window.onload=function(){window.print();};</script>
    </body></html>`);
    win.document.close();
  }
}
