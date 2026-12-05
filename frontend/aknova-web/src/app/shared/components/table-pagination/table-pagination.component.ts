import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-table-pagination',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (totalItems() > 0) {
      <footer class="pager-footer no-print" role="navigation" aria-label="Table pagination">
        <span class="pager-info">
          Showing <strong>{{ startIdx() }}–{{ endIdx() }}</strong> of <strong>{{ totalItems() }}</strong>
          @if (itemLabel()) {
            <span> {{ itemLabel() }}</span>
          }
        </span>

        <div class="pager-controls">
          <label class="pager-size">
            <span>Rows</span>
            <select [value]="pageSize()" (change)="onSizeChange($event)" aria-label="Rows per page">
              @for (opt of pageSizeOptions(); track opt) {
                <option [value]="opt" [selected]="opt === pageSize()">{{ opt }}</option>
              }
            </select>
          </label>

          <div class="pager-btns">
            <button
              type="button"
              class="btn btn-outline btn-sm"
              [disabled]="safePage() <= 1"
              (click)="pageChange.emit(1)"
              title="First page">
              «
            </button>
            <button
              type="button"
              class="btn btn-outline btn-sm"
              [disabled]="safePage() <= 1"
              (click)="pageChange.emit(safePage() - 1)">
              Prev
            </button>
            <span class="pager-page">Page {{ safePage() }} / {{ totalPages() }}</span>
            <button
              type="button"
              class="btn btn-outline btn-sm"
              [disabled]="safePage() >= totalPages()"
              (click)="pageChange.emit(safePage() + 1)">
              Next
            </button>
            <button
              type="button"
              class="btn btn-outline btn-sm"
              [disabled]="safePage() >= totalPages()"
              (click)="pageChange.emit(totalPages())"
              title="Last page">
              »
            </button>
          </div>
        </div>
      </footer>
    }
  `,
  styles: [`
    :host {
      display: block;
      position: sticky;
      bottom: 0;
      z-index: 20;
    }
    .pager-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
      padding: 0.7rem 1rem;
      margin-top: -1px;
      border: 1px solid #e2e8f0;
      border-radius: 0 0 12px 12px;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(8px);
      box-shadow: 0 -4px 14px rgba(15, 23, 42, 0.06);
      font-size: 0.82rem;
      color: #475569;
    }
    .pager-controls {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      flex-wrap: wrap;
    }
    .pager-size {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-weight: 600;
      select {
        padding: 0.25rem 0.5rem;
        border: 1px solid #cbd5e1;
        border-radius: 0.4rem;
        background: #fff;
        font-size: 0.82rem;
        color: #0f172a;
      }
    }
    .pager-btns {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
    }
    .pager-page {
      font-weight: 600;
      color: #0f172a;
      min-width: 78px;
      text-align: center;
    }
  `]
})
export class TablePaginationComponent {
  readonly totalItems = input.required<number>();
  readonly page = input<number>(1);
  readonly pageSize = input<number>(25);
  readonly pageSizeOptions = input<number[]>([25, 50, 100]);
  readonly itemLabel = input<string>('');

  readonly pageChange = output<number>();
  readonly pageSizeChange = output<number>();

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalItems() / Math.max(1, this.pageSize()))));
  readonly safePage = computed(() => Math.min(Math.max(1, this.page()), this.totalPages()));
  readonly startIdx = computed(() => (this.safePage() - 1) * this.pageSize() + 1);
  readonly endIdx = computed(() => Math.min(this.totalItems(), this.safePage() * this.pageSize()));

  onSizeChange(event: Event): void {
    const next = Number((event.target as HTMLSelectElement).value) || 25;
    this.pageSizeChange.emit(next);
    this.pageChange.emit(1);
  }
}
