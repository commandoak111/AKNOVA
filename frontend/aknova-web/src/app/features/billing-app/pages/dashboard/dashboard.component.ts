import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  LucideAngularModule,
  ShoppingCart,
  AlertTriangle,
  TrendingUp,
  Receipt,
  Package,
  Users,
  BarChart3,
  Boxes,
  Sparkles,
  Target,
  Activity,
  PieChart,
  CheckCircle2,
  Circle,
  X
} from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ShopProfileService } from '../../../../core/services/shop-profile.service';
import { RealtimeSyncService } from '../../../../core/services/realtime-sync.service';
import { AiInsights, DashboardSummary, SalesReport } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { AreaTrendChartComponent, TrendChartPoint } from '../../../../shared/components/charts/area-trend-chart.component';
import { DonutChartComponent, DonutChartItem } from '../../../../shared/components/charts/donut-chart.component';
import { HorizontalBarChartComponent, HBarChartItem } from '../../../../shared/components/charts/hbar-chart.component';
import { RadialGaugeComponent } from '../../../../shared/components/charts/radial-gauge.component';
import { getGoalColors, getPaymentMethodColor, pickChartColor, SEMANTIC_COLORS } from '../../../../shared/components/charts/chart-palette';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DatePipe,
    FormsModule,
    LucideAngularModule,
    InrCurrencyPipe,
    AreaTrendChartComponent,
    DonutChartComponent,
    HorizontalBarChartComponent,
    RadialGaugeComponent
  ],
  template: `
    <div class="page-head">
      <div>
        <h1>Business Dashboard</h1>
        <p>Live visual pulse of today's billing, revenue trends, payment mix, and stock health.</p>
      </div>
      <div class="head-controls">
        @if (auth.hasFeature('branches') && branchCtx.branches().length > 0) {
          <label class="outlet-select">
            <span>Outlet</span>
            <select
              class="form-control"
              [disabled]="branchCtx.isBranchLocked()"
              [ngModel]="branchFilter()"
              (ngModelChange)="branchFilter.set($event); loadDashboard()">
              @if (!branchCtx.isBranchLocked()) {
                <option value="">All Branches</option>
              }
              @for (b of branchCtx.branches(); track b.id) {
                <option [value]="b.id">{{ b.name }} ({{ b.code }})</option>
              }
            </select>
          </label>
        }
        @if (auth.hasPermission('pos.view')) {
          <a routerLink="/app/pos" class="btn btn-primary new-bill-btn">
            <lucide-icon [img]="ShoppingCart" [size]="16" />
            <span>Create New Bill</span>
          </a>
        }
      </div>
    </div>

    @if (loading()) {
      @if (showOnboardingCard()) {
        <div class="card onboarding-card">
          <div class="onb-head">
            <div>
              <span class="onb-pill">Quick Start Setup • {{ onboardingDoneCount() }} / {{ onboardingSteps().length }}</span>
              <h2>Get your counter billing in 5 minutes</h2>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" (click)="dismissOnboarding()">
              <lucide-icon [img]="X" [size]="14" />
              <span>Dismiss</span>
            </button>
          </div>
          <div class="onb-track">
            <div class="onb-fill" [style.width.%]="(onboardingDoneCount() / onboardingSteps().length) * 100"></div>
          </div>
          <div class="onb-grid">
            @for (step of onboardingSteps(); track step.title) {
              <a [routerLink]="step.route" class="onb-step" [class.done]="step.done">
                <lucide-icon [img]="step.done ? CheckCircle2 : Circle" [size]="18" />
                <div>
                  <strong>{{ step.title }}</strong>
                  <small>{{ step.subtitle }}</small>
                </div>
              </a>
            }
          </div>
        </div>
      }

      <div class="kpi-grid">
        @for (n of [1, 2, 3, 4]; track n) {
          <div class="card kpi-card">
            <div class="skeleton skeleton-line" style="width: 48%; margin-bottom: 0.8rem"></div>
            <div class="skeleton skeleton-title" style="margin-bottom: 0.5rem"></div>
            <div class="skeleton skeleton-line" style="width: 65%"></div>
          </div>
        }
      </div>
      <div class="dash-grid">
        <div class="card">
          <div class="skeleton skeleton-line" style="width: 35%; height: 18px; margin-bottom: 1rem"></div>
          <div class="skeleton skeleton-line" style="margin-bottom: 0.7rem"></div>
          <div class="skeleton skeleton-line" style="margin-bottom: 0.7rem"></div>
          <div class="skeleton skeleton-line" style="width: 80%"></div>
        </div>
        <div class="card">
          <div class="skeleton skeleton-line" style="width: 50%; height: 18px; margin-bottom: 1rem"></div>
          <div class="skeleton skeleton-line" style="height: 46px; margin-bottom: 0.65rem"></div>
          <div class="skeleton skeleton-line" style="height: 46px"></div>
        </div>
      </div>
    } @else if (loadError()) {
      <div class="card load-error-card">
        <div>
          <strong>Could not load dashboard metrics</strong>
          <small>If the cloud API was asleep, give it a few seconds and retry.</small>
        </div>
        <button type="button" class="btn btn-primary btn-sm" (click)="loadDashboard()">Retry</button>
      </div>
    } @else if (summary()) {
      <div class="quick-actions">
        @if (auth.hasPermission('pos.view')) {
          <a routerLink="/app/pos" class="quick-pill pill-indigo">
            <span class="pill-ico"><lucide-icon [img]="ShoppingCart" [size]="14" /></span>
            <span>New POS Bill</span>
          </a>
        }
        @if (auth.hasPermission('products.view')) {
          <a routerLink="/app/products" class="quick-pill pill-sky">
            <span class="pill-ico"><lucide-icon [img]="Package" [size]="14" /></span>
            <span>Products</span>
          </a>
        }
        @if (auth.hasPermission('inventory.view')) {
          <a routerLink="/app/inventory" class="quick-pill pill-amber">
            <span class="pill-ico"><lucide-icon [img]="Boxes" [size]="14" /></span>
            <span>Restock &amp; Stock Ledger</span>
          </a>
        }
        @if (auth.hasPermission('reports.view')) {
          <a routerLink="/app/reports" class="quick-pill pill-emerald">
            <span class="pill-ico"><lucide-icon [img]="BarChart3" [size]="14" /></span>
            <span>Sales Report</span>
          </a>
        }
      </div>

      @if (showOnboardingCard()) {
        <div class="card onboarding-card">
          <div class="onb-head">
            <div>
              <span class="onb-pill">Quick Start Setup • {{ onboardingDoneCount() }} / {{ onboardingSteps().length }}</span>
              <h2>Get your counter billing in 5 minutes</h2>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" (click)="dismissOnboarding()">
              <lucide-icon [img]="X" [size]="14" />
              <span>Dismiss</span>
            </button>
          </div>
          <div class="onb-track">
            <div class="onb-fill" [style.width.%]="(onboardingDoneCount() / onboardingSteps().length) * 100"></div>
          </div>
          <div class="onb-grid">
            @for (step of onboardingSteps(); track step.title) {
              <a [routerLink]="step.route" class="onb-step" [class.done]="step.done">
                <lucide-icon [img]="step.done ? CheckCircle2 : Circle" [size]="18" />
                <div>
                  <strong>{{ step.title }}</strong>
                  <small>{{ step.subtitle }}</small>
                </div>
              </a>
            }
          </div>
        </div>
      }

      <div class="kpi-grid">
        <div class="card kpi-card" [class.kpi-indigo]="summary()!.todaySales >= 0" [class.kpi-danger]="summary()!.todaySales < 0">
          <div class="kpi-top">
            <span>Today's Sales</span>
            <span class="kpi-ico"><lucide-icon [img]="TrendingUp" [size]="17" /></span>
          </div>
          <strong [class.val-neg]="summary()!.todaySales < 0">{{ summary()!.todaySales | inr:true }}</strong>
          <small>{{ summary()!.todayInvoices }} paid invoices today</small>
        </div>

        <div class="card kpi-card" [class.kpi-emerald]="summary()!.monthSales >= 0" [class.kpi-danger]="summary()!.monthSales < 0">
          <div class="kpi-top">
            <span>This Month</span>
            <span class="kpi-ico"><lucide-icon [img]="Receipt" [size]="17" /></span>
          </div>
          <strong [class.val-neg]="summary()!.monthSales < 0">{{ summary()!.monthSales | inr:true }}</strong>
          <small>{{ summary()!.monthInvoices }} paid invoices this month</small>
        </div>

        <div
          class="card kpi-card"
          [class.kpi-danger]="(summary()!.expiringSoonCount ?? 0) > 0"
          [class.kpi-amber]="(summary()!.expiringSoonCount ?? 0) === 0 && summary()!.lowStockCount > 0"
          [class.kpi-sky]="(summary()!.expiringSoonCount ?? 0) === 0 && summary()!.lowStockCount === 0">
          <div class="kpi-top">
            <span>Active Products</span>
            <span class="kpi-ico"><lucide-icon [img]="Package" [size]="17" /></span>
          </div>
          <strong>{{ summary()!.totalProducts }}</strong>
          <small [class.warn]="summary()!.lowStockCount > 0" [class.val-neg]="(summary()!.expiringSoonCount ?? 0) > 0">
            {{ summary()!.lowStockCount }} low-stock alert(s)
          </small>
        </div>

        <div class="card kpi-card" [class.kpi-amber]="summary()!.totalPendingDues > 0" [class.kpi-sky]="summary()!.totalPendingDues <= 0">
          <div class="kpi-top">
            <span>Customers</span>
            <span class="kpi-ico"><lucide-icon [img]="Users" [size]="17" /></span>
          </div>
          <strong>{{ summary()!.totalCustomers }}</strong>
          <small [class.val-neg]="summary()!.totalPendingDues > 0">
            @if (summary()!.totalPendingDues > 0) {
              Pending Credit: {{ summary()!.totalPendingDues | inr:true }} ({{ summary()!.pendingDueCustomers }})
            } @else {
              All accounts settled
            }
          </small>
        </div>
      </div>

      <!-- Visual Analytics Row -->
      <div class="charts-grid">
        @if (auth.hasPermission('reports.view')) {
          <div class="card chart-card">
            <div class="card-head">
              <div class="title-with-ico">
                <span class="head-ico indigo"><lucide-icon [img]="Activity" [size]="16" /></span>
                <div>
                  <h2>Monthly Revenue Trend</h2>
                  <small>Last {{ trendPoints().length }} active trading day(s)</small>
                </div>
              </div>
              <div class="mini-seg" role="group" aria-label="Chart display mode">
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
              emptyText="No paid invoices recorded this month yet."
              ariaLabel="This month daily sales trend" />
          </div>
        }

        <div class="card chart-card">
          <div class="card-head">
            <div class="title-with-ico">
              <span class="head-ico emerald"><lucide-icon [img]="PieChart" [size]="16" /></span>
              <div>
                <h2>{{ paymentDonutItems().length > 0 ? 'Payment & Stock Mix' : 'Inventory Health Mix' }}</h2>
                <small>{{ paymentDonutItems().length > 0 ? 'This month collections by channel' : 'Catalog stock readiness snapshot' }}</small>
              </div>
            </div>
          </div>
          @if (paymentDonutItems().length > 0) {
            <app-donut-chart
              [items]="paymentDonutItems()"
              centerLabel="Collected"
              [isCurrency]="true"
              [size]="164"
              [thickness]="22"
              ariaLabel="Payment method share" />
          } @else {
            <app-donut-chart
              [items]="stockHealthItems()"
              centerLabel="SKUs"
              centerSubtext="Catalog"
              [isCurrency]="false"
              [size]="164"
              [thickness]="22"
              emptyText="Add products to see stock health."
              ariaLabel="Inventory stock health chart" />
          }
        </div>
      </div>

      <!-- Goal & Stock Pulse Row -->
      <div class="pulse-grid">
        <div class="card target-card">
          <div class="target-body">
            @if ((summary()!.monthlySalesTarget ?? 0) > 0) {
              <app-radial-gauge
                [percentage]="targetProgressPct()"
                [size]="104"
                [strokeWidth]="11"
                [color]="goalColors().color"
                [accentColor]="goalColors().accent"
                [valueText]="targetProgressPct() >= 100 ? 'Achieved' : 'of Goal'" />
            }
            <div class="target-copy">
              <div class="target-head">
                <div>
                  <span class="target-title"><lucide-icon [img]="Target" [size]="16" /> Monthly Sales Goal &amp; Outflow</span>
                  @if ((summary()!.monthlySalesTarget ?? 0) > 0) {
                    <small>
                      {{ summary()!.monthSales | inr:true }} achieved of {{ summary()!.monthlySalesTarget! | inr:true }} target
                    </small>
                  } @else {
                    <small>Set a monthly revenue goal in Store Settings to unlock your live progress ring.</small>
                  }
                </div>
                @if (auth.hasPermission('settings.edit')) {
                  <a routerLink="/app/settings" class="btn btn-outline btn-sm">
                    {{ (summary()!.monthlySalesTarget ?? 0) > 0 ? 'Update Goal' : 'Set Target' }}
                  </a>
                }
              </div>

              <div class="target-stats">
                <div class="stat-chip" [class.rose]="(summary()!.currentMonthExpenses ?? 0) > 0">
                  <small>This Month Expenses</small>
                  <strong [class.val-neg]="(summary()!.currentMonthExpenses ?? 0) > 0">{{ (summary()!.currentMonthExpenses ?? 0) | inr:true }}</strong>
                </div>
                @if ((summary()!.monthlySalesTarget ?? 0) > 0) {
                  <div class="stat-chip" [class.emerald]="summary()!.monthSales >= summary()!.monthlySalesTarget!" [class.indigo]="summary()!.monthSales < summary()!.monthlySalesTarget!">
                    <small>{{ summary()!.monthSales >= summary()!.monthlySalesTarget! ? 'Above Goal' : 'Remaining to Goal' }}</small>
                    <strong>{{ Math.abs(summary()!.monthlySalesTarget! - summary()!.monthSales) | inr:true }}</strong>
                  </div>
                }
              </div>
            </div>
          </div>
        </div>

        @if (paymentDonutItems().length > 0 && stockHealthItems().length > 0) {
          <div class="card chart-card">
            <div class="card-head" style="margin-bottom: 0.75rem">
              <div class="title-with-ico">
                <span class="head-ico amber"><lucide-icon [img]="Boxes" [size]="16" /></span>
                <div>
                  <h2>Stock Health Snapshot</h2>
                  <small>Healthy vs Low-Stock vs Expiring SKUs</small>
                </div>
              </div>
            </div>
            <app-donut-chart
              [items]="stockHealthItems()"
              centerLabel="Active"
              centerSubtext="SKUs"
              [compact]="true"
              [isCurrency]="false"
              [size]="136"
              [thickness]="19"
              ariaLabel="Stock health breakdown" />
          </div>
        } @else if (topProductBars().length > 0) {
          <div class="card chart-card">
            <div class="card-head" style="margin-bottom: 0.75rem">
              <div class="title-with-ico">
                <span class="head-ico violet"><lucide-icon [img]="BarChart3" [size]="16" /></span>
                <div>
                  <h2>Top Products This Month</h2>
                  <small>Ranked by net billed value</small>
                </div>
              </div>
            </div>
            <app-hbar-chart
              [items]="topProductBars()"
              [maxItems]="4"
              [isCurrency]="true"
              ariaLabel="Top selling products this month" />
          </div>
        }
      </div>

      @if (aiInsights()) {
        <div class="card ai-dash-card">
          <div class="ai-dash-head">
            <div class="ai-title">
              <span class="ai-pill"><lucide-icon [img]="Sparkles" [size]="15" /> AI Business Intelligence</span>
              @if (aiInsights()!.peakSalesDayLabel) {
                <small>Peak trading day: {{ aiInsights()!.peakSalesDayLabel }}</small>
              }
            </div>
            <div class="ai-forecast-stat">
              <small>Next 7d Sales Forecast</small>
              <strong>{{ aiInsights()!.projectedNext7DaysRevenue | inr:true }}</strong>
              <span class="trend-badge" [class.up]="aiInsights()!.trendDirection === 'Up'" [class.down]="aiInsights()!.trendDirection === 'Down'">
                {{ aiInsights()!.trendDirection }} ({{ aiInsights()!.weekOverWeekChangePercent > 0 ? '+' : '' }}{{ aiInsights()!.weekOverWeekChangePercent }}%)
              </span>
            </div>
          </div>

          <div class="ai-dash-grid">
            <ul class="ai-bullets">
              @for (b of aiInsights()!.executiveSummaryBullets; track $index) {
                <li>{{ b }}</li>
              }
            </ul>

            @if (aiInsights()!.alerts.length > 0) {
              <div class="ai-alerts">
                @for (alert of aiInsights()!.alerts; track alert.title) {
                  <a [routerLink]="alert.actionRoute" class="ai-alert-chip" [class]="'ai-alert-chip sev-' + alert.severity">
                    <strong>{{ alert.title }}</strong>
                    <small>{{ alert.detail }}</small>
                  </a>
                }
              </div>
            }
          </div>
        </div>
      }

      <div class="dash-grid">
        <div class="card">
          <div class="card-head">
            <h2>Recent Invoices</h2>
            <a routerLink="/app/invoices" class="link-btn">View all</a>
          </div>
          @if (summary()!.recentInvoices.length === 0) {
            <p class="empty">No invoices created yet. Open POS Billing to generate your first bill.</p>
          } @else {
            <div class="table-wrapper">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Invoice #</th>
                    <th>Customer</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  @for (inv of summary()!.recentInvoices; track inv.id) {
                    <tr>
                      <td>
                        <strong>{{ inv.invoiceNumber }}</strong>
                        <div class="sub">{{ inv.invoiceDate | date:'dd MMM, h:mm a' }}</div>
                      </td>
                      <td>{{ inv.customerName }}</td>
                      <td>
                        <span class="badge" [class]="paymentBadgeClass(inv.paymentMethodsSummary)">
                          {{ inv.paymentMethodsSummary }}
                        </span>
                      </td>
                      <td>
                        <span class="badge" [class.badge-success]="inv.status === 'Paid'" [class.badge-danger]="inv.status === 'Cancelled'" [class.badge-warning]="inv.status !== 'Paid' && inv.status !== 'Cancelled'">
                          {{ inv.status }}
                        </span>
                      </td>
                      <td><strong>{{ inv.grandTotal | inr:true }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

        <div class="card">
          <div class="card-head">
            <h2>{{ shopProfile.showExpiryControls() ? 'Low-Stock & Expiry Alerts' : 'Low-Stock Alerts' }}</h2>
            <a routerLink="/app/products" class="link-btn">Manage catalog</a>
          </div>
          @if (shopProfile.showExpiryControls() && (summary()!.expiringProducts ?? []).length > 0) {
            <div class="low-list" style="margin-bottom:0.85rem">
              @for (p of summary()!.expiringProducts!; track p.id) {
                <div class="low-item exp-item">
                  <div>
                    <strong>{{ p.name }}</strong>
                    <small>{{ p.batchNumber ? 'Batch ' + p.batchNumber + ' • ' : '' }}Exp: {{ p.expiryDate }}</small>
                  </div>
                  <span class="badge badge-danger">
                    <lucide-icon [img]="AlertTriangle" [size]="13" />
                    {{ p.isExpired ? 'Expired' : 'Expiring Soon' }}
                  </span>
                </div>
              }
            </div>
          }
          @if (summary()!.lowStockProducts.length === 0) {
            <p class="empty">All active products are above reorder levels.</p>
          } @else {
            <div class="low-list">
              @for (p of summary()!.lowStockProducts; track p.id) {
                <div class="low-item">
                  <div>
                    <strong>{{ p.name }}</strong>
                    <small>{{ p.categoryName }} • Reorder at {{ p.reorderLevel }} {{ p.unit }}</small>
                  </div>
                  <span class="badge badge-warning">
                    <lucide-icon [img]="AlertTriangle" [size]="13" />
                    {{ p.currentStock }} {{ p.unit }}
                  </span>
                </div>
              }
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: [`
    .page-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.85rem;
      margin-bottom: 1.1rem;

      h1 { margin: 0 0 0.2rem; font-size: 1.5rem; color: #0f172a; }
      p { margin: 0; color: #64748b; font-size: 0.9rem; }

      @media (max-width: 640px) {
        flex-direction: column;
        align-items: stretch;
        gap: 0.65rem;
        margin-bottom: 0.9rem;
        h1 { font-size: 1.25rem; }
        p { font-size: 0.82rem; }
      }
    }

    .head-controls {
      display: flex;
      gap: 0.65rem;
      align-items: center;
      flex-wrap: wrap;

      .outlet-select {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        font-size: 0.84rem;
        font-weight: 600;
        color: #475569;
        select { width: auto; min-width: 165px; }
      }

      @media (max-width: 640px) {
        width: 100%;
        .outlet-select {
          flex: 1;
          min-width: 0;
          select { width: 100%; min-width: 0; flex: 1; }
        }
        .new-bill-btn { width: 100%; justify-content: center; }
      }
    }

    .quick-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.55rem;
      margin-bottom: 1.1rem;

      @media (max-width: 640px) {
        flex-wrap: nowrap;
        overflow-x: auto;
        padding-bottom: 0.25rem;
        margin-bottom: 0.85rem;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        &::-webkit-scrollbar { display: none; }
      }
    }

    .onboarding-card {
      margin-bottom: 1.25rem;
      background: linear-gradient(135deg, #ffffff 0%, #eef2ff 60%, #f0fdf4 100%);
      border-color: #c7d2fe;
    }
    .onb-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.75rem;
      margin-bottom: 0.6rem;
      h2 { margin: 0.3rem 0 0; font-size: 1.05rem; color: #0f172a; }
    }
    .onb-pill {
      display: inline-block;
      padding: 0.16rem 0.6rem;
      border-radius: 999px;
      background: #4f46e5;
      color: #ffffff;
      font-size: 0.72rem;
      font-weight: 700;
    }
    .onb-track {
      height: 7px;
      border-radius: 999px;
      background: #e2e8f0;
      overflow: hidden;
      margin-bottom: 0.9rem;
    }
    .onb-fill {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #4f46e5, #059669);
      transition: width 0.35s ease;
    }
    .onb-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0.7rem;
      @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); }
      @media (max-width: 560px) { grid-template-columns: 1fr; }
    }
    .onb-step {
      display: flex;
      align-items: flex-start;
      gap: 0.55rem;
      padding: 0.65rem 0.75rem;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      color: #334155;
      transition: border-color 0.14s ease, transform 0.14s ease;

      lucide-icon { color: #94a3b8; flex-shrink: 0; margin-top: 2px; }
      strong { display: block; font-size: 0.84rem; color: #0f172a; }
      small { display: block; font-size: 0.74rem; color: #64748b; }

      &:hover { border-color: #4f46e5; transform: translateY(-1px); }
      &.done {
        border-color: #a7f3d0;
        background: #ecfdf5;
        lucide-icon { color: #059669; }
        strong { color: #065f46; }
      }
    }

    .quick-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      flex-shrink: 0;
      white-space: nowrap;
      padding: 0.4rem 0.85rem 0.4rem 0.48rem;
      border-radius: 999px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      color: #1e293b;
      font-size: 0.83rem;
      font-weight: 600;
      transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;

      .pill-ico {
        width: 24px;
        height: 24px;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      &.pill-indigo .pill-ico { background: #e0e7ff; color: #4338ca; }
      &.pill-sky .pill-ico { background: #e0f2fe; color: #0369a1; }
      &.pill-amber .pill-ico { background: #fef3c7; color: #b45309; }
      &.pill-emerald .pill-ico { background: #d1fae5; color: #047857; }

      &:hover {
        transform: translateY(-1px);
        box-shadow: 0 4px 10px rgba(15, 23, 42, 0.06);
        border-color: #6366f1;
      }
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1rem;
      margin-bottom: 1.25rem;

      @media (max-width: 1024px) { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
      @media (max-width: 480px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.6rem;
        .kpi-card {
          padding: 0.85rem;
          .kpi-top { font-size: 0.76rem; margin-bottom: 0.35rem; }
          .kpi-ico { width: 28px; height: 28px; border-radius: 8px; }
          strong { font-size: 1.18rem; }
          small { font-size: 0.72rem; }
        }
      }
    }

    .kpi-card {
      position: relative;
      overflow: hidden;
      border-top: 3px solid transparent;

      .kpi-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        color: #475569;
        font-size: 0.84rem;
        font-weight: 600;
        margin-bottom: 0.5rem;
      }

      .kpi-ico {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      strong {
        display: block;
        font-size: 1.55rem;
        color: #0f172a;
        margin-bottom: 0.25rem;
      }

      small { color: #64748b; font-size: 0.8rem; }
      small.warn { color: #d97706; font-weight: 600; }
      .val-neg { color: #dc2626 !important; font-weight: 700; }

      &.kpi-indigo {
        border-top-color: #4f46e5;
        background: linear-gradient(180deg, #ffffff 0%, #f5f7ff 100%);
        .kpi-ico { background: linear-gradient(135deg, #4f46e5, #4338ca); color: #ffffff; }
      }
      &.kpi-sky {
        border-top-color: #0284c7;
        background: linear-gradient(180deg, #ffffff 0%, #f0f9ff 100%);
        .kpi-ico { background: linear-gradient(135deg, #0284c7, #0369a1); color: #ffffff; }
      }
      &.kpi-emerald {
        border-top-color: #059669;
        background: linear-gradient(180deg, #ffffff 0%, #f0fdf8 100%);
        .kpi-ico { background: linear-gradient(135deg, #10b981, #059669); color: #ffffff; }
      }
      &.kpi-amber {
        border-top-color: #d97706;
        background: linear-gradient(180deg, #ffffff 0%, #fffbeb 100%);
        .kpi-ico { background: linear-gradient(135deg, #f59e0b, #d97706); color: #ffffff; }
      }
      &.kpi-danger {
        border-top-color: #dc2626;
        background: linear-gradient(180deg, #ffffff 0%, #fef2f2 100%);
        .kpi-ico { background: linear-gradient(135deg, #ef4444, #dc2626); color: #ffffff; }
      }
    }

    .charts-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.9fr);
      gap: 1.25rem;
      margin-bottom: 1.25rem;

      & > * { min-width: 0; }
      @media (max-width: 1080px) { grid-template-columns: minmax(0, 1fr); }
    }

    .pulse-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.9fr);
      gap: 1.25rem;
      margin-bottom: 1.25rem;

      & > * { min-width: 0; }
      @media (max-width: 1080px) { grid-template-columns: minmax(0, 1fr); }
      & > .target-card:only-child { grid-column: 1 / -1; }
    }

    .chart-card .card-head {
      margin-bottom: 0.9rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.6rem;
    }

    .title-with-ico {
      display: flex;
      align-items: center;
      gap: 0.65rem;

      h2 { margin: 0; font-size: 1.04rem; color: #0f172a; }
      small { display: block; font-size: 0.76rem; color: #64748b; }
    }

    .head-ico {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      &.indigo { background: #e0e7ff; color: #4338ca; }
      &.emerald { background: #d1fae5; color: #047857; }
      &.amber { background: #fef3c7; color: #b45309; }
      &.violet { background: #ede9fe; color: #6d28d9; }
    }

    .mini-seg {
      display: inline-flex;
      padding: 0.2rem;
      border-radius: 8px;
      background: #f1f5f9;
      gap: 0.15rem;

      button {
        border: none;
        background: transparent;
        padding: 0.25rem 0.6rem;
        border-radius: 6px;
        font-size: 0.75rem;
        font-weight: 600;
        color: #64748b;
        cursor: pointer;

        &.active {
          background: #ffffff;
          color: #4338ca;
          box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
        }
      }
    }

    .target-card {
      padding: 1.15rem 1.25rem;
      background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);
    }
    .target-body {
      display: flex;
      align-items: center;
      gap: 1.25rem;
      flex-wrap: wrap;
    }
    .target-copy {
      flex: 1;
      min-width: 220px;
    }
    .target-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-bottom: 0.85rem;
      small { display: block; color: #64748b; font-size: 0.8rem; margin-top: 0.2rem; }
    }
    .target-title {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-weight: 700;
      color: #0f172a;
      font-size: 0.98rem;
    }
    .target-stats {
      display: flex;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .stat-chip {
      flex: 1;
      min-width: 140px;
      padding: 0.55rem 0.8rem;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: #ffffff;

      small { display: block; font-size: 0.73rem; color: #64748b; font-weight: 600; }
      strong { font-size: 1rem; color: #0f172a; }

      &.rose { border-color: #fecdd3; background: #fff1f2; strong { color: #be123c; } }
      &.emerald { border-color: #a7f3d0; background: #ecfdf5; strong { color: #047857; } }
      &.indigo { border-color: #c7d2fe; background: #eef2ff; strong { color: #4338ca; } }
    }

    .dash-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.65fr);
      gap: 1.25rem;

      & > * { min-width: 0; max-width: 100%; }
      @media (max-width: 1024px) { grid-template-columns: minmax(0, 1fr); }
    }

    .dash-grid .data-table {
      th, td { white-space: nowrap; }
      td:nth-child(2) { white-space: normal; min-width: 110px; }
    }

    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 1rem;
      gap: 0.65rem;

      h2 { margin: 0; font-size: 1.08rem; color: #0f172a; }
      .link-btn { font-size: 0.85rem; font-weight: 600; color: #6d28d9; }
    }

    .sub { font-size: 0.76rem; color: #64748b; }
    .empty { color: #64748b; font-size: 0.9rem; margin: 0.5rem 0; }

    .low-list {
      display: flex;
      flex-direction: column;
      gap: 0.7rem;
    }

    .low-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      padding: 0.7rem 0.85rem;
      border-radius: 10px;
      background: #fffbeb;
      border: 1px solid #fde68a;

      &.exp-item {
        background: #fff1f2;
        border-color: #fecdd3;
        small { color: #9f1239; }
      }

      strong { display: block; font-size: 0.9rem; color: #0f172a; }
      small { font-size: 0.78rem; color: #78350f; }
    }

    .ai-dash-card {
      margin-bottom: 1.25rem;
      background: linear-gradient(135deg, #ffffff 0%, #f5f3ff 55%, #eff6ff 100%);
      border-color: #c7d2fe;
    }

    .ai-dash-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 0.85rem;
      padding-bottom: 0.75rem;
      border-bottom: 1px solid #e0e7ff;
    }

    .ai-title {
      .ai-pill {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        padding: 0.28rem 0.75rem;
        border-radius: 999px;
        background: linear-gradient(135deg, #6366f1, #8b5cf6);
        color: #ffffff;
        font-size: 0.78rem;
        font-weight: 700;
        margin-bottom: 0.35rem;
      }

      small { display: block; color: #5b21b6; font-size: 0.8rem; font-weight: 600; }
    }

    .ai-forecast-stat {
      text-align: right;
      small { display: block; font-size: 0.75rem; color: #64748b; }
      strong { font-size: 1.3rem; color: #0f172a; margin-right: 0.45rem; }
      .trend-badge {
        display: inline-block;
        padding: 0.16rem 0.55rem;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 700;
        background: #e2e8f0;
        color: #334155;

        &.up { background: #ecfdf5; color: #059669; }
        &.down { background: #fef2f2; color: #dc2626; }
      }

      @media (max-width: 600px) { text-align: left; }
    }

    .ai-dash-grid {
      display: grid;
      grid-template-columns: 1.1fr 0.9fr;
      gap: 1rem;
      @media (max-width: 900px) { grid-template-columns: 1fr; }
    }

    .ai-bullets {
      margin: 0;
      padding-left: 1.2rem;
      color: #334155;
      font-size: 0.86rem;
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }

    .ai-alerts {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }

    .ai-alert-chip {
      display: block;
      padding: 0.5rem 0.75rem;
      border-radius: 9px;
      border: 1px solid #e2e8f0;
      background: #ffffff;

      strong { display: block; font-size: 0.82rem; color: #0f172a; }
      small { display: block; font-size: 0.75rem; color: #475569; }

      &.sev-danger { border-color: #fecaca; background: #fef2f2; strong { color: #991b1b; } }
      &.sev-warning { border-color: #fde68a; background: #fffbeb; strong { color: #92400e; } }
      &.sev-info { border-color: #bae6fd; background: #f0f9ff; strong { color: #075985; } }
    }
  `]
})
export class DashboardComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(BillingApiService);
  readonly branchCtx = inject(BranchContextService);
  readonly shopProfile = inject(ShopProfileService);
  private readonly realtime = inject(RealtimeSyncService);

  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly summary = signal<DashboardSummary | null>(null);
  readonly monthlyReport = signal<SalesReport | null>(null);
  readonly aiInsights = signal<AiInsights | null>(null);
  readonly branchFilter = signal('');
  readonly trendMode = signal<'area' | 'bar'>('area');
  private lastSyncedAt = '';

  readonly ShoppingCart = ShoppingCart;
  readonly AlertTriangle = AlertTriangle;
  readonly TrendingUp = TrendingUp;
  readonly Receipt = Receipt;
  readonly Package = Package;
  readonly Users = Users;
  readonly BarChart3 = BarChart3;
  readonly Boxes = Boxes;
  readonly Sparkles = Sparkles;
  readonly Target = Target;
  readonly Activity = Activity;
  readonly PieChart = PieChart;
  readonly CheckCircle2 = CheckCircle2;
  readonly Circle = Circle;
  readonly X = X;
  readonly Math = Math;

  readonly onboardingDismissed = signal(false);

  readonly onboardingSteps = computed(() => {
    const s = this.summary();
    if (!s) return [];
    const bizId = this.auth.user()?.businessId ?? 'default';
    let settingsDone = (s.monthlySalesTarget ?? 0) > 0;
    try {
      if (localStorage.getItem(`aknova_settings_done:${bizId}`) === '1') settingsDone = true;
    } catch { /* ignore */ }
    return [
      {
        title: 'Add Products / Starter Pack',
        subtitle: s.totalProducts > 0 ? `${s.totalProducts} SKU(s) ready` : 'Load Kirana, Textile, or Pharmacy pack',
        route: '/app/products',
        done: s.totalProducts > 0
      },
      {
        title: 'Create First POS Bill',
        subtitle: s.monthInvoices > 0 || s.recentInvoices.length > 0 ? 'Billing active!' : 'Generate & print your first receipt',
        route: '/app/pos',
        done: s.monthInvoices > 0 || s.recentInvoices.length > 0
      },
      {
        title: 'Add a Customer Profile',
        subtitle: s.totalCustomers > 0 ? `${s.totalCustomers} customer(s) saved` : 'Track repeat buyers & WhatsApp bills',
        route: '/app/customers',
        done: s.totalCustomers > 0
      },
      {
        title: 'Configure Store & UPI QR',
        subtitle: settingsDone ? 'Store profile configured' : 'Set shop type, logo, GST & UPI ID',
        route: '/app/settings',
        done: settingsDone
      }
    ];
  });

  readonly onboardingDoneCount = computed(() => this.onboardingSteps().filter((st) => st.done).length);
  readonly showOnboardingCard = computed(() =>
    !this.onboardingDismissed() && this.onboardingSteps().length > 0 && this.onboardingDoneCount() < this.onboardingSteps().length
  );

  private readonly shortDateFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short' });

  readonly targetProgressPct = computed(() => {
    const s = this.summary();
    const target = s?.monthlySalesTarget ?? 0;
    if (!s || target <= 0) return 0;
    return Math.round((s.monthSales / target) * 100);
  });

  readonly goalColors = computed(() => getGoalColors(this.targetProgressPct()));

  readonly trendPoints = computed<TrendChartPoint[]>(() => {
    const series = this.monthlyReport()?.dailySeries ?? [];
    return series.slice(-14).map((d) => {
      const parsed = new Date(d.date);
      const label = Number.isNaN(parsed.getTime()) ? d.date : this.shortDateFmt.format(parsed);
      return {
        label,
        value: d.totalSales,
        secondaryLabel: `${d.invoiceCount} bill(s)`
      };
    });
  });

  readonly paymentDonutItems = computed<DonutChartItem[]>(() => {
    const list = this.monthlyReport()?.paymentBreakdown ?? [];
    return list
      .filter((p) => p.amount > 0)
      .map((p, idx) => ({
        label: p.paymentMethod,
        value: p.amount,
        subtitle: `${p.count} txns`,
        color: getPaymentMethodColor(p.paymentMethod, idx)
      }));
  });

  readonly stockHealthItems = computed<DonutChartItem[]>(() => {
    const s = this.summary();
    if (!s || s.totalProducts <= 0) return [];
    const low = Math.max(0, s.lowStockCount);
    const exp = this.shopProfile.showExpiryControls() ? Math.max(0, s.expiringSoonCount ?? 0) : 0;
    const healthy = Math.max(0, s.totalProducts - low - exp);
    return [
      { label: 'Healthy Stock', value: healthy, subtitle: 'Above reorder level', color: SEMANTIC_COLORS.positive },
      { label: 'Low Stock', value: low, subtitle: 'Needs restocking', color: SEMANTIC_COLORS.warning },
      { label: 'Expiring Soon', value: exp, subtitle: 'Batch expiry check', color: SEMANTIC_COLORS.negative }
    ].filter((item) => item.value > 0);
  });

  readonly topProductBars = computed<HBarChartItem[]>(() => {
    const prods = this.monthlyReport()?.topProducts ?? [];
    return prods.slice(0, 4).map((p, idx) => ({
      label: p.productName,
      value: p.revenue,
      subLabel: `${p.quantitySold} units sold`,
      color: pickChartColor(idx)
    }));
  });

  constructor() {
    effect(() => {
      const evt = this.realtime.lastEvent();
      if (evt && evt.occurredAtUtc !== this.lastSyncedAt && (evt.eventType.startsWith('invoice.') || evt.eventType.startsWith('stock.'))) {
        this.lastSyncedAt = evt.occurredAtUtc;
        this.api.clearCache();
        this.loadDashboard();
      }
    }, { allowSignalWrites: true });
  }

  ngOnInit(): void {
    const bizId = this.auth.user()?.businessId ?? 'default';
    try {
      this.onboardingDismissed.set(localStorage.getItem(`aknova_onboarding_dismissed:${bizId}`) === '1');
    } catch { /* ignore */ }
    const lockedId = this.branchCtx.isBranchLocked() ? this.branchCtx.selectedBranchId() : null;
    if (lockedId) this.branchFilter.set(lockedId);
    this.loadDashboard();
  }

  dismissOnboarding(): void {
    this.onboardingDismissed.set(true);
    const bizId = this.auth.user()?.businessId ?? 'default';
    try {
      localStorage.setItem(`aknova_onboarding_dismissed:${bizId}`, '1');
    } catch { /* ignore */ }
  }

  paymentBadgeClass(methodSummary: string): string {
    const m = methodSummary.toLowerCase();
    if (m.includes('upi')) return 'badge-indigo';
    if (m.includes('cash')) return 'badge-teal';
    if (m.includes('card')) return 'badge-sky';
    return 'badge-purple';
  }

  loadDashboard(): void {
    this.loading.set(true);
    this.loadError.set(false);
    const branchId = this.branchFilter();

    if (this.auth.hasFeature('ai') && this.auth.hasPermission('inventory.view')) {
      this.api.getAiInsights().subscribe({
        next: (ai) => this.aiInsights.set(ai),
        error: () => this.aiInsights.set(null)
      });
    } else {
      this.aiInsights.set(null);
    }

    if (this.auth.hasPermission('reports.view')) {
      const now = new Date();
      this.api.getMonthlyReport(now.getFullYear(), now.getMonth() + 1, branchId).subscribe({
        next: (rep) => this.monthlyReport.set(rep),
        error: () => this.monthlyReport.set(null)
      });
    } else {
      this.monthlyReport.set(null);
    }

    this.api.getDashboard(branchId).subscribe({
      next: (res) => {
        this.summary.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }
}
