import { Injectable, computed, inject, signal } from '@angular/core';
import { Branch } from '../models/api.models';
import { AuthService } from './auth.service';
import { BillingApiService } from './billing-api.service';

const ACTIVE_BRANCH_KEY = 'aknova_active_branch_id';

@Injectable({ providedIn: 'root' })
export class BranchContextService {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);

  private readonly _branches = signal<Branch[]>([]);
  private readonly _selectedBranchId = signal<string | null>(localStorage.getItem(ACTIVE_BRANCH_KEY));
  private readonly _loadedForBizId = signal<string | null>(null);

  readonly branches = this._branches.asReadonly();
  readonly isBranchLocked = computed(() => Boolean(this.auth.user()?.assignedBranchId));
  readonly selectedBranchId = computed(() => this.auth.user()?.assignedBranchId ?? this._selectedBranchId());
  readonly selectedBranch = computed(() => {
    const list = this._branches();
    const id = this.selectedBranchId();
    return list.find((b) => b.id === id) ?? list.find((b) => b.isDefault) ?? list[0] ?? null;
  });

  ensureLoaded(businessId: string | null | undefined): void {
    if (!businessId) {
      this.reset();
      return;
    }
    if (this._loadedForBizId() === businessId && this._branches().length > 0) {
      return;
    }
    this.reload(businessId);
  }

  reload(businessId?: string | null): void {
    this.api.getBranches().subscribe({
      next: (list) => {
        const active = list.filter((b) => b.isActive);
        this._branches.set(active.length > 0 ? active : list);
        if (businessId) this._loadedForBizId.set(businessId);
        const lockedId = this.auth.user()?.assignedBranchId;
        if (lockedId) {
          this._selectedBranchId.set(lockedId);
          localStorage.setItem(ACTIVE_BRANCH_KEY, lockedId);
          return;
        }
        const current = this._selectedBranchId();
        if (!current || !active.some((b) => b.id === current)) {
          const fallback = active.find((b) => b.isDefault) ?? active[0] ?? list[0] ?? null;
          if (fallback) {
            this.selectBranch(fallback.id);
          }
        }
      },
      error: () => {
        // Ignore silent branch fetch errors on restricted roles
      }
    });
  }

  selectBranch(branchId: string): void {
    const lockedId = this.auth.user()?.assignedBranchId;
    if (lockedId && lockedId !== branchId) {
      return;
    }
    this._selectedBranchId.set(branchId);
    localStorage.setItem(ACTIVE_BRANCH_KEY, branchId);
  }

  reset(): void {
    this._branches.set([]);
    this._selectedBranchId.set(null);
    this._loadedForBizId.set(null);
    localStorage.removeItem(ACTIVE_BRANCH_KEY);
  }
}
