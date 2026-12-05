export type UserRole =
  | 'SuperAdmin'
  | 'BusinessOwner'
  | 'Manager'
  | 'Cashier'
  | 'Accountant'
  | 'InventoryClerk'
  | (string & {});

export interface UserProfile {
  id: string;
  businessId: string | null;
  businessName: string | null;
  fullName: string;
  email: string;
  phone: string;
  roles: UserRole[];
  permissions?: string[];
  emailVerified?: boolean;
  assignedBranchId?: string | null;
  assignedBranchName?: string | null;
  disabledModules?: string[] | null;
}

export interface AuthResponse {
  accessToken: string;
  user: UserProfile;
  refreshToken?: string | null;
}

export interface RegisterBusinessPayload {
  businessName: string;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  password: string;
  isGstRegistered: boolean;
  gstin?: string;
  planCode?: string;
  starterPackCode?: string;
}

export interface StarterPack {
  code: string;
  name: string;
  industry: string;
  description: string;
  itemCount: number;
}

export interface BusinessSettings {
  businessId: string;
  businessDisplayName: string;
  address: string;
  phone: string;
  email: string;
  logoUrl?: string | null;
  isGstRegistered: boolean;
  isTaxInclusive: boolean;
  gstin?: string | null;
  taxLabel: string;
  defaultTaxRate: number;
  invoicePrefix: string;
  nextInvoiceSequence: number;
  invoiceFooterNote: string;
  currencyCode: string;
  timeZoneId: string;
  city: string;
  state: string;
  upiId?: string | null;
  enableLoyaltyPoints?: boolean;
  loyaltyEarnPer100?: number;
  loyaltyPointValue?: number;
  maxCashierDiscountPercent?: number;
  managerOverridePin?: string | null;
  hasManagerOverridePin?: boolean;
  autoDueRemindersEnabled?: boolean;
  enableAutoRoundOff?: boolean;
  monthlySalesTarget?: number | null;
  shopType?: string;
}

export interface Category {
  id: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  productCount: number;
}

export interface Product {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  sku?: string | null;
  barcode?: string | null;
  hsnSacCode?: string | null;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  taxRate: number;
  currentStock: number;
  reorderLevel: number;
  isActive: boolean;
  isLowStock: boolean;
  batchNumber?: string | null;
  expiryDate?: string | null;
  isExpiringSoon?: boolean;
  isExpired?: boolean;
  wholesalePrice?: number | null;
  wholesaleMinQty?: number | null;
  variantLabel?: string | null;
  bulkUnitName?: string | null;
  unitsPerBulk?: number | null;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  gstin?: string | null;
  isActive: boolean;
  invoiceCount: number;
  totalSpent: number;
  pendingDue: number;
  loyaltyPoints?: number;
}

export interface StockTransaction {
  id: string;
  productId: string;
  productName: string;
  transactionType: string;
  quantityDelta: number;
  stockAfter: number;
  referenceType?: string | null;
  notes?: string | null;
  createdByName: string;
  createdAt: string;
  branchId?: string | null;
  branchName?: string | null;
}

export type PaymentMethod = 'Cash' | 'UPI' | 'Card';
export type InvoiceStatus = 'Paid' | 'Cancelled' | 'PartiallyPaid' | 'Credit';

export interface InvoiceSummary {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  status: InvoiceStatus;
  customerName: string;
  customerPhone?: string | null;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  paymentMethodsSummary: string;
  paidAmount: number;
  dueAmount: number;
  customerId?: string | null;
  returnedAmount?: number;
  branchId?: string | null;
  branchName?: string | null;
  roundOffAmount?: number;
  couponDiscountAmount?: number;
  couponCode?: string | null;
}

export interface InvoiceItem {
  id: string;
  productId: string | null;
  productName: string;
  hsnSac?: string | null;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  returnedQuantity?: number;
}

export interface InvoicePayment {
  id: string;
  paymentMethod: PaymentMethod;
  amount: number;
  referenceNumber?: string | null;
  paidAt: string;
}

