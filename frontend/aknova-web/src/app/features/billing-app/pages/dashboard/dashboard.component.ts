import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, ShoppingCart, AlertTriangle, TrendingUp, Receipt, Package, Users, BarChart3, Boxes, Sparkles, Target } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { RealtimeSyncService } from '../../../../core/services/realtime-sync.service';
import { AiInsights, DashboardSummary } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe],
  template: `
    <div class="page-head">
      <div>
        <h1>Business Dashboard</h1>
        <p>Live overview of today's billing, monthly revenue, and stock health.</p>
      </div>
      <div style="display:flex;gap:0.65rem;align-items:center;flex-wrap:wrap">
        @if (auth.hasFeature('branches') && branchCtx.branches().length > 0) {
          <label style="display:inline-flex;align-items:center;gap:0.4rem;font-size:0.84rem;font-weight:600;color:#475569">
            <span>Outlet</span>
            <select
              class="form-control"
              style="width:auto;min-width:170px"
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
          <a routerLink="/app/pos" class="btn btn-primary">
            <lucide-icon [img]="ShoppingCart" [size]="16" />
            <span>Create New Bill</span>
          </a>
        }
      </div>
    </div>

    @if (loading()) {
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
          <a routerLink="/app/pos" class="quick-pill">
            <lucide-icon [img]="ShoppingCart" [size]="15" />
            <span>New POS Bill</span>
          </a>
        }
        @if (auth.hasPermission('products.view')) {
          <a routerLink="/app/products" class="quick-pill">
            <lucide-icon [img]="Package" [size]="15" />
            <span>Products</span>
          </a>
        }
        @if (auth.hasPermission('inventory.view')) {
          <a routerLink="/app/inventory" class="quick-pill">
            <lucide-icon [img]="Boxes" [size]="15" />
            <span>Restock &amp; Stock Ledger</span>
          </a>
        }
        @if (auth.hasPermission('reports.view')) {
          <a routerLink="/app/reports" class="quick-pill">
            <lucide-icon [img]="BarChart3" [size]="15" />
            <span>Sales Report</span>
          </a>
        }
      </div>

      <div class="kpi-grid">
        <div class="card kpi-card">
          <div class="kpi-top">
            <span>Today's Sales</span>
            <lucide-icon [img]="TrendingUp" [size]="18" />
          </div>
          <strong>{{ summary()!.todaySales | inr:true }}</strong>
          <small>{{ summary()!.todayInvoices }} paid invoices today</small>
        </div>

        <div class="card kpi-card">
          <div class="kpi-top">
            <span>This Month</span>
            <lucide-icon [img]="Receipt" [size]="18" />
          </div>
          <strong>{{ summary()!.monthSales | inr:true }}</strong>
          <small>{{ summary()!.monthInvoices }} paid invoices this month</small>
        </div>

        <div class="card kpi-card">
          <div class="kpi-top">
            <span>Active Products</span>
            <lucide-icon [img]="Package" [size]="18" />
          </div>
          <strong>{{ summary()!.totalProducts }}</strong>
          <small [class.warn]="summary()!.lowStockCount > 0">
            {{ summary()!.lowStockCount }} low-stock alert(s)
          </small>
        </div>

        <div class="card kpi-card">
          <div class="kpi-top">
            <span>Customers</span>
            <lucide-icon [img]="Users" [size]="18" />
          </div>
          <strong>{{ summary()!.totalCustomers }}</strong>
          <small [class.warn]="summary()!.totalPendingDues > 0">
            @if (summary()!.totalPendingDues > 0) {
              Pending Credit: {{ summary()!.totalPendingDues | inr:true }} ({{ summary()!.pendingDueCustomers }})
            } @else {
              Saved customer profiles
            }
          </small>
        </div>
      </div>

      <div class="card target-card">
        <div class="target-head">
          <div>
            <span class="target-title"><lucide-icon [img]="Target" [size]="16" /> Monthly Sales Goal &amp; Outflow</span>
            @if ((summary()!.monthlySalesTarget ?? 0) > 0) {
              <small>
                {{ summary()!.monthSales | inr:true }} achieved of {{ summary()!.monthlySalesTarget! | inr:true }} target
                ({{ targetProgressPct() }}%)
              </small>
            } @else {
              <small>Set a monthly revenue goal in Store Settings to track counter pace.</small>
            }
          </div>
          <div class="target-stats">
            <div class="target-stat">
              <small>This Month Expenses</small>
              <strong style="color:#b91c1c">{{ (summary()!.currentMonthExpenses ?? 0) | inr:true }}</strong>
            </div>
            @if ((summary()!.monthlySalesTarget ?? 0) > 0) {
              <div class="target-stat">
                <small>{{ summary()!.monthSales >= summary()!.monthlySalesTarget! ? 'Above Goal' : 'Remaining' }}</small>
                <strong [style.color]="summary()!.monthSales >= summary()!.monthlySalesTarget! ? '#059669' : '#1e3a8a'">
                  {{ Math.abs(summary()!.monthlySalesTarget! - summary()!.monthSales) | inr:true }}
                </strong>
              </div>
            }
            @if (auth.hasPermission('settings.edit')) {
              <a routerLink="/app/settings" class="btn btn-outline btn-sm">
                {{ (summary()!.monthlySalesTarget ?? 0) > 0 ? 'Update Goal' : 'Set Target' }}
              </a>
            }
          </div>
        </div>
        @if ((summary()!.monthlySalesTarget ?? 0) > 0) {
          <div class="target-track">
            <div
              class="target-fill"
              [class.done]="targetProgressPct() >= 100"
              [style.width.%]="Math.min(100, targetProgressPct())"></div>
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
                      <td>{{ inv.paymentMethodsSummary }}</td>
                      <td>
                        <span class="badge" [class.badge-success]="inv.status === 'Paid'" [class.badge-danger]="inv.status === 'Cancelled'">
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
            <h2>Low-Stock &amp; Expiry Alerts</h2>
            <a routerLink="/app/products" class="link-btn">Manage catalog</a>
          </div>
          @if ((summary()!.expiringProducts ?? []).length > 0) {
            <div class="low-list" style="margin-bottom:0.85rem">
              @for (p of summary()!.expiringProducts!; track p.id) {
                <div class="low-item">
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
      gap: 1rem;
      margin-bottom: 1.5rem;

      h1 { margin: 0 0 0.25rem; font-size: 1.55rem; color: #0f172a; }
      p { margin: 0; color: #64748b; font-size: 0.92rem; }
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1rem;
      margin-bottom: 1.5rem;

      @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); }
      @media (max-width: 560px) { grid-template-columns: 1fr; }
    }

    .target-card {
      margin-bottom: 1.25rem;
      padding: 1rem 1.15rem;
    }
    .target-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.85rem;
      small { color: #64748b; font-size: 0.8rem; }
    }
    .target-title {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-weight: 700;
      color: #0f172a;
      font-size: 0.96rem;
      margin-right: 0.5rem;
    }
    .target-stats {
      display: flex;
      align-items: center;
      gap: 1.15rem;
      flex-wrap: wrap;
    }
    .target-stat {
      small { display: block; font-size: 0.72rem; color: #64748b; }
      strong { font-size: 1rem; }
    }
    .target-track {
      margin-top: 0.75rem;
      height: 10px;
      border-radius: 999px;
      background: #e2e8f0;
      overflow: hidden;
    }
    .target-fill {
      height: 100%;
      background: linear-gradient(90deg, #1e3a8a, #7c3aed);
      border-radius: 999px;
      transition: width 0.3s ease;
      &.done { background: linear-gradient(90deg, #059669, #10b981); }
    }

    .quick-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
      margin-bottom: 1.15rem;
    }

    .quick-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.45rem 0.85rem;
      border-radius: 999px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      color: #1e293b;
      font-size: 0.83rem;
      font-weight: 600;
      transition: border-color 0.14s ease, color 0.14s ease;

      &:hover {
        border-color: #6d28d9;
        color: #6d28d9;
      }
    }

    .kpi-card {
      .kpi-top {
        display: flex;
        justify-content: space-between;
        color: #64748b;
        font-size: 0.84rem;
        font-weight: 600;
        margin-bottom: 0.5rem;

        lucide-icon { color: #6d28d9; }
      }

      strong {
        display: block;
        font-size: 1.55rem;
        color: #0f172a;
        margin-bottom: 0.25rem;
      }

      small { color: #64748b; font-size: 0.8rem; }
      small.warn { color: #d97706; font-weight: 600; }
    }

    .dash-grid {
      display: grid;
      grid-template-columns: 1.35fr 0.65fr;
      gap: 1.25rem;

      @media (max-width: 1024px) { grid-template-columns: 1fr; }
    }

    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 1rem;

      h2 { margin: 0; font-size: 1.1rem; color: #0f172a; }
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

      strong { display: block; font-size: 0.9rem; color: #0f172a; }
      small { font-size: 0.78rem; color: #78350f; }
    }

    .ai-dash-card {
      margin-bottom: 1.5rem;
      background: linear-gradient(135deg, #ffffff 0%, #f5f3ff 100%);
      border-color: #ddd6fe;
    }

    .ai-dash-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 0.85rem;
      padding-bottom: 0.75rem;
      border-bottom: 1px solid #ede9fe;
    }

    .ai-title {
      .ai-pill {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        padding: 0.28rem 0.75rem;
        border-radius: 999px;
        background: #6d28d9;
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
  private readonly realtime = inject(RealtimeSyncService);

  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly summary = signal<DashboardSummary | null>(null);
  readonly aiInsights = signal<AiInsights | null>(null);
  readonly branchFilter = signal('');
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
  readonly Math = Math;

  readonly targetProgressPct = computed(() => {
    const s = this.summary();
    const target = s?.monthlySalesTarget ?? 0;
    if (!s || target <= 0) return 0;
    return Math.round((s.monthSales / target) * 100);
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
    const lockedId = this.branchCtx.isBranchLocked() ? this.branchCtx.selectedBranchId() : null;
    if (lockedId) this.branchFilter.set(lockedId);
    this.loadDashboard();
  }

  loadDashboard(): void {
    this.loading.set(true);
    this.loadError.set(false);
    if (this.auth.hasFeature('ai') && this.auth.hasPermission('inventory.view')) {
      this.api.getAiInsights().subscribe({
        next: (ai) => this.aiInsights.set(ai),
        error: () => this.aiInsights.set(null)
      });
    } else {
      this.aiInsights.set(null);
    }
    this.api.getDashboard(this.branchFilter()).subscribe({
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

