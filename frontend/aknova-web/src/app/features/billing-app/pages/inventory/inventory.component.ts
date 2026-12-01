import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, ArrowUpDown, AlertTriangle, PackagePlus, Search, X, RefreshCw } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Product, StockTransaction } from '../../../../core/models/api.models';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [DatePipe, FormsModule, ReactiveFormsModule, LucideAngularModule, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Inventory Management</h1>
        <p>Monitor low-stock alerts, record purchase inward, and review the full stock ledger.</p>
      </div>
      <button type="button" class="btn btn-primary btn-icon" appTooltip="Manual Stock Adjustment" (click)="openAdjust()">
        <lucide-icon [img]="ArrowUpDown" [size]="17" />
      </button>
    </div>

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
              <button type="button" class="btn btn-primary btn-icon-sm" appTooltip="Restock This Product" (click)="openRestock(p)">
                <lucide-icon [img]="PackagePlus" [size]="15" />
              </button>
            </div>
          }
        </div>
      }
    </div>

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
                <td>{{ tx.createdByName }}</td>
                <td>{{ tx.notes || '—' }}</td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty-row">No matching stock transactions.</td></tr>
            }
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="adjustOpen()" title="Manual Stock Adjustment" (closed)="adjustOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="submitAdjustment()">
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
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          {{ saving() ? 'Updating...' : 'Apply Stock Update' }}
        </button>
      </form>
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
  `]
})
export class InventoryComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly lowStock = signal<Product[]>([]);
  readonly products = signal<Product[]>([]);
  readonly transactions = signal<StockTransaction[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly ledgerSearch = signal('');
  readonly adjustOpen = signal(false);
  readonly saving = signal(false);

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

  readonly form = this.fb.nonNullable.group({
    productId: ['', [Validators.required]],
    transactionType: ['Purchase', [Validators.required]],
    quantity: [1, [Validators.min(0.01)]],
    notes: ['']
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getLowStock().subscribe((res) => this.lowStock.set(res));
    this.api.getProducts().subscribe((res) => this.products.set(res));
    this.api.getStockTransactions().subscribe({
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
    this.api.adjustStock(this.form.getRawValue()).subscribe({
      next: () => {
        this.saving.set(false);
        this.adjustOpen.set(false);
        this.toast.success('Stock updated');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Adjustment failed', err?.error?.detail || 'Could not update stock.');
      }
    });
  }
}

