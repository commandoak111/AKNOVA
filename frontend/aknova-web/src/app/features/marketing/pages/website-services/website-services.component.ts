import { Component, computed, inject, signal } from '@angular/core';
import { LucideAngularModule, Check, Clock, ArrowRight, Globe } from 'lucide-angular';
import { SiteConfigService } from '../../../../core/services/site-config.service';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { EnquiryFormComponent } from '../../../../shared/components/enquiry-form/enquiry-form.component';

@Component({
  selector: 'app-website-services',
  standalone: true,
  imports: [LucideAngularModule, InrCurrencyPipe, EnquiryFormComponent],
  template: `
    <section class="page-hero section-subtle">
      <div class="container hero-box">
        <span class="badge badge-purple">
          <lucide-icon [img]="Globe" [size]="14" />
          <span>Website Development Services</span>
        </span>
        <h1>High-Converting Websites Built for Small &amp; Medium Businesses</h1>
        <p>
          Choose a clear package—from a 5-page business launch site to a full e-commerce store
          with shopping cart, payment gateway, and order admin dashboard.
        </p>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="packages-grid">
          @for (pkg of packages(); track pkg.id) {
            <div class="card pkg-card" [class.featured]="pkg.isPopular">
              @if (pkg.isPopular) {
                <span class="pkg-ribbon">Recommended for SMEs</span>
              }
              <div class="pkg-top">
                <h2>{{ pkg.name }}</h2>
                <p>{{ pkg.tagline }}</p>
              </div>

              <div class="pkg-price">
                @if (pkg.pricePrefix) {
                  <small>{{ pkg.pricePrefix }}</small>
                }
                <strong>{{ pkg.price | inr }}</strong>
              </div>

              <div class="pkg-delivery">
                <lucide-icon [img]="Clock" [size]="15" />
                <span>Estimated delivery: {{ pkg.deliveryEstimate }}</span>
              </div>

              <ul class="pkg-features">
                @for (item of pkg.features; track item) {
                  <li>
                    <lucide-icon [img]="Check" [size]="16" />
                    <span>{{ item }}</span>
                  </li>
                }
              </ul>

              <button
                type="button"
                class="btn"
                [class.btn-accent]="pkg.isPopular"
                [class.btn-primary]="!pkg.isPopular"
                (click)="selectPackage(pkg.name + ' (₹' + pkg.price.toLocaleString('en-IN') + ')')">
                <span>Select {{ pkg.name }}</span>
                <lucide-icon [img]="ArrowRight" [size]="16" />
              </button>
            </div>
          }
        </div>
      </div>
    </section>

    <section id="project-enquiry" class="section section-subtle">
      <div class="container enquiry-layout">
        <div class="enquiry-copy">
          <span class="badge badge-navy">Project Enquiry</span>
          <h2>Tell Us About Your Website Project</h2>
          <p>
            Select a package or describe your custom requirements. We'll respond with a clear scope,
            timeline, and next steps.
          </p>
          <ul class="assurance-list">
            <li><lucide-icon [img]="Check" [size]="16" /> Responsive across mobile, tablet, and desktop</li>
            <li><lucide-icon [img]="Check" [size]="16" /> Direct WhatsApp &amp; enquiry lead capture</li>
            <li><lucide-icon [img]="Check" [size]="16" /> Clean SEO structure and fast loading</li>
          </ul>
        </div>

        <div class="card enquiry-card">
          <app-enquiry-form
            enquiryType="WebsiteProject"
            [selectedPackage]="chosenPackage()"
            packageLabel="Selected Website Package"
            [packageOptions]="packageOptions()"
            submitLabel="Submit Project Enquiry"
            messagePlaceholder="Share your business type, pages needed, or reference sites..." />
        </div>
      </div>
    </section>
  `,
  styles: [`
    .page-hero {
      padding-block: 4rem;
      text-align: center;

      .hero-box {
        max-width: 760px;
      }

      h1 {
        margin: 0.75rem 0 1rem;
        font-size: clamp(1.9rem, 3.2vw, 2.7rem);
        color: #0f172a;
        line-height: 1.18;
      }

      p {
        margin: 0;
        color: #475569;
        font-size: 1.05rem;
      }
    }

    .packages-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1.5rem;

      @media (max-width: 960px) {
        grid-template-columns: 1fr;
      }
    }

    .pkg-card {
      position: relative;
      display: flex;
      flex-direction: column;

      &.featured {
        border-color: #6d28d9;
        box-shadow: 0 10px 24px rgba(109, 40, 217, 0.1);
      }
    }

    .pkg-ribbon {
      position: absolute;
      top: -12px;
      right: 1.25rem;
      padding: 0.2rem 0.75rem;
      border-radius: 999px;
      background: #6d28d9;
      color: #ffffff;
      font-size: 0.74rem;
      font-weight: 600;
    }

    .pkg-top {
      h2 {
        margin: 0 0 0.4rem;
        font-size: 1.25rem;
        color: #0f172a;
      }

      p {
        margin: 0;
        font-size: 0.9rem;
        color: #475569;
      }
    }

    .pkg-price {
      margin: 1.25rem 0 0.5rem;
      display: flex;
      align-items: baseline;
      gap: 0.4rem;

      small {
        font-size: 0.85rem;
        font-weight: 600;
        color: #64748b;
      }

      strong {
        font-size: 2.2rem;
        font-weight: 800;
        color: #0f172a;
      }
    }

    .pkg-delivery {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.82rem;
      font-weight: 600;
      color: #1e3a8a;
      margin-bottom: 1.25rem;
    }

    .pkg-features {
      list-style: none;
      padding: 0;
      margin: 0 0 1.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
      flex: 1;

      li {
        display: flex;
        align-items: flex-start;
        gap: 0.55rem;
        font-size: 0.9rem;
        color: #475569;

        lucide-icon {
          color: #6d28d9;
          flex-shrink: 0;
          margin-top: 2px;
        }
      }
    }

    .enquiry-layout {
      display: grid;
      grid-template-columns: 0.9fr 1.1fr;
      gap: 2.5rem;
      align-items: start;

      @media (max-width: 900px) {
        grid-template-columns: 1fr;
      }
    }

    .enquiry-copy {
      h2 {
        margin: 0.75rem 0 0.75rem;
        font-size: 1.75rem;
        color: #0f172a;
      }

      p {
        margin: 0 0 1.25rem;
        color: #475569;
      }
    }

    .assurance-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 0.7rem;

      li {
        display: flex;
        align-items: center;
        gap: 0.55rem;
        font-size: 0.92rem;
        font-weight: 500;
        color: #1e293b;

        lucide-icon {
          color: #059669;
        }
      }
    }
  `]
})
export class WebsiteServicesComponent {
  private readonly siteConfig = inject(SiteConfigService);
  readonly packages = this.siteConfig.websitePackages;
  readonly packageOptions = computed(() =>
    this.packages().map((p) => `${p.name} (₹${p.price.toLocaleString('en-IN')})`)
  );
  readonly chosenPackage = signal('');

  readonly Check = Check;
  readonly Clock = Clock;
  readonly ArrowRight = ArrowRight;
  readonly Globe = Globe;

  selectPackage(label: string): void {
    this.chosenPackage.set(label);
    document.getElementById('project-enquiry')?.scrollIntoView({ behavior: 'smooth' });
  }
}

