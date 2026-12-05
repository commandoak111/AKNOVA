import { Component, ElementRef, ViewChild, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Camera, LucideAngularModule, Mic, MicOff, RefreshCw, RotateCcw, Search, X } from 'lucide-angular';
import { BusinessSettings, Product } from '../../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../../shared/pipes/inr-currency.pipe';
import { TooltipDirective } from '../../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-pos-catalog-panel',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, InrCurrencyPipe, TooltipDirective],
  template: `
    <div class="card catalog-panel">
      <div class="catalog-toolbar">
        <div class="search-box">
          <lucide-icon [img]="Search" [size]="17" class="search-icon" />
          <input
            #searchInput
            type="text"
            class="form-control"
            placeholder="Scan barcode or search name/SKU (Enter to quick-add)..."
            [ngModel]="searchTerm()"
            (ngModelChange)="searchTermChange.emit($event)"
            (keydown.enter)="searchEnter.emit()" />
          @if (searchTerm()) {
            <button type="button" class="clear-search-btn" appTooltip="Clear Search" (click)="searchTermChange.emit('')">
              <lucide-icon [img]="X" [size]="15" />
            </button>
          }
        </div>
        <label class="stock-toggle">
          <input type="checkbox" [ngModel]="inStockOnly()" (ngModelChange)="inStockOnlyChange.emit($event)" />
          <span>In Stock</span>
        </label>
        @if (aiEnabled()) {
          <button
            type="button"
            class="btn btn-icon-sm"
            [class.btn-danger]="voiceListening()"
            [class.btn-outline]="!voiceListening()"
            [appTooltip]="voiceListening() ? 'Stop Voice Input (F4 / Alt+V)' : 'Voice Add Items (F4 / Alt+V)'"
            (click)="voiceToggle.emit()">
            <lucide-icon [img]="voiceListening() ? MicOff : Mic" [size]="16" />
          </button>
        }
        <button
          type="button"
          class="btn btn-outline btn-icon-sm"
          appTooltip="Camera Barcode Scanner"
          (click)="openScanner.emit()">
          <lucide-icon [img]="Camera" [size]="16" />
        </button>
      </div>

      @if (categories().length > 0) {
        <div class="category-pills" role="tablist" aria-label="Filter by category">
          <button
            type="button"
            class="cat-pill"
            [class.active]="selectedCategory() === ''"
            (click)="selectedCategoryChange.emit('')">
            All ({{ activeProductCount() }})
          </button>
          @for (cat of categories(); track cat) {
            <button
              type="button"
              class="cat-pill"
              [class.active]="selectedCategory() === cat"
              (click)="selectedCategoryChange.emit(cat)">
              {{ cat }}
            </button>
          }
        </div>
      }

      <div class="product-grid">
        @if (loading()) {
          @for (n of [1, 2, 3, 4, 5, 6]; track n) {
            <div class="product-tile">
              <div class="skeleton skeleton-line" style="width: 60%; margin-bottom: 0.4rem"></div>
              <div class="skeleton skeleton-line" style="height: 18px; margin-bottom: 0.4rem"></div>
              <div class="skeleton skeleton-line" style="width: 45%"></div>
            </div>
          }
        } @else if (error()) {
          <div class="empty-catalog">
            <p>Could not load product catalog.</p>
            <button type="button" class="btn btn-primary btn-icon" appTooltip="Retry Loading Catalog" (click)="retryLoad.emit()">
              <lucide-icon [img]="RefreshCw" [size]="16" />
            </button>
          </div>
        } @else {
          @for (p of products(); track p.id) {
            @let inCartQty = cartQtyMap().get(p.id) || 0;
            <button
              type="button"
              class="product-tile"
              [class.in-cart]="inCartQty > 0"
              [disabled]="p.currentStock <= 0"
              (click)="productSelected.emit(p)">
              <div class="tile-top">
                <span class="cat">{{ p.categoryName }}</span>
                @if (p.currentStock <= 0) {
                  <span class="stock out">Out</span>
                } @else {
                  <span class="stock" [class.low]="p.isLowStock">
                    {{ p.currentStock }} {{ p.unit }}
                  </span>
                }
              </div>
              <strong>{{ p.name }}</strong>
              @if (p.variantLabel) {
                <small style="display:inline-block;padding:0.1rem 0.4rem;border-radius:5px;background:#f1f5f9;color:#475569;font-size:0.68rem;font-weight:700">{{ p.variantLabel }}</small>
              }
              <div class="tile-meta">
                <span>{{ p.sku || p.barcode || 'Standard' }}</span>
                @if (inCartQty > 0) {
                  <span class="in-cart-pill">{{ inCartQty }} in cart</span>
                }
              </div>
              @if ((p.wholesalePrice ?? 0) > 0 && (p.wholesaleMinQty ?? 0) > 0) {
                <small class="bulk-hint">Bulk {{ p.wholesaleMinQty }}+: {{ p.wholesalePrice | inr:true }}</small>
              }
              <div class="tile-bottom">
                <span class="price">{{ p.sellingPrice | inr:true }}</span>
                @if (settings()?.isGstRegistered || p.taxRate > 0) {
                  <small>{{ settings()?.isTaxInclusive ? 'incl.' : '+' }}{{ p.taxRate || settings()?.defaultTaxRate || 0 }}%</small>
                }
              </div>
            </button>
          } @empty {
            <div class="empty-catalog">
              <p>No matching products found.</p>
              @if (searchTerm() || selectedCategory() || inStockOnly()) {
                <button type="button" class="btn btn-outline btn-icon" appTooltip="Reset Catalog Filters" (click)="resetFilters.emit()">
                  <lucide-icon [img]="RotateCcw" [size]="15" />
                </button>
              }
            </div>
          }
        }
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      min-width: 0;
      width: 100%;
    }

    .catalog-panel {
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
    }

    .catalog-toolbar {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 0.75rem;
      flex-wrap: wrap;
    }

    .search-box {
      position: relative;
      flex: 1;
      min-width: 210px;
      .search-icon { position: absolute; left: 0.8rem; top: 50%; transform: translateY(-50%); color: #64748b; }
      input { padding-left: 2.4rem; padding-right: 2.2rem; }
    }

    .clear-search-btn {
      position: absolute;
      right: 0.55rem;
      top: 50%;
      transform: translateY(-50%);
      background: #f1f5f9;
      border: none;
      border-radius: 999px;
      width: 24px;
      height: 24px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #475569;
      cursor: pointer;
      &:hover { background: #e2e8f0; color: #0f172a; }
    }

    .stock-toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.45rem 0.75rem;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #f8fafc;
      font-size: 0.84rem;
      font-weight: 600;
      color: #334155;
      cursor: pointer;
      user-select: none;
    }

    .category-pills {
      display: flex;
      gap: 0.4rem;
      overflow-x: auto;
      padding-bottom: 0.45rem;
      margin-bottom: 0.75rem;
      scrollbar-width: thin;
    }

    .cat-pill {
      flex-shrink: 0;
      padding: 0.35rem 0.75rem;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #475569;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
      &:hover { border-color: #6d28d9; color: #6d28d9; }
      &.active { background: #1e3a8a; border-color: #1e3a8a; color: #ffffff; }
    }

    .product-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
      gap: 0.55rem;
      max-height: clamp(380px, calc(100 * var(--app-vh) - 245px), 780px);
      overflow-y: auto;
      overscroll-behavior: contain;
      padding-right: 0.35rem;
      @media (max-width: 1024px) { max-height: 400px; }
      @media (max-width: 520px) { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
    }

    .product-tile {
      text-align: left;
      padding: 0.85rem;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      min-width: 0;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
      &:hover:not(:disabled) { border-color: #6d28d9; box-shadow: 0 4px 10px rgba(109, 40, 217, 0.08); }
      &.in-cart { border-color: #6d28d9; background: #faf5ff; }
      &:disabled { opacity: 0.55; cursor: not-allowed; }
      .tile-top {
        display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; font-size: 0.74rem;
        .cat { color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .stock { color: #059669; font-weight: 600; flex-shrink: 0; }
        .stock.low { color: #d97706; }
        .stock.out { color: #dc2626; }
      }
      strong { font-size: 0.9rem; color: #0f172a; line-height: 1.3; }
      .tile-meta {
        display: flex; justify-content: space-between; align-items: center; gap: 0.35rem; font-size: 0.72rem; color: #64748b;
        .in-cart-pill {
          padding: 0.1rem 0.45rem;
          border-radius: 999px;
          background: #6d28d9;
          color: #ffffff;
          font-weight: 700;
          font-size: 0.68rem;
          flex-shrink: 0;
        }
      }
      .bulk-hint { font-size: 0.68rem; color: #6d28d9; font-weight: 600; }
      .tile-bottom {
        display: flex; justify-content: space-between; align-items: baseline; margin-top: auto;
        .price { font-weight: 700; color: #1e3a8a; }
        small { font-size: 0.72rem; color: #64748b; }
      }
    }

    .empty-catalog { grid-column: 1 / -1; text-align: center; padding: 2rem 1rem; color: #64748b; }
  `]
})
export class PosCatalogPanelComponent {
  readonly products = input.required<Product[]>();
  readonly activeProductCount = input.required<number>();
  readonly categories = input.required<string[]>();
  readonly cartQtyMap = input.required<Map<string, number>>();
  readonly settings = input<BusinessSettings | null>(null);
  readonly loading = input<boolean>(false);
  readonly error = input<boolean>(false);
  readonly searchTerm = input.required<string>();
  readonly selectedCategory = input.required<string>();
  readonly inStockOnly = input.required<boolean>();
  readonly voiceListening = input<boolean>(false);
  readonly aiEnabled = input<boolean>(true);

  readonly searchTermChange = output<string>();
  readonly selectedCategoryChange = output<string>();
  readonly inStockOnlyChange = output<boolean>();
  readonly searchEnter = output<void>();
  readonly voiceToggle = output<void>();
  readonly openScanner = output<void>();
  readonly productSelected = output<Product>();
  readonly retryLoad = output<void>();
  readonly resetFilters = output<void>();

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  readonly Search = Search;
  readonly X = X;
  readonly Mic = Mic;
  readonly MicOff = MicOff;
  readonly Camera = Camera;
  readonly RefreshCw = RefreshCw;
  readonly RotateCcw = RotateCcw;

  focusSearch(): void {
    this.searchInput?.nativeElement.focus();
  }
}
