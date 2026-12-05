import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

let nextGaugeUid = 0;

@Component({
  selector: 'app-radial-gauge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="gauge-wrap">
      <div class="gauge-ring" [style.width.px]="size()" [style.height.px]="size()">
        <svg
          [attr.viewBox]="'0 0 ' + size() + ' ' + size()"
          [attr.width]="size()"
          [attr.height]="size()"
          role="img"
          [attr.aria-label]="label() + ' ' + clampedPct() + '%'">
          <defs>
            <linearGradient [attr.id]="gradId" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" [attr.stop-color]="color()" />
              <stop offset="100%" [attr.stop-color]="accentColor()" />
            </linearGradient>
          </defs>
          <circle
            [attr.cx]="center()"
            [attr.cy]="center()"
            [attr.r]="radius()"
            fill="none"
            [attr.stroke]="trackColor()"
            [attr.stroke-width]="strokeWidth()" />
          <circle
            class="gauge-progress"
            [attr.cx]="center()"
            [attr.cy]="center()"
            [attr.r]="radius()"
            fill="none"
            [attr.stroke]="'url(#' + gradId + ')'"
            [attr.stroke-width]="strokeWidth()"
            stroke-linecap="round"
            [attr.stroke-dasharray]="circumference()"
            [attr.stroke-dashoffset]="dashOffset()"
            [attr.transform]="'rotate(-90 ' + center() + ' ' + center() + ')'" />
        </svg>
        <div class="gauge-center">
          <strong>{{ clampedDisplayPct() }}%</strong>
          @if (valueText()) {
            <small>{{ valueText() }}</small>
          }
        </div>
      </div>
      @if (label() || subText()) {
        <div class="gauge-meta">
          @if (label()) {
            <strong>{{ label() }}</strong>
          }
          @if (subText()) {
            <small>{{ subText() }}</small>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: inline-flex; }
    .gauge-wrap {
      display: flex;
      align-items: center;
      gap: 0.9rem;
    }
    .gauge-ring {
      position: relative;
      flex-shrink: 0;
    }
    svg { display: block; }
    .gauge-progress {
      transition: stroke-dashoffset 0.55s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .gauge-center {
      position: absolute;
      inset: 14%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      strong {
        font-size: 1.05rem;
        font-weight: 800;
        color: #0f172a;
        line-height: 1.1;
      }
      small {
        font-size: 0.68rem;
        color: #64748b;
        font-weight: 600;
        margin-top: 0.1rem;
      }
    }
    .gauge-meta {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
      strong { font-size: 0.88rem; color: #0f172a; }
      small { font-size: 0.77rem; color: #64748b; }
    }
  `]
})
export class RadialGaugeComponent {
  readonly gradId = `gauge-grad-${++nextGaugeUid}`;

  readonly percentage = input(0);
  readonly label = input('');
  readonly valueText = input('');
  readonly subText = input('');
  readonly color = input('#6366f1');
  readonly accentColor = input('#ec4899');
  readonly trackColor = input('#e2e8f0');
  readonly size = input(104);
  readonly strokeWidth = input(11);

  readonly center = computed(() => this.size() / 2);
  readonly radius = computed(() => Math.max(16, (this.size() - this.strokeWidth() - 6) / 2));
  readonly circumference = computed(() => 2 * Math.PI * this.radius());
  readonly clampedPct = computed(() => Math.max(0, Math.min(100, Math.round(this.percentage()))));
  readonly clampedDisplayPct = computed(() => Math.max(0, Math.round(this.percentage())));
  readonly dashOffset = computed(() => this.circumference() * (1 - this.clampedPct() / 100));
}
