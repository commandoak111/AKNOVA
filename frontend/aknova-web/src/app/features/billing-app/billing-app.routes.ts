import { Routes } from '@angular/router';
import { BillingShellComponent } from './layout/billing-shell.component';
import { roleGuard, tenantGuard } from '../../core/guards/auth.guards';

export const BILLING_APP_ROUTES: Routes = [
  {
    path: '',
    component: BillingShellComponent,
    canActivate: [tenantGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () => import('./pages/dashboard/dashboard.component').then((m) => m.DashboardComponent),
        title: 'Dashboard — AKNOVA Billing'
      },
      {
        path: 'pos',
        loadComponent: () => import('./pages/pos-billing/pos-billing.component').then((m) => m.PosBillingComponent),
        title: 'POS Billing — AKNOVA'
      },
      {
        path: 'invoices',
        loadComponent: () => import('./pages/invoices/invoices.component').then((m) => m.InvoicesComponent),
        title: 'Invoices — AKNOVA'
      },
      {
        path: 'products',
        loadComponent: () => import('./pages/products/products.component').then((m) => m.ProductsComponent),
        title: 'Products — AKNOVA'
      },
      {
        path: 'categories',
        canActivate: [roleGuard(['BusinessOwner', 'Manager'])],
        loadComponent: () => import('./pages/categories/categories.component').then((m) => m.CategoriesComponent),
        title: 'Categories — AKNOVA'
      },
      {
        path: 'inventory',
        canActivate: [roleGuard(['BusinessOwner', 'Manager'])],
        loadComponent: () => import('./pages/inventory/inventory.component').then((m) => m.InventoryComponent),
        title: 'Inventory — AKNOVA'
      },
      {
        path: 'customers',
        loadComponent: () => import('./pages/customers/customers.component').then((m) => m.CustomersComponent),
        title: 'Customers — AKNOVA'
      },
      {
        path: 'quotations',
        loadComponent: () => import('./pages/quotations/quotations.component').then((m) => m.QuotationsComponent),
        title: 'Quotations — AKNOVA'
      },
      {
        path: 'purchases',
        canActivate: [roleGuard(['BusinessOwner', 'Manager'])],
        loadComponent: () => import('./pages/purchases/purchases.component').then((m) => m.PurchasesComponent),
        title: 'Suppliers & Purchases — AKNOVA'
      },
      {
        path: 'expenses',
        canActivate: [roleGuard(['BusinessOwner', 'Manager'])],
        loadComponent: () => import('./pages/expenses/expenses.component').then((m) => m.ExpensesComponent),
        title: 'Expenses — AKNOVA'
      },
      {
        path: 'register',
        loadComponent: () => import('./pages/shifts/shifts.component').then((m) => m.ShiftsComponent),
        title: 'Cash Register & Shift Close — AKNOVA'
      },
      {
        path: 'reports',
        canActivate: [roleGuard(['BusinessOwner', 'Manager'])],
        loadComponent: () => import('./pages/reports/reports.component').then((m) => m.ReportsComponent),
        title: 'Sales Reports — AKNOVA'
      },
      {
        path: 'audit-logs',
        canActivate: [roleGuard(['BusinessOwner', 'Manager'])],
        loadComponent: () => import('./pages/audit-logs/audit-logs.component').then((m) => m.AuditLogsComponent),
        title: 'Audit Logs — AKNOVA'
      },
      {
        path: 'users',
        canActivate: [roleGuard(['BusinessOwner'])],
        loadComponent: () => import('./pages/users/users.component').then((m) => m.UsersComponent),
        title: 'Users & Roles — AKNOVA'
      },
      {
        path: 'subscription',
        canActivate: [roleGuard(['BusinessOwner', 'Manager'])],
        loadComponent: () => import('./pages/subscription/subscription.component').then((m) => m.SubscriptionComponent),
        title: 'Subscription — AKNOVA'
      },
      {
        path: 'settings',
        canActivate: [roleGuard(['BusinessOwner'])],
        loadComponent: () => import('./pages/settings/settings.component').then((m) => m.BusinessSettingsComponent),
        title: 'Business Settings — AKNOVA'
      }
    ]
  }
];

