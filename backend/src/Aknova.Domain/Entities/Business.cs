using Aknova.Domain.Common;

namespace Aknova.Domain.Entities;

public class Business : BaseEntity
{
    public string Name { get; set; } = string.Empty;
    public string OwnerName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string State { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public string DisabledModulesJson { get; set; } = "[]";
    public int? MaxUsersOverride { get; set; }
    public int? MaxProductsOverride { get; set; }
    public string? AdminNotes { get; set; }

    public BusinessSettings? Settings { get; set; }
    public ICollection<User> Users { get; set; } = new List<User>();
    public ICollection<Subscription> Subscriptions { get; set; } = new List<Subscription>();
}

