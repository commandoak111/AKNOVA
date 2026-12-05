import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { Observable, firstValueFrom, of } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ConfirmDialogService } from '../services/confirm-dialog.service';
import { guestGuard, permissionGuard, tenantGuard, unsavedChangesGuard } from './auth.guards';

describe('Auth Guards', () => {
  let router: Router;
  let authSpy: jasmine.SpyObj<AuthService>;
  let confirmSpy: jasmine.SpyObj<ConfirmDialogService>;

  beforeEach(() => {
    authSpy = jasmine.createSpyObj<AuthService>('AuthService', [
      'isAuthenticated',
      'isSuperAdmin',
      'user',
      'hasPermission',
      'hasSessionHint',
      'restoreSession'
    ]);
    confirmSpy = jasmine.createSpyObj<ConfirmDialogService>('ConfirmDialogService', ['confirm']);

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authSpy },
        { provide: ConfirmDialogService, useValue: confirmSpy }
      ]
    });

    router = TestBed.inject(Router);
  });

  it('redirects unauthenticated tenant route with returnUrl query param', async () => {
    authSpy.isAuthenticated.and.returnValue(false);
    authSpy.hasSessionHint.and.returnValue(false);

    const guard$ = TestBed.runInInjectionContext(() =>
      tenantGuard({} as ActivatedRouteSnapshot, { url: '/app/invoices' } as RouterStateSnapshot)
    ) as Observable<boolean | UrlTree>;

    const result = await firstValueFrom(guard$);
    expect(router.serializeUrl(result as UrlTree)).toBe('/auth/login?returnUrl=%2Fapp%2Finvoices');
  });

  it('guestGuard redirects authenticated user away from login', () => {
    authSpy.isAuthenticated.and.returnValue(true);
    authSpy.isSuperAdmin.and.returnValue(false);

    const res = TestBed.runInInjectionContext(() =>
      guestGuard({} as ActivatedRouteSnapshot, { url: '/auth/login' } as RouterStateSnapshot)
    );
    expect(router.serializeUrl(res as UrlTree)).toBe('/app/dashboard');
  });

  it('permissionGuard enforces permission key', async () => {
    authSpy.isAuthenticated.and.returnValue(true);
    authSpy.hasPermission.and.callFake((k) => k === 'pos.view');

    const allow$ = TestBed.runInInjectionContext(() =>
      permissionGuard('pos.view')({} as ActivatedRouteSnapshot, { url: '/app/pos' } as RouterStateSnapshot)
    ) as Observable<boolean | UrlTree>;
    expect(await firstValueFrom(allow$)).toBeTrue();

    const deny$ = TestBed.runInInjectionContext(() =>
      permissionGuard('reports.view')({} as ActivatedRouteSnapshot, { url: '/app/reports' } as RouterStateSnapshot)
    ) as Observable<boolean | UrlTree>;
    expect(router.serializeUrl((await firstValueFrom(deny$)) as UrlTree)).toBe('/app/dashboard');
  });

  it('unsavedChangesGuard uses ConfirmDialogService when component is dirty', async () => {
    confirmSpy.confirm.and.returnValue(Promise.resolve(false));
    const res = await TestBed.runInInjectionContext(() =>
      unsavedChangesGuard(
        { hasUnsavedChanges: () => true },
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        {} as RouterStateSnapshot
      )
    );
    expect(confirmSpy.confirm).toHaveBeenCalled();
    expect(res).toBeFalse();
  });
});
