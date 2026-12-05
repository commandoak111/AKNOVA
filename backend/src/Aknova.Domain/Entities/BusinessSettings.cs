using Aknova.Domain.Common;

namespace Aknova.Domain.Entities;

public class BusinessSettings : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public string BusinessDisplayName { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? LogoUrl { get; set; }
    public bool IsGstRegistered { get; set; }
    public bool IsTaxInclusive { get; set; }
    public string? Gstin { get; set; }
    public string TaxLabel { get; set; } = "Tax";
    public decimal DefaultTaxRate { get; set; }
    public string InvoicePrefix { get; set; } = "INV";
    public int NextInvoiceSequence { get; set; } = 1;
    public string InvoiceFooterNote { get; set; } = "Thank you for your business!";
    public string CurrencyCode { get; set; } = "INR";
    public string TimeZoneId { get; set; } = "Asia/Kolkata";
    public string? UpiId { get; set; }
    public bool EnableLoyaltyPoints { get; set; } = true;
    public decimal LoyaltyEarnPer100 { get; set; } = 1m;
    public decimal LoyaltyPointValue { get; set; } = 1m;
    public decimal MaxCashierDiscountPercent { get; set; } = 10m;
    public string? ManagerOverridePin { get; set; }
    public bool AutoDueRemindersEnabled { get; set; }
    public bool EnableAutoRoundOff { get; set; }
    public decimal? MonthlySalesTarget { get; set; }
    public string ShopType { get; set; } = "general";

    public Business Business { get; set; } = null!;
}

