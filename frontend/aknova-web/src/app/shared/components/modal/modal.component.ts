import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';

@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    @if (open) {
      <div class="modal-backdrop" (click)="onBackdropClick($event)" role="dialog" aria-modal="true">
        <div class="modal-card" [style.maxWidth]="maxWidth">
          <div class="modal-header no-print">
            <div class="modal-titles">
              <h3>{{ title }}</h3>
              @if (subtitle) {
                <p>{{ subtitle }}</p>
              }
            </div>
            <button type="button" class="modal-close" (click)="closed.emit()" aria-label="Close modal (Esc)">
              <lucide-icon [img]="X" [size]="18" />
            </button>
          </div>
          <div class="modal-body">
            <ng-content />
          </div>
          <div class="modal-footer no-print"><ng-content select="[modal-footer]" /></div>
        </div>
      </div>
    }
  `,
  styles: [`
    @keyframes modalIn {
      from {
        opacity: 0;
        transform: translateY(8px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 1800;
      background: rgba(15, 23, 42, 0.58);
      backdrop-filter: blur(3px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.25rem;
      overflow-y: auto;
      overscroll-behavior: contain;

      @media (max-width: 600px) {
        padding: 0.65rem;
      }
    }

    .modal-card {
      width: 100%;
      background: #ffffff;
      border-radius: 16px;
      border: 1px solid #cbd5e1;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.25);
      overflow: hidden;
      max-height: calc(90 * var(--app-vh));
      display: flex;
      flex-direction: column;
      animation: modalIn 0.16s ease-out;

      @media (max-width: 600px) {
        max-height: calc(94 * var(--app-vh));
        border-radius: 12px;
      }
    }

    .modal-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
      padding: 1.15rem 1.4rem;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      flex-shrink: 0;

      .modal-titles {
        min-width: 0;
      }

      h3 {
        margin: 0;
        font-size: 1.12rem;
        font-weight: 700;
        color: #0f172a;
      }

      p {
        margin: 0.2rem 0 0;
        font-size: 0.85rem;
        color: #475569;
      }
    }

    .modal-close {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 0.35rem;
      cursor: pointer;
      color: #475569;
      flex-shrink: 0;
      display: inline-flex;
      transition: background-color 0.15s ease, color 0.15s ease;

      &:hover {
        background: #f1f5f9;
        color: #0f172a;
        border-color: #94a3b8;
      }
    }

    .modal-body {
      padding: 1.4rem;
      overflow-y: auto;
      flex: 1 1 auto;
      overscroll-behavior: contain;

      @media (max-width: 600px) {
        padding: 1rem;
      }
    }

    .modal-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 0.65rem;
      padding: 0.9rem 1.4rem;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      flex-shrink: 0;

      @media (max-width: 600px) {
        padding: 0.75rem 1rem;
      }

      &:empty {
        display: none;
      }
    }
  `]
})
export class ModalComponent {
  @Input() open = false;
  @Input() title = '';
  @Input() subtitle = '';
  @Input() maxWidth = '540px';
  @Output() closed = new EventEmitter<void>();

  readonly X = X;

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.open) {
      this.closed.emit();
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }
}
