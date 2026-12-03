import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';
import { ServerWakeBannerComponent } from './shared/components/server-wake-banner/server-wake-banner.component';
import { ConfirmModalComponent } from './shared/components/confirm-modal/confirm-modal.component';
import { PwaInstallService } from './core/services/pwa-install.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ToastContainerComponent, ServerWakeBannerComponent, ConfirmModalComponent],
  template: `
    <router-outlet />
    <app-server-wake-banner />
    <app-confirm-modal />
    <app-toast-container />
  `
})
export class AppComponent {
  // Eagerly attach the beforeinstallprompt listener at bootstrap before lazy routes load.
  private readonly _pwa = inject(PwaInstallService);
}
