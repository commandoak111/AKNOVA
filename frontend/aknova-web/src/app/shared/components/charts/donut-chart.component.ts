import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { formatChartValue, formatFullChartValue, pickChartColor } from './chart-palette';

export interface DonutChartItem {
  label: string;
  value: number;
  color?: string;
  subtitle?: string;
}

interface ComputedSlice extends DonutChartItem {
  resolvedColor: string;
  pct: number;
  dashLength: number;
  dashGap: number;
  dashOffset: number;
  formattedValue: string;
}

@Component({
  selector: 'app-donut-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (slices().length === 0) {
      <p class="chart-empty">{{ emptyText() }}</p>
    } @else {
      <div class="donut-wrap" [class.compact]="compact()">
        <div class="donut-canvas" [style.width.px]="size()" [style.height.px]="size()">
          <svg
            [attr.viewBox]="'0 0 ' + size() + ' ' + size()"
            [attr.width]="size()"
            [attr.height]="size()"
            role="img"
            [attr.aria-label]="ariaLabel()">
            <circle
              [attr.cx]="center()"
              [attr.cy]="center()"
              [attr.r]="radius()"
              fill="none"
              stroke="#f1f5f9"
              [attr.stroke-width]="thickness()" />
            @for (slice of slices(); track slice.label; let idx = $index) {
              <circle
                class="donut-seg"
                [class.is-hovered]="hoveredIndex() === idx"
                [class.is-dimmed]="hoveredIndex() !== null && hoveredIndex() !== idx"
                [attr.cx]="center()"
                [attr.cy]="center()"
                [attr.r]="radius()"
                fill="none"
                [attr.stroke]="slice.resolvedColor"
                [attr.stroke-width]="hoveredIndex() === idx ? thickness() + 5 : thickness()"
                [attr.stroke-dasharray]="slice.dashLength + ' ' + slice.dashGap"
                [attr.stroke-dashoffset]="slice.dashOffset"
                stroke-linecap="butt"
                [attr.transform]="'rotate(-90 ' + center() + ' ' + center() + ')'"
                (mouseenter)="hoveredIndex.set(idx)"
                (mouseleave)="hoveredIndex.set(null)">
                <title>{{ slice.label }}: {{ slice.formattedValue }} ({{ slice.pct }}%)</title>
              </circle>
            }
          </svg>

          <div class="donut-center">
            @if (activeSlice(); as active) {
              <span class="center-lbl" [style.color]="active.resolvedColor">{{ active.label }}</span>
              <strong class="center-val">{{ active.pct }}%</strong>
              <small class="center-sub">{{ active.formattedValue }}</small>
            } @else {
              <span class="center-lbl">{{ centerLabel() }}</span>
              <strong class="center-val">{{ displayCenterTotal() }}</strong>
              @if (centerSubtext()) {
                <small class="center-sub">{{ centerSubtext() }}</small>
              }
            }
          </div>
        </div>

        <ul class="donut-legend">
          @for (slice of slices(); track slice.label; let idx = $index) {
            <li
              class="legend-row"
              [class.active]="hoveredIndex() === idx"
              (mouseenter)="hoveredIndex.set(idx)"
              (mouseleave)="hoveredIndex.set(null)">
              <span class="legend-left">
                <span class="legend-dot" [style.background]="slice.resolvedColor"></span>
                <span class="legend-txt">
                  <strong>{{ slice.label }}</strong>
                  @if (slice.subtitle) {
                    <small>{{ slice.subtitle }}</small>
                  }
                </span>
              </span>
              <span class="legend-right">
                <strong>{{ slice.formattedValue }}</strong>
                <span class="pct-pill" [style.background]="slice.resolvedColor + '1a'" [style.color]="slice.resolvedColor">
                  {{ slice.pct }}%
                </span>
              </span>
            </li>
          }
        </ul>
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .chart-empty { margin: 0.75rem 0; color: #64748b; font-size: 0.9rem; }
    .donut-wrap {
      display: flex;
      align-items: center;
      gap: 1.35rem;
      flex-wrap: wrap;
    }
    .donut-wrap.compact {
      gap: 1rem;
    }
    .donut-canvas {
      position: relative;
      flex-shrink: 0;
      margin-inline: auto;
    }
    svg { display: block; overflow: visible; }
    .donut-seg {
      cursor: pointer;
      transition: stroke-width 0.18s ease, opacity 0.18s ease, filter 0.18s ease;
      &.is-hovered {
        filter: drop-shadow(0 4px 10px rgba(15, 23, 42, 0.2));
      }
      &.is-dimmed {
        opacity: 0.42;
      }
    }
    .donut-center {
      position: absolute;
      inset: 22%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      pointer-events: none;
      padding: 0.25rem;
    }
    .center-lbl {
      font-size: 0.72rem;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .center-val {
      font-size: 1.25rem;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.15;
    }
    .center-sub {
      font-size: 0.72rem;
      color: #64748b;
      font-weight: 600;
      margin-top: 0.1rem;
    }
    .donut-legend {
      flex: 1;
      min-width: 190px;
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }
    .legend-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.65rem;
      padding: 0.4rem 0.55rem;
      border-radius: 9px;
      border: 1px solid transparent;
      cursor: pointer;
      transition: background-color 0.14s ease, border-color 0.14s ease;

      &:hover,
      &.active {
        background: #f8fafc;
        border-color: #e2e8f0;
      }
    }
    .legend-left {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-width: 0;
    }
    .legend-dot {
      width: 10px;
      height: 10px;
      border-radius: 999px;
      flex-shrink: 0;
    }
    .legend-txt {
      display: flex;
      flex-direction: column;
      min-width: 0;
      strong {
        font-size: 0.84rem;
        color: #0f172a;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      small {
        font-size: 0.73rem;
        color: #64748b;
      }
    }
    .legend-right {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      flex-shrink: 0;
      strong {
        font-size: 0.84rem;
        color: #0f172a;
      }
    }
    .pct-pill {
      padding: 0.12rem 0.48rem;
      border-radius: 999px;
      font-size: 0.72rem;
      font-weight: 700;
    }
  `]
})
export class DonutChartComponent {
  readonly items = input<DonutChartItem[]>([]);
  readonly centerLabel = input('Total');
  readonly centerValue = input<string | null>(null);
  readonly centerSubtext = input('');
  readonly isCurrency = input(false);
  readonly size = input(176);
  readonly thickness = input(24);
  readonly compact = input(false);
  readonly emptyText = input('No data recorded yet.');
  readonly ariaLabel = input('Distribution donut chart');

  readonly hoveredIndex = signal<number | null>(null);

  readonly center = computed(() => this.size() / 2);
  readonly radius = computed(() => Math.max(20, (this.size() - this.thickness() - 12) / 2));
  readonly circumference = computed(() => 2 * Math.PI * this.radius());

  readonly totalValue = computed(() =>
    this.items().reduce((sum, item) => sum + Math.max(0, item.value), 0)
  );

  readonly displayCenterTotal = computed(() => {
    const custom = this.centerValue();
    if (custom) return custom;
    return formatChartValue(this.totalValue(), this.isCurrency());
  });

  readonly slices = computed<ComputedSlice[]>(() => {
    const positive = this.items().filter((i) => i.value > 0);
    const total = positive.reduce((sum, i) => sum + i.value, 0);
    if (total <= 0) return [];

    const circ = this.circumference();
    const gap = positive.length > 1 ? Math.min(3, circ * 0.01) : 0;
    let accumulated = 0;

    return positive.map((item, idx) => {
      const ratio = item.value / total;
      const rawLength = ratio * circ;
      const dashLength = Math.max(1, rawLength - gap);
      const dashOffset = -accumulated;
      accumulated += rawLength;
      return {
        ...item,
        resolvedColor: pickChartColor(idx, item.color),
        pct: Math.round(ratio * 100),
        dashLength,
        dashGap: Math.max(0, circ - dashLength),
        dashOffset,
        formattedValue: formatFullChartValue(item.value, this.isCurrency())
      };
    });
  });

  readonly activeSlice = computed(() => {
    const idx = this.hoveredIndex();
    if (idx === null) return null;
    return this.slices()[idx] ?? null;
  });
}
