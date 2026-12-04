import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArrowLeftRight, KeyRound, LockKeyhole, LucideAngularModule } from 'lucide-angular';
import { CounterRosterUser } from '../../../core/models/api.models';
import { AuthService } from '../../../core/services/auth.service';
import { BillingApiService } from '../../../core/services/billing-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { extractApiError } from '../../../core/utils/api-error';
import { ModalComponent } from '../modal/modal.component';

@Component({
  selector: 'app-account-switch-modal',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, ModalComponent],
  template: `
    <app-modal
      [open]="open()"
      title="Counter Account & Security"
      subtitle="Fast counter handover via PIN, or manage your own password & counter PIN."
      maxWidth="460px"
      (closed)="closed.emit()">
      <div class="tab-bar">
        <button type="button" [class.active]="tab() === 'switch'" (click)="tab.set('switch')">
          <lucide-icon [img]="ArrowLeftRight" [size]="14" />
          <span>Switch Counter</span>
        </button>
        <button type="button" [class.active]="tab() === 'pin'" (click)="tab.set('pin')">
          <lucide-icon [img]="LockKeyhole" [size]="14" />
          <span>My Counter PIN</span>
        </button>
        <button type="button" [class.active]="tab() === 'password'" (click)="tab.set('password')">
          <lucide-icon [img]="KeyRound" [size]="14" />
          <span>Change Password</span>
        </button>
      </div>

      @if (tab() === 'switch') {
        <div class="box">
          @if (loadingRoster()) {
            <p class="hint">Loading active counter staff...</p>
          } @else if (roster().length === 0) {
            <p class="hint">No staff members have configured a Counter PIN yet. Set one in "My Counter PIN" or Users &amp; Roles.</p>
          } @else {
            <div class="form-group">
              <label>Select Staff Member</label>
              <select class="form-control" [ngModel]="selectedUserId()" (ngModelChange)="selectedUserId.set($event)">
                @for (u of roster(); track u.id) {
                  <option [value]="u.id">{{ u.fullName }} ({{ u.role }})</option>
                }
              </select>
            </div>
            <div class="form-group">
              <label>Counter PIN (4-6 digits)</label>
              <input
                type="password"
                maxlength="6"
                class="form-control"
                placeholder="Enter PIN"
                [ngModel]="switchPin()"
                (ngModelChange)="switchPin.set($event)"
                (keydown.enter)="submitSwitch()" />
            </div>
          }
        </div>
      } @else if (tab() === 'pin') {
        <div class="box">
          <div class="form-group">
            <label>Set or Update Your Counter PIN (4-6 digits)</label>
            <input
              type="password"
              maxlength="6"
              class="form-control"
              placeholder="e.g. 2580"
              [ngModel]="ownPin()"
              (ngModelChange)="ownPin.set($event)" />
          </div>
        </div>
      } @else {
        <div class="box">
          <div class="form-group">
            <label>Current Password</label>
            <input type="password" class="form-control" [ngModel]="currentPwd()" (ngModelChange)="currentPwd.set($event)" />
          </div>
          <div class="form-group">
            <label>New Password (min 8 characters)</label>
            <input type="password" class="form-control" [ngModel]="newPwd()" (ngModelChange)="newPwd.set($event)" />
          </div>
        </div>
      }
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="closed.emit()">Cancel</button>
        @if (tab() === 'switch') {
          @if (!loadingRoster() && roster().length > 0) {
            <button type="button" class="btn btn-primary" [disabled]="busy() || switchPin().length < 4" (click)="submitSwitch()">
              {{ busy() ? 'Switching...' : 'Switch Active Counter' }}
            </button>
          }
        } @else if (tab() === 'pin') {
          <button type="button" class="btn btn-primary" [disabled]="busy() || !isValidPin(ownPin())" (click)="saveOwnPin()">
            {{ busy() ? 'Saving...' : 'Save Counter PIN' }}
          </button>
        } @else {
          <button type="button" class="btn btn-primary" [disabled]="busy() || !currentPwd() || newPwd().length < 8" (click)="savePassword()">
            {{ busy() ? 'Updating...' : 'Update Password' }}
          </button>
        }
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .tab-bar { display: flex; gap: 0.4rem; margin-bottom: 1rem; flex-wrap: wrap;
      button { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.42rem 0.72rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-size: 0.8rem; font-weight: 600; color: #475569; cursor: pointer;
        &.active { background: #1e3a8a; border-color: #1e3a8a; color: #fff; }
      }
    }
    .box { display: flex; flex-direction: column; gap: 0.5rem; }
    .hint { color: #64748b; font-size: 0.86rem; margin: 0.25rem 0 0.5rem; }
  `]
})
export class AccountSwitchModalComponent {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly open = input.required<boolean>();
  readonly closed = output<void>();
  readonly switched = output<void>();

  readonly tab = signal<'switch' | 'pin' | 'password'>('switch');
  readonly roster = signal<CounterRosterUser[]>([]);
  readonly loadingRoster = signal(false);
  readonly selectedUserId = signal('');
  readonly switchPin = signal('');
  readonly ownPin = signal('');
  readonly currentPwd = signal('');
  readonly newPwd = signal('');
  readonly busy = signal(false);

  readonly ArrowLeftRight = ArrowLeftRight;
  readonly LockKeyhole = LockKeyhole;
  readonly KeyRound = KeyRound;

  constructor() {
    effect(() => {
      if (this.open()) {
        this.switchPin.set('');
        this.ownPin.set('');
        this.currentPwd.set('');
        this.newPwd.set('');
        this.loadRoster();
      }
    });
  }

  isValidPin(val: string): boolean {
    return /^\d{4,6}$/.test(val.trim());
  }

  private loadRoster(): void {
    this.loadingRoster.set(true);
    this.api.getCounterRoster().subscribe({
      next: (list) => {
        this.roster.set(list);
        if (list.length > 0 && !list.some((x) => x.id === this.selectedUserId())) {
          this.selectedUserId.set(list[0].id);
        }
        this.loadingRoster.set(false);
      },
      error: () => this.loadingRoster.set(false)
    });
  }

  submitSwitch(): void {
    if (!this.selectedUserId() || this.switchPin().length < 4 || this.busy()) return;
    this.busy.set(true);
    this.auth.quickSwitchCounter(this.selectedUserId(), this.switchPin().trim()).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.toast.success('Counter Switched', `Signed in as ${res.user.fullName} (${res.user.roles[0]})`);
        this.closed.emit();
        this.switched.emit();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error('Switch failed', extractApiError(err, 'Invalid Counter PIN.'));
      }
    });
  }

  saveOwnPin(): void {
    if (!this.isValidPin(this.ownPin()) || this.busy()) return;
    this.busy.set(true);
    this.auth.setOwnCounterPin(this.ownPin().trim()).subscribe({
      next: () => {
        this.busy.set(false);
        this.ownPin.set('');
        this.toast.success('Counter PIN saved');
        this.loadRoster();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error('Failed', extractApiError(err, 'Could not save Counter PIN.'));
      }
    });
  }

  savePassword(): void {
    if (!this.currentPwd() || this.newPwd().length < 8 || this.busy()) return;
    this.busy.set(true);
    this.auth.changeOwnPassword(this.currentPwd(), this.newPwd()).subscribe({
      next: () => {
        this.busy.set(false);
        this.currentPwd.set('');
        this.newPwd.set('');
        this.toast.success('Password updated', 'Your session remains active and older tokens were revoked.');
        this.closed.emit();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error('Update failed', extractApiError(err, 'Could not change password.'));
      }
    });
  }
}
