using System.ComponentModel.DataAnnotations;
using Aknova.Domain.Enums;

namespace Aknova.Application.DTOs;

// Suppliers & Purchases
public sealed record SupplierDto(
    Guid Id,
    string Name,
    string Phone,
    string? Email,
    string? Gstin,
    string? Address,
    bool IsActive,
    int BillCount,
    decimal TotalPurchased,
    decimal PendingPayable
);

public sealed record SaveSupplierRequest(
    [Required, MaxLength(150)] string Name,
    [Required, MaxLength(25)] string Phone,
    [EmailAddress, MaxLength(180)] string? Email = null,
    [MaxLength(20)] string? Gstin = null,
    [MaxLength(350)] string? Address = null,
    bool IsActive = true
);

public sealed record CreatePurchaseItemRequest(
    [Required] Guid ProductId,
    [Range(0.001, 100000)] decimal Quantity,
    [Range(0, 10000000)] decimal UnitCost,
    [Range(0, 100)] decimal TaxRate = 0m,
    [MaxLength(60)] string? BatchNumber = null,
    DateOnly? ExpiryDate = null,
    bool PurchaseInBulk = false
);

public sealed record CreatePurchaseBillRequest(
    [Required] Guid SupplierId,
    [MaxLength(50)] string? BillNumber,
    [Range(0, 100000000)] decimal PaidAmount = 0m,
    [MaxLength(500)] string? Notes = null,
    [Required, MinLength(1)] IReadOnlyList<CreatePurchaseItemRequest> Items = null!,
    Guid? BranchId = null
);

public sealed record ReceivePurchaseOrderRequest(
    [MaxLength(50)] string? BillNumber = null,
    [Range(0, 100000000)] decimal PaidAmount = 0m,
    [MaxLength(500)] string? Notes = null,
    Guid? BranchId = null
);

public sealed record PaySupplierBillRequest([Range(0.01, 100000000)] decimal Amount);

public sealed record PurchaseBillItemDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    decimal Quantity,
    decimal UnitCost,
    decimal TaxRate,
    decimal TaxAmount,
    decimal LineTotal,
    string? BatchNumber,
    DateOnly? ExpiryDate,
    decimal ReturnedQuantity = 0m
);

public sealed record PurchaseBillDto(
    Guid Id,
    Guid SupplierId,
    string SupplierName,
    string BillNumber,
    DateTime BillDate,
    string Status,
    decimal Subtotal,
    decimal TaxAmount,
    decimal GrandTotal,
    decimal PaidAmount,
    decimal DueAmount,
    string? Notes,
    IReadOnlyList<PurchaseBillItemDto> Items,
    Guid? BranchId = null,
    string? BranchName = null
);

// Expenses
public sealed record ExpenseDto(
    Guid Id,
    string Category,
    string Description,
    decimal Amount,
    string PaymentMethod,
    DateTime ExpenseDate,
    string? Notes,
    string CreatedByName,
    Guid? BranchId = null,
    string? BranchName = null
);

public sealed record CreateExpenseRequest(
    [Required] ExpenseCategory Category,
    [Required, MaxLength(220)] string Description,
    [Range(0.01, 100000000)] decimal Amount,
    [Required] PaymentMethod PaymentMethod,
    DateTime? ExpenseDate = null,
    [MaxLength(400)] string? Notes = null,
    Guid? BranchId = null
);

// Quotations
public sealed record CreateQuotationRequest(
    Guid? CustomerId,
    [Range(1, 365)] int ValidDays,
    [Range(0, 10000000)] decimal DiscountAmount,
    [MaxLength(500)] string? Notes,
    [Required, MinLength(1)] IReadOnlyList<CreateInvoiceItemRequest> Items
);

public sealed record ConvertQuotationRequest(
    IReadOnlyList<CreateInvoicePaymentRequest>? Payments = null
);

public sealed record QuotationItemDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    decimal Quantity,
    decimal UnitPrice,
    decimal DiscountAmount,
    decimal TaxRate,
    decimal TaxAmount,
    decimal LineTotal
);

public sealed record QuotationDto(
    Guid Id,
    string QuotationNumber,
    DateTime QuotationDate,
    DateOnly ValidUntil,
    string Status,
    Guid? CustomerId,
    string CustomerName,
    string? CustomerPhone,
    decimal Subtotal,
    decimal DiscountAmount,
    decimal TaxAmount,
    decimal GrandTotal,
    string? Notes,
    Guid? ConvertedInvoiceId,
    IReadOnlyList<QuotationItemDto> Items
);

