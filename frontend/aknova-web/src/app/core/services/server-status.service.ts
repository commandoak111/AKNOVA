import { Injectable, computed, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ServerStatusService {
  private readonly _activeRequests = signal(0);
  private readonly _isSlowWake = signal(false);
  private readonly _isRetrying = signal(false);
  private readonly _connectionIssue = signal(false);
  private readonly _recoveryTick = signal(0);

  private slowTimer: ReturnType<typeof setTimeout> | null = null;
  private hadIssueOrSlow = false;

  readonly isSlowWake = this._isSlowWake.asReadonly();
  readonly isRetrying = this._isRetrying.asReadonly();
  readonly connectionIssue = this._connectionIssue.asReadonly();
  readonly recoveryTick = this._recoveryTick.asReadonly();
  readonly isBannerVisible = computed(() => this._isSlowWake() || this._connectionIssue());

  trackStart(): void {
    this._activeRequests.update((n) => n + 1);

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
    }
  }

  dismissIssue(): void {
    this._connectionIssue.set(false);
  }

  private clearSlowTimer(): void {
    if (this.slowTimer) {
      clearTimeout(this.slowTimer);
      this.slowTimer = null;
    }
  }
}

