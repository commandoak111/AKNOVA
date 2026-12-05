using Aknova.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;

namespace Aknova.Application.Common;

public interface ITenantContext
{
    Guid? BusinessId { get; }
    Guid? UserId { get; }
    string? Email { get; }
    string? IpAddress { get; }
    IReadOnlyCollection<string> Roles { get; }
    bool IsSuperAdmin { get; }
    bool IsAuthenticated { get; }
    Guid RequireBusinessId();
    Guid RequireUserId();
}

public interface IAppDbContext
{
    DbSet<Business> Businesses { get; }
    DbSet<BusinessSettings> BusinessSettings { get; }
    DbSet<User> Users { get; }
    DbSet<Role> Roles { get; }
    DbSet<UserRole> UserRoles { get; }
    DbSet<SubscriptionPlan> SubscriptionPlans { get; }
    DbSet<Subscription> Subscriptions { get; }
    DbSet<Category> Categories { get; }
    DbSet<Product> Products { get; }
    DbSet<Customer> Customers { get; }
    DbSet<Invoice> Invoices { get; }
    DbSet<InvoiceItem> InvoiceItems { get; }
    DbSet<Payment> Payments { get; }
    DbSet<StockTransaction> StockTransactions { get; }
    DbSet<Supplier> Suppliers { get; }
    DbSet<PurchaseBill> PurchaseBills { get; }
    DbSet<PurchaseBillItem> PurchaseBillItems { get; }
    DbSet<Expense> Expenses { get; }
    DbSet<Quotation> Quotations { get; }
    DbSet<QuotationItem> QuotationItems { get; }
    DbSet<ShiftClose> ShiftCloses { get; }
    DbSet<ProductBatch> ProductBatches { get; }
    DbSet<TenantRolePermission> TenantRolePermissions { get; }
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<Enquiry> Enquiries { get; }
    DbSet<PlatformSettings> PlatformSettings { get; }
    DbSet<WebsitePackage> WebsitePackages { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<SubscriptionPayment> SubscriptionPayments { get; }
    DbSet<Branch> Branches { get; }
    DbSet<BranchProductStock> BranchProductStocks { get; }
    DbSet<StockTransfer> StockTransfers { get; }
    DbSet<StockTransferItem> StockTransferItems { get; }
    DbSet<PurchaseOrder> PurchaseOrders { get; }
    DbSet<PurchaseOrderItem> PurchaseOrderItems { get; }
    DbSet<PurchaseReturn> PurchaseReturns { get; }
    DbSet<PurchaseReturnItem> PurchaseReturnItems { get; }
    DbSet<CashDrawerMovement> CashDrawerMovements { get; }
    DbSet<Coupon> Coupons { get; }

    DatabaseFacade Database { get; }
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}

public interface IJwtTokenService
{
    string GenerateToken(User user, IEnumerable<string> roles);
}

public interface IPasswordService
{
    string HashPassword(User user, string password);
    bool VerifyPassword(User user, string passwordHash, string providedPassword);
}

public interface IAuditService
{
    Task LogAsync(
        string action,
        string entityName,
        string entityId,
        object? oldValues = null,
        object? newValues = null,
        Guid? businessIdOverride = null,
        CancellationToken cancellationToken = default);
}

public record InvoicePdfLineItem(
    string ProductName,
    string? HsnSac,
    decimal Quantity,
    string Unit,
    decimal UnitPrice,
    decimal DiscountAmount,
    decimal TaxRate,
    decimal TaxAmount,
    decimal LineTotal);

public record InvoicePdfPayment(string Method, decimal Amount, string? ReferenceNumber);

public record InvoicePdfData(
    string BusinessName,
    string Address,
    string Phone,
    string Email,
    string? LogoUrl,
    bool IsGstRegistered,
    string? Gstin,
    string TaxLabel,
    string InvoiceFooterNote,
    string InvoiceNumber,
    DateTime InvoiceDate,
    string Status,
    string CustomerName,
    string? CustomerPhone,
    string? CustomerGstin,
    decimal Subtotal,
    decimal DiscountAmount,
    decimal TaxAmount,
    decimal GrandTotal,
    IReadOnlyList<InvoicePdfLineItem> Items,
    IReadOnlyList<InvoicePdfPayment> Payments,
    decimal PaidAmount = 0m,
    decimal DueAmount = 0m,
    decimal ReturnedAmount = 0m,
    bool IsInterState = false,
    decimal RoundOffAmount = 0m,
    decimal CouponDiscountAmount = 0m,
    string? CouponCode = null);

public record QuotationPdfData(
    string BusinessName,
    string Address,
    string Phone,
    string Email,
    bool IsGstRegistered,
    string? Gstin,
    string TaxLabel,
    string InvoiceFooterNote,
    string QuotationNumber,
    DateTime QuotationDate,
    DateOnly ValidUntil,
    string Status,
    string CustomerName,
    string? CustomerPhone,
    decimal Subtotal,
    decimal DiscountAmount,
    decimal TaxAmount,
    decimal GrandTotal,
    string? Notes,
    IReadOnlyList<InvoicePdfLineItem> Items);

public record ShiftClosePdfData(
    string BusinessName,
    string Address,
    string Phone,
    DateTime OpenedAt,
    DateTime ClosedAt,
    string ClosedByName,
    decimal OpeningFloat,
    decimal CashSales,
    decimal UpiSales,
    decimal CardSales,
    decimal CreditCollectedCash,
    decimal CashRefunds,
    decimal CashExpenses,
    decimal ExpectedCash,
    decimal CountedCash,
    decimal Variance,
    string? Notes);

public interface IInvoicePdfService
{
    byte[] GenerateInvoicePdf(InvoicePdfData data);
    byte[] GenerateQuotationPdf(QuotationPdfData data);
    byte[] GenerateShiftReportPdf(ShiftClosePdfData data);
}

public interface IAiLlmClient
{
    bool IsConfigured { get; }
    Task<string?> GenerateTextAsync(string systemPrompt, string userPrompt, CancellationToken ct = default);
}

public sealed record UserSessionState(bool IsActive, int TokenVersion);

public interface ISessionValidationCache
{
    Task<UserSessionState?> GetOrFetchAsync(Guid userId, Func<Task<UserSessionState?>> loader);
    void Invalidate(Guid userId);
}

public interface IEmailSender
{
    bool IsConfigured { get; }
    bool ExposeDevResetCode { get; }
    Task SendAsync(string toEmail, string subject, string textBody, CancellationToken ct = default);
    Task SendWithAttachmentAsync(
        string toEmail,
        string subject,
        string textBody,
        byte[] attachmentBytes,
        string attachmentFileName,
        string contentType = "application/pdf",
        CancellationToken ct = default)
        => SendAsync(toEmail, subject, textBody, ct);
}

public interface IPaymentGatewaySettings
{
    string? RazorpayKeyId { get; }
    string? RazorpayKeySecret { get; }
    string? RazorpayWebhookSecret => null;
    bool AllowSandboxCheckout => false;
}

public interface IRazorpayOrderGateway
{
    Task<string> CreateOrderAsync(string keyId, string keySecret, string planCode, decimal amountInr, CancellationToken ct = default);
}

public sealed record RealtimeStoreEvent(string EventType, object? Payload, DateTime OccurredAtUtc);

public interface IRealtimeEventBus
{
    void Publish(Guid businessId, string eventType, object? payload = null);
}

public interface IRealtimeEventStream : IRealtimeEventBus
{
    (Guid SubscriptionId, System.Threading.Channels.ChannelReader<RealtimeStoreEvent> Reader) Subscribe(Guid businessId);
    void Unsubscribe(Guid businessId, Guid subscriptionId);
}

public sealed record TransferChallanItemPdfData(
    string ProductName,
    string? Sku,
    string Unit,
    decimal Quantity
);

public sealed record TransferChallanPdfData(
    string BusinessName,
    string BusinessAddress,
    string BusinessPhone,
    string? Gstin,
    string TransferNumber,
    DateTime TransferDate,
    string Status,
    DateTime? ReceivedAt,
    string FromBranchName,
    string FromBranchCode,
    string? FromBranchAddress,
    string ToBranchName,
    string ToBranchCode,
    string? ToBranchAddress,
    string? Notes,
    string CreatedByName,
    IReadOnlyList<TransferChallanItemPdfData> Items
);

public interface ITransferChallanPdfService
{
    byte[] GenerateTransferChallanPdf(TransferChallanPdfData data);
}

