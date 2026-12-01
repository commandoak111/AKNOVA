import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideAngularModule,
  Receipt,
  Check,
  ArrowRight,
  Calendar,
  LayoutDashboard,
  Package,
  Boxes,
  Users,
  Printer,
  BarChart3,
  ShieldCheck,
  BellRing,
  DatabaseBackup
} from 'lucide-angular';
import { BILLING_FEATURES } from '../../data/marketing.data';
import { SiteConfigService } from '../../../../core/services/site-config.service';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { EnquiryFormComponent } from '../../../../shared/components/enquiry-form/enquiry-form.component';

@Component({
  selector: 'app-billing-software',
  standalone: true,
  imports: [RouterLink, LucideAngularModule, InrCurrencyPipe, ModalComponent, EnquiryFormComponent],
  template: `
    <section class="page-hero section-subtle">
      <div class="container hero-split">
        <div>
          <span class="badge badge-purple">AKNOVA Cloud Billing &amp; Inventory</span>
          <h1>Fast Cloud Billing &amp; Inventory Software for Retail Shops</h1>
          <p>
            Bill customers in seconds, track live stock across categories, print or download PDF
            invoices, and enforce role-based control—with flexible GST or non-GST tax settings.
          </p>
          <div class="hero-actions">
            <button type="button" class="btn btn-accent btn-lg" (click)="openDemoModal()">
              <lucide-icon [img]="Calendar" [size]="18" />
              <span>Request Demo</span>
            </button>
            <a routerLink="/auth/register" class="btn btn-primary btn-lg">
              <span>Register Your Business</span>
              <lucide-icon [img]="ArrowRight" [size]="17" />
            </a>
          </div>
        </div>

        <div class="card tax-callout">
          <span class="badge badge-navy">Built for Every Shop</span>
          <h3>GST-Ready &amp; Non-GST Friendly</h3>
          <p>
            Not every retail business is GST registered. Configure your shop profile once:
          </p>
          <ul>
            <li><lucide-icon [img]="Check" [size]="16" /> Toggle GST registration ON/OFF anytime</li>
            <li><lucide-icon [img]="Check" [size]="16" /> Configurable tax label, rate &amp; HSN/SAC fields</li>
            <li><lucide-icon [img]="Check" [size]="16" /> Cash, UPI, and Card payments supported</li>
            <li><lucide-icon [img]="Check" [size]="16" /> Atomic stock updates &amp; cancellation audit logs</li>
          </ul>
        </div>
      </div>
    </section>

    <!-- All 10 Product Features -->
    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">10 Core Modules</span>
          <h2>Complete Retail Billing &amp; Back-Office Suite</h2>
          <p>Every feature built into the live multi-tenant web application—ready for desktop and tablet counters.</p>
        </div>

        <div class="features-grid">
          @for (feat of features; track feat.title) {
            <div class="card feat-card">
              <div class="feat-icon">
                <lucide-icon [img]="iconMap[feat.iconKey]" [size]="20" />
              </div>
              <h3>{{ feat.title }}</h3>
              <p>{{ feat.description }}</p>
            </div>
          }
        </div>
      </div>
    </section>

    <!-- Pricing Plans -->
    <section class="section section-subtle">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">SaaS Subscriptions</span>
          <h2>Simple Monthly Pricing</h2>
          <p>Choose the plan matching your staff count and catalogue size.</p>
        </div>

        <div class="plans-grid">
          @for (plan of plans(); track plan.id) {
            <div class="card plan-card" [class.featured]="plan.code === 'STANDARD'">
              @if (plan.code === 'STANDARD') {
                <span class="popular-pill">Best Value</span>
              }
              <h3>{{ plan.name }}</h3>
              <div class="plan-price">
                <strong>{{ plan.monthlyPrice | inr }}</strong>
                <span>/month</span>
              </div>
              <p class="plan-limits">{{ plan.maxUsers }} Users &bull; {{ plan.maxProducts }} Products</p>
              <ul class="plan-list">
                @for (item of plan.features; track item) {
                  <li>
                    <lucide-icon [img]="Check" [size]="15" />
                    <span>{{ item }}</span>
                  </li>
                }
              </ul>
              <button
                type="button"
                class="btn"
                [class.btn-accent]="plan.code === 'STANDARD'"
                [class.btn-outline]="plan.code !== 'STANDARD'"
                (click)="openDemoModal(plan.name + ' (₹' + plan.monthlyPrice + '/month)')">
                Request Demo
              </button>
            </div>
          }
        </div>
      </div>
    </section>

    <app-modal
      [open]="demoModalOpen()"
      title="Request a Live Billing Demo"
      subtitle="See how AKNOVA Billing fits your shop counter, stock workflow, and invoice format."
      (closed)="demoModalOpen.set(false)">
      <app-enquiry-form
        enquiryType="BillingDemo"
        [selectedPackage]="selectedPlan()"
        packageLabel="Interested Plan"
        [packageOptions]="planOptions()"
        submitLabel="Book Free Demo"
        messagePlaceholder="Tell us about your retail shop, number of counters, and billing needs..."
        (completed)="demoModalOpen.set(false)" />
    </app-modal>
  `,
  styles: [`
    .page-hero {
      padding-block: 4rem;
    }

    .hero-split {
      display: grid;
      grid-template-columns: 1.15fr 0.85fr;
      gap: 2.5rem;
      align-items: center;

      @media (max-width: 960px) {
        grid-template-columns: 1fr;
      }

      h1 {
        margin: 0.75rem 0 1rem;
        font-size: clamp(1.9rem, 3.2vw, 2.75rem);
        color: #0f172a;
        line-height: 1.18;
      }

      p {
        margin: 0 0 1.5rem;
        color: #475569;
        font-size: 1.05rem;
      }
    }

    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.85rem;
    }

    .tax-callout {
      h3 {
        margin: 0.75rem 0 0.5rem;
        color: #0f172a;
      }

      p {
        font-size: 0.92rem;
        margin-bottom: 1rem;
      }

      ul {
        list-style: none;
        padding: 0;
        margin: 0;
        display: flex;
        flex-direction: column;
        gap: 0.65rem;

        li {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          font-size: 0.9rem;
          color: #1e293b;
          font-weight: 500;

          lucide-icon {
            color: #059669;
          }
        }
      }
    }

    .features-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1.25rem;

      @media (max-width: 960px) {
        grid-template-columns: repeat(2, 1fr);
      }

      @media (max-width: 600px) {
        grid-template-columns: 1fr;
      }
    }

    .feat-card {
      .feat-icon {
        width: 40px;
        height: 40px;
        border-radius: 10px;
        background: #f5f3ff;
        color: #6d28d9;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 0.9rem;
      }

      h3 {
        margin: 0 0 0.35rem;
        font-size: 1.04rem;
        color: #0f172a;
      }

      p {
        margin: 0;
        font-size: 0.88rem;
        color: #475569;
      }
    }

    .plans-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1.25rem;

      @media (max-width: 1024px) {
        grid-template-columns: repeat(2, 1fr);
      }

      @media (max-width: 600px) {
        grid-template-columns: 1fr;
      }
    }

    .plan-card {
      position: relative;
      display: flex;
      flex-direction: column;

      &.featured {
        border-color: #6d28d9;
        box-shadow: 0 10px 24px rgba(109, 40, 217, 0.1);
      }

      h3 {
        margin: 0 0 0.5rem;
        color: #0f172a;
      }
    }

    .popular-pill {
      position: absolute;
      top: -11px;
      right: 1rem;
      padding: 0.2rem 0.65rem;
      border-radius: 999px;
      background: #6d28d9;
      color: #ffffff;
      font-size: 0.72rem;
      font-weight: 600;
    }

    .plan-price {
      display: flex;
      align-items: baseline;
      gap: 0.3rem;

      strong {
        font-size: 2rem;
        font-weight: 800;
        color: #0f172a;
      }

      span {
        color: #64748b;
        font-size: 0.85rem;
      }
    }

    .plan-limits {
      margin: 0.45rem 0 0.6rem;
      font-size: 0.8rem;
      font-weight: 600;
      color: #1e3a8a;
    }

    .plan-tagline {
      margin: 0 0 1rem;
      font-size: 0.86rem;
      color: #475569;
    }

    .plan-list {
      list-style: none;
      padding: 0;
      margin: 0 0 1.4rem;
      display: flex;
      flex-direction: column;
      gap: 0.55rem;
      flex: 1;

      li {
        display: flex;
        align-items: flex-start;
        gap: 0.45rem;
        font-size: 0.84rem;
        color: #475569;

        lucide-icon {
          color: #6d28d9;
          flex-shrink: 0;
          margin-top: 2px;
        }
      }
    }
  `]
})
export class BillingSoftwareComponent {
  private readonly siteConfig = inject(SiteConfigService);
  readonly features = BILLING_FEATURES;
  readonly plans = this.siteConfig.billingPlans;
  readonly planOptions = computed(() => this.plans().map((p) => `${p.name} (₹${p.monthlyPrice}/month)`));

  readonly demoModalOpen = signal(false);
  readonly selectedPlan = signal('');

  readonly Check = Check;
  readonly ArrowRight = ArrowRight;
  readonly Calendar = Calendar;

  readonly iconMap: Record<string, typeof LayoutDashboard> = {
    'layout-dashboard': LayoutDashboard,
    receipt: Receipt,
    package: Package,
    boxes: Boxes,
    users: Users,
    printer: Printer,
    'bar-chart-3': BarChart3,
    'shield-check': ShieldCheck,
    'bell-ring': BellRing,
    'database-backup': DatabaseBackup
  };

  openDemoModal(planLabel = ''): void {
    this.selectedPlan.set(planLabel);
    this.demoModalOpen.set(true);
  }
}