// Shift Close (Cash Register Z-Report)
public sealed record CurrentShiftSummaryDto(
    DateTime PeriodStartUtc,
    decimal CashSales,
    decimal UpiSales,
    decimal CardSales,
    decimal CreditCollectedCash,
    decimal CashRefunds,
    decimal CashExpenses,
    decimal NetExpectedCashBeforeFloat,
    DateTime? LastClosedAtUtc,
    decimal? LastCountedCash,
    decimal CashIns = 0m,
    decimal CashDrops = 0m,
    decimal ActiveOpeningFloat = 0m,
    bool HasOpenSession = false,
    IReadOnlyList<CashDrawerMovementDto>? Movements = null,
    Guid? BranchId = null,
    string? BranchName = null
);

public sealed record OpenShiftRequest(
    [Range(0, 100000000)] decimal OpeningFloat,
    [MaxLength(300)] string? Notes = null,
    Guid? BranchId = null
);

public sealed record RecordCashMovementRequest(
    [Required] string MovementType,
    [Range(0.01, 100000000)] decimal Amount,
    [MaxLength(300)] string? Notes = null,
    Guid? BranchId = null
);

public sealed record CashDrawerMovementDto(
    Guid Id,
    string MovementType,
    decimal Amount,
    string? Notes,
    string RecordedByName,
    DateTime OccurredAt
);

public sealed record PurchaseOrderItemDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    decimal Quantity,
    decimal UnitCost,
    decimal TaxRate,
    decimal TaxAmount,
    decimal LineTotal
);

public sealed record PurchaseOrderDto(
    Guid Id,
    Guid SupplierId,
    string SupplierName,
    string OrderNumber,
    DateTime OrderDate,
    DateOnly? ExpectedDate,
    string Status,
    decimal Subtotal,
    decimal TaxAmount,
    decimal GrandTotal,
    string? Notes,
    IReadOnlyList<PurchaseOrderItemDto> Items
);

public sealed record CreatePurchaseOrderRequest(
    [Required] Guid SupplierId,
    DateOnly? ExpectedDate = null,
    [MaxLength(400)] string? Notes = null,
    [Required, MinLength(1)] IReadOnlyList<CreatePurchaseItemRequest> Items = null!
);

public sealed record PurchaseReturnLineRequest(
    [Required] Guid PurchaseBillItemId,
    [Range(0.001, 100000)] decimal Quantity
);

public sealed record CreatePurchaseReturnRequest(
    [MaxLength(300)] string? Reason,
    [Required, MinLength(1)] IReadOnlyList<PurchaseReturnLineRequest> Items
);

public sealed record PurchaseReturnDto(
    Guid Id,
    Guid PurchaseBillId,
    string BillNumber,
    string SupplierName,
    string ReturnNumber,
    DateTime ReturnDate,
    string? Reason,
    decimal TotalAmount
);

public sealed record BranchDto(
    Guid Id,
    string Name,
    string Code,
    string? Address,
    string? Phone,
    bool IsDefault,
    bool IsActive
);

public sealed record SaveBranchRequest(
    [Required, MaxLength(100)] string Name,
    [Required, MaxLength(20)] string Code,
    [MaxLength(350)] string? Address = null,
    [MaxLength(25)] string? Phone = null,
    bool IsActive = true
);

public sealed record BranchStockItemDto(
    Guid ProductId,
    string ProductName,
    string? Sku,
    string Unit,
    decimal Quantity
);

public sealed record StockTransferLineRequest(
    [Required] Guid ProductId,
    [Range(0.001, 100000)] decimal Quantity
);

public sealed record CreateStockTransferRequest(
    [Required] Guid FromBranchId,
    [Required] Guid ToBranchId,
    [MaxLength(400)] string? Notes = null,
    [Required, MinLength(1)] IReadOnlyList<StockTransferLineRequest> Items = null!,
    bool TwoStep = false
);

public sealed record StockTransferDto(
    Guid Id,
    string TransferNumber,
    string FromBranchName,
    string ToBranchName,
    string CreatedByName,
    DateTime TransferDate,
    string? Notes,
    int ItemCount,
    decimal TotalQuantity,
    string Status = "Received",
    DateTime? ReceivedAt = null,
    Guid? FromBranchId = null,
    Guid? ToBranchId = null
);

public sealed record DueReminderBatchResultDto(
    int TotalCustomersWithDue,
    int EmailsSent,
    int WhatsAppOnlyCount
);

public sealed record CloseShiftRequest(
    [Range(0, 100000000)] decimal OpeningFloat,
    [Range(0, 100000000)] decimal CountedCash,
    [MaxLength(400)] string? Notes = null,
    Guid? BranchId = null
);

public sealed record ShiftCloseDto(
    Guid Id,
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
    string? Notes,
    decimal CashIns = 0m,
    decimal CashDrops = 0m,
    Guid? BranchId = null,
    string? BranchName = null
);

public sealed record ProductBatchDto(
    Guid Id,
    Guid ProductId,
    string BatchNumber,
    DateOnly? ExpiryDate,
    decimal CostPrice,
    decimal RemainingQuantity,
    bool IsExpired,
    bool IsExpiringSoon
);
