using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IBusinessSettingsService
{
    Task<BusinessSettingsDto> GetSettingsAsync(CancellationToken ct = default);
    Task<BusinessSettingsDto> UpdateSettingsAsync(UpdateBusinessSettingsRequest request, CancellationToken ct = default);
}

public sealed class BusinessSettingsService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : IBusinessSettingsService
{
    public async Task<BusinessSettingsDto> GetSettingsAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        var settings = await db.BusinessSettings
            .Include(s => s.Business)
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");

        return Map(settings);
    }

    public async Task<BusinessSettingsDto> UpdateSettingsAsync(UpdateBusinessSettingsRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        if (request.IsGstRegistered && string.IsNullOrWhiteSpace(request.Gstin))
        {
            throw new DomainException("GSTIN is required when GST registration is enabled.");
        }

        if (request.EnableLoyaltyPoints && request.LoyaltyPointValue <= 0m)
        {
            throw new DomainException("Value per point must be greater than ₹0 when loyalty points are enabled.");
        }

        var settings = await db.BusinessSettings
            .Include(s => s.Business)
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");

        var snapshot = new
        {
            settings.BusinessDisplayName,
            settings.IsGstRegistered,
            settings.IsTaxInclusive,
            settings.Gstin,
            settings.DefaultTaxRate,
            settings.InvoicePrefix,
            settings.TimeZoneId
        };

        settings.BusinessDisplayName = request.BusinessDisplayName.Trim();
        settings.Address = request.Address.Trim();
        settings.Phone = request.Phone.Trim();
        settings.Email = request.Email.Trim().ToLowerInvariant();
        settings.LogoUrl = string.IsNullOrWhiteSpace(request.LogoUrl) ? null : request.LogoUrl.Trim();
        settings.IsGstRegistered = request.IsGstRegistered;
        settings.IsTaxInclusive = request.IsTaxInclusive;
        settings.Gstin = request.IsGstRegistered ? request.Gstin?.Trim().ToUpperInvariant() : null;
        settings.TaxLabel = request.TaxLabel.Trim();
        settings.DefaultTaxRate = request.DefaultTaxRate;
        settings.InvoicePrefix = request.InvoicePrefix.Trim().ToUpperInvariant();
        settings.InvoiceFooterNote = request.InvoiceFooterNote?.Trim() ?? string.Empty;
        settings.TimeZoneId = string.IsNullOrWhiteSpace(request.TimeZoneId) ? "Asia/Kolkata" : request.TimeZoneId.Trim();
        settings.UpiId = string.IsNullOrWhiteSpace(request.UpiId) ? null : request.UpiId.Trim();
        settings.EnableLoyaltyPoints = request.EnableLoyaltyPoints;
        settings.LoyaltyEarnPer100 = request.LoyaltyEarnPer100;
        settings.LoyaltyPointValue = request.LoyaltyPointValue;
        settings.MaxCashierDiscountPercent = request.MaxCashierDiscountPercent;
        settings.ManagerOverridePin = string.IsNullOrWhiteSpace(request.ManagerOverridePin) ? null : request.ManagerOverridePin.Trim();
        settings.AutoDueRemindersEnabled = request.AutoDueRemindersEnabled;
        settings.EnableAutoRoundOff = request.EnableAutoRoundOff;
        settings.MonthlySalesTarget = request.MonthlySalesTarget;

        settings.Business.Name = settings.BusinessDisplayName;
        settings.Business.City = request.City.Trim();
        settings.Business.State = request.State.Trim();
        settings.Business.Phone = settings.Phone;

        await db.SaveChangesAsync(ct);

        await auditService.LogAsync(
            "BusinessSettingsUpdated",
            nameof(BusinessSettings),
            settings.Id.ToString(),
            snapshot,
            new
            {
                settings.BusinessDisplayName,
                settings.IsGstRegistered,
                settings.IsTaxInclusive,
                settings.Gstin,
                settings.DefaultTaxRate,
                settings.InvoicePrefix,
                settings.TimeZoneId
            },
            businessId,
            ct);

        return Map(settings);
    }

    private static BusinessSettingsDto Map(BusinessSettings s) => new(
        s.BusinessId,
        s.BusinessDisplayName,
        s.Address,
        s.Phone,
        s.Email,
        s.LogoUrl,
        s.IsGstRegistered,
        s.IsTaxInclusive,
        s.Gstin,
        s.TaxLabel,
        s.DefaultTaxRate,
        s.InvoicePrefix,
        s.NextInvoiceSequence,
        s.InvoiceFooterNote,
        s.CurrencyCode,
        s.TimeZoneId,
        s.Business.City,
        s.Business.State,
        s.UpiId,
        s.EnableLoyaltyPoints,
        s.LoyaltyEarnPer100,
        s.LoyaltyPointValue,
        s.MaxCashierDiscountPercent,
        s.ManagerOverridePin,
        s.AutoDueRemindersEnabled,
        s.EnableAutoRoundOff,
        s.MonthlySalesTarget);
}

