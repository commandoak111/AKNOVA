import { Component, inject } from '@angular/core';
import { LucideAngularModule, CheckCircle2, AlertCircle, Info, X } from 'lucide-angular';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    <div class="toast-stack no-print" aria-live="polite">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast" [class]="'toast toast-' + toast.type" role="status">
          <div class="toast-icon">
            @if (toast.type === 'success') {
              <lucide-icon [img]="CheckCircle2" [size]="18" />
            } @else if (toast.type === 'error') {
              <lucide-icon [img]="AlertCircle" [size]="18" />
            } @else {
              <lucide-icon [img]="Info" [size]="18" />
            }
          </div>
          <div class="toast-body">
            <div class="toast-title">{{ toast.title }}</div>
            @if (toast.message) {
              <div class="toast-msg">{{ toast.message }}</div>
            }
          </div>
          <button type="button" class="toast-close" (click)="toastService.dismiss(toast.id)" aria-label="Dismiss">
            <lucide-icon [img]="X" [size]="15" />
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    .toast-stack {
      position: fixed;
      top: 1.15rem;
      right: 1.25rem;
      z-index: 2200;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
      max-width: 390px;
      width: calc(100 * var(--app-vw) - 2.5rem);
      pointer-events: none;
    }

    @keyframes toastIn {
      from {
        opacity: 0;
        transform: translateY(-10px) scale(0.97);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .toast {
      pointer-events: auto;
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 0.85rem 0.95rem;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-left: 4px solid #1e3a8a;
      box-shadow: 0 14px 32px rgba(15, 23, 42, 0.14);
      animation: toastIn 0.18s ease-out;

      &-success {
        border-left-color: #059669;
        .toast-icon {
          background: #ecfdf5;
          color: #059669;
        }
      }

      &-error {
        border-left-color: #dc2626;
        .toast-icon {
          background: #fef2f2;
          color: #dc2626;
        }
      }

      &-info {
        border-left-color: #1e3a8a;
        .toast-icon {
          background: #eff6ff;
          color: #1e3a8a;
        }
      }
    }

    .toast-icon {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .toast-body {
      flex: 1;
      min-width: 0;
    }

    .toast-title {
      font-size: 0.9rem;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.3;
    }

    .toast-msg {
      font-size: 0.82rem;
      color: #475569;
      margin-top: 0.15rem;
      line-height: 1.4;
      word-break: break-word;
    }

    .toast-close {
      background: transparent;
      border: none;
      color: #64748b;
      cursor: pointer;
      padding: 0.25rem;
      border-radius: 6px;
      flex-shrink: 0;

      &:hover {
        background: #f1f5f9;
        color: #0f172a;
      }
    }
  `]
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);
  readonly CheckCircle2 = CheckCircle2;
  readonly AlertCircle = AlertCircle;
  readonly Info = Info;
  readonly X = X;
}