export interface InvoiceDetail {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  status: InvoiceStatus;
  isGstInvoice: boolean;
  businessName: string;
  businessAddress: string;
  businessPhone: string;
  businessEmail: string;
  businessLogoUrl?: string | null;
  businessGstin?: string | null;
  taxLabel: string;
  invoiceFooterNote: string;
  customerId?: string | null;
  customerName: string;
  customerPhone?: string | null;
  customerGstin?: string | null;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  notes?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  items: InvoiceItem[];
  payments: InvoicePayment[];
  paidAmount: number;
  dueAmount: number;
  businessUpiId?: string | null;
  returnedAmount?: number;
  publicToken?: string | null;
  isInterState?: boolean;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountAmount?: number;
  branchId?: string | null;
  branchName?: string | null;
  irn?: string | null;
  ackNumber?: string | null;
  signedQrPayload?: string | null;
  eWayBillNumber?: string | null;
  roundOffAmount?: number;
  couponCode?: string | null;
  couponDiscountAmount?: number;
}

export interface DashboardAlert {
  id: string;
  severity: 'danger' | 'warning' | 'info' | string;
  category: string;
  title: string;
  description: string;
  route: string;
  occurredAtUtc?: string | null;
}

export interface Coupon {
  id: string;
  code: string;
  title: string;
  discountType: 'Percent' | 'Flat' | string;
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount?: number | null;
  validFrom?: string | null;
  validUntil?: string | null;
  usageLimit?: number | null;
  usedCount: number;
  isActive: boolean;
  createdAt: string;
}

export interface ValidateCouponResult {
  isValid: boolean;
  code: string;
  title: string;
  discountAmount: number;
  message: string;
}

export interface EmailInvoicePdfResult {
  deliveredViaSmtp: boolean;
  recipientEmail: string;
  message: string;
}

export interface DashboardSummary {
  todaySales: number;
  todayInvoices: number;
  monthSales: number;
  monthInvoices: number;
  totalProducts: number;
  lowStockCount: number;
  totalCustomers: number;
  lowStockProducts: Product[];
  recentInvoices: InvoiceSummary[];
  totalPendingDues: number;
  pendingDueCustomers: number;
  expiringSoonCount?: number;
  expiringProducts?: Product[];
  monthlySalesTarget?: number | null;
  currentMonthExpenses?: number;
}

export interface TenantUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  hasCounterPin?: boolean;
  assignedBranchId?: string | null;
  assignedBranchName?: string | null;
}

export interface UserSeatUsage {
  activeUsers: number;
  maxUsers: number;
  planName: string;
}

export interface CounterRosterUser {
  id: string;
  fullName: string;
  role: UserRole;
}

export interface StaffActivitySummary {
  userId: string;
  fullName: string;
  role: UserRole;
  invoiceCount: number;
  totalSalesAmount: number;
  shiftCloseCount: number;
  recentInvoices: {
    id: string;
    invoiceNumber: string;
    invoiceDate: string;
    grandTotal: number;
    status: string;
  }[];
  recentShifts: {
    id: string;
    closedAt: string;
    expectedCash: number;
    countedCash: number;
    variance: number;
  }[];
}

export interface PermissionModule {
  key: string;
  label: string;
  description: string;
  viewPermission: string;
  editPermission: string;
}

export interface RolePermissionConfig {
  roleName: UserRole;
  isCustomized: boolean;
  permissions: string[];
  description?: string | null;
  isCustom?: boolean;
  assignedUserCount?: number;
}

export interface RolePermissionMatrix {
  modules: PermissionModule[];
  roles: RolePermissionConfig[];
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  monthlyPrice: number;
  maxUsers: number;
  maxProducts: number;
  features: string[];
  isActive: boolean;
  disabledModules?: string[];
}

export interface TenantSubscription {
  subscriptionId: string;
  planCode: string;
  planName: string;
  monthlyPrice: number;
  maxUsers: number;
  maxProducts: number;
  status: string;
  startDate: string;
  endDate: string;
  autoRenew: boolean;
  currentUsers: number;
  currentProducts: number;
  isExpired?: boolean;
}

