import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, shareReplay, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import {
  AiChatResponse,
  AiInsights,
  AiParsedOrderResult,
  AiPosRecommendation,
  AuditLog,
  Branch,
  BranchStockItem,
  BulkProductImportItem,
  BulkProductImportResult,
  BusinessSettings,
  CashDrawerMovement,
  Category,
  CheckoutOrder,
  CounterRosterUser,
  Coupon,
  CurrentShiftSummary,
  Customer,
  DashboardAlert,
  DashboardSummary,
  DueReminderBatchResult,
  EmailInvoicePdfResult,
  Expense,
  ExpenseCategory,
  InvoiceDetail,
  InvoiceSummary,
  PaymentMethod,
  Product,
  ProductBatch,
  PurchaseBill,
  PurchaseOrder,
  PurchaseReturn,
  Quotation,
  RolePermissionConfig,
  RolePermissionMatrix,
  SalesReport,
  ShiftClose,
  StaffActivitySummary,
  StarterPack,
  StockTransaction,
  StockTransfer,
  SubscriptionPayment,
  SubscriptionPlan,
  Supplier,
  TenantSubscription,
  TenantUser,
  UserSeatUsage,
  ValidateCouponResult
} from '../models/api.models';

interface CacheEntry<T> {
  expiresAt: number;
  obs$: Observable<T>;
}

