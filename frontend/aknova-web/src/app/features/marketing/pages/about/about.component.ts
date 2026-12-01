import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, Target, Code2, ShieldCheck, Headphones, ArrowRight } from 'lucide-angular';
import { DEVELOPMENT_PROCESS } from '../../data/marketing.data';
import { SiteConfigService } from '../../../../core/services/site-config.service';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [RouterLink, LucideAngularModule],
  template: `
    <section class="page-hero section-subtle">
      <div class="container narrow">
        <span class="badge badge-purple">About {{ brand().brandName }}</span>
        <h1>Engineering Practical Software for Small &amp; Medium Businesses</h1>
        <p>
          {{ brand().brandName }} helps retail shops and growing businesses establish a trustworthy digital
          presence and modernize counter billing and stock control without enterprise complexity.
        </p>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="pillars-grid">
          <div class="card pillar-card">
            <div class="pillar-icon"><lucide-icon [img]="Target" [size]="22" /></div>
            <h2>Our Dual Mission</h2>
            <p>
              Businesses shouldn't have to coordinate fragmented freelancers for their website and
              unreliable desktop tools for billing. We deliver both under clear, transparent pricing.
            </p>
          </div>
          <div class="card pillar-card">
            <div class="pillar-icon"><lucide-icon [img]="Code2" [size]="22" /></div>
            <h2>Clean Engineering Standards</h2>
            <p>
              Built with modern Angular, ASP.NET Core, and PostgreSQL using clean architecture,
              automated tests, and responsive design across desktop, tablet, and mobile.
            </p>
          </div>
          <div class="card pillar-card">
            <div class="pillar-icon"><lucide-icon [img]="ShieldCheck" [size]="22" /></div>
            <h2>Tenant-Isolated Security</h2>
            <p>
              Every retail shop in our cloud billing platform operates inside strict BusinessId
              boundaries with role-based permissions and auditable invoice actions.
            </p>
          </div>
          <div class="card pillar-card">
            <div class="pillar-icon"><lucide-icon [img]="Headphones" [size]="22" /></div>
            <h2>Dependable Long-Term Support</h2>
            <p>
              From initial launch to scaling multi-staff counters, our team supports onboarding,
              custom enhancements, and reliable data backups.
            </p>
          </div>
        </div>
      </div>
    </section>

    <section class="section section-subtle">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Execution Discipline</span>
          <h2>How Every Engagement Runs</h2>
          <p>Structured delivery so you always know what is being built and when it ships.</p>
        </div>
        <div class="process-grid">
          @for (step of process; track step.step) {
            <div class="card">
              <span class="badge badge-navy">Step {{ step.step }}</span>
              <h3>{{ step.title }}</h3>
              <p>{{ step.description }}</p>
            </div>
          }
        </div>
        <div class="cta-row">
          <a routerLink="/website-services" class="btn btn-primary btn-lg">
            <span>Explore Website Packages</span>
            <lucide-icon [img]="ArrowRight" [size]="17" />
          </a>
          <a routerLink="/billing-software" class="btn btn-outline btn-lg">Explore Billing SaaS</a>
        </div>
      </div>
    </section>
  `,
  styles: [`
    .page-hero {
      padding-block: 4rem;
      text-align: center;

      h1 {
        margin: 0.75rem 0 1rem;
        font-size: clamp(1.9rem, 3.3vw, 2.75rem);
        color: #0f172a;
        line-height: 1.18;
      }

      p {
        margin: 0;
        color: #475569;
        font-size: 1.08rem;
      }
    }

    .narrow {
      max-width: 760px;
    }

    .pillars-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1.5rem;

      @media (max-width: 768px) {
        grid-template-columns: 1fr;
      }
    }

    .pillar-card {
      .pillar-icon {
        width: 44px;
        height: 44px;
        border-radius: 10px;
        background: #f5f3ff;
        color: #6d28d9;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 1rem;
      }

      h2 {
        margin: 0 0 0.5rem;
        font-size: 1.15rem;
        color: #0f172a;
      }

      p {
        margin: 0;
        color: #475569;
        font-size: 0.94rem;
      }
    }

    .process-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1.25rem;

      @media (max-width: 1024px) {
        grid-template-columns: repeat(2, 1fr);
      }

      @media (max-width: 640px) {
        grid-template-columns: 1fr;
      }

      h3 {
        margin: 0.85rem 0 0.4rem;
        font-size: 1.05rem;
        color: #0f172a;
      }

      p {
        margin: 0;
        font-size: 0.9rem;
        color: #475569;
      }
    }

    .cta-row {
      margin-top: 2.5rem;
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 1rem;
    }
  `]
})
export class AboutComponent {
  readonly brand = inject(SiteConfigService).brand;
  readonly process = DEVELOPMENT_PROCESS;
  readonly Target = Target;
  readonly Code2 = Code2;
  readonly ShieldCheck = ShieldCheck;
  readonly Headphones = Headphones;
  readonly ArrowRight = ArrowRight;
}

