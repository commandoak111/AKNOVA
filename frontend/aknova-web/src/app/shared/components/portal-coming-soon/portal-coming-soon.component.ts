import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, Layers, ArrowLeft } from 'lucide-angular';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-portal-coming-soon',
  standalone: true,
  imports: [RouterLink, LucideAngularModule],
  template: `
    <div class="portal-shell">
      <div class="card portal-card">
        <div class="brand-row">
          <span class="brand-mark"><lucide-icon [img]="Layers" [size]="20" /></span>
          <strong>{{ brand.name }}</strong>
        </div>
        <span class="badge badge-navy">Phase 3–5 Workspace Route</span>
        <h1>Billing &amp; Admin Portal Ready for API Integration</h1>
        <p>
          This route will connect to the multi-tenant ASP.NET Core JWT API in the upcoming backend
          and SaaS application phases.
        </p>
        <div class="actions">
          <a routerLink="/" class="btn btn-primary">
            <lucide-icon [img]="ArrowLeft" [size]="16" />
            <span>Back to {{ brand.name }} Website</span>
          </a>
          <a routerLink="/billing-software" class="btn btn-outline">View Billing Features</a>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .portal-shell {
      min-height: calc(100 * var(--app-vh));
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
      background: #f8fafc;
    }

    .portal-card {
      max-width: 500px;
      width: 100%;
      text-align: center;
      padding: 2.25rem;

      h1 {
        margin: 1rem 0 0.75rem;
        font-size: 1.45rem;
        color: #0f172a;
      }

      p {
        margin: 0 0 1.5rem;
        color: #475569;
        font-size: 0.95rem;
      }
    }

    .brand-row {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
      margin-bottom: 1rem;

      .brand-mark {
        width: 36px;
        height: 36px;
        border-radius: 9px;
        background: #1e3a8a;
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      strong {
        font-size: 1.1rem;
        color: #0f172a;
      }
    }

    .actions {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
  `]
})
export class PortalComingSoonComponent {
  readonly brand = environment.brand;
  readonly Layers = Layers;
  readonly ArrowLeft = ArrowLeft;
}

