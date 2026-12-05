using System.ComponentModel.DataAnnotations;

namespace Aknova.Application.DTOs;

public sealed record BusinessSettingsDto(
    Guid BusinessId,
    string BusinessDisplayName,
    string Address,
    string Phone,
    string Email,
    string? LogoUrl,
    bool IsGstRegistered,
    bool IsTaxInclusive,
    string? Gstin,
    string TaxLabel,
    decimal DefaultTaxRate,
    string InvoicePrefix,
    int NextInvoiceSequence,
    string InvoiceFooterNote,
    string CurrencyCode,
    string TimeZoneId,
    string City,
    string State,
    string? UpiId = null,
    bool EnableLoyaltyPoints = true,
    decimal LoyaltyEarnPer100 = 1m,
    decimal LoyaltyPointValue = 1m,
    decimal MaxCashierDiscountPercent = 10m,
    string? ManagerOverridePin = null,
    bool AutoDueRemindersEnabled = false,
    bool EnableAutoRoundOff = false,
    decimal? MonthlySalesTarget = null,
    bool HasManagerOverridePin = false
);

public sealed record UpdateBusinessSettingsRequest(
    [Required, MaxLength(150)] string BusinessDisplayName,
    [Required, MaxLength(350)] string Address,
    [Required, MaxLength(25)] string Phone,
    [Required, EmailAddress, MaxLength(180)] string Email,
    [MaxLength(500)] string? LogoUrl,
    bool IsGstRegistered,
    bool IsTaxInclusive,
    [MaxLength(20)] string? Gstin,
    [Required, MaxLength(30)] string TaxLabel,
    [Range(0, 100)] decimal DefaultTaxRate,
    [Required, MaxLength(12)] string InvoicePrefix,
    [MaxLength(400)] string InvoiceFooterNote,
    [Required, MaxLength(64)] string TimeZoneId,
    [Required, MaxLength(80)] string City,
    [Required, MaxLength(80)] string State,
    [MaxLength(100)] string? UpiId = null,
    bool EnableLoyaltyPoints = true,
    [Range(0, 100)] decimal LoyaltyEarnPer100 = 1m,
    [Range(0, 1000)] decimal LoyaltyPointValue = 1m,
    [Range(0, 100)] decimal MaxCashierDiscountPercent = 10m,
    [MaxLength(20)] string? ManagerOverridePin = null,
    bool AutoDueRemindersEnabled = false,
    bool EnableAutoRoundOff = false,
    [Range(0, 1000000000)] decimal? MonthlySalesTarget = null,
    bool ClearManagerOverridePin = false
);

