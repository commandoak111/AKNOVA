using Aknova.Domain.Common;
using Aknova.Domain.Enums;

namespace Aknova.Domain.Entities;

public class Payment : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid InvoiceId { get; set; }
    public PaymentMethod PaymentMethod { get; set; }
    public decimal Amount { get; set; }
    public string? ReferenceNumber { get; set; }
    public DateTime PaidAt { get; set; } = DateTime.UtcNow;

    public Invoice Invoice { get; set; } = null!;
}

public class StockTransaction : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid ProductId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public StockTransactionType TransactionType { get; set; }
    public decimal QuantityDelta { get; set; }
    public decimal StockAfter { get; set; }
    public string? ReferenceType { get; set; }
    public Guid? ReferenceId { get; set; }
    public string? Notes { get; set; }

    public Product Product { get; set; } = null!;
    public User CreatedByUser { get; set; } = null!;
}

public class AuditLog : BaseEntity
{
    public Guid? BusinessId { get; set; }
    public Guid? UserId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string EntityName { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string? OldValuesJson { get; set; }
    public string? NewValuesJson { get; set; }
    public string? IpAddress { get; set; }
}

public class Enquiry : BaseEntity
{
    public EnquiryType EnquiryType { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string? CompanyName { get; set; }
    public string? SelectedPackage { get; set; }
    public string Message { get; set; } = string.Empty;
    public EnquiryStatus Status { get; set; } = EnquiryStatus.New;
    public string? AdminNotes { get; set; }
}

