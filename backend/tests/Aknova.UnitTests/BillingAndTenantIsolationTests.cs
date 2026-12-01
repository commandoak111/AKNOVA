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

public sealed class BillingAndTenantIsolationTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly MutableTenantContext _tenantContext;
    private readonly AppDbContext _db;
    private readonly IPasswordService _passwordService = new PasswordService();

    public BillingAndTenantIsolationTests()
    {
        _connection = new SqliteConnection("Filename=:memory:");
        _connection.Open();

        _tenantContext = new MutableTenantContext();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(_connection)
            .Options;

        _db = new AppDbContext(options, _tenantContext);
        _db.Database.EnsureCreated();

        SeedRolesAndPlans();
    }

    private void SeedRolesAndPlans()
    {
        foreach (var r in RoleNames.All)
            _db.Roles.Add(new Role { Name = r, Description = r });

        _db.SubscriptionPlans.Add(new SubscriptionPlan
        {
            Code = "STARTER",
            Name = "Starter",
            MonthlyPrice = 299m,
            MaxUsers = 3,
            MaxProducts = 100,
            FeaturesJson = "[]"
        });

        _db.SaveChanges();
    }

    [Fact]
    public async Task GlobalQueryFilter_IsolatesProductsAndInvoicesAcrossTenants()
    {
        var tenantA = await CreateTenantAsync("Shop Alpha", "alpha@shop.in");
        var tenantB = await CreateTenantAsync("Shop Beta", "beta@shop.in");

        // Switch to Tenant A and create category + product
        _tenantContext.SetTenant(tenantA.BusinessId, tenantA.UserId, [RoleNames.BusinessOwner]);
        var catService = new CategoryService(_db, _tenantContext);
        var catA = await catService.CreateAsync(new SaveCategoryRequest("Beverages", null));

        var audit = new AuditService(_db, _tenantContext);
        var prodService = new ProductService(_db, _tenantContext, audit);
        await prodService.CreateAsync(new SaveProductRequest(catA.Id, "Green Tea", "TEA-1", null, null, "BOX", 80m, 120m, 5m, 10m, 2m));

        // Switch to Tenant B — Tenant B must see 0 categories and 0 products
        _tenantContext.SetTenant(tenantB.BusinessId, tenantB.UserId, [RoleNames.BusinessOwner]);
        var tenantBCategories = await catService.GetAllAsync();
        var tenantBProducts = await prodService.GetAllAsync(null, null, false);

        Assert.Empty(tenantBCategories);
        Assert.Empty(tenantBProducts);
    }

    [Fact]
    public async Task CreateAndCancelInvoice_DeductsAndRestoresStockAtomically()
    {
        var tenant = await CreateTenantAsync("Metro Mart", "metro@shop.in");
        _tenantContext.SetTenant(tenant.BusinessId, tenant.UserId, [RoleNames.BusinessOwner]);

        var audit = new AuditService(_db, _tenantContext);
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Groceries", null));
        var prod = await new ProductService(_db, _tenantContext, audit)
            .CreateAsync(new SaveProductRequest(cat.Id, "Wheat Flour 5kg", "FLR-5", null, "1101", "BAG", 180m, 240m, 0m, 15m, 3m));

        var billing = new BillingService(_db, _tenantContext, audit, new QuestPdfInvoiceService());

        var created = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            CustomerId: null,
            InvoiceDiscountAmount: 0m,
            Notes: "Counter sale",
            Items: [new CreateInvoiceItemRequest(prod.Id, 4m, 0m)],
            Payments: [new CreateInvoicePaymentRequest(PaymentMethod.UPI, 960m, "UPI-12345")]));

        var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneHelper.Resolve("Asia/Kolkata"));
        Assert.Equal($"INV-{localNow:yyyyMM}-0001", created.InvoiceNumber);
        Assert.Equal(960m, created.GrandTotal);

        var stockAfterSale = await _db.Products.Where(p => p.Id == prod.Id).Select(p => p.CurrentStock).FirstAsync();
        Assert.Equal(11m, stockAfterSale);

        var cancelled = await billing.CancelInvoiceAsync(created.Id, new CancelInvoiceRequest("Customer returned unopened bags"));
        Assert.Equal("Cancelled", cancelled.Status);

        var stockAfterCancel = await _db.Products.Where(p => p.Id == prod.Id).Select(p => p.CurrentStock).FirstAsync();
        Assert.Equal(15m, stockAfterCancel);

        await Assert.ThrowsAsync<DomainException>(() =>
            billing.CancelInvoiceAsync(created.Id, new CancelInvoiceRequest("Duplicate cancel attempt")));
    }

    [Fact]
    public async Task BulkImport_CreatesCategoriesSkipsDuplicatesAndTracksOpeningStock()
    {
        var (bizId, userId) = await CreateTenantAsync("Bulk Store", "bulk@aknova.in");
        _tenantContext.SetTenant(bizId, userId, [RoleNames.BusinessOwner]);

        var audit = new AuditService(_db, _tenantContext);
        var productService = new ProductService(_db, _tenantContext, audit);

        var batch = new List<BulkProductImportItem>
        {
            new("Basmati Rice 5kg", "Staples", "RICE-5", "8901001", "1006", "BAG", 350m, 440m, 5m, 20m, 5m),
            new("Duplicate SKU Item", "Staples", "RICE-5", null, null, "PCS", 10m, 20m, 0m, 5m, 1m),
            new("Fresh Milk 1L", "Dairy", "MILK-1L", "8901002", "0401", "LTR", 48m, 60m, 0m, 15m, 3m),
            new("Zero Price Item", "Dairy", "BAD-1", null, null, "PCS", 10m, 0m, 0m, 1m, 1m)
        };

        var res = await productService.BulkImportAsync(batch);

        Assert.Equal(2, res.ImportedCount);
        Assert.Equal(2, res.CategoriesCreated);
        Assert.Equal(2, res.SkippedCount);
        Assert.Equal(2, await _db.Products.CountAsync());
        Assert.Equal(2, await _db.StockTransactions.CountAsync(t => t.ReferenceType == "BulkImport"));
    }

    private async Task<(Guid BusinessId, Guid UserId)> CreateTenantAsync(string name, string email)
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(
            _db,
            _passwordService,
            new DummyJwtService(),
            _tenantContext,
            audit);

        var res = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            name, "Owner", email, "9999999999", "Bengaluru", "Karnataka", "Password@123", false, null, "STARTER"));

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

    private sealed class MutableTenantContext : ITenantContext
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

