import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, Building2, CreditCard, Receipt, Inbox } from 'lucide-angular';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { PlatformStats } from '../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';

@Component({
  selector: 'app-admin-overview',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideAngularModule, InrCurrencyPipe],
  template: `
    <div class="page-head">
      <h1>Platform Usage Statistics</h1>
      <p>Cross-tenant operational metrics across all AKNOVA SaaS workspaces.</p>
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
        <div class="card stat-card">
          <div class="stat-top"><span>Registered Businesses</span><lucide-icon [img]="Building2" [size]="18" /></div>
          <strong>{{ stats()!.totalBusinesses }}</strong>
          <small>{{ stats()!.activeBusinesses }} active workspaces</small>
        </div>

        <div class="card stat-card">
          <div class="stat-top"><span>Active Subscriptions</span><lucide-icon [img]="CreditCard" [size]="18" /></div>
          <strong>{{ stats()!.activeSubscriptions }}</strong>
          <small>{{ stats()!.totalUsers }} platform user accounts</small>
        </div>

        <div class="card stat-card">
          <div class="stat-top"><span>Platform Billed Volume</span><lucide-icon [img]="Receipt" [size]="18" /></div>
          <strong>{{ stats()!.platformBilledVolume | inr }}</strong>
          <small>{{ stats()!.totalInvoices }} total invoices processed</small>
        </div>

        <div class="card stat-card">
          <div class="stat-top"><span>Open Enquiries</span><lucide-icon [img]="Inbox" [size]="18" /></div>
          <strong>{{ stats()!.openEnquiries }}</strong>
          <small>{{ stats()!.totalEnquiries }} total enquiries submitted</small>
        </div>
      </div>

      <div class="quick-links">
        <a routerLink="/admin/businesses" class="card quick-card">
          <h3>Manage Businesses</h3>
          <p>Inspect tenant activity and activate or suspend workspaces.</p>
        </a>
        <a routerLink="/admin/plans" class="card quick-card">
          <h3>Plans &amp; Subscriptions</h3>
          <p>Update pricing tiers, user caps, and product limits.</p>
        </a>
        <a routerLink="/admin/enquiries" class="card quick-card">
          <h3>Support &amp; Lead Enquiries</h3>
          <p>Review website project quotes, demo requests, and support tickets.</p>
        </a>
        <a routerLink="/admin/config" class="card quick-card">
          <h3>Site Config &amp; Packages</h3>
          <p>Edit public brand contact details, banner text, and website development packages.</p>
        </a>
      </div>
    }
  `,
  styles: [`
    .page-head { margin-bottom: 1.5rem; h1 { margin: 0 0 0.2rem; font-size: 1.55rem; color: #0f172a; } p { margin: 0; color: #64748b; } }
    .stats-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1.5rem; @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); } @media (max-width: 560px) { grid-template-columns: 1fr; } }
    .stat-card {
      .stat-top { display: flex; justify-content: space-between; color: #64748b; font-size: 0.84rem; font-weight: 600; margin-bottom: 0.5rem; lucide-icon { color: #1e3a8a; } }
      strong { display: block; font-size: 1.6rem; color: #0f172a; margin-bottom: 0.25rem; }
      small { color: #64748b; font-size: 0.8rem; }
    }
    .quick-links { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; @media (max-width: 900px) { grid-template-columns: 1fr; } }
    .quick-card {
      transition: border-color 0.15s ease;
      &:hover { border-color: #6d28d9; }
      h3 { margin: 0 0 0.35rem; color: #0f172a; font-size: 1.05rem; }
      p { margin: 0; color: #475569; font-size: 0.88rem; }
    }
  `]
})
export class AdminOverviewComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  readonly stats = signal<PlatformStats | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);

  readonly Building2 = Building2;
  readonly CreditCard = CreditCard;
  readonly Receipt = Receipt;
  readonly Inbox = Inbox;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getStats().subscribe({
      next: (res) => {
        this.stats.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }
}
