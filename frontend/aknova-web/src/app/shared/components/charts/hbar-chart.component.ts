import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SEMANTIC_COLORS, formatFullChartValue, pickChartColor } from './chart-palette';

export interface HBarChartItem {
  label: string;
  value: number;
  subLabel?: string;
  color?: string;
  badge?: string;
}

@Component({
  selector: 'app-hbar-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (bars().length === 0) {
      <p class="chart-empty">{{ emptyText() }}</p>
    } @else {
      <div class="hbar-list" role="list" [attr.aria-label]="ariaLabel()">
        @for (bar of bars(); track bar.label; let idx = $index) {
          <div class="hbar-row" role="listitem">
            <div class="hbar-head">
              <div class="hbar-left">
                @if (showRank()) {
                  <span class="rank-pill" [class]="'rank-' + (idx < 3 ? idx + 1 : 'n')">#{{ idx + 1 }}</span>
                }
                <div class="hbar-titles">
                  <strong>{{ bar.label }}</strong>
                  @if (bar.subLabel) {
                    <small>{{ bar.subLabel }}</small>
                  }
                </div>
              </div>
              <div class="hbar-right">
                @if (bar.badge) {
                  <span class="meta-pill">{{ bar.badge }}</span>
                }
                <strong [class.val-neg]="bar.isNegative">{{ bar.formattedValue }}</strong>
              </div>
            </div>
            <div class="hbar-track">
              <div
                class="hbar-fill"
                [style.width.%]="bar.widthPct"
                [style.background]="'linear-gradient(90deg, ' + bar.resolvedColor + ', ' + bar.accentColor + ')'">
              </div>
            </div>
          </div>
        }
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .chart-empty { margin: 0.75rem 0; color: #64748b; font-size: 0.9rem; }
    .hbar-list {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
    }
    .hbar-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 0.35rem;
    }
    .hbar-left {
      display: flex;
      align-items: center;
      gap: 0.55rem;
      min-width: 0;
    }
    .rank-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 26px;
      height: 22px;
      padding: 0 0.35rem;
      border-radius: 7px;
      font-size: 0.72rem;
      font-weight: 800;
      flex-shrink: 0;
      background: #f1f5f9;
      color: #475569;

      &.rank-1 { background: #fef3c7; color: #b45309; }
      &.rank-2 { background: #e0f2fe; color: #0369a1; }
      &.rank-3 { background: #ede9fe; color: #6d28d9; }
    }
    .hbar-titles {
      display: flex;
      flex-direction: column;
      min-width: 0;
      strong {
        font-size: 0.86rem;
        color: #0f172a;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      small {
        font-size: 0.75rem;
        color: #64748b;
      }
    }
    .hbar-right {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      flex-shrink: 0;
      strong {
        font-size: 0.88rem;
        color: #0f172a;
        &.val-neg { color: #dc2626; }
      }
    }
    .meta-pill {
      padding: 0.1rem 0.45rem;
      border-radius: 999px;
      background: #f1f5f9;
      color: #475569;
      font-size: 0.71rem;
      font-weight: 700;
    }
    .hbar-track {
      height: 10px;
      border-radius: 999px;
      background: #f1f5f9;
      overflow: hidden;
    }
    .hbar-fill {
      height: 100%;
      border-radius: 999px;
      transition: width 0.45s cubic-bezier(0.22, 1, 0.36, 1);
    }
  `]
})
export class HorizontalBarChartComponent {
  readonly items = input<HBarChartItem[]>([]);
  readonly isCurrency = input(true);
  readonly maxItems = input(8);
  readonly showRank = input(true);
  readonly emptyText = input('No items recorded yet.');
  readonly ariaLabel = input('Comparison bar chart');

  readonly bars = computed(() => {
    const sliced = this.items().slice(0, this.maxItems());
    if (sliced.length === 0) return [];
    const maxVal = Math.max(...sliced.map((i) => Math.abs(i.value)), 1);
    return sliced.map((item, idx) => {
      const isNegative = item.value < 0;
      const color = isNegative ? SEMANTIC_COLORS.negative : pickChartColor(idx, item.color);
      const accent = isNegative ? SEMANTIC_COLORS.negativeLight : (item.color ?? pickChartColor(idx + 1));
      return {
        ...item,
        isNegative,
        resolvedColor: color,
        accentColor: accent,
        widthPct: item.value !== 0 ? Math.max(5, Math.round((Math.abs(item.value) / maxVal) * 100)) : 2,
        formattedValue: formatFullChartValue(item.value, this.isCurrency())
      };
    });
  });
}