@Injectable({ providedIn: 'root' })
export class BillingApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly api = environment.apiUrl;
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private lastSessionKey = '';

  clearCache(): void {
    this.cache.clear();
  }

  private ensureSessionScope(): void {
    const u = this.auth.user();
    const key = `${u?.businessId ?? ''}:${u?.id ?? ''}`;
    if (key !== this.lastSessionKey) {
      this.cache.clear();
      this.lastSessionKey = key;
    }
  }

  private cachedGet<T>(key: string, fetcher: () => Observable<T>, ttlMs = 30_000): Observable<T> {
    this.ensureSessionScope();
    const now = Date.now();
    const existing = this.cache.get(key) as CacheEntry<T> | undefined;
    if (existing && existing.expiresAt > now) {
      return existing.obs$;
    }

    // Prune expired entries and enforce bounded LRU cap (50 entries)
    for (const [k, entry] of this.cache.entries()) {
      if (entry.expiresAt <= now) {
        this.cache.delete(k);
      }
    }
    while (this.cache.size >= 50) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey === undefined) break;
      this.cache.delete(oldestKey);
    }

    const obs$ = fetcher().pipe(
      shareReplay({ bufferSize: 1, refCount: false }),
      catchError((err) => {
        this.cache.delete(key);
        return throwError(() => err);
      })
    );

    this.cache.set(key, { expiresAt: now + ttlMs, obs$ });
    return obs$;
  }

  private invalidateOnSuccess<T>(obs$: Observable<T>, ...prefixes: string[]): Observable<T> {
    return obs$.pipe(
      tap(() => {
        for (const key of Array.from(this.cache.keys())) {
          if (prefixes.some((p) => key.startsWith(p))) {
            this.cache.delete(key);
          }
        }
      })
    );
  }

  getDashboard(branchId = ''): Observable<DashboardSummary> {
    let params = new HttpParams();
    if (branchId) params = params.set('branchId', branchId);
    return this.cachedGet(
      `dashboard:${branchId || 'all'}`,
      () => this.http.get<DashboardSummary>(`${this.api}/dashboard`, { params }),
      15_000
    );
  }

  getDashboardAlerts(branchId = ''): Observable<DashboardAlert[]> {
    let params = new HttpParams();
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<DashboardAlert[]>(`${this.api}/dashboard/alerts`, { params });
  }

  getBusinessSettings(): Observable<BusinessSettings> {
    return this.cachedGet('settings', () => this.http.get<BusinessSettings>(`${this.api}/business/settings`), 60_000);
  }

  updateBusinessSettings(payload: Omit<BusinessSettings, 'businessId' | 'nextInvoiceSequence' | 'currencyCode'>): Observable<BusinessSettings> {
    return this.invalidateOnSuccess(
      this.http.put<BusinessSettings>(`${this.api}/business/settings`, payload),
      'settings',
      'dashboard'
    );
  }

  // Categories
  getCategories(): Observable<Category[]> {
    return this.cachedGet('categories', () => this.http.get<Category[]>(`${this.api}/categories`), 60_000);
  }

  createCategory(payload: { name: string; description?: string; isActive: boolean }): Observable<Category> {
    return this.invalidateOnSuccess(
      this.http.post<Category>(`${this.api}/categories`, payload),
      'categories',
      'products'
    );
  }

  updateCategory(id: string, payload: { name: string; description?: string; isActive: boolean }): Observable<Category> {
    return this.invalidateOnSuccess(
      this.http.put<Category>(`${this.api}/categories/${id}`, payload),
      'categories',
      'products'
    );
  }

  // Products
  getProducts(search = '', categoryId = '', lowStockOnly = false, skip?: number, take?: number, branchId = ''): Observable<Product[]> {
    let params = new HttpParams();
    if (search) params = params.set('search', search);
    if (categoryId) params = params.set('categoryId', categoryId);
    if (lowStockOnly) params = params.set('lowStockOnly', 'true');
    if (skip !== undefined) params = params.set('skip', String(skip));
    if (take !== undefined) params = params.set('take', String(take));
    if (branchId) params = params.set('branchId', branchId);

    if (!search && !categoryId && !lowStockOnly && skip === undefined && take === undefined) {
      return this.cachedGet(`products:${branchId || 'all'}`, () => this.http.get<Product[]>(`${this.api}/products`, { params }), 30_000);
    }
    return this.http.get<Product[]>(`${this.api}/products`, { params });
  }

  createProduct(payload: Record<string, unknown>): Observable<Product> {
    return this.invalidateOnSuccess(
      this.http.post<Product>(`${this.api}/products`, payload),
      'products',
      'categories',
      'dashboard'
    );
  }

  updateProduct(id: string, payload: Record<string, unknown>): Observable<Product> {
    return this.invalidateOnSuccess(
      this.http.put<Product>(`${this.api}/products/${id}`, payload),
      'products',
      'categories',
      'dashboard'
    );
  }

  bulkImportProducts(items: BulkProductImportItem[]): Observable<BulkProductImportResult> {
    return this.invalidateOnSuccess(
      this.http.post<BulkProductImportResult>(`${this.api}/products/bulk-import`, items),
      'products',
      'categories',
      'dashboard'
    );
  }

  // Customers
  getCustomers(search = '', skip?: number, take?: number): Observable<Customer[]> {
    let params = new HttpParams();
    if (search) params = params.set('search', search);
    if (skip !== undefined) params = params.set('skip', String(skip));
    if (take !== undefined) params = params.set('take', String(take));

    if (!search && skip === undefined && take === undefined) {
      return this.cachedGet('customers:all', () => this.http.get<Customer[]>(`${this.api}/customers`, { params }), 30_000);
    }
    return this.http.get<Customer[]>(`${this.api}/customers`, { params });
  }

  createCustomer(payload: Record<string, unknown>): Observable<Customer> {
    return this.invalidateOnSuccess(
      this.http.post<Customer>(`${this.api}/customers`, payload),
      'customers',
      'dashboard'
    );
  }

  updateCustomer(id: string, payload: Record<string, unknown>): Observable<Customer> {
    return this.invalidateOnSuccess(
      this.http.put<Customer>(`${this.api}/customers/${id}`, payload),
      'customers',
      'dashboard'
    );
  }

  // Inventory
  getLowStock(branchId = ''): Observable<Product[]> {
    let params = new HttpParams();
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<Product[]>(`${this.api}/inventory/low-stock`, { params });
  }

  getStockTransactions(productId = '', branchId = ''): Observable<StockTransaction[]> {
    let params = new HttpParams();
    if (productId) params = params.set('productId', productId);
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<StockTransaction[]>(`${this.api}/inventory/transactions`, { params });
  }

  adjustStock(payload: { productId: string; transactionType: string; quantity: number; notes?: string; branchId?: string | null }): Observable<Product> {
    return this.invalidateOnSuccess(
      this.http.post<Product>(`${this.api}/inventory/adjust`, payload),
      'products',
      'dashboard'
    );
  }

  // Invoices
  getInvoices(search = '', fromDate = '', toDate = '', customerId = '', branchId = ''): Observable<InvoiceSummary[]> {
    let params = new HttpParams();
    if (search) params = params.set('search', search);
    if (fromDate) params = params.set('fromDate', fromDate);
    if (toDate) params = params.set('toDate', toDate);
    if (customerId) params = params.set('customerId', customerId);
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<InvoiceSummary[]>(`${this.api}/invoices`, { params });
  }

  getInvoice(id: string): Observable<InvoiceDetail> {
    return this.http.get<InvoiceDetail>(`${this.api}/invoices/${id}`);
  }

  createInvoice(
    payload: {
      customerId?: string | null;
      invoiceDiscountAmount: number;
      notes?: string;
      items: {
        productId?: string | null;
        quantity: number;
        discountAmount: number;
        customName?: string | null;
        unitPrice?: number | null;
        taxRate?: number | null;
      }[];
      payments: { paymentMethod: PaymentMethod; amount: number; referenceNumber?: string }[];
      redeemLoyaltyPoints?: number;
      managerPin?: string;
      branchId?: string | null;
      couponCode?: string | null;
    },
    idempotencyKey?: string
  ): Observable<InvoiceDetail> {
    const options = idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {};
    return this.invalidateOnSuccess(
      this.http.post<InvoiceDetail>(`${this.api}/invoices`, payload, options),
      'products',
      'customers',
      'dashboard'
    );
  }

  emailInvoicePdf(id: string, payload: { email?: string | null; message?: string | null }): Observable<EmailInvoicePdfResult> {
    return this.http.post<EmailInvoicePdfResult>(`${this.api}/invoices/${id}/email-pdf`, payload);
  }

  getPublicReceipt(token: string): Observable<InvoiceDetail> {
    return this.http.get<InvoiceDetail>(`${this.api}/public/receipt/${token}`);
  }

  getProductBatches(productId: string): Observable<ProductBatch[]> {
    return this.http.get<ProductBatch[]>(`${this.api}/products/${productId}/batches`);
  }

  cancelInvoice(id: string, reason: string): Observable<InvoiceDetail> {
    return this.invalidateOnSuccess(
      this.http.post<InvoiceDetail>(`${this.api}/invoices/${id}/cancel`, { reason }),
      'products',
      'customers',
      'dashboard'
    );
  }

  returnInvoiceItems(
    id: string,
    payload: { items: { invoiceItemId: string; quantity: number }[]; reason: string }
  ): Observable<InvoiceDetail> {
    return this.invalidateOnSuccess(
      this.http.post<InvoiceDetail>(`${this.api}/invoices/${id}/return`, payload),
      'products',
      'customers',
      'dashboard'
    );
  }

  downloadInvoicePdf(id: string): Observable<Blob> {
    return this.http.get(`${this.api}/invoices/${id}/pdf`, { responseType: 'blob' });
  }

  generateInvoiceIrn(id: string): Observable<InvoiceDetail> {
    return this.http.post<InvoiceDetail>(`${this.api}/invoices/${id}/generate-irn`, {});
  }

  attachInvoiceEWayBill(id: string, eWayBillNumber: string): Observable<InvoiceDetail> {
    return this.http.post<InvoiceDetail>(`${this.api}/invoices/${id}/eway-bill`, { eWayBillNumber });
  }

  // Reports & Backup
  getDailyReport(date: string, branchId = ''): Observable<SalesReport> {
    let params = new HttpParams().set('date', date);
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<SalesReport>(`${this.api}/reports/daily`, { params });
  }

  getMonthlyReport(year: number, month: number, branchId = ''): Observable<SalesReport> {
    let params = new HttpParams().set('year', year).set('month', month);
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<SalesReport>(`${this.api}/reports/monthly`, { params });
  }

  getRangeReport(fromDate: string, toDate: string, branchId = ''): Observable<SalesReport> {
    let params = new HttpParams().set('fromDate', fromDate).set('toDate', toDate);
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<SalesReport>(`${this.api}/reports/range`, { params });
  }

  downloadBackup(): Observable<Blob> {
    return this.http.get(`${this.api}/reports/backup`, { responseType: 'blob' });
  }

  private buildReportParams(date?: string, year?: number, month?: number, fromDate?: string, toDate?: string, branchId?: string): HttpParams {
    let params = new HttpParams();
    if (date) params = params.set('date', date);
    if (year) params = params.set('year', year);
    if (month) params = params.set('month', month);
    if (fromDate) params = params.set('fromDate', fromDate);
    if (toDate) params = params.set('toDate', toDate);
    if (branchId) params = params.set('branchId', branchId);
    return params;
  }

  exportSalesCsv(date?: string, year?: number, month?: number, fromDate?: string, toDate?: string, branchId?: string): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-csv`, { params: this.buildReportParams(date, year, month, fromDate, toDate, branchId), responseType: 'blob' });
  }

  exportGstSummaryCsv(date?: string, year?: number, month?: number, fromDate?: string, toDate?: string, branchId?: string): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-gst-csv`, { params: this.buildReportParams(date, year, month, fromDate, toDate, branchId), responseType: 'blob' });
  }

  exportB2BCsv(date?: string, year?: number, month?: number, fromDate?: string, toDate?: string, branchId?: string): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-b2b-csv`, { params: this.buildReportParams(date, year, month, fromDate, toDate, branchId), responseType: 'blob' });
  }

  exportPurchaseItcCsv(date?: string, year?: number, month?: number, fromDate?: string, toDate?: string, branchId?: string): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-purchase-itc-csv`, { params: this.buildReportParams(date, year, month, fromDate, toDate, branchId), responseType: 'blob' });
  }

  exportGstr1Json(date?: string, year?: number, month?: number, fromDate?: string, toDate?: string, branchId?: string): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-gstr1-json`, { params: this.buildReportParams(date, year, month, fromDate, toDate, branchId), responseType: 'blob' });
  }

  exportTallyXml(date?: string, year?: number, month?: number, fromDate?: string, toDate?: string, branchId?: string): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-tally-xml`, { params: this.buildReportParams(date, year, month, fromDate, toDate, branchId), responseType: 'blob' });
  }

  getAuditLogs(): Observable<AuditLog[]> {
    return this.http.get<AuditLog[]>(`${this.api}/reports/audit-logs`);
  }

  // Users
  getUsers(): Observable<TenantUser[]> {
    return this.http.get<TenantUser[]>(`${this.api}/users`);
  }

  getUserSeatUsage(): Observable<UserSeatUsage> {
    return this.http.get<UserSeatUsage>(`${this.api}/users/seat-usage`);
  }

  getCounterRoster(): Observable<CounterRosterUser[]> {
    return this.http.get<CounterRosterUser[]>(`${this.api}/users/counter-roster`);
  }

  getUserActivity(id: string): Observable<StaffActivitySummary> {
    return this.http.get<StaffActivitySummary>(`${this.api}/users/${id}/activity`);
  }

  createUser(payload: { fullName: string; email: string; phone: string; role: string; password: string; counterPin?: string; assignedBranchId?: string | null }): Observable<TenantUser> {
    return this.invalidateOnSuccess(this.http.post<TenantUser>(`${this.api}/users`, payload), 'roles');
  }

  updateUser(id: string, payload: { fullName: string; phone: string; role: string; counterPin?: string; assignedBranchId?: string | null }): Observable<TenantUser> {
    return this.invalidateOnSuccess(this.http.put<TenantUser>(`${this.api}/users/${id}`, payload), 'roles');
  }

  resetUserPassword(id: string, newPassword: string): Observable<TenantUser> {
    return this.http.post<TenantUser>(`${this.api}/users/${id}/reset-password`, { newPassword });
  }

  updateUserStatus(id: string, isActive: boolean): Observable<TenantUser> {
    return this.invalidateOnSuccess(this.http.patch<TenantUser>(`${this.api}/users/${id}/status`, { isActive }), 'roles');
  }

  getRolePermissions(): Observable<RolePermissionMatrix> {
    return this.cachedGet('roles', () => this.http.get<RolePermissionMatrix>(`${this.api}/users/roles/permissions`), 60_000);
  }

  createCustomRole(payload: { name: string; description?: string; permissions?: string[] }): Observable<RolePermissionConfig> {
    return this.invalidateOnSuccess(this.http.post<RolePermissionConfig>(`${this.api}/users/roles`, payload), 'roles');
  }

  updateCustomRole(roleName: string, payload: { name: string; description?: string; permissions?: string[] }): Observable<RolePermissionConfig> {
    return this.invalidateOnSuccess(
      this.http.put<RolePermissionConfig>(`${this.api}/users/roles/${encodeURIComponent(roleName)}`, payload),
      'roles'
    );
  }

  deleteCustomRole(roleName: string): Observable<void> {
    return this.invalidateOnSuccess(
      this.http.delete<void>(`${this.api}/users/roles/${encodeURIComponent(roleName)}`),
      'roles'
    );
  }

  updateRolePermissions(roleName: string, permissions: string[]): Observable<RolePermissionConfig> {
    return this.invalidateOnSuccess(
      this.http.put<RolePermissionConfig>(`${this.api}/users/roles/${encodeURIComponent(roleName)}/permissions`, { permissions }),
      'roles'
    );
  }

  resetRolePermissions(roleName: string): Observable<RolePermissionConfig> {
    return this.invalidateOnSuccess(
      this.http.delete<RolePermissionConfig>(`${this.api}/users/roles/${encodeURIComponent(roleName)}/permissions`),
      'roles'
    );
  }

  // Subscriptions
  getCurrentSubscription(): Observable<TenantSubscription> {
    return this.http.get<TenantSubscription>(`${this.api}/subscriptions/current`);
  }

  getAvailablePlans(): Observable<SubscriptionPlan[]> {
    return this.cachedGet('plans', () => this.http.get<SubscriptionPlan[]>(`${this.api}/subscriptions/plans`), 120_000);
  }

  changePlan(planCode: string): Observable<TenantSubscription> {
    return this.invalidateOnSuccess(
      this.http.post<TenantSubscription>(`${this.api}/subscriptions/change-plan`, { planCode }),
      'dashboard'
    );
  }

  // AI Copilot & Intelligence
  getAiInsights(): Observable<AiInsights> {
    return this.http.get<AiInsights>(`${this.api}/ai/insights`);
  }

  askAiAssistant(question: string): Observable<AiChatResponse> {
    return this.http.post<AiChatResponse>(`${this.api}/ai/ask`, { question });
  }

  getPosAiRecommendations(cartProductIds: string[]): Observable<AiPosRecommendation[]> {
    return this.http.post<AiPosRecommendation[]>(`${this.api}/ai/pos-recommendations`, { cartProductIds });
  }

  parseNaturalOrder(text: string): Observable<AiParsedOrderResult> {
    return this.http.post<AiParsedOrderResult>(`${this.api}/ai/parse-order`, { text });
  }

  getStarterPacks(): Observable<StarterPack[]> {
    return this.cachedGet('starter-packs', () => this.http.get<StarterPack[]>(`${this.api}/products/starter-packs`), 300_000);
  }

  applyStarterPack(packCode: string): Observable<BulkProductImportResult> {
    return this.invalidateOnSuccess(
      this.http.post<BulkProductImportResult>(`${this.api}/products/starter-pack`, { packCode }),
      'products',
      'categories',
      'dashboard'
    );
  }

  collectCustomerDue(
    customerId: string,
    payload: { amount: number; paymentMethod: PaymentMethod; referenceNumber?: string; invoiceId?: string }
  ): Observable<Customer> {
    return this.invalidateOnSuccess(
      this.http.post<Customer>(`${this.api}/customers/${customerId}/collect-payment`, payload),
      'customers',
      'dashboard'
    );
  }

  // Suppliers & Purchase Inward
  getSuppliers(search = ''): Observable<Supplier[]> {
    let params = new HttpParams();
    if (search) params = params.set('search', search);
    return this.http.get<Supplier[]>(`${this.api}/purchases/suppliers`, { params });
  }

  createSupplier(payload: { name: string; phone: string; email?: string; gstin?: string; address?: string; isActive?: boolean }): Observable<Supplier> {
    return this.http.post<Supplier>(`${this.api}/purchases/suppliers`, payload);
  }

  updateSupplier(id: string, payload: { name: string; phone: string; email?: string; gstin?: string; address?: string; isActive?: boolean }): Observable<Supplier> {
    return this.http.put<Supplier>(`${this.api}/purchases/suppliers/${id}`, payload);
  }

  getPurchaseBills(): Observable<PurchaseBill[]> {
    return this.http.get<PurchaseBill[]>(`${this.api}/purchases/bills`);
  }

  createPurchaseBill(payload: {
    supplierId: string;
    billNumber?: string;
    paidAmount: number;
    notes?: string;
    branchId?: string | null;
    items: { productId: string; quantity: number; unitCost: number; taxRate: number; batchNumber?: string; expiryDate?: string | null; purchaseInBulk?: boolean }[];
  }): Observable<PurchaseBill> {
    return this.invalidateOnSuccess(
      this.http.post<PurchaseBill>(`${this.api}/purchases/bills`, payload),
      'products',
      'dashboard'
    );
  }

  payPurchaseBill(id: string, amount: number): Observable<PurchaseBill> {
    return this.http.post<PurchaseBill>(`${this.api}/purchases/bills/${id}/pay`, { amount });
  }

  // Expenses
  getExpenses(fromDate = '', toDate = '', branchId = ''): Observable<Expense[]> {
    let params = new HttpParams();
    if (fromDate) params = params.set('fromDate', fromDate);
    if (toDate) params = params.set('toDate', toDate);
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<Expense[]>(`${this.api}/expenses`, { params });
  }

  createExpense(payload: {
    category: ExpenseCategory;
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    expenseDate?: string;
    notes?: string;
    branchId?: string | null;
  }): Observable<Expense> {
    return this.invalidateOnSuccess(this.http.post<Expense>(`${this.api}/expenses`, payload), 'dashboard');
  }

  deleteExpense(id: string): Observable<void> {
    return this.invalidateOnSuccess(this.http.delete<void>(`${this.api}/expenses/${id}`), 'dashboard');
  }

  // Quotations / Estimates
  getQuotations(): Observable<Quotation[]> {
    return this.http.get<Quotation[]>(`${this.api}/quotations`);
  }

  getQuotation(id: string): Observable<Quotation> {
    return this.http.get<Quotation>(`${this.api}/quotations/${id}`);
  }

  createQuotation(payload: {
    customerId?: string | null;
    validDays: number;
    discountAmount: number;
    notes?: string;
    items: { productId: string; quantity: number; discountAmount: number }[];
  }): Observable<Quotation> {
    return this.http.post<Quotation>(`${this.api}/quotations`, payload);
  }

  convertQuotationToInvoice(
    id: string,
    payments?: { paymentMethod: PaymentMethod; amount: number; referenceNumber?: string }[]
  ): Observable<InvoiceDetail> {
    return this.invalidateOnSuccess(
      this.http.post<InvoiceDetail>(`${this.api}/quotations/${id}/convert`, { payments: payments ?? [] }),
      'products',
      'customers',
      'dashboard'
    );
  }

  cancelQuotation(id: string): Observable<Quotation> {
    return this.http.post<Quotation>(`${this.api}/quotations/${id}/cancel`, {});
  }

  downloadQuotationPdf(id: string): Observable<Blob> {
    return this.http.get(`${this.api}/quotations/${id}/pdf`, { responseType: 'blob' });
  }

  // Shift Closing / Z-Report
  getCurrentShiftSummary(branchId = ''): Observable<CurrentShiftSummary> {
    let params = new HttpParams();
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<CurrentShiftSummary>(`${this.api}/shifts/current-summary`, { params });
  }

  closeShift(payload: { openingFloat: number; countedCash: number; notes?: string; branchId?: string | null }): Observable<ShiftClose> {
    return this.invalidateOnSuccess(this.http.post<ShiftClose>(`${this.api}/shifts/close`, payload), 'dashboard');
  }

  getShiftHistory(branchId = ''): Observable<ShiftClose[]> {
    let params = new HttpParams();
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<ShiftClose[]>(`${this.api}/shifts/history`, { params });
  }

  downloadShiftPdf(id: string): Observable<Blob> {
    return this.http.get(`${this.api}/shifts/${id}/pdf`, { responseType: 'blob' });
  }

  openShift(openingFloat: number, notes?: string, branchId?: string | null): Observable<CurrentShiftSummary> {
    return this.http.post<CurrentShiftSummary>(`${this.api}/shifts/open`, { openingFloat, notes, branchId });
  }

  recordCashMovement(movementType: 'CashIn' | 'CashDrop', amount: number, notes?: string, branchId?: string | null): Observable<CashDrawerMovement> {
    return this.http.post<CashDrawerMovement>(`${this.api}/shifts/cash-movement`, { movementType, amount, notes, branchId });
  }

  // Safe Delete & Automated Customer Reminders
  deleteCategory(id: string): Observable<void> {
    return this.invalidateOnSuccess(this.http.delete<void>(`${this.api}/categories/${id}`), 'categories', 'products');
  }

  deleteProduct(id: string): Observable<void> {
    return this.invalidateOnSuccess(this.http.delete<void>(`${this.api}/products/${id}`), 'products', 'categories', 'dashboard');
  }

  deleteCustomer(id: string): Observable<void> {
    return this.invalidateOnSuccess(this.http.delete<void>(`${this.api}/customers/${id}`), 'customers', 'dashboard');
  }

  sendDueReminders(): Observable<DueReminderBatchResult> {
    return this.http.post<DueReminderBatchResult>(`${this.api}/customers/send-due-reminders`, {});
  }

  deleteSupplier(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/purchases/suppliers/${id}`);
  }

  // Purchase Orders & Purchase Returns
  getPurchaseOrders(): Observable<PurchaseOrder[]> {
    return this.http.get<PurchaseOrder[]>(`${this.api}/purchases/orders`);
  }

  createPurchaseOrder(payload: {
    supplierId: string;
    expectedDate?: string | null;
    notes?: string;
    items: { productId: string; quantity: number; unitCost: number; taxRate: number }[];
  }): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(`${this.api}/purchases/orders`, payload);
  }

  receivePurchaseOrder(
    orderId: string,
    payload: { billNumber?: string; paidAmount?: number; notes?: string; branchId?: string | null } = {}
  ): Observable<PurchaseBill> {
    return this.invalidateOnSuccess(
      this.http.post<PurchaseBill>(`${this.api}/purchases/orders/${orderId}/receive`, payload),
      'products',
      'dashboard'
    );
  }

  cancelPurchaseOrder(orderId: string): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(`${this.api}/purchases/orders/${orderId}/cancel`, {});
  }

  getPurchaseReturns(): Observable<PurchaseReturn[]> {
    return this.http.get<PurchaseReturn[]>(`${this.api}/purchases/returns`);
  }

  returnPurchaseBill(
    billId: string,
    payload: { reason?: string; items: { purchaseBillItemId: string; quantity: number }[] }
  ): Observable<PurchaseReturn> {
    return this.invalidateOnSuccess(
      this.http.post<PurchaseReturn>(`${this.api}/purchases/bills/${billId}/return`, payload),
      'products',
      'dashboard'
    );
  }

  // Subscription Checkout & Payment History
  createSubscriptionCheckout(planCode: string): Observable<CheckoutOrder> {
    return this.http.post<CheckoutOrder>(`${this.api}/subscriptions/checkout`, { planCode });
  }

  verifySubscriptionPayment(payload: { orderId: string; paymentId?: string; signature?: string }): Observable<TenantSubscription> {
    return this.invalidateOnSuccess(
      this.http.post<TenantSubscription>(`${this.api}/subscriptions/verify-payment`, payload),
      'dashboard'
    );
  }

  getSubscriptionPayments(): Observable<SubscriptionPayment[]> {
    return this.http.get<SubscriptionPayment[]>(`${this.api}/subscriptions/payments`);
  }

  // Multi-Branch & Stock Transfers
  getBranches(): Observable<Branch[]> {
    return this.http.get<Branch[]>(`${this.api}/branches`);
  }

  createBranch(payload: { name: string; code: string; address?: string; phone?: string; isActive: boolean }): Observable<Branch> {
    return this.http.post<Branch>(`${this.api}/branches`, payload);
  }

  updateBranch(id: string, payload: { name: string; code: string; address?: string; phone?: string; isActive: boolean }): Observable<Branch> {
    return this.http.put<Branch>(`${this.api}/branches/${id}`, payload);
  }

  getBranchStock(branchId: string): Observable<BranchStockItem[]> {
    return this.http.get<BranchStockItem[]>(`${this.api}/branches/${branchId}/stock`);
  }

  getStockTransfers(branchId = ''): Observable<StockTransfer[]> {
    let params = new HttpParams();
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<StockTransfer[]>(`${this.api}/branches/transfers`, { params });
  }

  transferBranchStock(payload: {
    fromBranchId: string;
    toBranchId: string;
    notes?: string;
    twoStep?: boolean;
    items: { productId: string; quantity: number }[];
  }): Observable<StockTransfer> {
    return this.invalidateOnSuccess(
      this.http.post<StockTransfer>(`${this.api}/branches/transfer`, payload),
      'products',
      'dashboard'
    );
  }

  receiveBranchTransfer(id: string): Observable<StockTransfer> {
    return this.invalidateOnSuccess(
      this.http.post<StockTransfer>(`${this.api}/branches/transfers/${id}/receive`, {}),
      'products',
      'dashboard'
    );
  }

  cancelBranchTransfer(id: string): Observable<StockTransfer> {
    return this.invalidateOnSuccess(
      this.http.post<StockTransfer>(`${this.api}/branches/transfers/${id}/cancel`, {}),
      'products',
      'dashboard'
    );
  }

  downloadTransferChallanPdf(id: string): Observable<Blob> {
    return this.http.get(`${this.api}/branches/transfers/${id}/challan-pdf`, { responseType: 'blob' });
  }

  // Coupons & Promo Codes
  getCoupons(): Observable<Coupon[]> {
    return this.http.get<Coupon[]>(`${this.api}/coupons`);
  }

  createCoupon(payload: Record<string, unknown>): Observable<Coupon> {
    return this.http.post<Coupon>(`${this.api}/coupons`, payload);
  }

  updateCoupon(id: string, payload: Record<string, unknown>): Observable<Coupon> {
    return this.http.put<Coupon>(`${this.api}/coupons/${id}`, payload);
  }

  deleteCoupon(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/coupons/${id}`);
  }

  validateCoupon(code: string, orderAmount: number): Observable<ValidateCouponResult> {
    return this.http.post<ValidateCouponResult>(`${this.api}/coupons/validate`, { code, orderAmount });
  }
}

