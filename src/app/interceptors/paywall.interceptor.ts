import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { DOCUMENT } from '@angular/common';
import { catchError, throwError } from 'rxjs';

export const paywallInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const doc = inject(DOCUMENT);
  const router = inject(Router);

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      // 402 = out of generations: show the plans. Not for the checkout's own calls: reloading the
      // plans page there would wipe the message that says what went wrong with a payment.
      if (err.status === 402 && auth.token && !req.url.includes('/subscription/')) {
        doc.defaultView!.location.href = '/tabs/subscription';
      }
      // 401 on a design while signed out: designs need an account (they spend the free daily credit).
      if (err.status === 401 && !auth.token && req.url.includes('/visualize/')) {
        router.navigate(['/auth/login'], { queryParams: { returnUrl: router.url.split('?')[0] } });
      }
      return throwError(() => err);
    }),
  );
};
