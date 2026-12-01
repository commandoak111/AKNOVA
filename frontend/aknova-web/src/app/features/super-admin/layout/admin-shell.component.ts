import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  LucideAngularModule,
  Shield,
  BarChart3,
  Building2,
  CreditCard,
  Inbox,
  SlidersHorizontal,
  LogOut,
  Menu,
  X,
  ExternalLink
} from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { environment } from '../../../../environments/environment';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-admin-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule, TooltipDirective],
  template: `
    <div class="admin-layout">
      @if (menuOpen()) {
        <div class="sidebar-backdrop no-print" (click)="menuOpen.set(false)"></div>
      }

      <aside class="sidebar" [class.open]="menuOpen()">
        <div class="sidebar-head">
          <a routerLink="/admin/overview" class="brand" (click)="menuOpen.set(false)">
            <span class="brand-mark"><lucide-icon [img]="Shield" [size]="18" /></span>
            <div>
              <strong>{{ brand.name }}</strong>
              <small>Super Admin</small>
            </div>
          </a>
          <button type="button" class="close-btn" (click)="menuOpen.set(false)" aria-label="Close">
            <lucide-icon [img]="X" [size]="18" />
          </button>
        </div>

        <nav class="nav-list">
          <a routerLink="/admin/overview" routerLinkActive="active" (click)="menuOpen.set(false)">
            <lucide-icon [img]="BarChart3" [size]="18" />
            <span>Platform Stats</span>
          </a>
          <a routerLink="/admin/businesses" routerLinkActive="active" (click)="menuOpen.set(false)">
            <lucide-icon [img]="Building2" [size]="18" />
            <span>Businesses</span>
          </a>
          <a routerLink="/admin/plans" routerLinkActive="active" (click)="menuOpen.set(false)">
            <lucide-icon [img]="CreditCard" [size]="18" />
            <span>Plans &amp; Subscriptions</span>
          </a>
          <a routerLink="/admin/enquiries" routerLinkActive="active" (click)="menuOpen.set(false)">
            <lucide-icon [img]="Inbox" [size]="18" />
            <span>Enquiries &amp; Support</span>
          </a>
          <a routerLink="/admin/config" routerLinkActive="active" (click)="menuOpen.set(false)">
            <lucide-icon [img]="SlidersHorizontal" [size]="18" />
            <span>Site Config &amp; Packages</span>
          </a>
        </nav>

        <div class="sidebar-foot">
          <div class="admin-chip">
            <strong>{{ auth.user()?.fullName }}</strong>
            <small>{{ auth.user()?.email }}</small>
          </div>
          <button type="button" class="btn btn-outline btn-icon logout-btn" appTooltip="Sign Out" (click)="auth.logout(true)">
            <lucide-icon [img]="LogOut" [size]="16" />
          </button>
        </div>
      </aside>

      <div class="main-col">
        <header class="topbar">
          <button type="button" class="menu-btn" appTooltip="Open Navigation Menu" tooltipPosition="bottom" (click)="menuOpen.set(true)">
            <lucide-icon [img]="Menu" [size]="20" />
          </button>
          <strong>Platform Administration Console</strong>
          <a routerLink="/" class="btn btn-outline btn-icon" appTooltip="Open Public Site" tooltipPosition="bottom">
            <lucide-icon [img]="ExternalLink" [size]="16" />
          </a>
        </header>
        <main class="content">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: [`
    .admin-layout { min-height: calc(100 * var(--app-vh)); display: flex; background: #f8fafc; }
    .sidebar-backdrop {
      display: none;
      @media (max-width: 1023px) {
        display: block; position: fixed; inset: 0;
        background: rgba(15, 23, 42, 0.52); backdrop-filter: blur(2px); z-index: 1150;
      }
    }
    .sidebar {
      width: 184px;
      flex-shrink: 0;
      background: #091124;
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
        box-shadow: 12px 0 32px rgba(9, 17, 36, 0.35);
        &.open { transform: translateX(0); }
      }
    }

    .sidebar-head {
      padding: 1.15rem 1.25rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      .brand-mark { width: 34px; height: 34px; border-radius: 9px; background: #1e3a8a; color: #fff; display: flex; align-items: center; justify-content: center; }
      strong { display: block; color: #fff; font-size: 1rem; line-height: 1.1; }
      small { color: #94a3b8; font-size: 0.72rem; }
    }

    .close-btn { display: none; background: transparent; border: none; color: #cbd5e1; cursor: pointer; @media (max-width: 1023px) { display: inline-flex; } }

    .nav-list {
      flex: 1;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0.9rem 0.75rem;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;

      a {
        display: flex;
        align-items: center;
        gap: 0.7rem;
        padding: 0.65rem 0.85rem;
        border-radius: 9px;
        font-size: 0.9rem;
        color: #cbd5e1;

        &:hover { background: rgba(255, 255, 255, 0.07); color: #fff; }
        &.active { background: #1e3a8a; color: #fff; font-weight: 600; }
      }
    }

    .sidebar-foot {
      padding: 0.9rem 1rem;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.65rem;
      .admin-chip {
        min-width: 0;
        flex: 1;
        strong, small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        strong { color: #fff; font-size: 0.88rem; }
        small { color: #94a3b8; font-size: 0.74rem; }
      }
      .logout-btn { background: rgba(255, 255, 255, 0.06); border-color: rgba(255, 255, 255, 0.14); color: #fff; }
    }

    .main-col { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .topbar {
      height: 42px;
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
      padding: 0 1.1rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      position: sticky;
      top: 0;
      z-index: 900;

      strong {
        color: #0f172a;
        flex: 1;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      @media (max-width: 640px) {
        padding: 0 0.85rem;
      }
    }
    .menu-btn { display: none; background: transparent; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.35rem; cursor: pointer; @media (max-width: 1023px) { display: inline-flex; } }
    .content {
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
export class AdminShellComponent {
  readonly auth = inject(AuthService);
  readonly brand = environment.brand;
  readonly menuOpen = signal(false);

  readonly Shield = Shield;
  readonly BarChart3 = BarChart3;
  readonly Building2 = Building2;
  readonly CreditCard = CreditCard;
  readonly Inbox = Inbox;
  readonly SlidersHorizontal = SlidersHorizontal;
  readonly LogOut = LogOut;
  readonly Menu = Menu;
  readonly X = X;
  readonly ExternalLink = ExternalLink;
}

