import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { API_ROOT } from './app-base';
import { SessionService } from './session.service';

/** Adds the in-memory bearer token, sends cookies only to auth endpoints, retries once after a silent refresh. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const session = inject(SessionService);
  const router = inject(Router);
  if (!req.url.startsWith(API_ROOT + '/api/')) return next(req);

  // Requests that set or read the HttpOnly refresh cookie need credentials (cross-origin in development)
  const isAuth = req.url.includes('/api/v1/auth/') || req.url.includes('/api/v1/invites/otp/verify');
  const staff = req.url.includes('/api/v1/admin/') || req.url.includes('/api/v1/auth/admin/');
  const withToken = (r: HttpRequest<unknown>) => {
    const token = session.tokenFor(r.url);
    let out = r.clone({ withCredentials: isAuth });
    if (token) out = out.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
    return out;
  };

  return next(withToken(req)).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || (isAuth && !req.url.includes('/admin/me'))) return throwError(() => err);
      return session.refresh(staff ? 'staff' : 'applicant').pipe(
        switchMap(ok => {
          if (!ok) {
            router.navigate([staff ? '/admin/login' : '/session-expired']);
            return throwError(() => err);
          }
          return next(withToken(req));
        }),
      );
    }),
  );
};
