import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadChildren: () => import('./features/marketing/marketing.routes').then((m) => m.MARKETING_ROUTES)
  },
  {
    path: 'auth/login',
    loadComponent: () => import('./features/auth/login/login.component').then((m) => m.LoginComponent),
    title: 'Login — AKNOVA'
  },
  {
    path: 'auth/register',
    loadComponent: () =>
      import('./features/auth/register/register-business.component').then((m) => m.RegisterBusinessComponent),
    title: 'Register Business — AKNOVA'
  },
  {
    path: 'receipt/:token',
    loadComponent: () =>
      import('./features/public/digital-receipt/digital-receipt.component').then((m) => m.DigitalReceiptComponent),
    title: 'Digital Receipt — AKNOVA'
  },
  {
    path: 'shop/:slug',
    loadComponent: () =>
      import('./features/public/shop/shop.component').then((m) => m.ShopComponent),
    title: 'Online Store — AKNOVA'
  },
  {
    path: 'app',
    loadChildren: () => import('./features/billing-app/billing-app.routes').then((m) => m.BILLING_APP_ROUTES)
  },
  {
    path: 'admin',
    loadChildren: () => import('./features/super-admin/super-admin.routes').then((m) => m.SUPER_ADMIN_ROUTES)
  },
  {
    path: '**',
    redirectTo: ''
  }
];
