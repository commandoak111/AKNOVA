import { Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, CheckCircle2, ArrowRight } from 'lucide-angular';
import { SAMPLE_PORTFOLIO } from '../../data/marketing.data';

@Component({
  selector: 'app-portfolio',
  standalone: true,
  imports: [RouterLink, LucideAngularModule],
  template: `
    <section class="page-hero section-subtle">
      <div class="container hero-box">
        <span class="badge badge-purple">Sample Portfolio</span>
        <h1>Representative Websites &amp; Retail Billing Deployments</h1>
        <p>
          These sample case studies demonstrate the architecture, speed, and usability standards
          we deliver across SME websites and retail billing setups.
        </p>

        <div class="filter-bar">
          @for (cat of categories; track cat) {
            <button
              type="button"
              [class.active]="activeCategory() === cat"
              (click)="activeCategory.set(cat)">
              {{ cat }}
            </button>
          }
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="portfolio-grid">
          @for (item of filteredItems(); track item.id) {
            <article class="card case-card">
              <div class="case-top">
                <span class="badge badge-navy">{{ item.category }}</span>
                <span class="badge badge-neutral">Sample Case Study</span>
              </div>
              <h2>{{ item.title }}</h2>
              <p class="industry">{{ item.industry }}</p>
              <p class="summary">{{ item.summary }}</p>

              <ul class="outcomes">
                @for (outcome of item.outcomes; track outcome) {
                  <li>
                    <lucide-icon [img]="CheckCircle2" [size]="15" />
                    <span>{{ outcome }}</span>
                  </li>
                }
              </ul>

              <div class="stack-row">
                @for (tech of item.stack; track tech) {
                  <span class="stack-pill">{{ tech }}</span>
                }
              </div>
            </article>
          }
        </div>

        <div class="portfolio-cta card">
          <div>
            <h3>Want Something Similar for Your Business?</h3>
            <p>Share your requirements and we'll propose the right architecture and budget.</p>
          </div>
          <a routerLink="/contact" class="btn btn-primary btn-lg">
            <span>Discuss Your Project</span>
            <lucide-icon [img]="ArrowRight" [size]="17" />
          </a>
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
        margin: 0.75rem 0 0.85rem;
        font-size: clamp(1.9rem, 3.2vw, 2.7rem);
        color: #0f172a;
      }

      p {
        margin: 0 0 1.5rem;
        color: #475569;
      }
    }

    .filter-bar {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      justify-content: center;

      button {
        padding: 0.45rem 0.95rem;
        border-radius: 999px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #475569;
        font-size: 0.85rem;
        font-weight: 600;
        cursor: pointer;

        &.active {
          background: #1e3a8a;
          border-color: #1e3a8a;
          color: #ffffff;
        }
      }
    }

    .portfolio-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1.5rem;

      @media (max-width: 820px) {
        grid-template-columns: 1fr;
      }
    }

    .case-card {
      display: flex;
      flex-direction: column;

      .case-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.5rem;
        margin-bottom: 0.9rem;
      }

      h2 {
        margin: 0 0 0.2rem;
        font-size: 1.25rem;
        color: #0f172a;
      }

      .industry {
        margin: 0 0 0.75rem;
        font-size: 0.82rem;
        font-weight: 600;
        color: #6d28d9;
      }

      .summary {
        margin: 0 0 1rem;
        color: #475569;
        font-size: 0.94rem;
      }

      .outcomes {
        list-style: none;
        padding: 0;
        margin: 0 0 1.25rem;
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        flex: 1;

        li {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          font-size: 0.88rem;
          color: #1e293b;

          lucide-icon {
            color: #059669;
          }
        }
      }
    }

    .stack-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      padding-top: 0.9rem;
      border-top: 1px solid #e2e8f0;
    }

    .stack-pill {
      padding: 0.2rem 0.6rem;
      border-radius: 6px;
      background: #f1f5f9;
      font-size: 0.76rem;
      font-weight: 600;
      color: #334155;
    }

    .portfolio-cta {
      margin-top: 2.5rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1.5rem;
      flex-wrap: wrap;
      background: #f8fafc;

      h3 {
        margin: 0 0 0.3rem;
        color: #0f172a;
      }

      p {
        margin: 0;
        color: #475569;
      }
    }
  `]
})
export class PortfolioComponent {
  readonly categories = ['All', 'Business Websites', 'E-commerce', 'Billing & Retail'] as const;
  readonly activeCategory = signal<(typeof this.categories)[number]>('All');

  readonly filteredItems = computed(() => {
    const cat = this.activeCategory();
    if (cat === 'All') {
      return SAMPLE_PORTFOLIO;
    }
    return SAMPLE_PORTFOLIO.filter((item) => item.category === cat);
  });

  readonly CheckCircle2 = CheckCircle2;
  readonly ArrowRight = ArrowRight;
}

