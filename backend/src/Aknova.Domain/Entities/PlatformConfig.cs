using Aknova.Domain.Common;

namespace Aknova.Domain.Entities;

public class PlatformSettings : BaseEntity
{
    public string BrandName { get; set; } = "AKNOVA";
    public string Tagline { get; set; } = "Web Engineering & Cloud Billing SaaS";
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string WhatsAppNumber { get; set; } = string.Empty;
    public string Location { get; set; } = string.Empty;
    public string BusinessHours { get; set; } = "Mon–Sat, 9:30 AM – 7:00 PM IST";
    public string AnnouncementText { get; set; } = string.Empty;
}

public class WebsitePackage : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public decimal Price { get; set; }
    public string? PricePrefix { get; set; }
    public string Tagline { get; set; } = string.Empty;
    public string AudienceLabel { get; set; } = string.Empty;
    public string DeliveryEstimate { get; set; } = string.Empty;
    public string FeaturesJson { get; set; } = "[]";
    public bool IsPopular { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

