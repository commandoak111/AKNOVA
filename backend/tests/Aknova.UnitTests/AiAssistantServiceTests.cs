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

public sealed class AiAssistantServiceTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly TestTenantContext _tenantContext;
    private readonly AppDbContext _db;

    public AiAssistantServiceTests()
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
    public async Task GetInsightsAsync_ComputesForecastReorderAndDeadStock_ScopedToTenant()
    {
        var tenantA = await CreateTenantAsync("AI Mart A", "aia@shop.in");
        var tenantB = await CreateTenantAsync("AI Mart B", "aib@shop.in");

        _tenantContext.SetTenant(tenantA.BusinessId, tenantA.UserId, [RoleNames.BusinessOwner]);
        var audit = new AuditService(_db, _tenantContext);
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Staples", null));
        var prodService = new ProductService(_db, _tenantContext, audit);

        var fastSeller = await prodService.CreateAsync(
            new SaveProductRequest(cat.Id, "Chakki Atta 5kg", "ATT-5", null, null, "BAG", 210m, 265m, 5m, 10m, 4m));
        var companion = await prodService.CreateAsync(
            new SaveProductRequest(cat.Id, "Cold Pressed Oil 1L", "OIL-1", null, null, "BTL", 260m, 320m, 5m, 20m, 5m));
        await prodService.CreateAsync(
            new SaveProductRequest(cat.Id, "Slow Spice Pack", "SPC-9", null, null, "PKT", 100m, 140m, 5m, 8m, 2m));

        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());

        var lineTotal1 = Math.Round(6m * 265m * 1.05m, 2);
        var lineTotal2 = Math.Round(2m * 320m * 1.05m, 2);
        await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null,
            0m,
            null,
            [
                new CreateInvoiceItemRequest(fastSeller.Id, 6m, 0m),
                new CreateInvoiceItemRequest(companion.Id, 2m, 0m)
            ],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, lineTotal1 + lineTotal2, null)]));

        var ai = new AiAssistantService(_db, _tenantContext);
        var insights = await ai.GetInsightsAsync();

        Assert.True(insights.ProjectedNext7DaysRevenue > 0m);
        Assert.Contains(insights.ReorderPredictions, r => r.ProductId == fastSeller.Id);
        Assert.Contains(insights.SlowMovingItems, s => s.ProductName == "Slow Spice Pack" && s.LockedCapital == 800m);

        _tenantContext.SetTenant(tenantB.BusinessId, tenantB.UserId, [RoleNames.BusinessOwner]);
        var bInsights = await ai.GetInsightsAsync();
        Assert.Equal(0m, bInsights.ProjectedNext7DaysRevenue);
        Assert.Empty(bInsights.ReorderPredictions);
        Assert.Empty(bInsights.SlowMovingItems);
    }

    [Fact]
    public async Task ParseNaturalOrderAndCoPurchaseRecommendations_WorkOnLiveCatalog()
    {
        var tenant = await CreateTenantAsync("Order Parse Shop", "parse@shop.in");
        _tenantContext.SetTenant(tenant.BusinessId, tenant.UserId, [RoleNames.BusinessOwner]);

        var audit = new AuditService(_db, _tenantContext);
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Bakery", null));
        var prodService = new ProductService(_db, _tenantContext, audit);

        var bread = await prodService.CreateAsync(
            new SaveProductRequest(cat.Id, "Multigrain Loaf Bread", "BRD-1", null, null, "PKT", 38m, 55m, 0m, 25m, 5m));
        var butter = await prodService.CreateAsync(
            new SaveProductRequest(cat.Id, "Salted Butter 100g", "BTR-1", null, null, "PKT", 45m, 58m, 0m, 20m, 4m));

        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());

        await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null,
            0m,
            null,
            [
                new CreateInvoiceItemRequest(bread.Id, 1m, 0m),
                new CreateInvoiceItemRequest(butter.Id, 1m, 0m)
            ],
            [new CreateInvoicePaymentRequest(PaymentMethod.UPI, 113m, "UPI123")]));

        var ai = new AiAssistantService(_db, _tenantContext);

        var parsed = await ai.ParseNaturalOrderAsync("2x multigrain bread, salted butter - 3\n9x invisible unicorn");
        Assert.Equal(2, parsed.MatchedItems.Count);
        Assert.Single(parsed.UnmatchedLines);
        Assert.Equal(2m, parsed.MatchedItems.First(x => x.ProductId == bread.Id).Quantity);
        Assert.Equal(3m, parsed.MatchedItems.First(x => x.ProductId == butter.Id).Quantity);

        // Spoken multi-item order (bare numbers, word numbers, trailing qty, "and")
        var spoken = await ai.ParseNaturalOrderAsync("two multigrain bread and salted butter 4");
        Assert.Equal(2, spoken.MatchedItems.Count);
        Assert.Equal(2m, spoken.MatchedItems.First(x => x.ProductId == bread.Id).Quantity);
        Assert.Equal(4m, spoken.MatchedItems.First(x => x.ProductId == butter.Id).Quantity);

        var recs = await ai.GetPosRecommendationsAsync([bread.Id]);
        Assert.Contains(recs, r => r.ProductId == butter.Id);

        var chat = await ai.AskAsync("What were my sales today?");
        Assert.Contains("113.00", chat.Answer);
    }

    private async Task<(Guid BusinessId, Guid UserId)> CreateTenantAsync(string bizName, string email)
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(
            _db,
            new PasswordService(),
            new DummyJwtService(),
            _tenantContext,
            audit);

        var res = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            bizName,
            "Owner",
            email,
            "9876543210",
            "Mumbai",
            "Maharashtra",
            "Pass@1234",
            false,
            null,
            "STARTER"));

        return (res.User.BusinessId!.Value, res.User.Id);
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
