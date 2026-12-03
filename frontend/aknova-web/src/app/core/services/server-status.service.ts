import { Injectable, computed, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ServerStatusService {
  private readonly _activeRequests = signal(0);
  private readonly _isNavigating = signal(false);
  private readonly _showBusyPill = signal(false);
  private readonly _isSlowWake = signal(false);
  private readonly _isRetrying = signal(false);
  private readonly _connectionIssue = signal(false);
  private readonly _recoveryTick = signal(0);
  private readonly _subscriptionExpiredDetail = signal<string | null>(null);

  private busyTimer: ReturnType<typeof setTimeout> | null = null;
  private slowTimer: ReturnType<typeof setTimeout> | null = null;
  private hadIssueOrSlow = false;

  readonly isLoading = computed(() => this._activeRequests() > 0 || this._isNavigating());
  readonly showLoadingPill = computed(() => this.isLoading() && this._showBusyPill() && !this.isBannerVisible());
  readonly isSlowWake = this._isSlowWake.asReadonly();
  readonly isRetrying = this._isRetrying.asReadonly();
  readonly connectionIssue = this._connectionIssue.asReadonly();
  readonly recoveryTick = this._recoveryTick.asReadonly();
  readonly subscriptionExpiredDetail = this._subscriptionExpiredDetail.asReadonly();
  readonly isBannerVisible = computed(() => this._isSlowWake() || this._connectionIssue());

  markSubscriptionExpired(detail: string): void {
    this._subscriptionExpiredDetail.set(detail);
  }

  clearSubscriptionExpired(): void {
    this._subscriptionExpiredDetail.set(null);
  }

  setNavigating(navigating: boolean): void {
    this._isNavigating.set(navigating);
    if (navigating) {
      this.scheduleBusyPill();
    } else if (this._activeRequests() === 0) {
      this.clearBusyTimer();
      this._showBusyPill.set(false);
    }
  }

  trackStart(): void {
    this._activeRequests.update((n) => n + 1);
    this.scheduleBusyPill();

    if (!this.slowTimer && !this._isSlowWake()) {
      this.slowTimer = setTimeout(() => {
        this.slowTimer = null;
        if (this._activeRequests() > 0) {
          this.hadIssueOrSlow = true;
          this._isSlowWake.set(true);
        }
      }, 2500);
    }
  }

  trackRetry(): void {
    this.hadIssueOrSlow = true;
    this._isSlowWake.set(true);
    this._isRetrying.set(true);
  }

  trackSuccess(): void {
    if (this.hadIssueOrSlow || this._connectionIssue()) {
      this._recoveryTick.update((n) => n + 1);
      this.hadIssueOrSlow = false;
    }
    this._connectionIssue.set(false);
    this._isRetrying.set(false);
    this._isSlowWake.set(false);
    this.clearSlowTimer();
  }

  trackFailure(isTransientNetworkError: boolean): void {
    if (isTransientNetworkError) {
      this.hadIssueOrSlow = true;
      this._connectionIssue.set(true);
    }
    this._isRetrying.set(false);
    this._isSlowWake.set(false);
    this.clearSlowTimer();
  }

  trackFinalize(): void {
    this._activeRequests.update((n) => Math.max(0, n - 1));
    if (this._activeRequests() === 0) {
      this.clearSlowTimer();
      this._isSlowWake.set(false);
      this._isRetrying.set(false);
      if (!this._isNavigating()) {
        this.clearBusyTimer();
        this._showBusyPill.set(false);
      }
    }
  }

  dismissIssue(): void {
    this._connectionIssue.set(false);
  }

  private scheduleBusyPill(): void {
    if (!this.busyTimer && !this._showBusyPill()) {
      this.busyTimer = setTimeout(() => {
        this.busyTimer = null;
        if (this.isLoading()) {
          this._showBusyPill.set(true);
        }
      }, 350);
    }
  }

  private clearBusyTimer(): void {
    if (this.busyTimer) {
      clearTimeout(this.busyTimer);
      this.busyTimer = null;
    }
  }

  private clearSlowTimer(): void {
    if (this.slowTimer) {
      clearTimeout(this.slowTimer);
      this.slowTimer = null;
    }
  }
}

