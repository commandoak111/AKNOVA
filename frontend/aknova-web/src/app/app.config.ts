import { APP_INITIALIZER, ApplicationConfig, Injectable, inject, provideZoneChangeDetection } from '@angular/core';
import { PreloadingStrategy, Route, provideRouter, withInMemoryScrolling, withPreloading } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Observable, firstValueFrom, of } from 'rxjs';
import { routes } from './app.routes';
import { jwtInterceptor, errorInterceptor } from './core/interceptors/auth.interceptors';
import { AuthService } from './core/services/auth.service';

@Injectable({ providedIn: 'root' })
export class AuthAwarePreloadingStrategy implements PreloadingStrategy {
  private readonly auth = inject(AuthService);

  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    if ((route.path === 'app' || route.data?.['preload'] === true) && this.auth.isAuthenticated()) {
      return load();
    }
    return of(null);
  }
}

function initializeAuthSession(auth: AuthService): () => Promise<boolean> {
  return () => firstValueFrom(auth.restoreSession());
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withPreloading(AuthAwarePreloadingStrategy),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' })
    ),
    provideHttpClient(withInterceptors([jwtInterceptor, errorInterceptor])),
    {
      provide: APP_INITIALIZER,
      useFactory: initializeAuthSession,
      deps: [AuthService],
      multi: true
    }
  ]
};
