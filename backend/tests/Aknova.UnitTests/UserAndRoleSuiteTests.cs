using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Aknova.Infrastructure.Identity;
using Aknova.Infrastructure.Persistence;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace Aknova.UnitTests;

/// <summary>
/// Covers staff updates/role changes, token-version session revocation,
/// seat-limit re-activation enforcement, counter PIN switching, and staff activity.
/// </summary>
public sealed class UserAndRoleSuiteTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly TestTenantContext _tenantContext;
    private readonly AppDbContext _db;

    public UserAndRoleSuiteTests()
    {
        _connection = new SqliteConnection("Filename=:memory:");
        _connection.Open();

        _tenantContext = new TestTenantContext();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(_connection)
            .Options;

        _db = new AppDbContext(options, _tenantContext);
        _db.Database.EnsureCreated();

        foreach (var r in RoleNames.All)
            _db.Roles.Add(new Role { Name = r, Description = r });

        _db.SubscriptionPlans.Add(new SubscriptionPlan
        {
            Code = "BASIC",
            Name = "Basic",
            MonthlyPrice = 499m,
            MaxUsers = 2,
            MaxProducts = 200,
            FeaturesJson = "[]"
        });

        _db.SaveChanges();
    }

    [Fact]
    public async Task StaffRoleUpdate_SeatLimitOnReactivation_AndPinQuickSwitch_WorkProperly()
    {
        var audit = new AuditService(_db, _tenantContext);
        var passwords = new PasswordService();
        var auth = new AuthService(_db, passwords, new DummyJwtService(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Apex Traders", "Owner One", "owner@apex.in", "9800001100",
            "Pune", "Maharashtra", "Owner@1234", false, null, "BASIC", null));

        var bizId = reg.User.BusinessId!.Value;
        _tenantContext.SetTenant(bizId, reg.User.Id, [RoleNames.BusinessOwner]);

        var userService = new TenantUserService(_db, _tenantContext, passwords, audit);

        // Seat 2 of 2 (Cashier with Counter PIN)
        var staff = await userService.CreateAsync(new CreateTenantUserRequest(
            "Riya Cashier", "riya@apex.in", "9800002200", RoleNames.Cashier, "Riya@1234", "4589"));
        Assert.True(staff.HasCounterPin);
        Assert.Equal(RoleNames.Cashier, staff.Role);

        // Deactivate Riya, fill seat 2 with Accountant, then verify Riya cannot be re-activated over MaxUsers=2
        await userService.UpdateStatusAsync(staff.Id, new UpdateUserStatusRequest(false));
        var deactivatedUser = await _db.Users.FirstAsync(u => u.Id == staff.Id);
        Assert.Equal(2, deactivatedUser.TokenVersion);

        var acct = await userService.CreateAsync(new CreateTenantUserRequest(
            "Karan CA", "karan@apex.in", "9800003300", RoleNames.Accountant, "Karan@1234"));
        Assert.Equal(RoleNames.Accountant, acct.Role);

        await Assert.ThrowsAsync<DomainException>(() =>
            userService.UpdateStatusAsync(staff.Id, new UpdateUserStatusRequest(true)));

        // Deactivate Accountant so Riya can be re-activated, then promote Riya -> InventoryClerk & verify TokenVersion bumped again
        await userService.UpdateStatusAsync(acct.Id, new UpdateUserStatusRequest(false));
        await userService.UpdateStatusAsync(staff.Id, new UpdateUserStatusRequest(true));
        var promoted = await userService.UpdateAsync(staff.Id, new UpdateTenantUserRequest(
            "Riya Storekeeper", "9800002299", RoleNames.InventoryClerk, "2580"));
        Assert.Equal(RoleNames.InventoryClerk, promoted.Role);

        var promotedEntity = await _db.Users.FirstAsync(u => u.Id == staff.Id);
        Assert.Equal(3, promotedEntity.TokenVersion);

        // Quick switch via Counter PIN (reject wrong PIN, allow new PIN)
        var roster = await userService.GetCounterRosterAsync();
        Assert.Contains(roster, r => r.Id == staff.Id);

        await Assert.ThrowsAsync<UnauthorizedAppException>(() =>
            auth.QuickSwitchCounterAsync(new QuickSwitchCounterRequest(staff.Id, "0000")));

        var switched = await auth.QuickSwitchCounterAsync(new QuickSwitchCounterRequest(staff.Id, "2580"));
        Assert.Equal(staff.Id, switched.User.Id);
        Assert.Contains(RoleNames.InventoryClerk, switched.User.Roles);

        // Self change password + owner reset password both increment TokenVersion
        _tenantContext.SetTenant(bizId, staff.Id, [RoleNames.InventoryClerk]);
        await auth.ChangeOwnPasswordAsync(new ChangeOwnPasswordRequest("Riya@1234", "NewSelf@1234"));
        var afterSelfChange = await _db.Users.FirstAsync(u => u.Id == staff.Id);
        Assert.Equal(4, afterSelfChange.TokenVersion);

        _tenantContext.SetTenant(bizId, reg.User.Id, [RoleNames.BusinessOwner]);
        await userService.ResetPasswordAsync(staff.Id, new ResetUserPasswordRequest("Reset@9999"));
        var afterReset = await _db.Users.FirstAsync(u => u.Id == staff.Id);
        Assert.Equal(5, afterReset.TokenVersion);

        var seatUsage = await userService.GetSeatUsageAsync();
        Assert.Equal(2, seatUsage.ActiveUsers);
        Assert.Equal(2, seatUsage.MaxUsers);

        var activity = await userService.GetActivityAsync(reg.User.Id);
        Assert.Equal(reg.User.Id, activity.UserId);

        // Editable Role Permissions: Cashier edits imply View, override default, and Reset restores defaults
        var permService = new RolePermissionService(_db, _tenantContext, audit);
        var initialMatrix = await permService.GetMatrixAsync();
        Assert.Equal(11, initialMatrix.Modules.Count);

        var updatedCashier = await permService.UpdateRolePermissionsAsync(
            RoleNames.Cashier,
            new UpdateRolePermissionsRequest([RolePermissionCatalog.InvoicesEdit, RolePermissionCatalog.ReportsView]));
        Assert.True(updatedCashier.IsCustomized);
        Assert.Contains(RolePermissionCatalog.InvoicesView, updatedCashier.Permissions);
        Assert.Contains(RolePermissionCatalog.InvoicesEdit, updatedCashier.Permissions);
        Assert.Contains(RolePermissionCatalog.ReportsView, updatedCashier.Permissions);
        Assert.True(await permService.HasPermissionAsync(bizId, [RoleNames.Cashier], RolePermissionCatalog.InvoicesEdit));

        // BusinessOwner always retains full permissions
        Assert.True(await permService.HasPermissionAsync(bizId, [RoleNames.BusinessOwner], RolePermissionCatalog.SettingsEdit));

        var resetCashier = await permService.ResetRolePermissionsAsync(RoleNames.Cashier);
        Assert.False(resetCashier.IsCustomized);
        Assert.DoesNotContain(RolePermissionCatalog.InvoicesEdit, resetCashier.Permissions);
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private sealed class DummyJwtService : IJwtTokenService
    {
        public string GenerateToken(User user, IEnumerable<string> roles) => "test-jwt-token";
    }

    private sealed class TestTenantContext : ITenantContext
    {
        public Guid? BusinessId { get; private set; }
        public Guid? UserId { get; private set; }
        public string? Email => "test@aknova.in";
        public string? IpAddress => "127.0.0.1";
        public IReadOnlyCollection<string> Roles { get; private set; } = [];
        public bool IsSuperAdmin => Roles.Contains(RoleNames.SuperAdmin);
        public bool IsAuthenticated => UserId.HasValue;

        public void SetTenant(Guid businessId, Guid userId, IReadOnlyCollection<string> roles)
        {
            BusinessId = businessId;
            UserId = userId;
            Roles = roles;
        }

        public Guid RequireBusinessId() => BusinessId ?? throw new ForbiddenAppException("No business context");
        public Guid RequireUserId() => UserId ?? throw new UnauthorizedAppException("No user context");
    }
}