export interface CheckoutOrder {
  orderId: string;
  planCode: string;
  planName: string;
  amount: number;
  currency: string;
  provider: string;
  gatewayKeyId?: string | null;
  requiresGatewayPayment: boolean;
}

export interface SubscriptionPayment {
  id: string;
  planCode: string;
  amount: number;
  currency: string;
  provider: string;
  providerOrderId: string;
  providerPaymentId?: string | null;
  status: string;
  createdAt: string;
  paidAt?: string | null;
}

export interface GstSlabBreakdown {
  taxRate: number;
  taxableValue: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount?: number;
}

export interface BranchSalesBreakdown {
  branchId?: string | null;
  branchName: string;
  invoiceCount: number;
  netRevenue: number;
  taxAmount: number;
  cashCollected: number;
  upiCollected: number;
  cardCollected: number;
}

export interface SalesReport {
  periodLabel: string;
  paidInvoiceCount: number;
  cancelledInvoiceCount: number;
  grossSales: number;
  totalDiscounts: number;
  totalTax: number;
  netRevenue: number;
  costOfGoodsSold: number;
  estimatedProfit: number;
  paymentBreakdown: { paymentMethod: string; amount: number; count: number }[];
  topProducts: { productId: string | null; productName: string; quantitySold: number; revenue: number }[];
  dailySeries: { date: string; invoiceCount: number; totalSales: number }[];
  taxBreakdown?: GstSlabBreakdown[];
  inputTaxCredit?: number;
  netGstPayable?: number;
  totalExpenses?: number;
  cashExpenses?: number;
  netProfitAfterExpenses?: number;
  cashierBreakdown?: { userId: string; staffName: string; invoiceCount: number; netRevenue: number }[];
  categoryBreakdown?: { categoryId: string; categoryName: string; quantitySold: number; revenue: number }[];
  creditAgeing?: { current0To30Days: number; days31To60: number; days61Plus: number; customersWithDue: number };
  branchBreakdown?: BranchSalesBreakdown[];
  expenseCategoryBreakdown?: { category: string; amount: number; count: number; sharePercent: number }[];
}

export interface AuditLog {
  id: string;
  action: string;
  entityName: string;
  entityId: string;
  oldValuesJson?: string | null;
  newValuesJson?: string | null;
  ipAddress?: string | null;
  performedByName?: string | null;
  createdAt: string;
}

export interface PlatformStats {
  totalBusinesses: number;
  activeBusinesses: number;
  activeSubscriptions: number;
  totalUsers: number;
  totalInvoices: number;
  platformBilledVolume: number;
  totalEnquiries: number;
  openEnquiries: number;
}

export interface AdminBusiness {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  isActive: boolean;
  planName?: string | null;
  subscriptionStatus?: string | null;
  userCount: number;
  invoiceCount: number;
  createdAt: string;
  planCode?: string | null;
  subscriptionEndDate?: string | null;
  productCount?: number;
  branchCount?: number;
  billedVolume?: number;
  maxUsersOverride?: number | null;
  maxProductsOverride?: number | null;
  disabledModules?: string[];
  adminNotes?: string | null;
}

export interface AdminFeatureModule {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  lockedByPlan?: boolean;
}

export interface AdminClientUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  isActive: boolean;
  emailVerified: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  assignedBranchId?: string | null;
  assignedBranchName?: string | null;
}

