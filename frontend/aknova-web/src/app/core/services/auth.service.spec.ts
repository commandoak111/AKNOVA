import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';
import { environment } from '../../../environments/environment';

function createJwtWithExp(expOffsetSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const exp = Math.floor(Date.now() / 1000) + expOffsetSeconds;
  const payload = btoa(JSON.stringify({ sub: 'u1', exp }));
  return `${header}.${payload}.sig`;
}

describe('AuthService', () => {
  let auth: AuthService;
  let httpMock: HttpTestingController;
  let routerSpy: jasmine.SpyObj<Router>;

  const sampleUser = {
    id: 'u1',
    businessId: 'biz1',
    businessName: 'Test Store',
    fullName: 'Owner',
    email: 'owner@test.in',
    phone: '9999999999',
    roles: ['BusinessOwner'],
    permissions: ['pos.view', 'pos.edit']
  };

  beforeEach(() => {
    localStorage.clear();
    routerSpy = jasmine.createSpyObj<Router>('Router', ['navigate']);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: routerSpy },
        {
          provide: ToastService,
          useValue: { success: jasmine.createSpy('success'), error: jasmine.createSpy('error') }
        }
      ]
    });

    auth = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('stores access token in memory only and uses withCredentials on login/refresh/logout', () => {
    const validToken = createJwtWithExp(600);
    auth.login('owner@test.in', 'Pass@1234').subscribe();

    const loginReq = httpMock.expectOne(`${environment.apiUrl}/auth/login`);
    expect(loginReq.request.withCredentials).toBeTrue();
    loginReq.flush({ accessToken: validToken, user: sampleUser, refreshToken: null });

    expect(auth.token()).toBe(validToken);
    expect(auth.isAuthenticated()).toBeTrue();
    expect(localStorage.getItem('aknova_access_token')).toBeNull();
    expect(localStorage.getItem('aknova_refresh_token')).toBeNull();
    expect(localStorage.getItem('aknova_has_session')).toBe('1');

    auth.logout(true);
    const logoutReq = httpMock.expectOne(`${environment.apiUrl}/auth/logout`);
    expect(logoutReq.request.withCredentials).toBeTrue();
    logoutReq.flush(null);

    expect(auth.token()).toBeNull();
    expect(auth.isAuthenticated()).toBeFalse();
    expect(localStorage.getItem('aknova_has_session')).toBeNull();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('detects expired JWT and restores session via HttpOnly refresh cookie', () => {
    const expiredToken = createJwtWithExp(-60);
    auth.login('owner@test.in', 'Pass@1234').subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/login`).flush({ accessToken: expiredToken, user: sampleUser });

    expect(auth.isTokenExpired()).toBeTrue();
    expect(auth.isAuthenticated()).toBeFalse();

    const freshToken = createJwtWithExp(1800);
    let restored = false;
    auth.restoreSession().subscribe((ok) => (restored = ok));

    const refreshReq = httpMock.expectOne(`${environment.apiUrl}/auth/refresh`);
    expect(refreshReq.request.withCredentials).toBeTrue();
    refreshReq.flush({ accessToken: freshToken, user: sampleUser });

    expect(restored).toBeTrue();
    expect(auth.isAuthenticated()).toBeTrue();
  });
});
