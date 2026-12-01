using Aknova.Domain.Common;

namespace Aknova.Domain.Entities;

public class Category : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;

    public ICollection<Product> Products { get; set; } = new List<Product>();
}