export interface AdminClientBranch {
  id: string;
  name: string;
  code: string;
  address?: string | null;
  phone?: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface AdminClientUsage {
  activeUsers: number;
  totalUsers: number;
  effectiveMaxUsers: number;
  activeProducts: number;
  effectiveMaxProducts: number;
  activeBranches: number;
  totalInvoices: number;
  billedVolume: number;
}

export interface AdminClientSubscriptionDetail {
  subscriptionId?: string | null;
  planCode: string;
  planName: string;
  monthlyPrice: number;
  status: string;
  startDate: string;
  endDate: string;
  autoRenew: boolean;
  planMaxUsers: number;
  planMaxProducts: number;
}

export interface AdminBusinessDetail {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  isActive: boolean;
  createdAt: string;
  maxUsersOverride?: number | null;
  maxProductsOverride?: number | null;
  adminNotes?: string | null;
  disabledModules: string[];
  modules: AdminFeatureModule[];
  usage: AdminClientUsage;
  subscription?: AdminClientSubscriptionDetail | null;
  settings?: BusinessSettings | null;
  users: AdminClientUser[];
  branches: AdminClientBranch[];
}

export interface AdminSubscription {
  id: string;
  businessId: string;
  businessName: string;
  planName: string;
  planCode: string;
  monthlyPrice: number;
  status: string;
  startDate: string;
  endDate: string;
  autoRenew?: boolean;
}

export interface AdminEnquiry {
  id: string;
  enquiryType: string;
  name: string;
  email: string;
  phone: string;
  companyName?: string | null;
  selectedPackage?: string | null;
  message: string;
  status: 'New' | 'InProgress' | 'Resolved';
  adminNotes?: string | null;
  createdAt: string;
}

export interface PlatformSettings {
  brandName: string;
  tagline: string;
  email: string;
  phone: string;
  whatsAppNumber: string;
  location: string;
  businessHours: string;
  announcementText: string;
}

export interface WebsitePackageConfig {
  id: string;
  code: string;
  name: string;
  price: number;
  pricePrefix?: string | null;
  tagline: string;
  audienceLabel: string;
  deliveryEstimate: string;
  features: string[];
  isPopular: boolean;
  displayOrder: number;
  isActive: boolean;
}

export interface PublicSiteConfig {
  brand: PlatformSettings;
  websitePackages: WebsitePackageConfig[];
  billingPlans: SubscriptionPlan[];
}

export interface BulkProductImportItem {
  name: string;
  categoryName?: string | null;
  sku?: string | null;
  barcode?: string | null;
  hsnSacCode?: string | null;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  taxRate: number;
  initialStock: number;
  reorderLevel: number;
  variantLabel?: string | null;
  wholesalePrice?: number | null;
  wholesaleMinQty?: number | null;
  bulkUnitName?: string | null;
  unitsPerBulk?: number | null;
}

export interface BulkImportRowError {
  rowNumber: number;
  name: string;
  reason: string;
}

export interface BulkProductImportResult {
  importedCount: number;
  categoriesCreated: number;
  skippedCount: number;
  errors: BulkImportRowError[];
}

export interface AiReorderPrediction {
  productId: string;
  productName: string;
  sku?: string | null;
  unit: string;
  currentStock: number;
  averageDailyUnits: number;
  estimatedDaysLeft?: number | null;
  suggestedOrderQty: number;
  estimatedRestockCost: number;
  urgency: 'Critical' | 'Soon' | 'Watch';
}

export interface AiSlowMovingItem {
  productId: string;
  productName: string;
  currentStock: number;
  unit: string;
  lockedCapital: number;
  daysSinceLastSale: number;
}

export interface AiAlert {
  severity: 'info' | 'warning' | 'danger';
  title: string;
  detail: string;
  actionRoute: string;
}

export interface AiInsights {
  projectedNext7DaysRevenue: number;
  previous7DaysRevenue: number;
  weekOverWeekChangePercent: number;
  trendDirection: 'Up' | 'Down' | 'Steady';
  peakSalesDayLabel?: string | null;
  averageBasketValue: number;
  reorderPredictions: AiReorderPrediction[];
  slowMovingItems: AiSlowMovingItem[];
  alerts: AiAlert[];
  executiveSummaryBullets: string[];
  llmEnhanced: boolean;
}

export interface AiChatResponse {
  answer: string;
  highlights: { label: string; value: string }[];
  suggestedFollowUps: string[];
  llmEnhanced: boolean;
}

export interface AiParsedOrderLine {
  productId: string;
  productName: string;
  sku?: string | null;
  unit: string;
  quantity: number;
  unitPrice: number;
  availableStock: number;
  confidence: number;
}

export interface AiParsedOrderResult {
  matchedItems: AiParsedOrderLine[];
  unmatchedLines: string[];
  llmEnhanced: boolean;
}

export interface AiPosRecommendation {
  productId: string;
  productName: string;
  sku?: string | null;
  unit: string;
  sellingPrice: number;
  currentStock: number;
  reason: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  isActive: boolean;
  billCount: number;
  totalPurchased: number;
  pendingPayable: number;
}

export interface PurchaseBillItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  batchNumber?: string | null;
  expiryDate?: string | null;
  returnedQuantity?: number;
}

