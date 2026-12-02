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
  Customer,
  DashboardSummary,
  InvoiceDetail,
  InvoiceSummary,
  PaymentMethod,
  Product,
  SalesReport,
  StarterPack,
  StockTransaction,
  SubscriptionPlan,
  TenantSubscription,
  TenantUser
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
  }): Observable<InvoiceDetail> {
    return this.http.post<InvoiceDetail>(`${this.api}/invoices`, payload);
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

  exportSalesCsv(date?: string, year?: number, month?: number): Observable<Blob> {
    let params = new HttpParams();
    if (date) params = params.set('date', date);
    if (year) params = params.set('year', year);
    if (month) params = params.set('month', month);
    return this.http.get(`${this.api}/reports/export-csv`, { params, responseType: 'blob' });
  }

  exportGstSummaryCsv(date?: string, year?: number, month?: number): Observable<Blob> {
    let params = new HttpParams();
    if (date) params = params.set('date', date);
    if (year) params = params.set('year', year);
    if (month) params = params.set('month', month);
    return this.http.get(`${this.api}/reports/export-gst-csv`, { params, responseType: 'blob' });
  }

  getAuditLogs(): Observable<AuditLog[]> {
    return this.http.get<AuditLog[]>(`${this.api}/reports/audit-logs`);
  }

  // Users
  getUsers(): Observable<TenantUser[]> {
    return this.http.get<TenantUser[]>(`${this.api}/users`);
  }

  createUser(payload: { fullName: string; email: string; phone: string; role: string; password: string }): Observable<TenantUser> {
    return this.http.post<TenantUser>(`${this.api}/users`, payload);
  }

  updateUserStatus(id: string, isActive: boolean): Observable<TenantUser> {
    return this.http.patch<TenantUser>(`${this.api}/users/${id}/status`, { isActive });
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
}

