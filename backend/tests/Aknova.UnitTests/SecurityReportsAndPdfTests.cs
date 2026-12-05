using System.Text;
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

public sealed class SecurityReportsAndPdfTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly TestTenantContext _tenantContext;
    private readonly AppDbContext _db;
    private readonly IPasswordService _passwordService = new PasswordService();

    public SecurityReportsAndPdfTests()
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
            MaxUsers = 2,
            MaxProducts = 50,
            FeaturesJson = "[]"
        });
        _db.SaveChanges();
    }

    [Fact]
    public async Task TenantUserService_BlocksRoleEscalationAndEnforcesPlanUserLimit()
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, _passwordService, new StubJwt(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "AK Retail", "Owner", "owner@akretail.in", "9876543210", "Chennai", "TN", "Pass@1234", false, null, "STARTER"));

        _tenantContext.Set(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);
        var userService = new TenantUserService(_db, _tenantContext, _passwordService, audit);

        // Cannot assign SuperAdmin or BusinessOwner via staff endpoint
        await Assert.ThrowsAsync<DomainException>(() =>
            userService.CreateAsync(new CreateTenantUserRequest("Hacker", "hack@akretail.in", "9999999999", RoleNames.SuperAdmin, "Pass@1234")));

        // Can add 1 Cashier (total active users = 2, matching STARTER MaxUsers = 2)
        var cashier = await userService.CreateAsync(new CreateTenantUserRequest(
            "Cashier One", "cashier@akretail.in", "9999999991", RoleNames.Cashier, "Pass@1234"));
        Assert.Equal(RoleNames.Cashier, cashier.Role);

        // Adding a 3rd active user exceeds Starter limit (2)
        await Assert.ThrowsAsync<DomainException>(() =>
            userService.CreateAsync(new CreateTenantUserRequest("Extra", "extra@akretail.in", "9999999992", RoleNames.Cashier, "Pass@1234")));
    }

    [Fact]
    public async Task SuperAdminService_DeniesNonSuperAdminUsers()
    {
        _tenantContext.Set(Guid.NewGuid(), Guid.NewGuid(), [RoleNames.BusinessOwner]);
        var adminService = new SuperAdminService(_db, _tenantContext, new AuditService(_db, _tenantContext));

        await Assert.ThrowsAsync<ForbiddenAppException>(() => adminService.GetStatsAsync());
    }

    [Fact]
    public void QuestPdfInvoiceService_GeneratesValidPdfDocument()
    {
        var pdfService = new QuestPdfInvoiceService();
        var bytes = pdfService.GenerateInvoicePdf(new InvoicePdfData(
            BusinessName: "AKNOVA Demo Shop",
            Address: "MG Road, Bengaluru",
            Phone: "+91 98765 43210",
            Email: "shop@aknova.in",
            LogoUrl: null,
            IsGstRegistered: true,
            Gstin: "29ABCDE1234F1Z5",
            TaxLabel: "GST",
            InvoiceFooterNote: "Thank you!",
            InvoiceNumber: "INV-202612-0001",
            InvoiceDate: DateTime.UtcNow,
            Status: "Paid",
            CustomerName: "Walk-in Customer",
            CustomerPhone: null,
            CustomerGstin: null,
            Subtotal: 500m,
            DiscountAmount: 0m,
            TaxAmount: 90m,
            GrandTotal: 590m,
            Items: [new InvoicePdfLineItem("Wireless Mouse", "8471", 1m, "PCS", 500m, 0m, 18m, 90m, 590m)],
            Payments: [new InvoicePdfPayment("UPI", 590m, "UPI-9988")]));

        Assert.True(bytes.Length > 1000);
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(bytes, 0, 5));
    }

    [Fact]
    public async Task ReportService_ExportsCsvAndAuditLogsForTenantOnly()
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, _passwordService, new StubJwt(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "CSV Mart", "Owner", "csv@mart.in", "9876543219", "Bengaluru", "KA", "Pass@1234", false, null, "STARTER"));

        _tenantContext.Set(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Snacks", null));
        var prod = await new ProductService(_db, _tenantContext, audit)
            .CreateAsync(new SaveProductRequest(cat.Id, "Chips", "CHP-1", null, null, "PKT", 10m, 20m, 0m, 10m, 2m));

        var billing = new BillingService(_db, _tenantContext, audit, new QuestPdfInvoiceService());
        await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null, 0m, null, [new CreateInvoiceItemRequest(prod.Id, 2m, 0m)], [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 40m)]));

        var reports = new ReportService(_db, _tenantContext);
        var shopToday = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve("Asia/Kolkata"));
        var csvBytes = await reports.ExportSalesCsvAsync(shopToday, null, null);
        var csv = Encoding.UTF8.GetString(csvBytes);
        Assert.Contains("InvoiceNumber,LocalDateTime,Status", csv);
        Assert.Contains("40.00", csv);

        var logs = await reports.GetAuditLogsAsync();
        Assert.Contains(logs, l => l.Action == "InvoiceCreated");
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
            BusinessId = businessId;
            UserId = userId;
            Roles = roles;
        }

        public Guid RequireBusinessId() => BusinessId ?? throw new ForbiddenAppException("No business context");
        public Guid RequireUserId() => UserId ?? throw new UnauthorizedAppException("No user context");
    }
}
