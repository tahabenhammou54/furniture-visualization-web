import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { catchError, throwError } from 'rxjs';

export const paywallInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      // 402 = the free try is used, or the plan's credits: show the plans, and why. Not for the checkout's own calls: reloading the
      // plans page there would wipe the message that says what went wrong with a payment.
      if (err.status === 402 && auth.token && !req.url.includes('/subscription/')) {
        auth.openPlans(err.error?.code);
        auth.refreshUser();
      }
      // A free try waits for a confirmed email address: ask for the code, over the page as it is.
      if (err.status === 403 && err.error?.code === 'EMAIL_NOT_VERIFIED') auth.verifyOpen.set(true);
      // 401 on a design while signed out: free tries belong to an account.
      if (err.status === 401 && !auth.token && req.url.includes('/visualize/')) {
        router.navigate(['/auth/login'], { queryParams: { returnUrl: router.url.split('?')[0] } });
      }
      return throwError(() => err);
    }),
  );
};
