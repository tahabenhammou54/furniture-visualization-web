import { Routes } from '@angular/router';

export const authRoutes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./register/register.page').then((m) => m.RegisterPage),
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./forgot-password/forgot-password.page').then((m) => m.ForgotPasswordPage),
  },
  {
    path: 'confirm',
    loadComponent: () =>
      import('./confirm-email/confirm-email.page').then((m) => m.ConfirmEmailPage),
  },
  {
    path: 'google/success',
    loadComponent: () =>
      import('./google-success/google-success.page').then((m) => m.GoogleSuccessPage),
  },
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full',
  },
];
