using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface ITenantUserService
{
    Task<IReadOnlyList<TenantUserDto>> GetAllAsync(CancellationToken ct = default);
    Task<TenantUserDto> CreateAsync(CreateTenantUserRequest request, CancellationToken ct = default);
    Task<TenantUserDto> UpdateStatusAsync(Guid id, UpdateUserStatusRequest request, CancellationToken ct = default);
}

public sealed class TenantUserService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IPasswordService passwordService,
    IAuditService auditService) : ITenantUserService
{
    public async Task<IReadOnlyList<TenantUserDto>> GetAllAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        var users = await db.Users
            .Where(u => u.BusinessId == businessId)
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .OrderBy(u => u.FullName)
            .ToListAsync(ct);

        return users.Select(Map).ToList();
    }

    public async Task<TenantUserDto> CreateAsync(CreateTenantUserRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        if (request.Role != RoleNames.Manager && request.Role != RoleNames.Cashier)
        {
            throw new DomainException("Staff users can only be assigned Manager or Cashier roles.");
        }

        var activeSub = await db.Subscriptions
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(s => s.Status == SubscriptionStatus.Active || s.Status == SubscriptionStatus.Trial, ct);

        if (activeSub is not null)
        {
            var currentUserCount = await db.Users.CountAsync(u => u.BusinessId == businessId && u.IsActive, ct);
            if (currentUserCount >= activeSub.Plan.MaxUsers)
            {
                throw new DomainException(
                    $"Active user limit ({activeSub.Plan.MaxUsers}) reached for your {activeSub.Plan.Name} plan.");
            }
        }

        var email = request.Email.Trim().ToLowerInvariant();
        if (await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Email == email, ct))
        {
            throw new ConflictException("An account with this email already exists.");
        }

        var role = await db.Roles.FirstOrDefaultAsync(r => r.Name == request.Role, ct)
            ?? throw new NotFoundException($"Role '{request.Role}' not found.");

        var user = new User
        {
            BusinessId = businessId,
            FullName = request.FullName.Trim(),
            Email = email,
            Phone = request.Phone.Trim(),
            IsActive = true
        };
        user.PasswordHash = passwordService.HashPassword(user, request.Password);

        var userRole = new UserRole { UserId = user.Id, RoleId = role.Id, Role = role };
        user.UserRoles.Add(userRole);

        db.Users.Add(user);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("StaffUserCreated", nameof(User), user.Id.ToString(), null,
            new { user.FullName, user.Email, Role = request.Role }, businessId, ct);

        return Map(user);
    }

    public async Task<TenantUserDto> UpdateStatusAsync(Guid id, UpdateUserStatusRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var currentUserId = tenantContext.RequireUserId();

        if (id == currentUserId && !request.IsActive)
        {
            throw new DomainException("You cannot deactivate your own account.");
        }

        var user = await db.Users
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == id && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User not found in your business.");

        user.IsActive = request.IsActive;
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("StaffUserStatusUpdated", nameof(User), user.Id.ToString(),
            null, new { user.Email, user.IsActive }, businessId, ct);

        return Map(user);
    }

    private static TenantUserDto Map(User u) => new(
        u.Id,
        u.FullName,
        u.Email,
        u.Phone,
        u.UserRoles.Select(ur => ur.Role.Name).FirstOrDefault() ?? RoleNames.Cashier,
        u.IsActive,
        u.LastLoginAt,
        u.CreatedAt);
}

public interface ITenantSubscriptionService
{
    Task<TenantSubscriptionDto> GetCurrentAsync(CancellationToken ct = default);
    Task<IReadOnlyList<SubscriptionPlanDto>> GetAvailablePlansAsync(CancellationToken ct = default);
    Task<TenantSubscriptionDto> ChangePlanAsync(ChangePlanRequest request, CancellationToken ct = default);
}

public sealed class TenantSubscriptionService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : ITenantSubscriptionService
{
    public async Task<TenantSubscriptionDto> GetCurrentAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        var sub = await db.Subscriptions
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("No subscription found for this business.");

        var userCount = await db.Users.CountAsync(u => u.BusinessId == businessId && u.IsActive, ct);
        var productCount = await db.Products.CountAsync(p => p.IsActive, ct);

        return new TenantSubscriptionDto(
            sub.Id,
            sub.Plan.Code,
            sub.Plan.Name,
            sub.Plan.MonthlyPrice,
            sub.Plan.MaxUsers,
            sub.Plan.MaxProducts,
            sub.Status.ToString(),
            sub.StartDate,
            sub.EndDate,
            sub.AutoRenew,
            userCount,
            productCount);
    }

    public async Task<IReadOnlyList<SubscriptionPlanDto>> GetAvailablePlansAsync(CancellationToken ct = default)
    {
        var plans = await db.SubscriptionPlans
            .Where(p => p.IsActive)
            .OrderBy(p => p.MonthlyPrice)
            .ToListAsync(ct);

        return plans.Select(MapPlan).ToList();
    }

    public async Task<TenantSubscriptionDto> ChangePlanAsync(ChangePlanRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var code = request.PlanCode.Trim().ToUpperInvariant();

        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Code == code && p.IsActive, ct)
            ?? throw new NotFoundException("Requested subscription plan not found.");

        var current = await db.Subscriptions
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(ct);

        var oldPlan = current?.Plan.Code;

        if (current is not null)
        {
            current.PlanId = plan.Id;
            current.Status = SubscriptionStatus.Active;
            current.StartDate = DateTime.UtcNow;
            current.EndDate = DateTime.UtcNow.AddMonths(1);
            current.AmountPaid = plan.MonthlyPrice;
        }
        else
        {
            current = new Subscription
            {
                BusinessId = businessId,
                PlanId = plan.Id,
                Status = SubscriptionStatus.Active,
                StartDate = DateTime.UtcNow,
                EndDate = DateTime.UtcNow.AddMonths(1),
                AmountPaid = plan.MonthlyPrice,
                AutoRenew = true
            };
            db.Subscriptions.Add(current);
        }

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("SubscriptionPlanChanged", nameof(Subscription), current.Id.ToString(),
            new { Plan = oldPlan }, new { Plan = plan.Code, plan.MonthlyPrice }, businessId, ct);

        return await GetCurrentAsync(ct);
    }

    internal static SubscriptionPlanDto MapPlan(SubscriptionPlan p)
    {
        var features = JsonSerializer.Deserialize<List<string>>(p.FeaturesJson) ?? [];
        return new SubscriptionPlanDto(p.Id, p.Code, p.Name, p.MonthlyPrice, p.MaxUsers, p.MaxProducts, features, p.IsActive);
    }
}

