import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SiteConfigService } from '../../../../core/services/site-config.service';

export type LegalDocKind = 'privacy' | 'terms' | 'refund';

@Component({
  selector: 'app-legal-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section class="legal-section">
      <div class="container legal-wrap">
        <div class="legal-nav" aria-label="Legal documents">
          <a routerLink="/privacy" [class.active]="docKind() === 'privacy'">Privacy Policy</a>
          <a routerLink="/terms" [class.active]="docKind() === 'terms'">Terms of Service</a>
          <a routerLink="/refund-policy" [class.active]="docKind() === 'refund'">Refund &amp; Cancellation</a>
        </div>

        <article class="card legal-card">
          @switch (docKind()) {
            @case ('privacy') {
              <h1>Privacy Policy</h1>
              <p class="updated">Effective Date: {{ effectiveDate }}</p>
              <p>
                <strong>{{ brand().brandName }}</strong> ("we", "our", or "us") respects the privacy of every business
                and end user who uses our cloud billing, inventory, and website engineering services.
              </p>

              <h2>1. Information We Collect</h2>
              <ul>
                <li><strong>Account &amp; Business Details:</strong> Business name, owner name, email, phone number, address, GSTIN, and store settings provided during registration.</li>
                <li><strong>Operational Records:</strong> Products, categories, invoices, supplier purchases, stock movements, expenses, and customer records entered by your authorized staff.</li>
                <li><strong>Security &amp; Session Data:</strong> Login timestamps, audit trail entries, and IP addresses used to protect your workspace against unauthorized access.</li>
              </ul>

              <h2>2. Tenant Isolation &amp; Security</h2>
              <p>
                Each business operates in an isolated tenant scope. Passwords and manager override PINs are stored using
                salted cryptographic hashing, and sessions use short-lived access tokens paired with HttpOnly refresh cookies.
              </p>

              <h2>3. How We Use Your Data</h2>
              <p>
                We use your data solely to deliver billing, inventory, reporting, PDF/WhatsApp invoice generation, automated
                reminders you enable, and customer support. We never sell or rent your business or customer data to third parties.
              </p>

              <h2>4. Data Export &amp; Deletion</h2>
              <p>
                Business owners can export their complete tenant backup JSON and GST/sales CSVs at any time from the Reports
                page. To request permanent account deletion, contact us at <a [href]="'mailto:' + brand().email">{{ brand().email }}</a>.
              </p>
            }

            @case ('terms') {
              <h1>Terms of Service</h1>
              <p class="updated">Effective Date: {{ effectiveDate }}</p>
              <p>
                By creating a workspace or using services provided by <strong>{{ brand().brandName }}</strong>, you agree
                to these Terms of Service.
              </p>

              <h2>1. Subscriptions &amp; Usage Limits</h2>
              <p>
                Paid plans provide access to multi-tenant billing, inventory, and enabled feature modules according to the
                user seat and product limits listed on our Pricing page. Renewals may be completed online or through authorized support.
              </p>

              <h2>2. Account &amp; Staff Responsibility</h2>
              <p>
                You are responsible for safeguarding staff login credentials, manager override PINs, and configuring accurate
                tax rates, HSN/SAC codes, and GSTIN details applicable to your business.
              </p>

              <h2>3. Acceptable Use</h2>
              <p>
                You agree not to attempt unauthorized access to other tenant workspaces, reverse-engineer security controls,
                or transmit abusive or unlawful content through the platform.
              </p>

              <h2>4. Service Availability &amp; Liability</h2>
              <p>
                We strive for high availability and maintain regular backups, while also supporting offline POS queuing for
                brief network interruptions. {{ brand().brandName }} is not liable for indirect losses arising from misconfigured
                tax filings or third-party hardware/network outages.
              </p>
            }

            @case ('refund') {
              <h1>Refund &amp; Cancellation Policy</h1>
              <p class="updated">Effective Date: {{ effectiveDate }}</p>
              <p>
                This policy covers SaaS billing subscriptions and website development services offered by
                <strong>{{ brand().brandName }}</strong>.
              </p>

              <h2>1. Free Trial &amp; Subscription Cancellation</h2>
              <p>
                New workspaces include a trial period so you can evaluate POS billing, printing, and reports before paying.
                You may cancel auto-renewal at any time; your workspace remains active until the end of the current paid billing cycle.
              </p>

              <h2>2. Subscription Refunds</h2>
              <p>
                If you were charged in error (such as a duplicate transaction) or experience a verified critical platform outage
                preventing use within 7 days of purchase, contact <a [href]="'mailto:' + brand().email">{{ brand().email }}</a>
                with your payment order reference. Approved refunds are processed back to the original payment method within 5–7 business days.
              </p>

              <h2>3. Custom Website Packages</h2>
              <p>
                For custom website projects, milestone refunds depend on completed design and development work prior to cancellation.
              </p>

              <h2>4. Support Contact</h2>
              <p>
                Questions about billing or refunds? Email <a [href]="'mailto:' + brand().email">{{ brand().email }}</a> or
                call/WhatsApp <strong>{{ brand().phone }}</strong> ({{ brand().location }}).
              </p>
            }
          }
        </article>
      </div>
    </section>
  `,
  styles: [`
    .legal-section {
      padding-block: 3rem 4rem;
      background: #f8fafc;
      min-height: calc(70 * var(--app-vh));
    }
    .legal-wrap {
      max-width: 840px;
    }
    .legal-nav {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      margin-bottom: 1.25rem;

      a {
        padding: 0.45rem 0.9rem;
        border-radius: 999px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        font-size: 0.85rem;
        font-weight: 600;

        &.active {
          background: #1e3a8a;
          border-color: #1e3a8a;
          color: #ffffff;
        }
      }
    }
    .legal-card {
      padding: 2rem;
      h1 { margin: 0 0 0.25rem; font-size: 1.85rem; color: #0f172a; }
      .updated { margin: 0 0 1.4rem; font-size: 0.85rem; color: #64748b; }
      h2 { margin: 1.5rem 0 0.55rem; font-size: 1.15rem; color: #0f172a; }
      p, li { color: #334155; font-size: 0.95rem; line-height: 1.65; }
      ul { padding-left: 1.25rem; display: flex; flex-direction: column; gap: 0.45rem; }
      a { color: #4f46e5; font-weight: 600; text-decoration: underline; }
    }
  `]
})
export class LegalPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly siteConfig = inject(SiteConfigService);
  readonly brand = this.siteConfig.brand;
  readonly effectiveDate = 'December 2026';

  readonly docKind = computed<LegalDocKind>(() => {
    const kind = this.route.snapshot.data['docKind'] as LegalDocKind | undefined;
    return kind ?? 'privacy';
  });
}
