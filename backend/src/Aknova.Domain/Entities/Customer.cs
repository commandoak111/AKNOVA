using Aknova.Domain.Common;

namespace Aknova.Domain.Entities;

public class Customer : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string? Address { get; set; }
    public string? Gstin { get; set; }
    public decimal LoyaltyPoints { get; set; }
    public bool IsActive { get; set; } = true;

    public ICollection<Invoice> Invoices { get; set; } = new List<Invoice>();
}

