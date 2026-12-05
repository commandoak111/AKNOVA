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
    Task<UserSeatUsageDto> GetSeatUsageAsync(CancellationToken ct = default);
    Task<IReadOnlyList<CounterRosterUserDto>> GetCounterRosterAsync(CancellationToken ct = default);
    Task<StaffActivitySummaryDto> GetActivityAsync(Guid id, CancellationToken ct = default);
    Task<TenantUserDto> CreateAsync(CreateTenantUserRequest request, CancellationToken ct = default);
    Task<TenantUserDto> UpdateAsync(Guid id, UpdateTenantUserRequest request, CancellationToken ct = default);
    Task<TenantUserDto> ResetPasswordAsync(Guid id, ResetUserPasswordRequest request, CancellationToken ct = default);
    Task<TenantUserDto> UpdateStatusAsync(Guid id, UpdateUserStatusRequest request, CancellationToken ct = default);
}

public sealed class TenantUserService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IPasswordService passwordService,
    IAuditService auditService,
    ISessionValidationCache? sessionCache = null) : ITenantUserService
{
    public async Task<IReadOnlyList<TenantUserDto>> GetAllAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        var users = await db.Users
            .AsNoTracking()
            .Where(u => u.BusinessId == businessId)
            .Include(u => u.AssignedBranch)
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .OrderBy(u => u.FullName)
            .ToListAsync(ct);

        return users.Select(Map).ToList();
    }

    public async Task<UserSeatUsageDto> GetSeatUsageAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var activeCount = await db.Users.CountAsync(u => u.BusinessId == businessId && u.IsActive, ct);
        var activeSub = await db.Subscriptions
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(s => s.Status == SubscriptionStatus.Active || s.Status == SubscriptionStatus.Trial, ct);

        var maxUsersOverride = await db.Businesses.AsNoTracking()
            .Where(b => b.Id == businessId)
            .Select(b => b.MaxUsersOverride)
            .FirstOrDefaultAsync(ct);

        return new UserSeatUsageDto(
            activeCount,
            maxUsersOverride ?? activeSub?.Plan.MaxUsers ?? int.MaxValue,
            activeSub?.Plan.Name ?? "Default");
    }

    public async Task<IReadOnlyList<CounterRosterUserDto>> GetCounterRosterAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var users = await db.Users
            .AsNoTracking()
            .Where(u => u.BusinessId == businessId && u.IsActive && u.CounterPinHash != null)
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .OrderBy(u => u.FullName)
            .ToListAsync(ct);

        return users.Select(u => new CounterRosterUserDto(
            u.Id,
            u.FullName,
            u.UserRoles.Select(ur => ur.Role.Name).FirstOrDefault() ?? RoleNames.Cashier)).ToList();
    }

    public async Task<StaffActivitySummaryDto> GetActivityAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var user = await db.Users
            .AsNoTracking()
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == id && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User not found in your business.");

        var invoiceQuery = db.Invoices
            .AsNoTracking()
            .Where(i => i.CreatedByUserId == id && i.Status != InvoiceStatus.Cancelled);

        var invoiceStats = await invoiceQuery
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Count = g.Count(),
                Volume = g.Sum(i => i.GrandTotal - i.ReturnedAmount)
            })
            .FirstOrDefaultAsync(ct);

        var recentInvoices = await invoiceQuery
            .OrderByDescending(i => i.InvoiceDate)
            .Take(10)
            .Select(i => new StaffRecentInvoiceDto(i.Id, i.InvoiceNumber, i.InvoiceDate, i.GrandTotal, i.Status.ToString()))
            .ToListAsync(ct);

        var shiftCount = await db.ShiftCloses
            .AsNoTracking()
            .CountAsync(s => s.ClosedByUserId == id, ct);

        var recentShifts = await db.ShiftCloses
            .AsNoTracking()
            .Where(s => s.ClosedByUserId == id)
            .OrderByDescending(s => s.ClosedAt)
            .Take(8)
            .Select(s => new StaffRecentShiftDto(s.Id, s.ClosedAt, s.ExpectedCash, s.CountedCash, s.Variance))
            .ToListAsync(ct);

        var roleName = user.UserRoles.Select(ur => ur.Role.Name).FirstOrDefault() ?? RoleNames.Cashier;

        return new StaffActivitySummaryDto(
            user.Id,
            user.FullName,
            roleName,
            invoiceStats?.Count ?? 0,
            Math.Max(0m, invoiceStats?.Volume ?? 0m),
            shiftCount,
            recentInvoices,
            recentShifts);
    }

    public async Task<TenantUserDto> CreateAsync(CreateTenantUserRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var role = await ResolveAssignableRoleAsync(businessId, request.Role, ct);
        await EnsureSeatCapacityAsync(businessId, ct);

        var email = request.Email.Trim().ToLowerInvariant();
        if (await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Email == email, ct))
        {
            throw new ConflictException("An account with this email already exists.");
        }

        var branchName = await ResolveAssignedBranchNameAsync(request.AssignedBranchId, ct);

        var user = new User
        {
            BusinessId = businessId,
            AssignedBranchId = request.AssignedBranchId,
            FullName = request.FullName.Trim(),
            Email = email,
            Phone = request.Phone.Trim(),
            IsActive = true
        };
        user.PasswordHash = passwordService.HashPassword(user, request.Password);
        if (!string.IsNullOrWhiteSpace(request.CounterPin))
        {
            user.CounterPinHash = passwordService.HashPassword(user, request.CounterPin.Trim());
        }

        var userRole = new UserRole { UserId = user.Id, RoleId = role.Id, Role = role };
        user.UserRoles.Add(userRole);

        db.Users.Add(user);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("StaffUserCreated", nameof(User), user.Id.ToString(), null,
            new { user.FullName, user.Email, Role = role.Name, AssignedBranch = branchName }, businessId, ct);

        return MapWithBranchName(user, branchName);
    }

    public async Task<TenantUserDto> UpdateAsync(Guid id, UpdateTenantUserRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var currentUserId = tenantContext.RequireUserId();
        var nextRole = await ResolveAssignableRoleAsync(businessId, request.Role, ct);

        var user = await db.Users
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == id && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User not found in your business.");

        var existingRole = user.UserRoles.Select(ur => ur.Role.Name).FirstOrDefault() ?? RoleNames.Cashier;
        if (existingRole == RoleNames.BusinessOwner)
        {
            throw new DomainException("The primary Business Owner role cannot be changed here.");
        }

        if (id == currentUserId && !string.Equals(existingRole, nextRole.Name, StringComparison.Ordinal))
        {
            throw new DomainException("You cannot change your own role.");
        }

        var roleChanged = !string.Equals(existingRole, nextRole.Name, StringComparison.Ordinal);
        if (roleChanged)
        {
            foreach (var oldRole in user.UserRoles.ToList())
            {
                db.UserRoles.Remove(oldRole);
            }
            user.UserRoles.Add(new UserRole { UserId = user.Id, RoleId = nextRole.Id, Role = nextRole });
            user.TokenVersion += 1;
            await AuthService.RevokeAllRefreshTokensAsync(db, user.Id, ct);
        }

        var branchName = await ResolveAssignedBranchNameAsync(request.AssignedBranchId, ct);

        user.FullName = request.FullName.Trim();
        user.Phone = request.Phone.Trim();
        user.AssignedBranchId = request.AssignedBranchId;
        if (!string.IsNullOrWhiteSpace(request.CounterPin))
        {
            user.CounterPinHash = passwordService.HashPassword(user, request.CounterPin.Trim());
        }

        await db.SaveChangesAsync(ct);
        if (roleChanged)
        {
            sessionCache?.Invalidate(user.Id);
        }
        await auditService.LogAsync("StaffUserUpdated", nameof(User), user.Id.ToString(), null,
            new { user.FullName, user.Phone, OldRole = existingRole, NewRole = nextRole.Name, AssignedBranch = branchName }, businessId, ct);

        return MapWithBranchName(user, branchName);
    }

    public async Task<TenantUserDto> ResetPasswordAsync(Guid id, ResetUserPasswordRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var user = await db.Users
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == id && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User not found in your business.");

        if (user.UserRoles.Any(ur => ur.Role.Name == RoleNames.BusinessOwner))
        {
            throw new ForbiddenAppException("The primary Business Owner password cannot be reset by staff.");
        }

        user.PasswordHash = passwordService.HashPassword(user, request.NewPassword);
        user.TokenVersion += 1;
        await AuthService.RevokeAllRefreshTokensAsync(db, user.Id, ct);
        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("StaffPasswordReset", nameof(User), user.Id.ToString(), null,
            new { user.Email }, businessId, ct);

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

        if (user.UserRoles.Any(ur => ur.Role.Name == RoleNames.BusinessOwner))
        {
            throw new ForbiddenAppException("The primary Business Owner account cannot be deactivated here.");
        }

        if (!user.IsActive && request.IsActive)
        {
            await EnsureSeatCapacityAsync(businessId, ct);
        }

        if (user.IsActive && !request.IsActive)
        {
            user.TokenVersion += 1;
            await AuthService.RevokeAllRefreshTokensAsync(db, user.Id, ct);
        }

        user.IsActive = request.IsActive;
        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("StaffUserStatusUpdated", nameof(User), user.Id.ToString(),
            null, new { user.Email, user.IsActive }, businessId, ct);

        return Map(user);
    }

    private async Task<Role> ResolveAssignableRoleAsync(Guid businessId, string roleName, CancellationToken ct)
    {
        var trimmed = roleName?.Trim() ?? string.Empty;
        if (string.Equals(trimmed, RoleNames.SuperAdmin, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(trimmed, RoleNames.BusinessOwner, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainException("Staff users cannot be assigned SuperAdmin or BusinessOwner roles.");
        }

        var role = await db.Roles.FirstOrDefaultAsync(
            r => r.Name.ToLower() == trimmed.ToLower() && (r.BusinessId == null || r.BusinessId == businessId),
            ct);

        return role ?? throw new DomainException($"Role '{trimmed}' does not exist in your business.");
    }

    private async Task EnsureSeatCapacityAsync(Guid businessId, CancellationToken ct)
    {
        var latestSub = await db.Subscriptions
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (latestSub is not null &&
            latestSub.Status != SubscriptionStatus.Active &&
            latestSub.Status != SubscriptionStatus.Trial)
        {
            throw new DomainException("An active or trial subscription is required to add or reactivate staff.");
        }

        var maxUsersOverride = await db.Businesses.AsNoTracking()
            .Where(b => b.Id == businessId)
            .Select(b => b.MaxUsersOverride)
            .FirstOrDefaultAsync(ct);

        var effectiveMaxUsers = maxUsersOverride ?? latestSub?.Plan.MaxUsers;
        if (!effectiveMaxUsers.HasValue) return;

        var currentUserCount = await db.Users.CountAsync(u => u.BusinessId == businessId && u.IsActive, ct);
        if (currentUserCount >= effectiveMaxUsers.Value)
        {
            throw new DomainException(
                $"Active user limit ({effectiveMaxUsers.Value}) reached for your {latestSub?.Plan.Name ?? "workspace"} plan.");
        }
    }

    private async Task<string?> ResolveAssignedBranchNameAsync(Guid? branchId, CancellationToken ct)
    {
        if (!branchId.HasValue) return null;
        return await db.Branches.AsNoTracking()
            .Where(b => b.Id == branchId.Value && b.IsActive)
            .Select(b => b.Name)
            .FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Assigned store branch was not found or is inactive.");
    }

    private static TenantUserDto Map(User u) => MapWithBranchName(u, u.AssignedBranch?.Name);

    private static TenantUserDto MapWithBranchName(User u, string? assignedBranchName) => new(
        u.Id,
        u.FullName,
        u.Email,
        u.Phone,
        u.UserRoles.Select(ur => ur.Role.Name).FirstOrDefault() ?? RoleNames.Cashier,
        u.IsActive,
        u.LastLoginAt,
        u.CreatedAt,
        HasCounterPin: !string.IsNullOrEmpty(u.CounterPinHash),
        AssignedBranchId: u.AssignedBranchId,
        AssignedBranchName: assignedBranchName);
}

public interface ITenantSubscriptionService
{
    Task<TenantSubscriptionDto> GetCurrentAsync(CancellationToken ct = default);
    Task<IReadOnlyList<SubscriptionPlanDto>> GetAvailablePlansAsync(CancellationToken ct = default);
    Task<TenantSubscriptionDto> ChangePlanAsync(ChangePlanRequest request, CancellationToken ct = default);
    Task<CheckoutOrderDto> CreateCheckoutAsync(CreateCheckoutRequest request, CancellationToken ct = default);
    Task<TenantSubscriptionDto> VerifyPaymentAsync(VerifySubscriptionPaymentRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<SubscriptionPaymentDto>> GetPaymentsAsync(CancellationToken ct = default);
    Task<object> ProcessRazorpayWebhookAsync(string rawBody, string? providedSignature, CancellationToken ct = default);
}

public sealed class TenantSubscriptionService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService,
    IPaymentGatewaySettings? gateway = null,
    IRazorpayOrderGateway? razorpayOrderGateway = null,
    IRealtimeEventBus? eventBus = null) : ITenantSubscriptionService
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
        var bizLimits = await db.Businesses.AsNoTracking()
            .Where(b => b.Id == businessId)
            .Select(b => new { b.MaxUsersOverride, b.MaxProductsOverride })
            .FirstOrDefaultAsync(ct);

        var expired = sub.EndDate < DateTime.UtcNow || sub.Status == SubscriptionStatus.Expired;
        return new TenantSubscriptionDto(
            sub.Id,
            sub.Plan.Code,
            sub.Plan.Name,
            sub.Plan.MonthlyPrice,
            bizLimits?.MaxUsersOverride ?? sub.Plan.MaxUsers,
            bizLimits?.MaxProductsOverride ?? sub.Plan.MaxProducts,
            expired && sub.Status == SubscriptionStatus.Active ? "Expired" : sub.Status.ToString(),
            sub.StartDate,
            sub.EndDate,
            sub.AutoRenew,
            userCount,
            productCount,
            expired);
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

        if (plan.MonthlyPrice > 0m)
        {
            throw new DomainException("Paid plans must be activated through checkout payment verification.");
        }

        return await ActivatePlanInternalAsync(businessId, plan, ct);
    }

    private async Task<TenantSubscriptionDto> ActivatePlanInternalAsync(
        Guid businessId,
        SubscriptionPlan plan,
        CancellationToken ct)
    {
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

    public async Task<CheckoutOrderDto> CreateCheckoutAsync(CreateCheckoutRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var code = request.PlanCode.Trim().ToUpperInvariant();
        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Code == code && p.IsActive, ct)
            ?? throw new NotFoundException("Requested subscription plan not found.");

        var keyId = gateway?.RazorpayKeyId;
        var keySecret = gateway?.RazorpayKeySecret;
        var useGateway = !string.IsNullOrWhiteSpace(keyId) && !string.IsNullOrWhiteSpace(keySecret) && plan.MonthlyPrice > 0m;
        var allowSandbox = gateway?.AllowSandboxCheckout ?? false;
        if (!useGateway && !allowSandbox && plan.MonthlyPrice > 0m)
        {
            throw new DomainException("Online payment gateway is not configured. Please contact AKNOVA support to renew or upgrade.");
        }

        var provider = useGateway ? "Razorpay" : "SandboxCheckout";
        var orderId = useGateway
            ? await (razorpayOrderGateway is not null
                ? razorpayOrderGateway.CreateOrderAsync(keyId!, keySecret!, plan.Code, plan.MonthlyPrice, ct)
                : CreateRazorpayOrderFallbackAsync(keyId!, keySecret!, plan, ct))
            : $"ord_{Guid.NewGuid():N}"[..18];

        db.SubscriptionPayments.Add(new SubscriptionPayment
        {
            BusinessId = businessId,
            PlanId = plan.Id,
            PlanCode = plan.Code,
            Amount = plan.MonthlyPrice,
            Currency = "INR",
            Provider = provider,
            ProviderOrderId = orderId,
            Status = "Pending"
        });
        await db.SaveChangesAsync(ct);

        return new CheckoutOrderDto(orderId, plan.Code, plan.Name, plan.MonthlyPrice, "INR", provider, useGateway ? keyId : null, useGateway);
    }

    private static readonly HttpClient FallbackRazorpayClient = new(new SocketsHttpHandler
    {
        PooledConnectionLifetime = TimeSpan.FromMinutes(2)
    })
    {
        Timeout = TimeSpan.FromSeconds(15)
    };

    private static async Task<string> CreateRazorpayOrderFallbackAsync(
        string keyId,
        string keySecret,
        SubscriptionPlan plan,
        CancellationToken ct)
    {
        var authBytes = System.Text.Encoding.ASCII.GetBytes($"{keyId}:{keySecret}");
        using var requestMessage = new HttpRequestMessage(HttpMethod.Post, "https://api.razorpay.com/v1/orders");
        requestMessage.Headers.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Basic", Convert.ToBase64String(authBytes));

        var amountPaise = (long)Math.Round(plan.MonthlyPrice * 100m, MidpointRounding.AwayFromZero);
        var payload = JsonSerializer.Serialize(new
        {
            amount = amountPaise,
            currency = "INR",
            receipt = $"aknova_{plan.Code}_{Guid.NewGuid():N}"[..32]
        });

        requestMessage.Content = new StringContent(payload, System.Text.Encoding.UTF8, "application/json");
        using var response = await FallbackRazorpayClient.SendAsync(requestMessage, ct);
        if (!response.IsSuccessStatusCode)
        {
            throw new DomainException("Could not initialize Razorpay checkout order. Please try again shortly.", 502);
        }

        var json = await response.Content.ReadAsStringAsync(ct);
        using var doc = JsonDocument.Parse(json);
        var orderId = doc.RootElement.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
        if (string.IsNullOrWhiteSpace(orderId))
        {
            throw new DomainException("Razorpay returned an invalid checkout order response.", 502);
        }

        return orderId;
    }

    public async Task<TenantSubscriptionDto> VerifyPaymentAsync(VerifySubscriptionPaymentRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var order = await db.SubscriptionPayments
            .FirstOrDefaultAsync(p => p.BusinessId == businessId && p.ProviderOrderId == request.OrderId.Trim(), ct)
            ?? throw new NotFoundException("Subscription checkout order not found.");

        if (order.Status == "Paid")
        {
            await tx.CommitAsync(ct);
            return await GetCurrentAsync(ct);
        }

        if (order.Provider == "Razorpay")
        {
            var secret = gateway?.RazorpayKeySecret ?? string.Empty;
            if (string.IsNullOrWhiteSpace(request.PaymentId) || string.IsNullOrWhiteSpace(request.Signature) || string.IsNullOrWhiteSpace(secret))
            {
                throw new DomainException("Payment gateway signature verification failed.");
            }

            var payload = $"{order.ProviderOrderId}|{request.PaymentId.Trim()}";
            using var hmac = new System.Security.Cryptography.HMACSHA256(System.Text.Encoding.UTF8.GetBytes(secret));
            var expectedBytes = hmac.ComputeHash(System.Text.Encoding.UTF8.GetBytes(payload));
            var sigHex = request.Signature.Trim().ToLowerInvariant();
            byte[] providedBytes;
            try
            {
                providedBytes = Convert.FromHexString(sigHex);
            }
            catch (FormatException)
            {
                providedBytes = [];
            }

            if (providedBytes.Length != expectedBytes.Length ||
                !System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes))
            {
                order.Status = "Failed";
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                throw new DomainException("Invalid payment signature.");
            }
        }

        order.ProviderPaymentId = string.IsNullOrWhiteSpace(request.PaymentId) ? $"pay_{Guid.NewGuid():N}"[..18] : request.PaymentId.Trim();
        order.Status = "Paid";
        order.PaidAt = DateTime.UtcNow;

        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Code == order.PlanCode, ct)
            ?? throw new NotFoundException("Requested subscription plan not found.");

        var result = await ActivatePlanInternalAsync(businessId, plan, ct);
        await auditService.LogAsync("SubscriptionPaymentVerified", nameof(SubscriptionPayment), order.Id.ToString(),
            null, new { order.PlanCode, order.Amount, order.ProviderOrderId, order.ProviderPaymentId }, businessId, ct);
        await tx.CommitAsync(ct);

        return result;
    }

    public async Task<object> ProcessRazorpayWebhookAsync(string rawBody, string? providedSignature, CancellationToken ct = default)
    {
        var secret = gateway?.RazorpayWebhookSecret;
        if (string.IsNullOrWhiteSpace(secret))
        {
            throw new DomainException("Razorpay webhook secret is not configured.", 503);
        }

        if (string.IsNullOrWhiteSpace(providedSignature))
        {
            throw new UnauthorizedAppException("Missing Razorpay webhook signature.");
        }

        var computedBytes = System.Security.Cryptography.HMACSHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(secret),
            System.Text.Encoding.UTF8.GetBytes(rawBody));
        var computedHex = Convert.ToHexString(computedBytes).ToLowerInvariant();

        if (!System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
                System.Text.Encoding.UTF8.GetBytes(computedHex),
                System.Text.Encoding.UTF8.GetBytes(providedSignature.Trim().ToLowerInvariant())))
        {
            throw new UnauthorizedAppException("Invalid Razorpay webhook signature.");
        }

        using var doc = JsonDocument.Parse(rawBody);
        var root = doc.RootElement;
        var eventName = root.TryGetProperty("event", out var evtEl) ? evtEl.GetString() : null;
        if (!string.Equals(eventName, "payment.captured", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(eventName, "order.paid", StringComparison.OrdinalIgnoreCase))
        {
            return new { ignored = true, eventName };
        }

        if (!root.TryGetProperty("payload", out var payloadEl) ||
            !payloadEl.TryGetProperty("payment", out var payWrap) ||
            !payWrap.TryGetProperty("entity", out var payEntity))
        {
            return new { ignored = true };
        }

        var orderId = payEntity.TryGetProperty("order_id", out var oidEl) ? oidEl.GetString() : null;
        var paymentId = payEntity.TryGetProperty("id", out var pidEl) ? pidEl.GetString() : null;
        if (string.IsNullOrWhiteSpace(orderId))
        {
            return new { ignored = true };
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var subPayment = await db.SubscriptionPayments
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(p => p.ProviderOrderId == orderId, ct);

        if (subPayment is null)
        {
            return new { ignored = true, orderId };
        }

        var expectedPaise = (long)Math.Round(subPayment.Amount * 100m, MidpointRounding.AwayFromZero);
        var paidPaise = payEntity.TryGetProperty("amount", out var amtEl) && amtEl.TryGetInt64(out var parsedAmt) ? parsedAmt : -1L;
        var paidCurrency = payEntity.TryGetProperty("currency", out var curEl) ? curEl.GetString() : null;
        if (paidPaise < expectedPaise || !string.Equals(paidCurrency, subPayment.Currency, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainException("Webhook payment amount or currency mismatch.", 400);
        }

        if (!string.Equals(subPayment.Status, "Paid", StringComparison.OrdinalIgnoreCase))
        {
            subPayment.Status = "Paid";
            subPayment.ProviderPaymentId = paymentId;
            subPayment.PaidAt = DateTime.UtcNow;

            var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Code == subPayment.PlanCode, ct);
            if (plan is not null)
            {
                var sub = await db.Subscriptions
                    .IgnoreQueryFilters()
                    .OrderByDescending(s => s.CreatedAt)
                    .FirstOrDefaultAsync(s => s.BusinessId == subPayment.BusinessId, ct);

                if (sub is not null)
                {
                    sub.PlanId = plan.Id;
                    sub.Status = SubscriptionStatus.Active;
                    sub.StartDate = DateTime.UtcNow;
                    sub.EndDate = DateTime.UtcNow.AddMonths(1);
                    sub.AmountPaid = plan.MonthlyPrice;
                }
                else
                {
                    db.Subscriptions.Add(new Subscription
                    {
                        BusinessId = subPayment.BusinessId,
                        PlanId = plan.Id,
                        Status = SubscriptionStatus.Active,
                        StartDate = DateTime.UtcNow,
                        EndDate = DateTime.UtcNow.AddMonths(1),
                        AmountPaid = plan.MonthlyPrice,
                        AutoRenew = true
                    });
                }
            }

            await db.SaveChangesAsync(ct);
            await auditService.LogAsync("SubscriptionActivatedViaWebhook", nameof(SubscriptionPayment), subPayment.Id.ToString(),
                null, new { subPayment.PlanCode, orderId, paymentId }, subPayment.BusinessId, ct);
            await tx.CommitAsync(ct);
            eventBus?.Publish(subPayment.BusinessId, "subscription.updated", new { subPayment.PlanCode, Status = "Active" });
        }

        return new { received = true, orderId };
    }

    public async Task<IReadOnlyList<SubscriptionPaymentDto>> GetPaymentsAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        return await db.SubscriptionPayments
            .AsNoTracking()
            .Where(p => p.BusinessId == businessId)
            .OrderByDescending(p => p.CreatedAt)
            .Take(50)
            .Select(p => new SubscriptionPaymentDto(
                p.Id,
                p.PlanCode,
                p.Amount,
                p.Currency,
                p.Provider,
                p.ProviderOrderId,
                p.ProviderPaymentId,
                p.Status,
                p.CreatedAt,
                p.PaidAt))
            .ToListAsync(ct);
    }

    internal static SubscriptionPlanDto MapPlan(SubscriptionPlan p)
    {
        var features = JsonSerializer.Deserialize<List<string>>(p.FeaturesJson) ?? [];
        var disabledModules = RolePermissionService.ParseModuleKeys(p.DisabledModulesJson);
        return new SubscriptionPlanDto(p.Id, p.Code, p.Name, p.MonthlyPrice, p.MaxUsers, p.MaxProducts, features, p.IsActive, disabledModules);
    }
}

