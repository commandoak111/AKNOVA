import { Routes } from '@angular/router';
import { AdminShellComponent } from './layout/admin-shell.component';
import { superAdminGuard } from '../../core/guards/auth.guards';

export const SUPER_ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminShellComponent,
    canActivate: [superAdminGuard],
    children: [
      { path: '', redirectTo: 'overview', pathMatch: 'full' },
      {
        path: 'overview',
        loadComponent: () => import('./pages/admin-overview.component').then((m) => m.AdminOverviewComponent),
        title: 'Platform Stats — AKNOVA Admin'
      },
      {
        path: 'businesses',
        loadComponent: () => import('./pages/admin-businesses.component').then((m) => m.AdminBusinessesComponent),
        title: 'Businesses — AKNOVA Admin'
      },
      {
        path: 'plans',
        loadComponent: () => import('./pages/admin-plans.component').then((m) => m.AdminPlansComponent),
        title: 'Plans & Subscriptions — AKNOVA Admin'
      },
      {
        path: 'enquiries',
        loadComponent: () => import('./pages/admin-enquiries.component').then((m) => m.AdminEnquiriesComponent),
        title: 'Enquiries — AKNOVA Admin'
      },
      {
        path: 'config',
        loadComponent: () => import('./pages/admin-config.component').then((m) => m.AdminConfigComponent),
        title: 'Site Configuration — AKNOVA Admin'
      }
    ]
  }
];

