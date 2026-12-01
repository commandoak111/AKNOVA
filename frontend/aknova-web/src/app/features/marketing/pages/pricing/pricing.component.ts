import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, Check, ArrowRight } from 'lucide-angular';
import { SiteConfigService } from '../../../../core/services/site-config.service';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';

@Component({
  selector: 'app-pricing',
  standalone: true,
  imports: [RouterLink, LucideAngularModule, InrCurrencyPipe],
  template: `
    <section class="page-hero section-subtle">
      <div class="container hero-box">
        <span class="badge badge-purple">Transparent Pricing</span>
        <h1>Clear Plans for Websites &amp; Cloud Billing</h1>
        <p>No hidden fees. Pick a website package or a monthly retail billing subscription—or bundle both.</p>

        <div class="pricing-tabs">
          <button
            type="button"
            [class.active]="activeTab() === 'billing'"
            (click)="activeTab.set('billing')">
            Billing Software Plans
          </button>
          <button
            type="button"
            [class.active]="activeTab() === 'websites'"
            (click)="activeTab.set('websites')">
            Website Packages
          </button>
          <button
            type="button"
            [class.active]="activeTab() === 'all'"
            (click)="activeTab.set('all')">
            Show Both
          </button>
        </div>
      </div>
    </section>

    @if (activeTab() === 'all' || activeTab() === 'billing') {
      <section class="section">
        <div class="container">
          <div class="section-header">
            <span class="eyebrow">Billing Software</span>
            <h2>Monthly SaaS Plans</h2>
            <p>Upgrade or downgrade anytime from your Business Subscription dashboard.</p>
          </div>
          <div class="grid-4">
            @for (plan of billingPlans(); track plan.id) {
              <div class="card plan-card" [class.featured]="plan.code === 'STANDARD'">
                <h3>{{ plan.name }}</h3>
                <div class="price-big">{{ plan.monthlyPrice | inr }}<span>/mo</span></div>
                <p class="limits">{{ plan.maxUsers }} Users &bull; {{ plan.maxProducts }} Products</p>
                <ul>
                  @for (f of plan.features; track f) {
                    <li><lucide-icon [img]="Check" [size]="15" /> {{ f }}</li>
                  }
                </ul>
                <a routerLink="/auth/register" class="btn btn-primary btn-sm">Get Started</a>
              </div>
            }
          </div>
        </div>
      </section>
    }

    @if (activeTab() === 'all' || activeTab() === 'websites') {
      <section class="section section-subtle">
        <div class="container">
          <div class="section-header">
            <span class="eyebrow">Website Development</span>
            <h2>One-Time Website Packages</h2>
            <p>Launch-ready websites engineered for speed, mobile responsiveness, and enquiries.</p>
          </div>
          <div class="grid-3">
            @for (pkg of websitePackages(); track pkg.id) {
              <div class="card plan-card" [class.featured]="pkg.isPopular">
                <h3>{{ pkg.name }}</h3>
                <div class="price-big">
                  @if (pkg.pricePrefix) { <small>{{ pkg.pricePrefix }} </small> }
                  {{ pkg.price | inr }}
                </div>
                <p class="limits">Delivery: {{ pkg.deliveryEstimate }}</p>
                <ul>
                  @for (f of pkg.features; track f) {
                    <li><lucide-icon [img]="Check" [size]="15" /> {{ f }}</li>
                  }
                </ul>
                <a routerLink="/website-services" class="btn btn-outline btn-sm">
                  <span>Request Website Quote</span>
                  <lucide-icon [img]="ArrowRight" [size]="15" />
                </a>
              </div>
            }
          </div>
        </div>
      </section>
    }
  `,
  styles: [`
    .page-hero {
      padding-block: 4rem;
      text-align: center;
      .hero-box { max-width: 740px; }
      h1 { margin: 0.75rem 0 0.85rem; font-size: clamp(1.9rem, 3.2vw, 2.7rem); color: #0f172a; }
      p { margin: 0 0 1.5rem; color: #475569; }
    }
    .pricing-tabs {
      display: inline-flex; padding: 0.3rem; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; gap: 0.25rem; flex-wrap: wrap;
      button {
        padding: 0.5rem 1rem; border: none; border-radius: 8px; background: transparent; font-size: 0.88rem; font-weight: 600; color: #475569; cursor: pointer;
        &.active { background: #1e3a8a; color: #ffffff; }
      }
    }
    .grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.25rem; @media (max-width: 1024px) { grid-template-columns: repeat(2, 1fr); } @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.5rem; @media (max-width: 960px) { grid-template-columns: 1fr; } }
    .plan-card {
      display: flex; flex-direction: column;
      &.featured { border-color: #6d28d9; }
      h3 { margin: 0 0 0.5rem; color: #0f172a; }
      .price-big { font-size: 1.9rem; font-weight: 800; color: #0f172a; small, span { font-size: 0.85rem; font-weight: 500; color: #64748b; } }
      .limits { margin: 0.35rem 0 1rem; font-size: 0.8rem; font-weight: 600; color: #1e3a8a; }
      ul { list-style: none; padding: 0; margin: 0 0 1.4rem; display: flex; flex-direction: column; gap: 0.55rem; flex: 1; li { display: flex; align-items: flex-start; gap: 0.45rem; font-size: 0.86rem; color: #475569; lucide-icon { color: #6d28d9; flex-shrink: 0; margin-top: 2px; } } }
    }
  `]
})
export class PricingComponent {
  private readonly siteConfig = inject(SiteConfigService);
  readonly websitePackages = this.siteConfig.websitePackages;
  readonly billingPlans = this.siteConfig.billingPlans;
  readonly activeTab = signal<'all' | 'billing' | 'websites'>('all');

  readonly Check = Check;
  readonly ArrowRight = ArrowRight;
}
