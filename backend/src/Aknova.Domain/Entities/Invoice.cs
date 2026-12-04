using Aknova.Domain.Common;
using Aknova.Domain.Enums;

namespace Aknova.Domain.Entities;

public class Invoice : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? CustomerId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string InvoiceNumber { get; set; } = string.Empty;
    public DateTime InvoiceDate { get; set; } = DateTime.UtcNow;
    public InvoiceStatus Status { get; set; } = InvoiceStatus.Paid;
    public bool IsGstInvoice { get; set; }
    public decimal Subtotal { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal GrandTotal { get; set; }
    public decimal PaidAmount { get; set; }
    public decimal DueAmount { get; set; }
    public decimal ReturnedAmount { get; set; }
    public string? PublicToken { get; set; }
    public bool IsInterState { get; set; }
    public decimal LoyaltyPointsEarned { get; set; }
    public decimal LoyaltyPointsRedeemed { get; set; }
    public decimal LoyaltyDiscountAmount { get; set; }
    public decimal RoundOffAmount { get; set; }
    public string? CouponCode { get; set; }
    public decimal CouponDiscountAmount { get; set; }
    public string? Notes { get; set; }
    public DateTime? CancelledAt { get; set; }
    public Guid? CancelledByUserId { get; set; }
    public string? CancellationReason { get; set; }
    public string? Irn { get; set; }
    public string? AckNumber { get; set; }
    public DateTime? AckDate { get; set; }
    public string? SignedQrPayload { get; set; }
    public string? EWayBillNumber { get; set; }

    public Branch? Branch { get; set; }
    public Customer? Customer { get; set; }
    public User CreatedByUser { get; set; } = null!;
    public ICollection<InvoiceItem> Items { get; set; } = new List<InvoiceItem>();
    public ICollection<Payment> Payments { get; set; } = new List<Payment>();
}

public class InvoiceItem : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid InvoiceId { get; set; }
    public Guid? ProductId { get; set; }
    public string ProductNameSnapshot { get; set; } = string.Empty;
    public string? HsnSacSnapshot { get; set; }
    public decimal Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal TaxRate { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal LineTotal { get; set; }
    public decimal ReturnedQuantity { get; set; }

    public Invoice Invoice { get; set; } = null!;
    public Product? Product { get; set; }
}

