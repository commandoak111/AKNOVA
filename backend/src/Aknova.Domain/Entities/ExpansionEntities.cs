using Aknova.Domain.Common;

namespace Aknova.Domain.Entities;

public class RefreshToken : BaseEntity
{
    public Guid UserId { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public string? ReplacedByTokenHash { get; set; }

    public User User { get; set; } = null!;
}

public class SubscriptionPayment : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid PlanId { get; set; }
    public string PlanCode { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string Currency { get; set; } = "INR";
    public string Provider { get; set; } = "Sandbox";
    public string ProviderOrderId { get; set; } = string.Empty;
    public string? ProviderPaymentId { get; set; }
    public string Status { get; set; } = "Pending";
    public DateTime? PaidAt { get; set; }

    public SubscriptionPlan Plan { get; set; } = null!;
}

public class Branch : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string? Address { get; set; }
    public string? Phone { get; set; }
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; } = true;
}

public class BranchProductStock : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid BranchId { get; set; }
    public Guid ProductId { get; set; }
    public decimal Quantity { get; set; }

    public Branch Branch { get; set; } = null!;
    public Product Product { get; set; } = null!;
}

public class StockTransfer : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public string TransferNumber { get; set; } = string.Empty;
    public Guid FromBranchId { get; set; }
    public Guid ToBranchId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTime TransferDate { get; set; } = DateTime.UtcNow;
    public string Status { get; set; } = "Received";
    public DateTime? ReceivedAt { get; set; }
    public Guid? ReceivedByUserId { get; set; }
    public string? Notes { get; set; }

    public Branch FromBranch { get; set; } = null!;
    public Branch ToBranch { get; set; } = null!;
    public User CreatedByUser { get; set; } = null!;
    public ICollection<StockTransferItem> Items { get; set; } = new List<StockTransferItem>();
}

public class StockTransferItem : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid StockTransferId { get; set; }
    public Guid ProductId { get; set; }
    public string ProductNameSnapshot { get; set; } = string.Empty;
    public decimal Quantity { get; set; }

    public StockTransfer StockTransfer { get; set; } = null!;
    public Product Product { get; set; } = null!;
}

public class PurchaseOrder : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid SupplierId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string OrderNumber { get; set; } = string.Empty;
    public DateTime OrderDate { get; set; } = DateTime.UtcNow;
    public DateOnly? ExpectedDate { get; set; }
    public string Status { get; set; } = "Draft";
    public decimal Subtotal { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal GrandTotal { get; set; }
    public string? Notes { get; set; }

    public Supplier Supplier { get; set; } = null!;
    public User CreatedByUser { get; set; } = null!;
    public ICollection<PurchaseOrderItem> Items { get; set; } = new List<PurchaseOrderItem>();
}

public class PurchaseOrderItem : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid PurchaseOrderId { get; set; }
    public Guid ProductId { get; set; }
    public string ProductNameSnapshot { get; set; } = string.Empty;
    public decimal Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public decimal TaxRate { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal LineTotal { get; set; }

    public PurchaseOrder PurchaseOrder { get; set; } = null!;
    public Product Product { get; set; } = null!;
}

public class PurchaseReturn : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid PurchaseBillId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string ReturnNumber { get; set; } = string.Empty;
    public DateTime ReturnDate { get; set; } = DateTime.UtcNow;
    public string? Reason { get; set; }
    public decimal TotalAmount { get; set; }

    public PurchaseBill PurchaseBill { get; set; } = null!;
    public User CreatedByUser { get; set; } = null!;
    public ICollection<PurchaseReturnItem> Items { get; set; } = new List<PurchaseReturnItem>();
}

public class PurchaseReturnItem : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid PurchaseReturnId { get; set; }
    public Guid ProductId { get; set; }
    public string ProductNameSnapshot { get; set; } = string.Empty;
    public decimal Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public decimal LineTotal { get; set; }

    public PurchaseReturn PurchaseReturn { get; set; } = null!;
    public Product Product { get; set; } = null!;
}

public class CashDrawerMovement : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid UserId { get; set; }
    public string MovementType { get; set; } = "CashIn";
    public decimal Amount { get; set; }
    public string? Notes { get; set; }
    public DateTime OccurredAt { get; set; } = DateTime.UtcNow;

    public User User { get; set; } = null!;
}

public class StorefrontOrder : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid? BranchId { get; set; }
    public string OrderNumber { get; set; } = string.Empty;
    public string CustomerName { get; set; } = string.Empty;
    public string CustomerPhone { get; set; } = string.Empty;
    public string? CustomerEmail { get; set; }
    public string? DeliveryAddress { get; set; }
    public string? Notes { get; set; }
    public string Status { get; set; } = "Pending";
    public decimal TotalAmount { get; set; }
    public Guid? ConvertedInvoiceId { get; set; }

    public Branch? Branch { get; set; }
    public ICollection<StorefrontOrderItem> Items { get; set; } = new List<StorefrontOrderItem>();
}

public class StorefrontOrderItem : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid StorefrontOrderId { get; set; }
    public Guid ProductId { get; set; }
    public string ProductNameSnapshot { get; set; } = string.Empty;
    public decimal Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal TaxRate { get; set; }
    public decimal LineTotal { get; set; }

    public StorefrontOrder StorefrontOrder { get; set; } = null!;
    public Product Product { get; set; } = null!;
}
