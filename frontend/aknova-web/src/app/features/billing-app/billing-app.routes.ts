import { Routes } from '@angular/router';
import { BillingShellComponent } from './layout/billing-shell.component';
import { featureGuard, permissionGuard, tenantGuard, unsavedChangesGuard } from '../../core/guards/auth.guards';

export const BILLING_APP_ROUTES: Routes = [
  {
    path: '',
    component: BillingShellComponent,
    canActivate: [tenantGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        data: { preload: true },
        loadComponent: () => import('./pages/dashboard/dashboard.component').then((m) => m.DashboardComponent),
        title: 'Dashboard — AKNOVA Billing'
      },
      {
        path: 'pos',
        data: { preload: true },
        canActivate: [permissionGuard('pos.view')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./pages/pos-billing/pos-billing.component').then((m) => m.PosBillingComponent),
        title: 'POS Billing — AKNOVA'
      },
      {
        path: 'invoices',
        data: { preload: true },
        canActivate: [permissionGuard('invoices.view')],
        loadComponent: () => import('./pages/invoices/invoices.component').then((m) => m.InvoicesComponent),
        title: 'Invoices — AKNOVA'
      },
      {
        path: 'products',
        data: { preload: true },
        canActivate: [permissionGuard('products.view')],
        loadComponent: () => import('./pages/products/products.component').then((m) => m.ProductsComponent),
        title: 'Products — AKNOVA'
      },
      {
        path: 'categories',
        canActivate: [permissionGuard('products.view')],
        loadComponent: () => import('./pages/categories/categories.component').then((m) => m.CategoriesComponent),
        title: 'Categories — AKNOVA'
      },
      {
        path: 'inventory',
        canActivate: [permissionGuard('inventory.view')],
        loadComponent: () => import('./pages/inventory/inventory.component').then((m) => m.InventoryComponent),
        title: 'Inventory — AKNOVA'
      },
      {
        path: 'branches',
        canActivate: [permissionGuard('inventory.view'), featureGuard('branches')],
        loadComponent: () => import('./pages/branches/branches.component').then((m) => m.BranchesComponent),
        title: 'Branches & Transfers — AKNOVA'
      },
      {
        path: 'customers',
        data: { preload: true },
        canActivate: [permissionGuard('customers.view')],
        loadComponent: () => import('./pages/customers/customers.component').then((m) => m.CustomersComponent),
        title: 'Customers — AKNOVA'
      },
      {
        path: 'quotations',
        canActivate: [permissionGuard('pos.view')],
        loadComponent: () => import('./pages/quotations/quotations.component').then((m) => m.QuotationsComponent),
        title: 'Quotations — AKNOVA'
      },
      {
        path: 'coupons',
        canActivate: [permissionGuard('pos.view')],
        loadComponent: () => import('./pages/coupons/coupons.component').then((m) => m.CouponsComponent),
        title: 'Coupons & Promo Codes — AKNOVA'
      },
      {
        path: 'purchases',
        canActivate: [permissionGuard('purchases.view')],
        loadComponent: () => import('./pages/purchases/purchases.component').then((m) => m.PurchasesComponent),
        title: 'Suppliers & Purchases — AKNOVA'
      },
      {
        path: 'expenses',
        canActivate: [permissionGuard('expenses.view')],
        loadComponent: () => import('./pages/expenses/expenses.component').then((m) => m.ExpensesComponent),
        title: 'Expenses — AKNOVA'
      },
      {
        path: 'register',
        canActivate: [permissionGuard('register.view')],
        loadComponent: () => import('./pages/shifts/shifts.component').then((m) => m.ShiftsComponent),
        title: 'Cash Register & Shift Close — AKNOVA'
      },
      {
        path: 'reports',
        data: { preload: true },
        canActivate: [permissionGuard('reports.view')],
        loadComponent: () => import('./pages/reports/reports.component').then((m) => m.ReportsComponent),
        title: 'Sales Reports — AKNOVA'
      },
      {
        path: 'audit-logs',
        canActivate: [permissionGuard('reports.view')],
        loadComponent: () => import('./pages/audit-logs/audit-logs.component').then((m) => m.AuditLogsComponent),
        title: 'Audit Logs — AKNOVA'
      },
      {
        path: 'users',
        canActivate: [permissionGuard('users.view')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./pages/users/users.component').then((m) => m.UsersComponent),
        title: 'Users & Roles — AKNOVA'
      },
      {
        path: 'subscription',
        canActivate: [permissionGuard('settings.view')],
        loadComponent: () => import('./pages/subscription/subscription.component').then((m) => m.SubscriptionComponent),
        title: 'Subscription — AKNOVA'
      },
      {
        path: 'settings',
        canActivate: [permissionGuard('settings.view')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./pages/settings/settings.component').then((m) => m.BusinessSettingsComponent),
        title: 'Business Settings — AKNOVA'
      }
    ]
  }
];

