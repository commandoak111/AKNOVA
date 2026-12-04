using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface ICouponService
{
    Task<IReadOnlyList<CouponDto>> GetAllAsync(CancellationToken ct = default);
    Task<CouponDto> CreateAsync(SaveCouponRequest request, CancellationToken ct = default);
    Task<CouponDto> UpdateAsync(Guid id, SaveCouponRequest request, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
    Task<ValidateCouponResultDto> ValidateAsync(ValidateCouponRequest request, CancellationToken ct = default);
}

public sealed class CouponService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : ICouponService
{
    public async Task<IReadOnlyList<CouponDto>> GetAllAsync(CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var list = await db.Coupons
            .AsNoTracking()
            .OrderByDescending(c => c.IsActive)
            .ThenByDescending(c => c.CreatedAt)
            .ToListAsync(ct);

        return list.Select(Map).ToList();
    }

    public async Task<CouponDto> CreateAsync(SaveCouponRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var code = NormalizeCode(request.Code);
        var discountType = NormalizeType(request.DiscountType);
        ValidateSaveFields(request, discountType);

        var exists = await db.Coupons.AnyAsync(c => c.Code == code, ct);
        if (exists)
            throw new DomainException($"Coupon code '{code}' already exists.");

        var coupon = new Coupon
        {
            BusinessId = businessId,
            Code = code,
            Title = request.Title.Trim(),
            DiscountType = discountType,
            DiscountValue = Math.Round(request.DiscountValue, 2),
            MinOrderAmount = Math.Round(request.MinOrderAmount, 2),
            MaxDiscountAmount = request.MaxDiscountAmount.HasValue ? Math.Round(request.MaxDiscountAmount.Value, 2) : null,
            ValidFrom = request.ValidFrom,
            ValidUntil = request.ValidUntil,
            UsageLimit = request.UsageLimit,
            IsActive = request.IsActive
        };

        db.Coupons.Add(coupon);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("CouponCreated", nameof(Coupon), coupon.Id.ToString(), null,
            new { coupon.Code, coupon.DiscountType, coupon.DiscountValue }, businessId, ct);

        return Map(coupon);
    }

    public async Task<CouponDto> UpdateAsync(Guid id, SaveCouponRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var coupon = await db.Coupons.FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("Coupon not found.");

        var code = NormalizeCode(request.Code);
        var discountType = NormalizeType(request.DiscountType);
        ValidateSaveFields(request, discountType);

        var duplicate = await db.Coupons.AnyAsync(c => c.Id != id && c.Code == code, ct);
        if (duplicate)
            throw new DomainException($"Another coupon already uses code '{code}'.");

        coupon.Code = code;
        coupon.Title = request.Title.Trim();
        coupon.DiscountType = discountType;
        coupon.DiscountValue = Math.Round(request.DiscountValue, 2);
        coupon.MinOrderAmount = Math.Round(request.MinOrderAmount, 2);
        coupon.MaxDiscountAmount = request.MaxDiscountAmount.HasValue ? Math.Round(request.MaxDiscountAmount.Value, 2) : null;
        coupon.ValidFrom = request.ValidFrom;
        coupon.ValidUntil = request.ValidUntil;
        coupon.UsageLimit = request.UsageLimit;
        coupon.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("CouponUpdated", nameof(Coupon), coupon.Id.ToString(), null,
            new { coupon.Code, coupon.DiscountType, coupon.DiscountValue, coupon.IsActive }, businessId, ct);

        return Map(coupon);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var coupon = await db.Coupons.FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("Coupon not found.");

        db.Coupons.Remove(coupon);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("CouponDeleted", nameof(Coupon), id.ToString(), null,
            new { coupon.Code }, businessId, ct);
    }

    public async Task<ValidateCouponResultDto> ValidateAsync(ValidateCouponRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var code = NormalizeCode(request.Code);

        var coupon = await db.Coupons.AsNoTracking().FirstOrDefaultAsync(c => c.Code == code, ct);
        if (coupon is null)
            return new ValidateCouponResultDto(false, code, string.Empty, 0m, $"Coupon '{code}' not found.");

        var tzId = await db.BusinessSettings.AsNoTracking()
            .Where(s => s.BusinessId == businessId)
            .Select(s => s.TimeZoneId)
            .FirstOrDefaultAsync(ct);
        var localToday = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve(tzId));

        var (ok, discount, reason) = EvaluateCoupon(coupon, request.OrderAmount, localToday);
        return new ValidateCouponResultDto(ok, coupon.Code, coupon.Title, discount, reason);
    }

    public static (bool IsValid, decimal DiscountAmount, string Message) EvaluateCoupon(
        Coupon coupon,
        decimal orderAmount,
        DateOnly localToday)
    {
        if (!coupon.IsActive)
            return (false, 0m, $"Coupon '{coupon.Code}' is currently inactive.");

        if (coupon.ValidFrom.HasValue && localToday < coupon.ValidFrom.Value)
            return (false, 0m, $"Coupon '{coupon.Code}' starts on {coupon.ValidFrom.Value:dd MMM yyyy}.");

        if (coupon.ValidUntil.HasValue && localToday > coupon.ValidUntil.Value)
            return (false, 0m, $"Coupon '{coupon.Code}' expired on {coupon.ValidUntil.Value:dd MMM yyyy}.");

        if (coupon.UsageLimit.HasValue && coupon.UsedCount >= coupon.UsageLimit.Value)
            return (false, 0m, $"Coupon '{coupon.Code}' has reached its maximum usage limit.");

        if (orderAmount < coupon.MinOrderAmount)
            return (false, 0m, $"Minimum order of ₹{coupon.MinOrderAmount:N2} required to use '{coupon.Code}'.");

        var discount = coupon.DiscountType == "Flat"
            ? coupon.DiscountValue
            : Math.Round(orderAmount * coupon.DiscountValue / 100m, 2, MidpointRounding.AwayFromZero);

        if (coupon.DiscountType == "Percent" && coupon.MaxDiscountAmount is > 0m)
            discount = Math.Min(discount, coupon.MaxDiscountAmount.Value);

        discount = Math.Min(Math.Round(orderAmount, 2), Math.Max(0m, Math.Round(discount, 2)));
        return (true, discount, $"Applied '{coupon.Code}' (-₹{discount:N2})");
    }

    private static string NormalizeCode(string code)
    {
        var clean = code.Trim().ToUpperInvariant();
        if (clean.Length < 2)
            throw new DomainException("Coupon code must be at least 2 characters.");
        return clean;
    }

    private static string NormalizeType(string discountType)
    {
        var clean = discountType.Trim();
        if (string.Equals(clean, "Flat", StringComparison.OrdinalIgnoreCase)) return "Flat";
        if (string.Equals(clean, "Percent", StringComparison.OrdinalIgnoreCase)) return "Percent";
        throw new DomainException("DiscountType must be 'Percent' or 'Flat'.");
    }

    private static void ValidateSaveFields(SaveCouponRequest request, string discountType)
    {
        if (discountType == "Percent" && request.DiscountValue > 100m)
            throw new DomainException("Percentage discount cannot exceed 100%.");
        if (request.ValidFrom.HasValue && request.ValidUntil.HasValue && request.ValidUntil.Value < request.ValidFrom.Value)
            throw new DomainException("Valid Until date must be on or after Valid From date.");
    }

    private static CouponDto Map(Coupon c) => new(
        c.Id,
        c.Code,
        c.Title,
        c.DiscountType,
        c.DiscountValue,
        c.MinOrderAmount,
        c.MaxDiscountAmount,
        c.ValidFrom,
        c.ValidUntil,
        c.UsageLimit,
        c.UsedCount,
        c.IsActive,
        c.CreatedAt);
}
