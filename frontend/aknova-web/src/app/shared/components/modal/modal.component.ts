import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';

let modalIdCounter = 0;

@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    @if (open) {
      <div
        class="modal-backdrop"
        (click)="onBackdropClick($event)"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId">
        <div #modalCard class="modal-card" [style.maxWidth]="maxWidth" tabindex="-1">
          <div class="modal-header no-print">
            <div class="modal-titles">
              <h3 [id]="titleId">{{ title }}</h3>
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
      outline: none;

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
export class ModalComponent implements OnChanges, OnDestroy {
  private static readonly openStack: ModalComponent[] = [];

  @Input() open = false;
  @Input() title = '';
  @Input() subtitle = '';
  @Input() maxWidth = '540px';
  @Output() closed = new EventEmitter<void>();

  @ViewChild('modalCard') modalCardRef?: ElementRef<HTMLElement>;

  readonly titleId = `aknova-modal-title-${++modalIdCounter}`;
  readonly X = X;

  private previouslyFocused: HTMLElement | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open']) {
      if (this.open) {
        this.registerOpen();
      } else {
        this.unregisterOpen();
      }
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (!this.open || ModalComponent.openStack[ModalComponent.openStack.length - 1] !== this) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.closed.emit();
      return;
    }

    if (event.key === 'Tab') {
      this.trapFocus(event);
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }

  ngOnDestroy(): void {
    this.unregisterOpen();
  }

  private registerOpen(): void {
    if (!ModalComponent.openStack.includes(this)) {
      this.previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      ModalComponent.openStack.push(this);
      document.body.style.overflow = 'hidden';
      setTimeout(() => this.focusFirstElement(), 0);
    }
  }

  private unregisterOpen(): void {
    const idx = ModalComponent.openStack.indexOf(this);
    if (idx !== -1) {
      ModalComponent.openStack.splice(idx, 1);
    }
    if (ModalComponent.openStack.length === 0) {
      document.body.style.overflow = '';
    }
    if (this.previouslyFocused && document.contains(this.previouslyFocused)) {
      this.previouslyFocused.focus();
      this.previouslyFocused = null;
    }
  }

  private focusFirstElement(): void {
    const card = this.modalCardRef?.nativeElement;
    if (!card) return;
    const focusables = this.getFocusableElements(card);
    if (focusables.length > 0) {
      focusables[0].focus();
    } else {
      card.focus();
    }
  }

  private trapFocus(event: KeyboardEvent): void {
    const card = this.modalCardRef?.nativeElement;
    if (!card) return;
    const focusables = this.getFocusableElements(card);
    if (focusables.length === 0) {
      event.preventDefault();
      card.focus();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey) {
      if (!active || active === first || !card.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (!active || active === last || !card.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  private getFocusableElements(container: HTMLElement): HTMLElement[] {
    const selector =
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
  }
}
