using System.Security.Cryptography;
using System.Text;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IAuthService
{
    Task<AuthResponse> RegisterBusinessAsync(RegisterBusinessRequest request, CancellationToken ct = default);
    Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct = default);
    Task<AuthResponse> DemoLoginAsync(CancellationToken ct = default);
    Task<UserProfileDto> GetCurrentUserAsync(CancellationToken ct = default);
    Task<AuthResponse> ChangeOwnPasswordAsync(ChangeOwnPasswordRequest request, CancellationToken ct = default);
    Task SetOwnCounterPinAsync(SetCounterPinRequest request, CancellationToken ct = default);
    Task<AuthResponse> QuickSwitchCounterAsync(QuickSwitchCounterRequest request, CancellationToken ct = default);
    Task<ForgotPasswordResponse> ForgotPasswordAsync(ForgotPasswordRequest request, CancellationToken ct = default);
    Task<AuthResponse> ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct = default);
}

public sealed class AuthService(
    IAppDbContext db,
    IPasswordService passwordService,
    IJwtTokenService jwtService,
    ITenantContext tenantContext,
    IAuditService auditService,
    ISessionValidationCache? sessionCache = null,
    IEmailSender? emailSender = null) : IAuthService
{
    public async Task<AuthResponse> RegisterBusinessAsync(RegisterBusinessRequest request, CancellationToken ct = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        if (await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Email == normalizedEmail, ct))
        {
            throw new ConflictException("An account with this email already exists.");
        }

        if (request.IsGstRegistered && string.IsNullOrWhiteSpace(request.Gstin))
        {
            throw new DomainException("GSTIN is required when GST registration is enabled.");
        }

        var ownerRole = await db.Roles.FirstOrDefaultAsync(r => r.Name == RoleNames.BusinessOwner, ct)
            ?? throw new DomainException("System role BusinessOwner is not initialized.", 500);

        var requestedCode = string.IsNullOrWhiteSpace(request.PlanCode)
            ? "STARTER"
            : request.PlanCode.Trim().ToUpperInvariant();

        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Code == requestedCode && p.IsActive, ct)
            ?? await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.IsActive, ct)
            ?? throw new DomainException("No active subscription plans are available.", 500);

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var business = new Business
        {
            Name = request.BusinessName.Trim(),
            OwnerName = request.OwnerName.Trim(),
            Email = normalizedEmail,
            Phone = request.Phone.Trim(),
            City = request.City.Trim(),
            State = request.State.Trim(),
            IsActive = true
        };

        var settings = new BusinessSettings
        {
            BusinessId = business.Id,
            BusinessDisplayName = business.Name,
            Address = $"{business.City}, {business.State}",
            Phone = business.Phone,
            Email = business.Email,
            IsGstRegistered = request.IsGstRegistered,
            Gstin = request.IsGstRegistered ? request.Gstin?.Trim().ToUpperInvariant() : null,
            TaxLabel = request.IsGstRegistered ? "GST" : "Tax",
            DefaultTaxRate = request.IsGstRegistered ? 18m : 0m,
            InvoicePrefix = "INV",
            NextInvoiceSequence = 1
        };

        var subscription = new Subscription
        {
            BusinessId = business.Id,
            PlanId = plan.Id,
            Status = SubscriptionStatus.Trial,
            StartDate = DateTime.UtcNow,
            EndDate = DateTime.UtcNow.AddDays(14),
            AmountPaid = 0m,
            AutoRenew = true
        };

        var user = new User
        {
            BusinessId = business.Id,
            FullName = request.OwnerName.Trim(),
            Email = normalizedEmail,
            Phone = request.Phone.Trim(),
            IsActive = true,
            LastLoginAt = DateTime.UtcNow
        };
        user.PasswordHash = passwordService.HashPassword(user, request.Password);

        var userRole = new UserRole
        {
            UserId = user.Id,
            RoleId = ownerRole.Id
        };

        db.Businesses.Add(business);
        db.BusinessSettings.Add(settings);
        db.Subscriptions.Add(subscription);
        db.Users.Add(user);
        db.UserRoles.Add(userRole);

        await db.SaveChangesAsync(ct);

        var packItems = StarterPackCatalog.GetPackItems(request.StarterPackCode);
        if (!string.IsNullOrWhiteSpace(request.StarterPackCode) && packItems is null)
        {
            throw new DomainException("Unknown starter catalog pack selected.");
        }

        if (packItems is not null)
        {
            await StarterPackCatalog.ImportItemsForTenantAsync(
                db,
                business.Id,
                user.Id,
                plan.MaxProducts,
                packItems,
                auditService,
                ct);
        }

        await auditService.LogAsync(
            "BusinessRegistered",
            nameof(Business),
            business.Id.ToString(),
            null,
            new { business.Name, business.Email, Plan = plan.Code },
            business.Id,
            ct);

        await tx.CommitAsync(ct);

        var roles = new[] { RoleNames.BusinessOwner };
        var token = jwtService.GenerateToken(user, roles);
        var permissions = RolePermissionCatalog.GetDefaultPermissions(RoleNames.BusinessOwner);

        return new AuthResponse(
            token,
            new UserProfileDto(user.Id, user.BusinessId, business.Name, user.FullName, user.Email, user.Phone, roles, permissions)
        );
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.Business)
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Email == normalizedEmail, ct);

        if (user is null || !passwordService.VerifyPassword(user, user.PasswordHash, request.Password))
        {
            throw new UnauthorizedAppException("Invalid email or password.");
        }

        if (!user.IsActive)
        {
            throw new ForbiddenAppException("Your user account has been deactivated. Contact your business administrator.");
        }

        if (user.BusinessId.HasValue && user.Business is { IsActive: false })
        {
            throw new ForbiddenAppException("This business workspace is currently inactive. Contact AKNOVA support.");
        }

        user.LastLoginAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        return await BuildAuthResponseAsync(user, user.Business?.Name, ct);
    }

    public async Task<AuthResponse> DemoLoginAsync(CancellationToken ct = default)
    {
        const string demoEmail = "demo@aknova.in";

        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.Business)
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Email == demoEmail, ct)
            ?? throw new NotFoundException("Demo store workspace is currently unavailable.");

        if (!user.IsActive || !user.BusinessId.HasValue || user.Business is not { IsActive: true })
        {
            throw new ForbiddenAppException("Demo store workspace is currently inactive.");
        }

        var roles = user.UserRoles.Select(ur => ur.Role.Name).Distinct().ToList();
        if (roles.Contains(RoleNames.SuperAdmin))
        {
            throw new ForbiddenAppException("Demo login cannot grant platform admin access.");
        }

        user.LastLoginAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync(
            "DemoLogin",
            nameof(User),
            user.Id.ToString(),
            null,
            new { user.Email },
            user.BusinessId,
            ct);

        return await BuildAuthResponseAsync(user, user.Business.Name, ct);
    }

    private async Task<AuthResponse> BuildAuthResponseAsync(User user, string? businessName, CancellationToken ct)
    {
        var roles = user.UserRoles.Select(ur => ur.Role.Name).Distinct().ToList();
        var token = jwtService.GenerateToken(user, roles);
        var permissions = await RolePermissionService.ResolveEffectivePermissionsAsync(db, user.BusinessId, roles, ct);

        return new AuthResponse(
            token,
            new UserProfileDto(
                user.Id,
                user.BusinessId,
                businessName,
                user.FullName,
                user.Email,
                user.Phone,
                roles,
                permissions)
        );
    }

    public async Task<UserProfileDto> GetCurrentUserAsync(CancellationToken ct = default)
    {
        var userId = tenantContext.RequireUserId();
        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.Business)
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new NotFoundException("User account not found.");

        var roles = user.UserRoles.Select(ur => ur.Role.Name).Distinct().ToList();
        var permissions = await RolePermissionService.ResolveEffectivePermissionsAsync(db, user.BusinessId, roles, ct);
        return new UserProfileDto(
            user.Id,
            user.BusinessId,
            user.Business?.Name,
            user.FullName,
            user.Email,
            user.Phone,
            roles,
            permissions);
    }

    public async Task<AuthResponse> ChangeOwnPasswordAsync(ChangeOwnPasswordRequest request, CancellationToken ct = default)
    {
        var userId = tenantContext.RequireUserId();
        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.Business)
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new NotFoundException("User account not found.");

        if (!passwordService.VerifyPassword(user, user.PasswordHash, request.CurrentPassword))
        {
            throw new DomainException("Current password is incorrect.");
        }

        user.PasswordHash = passwordService.HashPassword(user, request.NewPassword);
        user.TokenVersion += 1;
        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("OwnPasswordChanged", nameof(User), user.Id.ToString(), null,
            new { user.Email }, user.BusinessId, ct);

        return await BuildAuthResponseAsync(user, user.Business?.Name, ct);
    }

    public async Task SetOwnCounterPinAsync(SetCounterPinRequest request, CancellationToken ct = default)
    {
        var userId = tenantContext.RequireUserId();
        var user = await db.Users
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new NotFoundException("User account not found.");

        user.CounterPinHash = passwordService.HashPassword(user, request.Pin.Trim());
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("CounterPinUpdated", nameof(User), user.Id.ToString(), null,
            new { user.Email }, user.BusinessId, ct);
    }

    public async Task<AuthResponse> QuickSwitchCounterAsync(QuickSwitchCounterRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var target = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.Business)
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == request.UserId && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Staff member not found in your business.");

        if (!target.IsActive)
        {
            throw new ForbiddenAppException("This staff account is deactivated.");
        }

        if (string.IsNullOrEmpty(target.CounterPinHash) ||
            !passwordService.VerifyPassword(target, target.CounterPinHash, request.Pin.Trim()))
        {
            throw new UnauthorizedAppException("Invalid counter PIN.");
        }

        if (target.Business is { IsActive: false })
        {
            throw new ForbiddenAppException("This business workspace is currently inactive.");
        }

        target.LastLoginAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("CounterQuickSwitched", nameof(User), target.Id.ToString(), null,
            new { target.FullName, target.Email }, businessId, ct);

        return await BuildAuthResponseAsync(target, target.Business?.Name, ct);
    }

    public async Task<ForgotPasswordResponse> ForgotPasswordAsync(ForgotPasswordRequest request, CancellationToken ct = default)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        const string genericMsg = "If an active account exists for this email, a reset code has been issued.";

        var user = await db.Users
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Email == email && u.IsActive, ct);

        if (user is null)
        {
            return new ForgotPasswordResponse(genericMsg);
        }

        var rawCode = Convert.ToHexString(RandomNumberGenerator.GetBytes(4));
        user.PasswordResetTokenHash = HashResetCode(rawCode);
        user.PasswordResetExpiresAt = DateTime.UtcNow.AddMinutes(20);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("PasswordResetRequested", nameof(User), user.Id.ToString(), null,
            new { user.Email }, user.BusinessId, ct);

        if (emailSender is not null)
        {
            var body = $"Hello {user.FullName},\n\nYour AKNOVA password reset code is: {rawCode}\nThis code expires in 20 minutes.\n\nIf you did not request this, you can safely ignore this email.";
            await emailSender.SendAsync(user.Email, "AKNOVA Password Reset Code", body, ct);
        }

        var devCode = emailSender is { IsConfigured: false, ExposeDevResetCode: true } ? rawCode : null;
        return new ForgotPasswordResponse(genericMsg, devCode);
    }

    public async Task<AuthResponse> ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct = default)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.Business)
            .Include(u => u.UserRoles)
                .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Email == email, ct);

        if (user is null ||
            !user.IsActive ||
            string.IsNullOrWhiteSpace(user.PasswordResetTokenHash) ||
            user.PasswordResetExpiresAt is null ||
            user.PasswordResetExpiresAt.Value < DateTime.UtcNow)
        {
            throw new DomainException("Invalid or expired password reset code.");
        }

        var incomingHash = Convert.FromHexString(HashResetCode(request.ResetCode.Trim().ToUpperInvariant()));
        var storedHash = Convert.FromHexString(user.PasswordResetTokenHash);
        if (!CryptographicOperations.FixedTimeEquals(incomingHash, storedHash))
        {
            throw new DomainException("Invalid or expired password reset code.");
        }

        user.PasswordHash = passwordService.HashPassword(user, request.NewPassword);
        user.PasswordResetTokenHash = null;
        user.PasswordResetExpiresAt = null;
        user.TokenVersion += 1;
        user.LastLoginAt = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("PasswordResetCompleted", nameof(User), user.Id.ToString(), null,
            new { user.Email }, user.BusinessId, ct);

        return await BuildAuthResponseAsync(user, user.Business?.Name, ct);
    }

    private static string HashResetCode(string code)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(code));
        return Convert.ToHexString(bytes);
    }
}

