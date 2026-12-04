import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, finalize, retry, switchMap, tap, throwError, timer } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { ServerStatusService } from '../services/server-status.service';

function isTransientColdStartError(err: unknown): boolean {
  return (
    err instanceof HttpErrorResponse &&
    (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504)
  );
}

export const jwtInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.token();

  if (token && req.url.includes('/api/')) {
    req = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` }
    });
  }

  return next(req);
};

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const toast = inject(ToastService);
  const serverStatus = inject(ServerStatusService);

  if (!req.url.includes('/api/')) {
    return next(req);
  }

  serverStatus.trackStart();
  const isIdempotent = req.method === 'GET' || req.method === 'HEAD';
  const base$ = next(req);
  const request$ = isIdempotent
    ? base$.pipe(
        retry({
          count: 2,
          delay: (err, retryIndex) => {
            if (!isTransientColdStartError(err)) {
              return throwError(() => err);
            }
            serverStatus.trackRetry();
            return timer(retryIndex * 2500);
          }
        })
      )
    : base$;

  return request$.pipe(
    tap(() => {
      serverStatus.trackSuccess();
      if (req.url.includes('/api/subscriptions/verify-payment') || req.url.includes('/api/subscriptions/change-plan')) {
        serverStatus.clearSubscriptionExpired();
      }
    }),
    catchError((err: HttpErrorResponse) => {
      const transient = isTransientColdStartError(err);
      serverStatus.trackFailure(transient);

      if (err.status === 402) {
        const msg = err.error?.detail || 'Your plan has expired. Please renew your subscription to continue editing.';
        serverStatus.markSubscriptionExpired(msg);
        toast.error('Subscription Expired', msg);
        return throwError(() => err);
      }

      if (
        err.status === 401 &&
        !req.url.includes('/auth/login') &&
        !req.url.includes('/auth/refresh') &&
        !req.url.includes('/auth/demo-login') &&
        !req.url.includes('/auth/reset-password') &&
        !req.url.includes('/auth/quick-switch') &&
        !req.url.includes('/auth/change-password')
      ) {
        return auth.refreshSession().pipe(
          switchMap((res) => {
            const retried = req.clone({ setHeaders: { Authorization: `Bearer ${res.accessToken}` } });
            return next(retried);
          }),
          catchError(() => {
            auth.logout(true);
            toast.error('Session expired', 'Please sign in again.');
            return throwError(() => err);
          })
        );
      }
      return throwError(() => err);
    }),
    finalize(() => serverStatus.trackFinalize())
  );
};

