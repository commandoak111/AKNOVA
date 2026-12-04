import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, ArrowUpDown, AlertTriangle, PackagePlus, Search, X, RefreshCw, Sparkles, ClipboardList } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AiInsights, AiReorderPrediction, Product, StockTransaction } from '../../../../core/models/api.models';
import { extractApiError } from '../../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

type InventoryTab = 'ledger' | 'low-stock' | 'ai-advisor';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [DatePipe, FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Inventory Management</h1>
        <p>Review the stock ledger, low-stock alerts, and AI reorder forecasts.</p>
      </div>
      @if (canEdit) {
        <button type="button" class="btn btn-primary btn-icon" appTooltip="Manual Stock Adjustment" (click)="openAdjust()">
          <lucide-icon [img]="ArrowUpDown" [size]="17" />
        </button>
      }
    </div>

    <div class="app-tabs" role="tablist" aria-label="Inventory sections">
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="activeTab() === 'ledger'"
        [class.active]="activeTab() === 'ledger'"
        (click)="activeTab.set('ledger')">
        <lucide-icon [img]="ClipboardList" [size]="15" />
        <span>Stock Ledger</span>
        <span class="tab-pill">{{ visibleTransactions().length }}</span>
      </button>
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="activeTab() === 'low-stock'"
        [class.active]="activeTab() === 'low-stock'"
        (click)="activeTab.set('low-stock')">
        <lucide-icon [img]="AlertTriangle" [size]="15" />
        <span>Low-Stock Alerts</span>
        <span class="tab-pill">{{ lowStock().length }}</span>
      </button>
      @if (auth.hasFeature('ai')) {
        <button
          type="button"
          role="tab"
          [attr.aria-selected]="activeTab() === 'ai-advisor'"
          [class.active]="activeTab() === 'ai-advisor'"
          (click)="activeTab.set('ai-advisor')">
          <lucide-icon [img]="Sparkles" [size]="15" />
          <span>AI Reorder Advisor</span>
          <span class="tab-pill">{{ aiInsights()?.reorderPredictions?.length || 0 }}</span>
        </button>
      }
    </div>

    @switch (activeTab()) {
      @case ('ai-advisor') {
        @if (aiInsights()) {
          <div class="card ai-inv-box">
            <div class="ai-inv-head">
              <div class="ai-inv-title">
                <lucide-icon [img]="Sparkles" [size]="17" />
                <div>
                  <h2>AI Velocity Reorder Advisor &amp; Idle Stock</h2>
                  <p>Predicted stockouts based on last 30 days sales velocity and slow-moving working capital.</p>
                </div>
              </div>
              @if (aiInsights()!.slowMovingItems.length > 0) {
                <span class="badge badge-warning">
                  {{ aiInsights()!.slowMovingItems.length }} Idle SKU(s) • {{ slowCapitalTotal() | inr:true }} locked
                </span>
              }
            </div>

            @if (aiInsights()!.reorderPredictions.length === 0) {
              <p class="empty">AI predicts all active items have at least 14 days of stock cover.</p>
            } @else {
              <div class="ai-reorder-grid">
                @for (pred of aiInsights()!.reorderPredictions; track pred.productId) {
                  <div class="ai-reorder-pill" [class]="'ai-reorder-pill urg-' + pred.urgency.toLowerCase()">
                    <div class="ai-reorder-info">
                      <div class="top-row">
                        <strong>{{ pred.productName }}</strong>
                        <span class="badge" [class.badge-danger]="pred.urgency === 'Critical'" [class.badge-warning]="pred.urgency === 'Soon'" [class.badge-navy]="pred.urgency === 'Watch'">
                          {{ pred.urgency }}
                        </span>
                      </div>
                      <small>
                        Stock: {{ pred.currentStock }} {{ pred.unit }}
                        • {{ pred.averageDailyUnits }}/day
                        • {{ pred.estimatedDaysLeft !== null && pred.estimatedDaysLeft !== undefined ? '~' + pred.estimatedDaysLeft + 'd left' : 'Below threshold' }}
                      </small>
                      <small class="suggest-line">Suggest +{{ pred.suggestedOrderQty }} {{ pred.unit }} (Est. {{ pred.estimatedRestockCost | inr:true }})</small>
                    </div>
                    @if (canEdit) {
                      <button type="button" class="btn btn-primary btn-icon-sm" appTooltip="Restock AI Suggested Qty" (click)="openAiRestock(pred)">
                        <lucide-icon [img]="PackagePlus" [size]="15" />
                      </button>
                    }
                  </div>
                }
              </div>
            }
          </div>
        } @else {
          <div class="card"><p class="empty">Loading AI inventory advisor...</p></div>
        }
      }

      @case ('low-stock') {
        <div class="card low-box">
          <h2>Low-Stock Alerts ({{ lowStock().length }})</h2>
          @if (lowStock().length === 0) {
            <p class="empty">All products are healthy above reorder levels.</p>
          } @else {
            <div class="low-grid">
              @for (p of lowStock(); track p.id) {
                <div class="low-pill">
                  <div>
                    <strong>{{ p.name }}</strong>
                    <small>Current: {{ p.currentStock }} / Reorder: {{ p.reorderLevel }} {{ p.unit }}</small>
                  </div>
                  @if (canEdit) {
                    <button type="button" class="btn btn-primary btn-icon-sm" appTooltip="Restock This Product" (click)="openRestock(p)">
                      <lucide-icon [img]="PackagePlus" [size]="15" />
                    </button>
                  }
                </div>
              }
            </div>
          }
        </div>
      }

      @default {
        <div class="ledger-head">
          <h2>Stock Ledger</h2>
          <div class="ledger-search">
            <lucide-icon [img]="Search" [size]="15" class="search-icon" />
            <input
              type="text"
              class="form-control"
              placeholder="Filter by product, type, user, or notes..."
              [ngModel]="ledgerSearch()"
              (ngModelChange)="ledgerSearch.set($event)" />
            @if (ledgerSearch()) {
              <button type="button" class="clear-btn" (click)="ledgerSearch.set('')" aria-label="Clear search">
                <lucide-icon [img]="X" [size]="13" />
              </button>
            }
          </div>
        </div>

        <div class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Product</th>
                <th>Type</th>
                <th>Change</th>
                <th>Stock After</th>
                <th>User</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              @if (loading()) {
                @for (n of [1, 2, 3, 4]; track n) {
                  <tr><td colspan="7"><div class="skeleton skeleton-line"></div></td></tr>
                }
              } @else if (loadError()) {
                <tr>
                  <td colspan="7" class="empty-row">
                    Could not load stock ledger.
                    <button type="button" class="btn btn-outline btn-icon-sm" style="margin-left: 0.5rem" appTooltip="Retry Loading Stock Ledger" (click)="load()">
                      <lucide-icon [img]="RefreshCw" [size]="14" />
                    </button>
                  </td>
                </tr>
              } @else {
                @for (tx of visibleTransactions(); track tx.id) {
                  <tr>
                    <td>{{ tx.createdAt | date:'dd MMM yyyy, h:mm a' }}</td>
                    <td><strong>{{ tx.productName }}</strong></td>
                    <td><span class="badge badge-navy">{{ tx.transactionType }}</span></td>
                    <td [class.pos]="tx.quantityDelta > 0" [class.neg]="tx.quantityDelta < 0">
                      <strong>{{ tx.quantityDelta > 0 ? '+' : '' }}{{ tx.quantityDelta }}</strong>
                    </td>
                    <td>{{ tx.stockAfter }}</td>
                    <td>{{ tx.createdByName }}{{ tx.branchName ? ' (' + tx.branchName + ')' : '' }}</td>
                    <td>{{ tx.notes || '—' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="7" class="empty-row">No matching stock transactions.</td></tr>
                }
              }
            </tbody>
          </table>
        </div>
      }
    }

    <app-modal [open]="adjustOpen()" title="Manual Stock Adjustment" (closed)="adjustOpen.set(false)">
      <form id="stockAdjustForm" [formGroup]="form" (ngSubmit)="submitAdjustment()">
        <div class="form-group">
          <label>Product *</label>
          <select class="form-control" formControlName="productId">
            <option value="">Select product</option>
            @for (p of products(); track p.id) {
              <option [value]="p.id">{{ p.name }} (Current: {{ p.currentStock }} {{ p.unit }})</option>
            }
          </select>
        </div>
        <div class="form-group">
          <label>Transaction Type *</label>
          <select class="form-control" formControlName="transactionType">
            <option value="Purchase">Purchase Inward (+)</option>
            <option value="Return">Customer Return (+)</option>
            <option value="Adjustment">Damage / Shrinkage Deduction (-)</option>
          </select>
        </div>
        <div class="form-group">
          <label>Quantity *</label>
          <input type="number" step="0.01" class="form-control" formControlName="quantity" />
        </div>
        <div class="form-group">
          <label>Notes</label>
          <input type="text" class="form-control" formControlName="notes" placeholder="e.g. Supplier invoice #409" />
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="adjustOpen.set(false)">Cancel</button>
        <button type="submit" form="stockAdjustForm" class="btn btn-primary" [disabled]="saving()">
          {{ saving() ? 'Updating...' : 'Apply Stock Update' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .low-box { margin-bottom: 1.5rem; h2 { margin: 0 0 0.85rem; font-size: 1.05rem; } }
    .low-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 0.75rem; }
    .low-pill { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; padding: 0.75rem 0.9rem; border-radius: 10px; background: #fffbeb; border: 1px solid #fde68a; strong { display: block; font-size: 0.9rem; } small { font-size: 0.76rem; color: #78350f; } }
    .ledger-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 0.75rem; h2 { margin: 0; font-size: 1.1rem; color: #0f172a; } }
    .ledger-search { position: relative; width: min(100%, 320px); .search-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.2rem; padding-right: 2rem; min-height: 36px; } }
    .clear-btn { position: absolute; right: 0.45rem; top: 50%; transform: translateY(-50%); background: #f1f5f9; border: none; border-radius: 999px; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; color: #475569; cursor: pointer; }
    .empty, .empty-row { color: #64748b; text-align: center; padding: 1.5rem; }
    .pos { color: #059669; }
    .neg { color: #dc2626; }

    .ai-inv-box {
      margin-bottom: 1.25rem;
      background: linear-gradient(135deg, #ffffff 0%, #f5f3ff 100%);
      border-color: #ddd6fe;
    }

    .ai-inv-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-bottom: 0.85rem;
    }

    .ai-inv-title {
      display: flex;
      align-items: flex-start;
      gap: 0.6rem;
      lucide-icon { color: #6d28d9; margin-top: 2px; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.05rem; color: #0f172a; }
      p { margin: 0.15rem 0 0; font-size: 0.82rem; color: #475569; }
    }

    .ai-reorder-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 0.75rem;
    }

    .ai-reorder-pill {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.65rem;
      padding: 0.65rem 0.8rem;
      border-radius: 10px;
      background: #ffffff;
      border: 1px solid #e2e8f0;

      &.urg-critical { border-color: #fecaca; background: #fef2f2; }
      &.urg-soon { border-color: #fde68a; background: #fffbeb; }
    }

    .ai-reorder-info {
      min-width: 0;
      flex: 1;

      .top-row {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        margin-bottom: 0.2rem;
        strong { font-size: 0.88rem; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      }

      small { display: block; font-size: 0.75rem; color: #475569; }
      .suggest-line { color: #5b21b6; font-weight: 600; margin-top: 0.1rem; }
    }
  `]
})
export class InventoryComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  readonly auth = inject(AuthService);
  private readonly branchCtx = inject(BranchContextService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private initialized = false;

  constructor() {
    effect(() => {
      this.branchCtx.selectedBranchId();
      if (this.initialized) {
        this.load();
      }
    }, { allowSignalWrites: true });
  }

  get canEdit(): boolean {
    return this.auth.hasPermission('inventory.edit');
  }

  readonly activeTab = signal<InventoryTab>('ledger');
  readonly lowStock = signal<Product[]>([]);
  readonly products = signal<Product[]>([]);
  readonly transactions = signal<StockTransaction[]>([]);
  readonly aiInsights = signal<AiInsights | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly ledgerSearch = signal('');
  readonly adjustOpen = signal(false);
  readonly saving = signal(false);

  readonly slowCapitalTotal = computed(() =>
    (this.aiInsights()?.slowMovingItems ?? []).reduce((sum, s) => sum + s.lockedCapital, 0)
  );

  readonly visibleTransactions = computed(() => {
    const q = this.ledgerSearch().trim().toLowerCase();
    if (!q) return this.transactions();
    return this.transactions().filter(
      (tx) =>
        tx.productName.toLowerCase().includes(q) ||
        tx.transactionType.toLowerCase().includes(q) ||
        tx.createdByName.toLowerCase().includes(q) ||
        (tx.notes?.toLowerCase().includes(q) ?? false)
    );
  });

  readonly ArrowUpDown = ArrowUpDown;
  readonly AlertTriangle = AlertTriangle;
  readonly PackagePlus = PackagePlus;
  readonly Search = Search;
  readonly X = X;
  readonly RefreshCw = RefreshCw;
  readonly Sparkles = Sparkles;
  readonly ClipboardList = ClipboardList;

  readonly form = this.fb.nonNullable.group({
    productId: ['', [Validators.required]],
    transactionType: ['Purchase', [Validators.required]],
    quantity: [1, [Validators.min(0.01)]],
    notes: ['']
  });

  ngOnInit(): void {
    this.initialized = true;
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    const branchId = this.branchCtx.selectedBranchId() ?? '';
    this.api.getLowStock(branchId).subscribe((res) => this.lowStock.set(res));
    this.api.getProducts('', '', false, undefined, undefined, branchId).subscribe((res) => this.products.set(res));
    if (this.auth.hasFeature('ai')) {
      this.api.getAiInsights().subscribe({
        next: (ai) => this.aiInsights.set(ai),
        error: () => this.aiInsights.set(null)
      });
    } else {
      this.aiInsights.set(null);
      if (this.activeTab() === 'ai-advisor') {
        this.activeTab.set('low-stock');
      }
    }
    this.api.getStockTransactions('', branchId).subscribe({
      next: (res) => {
        this.transactions.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openAdjust(): void {
    this.form.reset({ productId: this.products()[0]?.id || '', transactionType: 'Purchase', quantity: 1, notes: '' });
    this.adjustOpen.set(true);
  }

  openAiRestock(pred: AiReorderPrediction): void {
    this.form.reset({
      productId: pred.productId,
      transactionType: 'Purchase',
      quantity: pred.suggestedOrderQty,
      notes: 'AI velocity restock'
    });
    this.adjustOpen.set(true);
  }

  openRestock(product: Product): void {
    const suggested = Math.max(1, product.reorderLevel * 2 - product.currentStock);
    this.form.reset({
      productId: product.id,
      transactionType: 'Purchase',
      quantity: suggested,
      notes: 'Low-stock restock'
    });
    this.adjustOpen.set(true);
  }

  submitAdjustment(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.api.adjustStock({
      ...this.form.getRawValue(),
      branchId: this.branchCtx.selectedBranchId()
    }).subscribe({
      next: () => {
        this.saving.set(false);
        this.adjustOpen.set(false);
        this.toast.success('Stock updated');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Adjustment failed', extractApiError(err, 'Could not update stock.'));
      }
    });
  }
}

