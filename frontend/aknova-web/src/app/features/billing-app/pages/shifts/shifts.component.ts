import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { LucideAngularModule, LockKeyhole, Printer, RefreshCw, FileDown, ArrowDownCircle, ArrowUpCircle, DoorOpen } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { ToastService } from '../../../../core/services/toast.service';
import { downloadBlob } from '../../../../core/utils/download-blob';
import { extractApiError } from '../../../../core/utils/api-error';
import { CurrentShiftSummary, ShiftClose } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-shifts',
  standalone: true,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Cash Register &amp; Shift Close (Z-Report)</h1>
        <p>Open register floats, log mid-shift Cash-In / Cash Drops, verify expected drawer totals, and close shifts.</p>
      </div>
      <div class="head-actions">
        @if (canEdit) {
          <button type="button" class="btn btn-outline" (click)="openRegisterModal()">
            <lucide-icon [img]="DoorOpen" [size]="16" />
            <span>Open Register</span>
          </button>
          <button type="button" class="btn btn-outline" (click)="openMovementModal('CashIn')">
            <lucide-icon [img]="ArrowDownCircle" [size]="16" />
            <span>Cash In</span>
          </button>
          <button type="button" class="btn btn-outline" (click)="openMovementModal('CashDrop')">
            <lucide-icon [img]="ArrowUpCircle" [size]="16" />
            <span>Cash Drop</span>
          </button>
        }
        <button type="button" class="btn btn-outline btn-icon" appTooltip="Refresh Live Drawer Totals" (click)="load()">
          <lucide-icon [img]="RefreshCw" [size]="16" />
        </button>
        <button type="button" class="btn btn-outline btn-icon" appTooltip="Print Z-Report Summary" (click)="printReport()">
          <lucide-icon [img]="Printer" [size]="16" />
        </button>
      </div>
    </div>

    @if (loading() && !summary()) {
      <div class="card"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line" style="margin-top:0.65rem"></div></div>
    } @else if (loadError()) {
      <div class="card empty-row">
        Could not load register summary.
        <button type="button" class="btn btn-outline btn-icon-sm" style="margin-left:0.5rem" appTooltip="Retry" (click)="load()">
          <lucide-icon [img]="RefreshCw" [size]="14" />
        </button>
      </div>
    } @else if (summary()) {
      <div class="shift-grid">
        <div class="card">
          <h2>Current Shift Breakdown ({{ summary()!.branchName || 'Main Store' }} • Since {{ summary()!.periodStartUtc | date:'dd MMM, h:mm a' }})</h2>
          <div class="drawer-rows">
            <div><span>Direct Cash POS Sales</span><strong>{{ summary()!.cashSales | inr:true }}</strong></div>
            <div><span>Credit Due Collected (Cash)</span><strong>{{ summary()!.creditCollectedCash | inr:true }}</strong></div>
            <div><span>Cash-In / Safe Float Additions</span><strong>+{{ (summary()!.cashIns ?? 0) | inr:true }}</strong></div>
            <div><span>UPI Collected</span><strong>{{ summary()!.upiSales | inr:true }}</strong></div>
            <div><span>Card Collected</span><strong>{{ summary()!.cardSales | inr:true }}</strong></div>
            <div class="out"><span>Cash Drops / Safe Removals</span><strong>-{{ (summary()!.cashDrops ?? 0) | inr:true }}</strong></div>
            <div class="out"><span>Cash Refunds / Returns</span><strong>-{{ summary()!.cashRefunds | inr:true }}</strong></div>
            <div class="out"><span>Cash Expenses Paid Out</span><strong>-{{ summary()!.cashExpenses | inr:true }}</strong></div>
            <div class="net"><span>Net Shift Cash Delta</span><strong>{{ summary()!.netExpectedCashBeforeFloat | inr:true }}</strong></div>
          </div>

          @if ((summary()!.movements ?? []).length > 0) {
            <div class="mov-list">
              <h3>Shift Cash Drawer Log</h3>
              @for (m of summary()!.movements!; track m.id) {
                <div class="mov-row">
                  <span>
                    <strong>{{ m.movementType === 'OpenFloat' ? 'Open Float' : m.movementType === 'CashIn' ? 'Cash In' : 'Cash Drop' }}</strong>
                    <small>{{ m.recordedByName }} • {{ m.occurredAt | date:'h:mm a' }}{{ m.notes ? ' — ' + m.notes : '' }}</small>
                  </span>
                  <strong [class.out-txt]="m.movementType === 'CashDrop'">{{ m.movementType === 'CashDrop' ? '-' : '+' }}{{ m.amount | inr:true }}</strong>
                </div>
              }
            </div>
          }
        </div>

        @if (canEdit) {
          <div class="card">
            <h2>Close Counter Shift</h2>
            <div class="close-form">
              <div class="form-group">
                <label>Opening Drawer Float (₹)</label>
                <input type="number" min="0" step="0.01" class="form-control" [ngModel]="openingFloat()" (ngModelChange)="openingFloat.set(+$event || 0)" />
              </div>
              <div class="expected-banner">
                <span>Expected Cash in Drawer:</span>
                <strong>{{ expectedDrawerCash() | inr:true }}</strong>
              </div>
              <div class="form-group">
                <label>Actual Physical Counted Cash (₹) *</label>
                <input type="number" min="0" step="0.01" class="form-control" [ngModel]="countedCash()" (ngModelChange)="countedCash.set(+$event || 0)" />
              </div>
              <div class="variance-banner" [class.short]="variance() < -0.5" [class.over]="variance() > 0.5">
                <span>Drawer Variance:</span>
                <strong>{{ variance() >= 0 ? '+' : '' }}{{ variance() | inr:true }}</strong>
              </div>
              <div class="form-group">
                <label>Handover Notes (Optional)</label>
                <input type="text" class="form-control" placeholder="e.g. Evening shift closed by manager" [ngModel]="notes()" (ngModelChange)="notes.set($event)" />
              </div>
              <button type="button" class="btn btn-primary" [disabled]="closing()" (click)="closeShift()">
                <lucide-icon [img]="LockKeyhole" [size]="16" />
                <span>{{ closing() ? 'Closing Shift...' : 'Close Shift & Save Z-Report' }}</span>
              </button>
            </div>
          </div>
        }
      </div>
    }

    <div class="card">
      <h2>Shift Close History</h2>
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Closed At</th>
              <th>Closed By</th>
              <th class="num">Opening</th>
              <th class="num">Cash Sales</th>
              <th class="num">Cash In / Drop</th>
              <th class="num">Expected</th>
              <th class="num">Counted</th>
              <th class="num">Variance</th>
              <th>PDF</th>
            </tr>
          </thead>
          <tbody>
            @for (h of history(); track h.id) {
              <tr>
                <td>{{ h.closedAt | date:'dd MMM yyyy, h:mm a' }}</td>
                <td>{{ h.closedByName }}{{ h.branchName ? ' (' + h.branchName + ')' : '' }}</td>
                <td class="num">{{ h.openingFloat | inr:true }}</td>
                <td class="num">{{ (h.cashSales + h.creditCollectedCash) | inr:true }}</td>
                <td class="num">+{{ (h.cashIns ?? 0) | inr:true }} / -{{ (h.cashDrops ?? 0) | inr:true }}</td>
                <td class="num">{{ h.expectedCash | inr:true }}</td>
                <td class="num"><strong>{{ h.countedCash | inr:true }}</strong></td>
                <td class="num">
                  <span
                    class="badge"
                    [class.badge-success]="h.variance === 0"
                    [class.badge-danger]="h.variance < 0"
                    [class.badge-warning]="h.variance > 0">
                    {{ h.variance > 0 ? '+' : '' }}{{ h.variance | inr:true }}
                  </span>
                </td>
                <td>
                  <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Download Z-Report PDF" (click)="downloadPdf(h)">
                    <lucide-icon [img]="FileDown" [size]="14" />
                  </button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="9" class="empty-row">No shift closings recorded yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>

    <app-modal [open]="registerModalOpen()" title="Open Cash Register Float" maxWidth="420px" (closed)="registerModalOpen.set(false)">
      <div class="close-form">
        <div class="form-group">
          <label>Opening Float Amount (₹)</label>
          <input type="number" min="0" step="0.01" class="form-control" [ngModel]="modalFloat()" (ngModelChange)="modalFloat.set(+$event || 0)" />
        </div>
        <div class="form-group">
          <label>Notes (Optional)</label>
          <input type="text" class="form-control" placeholder="e.g. Morning counter float" [ngModel]="modalNotes()" (ngModelChange)="modalNotes.set($event)" />
        </div>
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="registerModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="savingDrawer()" (click)="submitOpenShift()">
          {{ savingDrawer() ? 'Opening...' : 'Open Shift Register' }}
        </button>
      </ng-container>
    </app-modal>

    <app-modal [open]="movementModalOpen()" [title]="movementType() === 'CashIn' ? 'Record Cash-In' : 'Record Safe Cash Drop'" maxWidth="420px" (closed)="movementModalOpen.set(false)">
      <div class="close-form">
        <div class="form-group">
          <label>Amount (₹) *</label>
          <input type="number" min="0.01" step="0.01" class="form-control" [ngModel]="modalFloat()" (ngModelChange)="modalFloat.set(+$event || 0)" />
        </div>
        <div class="form-group">
          <label>Reason / Notes</label>
          <input type="text" class="form-control" [placeholder]="movementType() === 'CashIn' ? 'e.g. Change coins added' : 'e.g. Excess cash moved to safe'" [ngModel]="modalNotes()" (ngModelChange)="modalNotes.set($event)" />
        </div>
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="movementModalOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="savingDrawer() || modalFloat() <= 0" (click)="submitMovement()">
          {{ savingDrawer() ? 'Saving...' : 'Record Drawer Entry' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.15rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .head-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .shift-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1.2rem; margin-bottom: 1.25rem; @media (max-width: 900px) { grid-template-columns: 1fr; } h2 { margin: 0 0 0.9rem; font-size: 1.02rem; } }
    .drawer-rows { display: flex; flex-direction: column; gap: 0.55rem; font-size: 0.9rem; > div { display: flex; justify-content: space-between; color: #334155; } .out strong { color: #dc2626; } .net { padding-top: 0.55rem; border-top: 1px dashed #cbd5e1; font-size: 1rem; color: #1e3a8a; } }
    .mov-list { margin-top: 1rem; padding-top: 0.85rem; border-top: 1px solid #e2e8f0; h3 { margin: 0 0 0.55rem; font-size: 0.85rem; color: #475569; text-transform: uppercase; letter-spacing: 0.04em; } }
    .mov-row { display: flex; justify-content: space-between; align-items: center; padding: 0.4rem 0; font-size: 0.84rem; border-bottom: 1px solid #f1f5f9; span { display: flex; flex-direction: column; small { color: #64748b; font-size: 0.75rem; } } .out-txt { color: #dc2626; } }
    .close-form { display: flex; flex-direction: column; gap: 0.75rem; }
    .expected-banner, .variance-banner { display: flex; justify-content: space-between; padding: 0.6rem 0.85rem; border-radius: 8px; background: #eff6ff; color: #1e3a8a; font-size: 0.9rem; }
    .variance-banner { background: #ecfdf5; color: #047857; &.short { background: #fef2f2; color: #b91c1c; } &.over { background: #fffbeb; color: #b45309; } }
    .empty-row { text-align: center; padding: 1.5rem; color: #64748b; }
  `]
})
export class ShiftsComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  get canEdit(): boolean {
    return this.auth.hasPermission('register.edit');
  }

  readonly summary = signal<CurrentShiftSummary | null>(null);
  readonly history = signal<ShiftClose[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly openingFloat = signal(0);
  readonly countedCash = signal(0);
  readonly notes = signal('');
  readonly closing = signal(false);

  readonly registerModalOpen = signal(false);
  readonly movementModalOpen = signal(false);
  readonly movementType = signal<'CashIn' | 'CashDrop'>('CashIn');
  readonly modalFloat = signal(0);
  readonly modalNotes = signal('');
  readonly savingDrawer = signal(false);

  readonly LockKeyhole = LockKeyhole;
  readonly Printer = Printer;
  readonly RefreshCw = RefreshCw;
  readonly FileDown = FileDown;
  readonly ArrowDownCircle = ArrowDownCircle;
  readonly ArrowUpCircle = ArrowUpCircle;
  readonly DoorOpen = DoorOpen;

  readonly expectedDrawerCash = computed(() =>
    Number((this.openingFloat() + (this.summary()?.netExpectedCashBeforeFloat ?? 0)).toFixed(2))
  );

  readonly variance = computed(() =>
    Number((this.countedCash() - this.expectedDrawerCash()).toFixed(2))
  );

  readonly branchCtx = inject(BranchContextService);
  private initialized = false;

  constructor() {
    effect(() => {
      this.branchCtx.selectedBranchId();
      if (this.initialized) {
        this.load();
      }
    }, { allowSignalWrites: true });
  }

  ngOnInit(): void {
    this.initialized = true;
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    const branchId = this.branchCtx.selectedBranchId() || '';
    forkJoin({
      summary: this.api.getCurrentShiftSummary(branchId),
      history: this.api.getShiftHistory(branchId)
    }).subscribe({
      next: ({ summary: s, history: h }) => {
        this.summary.set(s);
        this.history.set(h);
        if (s.activeOpeningFloat && s.activeOpeningFloat > 0) {
          this.openingFloat.set(s.activeOpeningFloat);
        } else if (s.lastCountedCash != null) {
          this.openingFloat.set(s.lastCountedCash);
        } else {
          this.openingFloat.set(0);
        }
        this.countedCash.set(Math.max(0, Number((this.openingFloat() + s.netExpectedCashBeforeFloat).toFixed(2))));
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openRegisterModal(): void {
    this.modalFloat.set(this.openingFloat() || 0);
    this.modalNotes.set('');
    this.registerModalOpen.set(true);
  }

  submitOpenShift(): void {
    this.savingDrawer.set(true);
    this.api.openShift(this.modalFloat(), this.modalNotes().trim() || undefined, this.branchCtx.selectedBranchId()).subscribe({
      next: (s) => {
        this.savingDrawer.set(false);
        this.registerModalOpen.set(false);
        this.openingFloat.set(this.modalFloat());
        this.summary.set(s);
        this.toast.success('Register Opened', `Opening float set to ₹${this.modalFloat()}.`);
        this.load();
      },
      error: (err) => {
        this.savingDrawer.set(false);
        this.toast.error('Open failed', extractApiError(err, 'Could not open register.'));
      }
    });
  }

  openMovementModal(type: 'CashIn' | 'CashDrop'): void {
    this.movementType.set(type);
    this.modalFloat.set(0);
    this.modalNotes.set('');
    this.movementModalOpen.set(true);
  }

  submitMovement(): void {
    if (this.modalFloat() <= 0) return;
    this.savingDrawer.set(true);
    this.api.recordCashMovement(this.movementType(), this.modalFloat(), this.modalNotes().trim() || undefined, this.branchCtx.selectedBranchId()).subscribe({
      next: () => {
        this.savingDrawer.set(false);
        this.movementModalOpen.set(false);
        this.toast.success(this.movementType() === 'CashIn' ? 'Cash-In Recorded' : 'Cash Drop Recorded');
        this.load();
      },
      error: (err) => {
        this.savingDrawer.set(false);
        this.toast.error('Entry failed', extractApiError(err, 'Could not record drawer movement.'));
      }
    });
  }

  closeShift(): void {
    if (this.closing()) return;
    this.closing.set(true);
    this.api.closeShift({
      openingFloat: this.openingFloat(),
      countedCash: this.countedCash(),
      notes: this.notes().trim() || undefined,
      branchId: this.branchCtx.selectedBranchId()
    }).subscribe({
      next: () => {
        this.closing.set(false);
        this.notes.set('');
        this.toast.success('Shift Closed', 'Z-Report snapshot saved cleanly.');
        this.load();
      },
      error: (err) => {
        this.closing.set(false);
        this.toast.error('Close failed', extractApiError(err, 'Could not close shift.'));
      }
    });
  }

  printReport(): void {
    window.print();
  }

  downloadPdf(shift: ShiftClose): void {
    this.api.downloadShiftPdf(shift.id).subscribe({
      next: (blob) => downloadBlob(blob, `shift-zreport-${shift.id.slice(0, 8)}.pdf`),
      error: () => this.toast.error('PDF failed', 'Could not download Z-Report PDF.')
    });
  }
}
