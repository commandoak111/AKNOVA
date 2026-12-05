using System.Text;
using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;
public interface ISuperAdminService
{
    Task<PlatformStatsDto> GetStatsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<AdminBusinessDto>> GetBusinessesAsync(CancellationToken ct = default);
    Task<AdminBusinessDetailDto> GetBusinessDetailAsync(Guid businessId, CancellationToken ct = default);
    Task<AdminBusinessDto> UpdateBusinessStatusAsync(Guid businessId, UpdateBusinessStatusRequest request, CancellationToken ct = default);
    Task<AdminBusinessDetailDto> UpdateBusinessControlsAsync(Guid businessId, UpdateAdminBusinessControlsRequest request, CancellationToken ct = default);
    Task<AdminBusinessDetailDto> UpdateBusinessSubscriptionAsync(Guid businessId, UpdateAdminBusinessSubscriptionRequest request, CancellationToken ct = default);
    Task<AdminBusinessDetailDto> UpdateBusinessSettingsAsync(Guid businessId, UpdateBusinessSettingsRequest request, CancellationToken ct = default);
    Task<AdminClientUserDto> UpdateClientUserStatusAsync(Guid businessId, Guid userId, UpdateUserStatusRequest request, CancellationToken ct = default);
    Task<AdminClientUserDto> ResetClientUserPasswordAsync(Guid businessId, Guid userId, ResetUserPasswordRequest request, CancellationToken ct = default);
    Task<AdminClientUserDto> UpdateClientUserAccessAsync(Guid businessId, Guid userId, UpdateAdminClientUserAccessRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<AdminSubscriptionDto>> GetSubscriptionsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<SubscriptionPlanDto>> GetPlansAsync(CancellationToken ct = default);
    Task<IReadOnlyList<AdminFeatureModuleDto>> GetFeatureModulesAsync(CancellationToken ct = default);
    Task<SubscriptionPlanDto> CreatePlanAsync(SaveSubscriptionPlanRequest request, CancellationToken ct = default);
    Task<SubscriptionPlanDto> UpdatePlanAsync(Guid planId, SaveSubscriptionPlanRequest request, CancellationToken ct = default);
}

public sealed class SuperAdminService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService,
    IPasswordService? passwordService = null,
    ISessionValidationCache? sessionCache = null) : ISuperAdminService
{
    private void EnsureSuperAdmin()
    {
        if (!tenantContext.IsSuperAdmin)
            throw new ForbiddenAppException("SuperAdmin privileges are required.");
    }

    public async Task<PlatformStatsDto> GetStatsAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var totalBusinesses = await db.Businesses.CountAsync(ct);
        var activeBusinesses = await db.Businesses.CountAsync(b => b.IsActive, ct);
        var activeSubs = await db.Subscriptions.IgnoreQueryFilters()
            .CountAsync(s => s.Status == SubscriptionStatus.Active || s.Status == SubscriptionStatus.Trial, ct);
        var totalUsers = await db.Users.CountAsync(ct);
        var totalInvoices = await db.Invoices.IgnoreQueryFilters().CountAsync(ct);
        var billedVolume = await db.Invoices.IgnoreQueryFilters()
            .Where(i => i.Status != InvoiceStatus.Cancelled)
            .SumAsync(i => (decimal?)i.GrandTotal, ct) ?? 0m;
        var totalEnquiries = await db.Enquiries.CountAsync(ct);
        var openEnquiries = await db.Enquiries.CountAsync(e => e.Status != EnquiryStatus.Resolved, ct);

        return new PlatformStatsDto(
            totalBusinesses,
            activeBusinesses,
            activeSubs,
            totalUsers,
            totalInvoices,
            billedVolume,
            totalEnquiries,
            openEnquiries);
    }

    public async Task<IReadOnlyList<AdminBusinessDto>> GetBusinessesAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var businesses = await db.Businesses
            .AsNoTracking()
            .Include(b => b.Subscriptions)
                .ThenInclude(s => s.Plan)
            .OrderByDescending(b => b.CreatedAt)
            .Select(b => new
            {
                b.Id,
                b.Name,
                b.OwnerName,
                b.Email,
                b.Phone,
                b.City,
                b.State,
                b.IsActive,
                b.CreatedAt,
                b.MaxUsersOverride,
                b.MaxProductsOverride,
                b.DisabledModulesJson,
                b.AdminNotes,
                UserCount = b.Users.Count,
                LatestSub = b.Subscriptions.OrderByDescending(s => s.CreatedAt).Select(s => new
                {
                    PlanName = s.Plan.Name,
                    PlanCode = s.Plan.Code,
                    PlanDisabledModulesJson = s.Plan.DisabledModulesJson,
                    Status = s.Status.ToString(),
                    s.EndDate
                }).FirstOrDefault()
            })
            .ToListAsync(ct);

        var invoiceStats = await db.Invoices
            .IgnoreQueryFilters()
            .AsNoTracking()
            .GroupBy(i => i.BusinessId)
            .Select(g => new
            {
                BusinessId = g.Key,
                Count = g.Count(),
                Volume = g.Sum(i => i.Status != InvoiceStatus.Cancelled ? i.GrandTotal : 0m)
            })
            .ToDictionaryAsync(x => x.BusinessId, ct);

        var productCounts = await db.Products
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(p => p.IsActive)
            .GroupBy(p => p.BusinessId)
            .Select(g => new { BusinessId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.BusinessId, x => x.Count, ct);

        var branchCounts = await db.Branches
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(b => b.IsActive)
            .GroupBy(b => b.BusinessId)
            .Select(g => new { BusinessId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.BusinessId, x => x.Count, ct);

        return businesses.Select(b =>
        {
            var invStat = invoiceStats.GetValueOrDefault(b.Id);
            return new AdminBusinessDto(
                b.Id,
                b.Name,
                b.OwnerName,
                b.Email,
                b.Phone,
                b.City,
                b.State,
                b.IsActive,
                b.LatestSub?.PlanName,
                b.LatestSub?.Status,
                b.UserCount,
                invStat?.Count ?? 0,
                b.CreatedAt,
                b.LatestSub?.PlanCode,
                b.LatestSub?.EndDate,
                productCounts.GetValueOrDefault(b.Id, 0),
                branchCounts.GetValueOrDefault(b.Id, 0),
                invStat?.Volume ?? 0m,
                b.MaxUsersOverride,
                b.MaxProductsOverride,
                ParseDisabledModules(b.DisabledModulesJson)
                    .Concat(ParseDisabledModules(b.LatestSub?.PlanDisabledModulesJson))
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList(),
                b.AdminNotes);
        }).ToList();
    }

    public async Task<AdminBusinessDetailDto> GetBusinessDetailAsync(Guid businessId, CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var business = await db.Businesses
            .AsNoTracking()
            .Include(b => b.Settings)
            .Include(b => b.Subscriptions)
                .ThenInclude(s => s.Plan)
            .FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        var latestSub = business.Subscriptions.OrderByDescending(s => s.CreatedAt).FirstOrDefault();
        var disabled = ParseDisabledModules(business.DisabledModulesJson);
        var planDisabled = ParseDisabledModules(latestSub?.Plan.DisabledModulesJson);
        var disabledSet = disabled.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var planDisabledSet = planDisabled.ToHashSet(StringComparer.OrdinalIgnoreCase);

        var modules = RolePermissionCatalog.ClientFeatureOptions
            .Select(m => new AdminFeatureModuleDto(
                m.Key,
                m.Label,
                m.Description,
                !disabledSet.Contains(m.Key),
                planDisabledSet.Contains(m.Key)))
            .ToList();

        var users = await db.Users
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(u => u.BusinessId == businessId)
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .Include(u => u.AssignedBranch)
            .OrderBy(u => u.CreatedAt)
            .ToListAsync(ct);

        var branches = await db.Branches
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(b => b.BusinessId == businessId)
            .OrderByDescending(b => b.IsDefault)
            .ThenBy(b => b.Name)
            .ToListAsync(ct);

        var activeProducts = await db.Products.IgnoreQueryFilters().CountAsync(p => p.BusinessId == businessId && p.IsActive, ct);
        var totalInvoices = await db.Invoices.IgnoreQueryFilters().CountAsync(i => i.BusinessId == businessId, ct);
        var billedVolume = await db.Invoices.IgnoreQueryFilters()
            .Where(i => i.BusinessId == businessId && i.Status != InvoiceStatus.Cancelled)
            .SumAsync(i => (decimal?)i.GrandTotal, ct) ?? 0m;

        var activeUsers = users.Count(u => u.IsActive);
        var activeBranches = branches.Count(b => b.IsActive);
        var planMaxUsers = latestSub?.Plan.MaxUsers ?? 1;
        var planMaxProducts = latestSub?.Plan.MaxProducts ?? 250;

        var usage = new AdminClientUsageDto(
            activeUsers,
            users.Count,
            business.MaxUsersOverride ?? planMaxUsers,
            activeProducts,
            business.MaxProductsOverride ?? planMaxProducts,
            activeBranches,
            totalInvoices,
            billedVolume);

        AdminClientSubscriptionDetailDto? subDto = latestSub is null
            ? null
            : new AdminClientSubscriptionDetailDto(
                latestSub.Id,
                latestSub.Plan.Code,
                latestSub.Plan.Name,
                latestSub.Plan.MonthlyPrice,
                latestSub.Status.ToString(),
                latestSub.StartDate,
                latestSub.EndDate,
                latestSub.AutoRenew,
                latestSub.Plan.MaxUsers,
                latestSub.Plan.MaxProducts);

        var s = business.Settings;
        var settingsDto = s is null ? null : BusinessSettingsService.Map(s);

        return new AdminBusinessDetailDto(
            business.Id,
            business.Name,
            business.OwnerName,
            business.Email,
            business.Phone,
            business.City,
            business.State,
            business.IsActive,
            business.CreatedAt,
            business.MaxUsersOverride,
            business.MaxProductsOverride,
            business.AdminNotes,
            disabled,
            modules,
            usage,
            subDto,
            settingsDto,
            users.Select(u => MapAdminClientUser(u, u.AssignedBranch?.Name)).ToList(),
            branches.Select(b => new AdminClientBranchDto(b.Id, b.Name, b.Code, b.Address, b.Phone, b.IsDefault, b.IsActive)).ToList());
    }

    public async Task<AdminBusinessDto> UpdateBusinessStatusAsync(Guid businessId, UpdateBusinessStatusRequest request, CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var business = await db.Businesses
            .Include(b => b.Users)
            .Include(b => b.Subscriptions)
                .ThenInclude(s => s.Plan)
            .FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        business.IsActive = request.IsActive;
        await db.SaveChangesAsync(ct);

        await InvalidateBusinessSessionsAsync(business.Id, revokeTokens: !request.IsActive, ct);
        await auditService.LogAsync("BusinessStatusUpdated", nameof(Business), business.Id.ToString(),
            null, new { business.Name, business.IsActive }, business.Id, ct);

        var latestSub = business.Subscriptions.OrderByDescending(s => s.CreatedAt).FirstOrDefault();
        var invoiceCount = await db.Invoices.IgnoreQueryFilters().CountAsync(i => i.BusinessId == business.Id, ct);
        var billedVolume = await db.Invoices.IgnoreQueryFilters()
            .Where(i => i.BusinessId == business.Id && i.Status != InvoiceStatus.Cancelled)
            .SumAsync(i => (decimal?)i.GrandTotal, ct) ?? 0m;
        var productCount = await db.Products.IgnoreQueryFilters().CountAsync(p => p.BusinessId == business.Id && p.IsActive, ct);
        var branchCount = await db.Branches.IgnoreQueryFilters().CountAsync(b => b.BusinessId == business.Id && b.IsActive, ct);

        return new AdminBusinessDto(
            business.Id,
            business.Name,
            business.OwnerName,
            business.Email,
            business.Phone,
            business.City,
            business.State,
            business.IsActive,
            latestSub?.Plan.Name,
            latestSub?.Status.ToString(),
            business.Users.Count,
            invoiceCount,
            business.CreatedAt,
            latestSub?.Plan.Code,
            latestSub?.EndDate,
            productCount,
            branchCount,
            billedVolume,
            business.MaxUsersOverride,
            business.MaxProductsOverride,
            ParseDisabledModules(business.DisabledModulesJson)
                .Concat(ParseDisabledModules(latestSub?.Plan.DisabledModulesJson))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList(),
            business.AdminNotes);
    }

    public async Task<AdminBusinessDetailDto> UpdateBusinessControlsAsync(
        Guid businessId,
        UpdateAdminBusinessControlsRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        if (await db.Businesses.AnyAsync(b => b.Id != businessId && b.Email == normalizedEmail, ct))
            throw new ConflictException($"Another business already uses email '{normalizedEmail}'.");

        var validKeys = RolePermissionCatalog.ClientFeatureOptions
            .Select(m => m.Key)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var disabledList = (request.DisabledModules ?? [])
            .Where(k => !string.IsNullOrWhiteSpace(k) && validKeys.Contains(k.Trim()))
            .Select(k => k.Trim().ToLowerInvariant())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var wasActive = business.IsActive;
        business.Name = request.Name.Trim();
        business.OwnerName = request.OwnerName.Trim();
        business.Email = normalizedEmail;
        business.Phone = request.Phone.Trim();
        business.City = request.City.Trim();
        business.State = request.State.Trim();
        business.IsActive = request.IsActive;
        business.MaxUsersOverride = request.MaxUsersOverride;
        business.MaxProductsOverride = request.MaxProductsOverride;
        business.DisabledModulesJson = JsonSerializer.Serialize(disabledList);
        business.AdminNotes = string.IsNullOrWhiteSpace(request.AdminNotes) ? null : request.AdminNotes.Trim();

        await db.SaveChangesAsync(ct);
        await InvalidateBusinessSessionsAsync(businessId, revokeTokens: wasActive && !request.IsActive, ct);

        await auditService.LogAsync("AdminBusinessControlsUpdated", nameof(Business), business.Id.ToString(),
            null,
            new { business.Name, business.IsActive, business.MaxUsersOverride, business.MaxProductsOverride, DisabledModules = disabledList },
            businessId,
            ct);

        return await GetBusinessDetailAsync(businessId, ct);
    }

    public async Task<AdminBusinessDetailDto> UpdateBusinessSubscriptionAsync(
        Guid businessId,
        UpdateAdminBusinessSubscriptionRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        if (request.EndDate < request.StartDate)
            throw new DomainException("Subscription end date must be on or after start date.");

        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        var planCode = request.PlanCode.Trim().ToUpperInvariant();
        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Code == planCode, ct)
            ?? throw new NotFoundException($"Subscription plan '{planCode}' not found.");

        var sub = await db.Subscriptions
            .IgnoreQueryFilters()
            .Where(s => s.BusinessId == business.Id)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (sub is null)
        {
            sub = new Subscription
            {
                BusinessId = business.Id,
                PlanId = plan.Id,
                Status = request.Status,
                StartDate = request.StartDate.ToUniversalTime(),
                EndDate = request.EndDate.ToUniversalTime(),
                AmountPaid = plan.MonthlyPrice,
                AutoRenew = request.AutoRenew
            };
            db.Subscriptions.Add(sub);
        }
        else
        {
            sub.PlanId = plan.Id;
            sub.Status = request.Status;
            sub.StartDate = request.StartDate.ToUniversalTime();
            sub.EndDate = request.EndDate.ToUniversalTime();
            sub.AutoRenew = request.AutoRenew;
        }

        await db.SaveChangesAsync(ct);
        await InvalidateBusinessSessionsAsync(businessId, revokeTokens: false, ct);
        await auditService.LogAsync("AdminBusinessSubscriptionUpdated", nameof(Subscription), sub.Id.ToString(),
            null, new { plan.Code, request.Status, sub.StartDate, sub.EndDate, sub.AutoRenew }, businessId, ct);

        return await GetBusinessDetailAsync(businessId, ct);
    }

    public async Task<AdminBusinessDetailDto> UpdateBusinessSettingsAsync(
        Guid businessId,
        UpdateBusinessSettingsRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        BusinessSettingsService.ValidateRequest(request);

        var settings = await db.BusinessSettings
            .IgnoreQueryFilters()
            .Include(s => s.Business)
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");

        BusinessSettingsService.ApplyUpdate(settings, request);

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("AdminBusinessSettingsUpdated", nameof(BusinessSettings), settings.Id.ToString(),
            null, new { settings.BusinessDisplayName, settings.IsGstRegistered, settings.Gstin, settings.TimeZoneId }, businessId, ct);

        return await GetBusinessDetailAsync(businessId, ct);
    }

    public async Task<AdminClientUserDto> UpdateClientUserStatusAsync(
        Guid businessId,
        Guid userId,
        UpdateUserStatusRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .Include(u => u.AssignedBranch)
            .FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User account not found in this business.");

        user.IsActive = request.IsActive;
        user.TokenVersion += 1;
        await AuthService.RevokeAllRefreshTokensAsync(db, user.Id, ct);
        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("AdminClientUserStatusUpdated", nameof(User), user.Id.ToString(),
            null, new { user.Email, user.IsActive }, businessId, ct);

        return MapAdminClientUser(user, user.AssignedBranch?.Name);
    }

    public async Task<AdminClientUserDto> ResetClientUserPasswordAsync(
        Guid businessId,
        Guid userId,
        ResetUserPasswordRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        if (passwordService is null)
            throw new DomainException("Password hashing service unavailable.");

        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .Include(u => u.AssignedBranch)
            .FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User account not found in this business.");

        user.PasswordHash = passwordService.HashPassword(user, request.NewPassword);
        user.PasswordResetTokenHash = null;
        user.PasswordResetExpiresAt = null;
        user.TokenVersion += 1;
        await AuthService.RevokeAllRefreshTokensAsync(db, user.Id, ct);
        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("AdminClientUserPasswordReset", nameof(User), user.Id.ToString(),
            null, new { user.Email }, businessId, ct);

        return MapAdminClientUser(user, user.AssignedBranch?.Name);
    }

    public async Task<AdminClientUserDto> UpdateClientUserAccessAsync(
        Guid businessId,
        Guid userId,
        UpdateAdminClientUserAccessRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User account not found in this business.");

        var requestedRole = request.Role.Trim();
        var role = await db.Roles
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(r =>
                (r.BusinessId == null || r.BusinessId == businessId) &&
                r.Name.ToLower() == requestedRole.ToLower() &&
                r.Name != RoleNames.SuperAdmin, ct)
            ?? throw new DomainException($"Role '{requestedRole}' is invalid or cannot be assigned.");

        string? branchName = null;
        if (request.AssignedBranchId.HasValue)
        {
            branchName = await db.Branches
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(b => b.Id == request.AssignedBranchId.Value && b.BusinessId == businessId && b.IsActive)
                .Select(b => b.Name)
                .FirstOrDefaultAsync(ct)
                ?? throw new NotFoundException("Assigned store branch not found in this business.");
        }

        foreach (var existing in user.UserRoles.ToList())
        {
            db.UserRoles.Remove(existing);
        }
        db.UserRoles.Add(new UserRole { UserId = user.Id, RoleId = role.Id });

        user.AssignedBranchId = request.AssignedBranchId;
        if (request.EmailVerified.HasValue)
        {
            user.EmailVerified = request.EmailVerified.Value;
        }
        if (!string.IsNullOrWhiteSpace(request.CounterPin) && passwordService is not null)
        {
            user.CounterPinHash = passwordService.HashPassword(user, request.CounterPin.Trim());
        }
        user.TokenVersion += 1;

        await AuthService.RevokeAllRefreshTokensAsync(db, user.Id, ct);
        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("AdminClientUserAccessUpdated", nameof(User), user.Id.ToString(),
            null, new { user.Email, Role = role.Name, user.AssignedBranchId, user.EmailVerified }, businessId, ct);

        return new AdminClientUserDto(
            user.Id,
            user.FullName,
            user.Email,
            user.Phone,
            role.Name,
            user.IsActive,
            user.EmailVerified,
            user.LastLoginAt,
            user.CreatedAt,
            user.AssignedBranchId,
            branchName);
    }

    private async Task InvalidateBusinessSessionsAsync(Guid businessId, bool revokeTokens, CancellationToken ct)
    {
        var users = await db.Users.IgnoreQueryFilters()
            .Where(u => u.BusinessId == businessId)
            .ToListAsync(ct);

        if (revokeTokens && users.Count > 0)
        {
            var userIds = users.Select(u => u.Id).ToList();
            foreach (var u in users)
            {
                u.TokenVersion += 1;
            }
            var activeTokens = await db.RefreshTokens
                .Where(rt => userIds.Contains(rt.UserId) && rt.RevokedAt == null)
                .ToListAsync(ct);
            var now = DateTime.UtcNow;
            foreach (var rt in activeTokens)
            {
                rt.RevokedAt = now;
            }
            await db.SaveChangesAsync(ct);
        }

        if (sessionCache is not null)
        {
            foreach (var u in users) sessionCache.Invalidate(u.Id);
        }
    }

    private static AdminClientUserDto MapAdminClientUser(User u, string? assignedBranchName) => new(
        u.Id,
        u.FullName,
        u.Email,
        u.Phone,
        u.UserRoles.Select(ur => ur.Role.Name).FirstOrDefault() ?? RoleNames.Cashier,
        u.IsActive,
        u.EmailVerified,
        u.LastLoginAt,
        u.CreatedAt,
        u.AssignedBranchId,
        assignedBranchName);

    private static IReadOnlyList<string> ParseDisabledModules(string? json) =>
        RolePermissionService.ParseModuleKeys(json);

    private static IReadOnlyList<string> SanitizeModuleKeys(IReadOnlyList<string>? keys)
    {
        if (keys is null || keys.Count == 0) return [];
        var validKeys = RolePermissionCatalog.ClientFeatureOptions
            .Select(m => m.Key)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        return keys
            .Where(k => !string.IsNullOrWhiteSpace(k) && validKeys.Contains(k.Trim()))
            .Select(k => k.Trim().ToLowerInvariant())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private async Task InvalidatePlanSessionsAsync(Guid planId, CancellationToken ct)
    {
        if (sessionCache is null) return;
        var bizIds = await db.Subscriptions
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(s => s.PlanId == planId)
            .Select(s => s.BusinessId)
            .Distinct()
            .ToListAsync(ct);

        if (bizIds.Count == 0) return;
        var userIds = await db.Users
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(u => u.BusinessId.HasValue && bizIds.Contains(u.BusinessId.Value))
            .Select(u => u.Id)
            .ToListAsync(ct);

        foreach (var uid in userIds) sessionCache.Invalidate(uid);
    }

    public async Task<IReadOnlyList<AdminSubscriptionDto>> GetSubscriptionsAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        return await db.Subscriptions
            .IgnoreQueryFilters()
            .Include(s => s.Business)
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .Select(s => new AdminSubscriptionDto(
                s.Id,
                s.BusinessId,
                s.Business.Name,
                s.Plan.Name,
                s.Plan.Code,
                s.Plan.MonthlyPrice,
                s.Status.ToString(),
                s.StartDate,
                s.EndDate,
                s.AutoRenew))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<SubscriptionPlanDto>> GetPlansAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var plans = await db.SubscriptionPlans.OrderBy(p => p.MonthlyPrice).ToListAsync(ct);
        return plans.Select(TenantSubscriptionService.MapPlan).ToList();
    }

    public Task<IReadOnlyList<AdminFeatureModuleDto>> GetFeatureModulesAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        IReadOnlyList<AdminFeatureModuleDto> modules = RolePermissionCatalog.ClientFeatureOptions
            .Select(m => new AdminFeatureModuleDto(m.Key, m.Label, m.Description, true))
            .ToList();
        return Task.FromResult(modules);
    }

    public async Task<SubscriptionPlanDto> CreatePlanAsync(SaveSubscriptionPlanRequest request, CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.SubscriptionPlans.AnyAsync(p => p.Code == code, ct))
            throw new ConflictException($"Plan code '{code}' already exists.");

        var disabledModules = SanitizeModuleKeys(request.DisabledModules);
        var plan = new SubscriptionPlan
        {
            Code = code,
            Name = request.Name.Trim(),
            MonthlyPrice = request.MonthlyPrice,
            MaxUsers = request.MaxUsers,
            MaxProducts = request.MaxProducts,
            FeaturesJson = JsonSerializer.Serialize(request.Features),
            DisabledModulesJson = JsonSerializer.Serialize(disabledModules),
            IsActive = request.IsActive
        };

        db.SubscriptionPlans.Add(plan);
        await db.SaveChangesAsync(ct);
        return TenantSubscriptionService.MapPlan(plan);
    }

    public async Task<SubscriptionPlanDto> UpdatePlanAsync(Guid planId, SaveSubscriptionPlanRequest request, CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Id == planId, ct)
            ?? throw new NotFoundException("Subscription plan not found.");

        var disabledModules = SanitizeModuleKeys(request.DisabledModules);
        plan.Name = request.Name.Trim();
        plan.MonthlyPrice = request.MonthlyPrice;
        plan.MaxUsers = request.MaxUsers;
        plan.MaxProducts = request.MaxProducts;
        plan.FeaturesJson = JsonSerializer.Serialize(request.Features);
        plan.DisabledModulesJson = JsonSerializer.Serialize(disabledModules);
        plan.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);
        await InvalidatePlanSessionsAsync(plan.Id, ct);
        await auditService.LogAsync("SubscriptionPlanUpdated", nameof(SubscriptionPlan), plan.Id.ToString(),
            null, new { plan.Code, plan.MonthlyPrice, plan.MaxUsers, plan.MaxProducts, plan.IsActive, DisabledModules = disabledModules }, null, ct);

        return TenantSubscriptionService.MapPlan(plan);
    }
}

