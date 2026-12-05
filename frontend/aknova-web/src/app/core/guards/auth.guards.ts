import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router, UrlTree } from '@angular/router';
import { Observable, map, of } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ConfirmDialogService } from '../services/confirm-dialog.service';
import { UserRole } from '../models/api.models';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => {
  if (component && typeof component.hasUnsavedChanges === 'function' && component.hasUnsavedChanges()) {
    const confirmDialog = inject(ConfirmDialogService);
    return confirmDialog.confirm({
      title: 'Unsaved Changes',
      message: 'You have unsaved changes on this page. Leave without saving?',
      confirmLabel: 'Leave Page',
      cancelLabel: 'Stay',
      danger: true
    });
  }
  return true;
};

function ensureSessionOrRedirect(router: Router, auth: AuthService, returnUrl: string): Observable<true | UrlTree> {
  if (auth.isAuthenticated()) {
    return of(true);
  }
  const loginTree = router.createUrlTree(['/auth/login'], { queryParams: { returnUrl } });
  if (!auth.hasSessionHint()) {
    return of(loginTree);
  }
  return auth.restoreSession().pipe(map((ok) => (ok ? true : loginTree)));
}

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAuthenticated()) {
    return router.createUrlTree([auth.isSuperAdmin() ? '/admin' : '/app/dashboard']);
  }
  return true;
};

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return ensureSessionOrRedirect(router, auth, state.url);
};

export const tenantGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return ensureSessionOrRedirect(router, auth, state.url).pipe(
    map((res) => {
      if (res !== true) return res;
      if (auth.isSuperAdmin()) return router.createUrlTree(['/admin']);
      if (auth.user()?.businessId) return true;
      return router.createUrlTree(['/auth/login']);
    })
  );
};

export const superAdminGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return ensureSessionOrRedirect(router, auth, state.url).pipe(
    map((res) => {
      if (res !== true) return res;
      return auth.isSuperAdmin() ? true : router.createUrlTree(['/app']);
    })
  );
};

export function roleGuard(allowed: UserRole[]): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return ensureSessionOrRedirect(router, auth, state.url).pipe(
      map((res) => {
        if (res !== true) return res;
        return auth.hasAnyRole(allowed) ? true : router.createUrlTree(['/app/dashboard']);
      })
    );
  };
}

export function permissionGuard(permissionKey: string): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return ensureSessionOrRedirect(router, auth, state.url).pipe(
      map((res) => {
        if (res !== true) return res;
        return auth.hasPermission(permissionKey) ? true : router.createUrlTree(['/app/dashboard']);
      })
    );
  };
}

export function featureGuard(moduleKey: string): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return ensureSessionOrRedirect(router, auth, state.url).pipe(
      map((res) => {
        if (res !== true) return res;
        return auth.hasFeature(moduleKey) ? true : router.createUrlTree(['/app/dashboard']);
      })
    );
  };
}
