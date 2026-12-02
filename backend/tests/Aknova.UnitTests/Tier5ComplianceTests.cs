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
/// Unit tests covering digital receipts, loyalty rewards, inter-state IGST &amp; CA exports,
/// FEFO batch expiry deduction, wholesale tier pricing, and cashier discount PIN enforcement.
/// </summary>
public sealed class Tier5ComplianceTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly TestTenantContext _tenantContext;
    private readonly AppDbContext _db;

    public Tier5ComplianceTests()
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
            Code = "STARTER",
            Name = "Starter",
            MonthlyPrice = 299m,
            MaxUsers = 5,
            MaxProducts = 200,
            FeaturesJson = "[]"
        });

        _db.SaveChanges();
    }

    [Fact]
    public async Task InterStateIgst_LoyaltyPoints_DigitalReceipt_AndCaExports_WorkEndToEnd()
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, new PasswordService(), new DummyJwtService(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Karnataka Hub",
            "Owner",
            "igst@shop.in",
            "9800112200",
            "Bengaluru",
            "Karnataka",
            "Pass@1234",
            true,
            "29AABCK1234F1Z5",
            "STARTER",
            null));

        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);

        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Electronics", null));
        var prod = await new ProductService(_db, _tenantContext, audit).CreateAsync(
            new SaveProductRequest(cat.Id, "Router", "RTR-1", null, "8517", "PCS", 700m, 1000m, 18m, 20m, 3m));

        // B2B Customer in Maharashtra (prefix "27" != business "29") => Inter-state IGST!
        var custService = new CustomerService(_db, _tenantContext, audit);
        var b2bCust = await custService.CreateAsync(
            new SaveCustomerRequest("Mumbai Tech", "9811223344", null, "Mumbai", "27AABCM9999A1Z1"));

        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());
        // ₹1000 + 18% GST = ₹1180 => earns 11.80 loyalty points (1 per ₹100)
        var inv1 = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            b2bCust.Id,
            0m,
            null,
            [new CreateInvoiceItemRequest(prod.Id, 1m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.UPI, 1180m, "UTR-1")]));

        Assert.True(inv1.IsInterState);
        Assert.False(string.IsNullOrWhiteSpace(inv1.PublicToken));
        Assert.Equal(11.80m, inv1.LoyaltyPointsEarned);

        // Anonymous lookup via public token (clear tenant context to verify anonymous query works)
        _tenantContext.Clear();
        var publicReceipt = await billing.GetInvoiceByPublicTokenAsync(inv1.PublicToken!);
        Assert.Equal(inv1.InvoiceNumber, publicReceipt.InvoiceNumber);
        Assert.True(publicReceipt.IsInterState);

        // Restore tenant and redeem 10 loyalty points (₹10 off) on 2nd bill
        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);
        var custAfter1 = (await custService.GetAllAsync(null)).First(c => c.Id == b2bCust.Id);
        Assert.Equal(11.80m, custAfter1.LoyaltyPoints);

        var inv2 = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            b2bCust.Id,
            0m,
            null,
            [new CreateInvoiceItemRequest(prod.Id, 1m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 1168.20m, null)],
            RedeemLoyaltyPoints: 10m));

        Assert.Equal(10m, inv2.LoyaltyPointsRedeemed);
        Assert.Equal(10m, inv2.LoyaltyDiscountAmount);
        Assert.Equal(1168.20m, inv2.GrandTotal);

        // Verify Report IgstAmount & B2B CSV
        var reports = new ReportService(_db, _tenantContext);
        var today = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve("Asia/Kolkata"));
        var daily = await reports.GetDailyReportAsync(today);
        var slab18 = daily.TaxBreakdown!.First(s => s.TaxRate == 18m);
        Assert.Equal(0m, slab18.CgstAmount);
        Assert.Equal(0m, slab18.SgstAmount);
        Assert.True(slab18.IgstAmount > 0m);

        var b2bCsv = System.Text.Encoding.UTF8.GetString(await reports.ExportB2BInvoicesCsvAsync(today, null, null));
        Assert.Contains("27AABCM9999A1Z1,INTER-STATE", b2bCsv);
    }

    [Fact]
    public async Task FefoBatches_WholesalePrice_AndCashierDiscountPin_WorkProperly()
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, new PasswordService(), new DummyJwtService(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Wholesale Pharma",
            "Owner",
            "fefo@shop.in",
            "9800554433",
            "Pune",
            "Maharashtra",
            "Pass@1234",
            false,
            null,
            "STARTER",
            null));

        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);

        var settingsService = new BusinessSettingsService(_db, _tenantContext, audit);
        var currentSettings = await settingsService.GetSettingsAsync();
        await settingsService.UpdateSettingsAsync(new UpdateBusinessSettingsRequest(
            currentSettings.BusinessDisplayName, currentSettings.Address, currentSettings.Phone, currentSettings.Email,
            currentSettings.LogoUrl, false, false, null, "Tax", 0m, "INV", "Thanks", "Asia/Kolkata", "Pune", "Maharashtra",
            null, true, 1m, 1m, MaxCashierDiscountPercent: 5m, ManagerOverridePin: "4321"));

        var prodService = new ProductService(_db, _tenantContext, audit);
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Medicines", null));
        var prod = await prodService.CreateAsync(new SaveProductRequest(
            cat.Id, "Vitamin Pack", "VIT-1", null, null, "PKT", 50m, 100m, 0m, 0m, 5m,
            WholesalePrice: 80m, WholesaleMinQty: 5m));

        var purchaseService = new PurchaseService(_db, _tenantContext, audit);
        var sup = await purchaseService.CreateSupplierAsync(new SaveSupplierRequest("MedSupply", "9900112233"));

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        // Lot 1 (expires sooner: +15d, qty 3) and Lot 2 (expires later: +90d, qty 10)
        await purchaseService.CreatePurchaseBillAsync(new CreatePurchaseBillRequest(
            sup.Id, "B-1", 150m, null,
            [new CreatePurchaseItemRequest(prod.Id, 3m, 50m, 0m, "LOT-SOON", today.AddDays(15))]));
        await purchaseService.CreatePurchaseBillAsync(new CreatePurchaseBillRequest(
            sup.Id, "B-2", 500m, null,
            [new CreatePurchaseItemRequest(prod.Id, 10m, 50m, 0m, "LOT-LATER", today.AddDays(90))]));

        // Switch caller to Cashier role (max discount 5%)
        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.Cashier]);
        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());

        // Wholesale qty 5 -> @ ₹80 = ₹400; ₹60 discount (15% > 5% cap) without PIN must throw
        await Assert.ThrowsAsync<DomainException>(() => billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null,
            60m,
            null,
            [new CreateInvoiceItemRequest(prod.Id, 5m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 340m, null)])));

        // Supply ManagerPin "4321" -> succeeds, applies wholesale price ₹80*5=400-60=340, deducts LOT-SOON (3) + 2 from LOT-LATER!
        var inv = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null,
            60m,
            null,
            [new CreateInvoiceItemRequest(prod.Id, 5m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 340m, null)],
            ManagerPin: "4321"));

        Assert.Equal(400m, inv.Subtotal);
        Assert.Equal(340m, inv.GrandTotal);

        var remainingBatches = await prodService.GetBatchesAsync(prod.Id);
        Assert.Single(remainingBatches);
        Assert.Equal("LOT-LATER", remainingBatches[0].BatchNumber);
        Assert.Equal(8m, remainingBatches[0].RemainingQuantity);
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

    private sealed class NoOpPdfService : IInvoicePdfService
    {
        public byte[] GenerateInvoicePdf(InvoicePdfData data) => [];
        public byte[] GenerateQuotationPdf(QuotationPdfData data) => [];
        public byte[] GenerateShiftReportPdf(ShiftClosePdfData data) => [];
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

        public void Clear()
        {
            BusinessId = null;
            UserId = null;
            Roles = [];
        }

        public Guid RequireBusinessId() => BusinessId ?? throw new ForbiddenAppException("No business context");
        public Guid RequireUserId() => UserId ?? throw new UnauthorizedAppException("No user context");
    }
}
