import { Component, inject } from '@angular/core';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ModalComponent } from '../modal/modal.component';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [ModalComponent],
  template: `
    <app-modal
      [open]="!!confirm.pending()"
      [title]="confirm.pending()?.title || 'Confirm Action'"
      maxWidth="420px"
      (closed)="confirm.respond(false)">
      @if (confirm.pending(); as p) {
        <div class="confirm-body">
          <p>{{ p.message }}</p>
        </div>
      }
      <ng-container modal-footer>
        @if (confirm.pending(); as p) {
          <button type="button" class="btn btn-outline" (click)="confirm.respond(false)">
            {{ p.cancelLabel || 'Cancel' }}
          </button>
          <button
            type="button"
            class="btn"
            [class.btn-danger]="p.danger !== false"
            [class.btn-primary]="p.danger === false"
            (click)="confirm.respond(true)">
            {{ p.confirmLabel || 'Confirm' }}
          </button>
        }
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .confirm-body { display: flex; flex-direction: column; gap: 1.1rem; p { margin: 0; color: #334155; font-size: 0.94rem; line-height: 1.5; } }
    .confirm-actions { display: flex; justify-content: flex-end; gap: 0.65rem; }
  `]
})
export class ConfirmModalComponent {
  readonly confirm = inject(ConfirmDialogService);
}
