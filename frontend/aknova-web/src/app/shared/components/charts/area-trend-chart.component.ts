import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { SEMANTIC_COLORS, formatChartValue, formatFullChartValue } from './chart-palette';

export interface TrendChartPoint {
  label: string;
  value: number;
  secondaryLabel?: string;
}

let nextAreaUid = 0;

@Component({
  selector: 'app-area-trend-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (points().length === 0) {
      <p class="chart-empty">{{ emptyText() }}</p>
    } @else {
      <div class="trend-shell">
        @if (activePoint(); as ap) {
          <div class="hover-pill" aria-live="polite">
            <span class="dot" [style.background]="ap.value < 0 ? negativeColor : primaryColor()"></span>
            <strong>{{ ap.label }}</strong>
            <span class="val" [class.neg]="ap.value < 0">{{ ap.fullValue }}</span>
            @if (ap.secondaryLabel) {
              <small>{{ ap.secondaryLabel }}</small>
            }
          </div>
        }

        <svg
          viewBox="0 0 640 220"
          class="trend-svg"
          role="img"
          [attr.aria-label]="ariaLabel()"
          (mouseleave)="hoveredIdx.set(null)">
          <defs>
            <linearGradient [attr.id]="fillGradId" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" [attr.stop-color]="primaryColor()" stop-opacity="0.28" />
              <stop offset="70%" [attr.stop-color]="secondaryColor()" stop-opacity="0.08" />
              <stop offset="100%" [attr.stop-color]="secondaryColor()" stop-opacity="0.01" />
            </linearGradient>
            <linearGradient [attr.id]="strokeGradId" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" [attr.stop-color]="primaryColor()" />
              <stop offset="100%" [attr.stop-color]="secondaryColor()" />
            </linearGradient>
            <linearGradient [attr.id]="barPosGradId" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" [attr.stop-color]="primaryColor()" />
              <stop offset="100%" [attr.stop-color]="secondaryColor()" />
            </linearGradient>
            <linearGradient [attr.id]="barNegGradId" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" [attr.stop-color]="negativeColor" />
              <stop offset="100%" stop-color="#f87171" />
            </linearGradient>
          </defs>

          <!-- Horizontal gridlines & Y ticks -->
          @for (tick of yTicks(); track tick.y) {
            <line
              x1="54"
              x2="624"
              [attr.y1]="tick.y"
              [attr.y2]="tick.y"
              [attr.stroke]="tick.isZero ? '#94a3b8' : '#e2e8f0'"
              [attr.stroke-dasharray]="tick.isZero ? '' : '4 4'"
              [attr.stroke-width]="tick.isZero ? 1.2 : 1" />
            <text x="48" [attr.y]="tick.y + 4" text-anchor="end" class="axis-txt" [class.neg-txt]="tick.isNegative">
              {{ tick.label }}
            </text>
          }

          @if (chartMode() === 'area') {
            <path [attr.d]="areaPath()" [attr.fill]="'url(#' + fillGradId + ')'" />
            <path
              [attr.d]="linePath()"
              fill="none"
              [attr.stroke]="'url(#' + strokeGradId + ')'"
              stroke-width="2.75"
              stroke-linecap="round"
              stroke-linejoin="round" />

            @if (activePoint(); as ap) {
              <line
                [attr.x1]="ap.x"
                [attr.x2]="ap.x"
                y1="18"
                y2="180"
                stroke="#94a3b8"
                stroke-dasharray="3 3"
                stroke-width="1.2" />
            }

            @for (pt of plotted(); track pt.label; let idx = $index) {
              <circle
                [attr.cx]="pt.x"
                [attr.cy]="pt.y"
                [attr.r]="hoveredIdx() === idx ? 5.8 : 3.5"
                [attr.fill]="hoveredIdx() === idx ? (pt.value < 0 ? negativeColor : primaryColor()) : '#ffffff'"
                [attr.stroke]="hoveredIdx() === idx ? '#ffffff' : (pt.value < 0 ? negativeColor : primaryColor())"
                [attr.stroke-width]="hoveredIdx() === idx ? 2.4 : 2.2"
                class="point-dot" />
            }
          } @else {
            @for (pt of plotted(); track pt.label; let idx = $index) {
              <rect
                [attr.x]="pt.barX"
                [attr.y]="pt.barY"
                [attr.width]="pt.barWidth"
                [attr.height]="pt.barHeight"
                rx="4"
                [attr.fill]="pt.value < 0 ? 'url(#' + barNegGradId + ')' : 'url(#' + barPosGradId + ')'"
                [attr.opacity]="hoveredIdx() === null || hoveredIdx() === idx ? 0.94 : 0.45"
                class="bar-rect" />
            }
          }

          <!-- Interactive hover hit columns -->
          @for (pt of plotted(); track pt.label; let idx = $index) {
            <rect
              [attr.x]="pt.hitX"
              y="12"
              [attr.width]="pt.hitWidth"
              height="182"
              fill="transparent"
              class="hit-zone"
              (mouseenter)="hoveredIdx.set(idx)">
              <title>{{ pt.label }}: {{ pt.fullValue }}{{ pt.secondaryLabel ? ' (' + pt.secondaryLabel + ')' : '' }}</title>
            </rect>
            @if (pt.showXLabel) {
              <text [attr.x]="pt.x" y="204" text-anchor="middle" class="axis-txt">
                {{ pt.label }}
              </text>
            }
          }
        </svg>
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .chart-empty { margin: 0.75rem 0; color: #64748b; font-size: 0.9rem; }
    .trend-shell { position: relative; }
    .trend-svg { width: 100%; height: auto; display: block; overflow: visible; }
    .axis-txt { font-size: 10.5px; fill: #64748b; font-weight: 600; }
    .axis-txt.neg-txt { fill: #dc2626; }
    .hit-zone { cursor: pointer; }
    .point-dot { transition: r 0.14s ease, fill 0.14s ease; pointer-events: none; }
    .bar-rect { transition: opacity 0.15s ease; pointer-events: none; }
    .hover-pill {
      position: absolute;
      top: 0;
      right: 0;
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.28rem 0.7rem;
      border-radius: 999px;
      background: #0f172a;
      color: #ffffff;
      font-size: 0.75rem;
      box-shadow: 0 6px 16px rgba(15, 23, 42, 0.2);
      pointer-events: none;
      z-index: 2;

      .dot { width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; }
      .val { color: #6ee7b7; font-weight: 700; &.neg { color: #fca5a5; } }
      small { color: #cbd5e1; font-size: 0.7rem; }
    }
  `]
})
export class AreaTrendChartComponent {
  private readonly uid = ++nextAreaUid;
  readonly fillGradId = `area-fill-${this.uid}`;
  readonly strokeGradId = `area-stroke-${this.uid}`;
  readonly barPosGradId = `bar-pos-${this.uid}`;
  readonly barNegGradId = `bar-neg-${this.uid}`;
  readonly negativeColor = SEMANTIC_COLORS.negative;

  readonly points = input<TrendChartPoint[]>([]);
  readonly chartMode = input<'area' | 'bar'>('area');
  readonly isCurrency = input(true);
  readonly primaryColor = input('#4f46e5');
  readonly secondaryColor = input('#0284c7');
  readonly emptyText = input('No trend data in this period.');
  readonly ariaLabel = input('Revenue trend chart');

  readonly hoveredIdx = signal<number | null>(null);

  readonly bounds = computed(() => {
    const vals = this.points().map((p) => p.value);
    const rawMin = Math.min(...vals, 0);
    const rawMax = Math.max(...vals, 0);
    if (rawMin === 0 && rawMax === 0) {
      return { min: 0, max: 100 };
    }
    return { min: rawMin, max: rawMax === rawMin ? rawMax + 100 : rawMax };
  });

  readonly zeroY = computed(() => {
    const { min, max } = this.bounds();
    const top = 22;
    const bottom = 180;
    const span = max - min || 1;
    return bottom - ((0 - min) / span) * (bottom - top);
  });

  readonly yTicks = computed(() => {
    const { min, max } = this.bounds();
    const cur = this.isCurrency();
    if (min < 0) {
      return [
        { y: 22, label: formatChartValue(max, cur), isZero: max === 0, isNegative: false },
        { y: Math.round(this.zeroY()), label: formatChartValue(0, cur), isZero: true, isNegative: false },
        { y: 180, label: formatChartValue(min, cur), isZero: false, isNegative: true }
      ];
    }
    return [
      { y: 22, label: formatChartValue(max, cur), isZero: false, isNegative: false },
      { y: 101, label: formatChartValue(max / 2, cur), isZero: false, isNegative: false },
      { y: 180, label: formatChartValue(0, cur), isZero: true, isNegative: false }
    ];
  });

  readonly plotted = computed(() => {
    const list = this.points();
    if (list.length === 0) return [];
    const { min, max } = this.bounds();
    const span = max - min || 1;
    const left = 64;
    const right = 616;
    const top = 22;
    const bottom = 180;
    const spanY = bottom - top;
    const baseZeroY = this.zeroY();
    const count = list.length;
    const stepX = count > 1 ? (right - left) / (count - 1) : 0;
    const colWidth = count > 1 ? (right - left) / count : 120;
    const barWidth = Math.min(34, Math.max(10, colWidth * 0.62));
    const labelEvery = count > 9 ? Math.ceil(count / 7) : 1;

    return list.map((p, idx) => {
      const x = count === 1 ? (left + right) / 2 : left + idx * stepX;
      const y = bottom - ((p.value - min) / span) * spanY;
      const isNeg = p.value < 0;
      const barHeight = Math.max(4, Math.abs(y - baseZeroY));
      const barY = isNeg ? baseZeroY : baseZeroY - barHeight;
      const barX = x - barWidth / 2;
      const hitWidth = Math.max(20, colWidth);
      const hitX = x - hitWidth / 2;
      return {
        ...p,
        x,
        y,
        barX,
        barY,
        barWidth,
        barHeight,
        hitX,
        hitWidth,
        fullValue: formatFullChartValue(p.value, this.isCurrency()),
        showXLabel: idx === 0 || idx === count - 1 || idx % labelEvery === 0
      };
    });
  });

  readonly linePath = computed(() => {
    const pts = this.plotted();
    if (pts.length === 0) return '';
    if (pts.length === 1) {
      return `M ${pts[0].x - 28} ${pts[0].y} L ${pts[0].x + 28} ${pts[0].y}`;
    }
    return pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  });

  readonly areaPath = computed(() => {
    const pts = this.plotted();
    if (pts.length === 0) return '';
    const baseY = this.zeroY().toFixed(1);
    if (pts.length === 1) {
      const x1 = pts[0].x - 28;
      const x2 = pts[0].x + 28;
      return `M ${x1} ${baseY} L ${x1} ${pts[0].y} L ${x2} ${pts[0].y} L ${x2} ${baseY} Z`;
    }
    const line = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const last = pts[pts.length - 1];
    const first = pts[0];
    return `${line} L ${last.x.toFixed(1)} ${baseY} L ${first.x.toFixed(1)} ${baseY} Z`;
  });

  readonly activePoint = computed(() => {
    const idx = this.hoveredIdx();
    if (idx === null) return null;
    return this.plotted()[idx] ?? null;
  });
}
