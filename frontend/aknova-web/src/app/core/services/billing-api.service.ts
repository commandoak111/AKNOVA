import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AiChatResponse,
  AiInsights,
  AiParsedOrderResult,
  AiPosRecommendation,
  AuditLog,
  BulkProductImportItem,
  BulkProductImportResult,
  BusinessSettings,
  Category,
  CounterRosterUser,
  CurrentShiftSummary,
  Customer,
  DashboardSummary,
  Expense,
  ExpenseCategory,
  InvoiceDetail,
  InvoiceSummary,
  PaymentMethod,
  Product,
  ProductBatch,
  PurchaseBill,
  Quotation,
  RolePermissionConfig,
  RolePermissionMatrix,
  SalesReport,
  ShiftClose,
  StaffActivitySummary,
  StarterPack,
  StockTransaction,
  SubscriptionPlan,
  Supplier,
  TenantSubscription,
  TenantUser,
  UserSeatUsage
} from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class BillingApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  getDashboard(): Observable<DashboardSummary> {
    return this.http.get<DashboardSummary>(`${this.api}/dashboard`);
  }

  getBusinessSettings(): Observable<BusinessSettings> {
    return this.http.get<BusinessSettings>(`${this.api}/business/settings`);
  }

  updateBusinessSettings(payload: Omit<BusinessSettings, 'businessId' | 'nextInvoiceSequence' | 'currencyCode'>): Observable<BusinessSettings> {
    return this.http.put<BusinessSettings>(`${this.api}/business/settings`, payload);
  }

  // Categories
  getCategories(): Observable<Category[]> {
    return this.http.get<Category[]>(`${this.api}/categories`);
  }

  createCategory(payload: { name: string; description?: string; isActive: boolean }): Observable<Category> {
    return this.http.post<Category>(`${this.api}/categories`, payload);
  }

  updateCategory(id: string, payload: { name: string; description?: string; isActive: boolean }): Observable<Category> {
    return this.http.put<Category>(`${this.api}/categories/${id}`, payload);
  }

  // Products
  getProducts(search = '', categoryId = '', lowStockOnly = false): Observable<Product[]> {
    let params = new HttpParams();
    if (search) params = params.set('search', search);
    if (categoryId) params = params.set('categoryId', categoryId);
    if (lowStockOnly) params = params.set('lowStockOnly', 'true');
    return this.http.get<Product[]>(`${this.api}/products`, { params });
  }

  createProduct(payload: Record<string, unknown>): Observable<Product> {
    return this.http.post<Product>(`${this.api}/products`, payload);
  }

  updateProduct(id: string, payload: Record<string, unknown>): Observable<Product> {
    return this.http.put<Product>(`${this.api}/products/${id}`, payload);
  }

  bulkImportProducts(items: BulkProductImportItem[]): Observable<BulkProductImportResult> {
    return this.http.post<BulkProductImportResult>(`${this.api}/products/bulk-import`, items);
  }

  // Customers
  getCustomers(search = ''): Observable<Customer[]> {
    let params = new HttpParams();
    if (search) params = params.set('search', search);
    return this.http.get<Customer[]>(`${this.api}/customers`, { params });
  }

  createCustomer(payload: Record<string, unknown>): Observable<Customer> {
    return this.http.post<Customer>(`${this.api}/customers`, payload);
  }

  updateCustomer(id: string, payload: Record<string, unknown>): Observable<Customer> {
    return this.http.put<Customer>(`${this.api}/customers/${id}`, payload);
  }

  // Inventory
  getLowStock(): Observable<Product[]> {
    return this.http.get<Product[]>(`${this.api}/inventory/low-stock`);
  }

  getStockTransactions(productId = ''): Observable<StockTransaction[]> {
    let params = new HttpParams();
    if (productId) params = params.set('productId', productId);
    return this.http.get<StockTransaction[]>(`${this.api}/inventory/transactions`, { params });
  }

  adjustStock(payload: { productId: string; transactionType: string; quantity: number; notes?: string }): Observable<Product> {
    return this.http.post<Product>(`${this.api}/inventory/adjust`, payload);
  }

  // Invoices
  getInvoices(search = '', fromDate = '', toDate = '', customerId = ''): Observable<InvoiceSummary[]> {
    let params = new HttpParams();
    if (search) params = params.set('search', search);
    if (fromDate) params = params.set('fromDate', fromDate);
    if (toDate) params = params.set('toDate', toDate);
    if (customerId) params = params.set('customerId', customerId);
    return this.http.get<InvoiceSummary[]>(`${this.api}/invoices`, { params });
  }

  getInvoice(id: string): Observable<InvoiceDetail> {
    return this.http.get<InvoiceDetail>(`${this.api}/invoices/${id}`);
  }

  createInvoice(payload: {
    customerId?: string | null;
    invoiceDiscountAmount: number;
    notes?: string;
    items: { productId: string; quantity: number; discountAmount: number }[];
    payments: { paymentMethod: PaymentMethod; amount: number; referenceNumber?: string }[];
    redeemLoyaltyPoints?: number;
    managerPin?: string;
  }): Observable<InvoiceDetail> {
    return this.http.post<InvoiceDetail>(`${this.api}/invoices`, payload);
  }

  getPublicReceipt(token: string): Observable<InvoiceDetail> {
    return this.http.get<InvoiceDetail>(`${this.api}/public/receipt/${token}`);
  }

  getProductBatches(productId: string): Observable<ProductBatch[]> {
    return this.http.get<ProductBatch[]>(`${this.api}/products/${productId}/batches`);
  }

  cancelInvoice(id: string, reason: string): Observable<InvoiceDetail> {
    return this.http.post<InvoiceDetail>(`${this.api}/invoices/${id}/cancel`, { reason });
  }

  returnInvoiceItems(
    id: string,
    payload: { items: { invoiceItemId: string; quantity: number }[]; reason: string }
  ): Observable<InvoiceDetail> {
    return this.http.post<InvoiceDetail>(`${this.api}/invoices/${id}/return`, payload);
  }

  downloadInvoicePdf(id: string): Observable<Blob> {
    return this.http.get(`${this.api}/invoices/${id}/pdf`, { responseType: 'blob' });
  }

  // Reports & Backup
  getDailyReport(date: string): Observable<SalesReport> {
    return this.http.get<SalesReport>(`${this.api}/reports/daily`, { params: new HttpParams().set('date', date) });
  }

  getMonthlyReport(year: number, month: number): Observable<SalesReport> {
    return this.http.get<SalesReport>(`${this.api}/reports/monthly`, {
      params: new HttpParams().set('year', year).set('month', month)
    });
  }

  downloadBackup(): Observable<Blob> {
    return this.http.get(`${this.api}/reports/backup`, { responseType: 'blob' });
  }

  private buildReportParams(date?: string, year?: number, month?: number): HttpParams {
    let params = new HttpParams();
    if (date) params = params.set('date', date);
    if (year) params = params.set('year', year);
    if (month) params = params.set('month', month);
    return params;
  }

  exportSalesCsv(date?: string, year?: number, month?: number): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-csv`, { params: this.buildReportParams(date, year, month), responseType: 'blob' });
  }

  exportGstSummaryCsv(date?: string, year?: number, month?: number): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-gst-csv`, { params: this.buildReportParams(date, year, month), responseType: 'blob' });
  }

  exportB2BCsv(date?: string, year?: number, month?: number): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-b2b-csv`, { params: this.buildReportParams(date, year, month), responseType: 'blob' });
  }

  exportPurchaseItcCsv(date?: string, year?: number, month?: number): Observable<Blob> {
    return this.http.get(`${this.api}/reports/export-purchase-itc-csv`, { params: this.buildReportParams(date, year, month), responseType: 'blob' });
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

  createUser(payload: { fullName: string; email: string; phone: string; role: string; password: string; counterPin?: string }): Observable<TenantUser> {
    return this.http.post<TenantUser>(`${this.api}/users`, payload);
  }

  updateUser(id: string, payload: { fullName: string; phone: string; role: string; counterPin?: string }): Observable<TenantUser> {
    return this.http.put<TenantUser>(`${this.api}/users/${id}`, payload);
  }

  resetUserPassword(id: string, newPassword: string): Observable<TenantUser> {
    return this.http.post<TenantUser>(`${this.api}/users/${id}/reset-password`, { newPassword });
  }

  updateUserStatus(id: string, isActive: boolean): Observable<TenantUser> {
    return this.http.patch<TenantUser>(`${this.api}/users/${id}/status`, { isActive });
  }

  getRolePermissions(): Observable<RolePermissionMatrix> {
    return this.http.get<RolePermissionMatrix>(`${this.api}/users/roles/permissions`);
  }

  createCustomRole(payload: { name: string; description?: string; permissions?: string[] }): Observable<RolePermissionConfig> {
    return this.http.post<RolePermissionConfig>(`${this.api}/users/roles`, payload);
  }

  updateCustomRole(roleName: string, payload: { name: string; description?: string; permissions?: string[] }): Observable<RolePermissionConfig> {
    return this.http.put<RolePermissionConfig>(`${this.api}/users/roles/${encodeURIComponent(roleName)}`, payload);
  }

  deleteCustomRole(roleName: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/users/roles/${encodeURIComponent(roleName)}`);
  }

  updateRolePermissions(roleName: string, permissions: string[]): Observable<RolePermissionConfig> {
    return this.http.put<RolePermissionConfig>(`${this.api}/users/roles/${encodeURIComponent(roleName)}/permissions`, { permissions });
  }

  resetRolePermissions(roleName: string): Observable<RolePermissionConfig> {
    return this.http.delete<RolePermissionConfig>(`${this.api}/users/roles/${encodeURIComponent(roleName)}/permissions`);
  }

  // Subscriptions
  getCurrentSubscription(): Observable<TenantSubscription> {
    return this.http.get<TenantSubscription>(`${this.api}/subscriptions/current`);
  }

  getAvailablePlans(): Observable<SubscriptionPlan[]> {
    return this.http.get<SubscriptionPlan[]>(`${this.api}/subscriptions/plans`);
  }

  changePlan(planCode: string): Observable<TenantSubscription> {
    return this.http.post<TenantSubscription>(`${this.api}/subscriptions/change-plan`, { planCode });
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
    return this.http.get<StarterPack[]>(`${this.api}/products/starter-packs`);
  }

  applyStarterPack(packCode: string): Observable<BulkProductImportResult> {
    return this.http.post<BulkProductImportResult>(`${this.api}/products/starter-pack`, { packCode });
  }

  collectCustomerDue(
    customerId: string,
    payload: { amount: number; paymentMethod: PaymentMethod; referenceNumber?: string; invoiceId?: string }
  ): Observable<Customer> {
    return this.http.post<Customer>(`${this.api}/customers/${customerId}/collect-payment`, payload);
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
    items: { productId: string; quantity: number; unitCost: number; taxRate: number; batchNumber?: string; expiryDate?: string | null }[];
  }): Observable<PurchaseBill> {
    return this.http.post<PurchaseBill>(`${this.api}/purchases/bills`, payload);
  }

  payPurchaseBill(id: string, amount: number): Observable<PurchaseBill> {
    return this.http.post<PurchaseBill>(`${this.api}/purchases/bills/${id}/pay`, { amount });
  }

  // Expenses
  getExpenses(fromDate = '', toDate = ''): Observable<Expense[]> {
    let params = new HttpParams();
    if (fromDate) params = params.set('fromDate', fromDate);
    if (toDate) params = params.set('toDate', toDate);
    return this.http.get<Expense[]>(`${this.api}/expenses`, { params });
  }

  createExpense(payload: {
    category: ExpenseCategory;
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    expenseDate?: string;
    notes?: string;
  }): Observable<Expense> {
    return this.http.post<Expense>(`${this.api}/expenses`, payload);
  }

  deleteExpense(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/expenses/${id}`);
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
    return this.http.post<InvoiceDetail>(`${this.api}/quotations/${id}/convert`, { payments: payments ?? [] });
  }

  cancelQuotation(id: string): Observable<Quotation> {
    return this.http.post<Quotation>(`${this.api}/quotations/${id}/cancel`, {});
  }

  downloadQuotationPdf(id: string): Observable<Blob> {
    return this.http.get(`${this.api}/quotations/${id}/pdf`, { responseType: 'blob' });
  }

  // Shift Closing / Z-Report
  getCurrentShiftSummary(): Observable<CurrentShiftSummary> {
    return this.http.get<CurrentShiftSummary>(`${this.api}/shifts/current-summary`);
  }

  closeShift(payload: { openingFloat: number; countedCash: number; notes?: string }): Observable<ShiftClose> {
    return this.http.post<ShiftClose>(`${this.api}/shifts/close`, payload);
  }

  getShiftHistory(): Observable<ShiftClose[]> {
    return this.http.get<ShiftClose[]>(`${this.api}/shifts/history`);
  }

  downloadShiftPdf(id: string): Observable<Blob> {
    return this.http.get(`${this.api}/shifts/${id}/pdf`, { responseType: 'blob' });
  }
}

