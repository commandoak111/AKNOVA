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

public sealed class CreditAndOnboardingTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly TestTenantContext _tenantContext;
    private readonly AppDbContext _db;

    public CreditAndOnboardingTests()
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
            MaxProducts = 100,
            FeaturesJson = "[]"
        });

        _db.SaveChanges();
    }

    [Fact]
    public async Task RegisterWithStarterPackAndDemoLogin_Succeed()
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, new PasswordService(), new DummyJwtService(), _tenantContext, audit);

        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Demo Mart",
            "Ramesh",
            "demo@aknova.in",
            "9845011223",
            "Bengaluru",
            "Karnataka",
            "DemoShop@2026!",
            true,
            "29AABCK1234F1Z5",
            "STARTER",
            "PHARMACY"));

        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);
        var products = await new ProductService(_db, _tenantContext, audit).GetAllAsync(null, null, false);
        Assert.Equal(8, products.Count);

        var demoAuth = await auth.DemoLoginAsync();
        Assert.Equal("demo@aknova.in", demoAuth.User.Email);
        Assert.Contains(RoleNames.BusinessOwner, demoAuth.User.Roles);
    }

    [Fact]
    public async Task CreditDueBillingAndCollectDuePayment_SettlesFifoAndUpdatesStatus()
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, new PasswordService(), new DummyJwtService(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Credit Shop",
            "Owner",
            "credit@shop.in",
            "9988776655",
            "Pune",
            "Maharashtra",
            "Pass@1234",
            false,
            null,
            "STARTER",
            "KIRANA"));

        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);

        var prodService = new ProductService(_db, _tenantContext, audit);
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Custom", null));
        var prod = await prodService.CreateAsync(new SaveProductRequest(cat.Id, "Sugar 1kg", "SUG-1", null, null, "PKT", 40m, 50m, 0m, 50m, 5m));

        var custService = new CustomerService(_db, _tenantContext, audit);
        var cust = await custService.CreateAsync(new SaveCustomerRequest("Kiran Patel", "9820011223", null, null, null));

        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());

        // Walk-in credit sale must be rejected
        await Assert.ThrowsAsync<DomainException>(() => billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null,
            0m,
            null,
            [new CreateInvoiceItemRequest(prod.Id, 2m, 0m)],
            [])));

        // Invoice 1: ₹100 grand total, ₹40 paid -> ₹60 due (PartiallyPaid)
        var inv1 = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id,
            0m,
            "Part cash",
            [new CreateInvoiceItemRequest(prod.Id, 2m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 40m, null)]));
        Assert.Equal("PartiallyPaid", inv1.Status);
        Assert.Equal(40m, inv1.PaidAmount);
        Assert.Equal(60m, inv1.DueAmount);

        // Invoice 2: ₹150 grand total, ₹0 paid -> ₹150 due (Credit)
        var inv2 = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id,
            0m,
            "Full credit",
            [new CreateInvoiceItemRequest(prod.Id, 3m, 0m)],
            []));
        Assert.Equal("Credit", inv2.Status);
        Assert.Equal(0m, inv2.PaidAmount);
        Assert.Equal(150m, inv2.DueAmount);

        // Customer pending due = 210
        var beforeCollect = (await custService.GetAllAsync(null)).First(c => c.Id == cust.Id);
        Assert.Equal(210m, beforeCollect.PendingDue);

        // Collect ₹100 -> settles Inv 1 completely (₹60 -> Paid) and ₹40 on Inv 2 (₹110 due -> PartiallyPaid)
        var afterFirst = await custService.CollectDuePaymentAsync(cust.Id, new CollectDuePaymentRequest(100m, PaymentMethod.UPI, "UPI-901"));
        Assert.Equal(110m, afterFirst.PendingDue);

        var refreshed1 = await billing.GetInvoiceByIdAsync(inv1.Id);
        var refreshed2 = await billing.GetInvoiceByIdAsync(inv2.Id);
        Assert.Equal("Paid", refreshed1.Status);
        Assert.Equal(0m, refreshed1.DueAmount);
        Assert.Equal("PartiallyPaid", refreshed2.Status);
        Assert.Equal(110m, refreshed2.DueAmount);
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

        public Guid RequireBusinessId() => BusinessId ?? throw new ForbiddenAppException("No business context");
        public Guid RequireUserId() => UserId ?? throw new UnauthorizedAppException("No user context");
    }
}
