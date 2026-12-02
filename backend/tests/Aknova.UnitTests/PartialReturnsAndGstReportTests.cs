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
/// Unit tests verifying partial item returns, stock restoration, due/refund reconciliation,
/// GST slab aggregation, and CA-ready HSN summary CSV export.
/// </summary>
public sealed class PartialReturnsAndGstReportTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly TestTenantContext _tenantContext;
    private readonly AppDbContext _db;

    public PartialReturnsAndGstReportTests()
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
    public async Task PartialReturn_RestocksItems_ReducesDueAndThenPaid_AndPreventsOverReturn()
    {
        var (billing, prodService, _, p5, _) = await SetupStoreAsync(gstRegistered: false);
        var audit = new AuditService(_db, _tenantContext);
        var cust = await new CustomerService(_db, _tenantContext, audit)
            .CreateAsync(new SaveCustomerRequest("Meera", "9811122233", null, null, null));

        // 4 units * ₹100 = ₹400, paid ₹250, due ₹150
        var inv = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id,
            0m,
            "Part payment",
            [new CreateInvoiceItemRequest(p5.Id, 4m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 250m, null)]));

        var lineId = inv.Items[0].Id;

        // Return 1 unit (₹100): reduces due ₹150 -> ₹50, stock 16 -> 17
        var afterFirst = await billing.ReturnItemsAsync(
            inv.Id,
            new ReturnInvoiceRequest([new ReturnInvoiceItemRequest(lineId, 1m)], "Damaged seal"));

        Assert.Equal(100m, afterFirst.ReturnedAmount);
        Assert.Equal(50m, afterFirst.DueAmount);
        Assert.Equal(250m, afterFirst.PaidAmount);
        Assert.Equal("PartiallyPaid", afterFirst.Status);
        Assert.Equal(1m, afterFirst.Items[0].ReturnedQuantity);

        var prodAfter1 = (await prodService.GetAllAsync(null, null, false)).First(p => p.Id == p5.Id);
        Assert.Equal(17m, prodAfter1.CurrentStock);

        // Return 2 more units (₹200): clears remaining ₹50 due and refunds ₹150 from paid (PaidAmount ₹250 -> ₹100)
        var afterSecond = await billing.ReturnItemsAsync(
            inv.Id,
            new ReturnInvoiceRequest([new ReturnInvoiceItemRequest(lineId, 2m)], "Customer changed mind"));

        Assert.Equal(300m, afterSecond.ReturnedAmount);
        Assert.Equal(0m, afterSecond.DueAmount);
        Assert.Equal(100m, afterSecond.PaidAmount);
        Assert.Equal("Paid", afterSecond.Status);
        Assert.Equal(3m, afterSecond.Items[0].ReturnedQuantity);

        // Attempting to return 2 more when only 1 remains must throw
        await Assert.ThrowsAsync<DomainException>(() => billing.ReturnItemsAsync(
            inv.Id,
            new ReturnInvoiceRequest([new ReturnInvoiceItemRequest(lineId, 2m)], "Too many")));

        // Cancel remaining 1 unit -> stock restores only 1 (19 -> 20), invoice becomes Cancelled
        var cancelled = await billing.CancelInvoiceAsync(inv.Id, new CancelInvoiceRequest("Final item returned"));
        Assert.Equal("Cancelled", cancelled.Status);
        var prodAfterCancel = (await prodService.GetAllAsync(null, null, false)).First(p => p.Id == p5.Id);
        Assert.Equal(20m, prodAfterCancel.CurrentStock);
    }

    [Fact]
    public async Task GstReportAndCsvExport_AggregateNetTaxSlabsAfterPartialReturn()
    {
        var (billing, _, _, p5, p18) = await SetupStoreAsync(gstRegistered: true);

        // TaxInclusive defaults to false: p5 ₹100 + 5% = ₹105 (x2 = ₹210), p18 ₹200 + 18% = ₹236 -> Total ₹446.
        // Returning 1 unit of p5 (-₹105) leaves NetRevenue ₹341: slab 5% (100 taxable + 5 tax), slab 18% (200 taxable + 36 tax).
        var inv = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null,
            0m,
            null,
            [
                new CreateInvoiceItemRequest(p5.Id, 2m, 0m),
                new CreateInvoiceItemRequest(p18.Id, 1m, 0m)
            ],
            [new CreateInvoicePaymentRequest(PaymentMethod.UPI, 446m, "UPI-1")]));

        var item5 = inv.Items.First(i => i.ProductId == p5.Id);
        await billing.ReturnItemsAsync(
            inv.Id,
            new ReturnInvoiceRequest([new ReturnInvoiceItemRequest(item5.Id, 1m)], "Returned 1"));

        var reports = new ReportService(_db, _tenantContext);
        var today = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve("Asia/Kolkata"));
        var report = await reports.GetDailyReportAsync(today);

        Assert.Equal(341m, report.NetRevenue);
        Assert.NotNull(report.TaxBreakdown);
        Assert.Equal(2, report.TaxBreakdown!.Count);

        var slab5 = report.TaxBreakdown.First(s => s.TaxRate == 5m);
        var slab18 = report.TaxBreakdown.First(s => s.TaxRate == 18m);
        Assert.Equal(100.00m, slab5.TaxableValue);
        Assert.Equal(5.00m, slab5.TaxAmount);
        Assert.Equal(2.50m, slab5.CgstAmount);
        Assert.Equal(2.50m, slab5.SgstAmount);
        Assert.Equal(200.00m, slab18.TaxableValue);
        Assert.Equal(36.00m, slab18.TaxAmount);

        var csvBytes = await reports.ExportGstSummaryCsvAsync(today, null, null);
        var csv = System.Text.Encoding.UTF8.GetString(csvBytes);
        Assert.Contains("HSN_SAC,TaxRatePercent,NetQuantity,TaxableValue,CGST,SGST,TotalGST,TotalValue", csv);
        Assert.Contains("1006,5.00,1,100.00,2.50,2.50,5.00,105.00", csv);
        Assert.Contains("8504,18.00,1,200.00,18.00,18.00,36.00,236.00", csv);
    }

    private async Task<(BillingService Billing, ProductService Products, ProductDto P0, ProductDto P5, ProductDto P18)> SetupStoreAsync(bool gstRegistered)
    {
        var audit = new AuditService(_db, _tenantContext);
        var auth = new AuthService(_db, new PasswordService(), new DummyJwtService(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "GST Store",
            "Owner",
            gstRegistered ? "gst@store.in" : "ret@store.in",
            "9800112233",
            "Bengaluru",
            "Karnataka",
            "Pass@1234",
            gstRegistered,
            gstRegistered ? "29AABCG1234F1Z5" : null,
            "STARTER",
            null));

        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);

        var prodService = new ProductService(_db, _tenantContext, audit);
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("General", null));

        var p5 = await prodService.CreateAsync(new SaveProductRequest(
            cat.Id, "Basmati Rice", "RICE-1", null, "1006", "PKT", 80m, 100m, gstRegistered ? 5m : 0m, 20m, 5m));
        var p18 = await prodService.CreateAsync(new SaveProductRequest(
            cat.Id, "LED Bulb", "LED-18", null, "8504", "PCS", 150m, 200m, gstRegistered ? 18m : 0m, 10m, 2m));

        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());
        return (billing, prodService, p5, p5, p18);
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
