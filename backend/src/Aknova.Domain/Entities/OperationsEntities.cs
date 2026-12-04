using Aknova.Domain.Common;
using Aknova.Domain.Enums;

namespace Aknova.Domain.Entities;

public class Supplier : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string? Gstin { get; set; }
    public string? Address { get; set; }
    public bool IsActive { get; set; } = true;

    public ICollection<PurchaseBill> PurchaseBills { get; set; } = new List<PurchaseBill>();
}

public class PurchaseBill : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid SupplierId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string BillNumber { get; set; } = string.Empty;
    public DateTime BillDate { get; set; } = DateTime.UtcNow;
    public InvoiceStatus Status { get; set; } = InvoiceStatus.Paid;
    public decimal Subtotal { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal GrandTotal { get; set; }
    public decimal PaidAmount { get; set; }
    public decimal DueAmount { get; set; }
    public string? Notes { get; set; }

    public Branch? Branch { get; set; }
    public Supplier Supplier { get; set; } = null!;
    public User CreatedByUser { get; set; } = null!;
    public ICollection<PurchaseBillItem> Items { get; set; } = new List<PurchaseBillItem>();
}

public class PurchaseBillItem : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid PurchaseBillId { get; set; }
    public Guid ProductId { get; set; }
    public string ProductNameSnapshot { get; set; } = string.Empty;
    public decimal Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public decimal TaxRate { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal LineTotal { get; set; }
    public string? BatchNumber { get; set; }
    public DateOnly? ExpiryDate { get; set; }
    public decimal ReturnedQuantity { get; set; }

    public PurchaseBill PurchaseBill { get; set; } = null!;
    public Product Product { get; set; } = null!;
}

public class Expense : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public ExpenseCategory Category { get; set; } = ExpenseCategory.Other;
    public string Description { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public PaymentMethod PaymentMethod { get; set; } = PaymentMethod.Cash;
    public DateTime ExpenseDate { get; set; } = DateTime.UtcNow;
    public string? Notes { get; set; }

    public Branch? Branch { get; set; }
    public User CreatedByUser { get; set; } = null!;
}

public class Quotation : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid? CustomerId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string QuotationNumber { get; set; } = string.Empty;
    public DateTime QuotationDate { get; set; } = DateTime.UtcNow;
    public DateOnly ValidUntil { get; set; }
    public QuotationStatus Status { get; set; } = QuotationStatus.Open;
    public decimal Subtotal { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal GrandTotal { get; set; }
    public string? Notes { get; set; }
    public Guid? ConvertedInvoiceId { get; set; }

    public Customer? Customer { get; set; }
    public User CreatedByUser { get; set; } = null!;
    public ICollection<QuotationItem> Items { get; set; } = new List<QuotationItem>();
}

public class QuotationItem : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid QuotationId { get; set; }
    public Guid ProductId { get; set; }
    public string ProductNameSnapshot { get; set; } = string.Empty;
    public decimal Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal TaxRate { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal LineTotal { get; set; }

    public Quotation Quotation { get; set; } = null!;
    public Product Product { get; set; } = null!;
}

public class ShiftClose : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid ClosedByUserId { get; set; }
    public DateTime OpenedAt { get; set; }
    public DateTime ClosedAt { get; set; } = DateTime.UtcNow;
    public decimal OpeningFloat { get; set; }
    public decimal CashSales { get; set; }
    public decimal UpiSales { get; set; }
    public decimal CardSales { get; set; }
    public decimal CreditCollectedCash { get; set; }
    public decimal CashRefunds { get; set; }
    public decimal CashExpenses { get; set; }
    public decimal CashIns { get; set; }
    public decimal CashDrops { get; set; }
    public decimal ExpectedCash { get; set; }
    public decimal CountedCash { get; set; }
    public decimal Variance { get; set; }
    public string? Notes { get; set; }

    public Branch? Branch { get; set; }
    public User ClosedByUser { get; set; } = null!;
}

public class ProductBatch : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid ProductId { get; set; }
    public string BatchNumber { get; set; } = string.Empty;
    public DateOnly? ExpiryDate { get; set; }
    public decimal CostPrice { get; set; }
    public decimal RemainingQuantity { get; set; }
    public Guid? PurchaseBillItemId { get; set; }

    public Product Product { get; set; } = null!;
}
