import { Injectable, inject, signal } from '@angular/core';
import { ToastService } from './toast.service';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Captures the browser's PWA install prompt from app bootstrap so the workspace
 * can trigger native installation on Chrome/Edge or guide the user otherwise.
 */
@Injectable({ providedIn: 'root' })
export class PwaInstallService {
  private readonly toast = inject(ToastService);
  private deferredPrompt: BeforeInstallPromptEvent | null = null;

  readonly canInstall = signal(false);
  readonly isStandalone = signal(false);

  constructor() {
    if (typeof window === 'undefined') return;

    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    this.isStandalone.set(Boolean(standalone));

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.deferredPrompt = event as BeforeInstallPromptEvent;
      this.canInstall.set(true);
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
      this.canInstall.set(false);
      this.isStandalone.set(true);
      this.toast.success('App Installed', 'AKNOVA POS is now installed on your device.');
    });
  }

  async promptInstall(): Promise<boolean> {
    if (!this.deferredPrompt) {
      this.toast.info(
        'Install via Browser Bar',
        'Click the Install icon in Chrome/Edge address bar (or menu -> Apps -> Install this site as an app).'
      );
      return false;
    }

    await this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;
    this.deferredPrompt = null;
    this.canInstall.set(false);
    return outcome === 'accepted';
  }
}
