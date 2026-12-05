import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { errorInterceptor, jwtInterceptor } from './auth.interceptors';

describe('Auth Interceptors', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let authSpy: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    authSpy = jasmine.createSpyObj<AuthService>(
      'AuthService',
      ['token', 'refreshSession', 'logout', 'hasSessionHint'],
      {}
    );
    authSpy.token.and.returnValue('mem-jwt-token');
    authSpy.hasSessionHint.and.returnValue(true);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([jwtInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authSpy },
        {
          provide: ToastService,
          useValue: { error: jasmine.createSpy('error'), success: jasmine.createSpy('success') }
        }
      ]
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('attaches Bearer token only to environment.apiUrl requests, never external /api/ URLs', () => {
    http.get(`${environment.apiUrl}/products`).subscribe();
    const apiReq = httpMock.expectOne(`${environment.apiUrl}/products`);
    expect(apiReq.request.headers.get('Authorization')).toBe('Bearer mem-jwt-token');
    apiReq.flush([]);

    http.get('https://evil.example.com/api/steal').subscribe();
    const extReq = httpMock.expectOne('https://evil.example.com/api/steal');
    expect(extReq.request.headers.has('Authorization')).toBeFalse();
    extReq.flush({});
  });

  it('retries 401 via refreshSession and excludes /auth/logout from refresh loop', () => {
    authSpy.refreshSession.and.returnValue(
      of({
        accessToken: 'refreshed-token',
        user: { id: 'u1', businessId: 'b1', businessName: 'B', fullName: 'F', email: 'e', phone: '1', roles: ['Cashier'] }
      })
    );

    let result: unknown;
    http.get(`${environment.apiUrl}/invoices`).subscribe((res) => (result = res));

    const first = httpMock.expectOne(`${environment.apiUrl}/invoices`);
    first.flush({}, { status: 401, statusText: 'Unauthorized' });

    const retried = httpMock.expectOne(`${environment.apiUrl}/invoices`);
    expect(retried.request.headers.get('Authorization')).toBe('Bearer refreshed-token');
    retried.flush([{ id: 'inv-1' }]);
    expect(result).toEqual([{ id: 'inv-1' }]);

    http.post(`${environment.apiUrl}/auth/logout`, {}).subscribe({ error: () => {} });
    const logoutReq = httpMock.expectOne(`${environment.apiUrl}/auth/logout`);
    logoutReq.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(authSpy.refreshSession).toHaveBeenCalledTimes(1);
  });
});
