using System.Text;
using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Aknova.Infrastructure.Documents;
using Aknova.Infrastructure.Identity;
using Aknova.Infrastructure.Persistence;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace Aknova.UnitTests;

public sealed class SecurityHardeningTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly TestTenantContext _tenantContext;
    private readonly AppDbContext _db;
    private readonly IPasswordService _passwordService = new PasswordService();

    public SecurityHardeningTests()
    {
        _connection = new SqliteConnection("Filename=:memory:");
        _connection.Open();
        _tenantContext = new TestTenantContext();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options;
        _db = new AppDbContext(options, _tenantContext);
        _db.Database.EnsureCreated();

        foreach (var r in RoleNames.All)
            _db.Roles.Add(new Role { Name = r, Description = r });

        _db.SubscriptionPlans.Add(new SubscriptionPlan
        {
            Code = "STARTER",
            Name = "Starter",
            MonthlyPrice = 299m,
            MaxUsers = 5,
            MaxProducts = 100,
            FeaturesJson = "[]"
        });
        _db.SaveChanges();
    }

    [Fact]
    public async Task ManagerOverridePin_IsHashed_NeverExposedInSettingsOrBackup_AndCashierUnitPriceOverrideIsCapped()
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, _passwordService, new StubJwt(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Pin Safe Store", "Owner", "pinsafe@store.in", "9876543210", "Chennai", "TN", "Pass@1234", false, null, "STARTER"));

        _tenantContext.Set(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);

        var settingsService = new BusinessSettingsService(_db, _tenantContext, audit);
        var cur = await settingsService.GetSettingsAsync();
        var updated = await settingsService.UpdateSettingsAsync(new UpdateBusinessSettingsRequest(
            cur.BusinessDisplayName, cur.Address, cur.Phone, cur.Email, cur.LogoUrl,
            cur.IsGstRegistered, cur.IsTaxInclusive, cur.Gstin, cur.TaxLabel, cur.DefaultTaxRate,
            cur.InvoicePrefix, cur.InvoiceFooterNote, cur.TimeZoneId, cur.City, cur.State,
            cur.UpiId, cur.EnableLoyaltyPoints, cur.LoyaltyEarnPer100, cur.LoyaltyPointValue,
            MaxCashierDiscountPercent: 5m, ManagerOverridePin: "7788"));

        Assert.Null(updated.ManagerOverridePin);
        Assert.True(updated.HasManagerOverridePin);

        // Database stores PBKDF2 hash, not plaintext "7788"
        var storedRow = await _db.BusinessSettings.AsNoTracking().FirstAsync(s => s.BusinessId == reg.User.BusinessId!.Value);
        Assert.NotEqual("7788", storedRow.ManagerOverridePin);
        Assert.StartsWith("$pbkdf2$", storedRow.ManagerOverridePin);

        // Tenant backup JSON never contains the raw PIN or hash
        var reports = new ReportService(_db, _tenantContext);
        var backupJson = Encoding.UTF8.GetString(await reports.ExportTenantBackupJsonAsync());
        Assert.DoesNotContain("7788", backupJson);
        Assert.DoesNotContain("$pbkdf2$", backupJson);
        Assert.Contains("\"HasManagerOverridePin\": true", backupJson);

        // Cashier tries to bypass 5% discount limit via UnitPrice override (₹100 -> ₹50 = 50% off) without PIN
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("General", null));
        var prod = await new ProductService(_db, _tenantContext, audit)
            .CreateAsync(new SaveProductRequest(cat.Id, "USB Cable", "USB-1", null, null, "PCS", 40m, 100m, 0m, 20m, 2m));

        _tenantContext.Set(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.Cashier]);
        var billing = new BillingService(_db, _tenantContext, audit, new QuestPdfInvoiceService());

        await Assert.ThrowsAsync<DomainException>(() => billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null, 0m, null,
            [new CreateInvoiceItemRequest(prod.Id, 1m, 0m, UnitPrice: 50m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 50m)])));

        // Supplying correct ManagerPin "7788" succeeds
        var inv = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null, 0m, null,
            [new CreateInvoiceItemRequest(prod.Id, 1m, 0m, UnitPrice: 50m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 50m)],
            ManagerPin: "7788"));
        Assert.Equal(50m, inv.GrandTotal);
    }

    [Fact]
    public async Task SuperAdminResetPassword_AndRefreshReuse_RevokeRefreshTokensAndBumpTokenVersion()
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, _passwordService, new StubJwt(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Session Safe Store", "Owner", "session@store.in", "9876543211", "Pune", "MH", "Pass@1234", false, null, "STARTER"));

        var bizId = reg.User.BusinessId!.Value;
        _tenantContext.Set(bizId, reg.User.Id, [RoleNames.BusinessOwner]);
        var staff = await new TenantUserService(_db, _tenantContext, _passwordService, audit)
            .CreateAsync(new CreateTenantUserRequest("Staff", "staff@store.in", "9876500001", RoleNames.Cashier, "Staff@1234"));

        var staffLogin1 = await auth.LoginAsync(new LoginRequest("staff@store.in", "Staff@1234"));
        var staffLogin2 = await auth.LoginAsync(new LoginRequest("staff@store.in", "Staff@1234"));

        // Rotate login1 once so staffLogin1.RefreshToken becomes revoked/used
        var rotated = await auth.RefreshSessionAsync(staffLogin1.RefreshToken!);
        Assert.NotNull(rotated.RefreshToken);

        // Reuse of already-rotated refresh token must revoke all remaining tokens AND increment TokenVersion
        var versionBeforeReuse = await _db.Users.IgnoreQueryFilters().Where(u => u.Id == staff.Id).Select(u => u.TokenVersion).FirstAsync();
        await Assert.ThrowsAsync<UnauthorizedAppException>(() => auth.RefreshSessionAsync(staffLogin1.RefreshToken!));
        var versionAfterReuse = await _db.Users.IgnoreQueryFilters().Where(u => u.Id == staff.Id).Select(u => u.TokenVersion).FirstAsync();
        Assert.Equal(versionBeforeReuse + 1, versionAfterReuse);
        await Assert.ThrowsAsync<UnauthorizedAppException>(() => auth.RefreshSessionAsync(staffLogin2.RefreshToken!));

        // Login again and verify SuperAdmin password reset revokes the new refresh token too
        var staffLogin3 = await auth.LoginAsync(new LoginRequest("staff@store.in", "Staff@1234"));
        _tenantContext.Set(Guid.Empty, Guid.NewGuid(), [RoleNames.SuperAdmin]);
        var admin = new SuperAdminService(_db, _tenantContext, audit, _passwordService);
        await admin.ResetClientUserPasswordAsync(bizId, staff.Id, new ResetUserPasswordRequest("NewReset@123"));

        await Assert.ThrowsAsync<UnauthorizedAppException>(() => auth.RefreshSessionAsync(staffLogin3.RefreshToken!));
    }

    [Fact]
    public async Task CsvNeutralizesFormulaInjection_TallyXmlDoesNotDoubleEscapeAmpersand_AndPublicReceiptMasksPii()
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, _passwordService, new StubJwt(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "A & B Traders", "Owner", "ab@traders.in", "9876543212", "Chennai", "TN", "Pass@1234", true, "33ABCDE1234F1Z5", "STARTER"));

        var bizId = reg.User.BusinessId!.Value;
        _tenantContext.Set(bizId, reg.User.Id, [RoleNames.BusinessOwner]);

        var custSvc = new CustomerService(_db, _tenantContext, audit);
        var evilCust = await custSvc.CreateAsync(new SaveCustomerRequest("=CMD|'/C calc'!A0", "9876501234", null, "Mumbai", "27AABCM9999A1Z1"));
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Hardware", null));
        var prod = await new ProductService(_db, _tenantContext, audit)
            .CreateAsync(new SaveProductRequest(cat.Id, "Bolt", "BLT-1", null, "7318", "PCS", 50m, 100m, 18m, 20m, 2m));

        var billing = new BillingService(_db, _tenantContext, audit, new QuestPdfInvoiceService());
        var inv = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            evilCust.Id, 0m, "Internal staff note",
            [new CreateInvoiceItemRequest(prod.Id, 1m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 118m)]));

        var reports = new ReportService(_db, _tenantContext);
        var today = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve("Asia/Kolkata"));
        var salesCsv = Encoding.UTF8.GetString(await reports.ExportSalesCsvAsync(today, null, null));
        Assert.Contains("'=CMD", salesCsv);

        var gstCsv = Encoding.UTF8.GetString(await reports.ExportGstSummaryCsvAsync(today, null, null));
        Assert.Contains("7318,18.00,1,100.00,0.00,0.00,18.00,118.00,18.00", gstCsv);

        var tallyXml = Encoding.UTF8.GetString(await new GstComplianceService(_db, _tenantContext).ExportTallyXmlAsync(today, null, null));
        Assert.Contains("A &amp; B Traders", tallyXml);
        Assert.DoesNotContain("&amp;amp;", tallyXml);

        _tenantContext.Set(Guid.Empty, Guid.Empty, []);
        var receipt = await billing.GetInvoiceByPublicTokenAsync(inv.PublicToken!);
        Assert.Null(receipt.CustomerId);
        Assert.Null(receipt.Notes);
        Assert.Equal("******1234", receipt.CustomerPhone);
    }

    [Fact]
    public async Task TextileStarterPack_And_VariantMatrixBulkImport_PreserveVariantsUnitsAndWholesaleRates()
    {
        var packs = StarterPackCatalog.GetAllPacks();
        Assert.Contains(packs, p => p.Code == "TEXTILE");

        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, _passwordService, new StubJwt(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Kaveri Silks", "Owner", "silks@store.in", "9876543211", "Chennai", "TN", "Pass@1234", true, "33ABCDE1234F1Z5", "STARTER", "TEXTILE"));
        _tenantContext.Set(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);

        var settingsService = new BusinessSettingsService(_db, _tenantContext, audit);
        var loadedSettings = await settingsService.GetSettingsAsync();
        Assert.Equal("textile", loadedSettings.ShopType);

        var productService = new ProductService(_db, _tenantContext, audit);
        Assert.Equal(10, await _db.Products.CountAsync());

        var fabric = await _db.Products.FirstOrDefaultAsync(p => p.Sku == "STR-T06");
        Assert.NotNull(fabric);
        Assert.Equal("MTR", fabric!.Unit);
        Assert.Equal("THAAN", fabric.BulkUnitName);
        Assert.Equal(25m, fabric.UnitsPerBulk);
        Assert.Equal(195m, fabric.WholesalePrice);
        Assert.Equal("58\" Width / Sky", fabric.VariantLabel);

        var matrixRes = await productService.BulkImportAsync([
            new BulkProductImportItem("Linen Shirt", "Men's Wear", "LIN-M-WHT", "LINMWHT", "6205", "PCS", 500m, 999m, 5m, 10m, 2m, "M / White", 750m, 6m),
            new BulkProductImportItem("Linen Shirt", "Men's Wear", "LIN-L-WHT", "LINLWHT", "6205", "PCS", 500m, 999m, 5m, 8m, 2m, "L / White", 750m, 6m)
        ]);
        Assert.Equal(2, matrixRes.ImportedCount);
        var importedL = await _db.Products.FirstOrDefaultAsync(p => p.Sku == "LIN-L-WHT");
        Assert.NotNull(importedL);
        Assert.Equal("L / White", importedL!.VariantLabel);
        Assert.Equal(750m, importedL.WholesalePrice);
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private sealed class StubJwt : IJwtTokenService
    {
        public string GenerateToken(User user, IEnumerable<string> roles) => "stub-token";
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

        public void Set(Guid businessId, Guid userId, IReadOnlyCollection<string> roles)
        {
            BusinessId = businessId == Guid.Empty ? null : businessId;
            UserId = userId == Guid.Empty ? null : userId;
            Roles = roles;
        }

        public Guid RequireBusinessId() => BusinessId ?? throw new ForbiddenAppException("No business context");
        public Guid RequireUserId() => UserId ?? throw new UnauthorizedAppException("No user context");
    }
}
