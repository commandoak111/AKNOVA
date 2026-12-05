import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ArrowLeftRight, Building2, LucideAngularModule, Pencil, Plus, Boxes, RefreshCw, CheckCircle2, FileDown, XCircle } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ToastService } from '../../../../core/services/toast.service';
import { extractApiError } from '../../../../core/utils/api-error';
import { downloadBlob } from '../../../../core/utils/download-blob';
import { Branch, BranchStockItem, Product, StockTransfer } from '../../../../core/models/api.models';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-branches',
  standalone: true,
  imports: [DatePipe, FormsModule, LucideAngularModule, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Branches &amp; Stock Transfers</h1>
        <p>Manage multiple store outlets or warehouses and move inventory safely between locations.</p>
      </div>
      <div class="head-actions">
        @if (canTransfer) {
          <button type="button" class="btn btn-outline" (click)="openTransferModal()" [disabled]="branches().length < 2">
            <lucide-icon [img]="ArrowLeftRight" [size]="16" />
            <span>Transfer Stock</span>
          </button>
        }
        @if (canManageBranches) {
          <button type="button" class="btn btn-primary" (click)="openBranchModal()">
            <lucide-icon [img]="Plus" [size]="16" />
            <span>Add Branch</span>
          </button>
        }
      </div>
    </div>

    <div class="app-tabs">
      <button type="button" [class.active]="tab() === 'branches'" (click)="tab.set('branches')">
        <lucide-icon [img]="Building2" [size]="15" />
        <span>Store Branches</span>
        <span class="tab-pill">{{ branches().length }}</span>
      </button>
      <button type="button" [class.active]="tab() === 'transfers'" (click)="tab.set('transfers')">
        <lucide-icon [img]="ArrowLeftRight" [size]="15" />
        <span>Transfer History</span>
        <span class="tab-pill">{{ transfers().length }}</span>
      </button>
    </div>

    @if (tab() === 'branches') {
      @if (loading()) {
        <div class="card"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line" style="margin-top:0.65rem"></div></div>
      } @else if (loadError()) {
        <div class="card empty-row">
          Could not load branches.
          <button type="button" class="btn btn-outline btn-icon-sm" style="margin-left:0.5rem" appTooltip="Retry" (click)="load()">
            <lucide-icon [img]="RefreshCw" [size]="14" />
          </button>
        </div>
      } @else {
        <div class="branches-grid">
          @for (b of branches(); track b.id) {
            <div
              class="card branch-card"
              role="button"
              tabindex="0"
              [class.selected]="selectedBranch()?.id === b.id"
              (click)="selectBranch(b)"
              (keydown.enter)="selectBranch(b)"
              (keydown.space)="$event.preventDefault(); selectBranch(b)">
              <div class="branch-top">
                <div>
                  <span class="badge badge-navy">{{ b.code }}</span>
                  @if (b.isDefault) { <span class="badge badge-purple">Default</span> }
                  @if (branchCtx.selectedBranchId() === b.id) { <span class="badge badge-success">Active Store</span> }
                  <h3>{{ b.name }}</h3>
                </div>
                <span class="badge" [class.badge-success]="b.isActive" [class.badge-neutral]="!b.isActive">
                  {{ b.isActive ? 'Open' : 'Inactive' }}
                </span>
              </div>
              <p class="branch-meta">{{ b.address || 'No address specified' }}{{ b.phone ? ' • ' + b.phone : '' }}</p>
              <div class="branch-foot">
                <div style="display:flex;gap:0.4rem;flex-wrap:wrap">
                  <button type="button" class="btn btn-outline btn-sm" (click)="$event.stopPropagation(); selectBranch(b)">
                    <lucide-icon [img]="Boxes" [size]="14" />
                    <span>Inspect Stock</span>
                  </button>
                  @if (!branchCtx.isBranchLocked() && b.isActive && branchCtx.selectedBranchId() !== b.id) {
                    <button type="button" class="btn btn-primary btn-sm" (click)="$event.stopPropagation(); switchStore(b)">
                      <lucide-icon [img]="CheckCircle2" [size]="14" />
                      <span>Switch Store</span>
                    </button>
                  }
                </div>
                @if (canManageBranches) {
                  <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Branch" (click)="$event.stopPropagation(); openBranchModal(b)">
                    <lucide-icon [img]="Pencil" [size]="14" />
                  </button>
                }
              </div>
            </div>
          }
        </div>
      }

      @if (selectedBranch()) {
        <div class="card stock-card">
          <div class="stock-head">
            <div>
              <h2>Stock at {{ selectedBranch()!.name }} ({{ selectedBranch()!.code }})</h2>
              <small>{{ inStockSummary().skusInStock }} SKU(s) with stock • {{ inStockSummary().totalUnits }} total units</small>
            </div>
            <div class="stock-tools">
              <label class="check-row">
                <input type="checkbox" [ngModel]="stockInStockOnly()" (ngModelChange)="stockInStockOnly.set($event)" />
                <span>In Stock Only</span>
              </label>
              <label class="inline-filter">
                <span>Search</span>
                <input type="text" class="form-control stock-search" placeholder="Product or SKU..." [ngModel]="stockSearch()" (ngModelChange)="stockSearch.set($event)" />
              </label>
            </div>
          </div>
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th class="num">Branch Quantity</th>
                </tr>
              </thead>
              <tbody>
                @for (item of visibleBranchStock(); track item.productId) {
                  <tr>
                    <td><strong>{{ item.productName }}</strong></td>
                    <td>{{ item.sku || '—' }}</td>
                    <td class="num"><strong [class.qty-pos]="item.quantity > 0" [class.qty-zero]="item.quantity <= 0">{{ item.quantity }} {{ item.unit }}</strong></td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="empty-row">No matching stock items in this branch.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    } @else {
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Transfer #</th>
              <th>Date</th>
              <th>From Branch</th>
              <th>To Branch</th>
              <th>Items / Qty</th>
              <th>Status</th>
              <th>Notes</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            @for (t of transfers(); track t.id) {
              <tr>
                <td><strong>{{ t.transferNumber }}</strong></td>
                <td>{{ t.transferDate | date:'dd MMM yyyy, h:mm a' }}</td>
                <td>{{ t.fromBranchName }}</td>
                <td>{{ t.toBranchName }}</td>
                <td>{{ t.itemCount }} item(s) • <strong>{{ t.totalQuantity }}</strong> units</td>
                <td>
                  <span
                    class="badge"
                    [class.badge-success]="(t.status || 'Received') === 'Received'"
                    [class.badge-warning]="t.status === 'InTransit'"
                    [class.badge-danger]="t.status === 'Cancelled'">
                    {{ t.status || 'Received' }}
                  </span>
                </td>
                <td>{{ t.notes || '—' }}</td>
                <td>
                  <div style="display:flex;gap:0.35rem;flex-wrap:wrap">
                    <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Download Delivery Challan PDF" (click)="downloadChallan(t)">
                      <lucide-icon [img]="FileDown" [size]="14" />
                    </button>
                    @if (canReceiveTransfer(t)) {
                      <button type="button" class="btn btn-primary btn-sm" (click)="receiveTransfer(t)">Receive</button>
                    } @else if (canTransfer && t.status === 'InTransit') {
                      <span class="badge badge-neutral" style="font-size:0.7rem" title="Switch active store to destination branch to receive">
                        Receive at {{ t.toBranchName }}
                      </span>
                    }
                    @if (canCancelTransfer(t)) {
                      <button type="button" class="btn btn-danger btn-icon-sm" appTooltip="Cancel Transfer" (click)="cancelTransfer(t)">
                        <lucide-icon [img]="XCircle" [size]="14" />
                      </button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="8" class="empty-row">No inter-branch stock transfers recorded yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    <app-modal [open]="branchModalOpen()" [title]="editingBranchId() ? 'Edit Branch' : 'Add Branch'" maxWidth="460px" (closed)="branchModalOpen.set(false)">
      <div class="form-box">
        <div class="form-group"><label>Branch Name *</label><input type="text" class="form-control" [ngModel]="branchName()" (ngModelChange)="branchName.set($event)" placeholder="e.g. Koramangala Store" /></div>
        <div class="form-group"><label>Branch Code *</label><input type="text" class="form-control" [ngModel]="branchCode()" (ngModelChange)="branchCode.set($event)" placeholder="e.g. KRM" /></div>
        <div class="form-group"><label>Address</label><input type="text" class="form-control" [ngModel]="branchAddress()" (ngModelChange)="branchAddress.set($event)" /></div>
        <div class="form-group"><label>Phone</label><input type="tel" class="form-control" [ngModel]="branchPhone()" (ngModelChange)="branchPhone.set($event)" /></div>
        <label class="check-row"><input type="checkbox" [ngModel]="branchActive()" (ngModelChange)="branchActive.set($event)" /> <span>Branch is active</span></label>
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="branchModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="saveBranch()">
          {{ saving() ? 'Saving...' : 'Save Branch' }}
        </button>
      </ng-container>
    </app-modal>

    <app-modal [open]="transferModalOpen()" title="Transfer Stock Between Branches" maxWidth="540px" (closed)="transferModalOpen.set(false)">
      <div class="form-box">
        <div class="grid-2">
          <div class="form-group">
            <label>From Branch *</label>
            <select class="form-control" [ngModel]="fromBranchId()" (ngModelChange)="fromBranchId.set($event)">
              @for (b of branches(); track b.id) { <option [value]="b.id">{{ b.name }} ({{ b.code }})</option> }
            </select>
          </div>
          <div class="form-group">
            <label>To Branch *</label>
            <select class="form-control" [ngModel]="toBranchId()" (ngModelChange)="toBranchId.set($event)">
              @for (b of branches(); track b.id) { <option [value]="b.id">{{ b.name }} ({{ b.code }})</option> }
            </select>
          </div>
        </div>
        <div class="grid-2">
          <div class="form-group">
            <label>Product *</label>
            <select class="form-control" [ngModel]="transferProductId()" (ngModelChange)="transferProductId.set($event)">
              @for (p of products(); track p.id) { <option [value]="p.id">{{ p.name }} ({{ p.unit }})</option> }
            </select>
          </div>
          <div class="form-group">
            <label>Quantity *</label>
            <input type="number" min="0.01" step="1" class="form-control" [ngModel]="transferQty()" (ngModelChange)="transferQty.set(+$event || 1)" />
          </div>
        </div>
        <div class="form-group"><label>Transfer Note</label><input type="text" class="form-control" [ngModel]="transferNotes()" (ngModelChange)="transferNotes.set($event)" placeholder="e.g. Weekend replenishment" /></div>
        <label class="check-row">
          <input type="checkbox" [ngModel]="twoStepTransfer()" (ngModelChange)="twoStepTransfer.set($event)" />
          <span>Two-Step In-Transit Dispatch (Destination clicks Receive before stock is added)</span>
        </label>
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="transferModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="submitTransfer()">
          {{ saving() ? 'Dispatching...' : (twoStepTransfer() ? 'Dispatch In-Transit Transfer' : 'Confirm Instant Transfer') }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.15rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .head-actions { display: flex; gap: 0.6rem; flex-wrap: wrap; }
    .branches-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 1rem; margin-bottom: 1.25rem; }
    .branch-card { cursor: pointer; transition: border-color 0.15s ease; &.selected { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.14); } }
    .branch-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; h3 { margin: 0.45rem 0 0; font-size: 1.05rem; } .badge + .badge { margin-left: 0.35rem; } }
    .branch-meta { font-size: 0.82rem; color: #64748b; margin: 0.45rem 0 0.85rem; }
    .branch-foot { display: flex; justify-content: space-between; align-items: center; }
    .stock-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 0.75rem; h2 { margin: 0 0 0.15rem; font-size: 1.05rem; } small { color: #64748b; } }
    .stock-tools { display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; }
    .inline-filter { display: inline-flex; align-items: center; gap: 0.4rem; span { font-size: 0.78rem; font-weight: 600; color: #64748b; } }
    .stock-search { width: 190px; }
    .qty-pos { color: #047857; }
    .qty-zero { color: #94a3b8; font-weight: 500; }
    .form-box { display: flex; flex-direction: column; gap: 0.8rem; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; @media (max-width: 600px) { grid-template-columns: 1fr; } }
    .check-row { display: flex; align-items: center; gap: 0.5rem; font-weight: 600; font-size: 0.88rem; }
    .empty-row { text-align: center; padding: 1.5rem; color: #64748b; }
  `]
})
export class BranchesComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  readonly branchCtx = inject(BranchContextService);
  private readonly toast = inject(ToastService);

  readonly tab = signal<'branches' | 'transfers'>('branches');
  readonly branches = signal<Branch[]>([]);
  readonly selectedBranch = signal<Branch | null>(null);
  readonly branchStock = signal<BranchStockItem[]>([]);
  readonly stockInStockOnly = signal(false);
  readonly stockSearch = signal('');
  readonly transfers = signal<StockTransfer[]>([]);
  readonly products = signal<Product[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly saving = signal(false);

  readonly RefreshCw = RefreshCw;
  readonly CheckCircle2 = CheckCircle2;

  readonly inStockSummary = computed(() => {
    const items = this.branchStock();
    let skusInStock = 0;
    let totalUnits = 0;
    for (const item of items) {
      if (item.quantity > 0) {
        skusInStock++;
        totalUnits += item.quantity;
      }
    }
    return { skusInStock, totalUnits: Number(totalUnits.toFixed(2)) };
  });

  readonly visibleBranchStock = computed(() => {
    const onlyStock = this.stockInStockOnly();
    const q = this.stockSearch().trim().toLowerCase();
    return this.branchStock()
      .filter((item) => {
        if (onlyStock && item.quantity <= 0) return false;
        if (!q) return true;
        return item.productName.toLowerCase().includes(q) || (item.sku?.toLowerCase().includes(q) ?? false);
      })
      .sort((a, b) => {
        const aHas = a.quantity > 0 ? 1 : 0;
        const bHas = b.quantity > 0 ? 1 : 0;
        if (aHas !== bHas) return bHas - aHas;
        return a.productName.localeCompare(b.productName);
      });
  });

  readonly branchModalOpen = signal(false);
  readonly editingBranchId = signal<string | null>(null);
  readonly branchName = signal('');
  readonly branchCode = signal('');
  readonly branchAddress = signal('');
  readonly branchPhone = signal('');
  readonly branchActive = signal(true);

  readonly transferModalOpen = signal(false);
  readonly fromBranchId = signal('');
  readonly toBranchId = signal('');
  readonly transferProductId = signal('');
  readonly transferQty = signal(1);
  readonly transferNotes = signal('');
  readonly twoStepTransfer = signal(true);

  readonly Plus = Plus;
  readonly Pencil = Pencil;
  readonly Building2 = Building2;
  readonly ArrowLeftRight = ArrowLeftRight;
  readonly Boxes = Boxes;
  readonly FileDown = FileDown;
  readonly XCircle = XCircle;

  get canManageBranches(): boolean {
    return this.auth.hasPermission('settings.edit');
  }

  get canTransfer(): boolean {
    return this.auth.hasPermission('inventory.edit');
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    forkJoin({
      branches: this.api.getBranches(),
      transfers: this.api.getStockTransfers(),
      products: this.api.getProducts()
    }).subscribe({
      next: ({ branches, transfers, products }) => {
        this.branches.set(branches);
        this.transfers.set(transfers);
        this.products.set(products);
        const current = branches.find((b) => b.id === this.selectedBranch()?.id) ?? branches[0] ?? null;
        if (current) this.selectBranch(current);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  selectBranch(branch: Branch): void {
    this.selectedBranch.set(branch);
    this.api.getBranchStock(branch.id).subscribe((items) => this.branchStock.set(items));
  }

  switchStore(branch: Branch): void {
    if (this.branchCtx.isBranchLocked()) return;
    this.branchCtx.selectBranch(branch.id);
    this.selectBranch(branch);
    this.toast.success('Active Store Switched', `Billing & stock views now use ${branch.name} (${branch.code}).`);
  }

  openBranchModal(branch?: Branch): void {
    this.editingBranchId.set(branch?.id ?? null);
    this.branchName.set(branch?.name ?? '');
    this.branchCode.set(branch?.code ?? '');
    this.branchAddress.set(branch?.address ?? '');
    this.branchPhone.set(branch?.phone ?? '');
    this.branchActive.set(branch?.isActive ?? true);
    this.branchModalOpen.set(true);
  }

  saveBranch(): void {
    if (!this.branchName().trim() || !this.branchCode().trim()) {
      this.toast.error('Branch name and code are required');
      return;
    }
    this.saving.set(true);
    const payload = {
      name: this.branchName().trim(),
      code: this.branchCode().trim().toUpperCase(),
      address: this.branchAddress().trim() || undefined,
      phone: this.branchPhone().trim() || undefined,
      isActive: this.branchActive()
    };
    const id = this.editingBranchId();
    const req$ = id ? this.api.updateBranch(id, payload) : this.api.createBranch(payload);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.branchModalOpen.set(false);
        this.toast.success('Branch saved');
        this.branchCtx.reload(this.auth.user()?.businessId);
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not save branch.'));
      }
    });
  }

  openTransferModal(): void {
    const list = this.branches().filter((b) => b.isActive);
    const activeId = this.branchCtx.selectedBranchId();
    const defaultFrom = list.find((b) => b.id === activeId) ?? list[0];
    const defaultTo = list.find((b) => b.id !== defaultFrom?.id) ?? defaultFrom;
    this.fromBranchId.set(defaultFrom?.id ?? '');
    this.toBranchId.set(defaultTo?.id ?? '');
    this.transferProductId.set(this.products()[0]?.id ?? '');
    this.transferQty.set(1);
    this.transferNotes.set('');
    this.twoStepTransfer.set(true);
    this.transferModalOpen.set(true);
  }

  canReceiveTransfer(t: StockTransfer): boolean {
    if (!this.canTransfer || t.status !== 'InTransit') return false;
    const activeId = this.branchCtx.selectedBranchId();
    if (!activeId || !t.toBranchId) return true;
    return t.toBranchId === activeId;
  }

  canCancelTransfer(t: StockTransfer): boolean {
    if (!this.canTransfer || t.status !== 'InTransit') return false;
    const activeId = this.branchCtx.selectedBranchId();
    if (!activeId || !t.fromBranchId) return true;
    return t.fromBranchId === activeId;
  }

  submitTransfer(): void {
    if (!this.fromBranchId() || !this.toBranchId() || !this.transferProductId() || this.transferQty() <= 0) {
      this.toast.error('Complete all transfer fields');
      return;
    }
    if (this.fromBranchId() === this.toBranchId()) {
      this.toast.error('Invalid branches', 'Source and destination branches must be different.');
      return;
    }
    this.saving.set(true);
    const destId = this.toBranchId();
    const isTwoStep = this.twoStepTransfer();
    this.api.transferBranchStock({
      fromBranchId: this.fromBranchId(),
      toBranchId: destId,
      notes: this.transferNotes().trim() || undefined,
      twoStep: isTwoStep,
      items: [{ productId: this.transferProductId(), quantity: this.transferQty() }]
    }).subscribe({
      next: (tr) => {
        this.saving.set(false);
        this.transferModalOpen.set(false);
        const dest = this.branches().find((b) => b.id === destId) ?? null;
        if (dest) this.selectedBranch.set(dest);
        this.toast.success(
          isTwoStep ? 'Dispatched In-Transit' : 'Stock Transferred',
          `${tr.transferNumber} (${tr.totalQuantity} units) -> ${tr.toBranchName}.`
        );
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Transfer failed', extractApiError(err, 'Could not complete stock transfer.'));
      }
    });
  }

  receiveTransfer(t: StockTransfer): void {
    this.api.receiveBranchTransfer(t.id).subscribe({
      next: () => {
        this.toast.success('Transfer Received', `${t.transferNumber} stock credited to ${t.toBranchName}.`);
        this.load();
      },
      error: (err) => this.toast.error('Receive failed', extractApiError(err, 'Could not receive stock transfer.'))
    });
  }

  cancelTransfer(t: StockTransfer): void {
    this.api.cancelBranchTransfer(t.id).subscribe({
      next: () => {
        this.toast.info('Transfer Cancelled', `${t.transferNumber} returned to ${t.fromBranchName}.`);
        this.load();
      },
      error: (err) => this.toast.error('Cancel failed', extractApiError(err, 'Could not cancel transfer.'))
    });
  }

  downloadChallan(t: StockTransfer): void {
    this.api.downloadTransferChallanPdf(t.id).subscribe({
      next: (blob) => downloadBlob(blob, `${t.transferNumber}-challan.pdf`),
      error: () => this.toast.error('Download failed', 'Could not download delivery challan PDF.')
    });
  }
}
