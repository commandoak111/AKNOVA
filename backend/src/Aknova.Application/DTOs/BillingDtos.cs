using System.ComponentModel.DataAnnotations;
using Aknova.Domain.Enums;

namespace Aknova.Application.DTOs;

public sealed record CategoryDto(Guid Id, string Name, string? Description, bool IsActive, int ProductCount);

public sealed record SaveCategoryRequest(
    [Required, MaxLength(100)] string Name,
    [MaxLength(300)] string? Description,
    bool IsActive = true
);

public sealed record ProductDto(
    Guid Id,
    Guid CategoryId,
    string CategoryName,
    string Name,
    string? Sku,
    string? Barcode,
    string? HsnSacCode,
    string Unit,
    decimal CostPrice,
    decimal SellingPrice,
    decimal TaxRate,
    decimal CurrentStock,
    decimal ReorderLevel,
    bool IsActive,
    bool IsLowStock,
    string? BatchNumber = null,
    DateOnly? ExpiryDate = null,
    bool IsExpiringSoon = false,
    bool IsExpired = false,
    decimal? WholesalePrice = null,
    decimal? WholesaleMinQty = null,
    string? VariantLabel = null,
    string? BulkUnitName = null,
    decimal? UnitsPerBulk = null
);

public sealed record SaveProductRequest(
    [Required] Guid CategoryId,
    [Required, MaxLength(160)] string Name,
    [MaxLength(60)] string? Sku,
    [MaxLength(80)] string? Barcode,
    [MaxLength(20)] string? HsnSacCode,
    [Required, MaxLength(20)] string Unit,
    [Range(0, 10000000)] decimal CostPrice,
    [Range(0.01, 10000000)] decimal SellingPrice,
    [Range(0, 100)] decimal TaxRate,
    [Range(0, 10000000)] decimal InitialStock,
    [Range(0, 10000000)] decimal ReorderLevel,
    bool IsActive = true,
    [MaxLength(60)] string? BatchNumber = null,
    DateOnly? ExpiryDate = null,
    [Range(0.01, 10000000)] decimal? WholesalePrice = null,
    [Range(0.001, 1000000)] decimal? WholesaleMinQty = null,
    [MaxLength(80)] string? VariantLabel = null,
    [MaxLength(20)] string? BulkUnitName = null,
    [Range(0.001, 1000000)] decimal? UnitsPerBulk = null
);

public sealed record CustomerDto(
    Guid Id,
    string Name,
    string Phone,
    string? Email,
    string? Address,
    string? Gstin,
    bool IsActive,
    int InvoiceCount,
    decimal TotalSpent,
    decimal PendingDue = 0m,
    decimal LoyaltyPoints = 0m
);

public sealed record CollectDuePaymentRequest(
    [Range(0.01, 100000000)] decimal Amount,
    [Required] PaymentMethod PaymentMethod,
    [MaxLength(100)] string? ReferenceNumber = null,
    Guid? InvoiceId = null
);

public sealed record SaveCustomerRequest(
    [Required, MaxLength(140)] string Name,
    [Required, MaxLength(25)] string Phone,
    [EmailAddress, MaxLength(180)] string? Email,
    [MaxLength(350)] string? Address,
    [MaxLength(20)] string? Gstin,
    bool IsActive = true
);

public sealed record StockAdjustmentRequest(
    [Required] Guid ProductId,
    [Required] StockTransactionType TransactionType,
    [Range(0.001, 1000000)] decimal Quantity,
    [MaxLength(350)] string? Notes,
    Guid? BranchId = null
);

public sealed record StockTransactionDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    string TransactionType,
    decimal QuantityDelta,
    decimal StockAfter,
    string? ReferenceType,
    string? Notes,
    string CreatedByName,
    DateTime CreatedAt,
    Guid? BranchId = null,
    string? BranchName = null
);

public sealed record CreateInvoiceItemRequest(
    Guid? ProductId,
    [Range(0.001, 100000)] decimal Quantity,
    [Range(0, 10000000)] decimal DiscountAmount = 0,
    [MaxLength(160)] string? CustomName = null,
    [Range(0, 10000000)] decimal? UnitPrice = null,
    [Range(0, 100)] decimal? TaxRate = null
);

