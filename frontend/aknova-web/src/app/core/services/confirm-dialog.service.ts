import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  readonly pending = signal<PendingConfirm | null>(null);

  confirm(options: ConfirmOptions): Promise<boolean> {
    const existing = this.pending();
    if (existing) {
      existing.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      this.pending.set({
        confirmLabel: 'Confirm',
        cancelLabel: 'Cancel',
        danger: true,
        ...options,
        resolve
      });
    });
  }

  respond(confirmed: boolean): void {
    const current = this.pending();
    this.pending.set(null);
    current?.resolve(confirmed);
  }
}
