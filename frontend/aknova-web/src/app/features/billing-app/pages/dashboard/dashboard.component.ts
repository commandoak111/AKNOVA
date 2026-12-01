import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, ShoppingCart, AlertTriangle, TrendingUp, Receipt, Package, Users } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { DashboardSummary } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, DatePipe, LucideAngularModule, InrCurrencyPipe],
  template: `
    <div class="page-head">
      <div>
        <h1>Business Dashboard</h1>
        <p>Live overview of today's billing, monthly revenue, and stock health.</p>
      </div>
      <a routerLink="/app/pos" class="btn btn-primary">
        <lucide-icon [img]="ShoppingCart" [size]="16" />
        <span>Create New Bill</span>
      </a>
    </div>

    @if (loading()) {
      <div class="card">Loading dashboard metrics...</div>
    } @else if (summary()) {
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
          <small>Saved customer profiles</small>
        </div>
      </div>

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
            <h2>Low-Stock Alerts</h2>
            <a routerLink="/app/inventory" class="link-btn">Manage stock</a>
          </div>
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
  `]
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(BillingApiService);

  readonly loading = signal(true);
  readonly summary = signal<DashboardSummary | null>(null);

  readonly ShoppingCart = ShoppingCart;
  readonly AlertTriangle = AlertTriangle;
  readonly TrendingUp = TrendingUp;
  readonly Receipt = Receipt;
  readonly Package = Package;
  readonly Users = Users;

  ngOnInit(): void {
    this.api.getDashboard().subscribe({
      next: (res) => {
        this.summary.set(res);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }
}