export interface PurchaseBill {
  id: string;
  supplierId: string;
  supplierName: string;
  billNumber: string;
  billDate: string;
  status: InvoiceStatus;
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  notes?: string | null;
  items: PurchaseBillItem[];
  branchId?: string | null;
  branchName?: string | null;
}

export type ExpenseCategory = 'Rent' | 'Utilities' | 'Salary' | 'Transport' | 'Supplies' | 'Marketing' | 'Other';

export interface Expense {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  expenseDate: string;
  notes?: string | null;
  createdByName: string;
  branchId?: string | null;
  branchName?: string | null;
}

export interface QuotationItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
}

export interface Quotation {
  id: string;
  quotationNumber: string;
  quotationDate: string;
  validUntil: string;
  status: 'Open' | 'Converted' | 'Cancelled';
  customerId?: string | null;
  customerName: string;
  customerPhone?: string | null;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  notes?: string | null;
  convertedInvoiceId?: string | null;
  items: QuotationItem[];
}

export interface CurrentShiftSummary {
  periodStartUtc: string;
  cashSales: number;
  upiSales: number;
  cardSales: number;
  creditCollectedCash: number;
  cashRefunds: number;
  cashExpenses: number;
  netExpectedCashBeforeFloat: number;
  lastClosedAtUtc?: string | null;
  lastCountedCash?: number | null;
  cashIns?: number;
  cashDrops?: number;
  activeOpeningFloat?: number;
  hasOpenSession?: boolean;
  movements?: CashDrawerMovement[];
  branchId?: string | null;
  branchName?: string | null;
}

export interface CashDrawerMovement {
  id: string;
  movementType: 'OpenFloat' | 'CashIn' | 'CashDrop';
  amount: number;
  notes?: string | null;
  recordedByName: string;
  occurredAt: string;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  address?: string | null;
  phone?: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface BranchStockItem {
  productId: string;
  productName: string;
  sku?: string | null;
  unit: string;
  quantity: number;
}

export interface StockTransfer {
  id: string;
  transferNumber: string;
  fromBranchName: string;
  toBranchName: string;
  createdByName: string;
  transferDate: string;
  notes?: string | null;
  itemCount: number;
  totalQuantity: number;
  status?: string;
  receivedAt?: string | null;
  fromBranchId?: string | null;
  toBranchId?: string | null;
}

export interface PurchaseOrderItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
}

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  supplierName: string;
  orderNumber: string;
  orderDate: string;
  expectedDate?: string | null;
  status: string;
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  notes?: string | null;
  items: PurchaseOrderItem[];
}

export interface PurchaseReturn {
  id: string;
  purchaseBillId: string;
  billNumber: string;
  supplierName: string;
  returnNumber: string;
  returnDate: string;
  reason?: string | null;
  totalAmount: number;
}

export interface DueReminderBatchResult {
  totalCustomersWithDue: number;
  emailsSent: number;
  whatsAppOnlyCount: number;
}

export interface ShiftClose {
  id: string;
  openedAt: string;
  closedAt: string;
  closedByName: string;
  openingFloat: number;
  cashSales: number;
  upiSales: number;
  cardSales: number;
  creditCollectedCash: number;
  cashRefunds: number;
  cashExpenses: number;
  expectedCash: number;
  countedCash: number;
  variance: number;
  notes?: string | null;
  cashIns?: number;
  cashDrops?: number;
  branchId?: string | null;
  branchName?: string | null;
}

export interface ProductBatch {
  id: string;
  productId: string;
  batchNumber: string;
  expiryDate?: string | null;
  costPrice: number;
  remainingQuantity: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
}



