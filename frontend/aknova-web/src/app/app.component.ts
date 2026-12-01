import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';
import { ServerWakeBannerComponent } from './shared/components/server-wake-banner/server-wake-banner.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ToastContainerComponent, ServerWakeBannerComponent],
  template: `
    <router-outlet />
    <app-server-wake-banner />
    <app-toast-container />
  `
})
export class AppComponent {}
