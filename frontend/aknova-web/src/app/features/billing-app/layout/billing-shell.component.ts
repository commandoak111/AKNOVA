import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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
  LockKeyhole
} from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { PwaInstallService } from '../../../core/services/pwa-install.service';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { UserRole } from '../../../core/models/api.models';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';
import { AiCopilotDrawerComponent } from '../../../shared/components/ai-copilot-drawer/ai-copilot-drawer.component';

interface NavItem {
  label: string;
  route: string;
  icon: typeof LayoutDashboard;
  roles: UserRole[];
}

@Component({
  selector: 'app-billing-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule, TooltipDirective, AiCopilotDrawerComponent],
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
          @for (item of visibleNav(); track item.route) {
            <a [routerLink]="item.route" routerLinkActive="active" (click)="sidebarOpen.set(false)">
              <lucide-icon [img]="item.icon" [size]="18" />
              <span>{{ item.label }}</span>
            </a>
          }
        </nav>

        <div class="sidebar-foot">
          <div class="user-chip">
            <strong>{{ auth.user()?.fullName }}</strong>
            <small>{{ auth.primaryRole() }} • {{ auth.user()?.businessName }}</small>
          </div>
          <button type="button" class="btn btn-outline btn-icon logout-btn" appTooltip="Sign Out" (click)="auth.logout(true)">
            <lucide-icon [img]="LogOut" [size]="16" />
          </button>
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
          </div>
          <div class="topbar-actions">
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
            <button type="button" class="btn btn-accent btn-icon" appTooltip="AI Store Copilot" tooltipPosition="bottom" (click)="copilotOpen.set(true)">
              <lucide-icon [img]="Sparkles" [size]="17" />
            </button>
            <a routerLink="/app/pos" class="btn btn-primary btn-icon" appTooltip="New POS Bill (F2)" tooltipPosition="bottom">
              <lucide-icon [img]="ShoppingCart" [size]="17" />
            </a>
          </div>
        </header>

        <main class="content-area">
          <router-outlet />
        </main>
      </div>
    </div>

    <app-ai-copilot-drawer [open]="copilotOpen()" (closed)="copilotOpen.set(false)" />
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
      width: 184px;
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
      padding: 0.9rem 0.75rem;
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
      scrollbar-color: rgba(255, 255, 255, 0.22) transparent;

      &::-webkit-scrollbar-thumb {
        background-color: rgba(255, 255, 255, 0.2);
      }

      a {
        display: flex;
        align-items: center;
        gap: 0.7rem;
        padding: 0.6rem 0.85rem;
        border-radius: 9px;
        font-size: 0.885rem;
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
      height: 42px;
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
      padding: 0 1.1rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      position: sticky;
      top: 0;
      z-index: 900;

      @media (max-width: 640px) {
        padding: 0 0.85rem;
        gap: 0.65rem;
      }
    }

    .menu-btn {
      display: none;
      background: transparent;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 0.35rem;
      cursor: pointer;

      @media (max-width: 1023px) { display: inline-flex; }
    }

    .topbar-biz {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      min-width: 0;
      flex: 1;

      strong {
        font-size: 1rem;
        color: #0f172a;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      @media (max-width: 440px) {
        .badge { display: none; }
      }
    }

    .topbar-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-shrink: 0;
    }

    .content-area {
      padding: 1.15rem;
      max-width: 1480px;
      width: 100%;
      margin-inline: auto;

      @media (max-width: 640px) {
        padding: 0.85rem;
      }
    }
  `]
})
export class BillingShellComponent {
  readonly auth = inject(AuthService);
  readonly pwa = inject(PwaInstallService);
  readonly brand = inject(SiteConfigService).brand;
  readonly sidebarOpen = signal(false);
  readonly copilotOpen = signal(false);

  readonly Layers = Layers;
  readonly ShoppingCart = ShoppingCart;
  readonly LogOut = LogOut;
  readonly Menu = Menu;
  readonly X = X;
  readonly Sparkles = Sparkles;
  readonly Download = Download;

  private readonly navItems: NavItem[] = [
    { label: 'Dashboard', route: '/app/dashboard', icon: LayoutDashboard, roles: ['BusinessOwner', 'Manager', 'Cashier'] },
    { label: 'POS Billing', route: '/app/pos', icon: ShoppingCart, roles: ['BusinessOwner', 'Manager', 'Cashier'] },
    { label: 'Invoices', route: '/app/invoices', icon: Receipt, roles: ['BusinessOwner', 'Manager', 'Cashier'] },
    { label: 'Products', route: '/app/products', icon: Package, roles: ['BusinessOwner', 'Manager', 'Cashier'] },
    { label: 'Categories', route: '/app/categories', icon: Tags, roles: ['BusinessOwner', 'Manager'] },
    { label: 'Inventory', route: '/app/inventory', icon: Boxes, roles: ['BusinessOwner', 'Manager'] },
    { label: 'Customers', route: '/app/customers', icon: Users, roles: ['BusinessOwner', 'Manager', 'Cashier'] },
    { label: 'Quotations', route: '/app/quotations', icon: ClipboardList, roles: ['BusinessOwner', 'Manager', 'Cashier'] },
    { label: 'Purchases', route: '/app/purchases', icon: Truck, roles: ['BusinessOwner', 'Manager'] },
    { label: 'Expenses', route: '/app/expenses', icon: Wallet, roles: ['BusinessOwner', 'Manager'] },
    { label: 'Cash Register', route: '/app/register', icon: LockKeyhole, roles: ['BusinessOwner', 'Manager', 'Cashier'] },
    { label: 'Sales Reports', route: '/app/reports', icon: BarChart3, roles: ['BusinessOwner', 'Manager'] },
    { label: 'Audit Logs', route: '/app/audit-logs', icon: History, roles: ['BusinessOwner', 'Manager'] },
    { label: 'Users & Roles', route: '/app/users', icon: UserCog, roles: ['BusinessOwner'] },
    { label: 'Subscription', route: '/app/subscription', icon: CreditCard, roles: ['BusinessOwner', 'Manager'] },
    { label: 'Business Settings', route: '/app/settings', icon: Settings, roles: ['BusinessOwner'] }
  ];

  readonly visibleNav = computed(() =>
    this.navItems.filter((item) => this.auth.hasAnyRole(item.roles))
  );
}

