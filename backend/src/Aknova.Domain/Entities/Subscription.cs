using Aknova.Domain.Common;
using Aknova.Domain.Enums;

namespace Aknova.Domain.Entities;

public class SubscriptionPlan : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public decimal MonthlyPrice { get; set; }
    public int MaxUsers { get; set; }
    public int MaxProducts { get; set; }
    public string FeaturesJson { get; set; } = "[]";
    public string DisabledModulesJson { get; set; } = "[]";
    public bool IsActive { get; set; } = true;

    public ICollection<Subscription> Subscriptions { get; set; } = new List<Subscription>();
}

public class Subscription : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid PlanId { get; set; }
    public SubscriptionStatus Status { get; set; } = SubscriptionStatus.Trial;
    public DateTime StartDate { get; set; }
    public DateTime EndDate { get; set; }
    public decimal AmountPaid { get; set; }
    public bool AutoRenew { get; set; } = true;

    public Business Business { get; set; } = null!;
    public SubscriptionPlan Plan { get; set; } = null!;
}

