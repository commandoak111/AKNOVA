using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IPlatformConfigService
{
    Task<PublicSiteConfigDto> GetPublicSiteConfigAsync(CancellationToken ct = default);
    Task<PlatformSettingsDto> GetSettingsAsync(CancellationToken ct = default);
    Task<PlatformSettingsDto> UpdateSettingsAsync(UpdatePlatformSettingsRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<WebsitePackageDto>> GetWebsitePackagesAsync(CancellationToken ct = default);
    Task<WebsitePackageDto> CreateWebsitePackageAsync(SaveWebsitePackageRequest request, CancellationToken ct = default);
    Task<WebsitePackageDto> UpdateWebsitePackageAsync(Guid id, SaveWebsitePackageRequest request, CancellationToken ct = default);
    Task DeleteWebsitePackageAsync(Guid id, CancellationToken ct = default);
}

public sealed class PlatformConfigService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : IPlatformConfigService
{
    private void EnsureSuperAdmin()
    {
        if (!tenantContext.IsSuperAdmin)
            throw new ForbiddenAppException("SuperAdmin privileges are required.");
    }

    public async Task<PublicSiteConfigDto> GetPublicSiteConfigAsync(CancellationToken ct = default)
    {
        var settings = await db.PlatformSettings.AsNoTracking().FirstOrDefaultAsync(ct);
        var brandDto = settings is null
            ? new PlatformSettingsDto("AKNOVA", "Web Engineering & Cloud Billing SaaS", "hello@aknova.in", "+91 98765 43210", "919876543210", "Bengaluru, India", "Mon–Sat, 9:30 AM – 7:00 PM IST", "")
            : MapSettings(settings);

        var packages = await db.WebsitePackages
            .AsNoTracking()
            .Where(p => p.IsActive)
            .OrderBy(p => p.DisplayOrder)
            .ThenBy(p => p.Price)
            .ToListAsync(ct);

        var plans = await db.SubscriptionPlans
            .AsNoTracking()
            .Where(p => p.IsActive)
            .OrderBy(p => p.MonthlyPrice)
            .ToListAsync(ct);

        return new PublicSiteConfigDto(
            brandDto,
            packages.Select(MapPackage).ToList(),
            plans.Select(TenantSubscriptionService.MapPlan).ToList());
    }

    public async Task<PlatformSettingsDto> GetSettingsAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var settings = await db.PlatformSettings.FirstOrDefaultAsync(ct);
        if (settings is null)
        {
            settings = new PlatformSettings();
            db.PlatformSettings.Add(settings);
            await db.SaveChangesAsync(ct);
        }
        return MapSettings(settings);
    }

    public async Task<PlatformSettingsDto> UpdateSettingsAsync(UpdatePlatformSettingsRequest request, CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var settings = await db.PlatformSettings.FirstOrDefaultAsync(ct);
        if (settings is null)
        {
            settings = new PlatformSettings();
            db.PlatformSettings.Add(settings);
        }

        settings.BrandName = request.BrandName.Trim();
        settings.Tagline = request.Tagline.Trim();
        settings.Email = request.Email.Trim().ToLowerInvariant();
        settings.Phone = request.Phone.Trim();
        settings.WhatsAppNumber = request.WhatsAppNumber.Trim();
        settings.Location = request.Location.Trim();
        settings.BusinessHours = request.BusinessHours.Trim();
        settings.AnnouncementText = request.AnnouncementText?.Trim() ?? string.Empty;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("PlatformSettingsUpdated", nameof(PlatformSettings), settings.Id.ToString(),
            null, new { settings.BrandName, settings.Email, settings.Phone }, null, ct);

        return MapSettings(settings);
    }

    public async Task<IReadOnlyList<WebsitePackageDto>> GetWebsitePackagesAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var list = await db.WebsitePackages
            .OrderBy(p => p.DisplayOrder)
            .ThenBy(p => p.Price)
            .ToListAsync(ct);
        return list.Select(MapPackage).ToList();
    }

    public async Task<WebsitePackageDto> CreateWebsitePackageAsync(SaveWebsitePackageRequest request, CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.WebsitePackages.AnyAsync(p => p.Code == code, ct))
            throw new ConflictException($"Website package code '{code}' already exists.");

        var pkg = new WebsitePackage
        {
            Code = code,
            Name = request.Name.Trim(),
            Price = request.Price,
            PricePrefix = string.IsNullOrWhiteSpace(request.PricePrefix) ? null : request.PricePrefix.Trim(),
            Tagline = request.Tagline.Trim(),
            AudienceLabel = request.AudienceLabel.Trim(),
            DeliveryEstimate = request.DeliveryEstimate.Trim(),
            FeaturesJson = JsonSerializer.Serialize(request.Features),
            IsPopular = request.IsPopular,
            DisplayOrder = request.DisplayOrder,
            IsActive = request.IsActive
        };

        db.WebsitePackages.Add(pkg);
        await db.SaveChangesAsync(ct);
        return MapPackage(pkg);
    }

    public async Task<WebsitePackageDto> UpdateWebsitePackageAsync(Guid id, SaveWebsitePackageRequest request, CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var pkg = await db.WebsitePackages.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("Website package not found.");

        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.WebsitePackages.AnyAsync(p => p.Id != id && p.Code == code, ct))
            throw new ConflictException($"Website package code '{code}' already exists.");

        pkg.Code = code;
        pkg.Name = request.Name.Trim();
        pkg.Price = request.Price;
        pkg.PricePrefix = string.IsNullOrWhiteSpace(request.PricePrefix) ? null : request.PricePrefix.Trim();
        pkg.Tagline = request.Tagline.Trim();
        pkg.AudienceLabel = request.AudienceLabel.Trim();
        pkg.DeliveryEstimate = request.DeliveryEstimate.Trim();
        pkg.FeaturesJson = JsonSerializer.Serialize(request.Features);
        pkg.IsPopular = request.IsPopular;
        pkg.DisplayOrder = request.DisplayOrder;
        pkg.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("WebsitePackageUpdated", nameof(WebsitePackage), pkg.Id.ToString(),
            null, new { pkg.Code, pkg.Name, pkg.Price, pkg.IsActive }, null, ct);

        return MapPackage(pkg);
    }

    public async Task DeleteWebsitePackageAsync(Guid id, CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var pkg = await db.WebsitePackages.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("Website package not found.");

        db.WebsitePackages.Remove(pkg);
        await db.SaveChangesAsync(ct);
    }

    private static PlatformSettingsDto MapSettings(PlatformSettings s) => new(
        s.BrandName,
        s.Tagline,
        s.Email,
        s.Phone,
        s.WhatsAppNumber,
        s.Location,
        s.BusinessHours,
        s.AnnouncementText);

    private static WebsitePackageDto MapPackage(WebsitePackage p)
    {
        var features = JsonSerializer.Deserialize<List<string>>(p.FeaturesJson) ?? [];
        return new WebsitePackageDto(
            p.Id,
            p.Code,
            p.Name,
            p.Price,
            p.PricePrefix,
            p.Tagline,
            p.AudienceLabel,
            p.DeliveryEstimate,
            features,
            p.IsPopular,
            p.DisplayOrder,
            p.IsActive);
    }
}

