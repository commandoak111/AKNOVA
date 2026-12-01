import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, ArrowUpDown, AlertTriangle } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Product, StockTransaction } from '../../../../core/models/api.models';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, LucideAngularModule, ModalComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Inventory Management</h1>
        <p>Monitor low-stock alerts, record purchase inward, and review the full stock ledger.</p>
      </div>
      <button type="button" class="btn btn-primary" (click)="openAdjust()">
        <lucide-icon [img]="ArrowUpDown" [size]="16" />
        <span>Adjust Stock</span>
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
                <small>Reorder at {{ p.reorderLevel }} {{ p.unit }}</small>
              </div>
              <span class="badge badge-warning">
                <lucide-icon [img]="AlertTriangle" [size]="13" />
                {{ p.currentStock }} {{ p.unit }}
              </span>
            </div>
          }
        </div>
      }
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
          @for (tx of transactions(); track tx.id) {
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
            <tr><td colspan="7" class="empty-row">No stock transactions recorded yet.</td></tr>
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
    .low-pill { display: flex; justify-content: space-between; align-items: center; padding: 0.7rem 0.9rem; border-radius: 10px; background: #fffbeb; border: 1px solid #fde68a; strong { display: block; font-size: 0.9rem; } small { font-size: 0.76rem; color: #78350f; } }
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
  readonly adjustOpen = signal(false);
  readonly saving = signal(false);

  readonly ArrowUpDown = ArrowUpDown;
  readonly AlertTriangle = AlertTriangle;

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
    this.api.getLowStock().subscribe((res) => this.lowStock.set(res));
    this.api.getProducts().subscribe((res) => this.products.set(res));
    this.api.getStockTransactions().subscribe((res) => this.transactions.set(res));
  }

  openAdjust(): void {
    this.form.reset({ productId: this.products()[0]?.id || '', transactionType: 'Purchase', quantity: 1, notes: '' });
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