public sealed record CreateInvoicePaymentRequest(
    [Required] PaymentMethod PaymentMethod,
    [Range(0.01, 100000000)] decimal Amount,
    [MaxLength(100)] string? ReferenceNumber = null
);

public sealed record CreateInvoiceRequest(
    Guid? CustomerId,
    [Range(0, 10000000)] decimal InvoiceDiscountAmount,
    [MaxLength(500)] string? Notes,
    [Required, MinLength(1)] IReadOnlyList<CreateInvoiceItemRequest> Items,
    IReadOnlyList<CreateInvoicePaymentRequest> Payments,
    [Range(0, 1000000)] decimal RedeemLoyaltyPoints = 0m,
    [MaxLength(20)] string? ManagerPin = null,
    Guid? BranchId = null,
    [MaxLength(30)] string? CouponCode = null
);

public sealed record CancelInvoiceRequest(
    [Required, MinLength(3), MaxLength(400)] string Reason
);

public sealed record ReturnInvoiceItemRequest(
    [Required] Guid InvoiceItemId,
    [Range(0.001, 100000)] decimal Quantity
);

public sealed record ReturnInvoiceRequest(
    [Required, MinLength(1)] IReadOnlyList<ReturnInvoiceItemRequest> Items,
    [Required, MinLength(3), MaxLength(400)] string Reason
);

public sealed record InvoiceItemDto(
    Guid Id,
    Guid? ProductId,
    string ProductName,
    string? HsnSac,
    decimal Quantity,
    decimal UnitPrice,
    decimal DiscountAmount,
    decimal TaxRate,
    decimal TaxAmount,
    decimal LineTotal,
    decimal ReturnedQuantity = 0m
);

public sealed record InvoicePaymentDto(
    Guid Id,
    string PaymentMethod,
    decimal Amount,
    string? ReferenceNumber,
    DateTime PaidAt
);

public sealed record InvoiceSummaryDto(
    Guid Id,
    string InvoiceNumber,
    DateTime InvoiceDate,
    string Status,
    string CustomerName,
    string? CustomerPhone,
    decimal Subtotal,
    decimal DiscountAmount,
    decimal TaxAmount,
    decimal GrandTotal,
    string PaymentMethodsSummary,
    decimal PaidAmount = 0m,
    decimal DueAmount = 0m,
    Guid? CustomerId = null,
    decimal ReturnedAmount = 0m,
    Guid? BranchId = null,
    string? BranchName = null,
    decimal RoundOffAmount = 0m,
    decimal CouponDiscountAmount = 0m,
    string? CouponCode = null
);

public sealed record InvoiceDetailDto(
    Guid Id,
    string InvoiceNumber,
    DateTime InvoiceDate,
    string Status,
    bool IsGstInvoice,
    string BusinessName,
    string BusinessAddress,
    string BusinessPhone,
    string BusinessEmail,
    string? BusinessLogoUrl,
    string? BusinessGstin,
    string TaxLabel,
    string InvoiceFooterNote,
    Guid? CustomerId,
    string CustomerName,
    string? CustomerPhone,
    string? CustomerGstin,
    decimal Subtotal,
    decimal DiscountAmount,
    decimal TaxAmount,
    decimal GrandTotal,
    string? Notes,
    DateTime? CancelledAt,
    string? CancellationReason,
    IReadOnlyList<InvoiceItemDto> Items,
    IReadOnlyList<InvoicePaymentDto> Payments,
    decimal PaidAmount = 0m,
    decimal DueAmount = 0m,
    string? BusinessUpiId = null,
    decimal ReturnedAmount = 0m,
    string? PublicToken = null,
    bool IsInterState = false,
    decimal LoyaltyPointsEarned = 0m,
    decimal LoyaltyPointsRedeemed = 0m,
    decimal LoyaltyDiscountAmount = 0m,
    Guid? BranchId = null,
    string? BranchName = null,
    string? Irn = null,
    string? AckNumber = null,
    string? SignedQrPayload = null,
    string? EWayBillNumber = null,
    decimal RoundOffAmount = 0m,
    string? CouponCode = null,
    decimal CouponDiscountAmount = 0m
);

