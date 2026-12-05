import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, Building2, CreditCard, Receipt, Inbox, PieChart, BarChart3, MessageSquare } from 'lucide-angular';
import { catchError, forkJoin, of } from 'rxjs';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { AdminBusiness, AdminEnquiry, PlatformStats } from '../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { DonutChartComponent, DonutChartItem } from '../../../shared/components/charts/donut-chart.component';
import { HorizontalBarChartComponent, HBarChartItem } from '../../../shared/components/charts/hbar-chart.component';
import { pickChartColor } from '../../../shared/components/charts/chart-palette';

@Component({
  selector: 'app-admin-overview',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideAngularModule, InrCurrencyPipe, DonutChartComponent, HorizontalBarChartComponent],
  template: `
    <div class="page-head">
      <h1>Platform Usage Statistics</h1>
      <p>Cross-tenant operational metrics, plan adoption, and enquiry health across all AKNOVA workspaces.</p>
    </div>

    @if (loadError()) {
      <div class="card load-error-card" style="margin-bottom: 1.25rem;">
        <div>
          <strong>Could not load platform statistics</strong>
          <small>The server took too long or returned an error. Please retry.</small>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
      </div>
    } @else if (loading()) {
      <div class="stats-grid">
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="card stat-card">
            <span class="skeleton skeleton-line" style="width: 60%; margin-bottom: 0.7rem;"></span>
            <span class="skeleton skeleton-title" style="margin-bottom: 0.5rem;"></span>
            <span class="skeleton skeleton-line" style="width: 75%;"></span>
          </div>
        }
      </div>
    } @else if (stats()) {
      <div class="stats-grid">
        <div class="card stat-card stat-indigo">
          <div class="stat-top"><span>Registered Businesses</span><span class="stat-ico"><lucide-icon [img]="Building2" [size]="17" /></span></div>
          <strong>{{ stats()!.totalBusinesses }}</strong>
          <small>{{ stats()!.activeBusinesses }} active workspaces</small>
        </div>

        <div class="card stat-card stat-emerald">
          <div class="stat-top"><span>Active Subscriptions</span><span class="stat-ico"><lucide-icon [img]="CreditCard" [size]="17" /></span></div>
          <strong>{{ stats()!.activeSubscriptions }}</strong>
          <small>{{ stats()!.totalUsers }} platform user accounts</small>
        </div>

        <div class="card stat-card stat-violet">
          <div class="stat-top"><span>Platform Billed Volume</span><span class="stat-ico"><lucide-icon [img]="Receipt" [size]="17" /></span></div>
          <strong>{{ stats()!.platformBilledVolume | inr }}</strong>
          <small>{{ stats()!.totalInvoices }} total invoices processed</small>
        </div>

        <div class="card stat-card" [class.stat-amber]="stats()!.openEnquiries > 0" [class.stat-emerald]="stats()!.openEnquiries === 0">
          <div class="stat-top"><span>Open Enquiries</span><span class="stat-ico"><lucide-icon [img]="Inbox" [size]="17" /></span></div>
          <strong>{{ stats()!.openEnquiries }}</strong>
          <small>{{ stats()!.openEnquiries === 0 ? 'All enquiries resolved' : stats()!.totalEnquiries + ' total enquiries submitted' }}</small>
        </div>
      </div>

      <div class="telemetry-grid">
        <div class="card chart-card">
          <h2><lucide-icon [img]="PieChart" [size]="17" /> Plan Distribution Mix</h2>
          <app-donut-chart
            [items]="planDistributionItems()"
            centerLabel="Tenants"
            [isCurrency]="false"
            [size]="164"
            [thickness]="22"
            emptyText="No active tenant plans recorded yet."
            ariaLabel="Tenant subscription plan mix" />
        </div>

        <div class="card chart-card">
          <h2><lucide-icon [img]="MessageSquare" [size]="17" /> Enquiry Pipeline Health</h2>
          <app-donut-chart
            [items]="enquiryPipelineItems()"
            centerLabel="Leads"
            [isCurrency]="false"
            [size]="164"
            [thickness]="22"
            emptyText="No enquiries submitted yet."
            ariaLabel="Enquiry status distribution" />
        </div>
      </div>

      @if (topTenantsBars().length > 0) {
        <div class="card" style="margin-bottom: 1.25rem;">
          <h2><lucide-icon [img]="BarChart3" [size]="17" /> Top Tenant Workspaces by Billed Volume</h2>
          <app-hbar-chart
            [items]="topTenantsBars()"
            [maxItems]="6"
            [isCurrency]="true"
            ariaLabel="Top tenant workspaces by billed volume" />
        </div>
      }

      <div class="quick-links">
        <a routerLink="/admin/businesses" class="card quick-card q-indigo">
          <span class="q-badge">Tenants</span>
          <h3>Manage Businesses</h3>
          <p>Inspect tenant activity and activate or suspend workspaces.</p>
        </a>
        <a routerLink="/admin/plans" class="card quick-card q-emerald">
          <span class="q-badge">Plans</span>
          <h3>Plans &amp; Subscriptions</h3>
          <p>Update pricing tiers, user caps, and product limits.</p>
        </a>
        <a routerLink="/admin/enquiries" class="card quick-card q-amber">
          <span class="q-badge">Leads</span>
          <h3>Support &amp; Lead Enquiries</h3>
          <p>Review website project quotes, demo requests, and support tickets.</p>
        </a>
        <a routerLink="/admin/config" class="card quick-card q-violet">
          <span class="q-badge">CMS</span>
          <h3>Site Config &amp; Packages</h3>
          <p>Edit public brand contact details, banner text, and website development packages.</p>
        </a>
      </div>
    }
  `,
  styles: [`
    .page-head { margin-bottom: 1.5rem; h1 { margin: 0 0 0.2rem; font-size: 1.55rem; color: #0f172a; } p { margin: 0; color: #64748b; } }
    .stats-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1.25rem; @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); } @media (max-width: 560px) { grid-template-columns: 1fr; } }
    .stat-card {
      border-top: 3px solid transparent;
      .stat-top { display: flex; justify-content: space-between; align-items: center; color: #475569; font-size: 0.84rem; font-weight: 600; margin-bottom: 0.5rem; }
      .stat-ico { width: 32px; height: 32px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; color: #fff; }
      strong { display: block; font-size: 1.55rem; color: #0f172a; margin-bottom: 0.25rem; }
      small { color: #64748b; font-size: 0.8rem; }

      &.stat-indigo { border-top-color: #6366f1; background: linear-gradient(180deg, #fff 0%, #f5f7ff 100%); .stat-ico { background: linear-gradient(135deg, #6366f1, #4f46e5); } }
      &.stat-emerald { border-top-color: #10b981; background: linear-gradient(180deg, #fff 0%, #ecfdf5 100%); .stat-ico { background: linear-gradient(135deg, #10b981, #059669); } }
      &.stat-violet { border-top-color: #8b5cf6; background: linear-gradient(180deg, #fff 0%, #f5f3ff 100%); .stat-ico { background: linear-gradient(135deg, #8b5cf6, #6d28d9); } }
      &.stat-amber { border-top-color: #f59e0b; background: linear-gradient(180deg, #fff 0%, #fffbeb 100%); .stat-ico { background: linear-gradient(135deg, #f59e0b, #d97706); } }
    }
    .telemetry-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 1.25rem;
      margin-bottom: 1.25rem;
      @media (max-width: 900px) { grid-template-columns: 1fr; }
    }
    .chart-card h2, .card h2 {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      margin: 0 0 0.9rem;
      font-size: 1.02rem;
      color: #0f172a;
      lucide-icon { color: #6366f1; }
    }
    .quick-links { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; @media (max-width: 1100px) { grid-template-columns: repeat(2, 1fr); } @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .quick-card {
      border-left: 3px solid #cbd5e1;
      transition: transform 0.14s ease, border-color 0.15s ease, box-shadow 0.15s ease;
      &:hover { transform: translateY(-2px); box-shadow: 0 8px 20px rgba(15, 23, 42, 0.06); }
      .q-badge { display: inline-block; padding: 0.12rem 0.5rem; border-radius: 999px; font-size: 0.7rem; font-weight: 700; margin-bottom: 0.45rem; background: #f1f5f9; color: #334155; }
      h3 { margin: 0 0 0.35rem; color: #0f172a; font-size: 1.02rem; }
      p { margin: 0; color: #475569; font-size: 0.85rem; }

      &.q-indigo { border-left-color: #6366f1; .q-badge { background: #e0e7ff; color: #4338ca; } }
      &.q-emerald { border-left-color: #10b981; .q-badge { background: #d1fae5; color: #047857; } }
      &.q-amber { border-left-color: #f59e0b; .q-badge { background: #fef3c7; color: #b45309; } }
      &.q-violet { border-left-color: #8b5cf6; .q-badge { background: #ede9fe; color: #6d28d9; } }
    }
  `]
})
export class AdminOverviewComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  readonly stats = signal<PlatformStats | null>(null);
  readonly businesses = signal<AdminBusiness[]>([]);
  readonly enquiries = signal<AdminEnquiry[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);

  readonly Building2 = Building2;
  readonly CreditCard = CreditCard;
  readonly Receipt = Receipt;
  readonly Inbox = Inbox;
  readonly PieChart = PieChart;
  readonly BarChart3 = BarChart3;
  readonly MessageSquare = MessageSquare;

  readonly planDistributionItems = computed<DonutChartItem[]>(() => {
    const counts = new Map<string, number>();
    for (const b of this.businesses()) {
      const plan = b.planName?.trim() || 'Trial / Unassigned';
      counts.set(plan, (counts.get(plan) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], idx) => ({
        label,
        value,
        subtitle: `${value} workspace(s)`,
        color: pickChartColor(idx)
      }));
  });

  readonly enquiryPipelineItems = computed<DonutChartItem[]>(() => {
    const list = this.enquiries();
    const newCount = list.filter((e) => e.status === 'New').length;
    const progCount = list.filter((e) => e.status === 'InProgress').length;
    const resCount = list.filter((e) => e.status === 'Resolved').length;
    return [
      { label: 'New', value: newCount, subtitle: 'Awaiting review', color: '#d97706' },
      { label: 'In Progress', value: progCount, subtitle: 'Follow-up active', color: '#0284c7' },
      { label: 'Resolved', value: resCount, subtitle: 'Closed leads', color: '#059669' }
    ].filter((i) => i.value > 0);
  });

  readonly topTenantsBars = computed<HBarChartItem[]>(() => {
    return [...this.businesses()]
      .filter((b) => (b.billedVolume ?? 0) > 0)
      .sort((a, b) => (b.billedVolume ?? 0) - (a.billedVolume ?? 0))
      .slice(0, 6)
      .map((b, idx) => ({
        label: b.name,
        value: b.billedVolume ?? 0,
        subLabel: `${b.city} • ${b.invoiceCount} bills`,
        badge: b.planName ?? undefined,
        color: pickChartColor(idx)
      }));
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    forkJoin({
      stats: this.api.getStats(),
      businesses: this.api.getBusinesses().pipe(catchError(() => of([] as AdminBusiness[]))),
      enquiries: this.api.getEnquiries().pipe(catchError(() => of([] as AdminEnquiry[])))
    }).subscribe({
      next: ({ stats, businesses, enquiries }) => {
        this.stats.set(stats);
        this.businesses.set(businesses);
        this.enquiries.set(enquiries);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }
}
