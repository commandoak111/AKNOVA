import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Plus, Trash2, PieChart, Wallet, Search, RotateCcw } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Expense, ExpenseCategory, PaymentMethod } from '../../../../core/models/api.models';
import { extractApiError } from '../../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';
import { DonutChartComponent, DonutChartItem } from '../../../../shared/components/charts/donut-chart.component';
import { getPaymentMethodColor, pickChartColor } from '../../../../shared/components/charts/chart-palette';

@Component({
  selector: 'app-expenses',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective, DonutChartComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Store Expenses</h1>
        <p>Log daily shop expenses (rent, utilities, salaries, transport) for true net profit &amp; cash drawer tracking.</p>
      </div>
      @if (canCreate) {
        <button type="button" class="btn btn-primary" (click)="openModal()">
          <lucide-icon [img]="Plus" [size]="16" />
          <span>Add Expense</span>
        </button>
      }
    </div>

    <div class="card filter-bar">
      <div class="search-wrap">
        <lucide-icon [img]="Search" [size]="15" class="search-icon" />
        <input
          type="text"
          class="form-control"
          placeholder="Search description, category, or staff..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event)" />
      </div>
      <select class="form-control cat-sel" aria-label="Filter category" [ngModel]="filterCategory()" (ngModelChange)="filterCategory.set($event)">
        <option value="">All Categories</option>
        @for (cat of categories; track cat) {
          <option [value]="cat">{{ cat }}</option>
        }
      </select>
      <label class="dt-grp"><span>From</span><input type="date" class="form-control" [ngModel]="fromDate()" (ngModelChange)="fromDate.set($event)" /></label>
      <label class="dt-grp"><span>To</span><input type="date" class="form-control" [ngModel]="toDate()" (ngModelChange)="toDate.set($event)" /></label>
      @if (search() || filterCategory() || fromDate() || toDate()) {
        <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Reset Filters" (click)="resetFilters()">
          <lucide-icon [img]="RotateCcw" [size]="14" />
        </button>
      }
    </div>

    <div class="kpi-row">
      <div class="card kpi" [class.kpi-danger]="totalExpenses() > 0">
        <small>Total Expenses</small>
        <strong [class.val-neg]="totalExpenses() > 0">{{ totalExpenses() > 0 ? '-' : '' }}{{ totalExpenses() | inr:true }}</strong>
      </div>
      <div class="card kpi" [class.kpi-amber]="cashExpenses() > 0">
        <small>Cash Paid Out</small>
        <strong [class.val-neg]="cashExpenses() > 0">{{ cashExpenses() > 0 ? '-' : '' }}{{ cashExpenses() | inr:true }}</strong>
      </div>
      <div class="card kpi kpi-indigo">
        <small>Entries Shown</small>
        <strong>{{ visibleExpenses().length }}</strong>
      </div>
    </div>

    @if (!loading() && !loadError() && visibleExpenses().length > 0) {
      <div class="charts-row">
        <div class="card">
          <h2><lucide-icon [img]="PieChart" [size]="17" /> Spend by Category</h2>
          <app-donut-chart
            [items]="categoryChartItems()"
            centerLabel="Spend"
            [isCurrency]="true"
            [size]="162"
            [thickness]="22"
            ariaLabel="Expense breakdown by category" />
        </div>
        <div class="card">
          <h2><lucide-icon [img]="Wallet" [size]="17" /> Outflow by Payment Mode</h2>
          <app-donut-chart
            [items]="methodChartItems()"
            centerLabel="Mode"
            [isCurrency]="true"
            [size]="162"
            [thickness]="22"
            ariaLabel="Expense breakdown by payment mode" />
        </div>
      </div>
    }

    @if (loadError()) {
      <div class="card load-error-card" style="margin-bottom: 1rem;">
        <div>
          <strong>Could not load expenses</strong>
          <small>The server took too long or returned an error. Please retry.</small>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
      </div>
    }

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Category</th>
            <th>Store</th>
            <th>Description</th>
            <th>Mode</th>
            <th>Recorded By</th>
            <th class="num">Amount</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (i of [1, 2, 3, 4]; track i) {
              <tr><td colspan="8"><span class="skeleton skeleton-line"></span></td></tr>
            }
          } @else {
          @for (e of visibleExpenses(); track e.id) {
            <tr>
              <td>{{ e.expenseDate | date:'dd MMM yyyy' }}</td>
              <td><span class="badge" [class]="categoryBadgeClass(e.category)">{{ e.category }}</span></td>
              <td><span class="badge badge-info">{{ e.branchName || 'Main Store' }}</span></td>
              <td><strong>{{ e.description }}</strong></td>
              <td><span class="badge badge-neutral">{{ e.paymentMethod }}</span></td>
              <td>{{ e.createdByName }}</td>
              <td class="num"><strong class="val-neg">-{{ e.amount | inr:true }}</strong></td>
              <td>
                @if (canDelete) {
                  <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Delete Expense" (click)="deleteExpense(e.id)">
                    <lucide-icon [img]="Trash2" [size]="14" />
                  </button>
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="8" class="empty-row">No expenses recorded yet.</td></tr>
          }
          }
        </tbody>
      </table>
    </div>

    <app-modal
      [open]="modalOpen()"
      title="Record Store Expense"
      [subtitle]="'Posting under ' + (branchCtx.selectedBranch() ? branchCtx.selectedBranch()!.name : 'Main Store')"
      maxWidth="440px"
      (closed)="modalOpen.set(false)">
      <div class="form-box">
        <div class="form-group">
          <label>Category *</label>
          <select class="form-control" [ngModel]="category()" (ngModelChange)="category.set($event)">
            @for (cat of categories; track cat) {
              <option [value]="cat">{{ cat }}</option>
            }
          </select>
        </div>
        <div class="form-group">
          <label>Description *</label>
          <input type="text" class="form-control" placeholder="e.g. Shop electricity bill / delivery petrol" [ngModel]="description()" (ngModelChange)="description.set($event)" />
        </div>
        <div class="form-group">
          <label>Amount (₹) *</label>
          <input type="number" min="0.01" step="0.01" class="form-control" [ngModel]="amount()" (ngModelChange)="amount.set(+$event || 0)" />
        </div>
        <div class="form-group">
          <label>Payment Mode</label>
          <select class="form-control" [ngModel]="method()" (ngModelChange)="method.set($event)">
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
          </select>
        </div>
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="modalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="saveExpense()">
          {{ saving() ? 'Saving...' : 'Save Expense' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .filter-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 0.65rem; padding: 0.75rem 0.95rem; margin-bottom: 1rem; }
    .search-wrap { position: relative; flex: 1; min-width: 190px; .search-icon { position: absolute; left: 0.7rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.1rem; } }
    .cat-sel { width: auto; min-width: 145px; }
    .dt-grp { display: inline-flex; align-items: center; gap: 0.35rem; span { font-size: 0.76rem; font-weight: 600; color: #64748b; } input { width: auto; } }
    .kpi-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; margin-bottom: 1.15rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .kpi {
      border-top: 3px solid #cbd5e1;
      small { display: block; color: #475569; font-weight: 600; font-size: 0.78rem; margin-bottom: 0.25rem; }
      strong { font-size: 1.35rem; color: #0f172a; }
      &.kpi-danger { border-top-color: #dc2626; background: linear-gradient(180deg, #fff 0%, #fef2f2 100%); }
      &.kpi-amber { border-top-color: #d97706; background: linear-gradient(180deg, #fff 0%, #fffbeb 100%); }
      &.kpi-indigo { border-top-color: #4f46e5; background: linear-gradient(180deg, #fff 0%, #f5f7ff 100%); }
    }
    .val-neg { color: #dc2626 !important; }
    .charts-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 1.15rem;
      margin-bottom: 1.15rem;
      @media (max-width: 900px) { grid-template-columns: 1fr; }
      h2 { display: flex; align-items: center; gap: 0.45rem; margin: 0 0 0.85rem; font-size: 1rem; color: #0f172a; lucide-icon { color: #6366f1; } }
    }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .form-box { display: flex; flex-direction: column; gap: 0.85rem; }
  `]
})
export class ExpensesComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  readonly branchCtx = inject(BranchContextService);
  private readonly confirmDlg = inject(ConfirmDialogService);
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

  get canCreate(): boolean {
    return this.auth.hasPermission('expenses.edit');
  }

  get canDelete(): boolean {
    return this.auth.hasPermission('expenses.edit');
  }

  readonly expenses = signal<Expense[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly search = signal('');
  readonly filterCategory = signal('');
  readonly fromDate = signal('');
  readonly toDate = signal('');
  readonly modalOpen = signal(false);
  readonly saving = signal(false);

  readonly categories: ExpenseCategory[] = ['Rent', 'Utilities', 'Salary', 'Transport', 'Supplies', 'Marketing', 'Other'];
  readonly category = signal<ExpenseCategory>('Utilities');
  readonly description = signal('');
  readonly amount = signal(0);
  readonly method = signal<PaymentMethod>('Cash');

  readonly Plus = Plus;
  readonly Trash2 = Trash2;
  readonly PieChart = PieChart;
  readonly Wallet = Wallet;
  readonly Search = Search;
  readonly RotateCcw = RotateCcw;

  readonly visibleExpenses = computed(() => {
    const q = this.search().trim().toLowerCase();
    const cat = this.filterCategory();
    const from = this.fromDate();
    const to = this.toDate();
    return this.expenses().filter((e) => {
      if (cat && e.category !== cat) return false;
      const day = (e.expenseDate || '').slice(0, 10);
      if (from && day && day < from) return false;
      if (to && day && day > to) return false;
      if (!q) return true;
      return (
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.createdByName?.toLowerCase().includes(q) ?? false)
      );
    });
  });

  readonly totalExpenses = computed(() => this.visibleExpenses().reduce((s, e) => s + e.amount, 0));
  readonly cashExpenses = computed(() => this.visibleExpenses().filter((e) => e.paymentMethod === 'Cash').reduce((s, e) => s + e.amount, 0));

  readonly categoryChartItems = computed<DonutChartItem[]>(() => {
    const grouped = new Map<string, { amount: number; count: number }>();
    for (const e of this.visibleExpenses()) {
      const curr = grouped.get(e.category) ?? { amount: 0, count: 0 };
      grouped.set(e.category, { amount: curr.amount + e.amount, count: curr.count + 1 });
    }
    return Array.from(grouped.entries())
      .sort((a, b) => b[1].amount - a[1].amount)
      .map(([cat, stat], idx) => ({
        label: cat,
        value: stat.amount,
        subtitle: `${stat.count} entry`,
        color: pickChartColor(idx)
      }));
  });

  readonly methodChartItems = computed<DonutChartItem[]>(() => {
    const grouped = new Map<string, { amount: number; count: number }>();
    for (const e of this.visibleExpenses()) {
      const curr = grouped.get(e.paymentMethod) ?? { amount: 0, count: 0 };
      grouped.set(e.paymentMethod, { amount: curr.amount + e.amount, count: curr.count + 1 });
    }
    return Array.from(grouped.entries()).map(([m, stat], idx) => ({
      label: m,
      value: stat.amount,
      subtitle: `${stat.count} txns`,
      color: getPaymentMethodColor(m, idx)
    }));
  });

  resetFilters(): void {
    this.search.set('');
    this.filterCategory.set('');
    this.fromDate.set('');
    this.toDate.set('');
  }

  ngOnInit(): void {
    this.initialized = true;
    this.load();
  }

  categoryBadgeClass(category: string): string {
    switch (category) {
      case 'Rent': return 'badge-purple';
      case 'Salary': return 'badge-indigo';
      case 'Utilities': return 'badge-sky';
      case 'Transport': return 'badge-amber';
      case 'Supplies': return 'badge-teal';
      case 'Marketing': return 'badge-purple';
      default: return 'badge-neutral';
    }
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    const branchId = this.branchCtx.selectedBranchId() ?? '';
    this.api.getExpenses('', '', branchId).subscribe({
      next: (res) => {
        this.expenses.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openModal(): void {
    this.category.set('Utilities');
    this.description.set('');
    this.amount.set(0);
    this.method.set('Cash');
    this.modalOpen.set(true);
  }

  saveExpense(): void {
    if (!this.description().trim() || this.amount() <= 0) {
      this.toast.error('Required', 'Enter expense description and positive amount.');
      return;
    }
    this.saving.set(true);
    this.api.createExpense({
      category: this.category(),
      description: this.description().trim(),
      amount: this.amount(),
      paymentMethod: this.method(),
      branchId: this.branchCtx.selectedBranchId() || null
    }).subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success('Expense recorded');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not record expense.'));
      }
    });
  }

  async deleteExpense(id: string): Promise<void> {
    const ok = await this.confirmDlg.confirm({
      title: 'Delete Expense',
      message: 'Remove this expense entry? This will update net profit and cash drawer calculations.',
      confirmLabel: 'Delete'
    });
    if (!ok) return;
    this.api.deleteExpense(id).subscribe({
      next: () => {
        this.toast.info('Expense deleted');
        this.load();
      },
      error: () => this.toast.error('Delete failed', 'Could not delete expense.')
    });
  }
}