public sealed record EmailInvoicePdfRequest(
    [EmailAddress, MaxLength(180)] string? Email = null,
    [MaxLength(300)] string? Message = null
);

public sealed record EmailInvoicePdfResultDto(
    bool DeliveredViaSmtp,
    string RecipientEmail,
    string Message
);

public sealed record AttachEWayBillRequest(
    [Required, MaxLength(40)] string EWayBillNumber
);

public sealed record DashboardSummaryDto(
    decimal TodaySales,
    int TodayInvoices,
    decimal MonthSales,
    int MonthInvoices,
    int TotalProducts,
    int LowStockCount,
    int TotalCustomers,
    IReadOnlyList<ProductDto> LowStockProducts,
    IReadOnlyList<InvoiceSummaryDto> RecentInvoices,
    decimal TotalPendingDues = 0m,
    int PendingDueCustomers = 0,
    int ExpiringSoonCount = 0,
    IReadOnlyList<ProductDto>? ExpiringProducts = null,
    decimal? MonthlySalesTarget = null,
    decimal CurrentMonthExpenses = 0m
);

public sealed record DashboardAlertDto(
    string Id,
    string Severity,
    string Category,
    string Title,
    string Description,
    string Route,
    DateTime? OccurredAtUtc = null
);

public sealed record CouponDto(
    Guid Id,
    string Code,
    string Title,
    string DiscountType,
    decimal DiscountValue,
    decimal MinOrderAmount,
    decimal? MaxDiscountAmount,
    DateOnly? ValidFrom,
    DateOnly? ValidUntil,
    int? UsageLimit,
    int UsedCount,
    bool IsActive,
    DateTime CreatedAt
);

public sealed record SaveCouponRequest(
    [Required, MaxLength(30)] string Code,
    [Required, MaxLength(120)] string Title,
    [Required, MaxLength(16)] string DiscountType,
    [Range(0.01, 10000000)] decimal DiscountValue,
    [Range(0, 10000000)] decimal MinOrderAmount = 0m,
    [Range(0, 10000000)] decimal? MaxDiscountAmount = null,
    DateOnly? ValidFrom = null,
    DateOnly? ValidUntil = null,
    [Range(1, 1000000)] int? UsageLimit = null,
    bool IsActive = true
);

public sealed record ValidateCouponRequest(
    [Required, MaxLength(30)] string Code,
    [Range(0, 100000000)] decimal OrderAmount
);

public sealed record ValidateCouponResultDto(
    bool IsValid,
    string Code,
    string Title,
    decimal DiscountAmount,
    string Message
);

public sealed record StarterPackDto(
    string Code,
    string Name,
    string Industry,
    string Description,
    int ItemCount
);

public sealed record ApplyStarterPackRequest([Required] string PackCode);

public sealed record BulkProductImportItem(
    [Required, MaxLength(160)] string Name,
    [MaxLength(100)] string? CategoryName,
    [MaxLength(60)] string? Sku,
    [MaxLength(80)] string? Barcode,
    [MaxLength(20)] string? HsnSacCode,
    [MaxLength(20)] string Unit,
    [Range(0, 10000000)] decimal CostPrice,
    [Range(0.01, 10000000)] decimal SellingPrice,
    [Range(0, 100)] decimal TaxRate,
    [Range(0, 10000000)] decimal InitialStock,
    [Range(0, 10000000)] decimal ReorderLevel,
    [MaxLength(60)] string? VariantLabel = null,
    [Range(0, 10000000)] decimal? WholesalePrice = null,
    [Range(0, 10000000)] decimal? WholesaleMinQty = null,
    [MaxLength(20)] string? BulkUnitName = null,
    [Range(0, 10000000)] decimal? UnitsPerBulk = null
);

public sealed record BulkImportRowError(int RowNumber, string Name, string Reason);

public sealed record BulkProductImportResult(
    int ImportedCount,
    int CategoriesCreated,
    int SkippedCount,
    IReadOnlyList<BulkImportRowError> Errors
);

