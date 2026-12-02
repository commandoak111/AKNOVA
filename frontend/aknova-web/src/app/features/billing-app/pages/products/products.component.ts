import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, PackagePlus, Pencil, Search, X, FileUp, FileDown, RotateCcw, RefreshCw, Sparkles } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { BulkProductImportItem, BulkProductImportResult, Category, Product, StarterPack } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { SAMPLE_PRODUCT_CSV, parseProductCsv } from '../../../../core/utils/csv-import';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Products</h1>
        <p>Manage SKUs, pricing, HSN/SAC codes, tax rates, and stock reorder levels.</p>
      </div>
      @if (canEdit) {
        <div class="head-actions">
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Load Industry Starter Catalog Pack" (click)="openStarterModal()">
            <lucide-icon [img]="Sparkles" [size]="17" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Import Products from CSV" (click)="openImportModal()">
            <lucide-icon [img]="FileUp" [size]="17" />
          </button>
          <button type="button" class="btn btn-primary btn-icon" appTooltip="Add New Product" (click)="openCreate()">
            <lucide-icon [img]="PackagePlus" [size]="17" />
          </button>
        </div>
      }
    </div>

    <div class="card filter-bar">
      <div class="search-wrap">
        <lucide-icon [img]="Search" [size]="16" class="search-icon" />
        <input
          type="text"
          class="form-control"
          placeholder="Search name, SKU, or barcode..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event)" />
        @if (search()) {
          <button type="button" class="clear-btn" (click)="search.set('')" aria-label="Clear search">
            <lucide-icon [img]="X" [size]="14" />
          </button>
        }
      </div>
      <select class="form-control cat-select" [ngModel]="categoryId()" (ngModelChange)="categoryId.set($event)">
        <option value="">All Categories</option>
        @for (c of categories(); track c.id) {
          <option [value]="c.id">{{ c.name }}</option>
        }
      </select>
      <label class="check-row">
        <input type="checkbox" [ngModel]="lowStockOnly()" (ngModelChange)="lowStockOnly.set($event)" />
        <span>Low Stock Only</span>
      </label>
      @if (search() || categoryId() || lowStockOnly()) {
        <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Reset Filters" (click)="resetFilters()">
          <lucide-icon [img]="RotateCcw" [size]="14" />
        </button>
      }
      <span class="count-hint">{{ visibleProducts().length }} product(s)</span>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Product</th>
            <th>Category</th>
            <th>Cost</th>
            <th>Selling Price</th>
            <th>Tax %</th>
            <th>Stock</th>
            <th>Status</th>
            @if (canEdit) { <th>Actions</th> }
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (n of [1, 2, 3, 4]; track n) {
              <tr>
                <td [attr.colspan]="canEdit ? 8 : 7"><div class="skeleton skeleton-line"></div></td>
              </tr>
            }
          } @else if (loadError()) {
            <tr>
              <td [attr.colspan]="canEdit ? 8 : 7" class="empty-row">
                Could not load products.
                <button type="button" class="btn btn-outline btn-icon-sm" style="margin-left: 0.5rem" appTooltip="Retry Loading Products" (click)="loadProducts()">
                  <lucide-icon [img]="RefreshCw" [size]="14" />
                </button>
              </td>
            </tr>
          } @else {
            @for (p of visibleProducts(); track p.id) {
              <tr>
                <td>
                  <strong>{{ p.name }}</strong>
                  <div class="sub">{{ p.sku || 'No SKU' }}{{ p.hsnSacCode ? ' • HSN: ' + p.hsnSacCode : '' }}</div>
                </td>
                <td>{{ p.categoryName }}</td>
                <td>{{ p.costPrice | inr:true }}</td>
                <td><strong>{{ p.sellingPrice | inr:true }}</strong></td>
                <td>{{ p.taxRate }}%</td>
                <td>
                  <span class="badge" [class.badge-warning]="p.isLowStock" [class.badge-success]="!p.isLowStock">
                    {{ p.currentStock }} {{ p.unit }}
                  </span>
                </td>
                <td>
                  <span class="badge" [class.badge-navy]="p.isActive" [class.badge-neutral]="!p.isActive">
                    {{ p.isActive ? 'Active' : 'Inactive' }}
                  </span>
                </td>
                @if (canEdit) {
                  <td>
                    <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Product" (click)="openEdit(p)">
                      <lucide-icon [img]="Pencil" [size]="15" />
                    </button>
                  </td>
                }
              </tr>
            } @empty {
              <tr><td [attr.colspan]="canEdit ? 8 : 7" class="empty-row">No products match your filter.</td></tr>
            }
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="modalOpen()" [title]="editingId() ? 'Edit Product' : 'Add Product'" maxWidth="640px" (closed)="modalOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()">
        <div class="grid-2">
          <div class="form-group">
            <label>Category *</label>
            <select class="form-control" formControlName="categoryId">
              <option value="">Select category</option>
              @for (c of categories(); track c.id) {
                <option [value]="c.id">{{ c.name }}</option>
              }
            </select>
          </div>
          <div class="form-group">
            <label>Product Name *</label>
            <input type="text" class="form-control" formControlName="name" />
          </div>
        </div>

        <div class="grid-3">
          <div class="form-group"><label>SKU</label><input type="text" class="form-control" formControlName="sku" /></div>
          <div class="form-group"><label>Barcode</label><input type="text" class="form-control" formControlName="barcode" /></div>
          <div class="form-group"><label>HSN/SAC</label><input type="text" class="form-control" formControlName="hsnSacCode" /></div>
        </div>

        <div class="grid-3">
          <div class="form-group"><label>Unit *</label><input type="text" class="form-control" formControlName="unit" placeholder="PCS / KG" /></div>
          <div class="form-group"><label>Cost Price *</label><input type="number" step="0.01" class="form-control" formControlName="costPrice" /></div>
          <div class="form-group"><label>Selling Price *</label><input type="number" step="0.01" class="form-control" formControlName="sellingPrice" /></div>
        </div>

        <div class="grid-3">
          <div class="form-group"><label>Tax Rate (%)</label><input type="number" step="0.01" class="form-control" formControlName="taxRate" /></div>
          @if (!editingId()) {
            <div class="form-group"><label>Opening Stock</label><input type="number" step="0.01" class="form-control" formControlName="initialStock" /></div>
          }
          <div class="form-group"><label>Reorder Level</label><input type="number" step="0.01" class="form-control" formControlName="reorderLevel" /></div>
        </div>

        <div class="form-group">
          <label class="check-row"><input type="checkbox" formControlName="isActive" /> Active Product</label>
        </div>

        <button type="submit" class="btn btn-primary" [disabled]="saving()">{{ saving() ? 'Saving...' : 'Save Product' }}</button>
      </form>
    </app-modal>

    <app-modal
      [open]="importModalOpen()"
      title="Bulk Import Products (CSV)"
      subtitle="Upload a CSV spreadsheet to create products and opening stock in one batch. Missing categories are created automatically."
      maxWidth="760px"
      (closed)="importModalOpen.set(false)">
      <div class="import-box">
        <div class="import-top">
          <input type="file" accept=".csv,text/csv" class="form-control file-in" (change)="onCsvFileSelected($event)" />
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Download Sample CSV Template" (click)="downloadSampleCsv()">
            <lucide-icon [img]="FileDown" [size]="16" />
          </button>
        </div>

        @if (importRows().length > 0) {
          <p class="import-count">
            Ready to import <strong>{{ importRows().length }}</strong> row(s)
            @if (importRows().length > 5) { (showing first 5 below) }
          </p>
          <div class="table-wrapper import-preview">
            <table class="data-table">
              <thead>
                <tr><th>Name</th><th>Category</th><th>SKU</th><th>Unit</th><th>Cost</th><th>Price</th><th>Stock</th></tr>
              </thead>
              <tbody>
                @for (row of importRows().slice(0, 5); track $index) {
                  <tr>
                    <td><strong>{{ row.name || '(Missing)' }}</strong></td>
                    <td>{{ row.categoryName || 'General' }}</td>
                    <td>{{ row.sku || '—' }}</td>
                    <td>{{ row.unit }}</td>
                    <td>{{ row.costPrice | inr:true }}</td>
                    <td>{{ row.sellingPrice | inr:true }}</td>
                    <td>{{ row.initialStock }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        @if (importResult()) {
          <div class="import-result">
            <strong>
              Imported {{ importResult()!.importedCount }} product(s) • Created {{ importResult()!.categoriesCreated }} categor{{ importResult()!.categoriesCreated === 1 ? 'y' : 'ies' }} • Skipped {{ importResult()!.skippedCount }} row(s)
            </strong>
            @if (importResult()!.errors.length > 0) {
              <ul>
                @for (err of importResult()!.errors.slice(0, 8); track $index) {
                  <li>Row {{ err.rowNumber }} ({{ err.name }}): {{ err.reason }}</li>
                }
              </ul>
            }
          </div>
        }

        <div class="import-actions">
          <button type="button" class="btn btn-outline" (click)="importModalOpen.set(false)">Close</button>
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="importRows().length === 0 || importing()"
            (click)="runBulkImport()">
            {{ importing() ? 'Importing...' : 'Import ' + importRows().length + ' Product(s)' }}
          </button>
        </div>
      </div>
    </app-modal>

    <app-modal
      [open]="starterModalOpen()"
      title="Load Industry Starter Catalog Pack"
      subtitle="Add ready-to-sell retail products & categories in 1 click (existing SKUs are safely skipped)."
      maxWidth="640px"
      (closed)="starterModalOpen.set(false)">
      <div class="pack-grid">
        @for (pack of starterPacks(); track pack.code) {
          <div class="pack-card">
            <div>
              <span class="badge badge-purple">{{ pack.industry }}</span>
              <h3>{{ pack.name }}</h3>
              <p>{{ pack.description }}</p>
              <small>{{ pack.itemCount }} ready-to-bill SKUs with HSN &amp; GST</small>
            </div>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              [disabled]="applyingPack() !== null"
              (click)="applyStarterPack(pack.code)">
              {{ applyingPack() === pack.code ? 'Loading...' : 'Load Pack' }}
            </button>
          </div>
        } @empty {
          <p class="empty-row">Loading starter packs...</p>
        }
      </div>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .head-actions { display: flex; gap: 0.6rem; flex-wrap: wrap; }
    .pack-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem; @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .pack-card {
      padding: 0.9rem; border: 1px solid #e2e8f0; border-radius: 12px; background: #f8fafc;
      display: flex; flex-direction: column; justify-content: space-between; gap: 0.75rem;
      h3 { margin: 0.45rem 0 0.25rem; font-size: 0.98rem; color: #0f172a; }
      p { margin: 0 0 0.35rem; font-size: 0.82rem; color: #475569; }
      small { font-size: 0.75rem; color: #6d28d9; font-weight: 600; }
    }
    .import-box { display: flex; flex-direction: column; gap: 0.9rem; }
    .import-top { display: flex; gap: 0.65rem; align-items: center; flex-wrap: wrap; .file-in { flex: 1; min-width: 210px; } }
    .import-count { margin: 0; font-size: 0.86rem; color: #334155; }
    .import-preview { max-height: 240px; overflow: auto; }
    .import-result {
      padding: 0.8rem 0.95rem; border-radius: 10px; background: #f8fafc; border: 1px solid #cbd5e1; font-size: 0.85rem;
      ul { margin: 0.5rem 0 0; padding-left: 1.2rem; color: #b91c1c; }
    }
    .import-actions { display: flex; justify-content: flex-end; gap: 0.65rem; }
    .filter-bar { padding: 0.9rem 1.15rem; display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; margin-bottom: 1.25rem; }
    .search-wrap { position: relative; flex: 1; min-width: 165px; .search-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.3rem; padding-right: 2.1rem; } }
    .clear-btn { position: absolute; right: 0.5rem; top: 50%; transform: translateY(-50%); background: #f1f5f9; border: none; border-radius: 999px; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; color: #475569; cursor: pointer; }
    .count-hint { font-size: 0.84rem; color: #64748b; font-weight: 600; margin-left: auto; }
    .cat-select { width: 190px; @media (max-width: 600px) { width: 100%; } }
    .check-row { display: flex; align-items: center; gap: 0.45rem; font-size: 0.88rem; cursor: pointer; }
    .sub { font-size: 0.76rem; color: #64748b; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem; @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.85rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
  `]
})
export class ProductsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly products = signal<Product[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly search = signal('');
  readonly categoryId = signal('');
  readonly lowStockOnly = signal(false);

  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);

  readonly importModalOpen = signal(false);
  readonly importRows = signal<BulkProductImportItem[]>([]);
  readonly importing = signal(false);
  readonly importResult = signal<BulkProductImportResult | null>(null);

  readonly starterModalOpen = signal(false);
  readonly starterPacks = signal<StarterPack[]>([]);
  readonly applyingPack = signal<string | null>(null);

  readonly visibleProducts = computed(() => {
    const q = this.search().trim().toLowerCase();
    const catId = this.categoryId();
    const lowOnly = this.lowStockOnly();
    return this.products().filter((p) => {
      if (catId && p.categoryId !== catId) return false;
      if (lowOnly && !p.isLowStock) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku?.toLowerCase().includes(q) ?? false) ||
        (p.barcode?.toLowerCase().includes(q) ?? false)
      );
    });
  });

  readonly PackagePlus = PackagePlus;
  readonly Pencil = Pencil;
  readonly Search = Search;
  readonly X = X;
  readonly FileUp = FileUp;
  readonly FileDown = FileDown;
  readonly RotateCcw = RotateCcw;
  readonly RefreshCw = RefreshCw;
  readonly Sparkles = Sparkles;

  get canEdit(): boolean {
    return this.auth.hasAnyRole(['BusinessOwner', 'Manager']);
  }

  readonly form = this.fb.nonNullable.group({
    categoryId: ['', [Validators.required]],
    name: ['', [Validators.required]],
    sku: [''],
    barcode: [''],
    hsnSacCode: [''],
    unit: ['PCS', [Validators.required]],
    costPrice: [0, [Validators.min(0)]],
    sellingPrice: [0, [Validators.min(0.01)]],
    taxRate: [0, [Validators.min(0)]],
    initialStock: [0, [Validators.min(0)]],
    reorderLevel: [5, [Validators.min(0)]],
    isActive: [true]
  });

  ngOnInit(): void {
    this.api.getCategories().subscribe((res) => this.categories.set(res));
    this.loadProducts();
  }

  loadProducts(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getProducts().subscribe({
      next: (res) => {
        this.products.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  resetFilters(): void {
    this.search.set('');
    this.categoryId.set('');
    this.lowStockOnly.set(false);
  }

  openImportModal(): void {
    this.importRows.set([]);
    this.importResult.set(null);
    this.importModalOpen.set(true);
  }

  openStarterModal(): void {
    this.starterModalOpen.set(true);
    if (this.starterPacks().length === 0) {
      this.api.getStarterPacks().subscribe({
        next: (packs) => this.starterPacks.set(packs),
        error: () => this.toast.error('Load failed', 'Could not load starter catalog packs.')
      });
    }
  }

  applyStarterPack(packCode: string): void {
    if (this.applyingPack()) return;
    this.applyingPack.set(packCode);
    this.api.applyStarterPack(packCode).subscribe({
      next: (res) => {
        this.applyingPack.set(null);
        this.starterModalOpen.set(false);
        this.toast.success(
          'Starter pack loaded',
          `${res.importedCount} product(s) & ${res.categoriesCreated} category(ies) added.`
        );
        this.api.getCategories().subscribe((cats) => this.categories.set(cats));
        this.loadProducts();
      },
      error: (err) => {
        this.applyingPack.set(null);
        this.toast.error('Failed to load pack', err?.error?.detail || 'Could not apply starter pack.');
      }
    });
  }

  downloadSampleCsv(): void {
    const blob = new Blob([SAMPLE_PRODUCT_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aknova-products-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  onCsvFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseProductCsv(text);
      this.importRows.set(parsed);
      this.importResult.set(null);
      if (parsed.length === 0) {
        this.toast.error('Empty CSV', 'No product rows could be parsed from that file.');
      }
    };
    reader.readAsText(file);
  }

  runBulkImport(): void {
    const rows = this.importRows();
    if (rows.length === 0) return;

    this.importing.set(true);
    this.api.bulkImportProducts(rows).subscribe({
      next: (res) => {
        this.importing.set(false);
        this.importResult.set(res);
        this.toast.success('Import finished', `${res.importedCount} product(s) imported.`);
        this.api.getCategories().subscribe((cats) => this.categories.set(cats));
        this.loadProducts();
      },
      error: (err) => {
        this.importing.set(false);
        this.toast.error('Import failed', err?.error?.detail || 'Could not import CSV rows.');
      }
    });
  }

  openCreate(): void {
    this.editingId.set(null);
    this.form.reset({
      categoryId: this.categories()[0]?.id || '',
      name: '',
      sku: '',
      barcode: '',
      hsnSacCode: '',
      unit: 'PCS',
      costPrice: 0,
      sellingPrice: 0,
      taxRate: 0,
      initialStock: 0,
      reorderLevel: 5,
      isActive: true
    });
    this.modalOpen.set(true);
  }

  openEdit(p: Product): void {
    this.editingId.set(p.id);
    this.form.reset({
      categoryId: p.categoryId,
      name: p.name,
      sku: p.sku || '',
      barcode: p.barcode || '',
      hsnSacCode: p.hsnSacCode || '',
      unit: p.unit,
      costPrice: p.costPrice,
      sellingPrice: p.sellingPrice,
      taxRate: p.taxRate,
      initialStock: p.currentStock,
      reorderLevel: p.reorderLevel,
      isActive: p.isActive
    });
    this.modalOpen.set(true);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const val = this.form.getRawValue();
    const id = this.editingId();
    const req$ = id ? this.api.updateProduct(id, val) : this.api.createProduct(val);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success('Product saved');
        this.loadProducts();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', err?.error?.detail || 'Could not save product.');
      }
    });
  }
}

