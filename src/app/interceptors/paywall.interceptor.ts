import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { DOCUMENT } from '@angular/common';
import { catchError, throwError } from 'rxjs';

export const paywallInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const doc = inject(DOCUMENT);

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      // 402 = out of generations: show the plans. Not for the checkout's own calls: reloading the
      // plans page there would wipe the message that says what went wrong with a payment.
      if (err.status === 402 && auth.token && !req.url.includes('/subscription/')) {
        doc.defaultView!.location.href = '/tabs/subscription';
      }
      return throwError(() => err);
    }),
  );
};
