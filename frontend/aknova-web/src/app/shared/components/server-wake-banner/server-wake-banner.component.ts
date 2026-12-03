import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router } from '@angular/router';
import { LucideAngularModule, Loader2, WifiOff, RefreshCw, X } from 'lucide-angular';
import { ServerStatusService } from '../../../core/services/server-status.service';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-server-wake-banner',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    @if (status.isLoading() || pinging()) {
      <div class="global-progress no-print" role="progressbar" aria-label="Loading data">
        <div class="global-progress-bar"></div>
      </div>
    }

    @if (status.showLoadingPill()) {
      <div class="loading-pill no-print" role="status" aria-live="polite">
        <lucide-icon [img]="Loader2" [size]="14" class="spin" />
        <span>Loading data...</span>
      </div>
    }

    @if (status.isBannerVisible()) {
      <div
        class="wake-banner no-print"
        [class.is-error]="status.connectionIssue() && !status.isSlowWake()"
        role="status"
        aria-live="polite">
        <div class="wake-content">
          @if (status.isSlowWake() || pinging()) {
            <lucide-icon [img]="Loader2" [size]="16" class="spin" />
            <span>
              {{
                status.isRetrying()
                  ? 'Server is waking up — retrying connection automatically...'
                  : 'Waking up cloud API server (first request after idle can take 30–50s)...'
              }}
            </span>
          } @else if (status.connectionIssue()) {
            <lucide-icon [img]="WifiOff" [size]="16" />
            <span>API server is taking longer than expected to respond.</span>
            <button type="button" class="wake-btn" (click)="retryHealthCheck()">
              <lucide-icon [img]="RefreshCw" [size]="13" />
              <span>Wake &amp; Retry</span>
            </button>
            <button type="button" class="close-btn" (click)="status.dismissIssue()" aria-label="Dismiss banner">
              <lucide-icon [img]="X" [size]="14" />
            </button>
          }
        </div>
      </div>
    }
  `,
  styles: [`
    .global-progress {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: 3px;
      z-index: 2200;
      background: rgba(37, 99, 235, 0.14);
      overflow: hidden;
      pointer-events: none;
    }

    .global-progress-bar {
      width: 40%;
      height: 100%;
      background: linear-gradient(90deg, #2563eb, #0ea5e9, #3b82f6);
      border-radius: 999px;
      animation: global-progress-slide 1.15s ease-in-out infinite;
    }

    .loading-pill {
      position: fixed;
      top: 0.75rem;
      right: 1rem;
      z-index: 1550;
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.42rem 0.85rem;
      border-radius: 999px;
      background: #0f172a;
      color: #ffffff;
      font-size: 0.78rem;
      font-weight: 600;
      box-shadow: 0 8px 20px rgba(15, 23, 42, 0.22);
      pointer-events: none;
      animation: pill-fade-in 0.15s ease-out;
    }

    .wake-banner {
      position: fixed;
      bottom: 1rem;
      left: 50%;
      transform: translateX(-50%);
      z-index: 1500;
      width: min(calc(94 * var(--app-vw)), 620px);
      background: #1e3a8a;
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 12px;
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.25);
      padding: 0.7rem 0.95rem;
      font-size: 0.85rem;
      animation: wake-slide-up 0.2s ease-out;

      &.is-error {
        background: #991b1b;
      }
    }

    .wake-content {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      flex-wrap: wrap;

      span {
        flex: 1;
        min-width: 180px;
        line-height: 1.35;
      }
    }

    .wake-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.32rem 0.65rem;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.3);
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;

      &:hover {
        background: rgba(255, 255, 255, 0.24);
      }
    }

    .close-btn {
      background: transparent;
      border: none;
      color: rgba(255, 255, 255, 0.82);
      cursor: pointer;
      padding: 0.2rem;
      display: inline-flex;
      align-items: center;

      &:hover {
        color: #ffffff;
      }
    }

    .spin {
      animation: spin 1s linear infinite;
      flex-shrink: 0;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    @keyframes wake-slide-up {
      from { opacity: 0; transform: translate(-50%, 10px); }
      to { opacity: 1; transform: translate(-50%, 0); }
    }

    @keyframes global-progress-slide {
      0% { transform: translateX(-110%); }
      50% { transform: translateX(95%); }
      100% { transform: translateX(260%); }
    }

    @keyframes pill-fade-in {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }
  `]
})
export class ServerWakeBannerComponent {
  readonly status = inject(ServerStatusService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  readonly pinging = signal(false);

  readonly Loader2 = Loader2;
  readonly WifiOff = WifiOff;
  readonly RefreshCw = RefreshCw;
  readonly X = X;

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.status.setNavigating(true);
      } else if (
        event instanceof NavigationEnd ||
        event instanceof NavigationCancel ||
        event instanceof NavigationError
      ) {
        this.status.setNavigating(false);
      }
    });
  }

  retryHealthCheck(): void {
    if (this.pinging()) return;
    this.pinging.set(true);
    this.http.get(`${environment.apiUrl}/health`).subscribe({
      next: () => this.pinging.set(false),
      error: () => this.pinging.set(false)
    });
  }
}

