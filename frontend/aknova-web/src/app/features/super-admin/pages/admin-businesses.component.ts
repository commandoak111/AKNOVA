import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Search, ShieldCheck, ShieldOff, SlidersHorizontal, X } from 'lucide-angular';
import { forkJoin } from 'rxjs';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminBusiness, SubscriptionPlan } from '../../../core/models/api.models';
import { extractApiError } from '../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';
import { AdminClientControlModalComponent } from '../components/admin-client-control-modal.component';

@Component({
  selector: 'app-admin-businesses',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, LucideAngularModule, InrCurrencyPipe, TooltipDirective, AdminClientControlModalComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Registered Businesses &amp; Client Controls</h1>
        <p>Inspect tenant workspaces, override quotas, enable/disable modules, adjust plans, edit settings, and manage client staff.</p>
      </div>
    </div>

    <div class="card filter-bar">
      <div class="search-wrap">
        <lucide-icon [img]="Search" [size]="16" class="search-icon" />
        <input
          type="text"
          class="form-control"
          placeholder="Search client name, owner, email, phone, or city..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event)" />
        @if (search()) {
          <button type="button" class="clear-btn" (click)="search.set('')" aria-label="Clear search">
            <lucide-icon [img]="X" [size]="14" />
          </button>
        }
      </div>
      <div class="chip-row">
        <button type="button" class="chip-btn" [class.active]="filterMode() === 'all'" (click)="filterMode.set('all')">All ({{ businesses().length }})</button>
        <button type="button" class="chip-btn" [class.active]="filterMode() === 'active'" (click)="filterMode.set('active')">Active</button>
        <button type="button" class="chip-btn" [class.active]="filterMode() === 'inactive'" (click)="filterMode.set('inactive')">Suspended</button>
        <button type="button" class="chip-btn" [class.active]="filterMode() === 'restricted'" (click)="filterMode.set('restricted')">Module Locks</button>
      </div>
    </div>

    @if (loadError()) {
      <div class="card load-error-card" style="margin-bottom: 1rem;">
        <div>
          <strong>Could not load businesses</strong>
          <small>The server took too long or returned an error. Please retry.</small>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
      </div>
    }

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Business</th>
            <th>Owner &amp; Location</th>
            <th>Plan &amp; Expiry</th>
            <th>Usage &amp; Volume</th>
            <th>Controls</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (i of [1, 2, 3, 4]; track i) {
              <tr><td colspan="7"><span class="skeleton skeleton-line"></span></td></tr>
            }
          } @else {
          @for (b of visibleBusinesses(); track b.id) {
            <tr>
              <td>
                <strong>{{ b.name }}</strong>
                <div class="sub">{{ b.email }}</div>
                <div class="sub">Joined {{ b.createdAt | date:'dd MMM yyyy' }}</div>
              </td>
              <td>
                {{ b.ownerName }} ({{ b.phone }})
                <div class="sub">{{ b.city }}, {{ b.state }}</div>
              </td>
              <td>
                <span class="badge badge-purple">{{ b.planName || 'None' }}</span>
                <div class="sub">{{ b.subscriptionStatus || '—' }}@if (b.subscriptionEndDate) { • exp {{ b.subscriptionEndDate | date:'dd MMM yy' }} }</div>
              </td>
              <td>
                <strong>{{ b.billedVolume ?? 0 | inr:true }}</strong> ({{ b.invoiceCount }} bills)
                <div class="sub">{{ b.userCount }} users • {{ b.productCount ?? 0 }} SKUs • {{ b.branchCount ?? 1 }} branch(es)</div>
              </td>
              <td>
                @if ((b.disabledModules?.length ?? 0) > 0) {
                  <span class="badge badge-warning">{{ b.disabledModules!.length }} module(s) off</span>
                } @else {
                  <span class="badge badge-navy">Full Modules</span>
                }
                @if (b.maxUsersOverride || b.maxProductsOverride) {
                  <div class="sub">Custom Cap: {{ b.maxUsersOverride ?? 'Plan' }}U / {{ b.maxProductsOverride ?? 'Plan' }}P</div>
                }
              </td>
              <td>
                <span class="badge" [class.badge-success]="b.isActive" [class.badge-danger]="!b.isActive">
                  {{ b.isActive ? 'Active' : 'Suspended' }}
                </span>
              </td>
              <td>
                <div class="act-row">
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    appTooltip="Control Plan, Modules, Quotas, Settings & Staff"
                    (click)="openControlCenter(b.id)">
                    <lucide-icon [img]="SlidersHorizontal" [size]="14" />
                    <span>Control</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn-icon-sm"
                    [class.btn-danger]="b.isActive"
                    [class.btn-outline]="!b.isActive"
                    [appTooltip]="b.isActive ? 'Suspend Business Access' : 'Activate Business Access'"
                    (click)="toggleBusiness(b)">
                    <lucide-icon [img]="b.isActive ? ShieldOff : ShieldCheck" [size]="15" />
                  </button>
                </div>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty-row">No matching client businesses found.</td></tr>
          }
          }
        </tbody>
      </table>
    </div>

    <app-admin-client-control-modal
      [open]="controlOpen()"
      [businessId]="selectedBusinessId()"
      [plans]="plans()"
      (closed)="controlOpen.set(false)"
      (updated)="load()" />
  `,
  styles: [`
    .page-head { margin-bottom: 1.15rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .filter-bar { padding: 0.85rem 1.05rem; display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; margin-bottom: 1.15rem; }
    .search-wrap { position: relative; flex: 1; min-width: 220px; .search-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.25rem; padding-right: 2rem; } }
    .clear-btn { position: absolute; right: 0.5rem; top: 50%; transform: translateY(-50%); background: #f1f5f9; border: none; border-radius: 999px; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; color: #475569; }
    .chip-row { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .chip-btn { border: 1px solid #cbd5e1; background: #fff; color: #334155; border-radius: 999px; padding: 0.32rem 0.75rem; font-size: 0.8rem; font-weight: 600; cursor: pointer; &.active { background: #1e3a8a; border-color: #1e3a8a; color: #fff; } }
    .act-row { display: flex; gap: 0.35rem; align-items: center; }
    .sub { font-size: 0.75rem; color: #64748b; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
  `]
})
export class AdminBusinessesComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);

  readonly businesses = signal<AdminBusiness[]>([]);
  readonly plans = signal<SubscriptionPlan[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly search = signal('');
  readonly filterMode = signal<'all' | 'active' | 'inactive' | 'restricted'>('all');
  readonly controlOpen = signal(false);
  readonly selectedBusinessId = signal<string | null>(null);

  readonly visibleBusinesses = computed(() => {
    const q = this.search().trim().toLowerCase();
    const mode = this.filterMode();
    return this.businesses().filter((b) => {
      if (mode === 'active' && !b.isActive) return false;
      if (mode === 'inactive' && b.isActive) return false;
      if (mode === 'restricted' && (b.disabledModules?.length ?? 0) === 0) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.ownerName.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q)
      );
    });
  });

  readonly ShieldCheck = ShieldCheck;
  readonly ShieldOff = ShieldOff;
  readonly SlidersHorizontal = SlidersHorizontal;
  readonly Search = Search;
  readonly X = X;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    forkJoin({
      businesses: this.api.getBusinesses(),
      plans: this.api.getPlans()
    }).subscribe({
      next: ({ businesses, plans }) => {
        this.businesses.set(businesses);
        this.plans.set(plans);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openControlCenter(businessId: string): void {
    this.selectedBusinessId.set(businessId);
    this.controlOpen.set(true);
  }

  toggleBusiness(b: AdminBusiness): void {
    this.api.updateBusinessStatus(b.id, !b.isActive).subscribe({
      next: (updated) => {
        this.businesses.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
        this.toast.success(`Business ${updated.isActive ? 'activated' : 'suspended'}`, updated.name);
      },
      error: (err) => this.toast.error('Failed', extractApiError(err, 'Could not update business status.'))
    });
  }
}

