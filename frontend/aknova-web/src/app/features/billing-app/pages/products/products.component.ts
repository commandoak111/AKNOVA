import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, PackagePlus, Pencil, Search, X, FileUp, FileDown, RotateCcw, RefreshCw, Sparkles, Barcode, Printer, Layers, Trash2, Copy } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ShopProfileService } from '../../../../core/services/shop-profile.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { BulkProductImportItem, BulkProductImportResult, Category, Product, ProductBatch, StarterPack } from '../../../../core/models/api.models';
import { extractApiError } from '../../../../core/utils/api-error';
import { createPagination } from '../../../../core/utils/pagination';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { SAMPLE_PRODUCT_CSV, parseProductCsv } from '../../../../core/utils/csv-import';
import { encodeCode39Bars } from '../../../../core/utils/barcode-svg';
import { downloadBlob } from '../../../../core/utils/download-blob';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head no-print">
      <div>
        <h1>Products</h1>
        <p>Manage SKUs, pricing, HSN/SAC codes, batch/expiry dates, barcode stickers, and stock reorder levels.</p>
      </div>
      @if (canEdit) {
        <div class="head-actions">
          @if (shopProfile.showVariantMatrix()) {
            <button type="button" class="btn btn-outline btn-icon" appTooltip="Create Size × Color Variant Matrix" (click)="openMatrixModal()">
              <lucide-icon [img]="Layers" [size]="17" />
            </button>
          }
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Print Barcode Stickers & Garment Tags" (click)="openStickerModal()">
            <lucide-icon [img]="Barcode" [size]="17" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Load Industry Starter Catalog Pack" (click)="openStarterModal()">
            <lucide-icon [img]="Sparkles" [size]="17" />
          </button>
          <button type="button" class="btn btn-outline btn-icon" appTooltip="Export Products Catalog CSV" (click)="exportProductsCsv()">
            <lucide-icon [img]="FileDown" [size]="17" />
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

    <div class="card filter-bar no-print">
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
      <label class="inline-filter">
        <span>Category</span>
        <select class="form-control cat-select" [ngModel]="categoryId()" (ngModelChange)="categoryId.set($event)">
          <option value="">All Categories</option>
          @for (c of categories(); track c.id) {
            <option [value]="c.id">{{ c.name }}</option>
          }
        </select>
      </label>
      @if (auth.hasFeature('branches') && branchCtx.branches().length > 0) {
        <label class="inline-filter">
          <span>Store</span>
          <select
            class="form-control cat-select"
            aria-label="Store Stock Filter"
            [disabled]="branchCtx.isBranchLocked()"
            [ngModel]="branchCtx.selectedBranchId()"
            (ngModelChange)="branchCtx.selectBranch($event)">
            @for (b of branchCtx.branches(); track b.id) {
              <option [value]="b.id">{{ b.name }} ({{ b.code }})</option>
            }
          </select>
        </label>
      }
      <label class="check-row">
        <input type="checkbox" [ngModel]="lowStockOnly()" (ngModelChange)="lowStockOnly.set($event)" />
        <span>Low Stock Only</span>
      </label>
      @if (shopProfile.showExpiryControls()) {
        <label class="check-row">
          <input type="checkbox" [ngModel]="expiringOnly()" (ngModelChange)="expiringOnly.set($event)" />
          <span>Expiring / Expired</span>
        </label>
      }
      @if (search() || categoryId() || lowStockOnly() || expiringOnly()) {
        <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Reset Filters" (click)="resetFilters()">
          <lucide-icon [img]="RotateCcw" [size]="14" />
        </button>
      }
      <span class="count-hint">{{ visibleProducts().length }} product(s)</span>
    </div>

    <div class="table-wrapper no-print">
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
            @for (p of pager.items(); track p.id) {
              <tr>
                <td>
                  <strong>{{ p.name }}</strong>
                  @if (p.variantLabel) {
                    <span class="badge badge-neutral" style="margin-left:0.35rem;font-size:0.68rem">{{ p.variantLabel }}</span>
                  }
                  <div class="sub">
                    {{ p.sku || 'No SKU' }}{{ p.hsnSacCode ? ' • HSN: ' + p.hsnSacCode : '' }}{{ p.bulkUnitName && p.unitsPerBulk ? ' • 1 ' + p.bulkUnitName + ' = ' + p.unitsPerBulk + ' ' + p.unit : '' }}{{ p.batchNumber ? ' • Batch: ' + p.batchNumber : '' }}
                  </div>
                  @if (p.expiryDate) {
                    <div class="sub" [style.color]="p.isExpired ? '#dc2626' : p.isExpiringSoon ? '#d97706' : '#64748b'">
                      Exp: {{ p.expiryDate }}{{ p.isExpired ? ' (Expired)' : p.isExpiringSoon ? ' (Expiring soon)' : '' }}
                    </div>
                  }
                </td>
                <td>{{ p.categoryName }}</td>
                <td>{{ p.costPrice | inr:true }}</td>
                <td>
                  <strong>{{ p.sellingPrice | inr:true }}</strong>
                  @if ((p.wholesalePrice ?? 0) > 0 && (p.wholesaleMinQty ?? 0) > 0) {
                    <div class="sub">Bulk {{ p.wholesaleMinQty }}+: {{ p.wholesalePrice | inr:true }}</div>
                  }
                </td>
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
                    <div style="display:flex;gap:0.35rem">
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Print Barcode / Hang-Tag" (click)="openStickerForProduct(p)">
                        <lucide-icon [img]="Barcode" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="View FEFO Batch Lots" (click)="openBatches(p)">
                        <lucide-icon [img]="Layers" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Clone / Duplicate Product" (click)="cloneProduct(p)">
                        <lucide-icon [img]="Copy" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Product" (click)="openEdit(p)">
                        <lucide-icon [img]="Pencil" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Delete Product" (click)="deleteProduct(p)">
                        <lucide-icon [img]="Trash2" [size]="15" />
                      </button>
                    </div>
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

    @if (pager.totalPages() > 1) {
      <div class="pager-bar no-print">
        <span>Showing {{ pager.startIndex() }}–{{ pager.endIndex() }} of {{ pager.total() }} products</span>
        <div class="pager-actions">
          <button type="button" class="btn btn-outline btn-sm" [disabled]="pager.page() <= 1" (click)="pager.prev()">Previous</button>
          <span>Page {{ pager.page() }} / {{ pager.totalPages() }}</span>
          <button type="button" class="btn btn-outline btn-sm" [disabled]="pager.page() >= pager.totalPages()" (click)="pager.next()">Next</button>
        </div>
      </div>
    }

    <app-modal [open]="modalOpen()" [title]="editingId() ? 'Edit Product' : 'Add Product'" maxWidth="640px" (closed)="modalOpen.set(false)">
      <form id="productForm" [formGroup]="form" (ngSubmit)="save()">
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

        <div class="grid-2">
          <div class="form-group"><label>Wholesale Price (Optional)</label><input type="number" step="0.01" min="0" class="form-control" formControlName="wholesalePrice" placeholder="e.g. 90" /></div>
          <div class="form-group"><label>Wholesale Min Qty</label><input type="number" step="1" min="0" class="form-control" formControlName="wholesaleMinQty" placeholder="e.g. 10" /></div>
        </div>

        <div class="grid-3">
          <div class="form-group"><label>Variant / Size Label</label><input type="text" class="form-control" formControlName="variantLabel" [placeholder]="shopProfile.activeOption().variantPlaceholder" /></div>
          <div class="form-group"><label>Bulk Pack Unit</label><input type="text" class="form-control" formControlName="bulkUnitName" [placeholder]="shopProfile.activeOption().bulkUnitPlaceholder" /></div>
          <div class="form-group"><label>Units per Bulk Pack</label><input type="number" step="0.001" min="0.001" class="form-control" formControlName="unitsPerBulk" placeholder="e.g. 12" /></div>
        </div>

        @if (shopProfile.showExpiryControls() && !editingId() && (form.controls.initialStock.value || 0) > 0) {
          <div class="grid-2">
            <div class="form-group"><label>Opening Lot Batch # (Optional)</label><input type="text" class="form-control" formControlName="batchNumber" placeholder="e.g. B-2026A" /></div>
            <div class="form-group"><label>Opening Lot Expiry (Optional)</label><input type="date" class="form-control" formControlName="expiryDate" /></div>
          </div>
        }

        <div class="form-group">
          <label class="check-row"><input type="checkbox" formControlName="isActive" /> Active Product</label>
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="modalOpen.set(false)">Cancel</button>
        <button type="submit" form="productForm" class="btn btn-primary" [disabled]="saving()">{{ saving() ? 'Saving...' : 'Save Product' }}</button>
      </ng-container>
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

      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="importModalOpen.set(false)">Close</button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="importRows().length === 0 || importing()"
          (click)="runBulkImport()">
          {{ importing() ? 'Importing...' : 'Import ' + importRows().length + ' Product(s)' }}
        </button>
      </ng-container>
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

    <app-modal
      [open]="stickerModalOpen()"
      title="Barcode Sticker &amp; Hang-Tag Printer"
      subtitle="Select/unselect items, set copies, customize visible fields, and choose A4 sheet or thermal roll layout."
      maxWidth="880px"
      (closed)="stickerModalOpen.set(false)">
      <div class="sticker-config no-print">
        <!-- Row 1: Style + Columns + Selection Summary -->
        <div class="sticker-toolbar">
          <div class="mode-seg" role="group" aria-label="Label layout">
            <button type="button" [class.active]="stickerStyle() === 'standard'" (click)="stickerStyle.set('standard')">Standard Sticker</button>
            <button type="button" [class.active]="stickerStyle() === 'hangtag'" (click)="stickerStyle.set('hangtag')">Garment Hang-Tag</button>
            <button type="button" [class.active]="stickerStyle() === 'thermal'" (click)="stickerStyle.set('thermal')">Thermal 50×25mm</button>
          </div>

          @if (stickerStyle() !== 'thermal') {
            <label class="inline-ctrl-sm">
              <span>Columns</span>
              <select class="form-control" style="width:auto;padding:0.25rem 0.5rem" [ngModel]="stickerCols()" (ngModelChange)="stickerCols.set(+$event)">
                <option [ngValue]="2">2 / row</option>
                <option [ngValue]="3">3 / row</option>
                <option [ngValue]="4">4 / row</option>
              </select>
            </label>
          }

          <span class="badge badge-indigo">
            {{ selectedStickerProductCount() }} selected • {{ stickerLabels().length }} label(s)
          </span>
        </div>

        <!-- Row 2: Field Visibility Toggles -->
        <div class="sticker-toggles">
          <label class="check-row-sm"><input type="checkbox" [ngModel]="stickerShowStore()" (ngModelChange)="stickerShowStore.set($event)" /> Store Name</label>
          <label class="check-row-sm"><input type="checkbox" [ngModel]="stickerShowPrice()" (ngModelChange)="stickerShowPrice.set($event)" /> Price / MRP</label>
          <label class="check-row-sm"><input type="checkbox" [ngModel]="stickerShowVariant()" (ngModelChange)="stickerShowVariant.set($event)" /> Size / Variant</label>
          <label class="check-row-sm"><input type="checkbox" [ngModel]="stickerShowCode()" (ngModelChange)="stickerShowCode.set($event)" /> SKU / Code Text</label>
          @if (shopProfile.showExpiryControls()) {
            <label class="check-row-sm"><input type="checkbox" [ngModel]="stickerShowExpiry()" (ngModelChange)="stickerShowExpiry.set($event)" /> Expiry Date</label>
          }
        </div>

        <!-- Row 3: Search + Select/Unselect + Bulk Copies -->
        <div class="sticker-filter-row">
          <div class="search-wrap" style="min-width:190px">
            <lucide-icon [img]="Search" [size]="14" class="search-icon" />
            <input
              type="text"
              class="form-control"
              placeholder="Search items for labels..."
              [ngModel]="stickerSearch()"
              (ngModelChange)="stickerSearch.set($event)" />
          </div>
          <label class="check-row-sm">
            <input type="checkbox" [ngModel]="stickerSelectedOnly()" (ngModelChange)="stickerSelectedOnly.set($event)" />
            Selected Only
          </label>
          <div class="sticker-quick-btns">
            <button type="button" class="btn btn-outline btn-sm" (click)="selectAllStickers()">Select All</button>
            <button type="button" class="btn btn-outline btn-sm" (click)="unselectAllStickers()">Unselect All</button>
            <button type="button" class="btn btn-outline btn-sm" (click)="fillStickerCounts('stock')">Match Stock</button>
            <div class="bulk-qty-grp">
              <input
                type="number"
                min="1"
                max="100"
                class="form-control"
                aria-label="Copies for selected items"
                [ngModel]="stickerBulkQty()"
                (ngModelChange)="stickerBulkQty.set(Math.max(1, Math.min(100, +$event || 1)))" />
              <button type="button" class="btn btn-outline btn-sm" (click)="applyBulkCopiesToSelected()">Set Copies</button>
            </div>
          </div>
        </div>

        <!-- Product Selection Table -->
        <div class="table-wrapper" style="max-height:230px;overflow:auto">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:36px">
                  <input
                    type="checkbox"
                    aria-label="Select or unselect all shown products"
                    [checked]="allStickerRowsSelected()"
                    (change)="toggleAllStickerRows($any($event.target).checked)" />
                </th>
                <th>Product</th>
                <th>Barcode / SKU</th>
                <th class="num">Stock</th>
                <th class="num">Price</th>
                <th class="num">Copies</th>
              </tr>
            </thead>
            <tbody>
              @for (p of stickerFilteredProducts(); track p.id) {
                @let isSel = (stickerCounts()[p.id] || 0) > 0;
                <tr [class.sel-row]="isSel">
                  <td>
                    <input
                      type="checkbox"
                      [attr.aria-label]="'Select ' + p.name"
                      [checked]="isSel"
                      (change)="toggleStickerProduct(p, $any($event.target).checked)" />
                  </td>
                  <td>
                    <strong>{{ p.name }}</strong>
                    @if (p.variantLabel) {
                      <span class="badge badge-neutral" style="margin-left:0.3rem;font-size:0.68rem">{{ p.variantLabel }}</span>
                    }
                  </td>
                  <td><code>{{ p.barcode || p.sku || 'AKN-' + p.id.slice(0, 6).toUpperCase() }}</code></td>
                  <td class="num">{{ p.currentStock }} {{ p.unit }}</td>
                  <td class="num">{{ p.sellingPrice | inr:true }}</td>
                  <td class="num" style="width:88px">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      class="form-control"
                      style="padding:0.25rem 0.45rem;text-align:right"
                      [ngModel]="stickerCounts()[p.id] || 0"
                      (ngModelChange)="setStickerCount(p.id, +$event || 0)" />
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="empty-row">No matching products found.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      @if (stickerLabels().length > 0) {
        <div
          class="sticker-sheet"
          [class.hangtag-sheet]="stickerStyle() === 'hangtag'"
          [class.thermal-sheet]="stickerStyle() === 'thermal'"
          [style.grid-template-columns]="stickerStyle() === 'thermal' ? 'repeat(2, minmax(0, 210px))' : 'repeat(' + stickerCols() + ', minmax(0, 1fr))'">
          @for (lbl of stickerLabels().slice(0, 48); track $index) {
            <div
              class="sticker-cell"
              [class.hangtag-cell]="stickerStyle() === 'hangtag'"
              [class.thermal-cell]="stickerStyle() === 'thermal'">
              @if (stickerStyle() === 'hangtag') {
                <span class="tag-hole" aria-hidden="true"></span>
              }
              @if (stickerShowStore()) {
                <small class="tag-biz">{{ auth.user()?.businessName || 'Store Tag' }}</small>
              }
              <strong class="lbl-name">{{ lbl.name }}</strong>
              @if (stickerShowVariant() && lbl.variant) {
                <span class="lbl-var">{{ lbl.variant }}</span>
              }
              <svg [attr.viewBox]="'0 0 ' + lbl.bars.totalWidth + ' 42'" class="barcode-svg" preserveAspectRatio="none">
                @for (b of lbl.bars.bars; track $index) {
                  <rect [attr.x]="b.x" y="2" [attr.width]="b.width" height="38" fill="#0f172a" />
                }
              </svg>
              @if (stickerShowCode() || stickerShowPrice()) {
                <div class="lbl-meta">
                  <span>{{ stickerShowCode() ? lbl.code : '' }}</span>
                  @if (stickerShowPrice()) {
                    <b>{{ stickerStyle() === 'hangtag' ? 'MRP ' : '' }}{{ lbl.price | inr:true }}</b>
                  }
                </div>
              }
              @if (stickerShowExpiry() && lbl.expiry) {
                <small class="lbl-exp">Exp: {{ lbl.expiry }}</small>
              }
            </div>
          }
        </div>
        @if (stickerLabels().length > 48) {
          <p class="sub" style="margin-top:0.45rem;text-align:center">Showing first 48 labels in preview. All {{ stickerLabels().length }} labels will print.</p>
        }
      } @else {
        <p class="empty-row" style="padding:1rem">Select one or more products above to preview and print barcode labels.</p>
      }
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="stickerModalOpen.set(false)">Close</button>
        <button type="button" class="btn btn-primary" [disabled]="stickerLabels().length === 0" (click)="printStickers()">
          <lucide-icon [img]="Printer" [size]="16" />
          <span>Print {{ stickerLabels().length }} Sticker(s)</span>
        </button>
      </ng-container>
    </app-modal>

    <app-modal
      [open]="batchesModalOpen()"
      [title]="'FEFO Batch Lots — ' + (selectedBatchProduct()?.name || '')"
      subtitle="Batches are automatically deducted Earliest-Expiry-First (FEFO) during POS billing."
      maxWidth="640px"
      (closed)="batchesModalOpen.set(false)">
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Batch #</th>
              <th>Expiry Date</th>
              <th class="num">Cost Price</th>
              <th class="num">Remaining Qty</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            @for (b of productBatches(); track b.id) {
              <tr>
                <td><strong>{{ b.batchNumber }}</strong></td>
                <td>{{ b.expiryDate || '—' }}</td>
                <td class="num">{{ b.costPrice | inr:true }}</td>
                <td class="num"><strong>{{ b.remainingQuantity }}</strong></td>
                <td>
                  <span class="badge"
                    [class.badge-danger]="b.isExpired"
                    [class.badge-warning]="!b.isExpired && b.isExpiringSoon"
                    [class.badge-success]="!b.isExpired && !b.isExpiringSoon">
                    {{ b.isExpired ? 'Expired' : b.isExpiringSoon ? 'Expiring Soon' : 'Active' }}
                  </span>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="empty-row">No remaining batch lots found for this product.</td></tr>
            }
          </tbody>
        </table>
      </div>
    </app-modal>

    <app-modal
      [open]="matrixModalOpen()"
      title="Size × Color Variant Matrix"
      subtitle="Generate multiple size/color garment or fabric SKUs in one step. Works seamlessly with existing POS & inventory."
      maxWidth="760px"
      (closed)="matrixModalOpen.set(false)">
      <div class="matrix-box">
        <div class="grid-2">
          <div class="form-group">
            <label>Base Product Name *</label>
            <input type="text" class="form-control" placeholder="e.g. Men's Cotton Formal Shirt" [ngModel]="matrixName()" (ngModelChange)="matrixName.set($event)" />
          </div>
          <div class="form-group">
            <label>Category *</label>
            <input type="text" class="form-control" list="matrixCatList" placeholder="e.g. Men's Wear / Sarees" [ngModel]="matrixCategory()" (ngModelChange)="matrixCategory.set($event)" />
            <datalist id="matrixCatList">
              @for (c of categories(); track c.id) {
                <option [value]="c.name"></option>
              }
            </datalist>
          </div>
        </div>

        <div class="grid-3">
          <div class="form-group">
            <label>SKU Prefix *</label>
            <input type="text" class="form-control" placeholder="e.g. SHRT" [ngModel]="matrixSkuPrefix()" (ngModelChange)="matrixSkuPrefix.set($event)" />
          </div>
          <div class="form-group">
            <label>HSN / SAC</label>
            <input type="text" class="form-control" placeholder="e.g. 6205 / 5208" [ngModel]="matrixHsn()" (ngModelChange)="matrixHsn.set($event)" />
          </div>
          <div class="form-group">
            <label>Unit</label>
            <select class="form-control" [ngModel]="matrixUnit()" (ngModelChange)="matrixUnit.set($event)">
              <option value="PCS">PCS (Pieces)</option>
              <option value="MTR">MTR (Meters)</option>
              <option value="SET">SET (Sets)</option>
              <option value="BOX">BOX (Boxes)</option>
            </select>
          </div>
        </div>

        <div class="grid-3">
          <div class="form-group">
            <label>Cost Price (₹)</label>
            <input type="number" min="0" step="0.01" class="form-control" [ngModel]="matrixCost()" (ngModelChange)="matrixCost.set(+$event || 0)" />
          </div>
          <div class="form-group">
            <label>Selling Price (₹) *</label>
            <input type="number" min="0.01" step="0.01" class="form-control" [ngModel]="matrixPrice()" (ngModelChange)="matrixPrice.set(+$event || 0)" />
          </div>
          <div class="form-group">
            <label>GST Tax %</label>
            <input type="number" min="0" max="100" step="0.5" class="form-control" [ngModel]="matrixTaxRate()" (ngModelChange)="matrixTaxRate.set(+$event || 0)" />
          </div>
        </div>

        <div class="grid-3">
          <div class="form-group">
            <label>Wholesale Price (₹, Optional)</label>
            <input type="number" min="0" step="0.01" class="form-control" [ngModel]="matrixWholesalePrice()" (ngModelChange)="matrixWholesalePrice.set($event ? +$event : null)" />
          </div>
          <div class="form-group">
            <label>Stock per Variant</label>
            <input type="number" min="0" step="0.5" class="form-control" [ngModel]="matrixStock()" (ngModelChange)="matrixStock.set(+$event || 0)" />
          </div>
          <div class="form-group">
            <label>Reorder Level</label>
            <input type="number" min="0" step="1" class="form-control" [ngModel]="matrixReorder()" (ngModelChange)="matrixReorder.set(+$event || 0)" />
          </div>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label>Sizes (comma-separated)</label>
            <input type="text" class="form-control" placeholder="S, M, L, XL, XXL" [ngModel]="matrixSizes()" (ngModelChange)="matrixSizes.set($event)" />
            <div class="preset-chips">
              <button type="button" (click)="matrixSizes.set('S, M, L, XL, XXL')">S–XXL</button>
              <button type="button" (click)="matrixSizes.set('38, 40, 42, 44')">38–44</button>
              <button type="button" (click)="matrixSizes.set('28, 30, 32, 34, 36')">28–36</button>
              <button type="button" (click)="matrixSizes.set('Free Size')">Free Size</button>
            </div>
          </div>
          <div class="form-group">
            <label>Colors / Designs (comma-separated)</label>
            <input type="text" class="form-control" placeholder="White, Navy, Maroon" [ngModel]="matrixColors()" (ngModelChange)="matrixColors.set($event)" />
          </div>
        </div>

        @if (matrixPreviewRows().length > 0) {
          <div class="table-wrapper" style="max-height:190px;overflow:auto">
            <table class="data-table">
              <thead>
                <tr><th>SKU</th><th>Product</th><th>Variant</th><th class="num">Price</th><th class="num">Stock</th></tr>
              </thead>
              <tbody>
                @for (row of matrixPreviewRows(); track row.sku) {
                  <tr>
                    <td><code>{{ row.sku }}</code></td>
                    <td><strong>{{ row.name }}</strong></td>
                    <td><span class="badge badge-indigo">{{ row.variantLabel }}</span></td>
                    <td class="num">{{ row.sellingPrice | inr:true }}</td>
                    <td class="num">{{ row.initialStock }} {{ row.unit }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p class="empty-row" style="padding:0.75rem">Enter a product name, selling price, and at least one size or color to preview generated variants.</p>
        }
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="matrixModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="matrixSaving() || matrixPreviewRows().length === 0" (click)="saveMatrixVariants()">
          {{ matrixSaving() ? 'Creating...' : 'Create ' + matrixPreviewRows().length + ' Variant(s)' }}
        </button>
      </ng-container>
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
    .import-box, .sticker-config, .matrix-box { display: flex; flex-direction: column; gap: 0.9rem; }
    .sticker-toolbar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.6rem; }
    .sticker-toggles { display: flex; flex-wrap: wrap; gap: 0.75rem; padding: 0.45rem 0.65rem; border-radius: 9px; background: #f8fafc; border: 1px solid #e2e8f0; }
    .sticker-filter-row { display: flex; align-items: center; flex-wrap: wrap; gap: 0.55rem; }
    .check-row-sm { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.78rem; font-weight: 600; color: #334155; cursor: pointer; }
    .inline-ctrl-sm { display: inline-flex; align-items: center; gap: 0.35rem; span { font-size: 0.76rem; font-weight: 600; color: #64748b; } }
    .bulk-qty-grp { display: inline-flex; align-items: center; gap: 0.25rem; input { width: 58px; padding: 0.22rem 0.4rem; text-align: center; } }
    .sel-row { background: #eef2ff !important; }
    .sticker-quick-btns { display: flex; gap: 0.4rem; flex-wrap: wrap; align-items: center; margin-left: auto; }
    .mode-seg {
      display: inline-flex; padding: 0.2rem; border-radius: 8px; background: #f1f5f9; gap: 0.15rem;
      button {
        border: none; background: transparent; padding: 0.28rem 0.65rem; border-radius: 6px;
        font-size: 0.76rem; font-weight: 600; color: #64748b; cursor: pointer;
        &.active { background: #fff; color: #4338ca; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08); }
      }
    }
    .preset-chips {
      display: flex; gap: 0.35rem; flex-wrap: wrap; margin-top: 0.35rem;
      button {
        border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; border-radius: 999px;
        padding: 0.14rem 0.55rem; font-size: 0.72rem; font-weight: 600; cursor: pointer;
        &:hover { border-color: #4f46e5; color: #4338ca; background: #eef2ff; }
      }
    }
    .sticker-sheet {
      margin-top: 1rem; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.65rem;
      padding: 0.5rem; border: 1px dashed #cbd5e1; border-radius: 10px; background: #fff;
      @media (max-width: 640px) { grid-template-columns: repeat(2, 1fr); }
    }
    .sticker-cell {
      border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.45rem 0.55rem; text-align: center;
      display: flex; flex-direction: column; align-items: center; gap: 0.2rem; break-inside: avoid;
      &.hangtag-cell { padding: 0.75rem 0.65rem 0.6rem; border-radius: 10px; border: 1.5px solid #94a3b8; }
      .tag-hole { width: 10px; height: 10px; border-radius: 999px; border: 1.5px solid #64748b; margin-bottom: 0.15rem; }
      .tag-biz { font-size: 0.62rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #475569; }
      .lbl-name { font-size: 0.74rem; color: #0f172a; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .lbl-var { font-size: 0.66rem; font-weight: 700; padding: 0.06rem 0.42rem; border-radius: 999px; background: #eef2ff; color: #3730a3; }
      .barcode-svg { width: 100%; height: 34px; }
      .lbl-meta { width: 100%; display: flex; justify-content: space-between; font-size: 0.68rem; color: #334155; }
      .lbl-exp { font-size: 0.64rem; color: #64748b; }
    }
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
    .inline-filter { display: inline-flex; align-items: center; gap: 0.4rem; span { font-size: 0.78rem; font-weight: 600; color: #64748b; } @media (max-width: 600px) { width: 100%; } }
    .cat-select { width: 185px; @media (max-width: 600px) { flex: 1; width: 100%; } }
    .check-row { display: flex; align-items: center; gap: 0.45rem; font-size: 0.88rem; cursor: pointer; }
    .sub { font-size: 0.76rem; color: #64748b; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem; @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.85rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
  `]
})
export class ProductsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  readonly auth = inject(AuthService);
  readonly branchCtx = inject(BranchContextService);
  readonly shopProfile = inject(ShopProfileService);
  private readonly confirmDlg = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  private initialized = false;
  constructor() {
    effect(() => {
      this.branchCtx.selectedBranchId();
      if (this.initialized) {
        this.loadProducts();
      }
    }, { allowSignalWrites: true });
  }

  readonly products = signal<Product[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly search = signal('');
  readonly categoryId = signal('');
  readonly lowStockOnly = signal(false);
  readonly expiringOnly = signal(false);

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

  readonly stickerModalOpen = signal(false);
  readonly stickerStyle = signal<'standard' | 'hangtag' | 'thermal'>('standard');
  readonly stickerCols = signal(3);
  readonly stickerSearch = signal('');
  readonly stickerSelectedOnly = signal(false);
  readonly stickerBulkQty = signal(2);
  readonly stickerShowStore = signal(true);
  readonly stickerShowPrice = signal(true);
  readonly stickerShowVariant = signal(true);
  readonly stickerShowCode = signal(true);
  readonly stickerShowExpiry = signal(false);
  readonly stickerCounts = signal<Record<string, number>>({});
  readonly Math = Math;

  readonly stickerFilteredProducts = computed(() => {
    const q = this.stickerSearch().trim().toLowerCase();
    const selOnly = this.stickerSelectedOnly();
    const counts = this.stickerCounts();
    return this.products().filter((p) => {
      if (selOnly && !(counts[p.id] > 0)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku?.toLowerCase().includes(q) ?? false) ||
        (p.barcode?.toLowerCase().includes(q) ?? false) ||
        (p.variantLabel?.toLowerCase().includes(q) ?? false)
      );
    });
  });

  readonly selectedStickerProductCount = computed(() =>
    Object.values(this.stickerCounts()).filter((c) => c > 0).length
  );

  readonly allStickerRowsSelected = computed(() => {
    const rows = this.stickerFilteredProducts();
    if (rows.length === 0) return false;
    const counts = this.stickerCounts();
    return rows.every((p) => (counts[p.id] || 0) > 0);
  });

  readonly matrixModalOpen = signal(false);
  readonly matrixSaving = signal(false);
  readonly matrixName = signal('');
  readonly matrixCategory = signal("Men's Wear");
  readonly matrixSkuPrefix = signal('GAR');
  readonly matrixHsn = signal('6205');
  readonly matrixUnit = signal('PCS');
  readonly matrixCost = signal(400);
  readonly matrixPrice = signal(799);
  readonly matrixWholesalePrice = signal<number | null>(null);
  readonly matrixTaxRate = signal(5);
  readonly matrixStock = signal(10);
  readonly matrixReorder = signal(3);
  readonly matrixSizes = signal('S, M, L, XL');
  readonly matrixColors = signal('White, Navy');

  readonly matrixPreviewRows = computed<BulkProductImportItem[]>(() => {
    const baseName = this.matrixName().trim();
    const price = this.matrixPrice();
    if (!baseName || price <= 0) return [];
    const sizes = this.matrixSizes().split(',').map((s) => s.trim()).filter(Boolean);
    const colors = this.matrixColors().split(',').map((c) => c.trim()).filter(Boolean);
    if (sizes.length === 0 && colors.length === 0) return [];

    const sizeList = sizes.length > 0 ? sizes : [''];
    const colorList = colors.length > 0 ? colors : [''];
    const prefix = (this.matrixSkuPrefix().trim() || baseName.slice(0, 4)).replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'SKU';
    const cat = this.matrixCategory().trim() || 'Apparel';
    const rows: BulkProductImportItem[] = [];

    for (const size of sizeList) {
      for (const color of colorList) {
        const variantParts = [size, color].filter(Boolean);
        const variantLabel = variantParts.join(' / ');
        const sizeCode = size.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
        const colorCode = color.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
        const sku = [prefix, sizeCode, colorCode].filter(Boolean).join('-');
        rows.push({
          name: baseName,
          categoryName: cat,
          sku,
          barcode: sku,
          hsnSacCode: this.matrixHsn().trim() || null,
          unit: this.matrixUnit(),
          costPrice: Math.max(0, this.matrixCost()),
          sellingPrice: price,
          taxRate: Math.max(0, Math.min(100, this.matrixTaxRate())),
          initialStock: Math.max(0, this.matrixStock()),
          reorderLevel: Math.max(0, this.matrixReorder()),
          variantLabel: variantLabel || null,
          wholesalePrice: this.matrixWholesalePrice() && this.matrixWholesalePrice()! > 0 ? this.matrixWholesalePrice() : null,
          wholesaleMinQty: this.matrixWholesalePrice() && this.matrixWholesalePrice()! > 0 ? 5 : null
        });
      }
    }
    return rows.slice(0, 60);
  });

  readonly batchesModalOpen = signal(false);
  readonly selectedBatchProduct = signal<Product | null>(null);
  readonly productBatches = signal<ProductBatch[]>([]);

  readonly stickerLabels = computed(() => {
    const counts = this.stickerCounts();
    const labels: { name: string; variant?: string | null; code: string; price: number; expiry?: string | null; bars: ReturnType<typeof encodeCode39Bars> }[] = [];
    for (const p of this.products()) {
      const count = Math.min(100, Math.max(0, counts[p.id] || 0));
      if (count === 0) continue;
      const code = (p.barcode || p.sku || `AKN-${p.id.slice(0, 6)}`).toUpperCase();
      const bars = encodeCode39Bars(code);
      for (let i = 0; i < count; i++) {
        labels.push({ name: p.name, variant: p.variantLabel, code, price: p.sellingPrice, expiry: p.expiryDate, bars });
      }
    }
    return labels;
  });

  readonly visibleProducts = computed(() => {
    const q = this.search().trim().toLowerCase();
    const catId = this.categoryId();
    const lowOnly = this.lowStockOnly();
    const expOnly = this.expiringOnly();
    return this.products().filter((p) => {
      if (catId && p.categoryId !== catId) return false;
      if (lowOnly && !p.isLowStock) return false;
      if (expOnly && !p.isExpiringSoon && !p.isExpired) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku?.toLowerCase().includes(q) ?? false) ||
        (p.barcode?.toLowerCase().includes(q) ?? false)
      );
    });
  });

  readonly pager = createPagination(this.visibleProducts, 25);

  readonly PackagePlus = PackagePlus;
  readonly Pencil = Pencil;
  readonly Search = Search;
  readonly X = X;
  readonly FileUp = FileUp;
  readonly FileDown = FileDown;
  readonly RotateCcw = RotateCcw;
  readonly RefreshCw = RefreshCw;
  readonly Sparkles = Sparkles;
  readonly Barcode = Barcode;
  readonly Printer = Printer;
  readonly Layers = Layers;
  readonly Trash2 = Trash2;
  readonly Copy = Copy;

  get canEdit(): boolean {
    return this.auth.hasPermission('products.edit');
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
    wholesalePrice: [null as number | null, [Validators.min(0)]],
    wholesaleMinQty: [null as number | null, [Validators.min(1)]],
    variantLabel: [''],
    bulkUnitName: [''],
    unitsPerBulk: [null as number | null, [Validators.min(0.001)]],
    taxRate: [0, [Validators.min(0)]],
    initialStock: [0, [Validators.min(0)]],
    reorderLevel: [5, [Validators.min(0)]],
    batchNumber: [''],
    expiryDate: [''],
    isActive: [true]
  });

  ngOnInit(): void {
    this.initialized = true;
    this.api.getCategories().subscribe((res) => this.categories.set(res));
    this.loadProducts();
  }

  loadProducts(): void {
    this.loading.set(true);
    this.loadError.set(false);
    const branchId = this.branchCtx.selectedBranchId() || '';
    this.api.getProducts('', '', false, undefined, undefined, branchId).subscribe({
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
    this.expiringOnly.set(false);
  }

  openStickerModal(): void {
    this.stickerStyle.set(this.shopProfile.preferHangTags() ? 'hangtag' : 'standard');
    this.stickerShowExpiry.set(this.shopProfile.showExpiryControls());
    this.stickerSearch.set('');
    this.stickerSelectedOnly.set(false);
    const prefill: Record<string, number> = {};
    for (const p of this.visibleProducts().slice(0, 6)) {
      prefill[p.id] = 2;
    }
    this.stickerCounts.set(prefill);
    this.stickerModalOpen.set(true);
  }

  openStickerForProduct(p: Product): void {
    this.stickerStyle.set(this.shopProfile.preferHangTags() ? 'hangtag' : 'standard');
    this.stickerShowExpiry.set(this.shopProfile.showExpiryControls());
    this.stickerSearch.set('');
    this.stickerSelectedOnly.set(true);
    const qty = Math.min(100, Math.max(1, Math.round(p.currentStock || 1)));
    this.stickerCounts.set({ [p.id]: qty });
    this.stickerModalOpen.set(true);
  }

  toggleStickerProduct(p: Product, checked: boolean): void {
    this.stickerCounts.update((prev) => ({
      ...prev,
      [p.id]: checked ? Math.max(1, prev[p.id] || this.stickerBulkQty()) : 0
    }));
  }

  toggleAllStickerRows(checked: boolean): void {
    if (checked) {
      this.selectAllStickers();
    } else {
      this.unselectAllStickers();
    }
  }

  selectAllStickers(): void {
    const qty = Math.max(1, this.stickerBulkQty());
    this.stickerCounts.update((prev) => {
      const next = { ...prev };
      for (const p of this.stickerFilteredProducts()) {
        next[p.id] = prev[p.id] > 0 ? prev[p.id] : qty;
      }
      return next;
    });
  }

  unselectAllStickers(): void {
    this.stickerCounts.update((prev) => {
      const next = { ...prev };
      for (const p of this.stickerFilteredProducts()) {
        delete next[p.id];
      }
      return next;
    });
  }

  applyBulkCopiesToSelected(): void {
    const qty = Math.max(1, Math.min(100, this.stickerBulkQty()));
    this.stickerCounts.update((prev) => {
      const next: Record<string, number> = {};
      for (const [id, count] of Object.entries(prev)) {
        if (count > 0) next[id] = qty;
      }
      return next;
    });
  }

  setStickerCount(productId: string, count: number): void {
    const clamped = Math.min(100, Math.max(0, Math.round(count)));
    this.stickerCounts.update((prev) => ({ ...prev, [productId]: clamped }));
  }

  printStickers(): void {
    const labels = this.stickerLabels();
    if (labels.length === 0) return;

    const style = this.stickerStyle();
    const cols = style === 'thermal' ? 1 : this.stickerCols();
    const bizName = this.escapeHtml(this.auth.user()?.businessName || 'Store Tag');
    const showStore = this.stickerShowStore();
    const showPrice = this.stickerShowPrice();
    const showVariant = this.stickerShowVariant();
    const showCode = this.stickerShowCode();
    const showExpiry = this.stickerShowExpiry();

    const cardsHtml = labels.map((lbl) => {
      const rects = lbl.bars.bars
        .map((b) => `<rect x="${b.x}" y="2" width="${b.width}" height="38" fill="#0f172a"/>`)
        .join('');
      const priceText = `₹${lbl.price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      return `
        <div class="cell ${style}">
          ${style === 'hangtag' ? '<span class="hole"></span>' : ''}
          ${showStore ? `<div class="biz">${bizName}</div>` : ''}
          <div class="name">${this.escapeHtml(lbl.name)}</div>
          ${showVariant && lbl.variant ? `<div class="var">${this.escapeHtml(lbl.variant)}</div>` : ''}
          <svg viewBox="0 0 ${lbl.bars.totalWidth} 42" class="bars" preserveAspectRatio="none">${rects}</svg>
          ${showCode || showPrice ? `<div class="meta"><span>${showCode ? this.escapeHtml(lbl.code) : ''}</span><b>${showPrice ? (style === 'hangtag' ? 'MRP ' : '') + priceText : ''}</b></div>` : ''}
          ${showExpiry && lbl.expiry ? `<div class="exp">Exp: ${this.escapeHtml(lbl.expiry)}</div>` : ''}
        </div>`;
    }).join('');

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      window.print();
      return;
    }

    const pageCss = style === 'thermal'
      ? `@page { size: 50mm 25mm; margin: 1mm; } .sheet { display: block; } .cell.thermal { width: 48mm; height: 23mm; page-break-after: always; border: none; padding: 1mm; box-sizing: border-box; }`
      : `@page { size: A4; margin: 8mm; } .sheet { display: grid; grid-template-columns: repeat(${cols}, minmax(0, 1fr)); gap: 6px; }`;

    win.document.write(`<!doctype html><html><head><title>Barcode Labels</title><style>
      body { font-family: Inter, -apple-system, sans-serif; margin: 0; color: #0f172a; }
      ${pageCss}
      .cell { border: 1px solid #cbd5e1; border-radius: 6px; padding: 7px 8px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; break-inside: avoid; }
      .cell.hangtag { border: 1.5px solid #64748b; border-radius: 10px; padding: 12px 10px 9px; }
      .hole { width: 10px; height: 10px; border: 1.5px solid #64748b; border-radius: 50%; margin-bottom: 2px; }
      .biz { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #475569; }
      .name { font-size: 11px; font-weight: 700; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .var { font-size: 10px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: #eef2ff; color: #3730a3; }
      .bars { width: 100%; height: 34px; }
      .meta { width: 100%; display: flex; justify-content: space-between; font-size: 10px; }
      .exp { font-size: 9px; color: #64748b; }
    </style></head><body><div class="sheet">${cardsHtml}</div><script>window.onload=function(){window.print();};</script></body></html>`);
    win.document.close();
  }

  private escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
        this.toast.error('Failed to load pack', extractApiError(err, 'Could not apply starter pack.'));
      }
    });
  }

  downloadSampleCsv(): void {
    const blob = new Blob([SAMPLE_PRODUCT_CSV], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, 'aknova-products-sample.csv');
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
        this.toast.error('Import failed', extractApiError(err, 'Could not import CSV rows.'));
      }
    });
  }

  openCreate(): void {
    const preset = this.shopProfile.activeOption();
    this.editingId.set(null);
    this.form.reset({
      categoryId: this.categories()[0]?.id || '',
      name: '',
      sku: '',
      barcode: '',
      hsnSacCode: '',
      unit: preset.defaultUnit,
      costPrice: 0,
      sellingPrice: 0,
      wholesalePrice: null,
      wholesaleMinQty: null,
      variantLabel: '',
      bulkUnitName: '',
      unitsPerBulk: null,
      taxRate: preset.defaultTaxRate,
      initialStock: 0,
      reorderLevel: 5,
      batchNumber: '',
      expiryDate: '',
      isActive: true
    });
    this.modalOpen.set(true);
  }

  cloneProduct(p: Product): void {
    this.editingId.set(null);
    this.form.reset({
      categoryId: p.categoryId,
      name: `${p.name} (Copy)`,
      sku: '',
      barcode: '',
      hsnSacCode: p.hsnSacCode || '',
      unit: p.unit,
      costPrice: p.costPrice,
      sellingPrice: p.sellingPrice,
      wholesalePrice: p.wholesalePrice ?? null,
      wholesaleMinQty: p.wholesaleMinQty ?? null,
      variantLabel: p.variantLabel || '',
      bulkUnitName: p.bulkUnitName || '',
      unitsPerBulk: p.unitsPerBulk ?? null,
      taxRate: p.taxRate,
      initialStock: 0,
      reorderLevel: p.reorderLevel,
      batchNumber: '',
      expiryDate: '',
      isActive: true
    });
    this.modalOpen.set(true);
  }

  exportProductsCsv(): void {
    const list = this.visibleProducts();
    if (list.length === 0) {
      this.toast.info('Nothing to export', 'No products match the current filter.');
      return;
    }
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = ['Name', 'Category', 'SKU', 'Barcode', 'HSN/SAC', 'Unit', 'CostPrice', 'SellingPrice', 'TaxRate', 'Stock', 'ReorderLevel', 'Variant', 'WholesalePrice'];
    const rows = list.map((p) =>
      [p.name, p.categoryName, p.sku ?? '', p.barcode ?? '', p.hsnSacCode ?? '', p.unit, p.costPrice, p.sellingPrice, p.taxRate, p.currentStock, p.reorderLevel, p.variantLabel ?? '', p.wholesalePrice ?? '']
        .map(esc)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, `aknova-products-${new Date().toISOString().slice(0, 10)}.csv`);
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
      wholesalePrice: p.wholesalePrice ?? null,
      wholesaleMinQty: p.wholesaleMinQty ?? null,
      variantLabel: p.variantLabel || '',
      bulkUnitName: p.bulkUnitName || '',
      unitsPerBulk: p.unitsPerBulk ?? null,
      taxRate: p.taxRate,
      initialStock: p.currentStock,
      reorderLevel: p.reorderLevel,
      batchNumber: '',
      expiryDate: '',
      isActive: p.isActive
    });
    this.modalOpen.set(true);
  }

  openBatches(p: Product): void {
    this.selectedBatchProduct.set(p);
    this.productBatches.set([]);
    this.batchesModalOpen.set(true);
    this.api.getProductBatches(p.id).subscribe({
      next: (list) => this.productBatches.set(list),
      error: () => this.toast.error('Batch load failed', 'Could not load FEFO batch lots.')
    });
  }

  fillStickerCounts(mode: 'one' | 'stock' | 'clear'): void {
    const next: Record<string, number> = {};
    if (mode !== 'clear') {
      for (const p of this.stickerFilteredProducts()) {
        next[p.id] = mode === 'one' ? 1 : Math.min(100, Math.max(0, Math.round(p.currentStock)));
      }
    }
    this.stickerCounts.set(next);
  }

  openMatrixModal(): void {
    if (this.categories().length > 0 && !this.matrixCategory()) {
      this.matrixCategory.set(this.categories()[0].name);
    }
    this.matrixModalOpen.set(true);
  }

  saveMatrixVariants(): void {
    const rows = this.matrixPreviewRows();
    if (rows.length === 0) return;
    this.matrixSaving.set(true);
    this.api.bulkImportProducts(rows).subscribe({
      next: (res) => {
        this.matrixSaving.set(false);
        this.matrixModalOpen.set(false);
        this.toast.success(
          'Variants created',
          `${res.importedCount} variant(s) added${res.skippedCount > 0 ? ` (${res.skippedCount} duplicate SKU skipped)` : ''}.`
        );
        this.api.getCategories().subscribe((cats) => this.categories.set(cats));
        this.loadProducts();
      },
      error: (err) => {
        this.matrixSaving.set(false);
        this.toast.error('Matrix creation failed', extractApiError(err, 'Could not create product variants.'));
      }
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const val = this.form.getRawValue();
    const id = this.editingId();
    const includeOpeningLot = !id && val.initialStock > 0;
    const payload = {
      ...val,
      batchNumber: includeOpeningLot ? val.batchNumber.trim() || null : null,
      expiryDate: includeOpeningLot ? val.expiryDate || null : null
    };
    const req$ = id ? this.api.updateProduct(id, payload) : this.api.createProduct(payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success('Product saved');
        this.loadProducts();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not save product.'));
      }
    });
  }

  async deleteProduct(p: Product): Promise<void> {
    const ok = await this.confirmDlg.confirm({
      title: 'Delete Product',
      message: `Delete product "${p.name}"? Products with existing invoice or purchase history cannot be deleted.`,
      confirmLabel: 'Delete'
    });
    if (!ok) return;
    this.api.deleteProduct(p.id).subscribe({
      next: () => {
        this.toast.success('Product deleted');
        this.loadProducts();
      },
      error: (err) => this.toast.error('Delete failed', extractApiError(err, 'Could not delete product.'))
    });
  }
}

