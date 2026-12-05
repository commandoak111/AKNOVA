import { Component, HostListener, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { filter } from 'rxjs';
import {
  LucideAngularModule,
  Layers,
  LayoutDashboard,
  ShoppingCart,
  Receipt,
  Package,
  Tags,
  Boxes,
  Users,
  BarChart3,
  UserCog,
  CreditCard,
  Settings,
  History,
  LogOut,
  Menu,
  X,
  Sparkles,
  Download,
  Truck,
  Wallet,
  ClipboardList,
  LockKeyhole,
  ChevronDown,
  ArrowLeftRight,
  Bell,
  Building2,
  TicketPercent,
  AlertTriangle
} from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { BillingApiService } from '../../../core/services/billing-api.service';
import { BranchContextService } from '../../../core/services/branch-context.service';
import { PwaInstallService } from '../../../core/services/pwa-install.service';
import { DashboardAlert, UserRole } from '../../../core/models/api.models';
import { RealtimeSyncService } from '../../../core/services/realtime-sync.service';
import { ServerStatusService } from '../../../core/services/server-status.service';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';
import { AiCopilotDrawerComponent } from '../../../shared/components/ai-copilot-drawer/ai-copilot-drawer.component';
import { AccountSwitchModalComponent } from '../../../shared/components/account-switch-modal/account-switch-modal.component';

interface NavItem {
  label: string;
  route: string;
  icon: typeof LayoutDashboard;
  permission: string;
  feature?: string;
}

interface NavGroup {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  items: NavItem[];
}

@Component({
  selector: 'app-billing-shell',
  standalone: true,
  imports: [FormsModule, RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule, TooltipDirective, AiCopilotDrawerComponent, AccountSwitchModalComponent],
  template: `
    <div class="app-layout">
      @if (sidebarOpen()) {
        <div class="sidebar-backdrop no-print" (click)="sidebarOpen.set(false)"></div>
      }

      <aside class="sidebar no-print" [class.open]="sidebarOpen()">
        <div class="sidebar-head">
          <a routerLink="/app/dashboard" class="brand" (click)="sidebarOpen.set(false)">
            <span class="brand-mark"><lucide-icon [img]="Layers" [size]="18" /></span>
            <div>
              <strong>{{ brand().brandName }}</strong>
              <small>Cloud Billing</small>
            </div>
          </a>
          <button type="button" class="close-mobile" (click)="sidebarOpen.set(false)" aria-label="Close sidebar">
            <lucide-icon [img]="X" [size]="18" />
          </button>
        </div>

        <nav class="sidebar-nav">
          <a routerLink="/app/dashboard" routerLinkActive="active" class="nav-top-link" (click)="sidebarOpen.set(false)">
            <lucide-icon [img]="LayoutDashboard" [size]="17" />
            <span>Dashboard</span>
          </a>

          @for (group of visibleGroups(); track group.id) {
            @let expanded = isGroupExpanded(group.id);
            <div class="nav-group" [class.has-active]="isGroupActive(group)">
              <button
                type="button"
                class="nav-group-btn"
                [attr.aria-expanded]="expanded"
                (click)="toggleGroup(group.id)">
                <span class="group-left">
                  <lucide-icon [img]="group.icon" [size]="17" />
                  <span>{{ group.label }}</span>
                </span>
                <lucide-icon [img]="ChevronDown" [size]="15" class="chevron" [class.rotated]="expanded" />
              </button>

              @if (expanded) {
                <div class="nav-sublist">
                  @for (item of group.items; track item.route) {
                    <a [routerLink]="item.route" routerLinkActive="active" class="nav-sub-link" (click)="sidebarOpen.set(false)">
                      <lucide-icon [img]="item.icon" [size]="15" />
                      <span>{{ item.label }}</span>
                    </a>
                  }
                </div>
              }
            </div>
          }
        </nav>

        <div class="sidebar-foot">
          <div class="user-chip">
            <strong>{{ auth.user()?.fullName }}</strong>
            <small>{{ auth.primaryRole() }} • {{ auth.user()?.businessName }}</small>
          </div>
          <div style="display:flex;gap:0.35rem;flex-shrink:0">
            <button type="button" class="btn btn-outline btn-icon logout-btn" appTooltip="Quick Switch Counter / PIN / Password" (click)="accountModalOpen.set(true)">
              <lucide-icon [img]="ArrowLeftRight" [size]="15" />
            </button>
            <button type="button" class="btn btn-outline btn-icon logout-btn" appTooltip="Sign Out" (click)="auth.logout(true)">
              <lucide-icon [img]="LogOut" [size]="16" />
            </button>
          </div>
        </div>
      </aside>

      <div class="main-column">
        <header class="topbar no-print">
          <button type="button" class="menu-btn" appTooltip="Open Navigation Menu" tooltipPosition="bottom" (click)="sidebarOpen.set(true)">
            <lucide-icon [img]="Menu" [size]="20" />
          </button>
          <div class="topbar-biz">
            <strong>{{ auth.user()?.businessName || 'Workspace' }}</strong>
            <span class="badge badge-purple">{{ auth.primaryRole() }}</span>
            @if (branchCtx.branches().length > 0 && auth.hasFeature('branches')) {
              <label class="store-switcher" title="Switch active store / branch for POS, Products, Purchases & Inventory">
                <lucide-icon [img]="Building2" [size]="14" />
                <span class="store-lbl">Store:</span>
                <select
                  class="branch-pill-select"
                  aria-label="Switch Store Branch"
                  [disabled]="branchCtx.isBranchLocked()"
                  [ngModel]="branchCtx.selectedBranchId()"
                  (ngModelChange)="switchStore($event)">
                  @for (b of branchCtx.branches(); track b.id) {
                    <option [value]="b.id">{{ b.name }} ({{ b.code }})</option>
                  }
                </select>
                @if (branchCtx.isBranchLocked()) {
                  <span style="font-size:0.7rem;color:#64748b" title="Locked to assigned branch">(Locked)</span>
                }
              </label>
            }
          </div>

          <div class="topbar-alerts">
            <button
              type="button"
              class="bell-btn"
              appTooltip="Store Notifications & Alerts"
              tooltipPosition="bottom"
              aria-haspopup="true"
              [attr.aria-expanded]="alertsOpen()"
              (click)="toggleAlerts(); $event.stopPropagation()">
              <lucide-icon [img]="Bell" [size]="18" />
              @if (alerts().length > 0) {
                <span class="bell-count" [class.has-danger]="hasDangerAlert()">{{ alerts().length }}</span>
              }
            </button>

            @if (alertsOpen()) {
              <div class="alerts-popover card" role="region" aria-label="Notifications">
                <div class="alerts-head">
                  <strong>Actionable Alerts ({{ alerts().length }})</strong>
                  <button type="button" class="link-btn" (click)="refreshAlerts()">Refresh</button>
                </div>
                @if (alerts().length === 0) {
                  <div class="alerts-empty">All clear! No pending stock, expiry, due, or transfer alerts.</div>
                } @else {
                  <div class="alerts-list">
                    @for (a of alerts(); track a.id) {
                      <a [routerLink]="a.route" class="alert-row" [class]="'alert-row sev-' + a.severity" (click)="alertsOpen.set(false)">
                        <div class="alert-top">
                          <span class="alert-cat">{{ a.category }}</span>
                          <span class="badge" [class.badge-danger]="a.severity === 'danger'" [class.badge-warning]="a.severity === 'warning'" [class.badge-info]="a.severity === 'info'">
                            {{ a.severity === 'danger' ? 'Urgent' : a.severity === 'warning' ? 'Attention' : 'Info' }}
                          </span>
                        </div>
                        <strong>{{ a.title }}</strong>
                        <small>{{ a.description }}</small>
                      </a>
                    }
                  </div>
                }
              </div>
            }
          </div>
          <div class="topbar-actions">
            <span
              class="live-pill no-print"
              [appTooltip]="realtime.connected() ? 'Live multi-counter sync active' : 'Offline / connecting live sync'"
              tooltipPosition="bottom">
              <span class="live-dot" [style.background]="realtime.connected() ? '#10b981' : '#94a3b8'"></span>
              <span class="live-txt">Live</span>
            </span>
            @if (auth.user()?.emailVerified === false) {
              <a routerLink="/app/settings" class="verify-pill no-print">Verify Email</a>
            }
            @if (!pwa.isStandalone()) {
              <button
                type="button"
                class="btn btn-outline btn-icon"
                [appTooltip]="pwa.canInstall() ? 'Install AKNOVA App' : 'Install Desktop App (Chrome / Edge)'"
                tooltipPosition="bottom"
                (click)="pwa.promptInstall()">
                <lucide-icon [img]="Download" [size]="17" />
              </button>
            }
            <button type="button" class="btn btn-outline btn-icon" appTooltip="Switch Counter (PIN) / Security" tooltipPosition="bottom" (click)="accountModalOpen.set(true)">
              <lucide-icon [img]="ArrowLeftRight" [size]="16" />
            </button>
            @if (auth.hasFeature('ai') && auth.hasPermission('reports.view')) {
              <button type="button" class="btn btn-accent btn-icon" appTooltip="AI Voice & Action Copilot (Alt+A)" tooltipPosition="bottom" (click)="copilotOpen.set(true)">
                <lucide-icon [img]="Sparkles" [size]="17" />
              </button>
            }
            @if (canAccessPos) {
              <a routerLink="/app/pos" class="btn btn-primary btn-icon" appTooltip="New POS Bill (F2)" tooltipPosition="bottom">
                <lucide-icon [img]="ShoppingCart" [size]="17" />
              </a>
            }
          </div>
        </header>

        @if (serverStatus.subscriptionExpiredDetail()) {
          <div class="guard-banner no-print">
            <lucide-icon [img]="AlertTriangle" [size]="17" />
            <span>{{ serverStatus.subscriptionExpiredDetail() }}</span>
            <a routerLink="/app/subscription" class="btn btn-primary btn-sm">Renew Plan</a>
          </div>
        }

        <a href="#main-content" class="skip-link">Skip to main content</a>
        <main id="main-content" tabindex="-1" class="content-area">
          <router-outlet />
        </main>
      </div>
    </div>

    <app-ai-copilot-drawer [open]="copilotOpen()" (closed)="copilotOpen.set(false)" />
    <app-account-switch-modal [open]="accountModalOpen()" (closed)="accountModalOpen.set(false)" (switched)="onCounterSwitched()" />
  `,
  styles: [`
    .app-layout {
      min-height: calc(100 * var(--app-vh));
      display: flex;
      background: #f8fafc;
    }

    .sidebar-backdrop {
      display: none;
      @media (max-width: 1023px) {
        display: block;
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.52);
        backdrop-filter: blur(2px);
        z-index: 1150;
      }
    }

    .sidebar {
      width: 212px;
      flex-shrink: 0;
      background: #0f172a;
      color: #cbd5e1;
      display: flex;
      flex-direction: column;
      position: sticky;
      top: 0;
      height: calc(100 * var(--app-vh));
      z-index: 1200;

      @media (max-width: 1023px) {
        position: fixed;
        left: 0;
        transform: translateX(-100%);
        transition: transform 0.2s ease;
        box-shadow: 12px 0 32px rgba(15, 23, 42, 0.28);

        &.open { transform: translateX(0); }
      }
    }

    .sidebar-head {
      padding: 1.15rem 1.25rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 0.65rem;

      .brand-mark {
        width: 26px;
        height: 26px;
        border-radius: 7px;
        background: #6d28d9;
        color: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      strong { display: block; color: #ffffff; font-size: 1rem; line-height: 1.1; }
      small { font-size: 0.72rem; color: #94a3b8; }
    }

    .close-mobile {
      display: none;
      background: transparent;
      border: none;
      color: #cbd5e1;
      cursor: pointer;

      @media (max-width: 1023px) { display: inline-flex; }
    }

    .sidebar-nav {
      flex: 1;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0.85rem 0.7rem;
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
      scrollbar-color: rgba(255, 255, 255, 0.22) transparent;

      &::-webkit-scrollbar-thumb {
        background-color: rgba(255, 255, 255, 0.2);
      }

      .nav-top-link, .nav-sub-link {
        display: flex;
        align-items: center;
        gap: 0.65rem;
        border-radius: 9px;
        font-weight: 500;
        color: #cbd5e1;
        transition: background-color 0.15s ease, color 0.15s ease;

        &:hover {
          background: rgba(255, 255, 255, 0.07);
          color: #ffffff;
        }

        &.active {
          background: #6d28d9;
          color: #ffffff;
          font-weight: 600;
        }
      }

      .nav-top-link {
        padding: 0.58rem 0.75rem;
        font-size: 0.88rem;
      }
    }

    .nav-group {
      display: flex;
      flex-direction: column;
      gap: 0.18rem;

      &.has-active > .nav-group-btn {
        color: #ffffff;
        background: rgba(109, 40, 217, 0.18);
      }
    }

    .nav-group-btn {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0.56rem 0.75rem;
      border: none;
      border-radius: 9px;
      background: transparent;
      color: #cbd5e1;
      font-size: 0.86rem;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
      transition: background-color 0.15s ease, color 0.15s ease;

      &:hover {
        background: rgba(255, 255, 255, 0.07);
        color: #ffffff;
      }

      .group-left {
        display: flex;
        align-items: center;
        gap: 0.62rem;
        min-width: 0;
      }

      .chevron {
        flex-shrink: 0;
        color: #94a3b8;
        transition: transform 0.18s ease;
        &.rotated { transform: rotate(180deg); color: #e2e8f0; }
      }
    }

    .nav-sublist {
      display: flex;
      flex-direction: column;
      gap: 0.14rem;
      margin-left: 0.95rem;
      padding-left: 0.65rem;
      border-left: 1px solid rgba(255, 255, 255, 0.12);

      .nav-sub-link {
        padding: 0.45rem 0.7rem;
        font-size: 0.82rem;
      }
    }

    .sidebar-foot {
      padding: 0.9rem 1rem;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.65rem;

      .user-chip {
        min-width: 0;
        flex: 1;

        strong, small {
          display: block;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        strong { font-size: 0.88rem; color: #ffffff; }
        small { font-size: 0.74rem; color: #94a3b8; }
      }

      .logout-btn {
        background: rgba(255, 255, 255, 0.06);
        border-color: rgba(255, 255, 255, 0.14);
        color: #ffffff;

        &:hover { background: rgba(255, 255, 255, 0.14); }
      }
    }

    .main-column {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .topbar {
      min-height: 52px;
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
      padding: 0.35rem 1.1rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      position: sticky;
      top: 0;
      z-index: 900;

      @media (max-width: 640px) {
        min-height: 48px;
        padding: 0.35rem 0.65rem;
        gap: 0.45rem;
      }
    }

    .menu-btn {
      display: none;
      background: transparent;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 0.35rem;
      cursor: pointer;
      flex-shrink: 0;

      @media (max-width: 1023px) { display: inline-flex; }
    }

    .topbar-biz {
      display: flex;
      align-items: center;
      gap: 0.55rem;
      min-width: 0;
      flex: 1;
      overflow: hidden;

      strong {
        font-size: 0.98rem;
        color: #0f172a;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
      }

      @media (max-width: 640px) {
        gap: 0.35rem;
        strong { font-size: 0.88rem; }
        .badge { display: none; }
      }
    }

    .topbar-alerts {
      position: relative;
      flex-shrink: 0;
    }

    .bell-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border-radius: 9px;
      border: 1px solid #cbd5e1;
      background: #fff;
      color: #334155;
      cursor: pointer;
      &:hover { background: #f8fafc; color: #0f172a; }

      @media (max-width: 640px) {
        width: 34px;
        height: 34px;
      }
    }

    .bell-count {
      position: absolute;
      top: -5px;
      right: -5px;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      border-radius: 999px;
      background: #d97706;
      color: #fff;
      font-size: 0.68rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      &.has-danger { background: #dc2626; }
    }

    .alerts-popover {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      width: 330px;
      max-width: 90vw;
      z-index: 60;
      padding: 0.85rem;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.16);
      border: 1px solid #cbd5e1;

      @media (max-width: 520px) {
        position: fixed;
        top: 54px;
        left: 0.65rem;
        right: 0.65rem;
        width: auto;
        max-width: none;
      }
    }

    .alerts-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 0.55rem;
      margin-bottom: 0.55rem;
      border-bottom: 1px solid #e2e8f0;
      strong { font-size: 0.9rem; color: #0f172a; }
      .link-btn { background: none; border: none; color: #1d4ed8; font-weight: 700; font-size: 0.78rem; cursor: pointer; }
    }

    .alerts-empty {
      padding: 1rem 0.4rem;
      text-align: center;
      color: #64748b;
      font-size: 0.84rem;
    }

    .alerts-list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      max-height: 360px;
      overflow-y: auto;
    }

    .alert-row {
      display: flex;
      flex-direction: column;
      gap: 0.18rem;
      padding: 0.6rem 0.7rem;
      border-radius: 9px;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      text-decoration: none;
      color: #0f172a;
      strong { font-size: 0.84rem; }
      small { font-size: 0.75rem; color: #475569; }
      &:hover { border-color: #93c5fd; background: #eff6ff; }
      &.sev-danger { border-color: #fecaca; background: #fef2f2; }
      &.sev-warning { border-color: #fde68a; background: #fffbeb; }
    }

    .alert-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      .alert-cat { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; }
    }

    .topbar-actions {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      flex-shrink: 0;

      @media (max-width: 640px) {
        gap: 0.3rem;
        .btn-icon { width: 34px; height: 34px; padding: 0; }
      }
    }

    .live-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.2rem 0.5rem;
      border-radius: 999px;
      font-size: 0.72rem;
      font-weight: 700;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      color: #475569;

      .live-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        display: inline-block;
      }

      @media (max-width: 640px) {
        padding: 0.25rem;
        .live-txt { display: none; }
      }
    }

    .store-switcher {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.22rem 0.55rem;
      border-radius: 999px;
      border: 1px solid #bfdbfe;
      background: #eff6ff;
      color: #1e3a8a;
      font-size: 0.78rem;
      font-weight: 600;
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
      lucide-icon { flex-shrink: 0; color: #2563eb; }
      @media (max-width: 768px) {
        .store-lbl { display: none; }
        padding: 0.2rem 0.4rem;
      }
    }

    .branch-pill-select {
      border: none;
      background: transparent;
      font-size: 0.78rem;
      font-weight: 700;
      color: #1e3a8a;
      max-width: 175px;
      min-width: 0;
      cursor: pointer;
      outline: none;
      text-overflow: ellipsis;
      @media (max-width: 640px) { max-width: 82px; font-size: 0.74rem; }
    }

    .verify-pill {
      padding: 0.25rem 0.6rem;
      border-radius: 999px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #b45309;
      font-size: 0.76rem;
      font-weight: 700;
      text-decoration: none;
      @media (max-width: 640px) { display: none; }
    }

    .guard-banner {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      flex-wrap: wrap;
      padding: 0.65rem 1.25rem;
      background: #fef2f2;
      border-bottom: 1px solid #fecaca;
      color: #991b1b;
      font-size: 0.86rem;
      font-weight: 600;
      span { flex: 1; min-width: 220px; }
    }

    .content-area {
      padding: 1.15rem;
      max-width: 1600px;
      width: 100%;
      margin-inline: auto;

      @media (max-width: 640px) {
        padding: 0.65rem;
      }
    }
  `]
})
export class BillingShellComponent implements OnDestroy {
  readonly auth = inject(AuthService);
  private readonly api = inject(BillingApiService);
  readonly branchCtx = inject(BranchContextService);
  readonly pwa = inject(PwaInstallService);
  readonly realtime = inject(RealtimeSyncService);
  readonly Bell = Bell;
  readonly AlertTriangle = AlertTriangle;
  readonly alerts = signal<DashboardAlert[]>([]);
  readonly alertsOpen = signal(false);
  private alertsDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.alertsOpen()) {
      this.alertsOpen.set(false);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.alertsOpen()) return;
    const target = event.target as HTMLElement | null;
    if (target && !target.closest('.topbar-alerts')) {
      this.alertsOpen.set(false);
    }
  }

  hasDangerAlert(): boolean {
    return this.alerts().some((a) => a.severity === 'danger');
  }

  toggleAlerts(): void {
    const next = !this.alertsOpen();
    this.alertsOpen.set(next);
    if (next) this.refreshAlerts();
  }

  refreshAlerts(): void {
    if (!this.auth.user()?.businessId) return;
    const bid = this.branchCtx.selectedBranchId() || '';
    this.api.getDashboardAlerts(bid).subscribe({
      next: (res) => this.alerts.set(res),
      error: () => {}
    });
  }
  readonly serverStatus = inject(ServerStatusService);
  readonly brand = inject(SiteConfigService).brand;
  private readonly router = inject(Router);

  readonly sidebarOpen = signal(false);
  readonly copilotOpen = signal(false);
  readonly accountModalOpen = signal(false);
  readonly currentUrl = signal(this.router.url);
  readonly openGroups = signal<Set<string>>(new Set(['sales']));

  readonly Layers = Layers;
  readonly LayoutDashboard = LayoutDashboard;
  readonly ShoppingCart = ShoppingCart;
  readonly ChevronDown = ChevronDown;
  readonly ArrowLeftRight = ArrowLeftRight;
  readonly LogOut = LogOut;
  readonly Menu = Menu;
  readonly X = X;
  readonly Sparkles = Sparkles;
  readonly Download = Download;
  readonly Building2 = Building2;

  get canAccessPos(): boolean {
    return this.auth.hasPermission('pos.view');
  }

  private readonly navGroups: NavGroup[] = [
    {
      id: 'sales',
      label: 'Billing & Sales',
      icon: ShoppingCart,
      items: [
        { label: 'POS Billing', route: '/app/pos', icon: ShoppingCart, permission: 'pos.view' },
        { label: 'Invoices', route: '/app/invoices', icon: Receipt, permission: 'invoices.view' },
        { label: 'Quotations', route: '/app/quotations', icon: ClipboardList, permission: 'pos.view' },
        { label: 'Promo Coupons', route: '/app/coupons', icon: TicketPercent, permission: 'pos.view' },
        { label: 'Customers', route: '/app/customers', icon: Users, permission: 'customers.view' }
      ]
    },
    {
      id: 'catalog',
      label: 'Catalog & Stock',
      icon: Package,
      items: [
        { label: 'Products', route: '/app/products', icon: Package, permission: 'products.view' },
        { label: 'Categories', route: '/app/categories', icon: Tags, permission: 'products.view' },
        { label: 'Inventory', route: '/app/inventory', icon: Boxes, permission: 'inventory.view' },
        { label: 'Branches & Stock', route: '/app/branches', icon: Building2, permission: 'inventory.view', feature: 'branches' },
        { label: 'Purchases', route: '/app/purchases', icon: Truck, permission: 'purchases.view' }
      ]
    },
    {
      id: 'finance',
      label: 'Finance & Reports',
      icon: BarChart3,
      items: [
        { label: 'Cash Register', route: '/app/register', icon: LockKeyhole, permission: 'register.view' },
        { label: 'Expenses', route: '/app/expenses', icon: Wallet, permission: 'expenses.view' },
        { label: 'Sales Reports', route: '/app/reports', icon: BarChart3, permission: 'reports.view' }
      ]
    },
    {
      id: 'admin',
      label: 'Administration',
      icon: Settings,
      items: [
        { label: 'Audit Logs', route: '/app/audit-logs', icon: History, permission: 'reports.view' },
        { label: 'Users & Roles', route: '/app/users', icon: UserCog, permission: 'users.view' },
        { label: 'Subscription', route: '/app/subscription', icon: CreditCard, permission: 'settings.view' },
        { label: 'Business Settings', route: '/app/settings', icon: Settings, permission: 'settings.view' }
      ]
    }
  ];

  readonly visibleGroups = computed(() =>
    this.navGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => this.auth.hasPermission(i.permission) && (!i.feature || this.auth.hasFeature(i.feature)))
      }))
      .filter((g) => g.items.length > 0)
  );

  constructor() {
    this.expandGroupForUrl(this.router.url);
    this.auth.refreshProfile().subscribe({ error: () => {} });
    effect(() => {
      this.branchCtx.ensureLoaded(this.auth.user()?.businessId);
    }, { allowSignalWrites: true });
    effect(() => {
      const bid = this.branchCtx.selectedBranchId();
      const evt = this.realtime.lastEvent();
      const bizId = this.auth.user()?.businessId;
      if (bizId) {
        untracked(() => {
          if (evt) {
            this.api.clearCache();
          }
          if (this.alertsDebounceTimer) {
            clearTimeout(this.alertsDebounceTimer);
          }
          this.alertsDebounceTimer = setTimeout(() => {
            this.alertsDebounceTimer = null;
            this.api.getDashboardAlerts(bid || '').subscribe({
              next: (res) => this.alerts.set(res),
              error: () => {}
            });
          }, evt ? 450 : 0);
        });
      }
    });
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((e) => {
        this.currentUrl.set(e.urlAfterRedirects);
        this.expandGroupForUrl(e.urlAfterRedirects);
      });
  }

  isGroupExpanded(groupId: string): boolean {
    return this.openGroups().has(groupId);
  }

  isGroupActive(group: NavGroup): boolean {
    const url = this.currentUrl();
    return group.items.some((item) => url.startsWith(item.route));
  }

  toggleGroup(groupId: string): void {
    this.openGroups.update((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }

  private expandGroupForUrl(url: string): void {
    const match = this.navGroups.find((g) => g.items.some((i) => url.startsWith(i.route)));
    if (!match || this.openGroups().has(match.id)) return;
    this.openGroups.update((prev) => new Set([...prev, match.id]));
  }

  switchStore(branchId: string): void {
    this.branchCtx.selectBranch(branchId);
  }

  onCounterSwitched(): void {
    this.api.clearCache();
    this.branchCtx.reload(this.auth.user()?.businessId);
    this.openGroups.set(new Set(['sales']));
    void this.router.navigate(['/app/dashboard']);
  }

  @HostListener('document:keydown.alt.a', ['$event'])
  onAltA(event: Event): void {
    if (!this.auth.hasFeature('ai') || !this.auth.hasPermission('reports.view')) return;
    event.preventDefault();
    this.copilotOpen.update((v) => !v);
  }

  ngOnDestroy(): void {
    if (this.alertsDebounceTimer) {
      clearTimeout(this.alertsDebounceTimer);
    }
  }
}

