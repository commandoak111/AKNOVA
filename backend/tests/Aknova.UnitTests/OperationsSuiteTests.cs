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
/// Unit tests covering suppliers/purchases + ITC/net P&amp;L reports, expenses,
/// batch/expiry dashboard alerts, quotations conversion, and shift cash Z-reports.
/// </summary>
public sealed class OperationsSuiteTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly TestTenantContext _tenantContext;
    private readonly AppDbContext _db;

    public OperationsSuiteTests()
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
    public async Task PurchasesExpensesAndReports_UpdateStockCostItcAndNetProfit()
    {
        var audit = new AuditService(_db, _tenantContext);
        var (prod, cust) = await SetupTenantAsync(audit);

        var purchaseService = new PurchaseService(_db, _tenantContext, audit);
        var supplier = await purchaseService.CreateSupplierAsync(
            new SaveSupplierRequest("Metro Wholesale", "9800001111", null, "29AABCM1234F1Z2"));

        var expSoon = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(12);
        // Buy 10 units @ ₹100 + 5% GST = ₹1050 (tax = ₹50 ITC), paid ₹500 -> ₹550 payable
        var bill = await purchaseService.CreatePurchaseBillAsync(new CreatePurchaseBillRequest(
            supplier.Id,
            "SUP-001",
            500m,
            "Monthly inward",
            [new CreatePurchaseItemRequest(prod.Id, 10m, 100m, 5m, "B-2026A", expSoon)]));

        Assert.Equal(1050m, bill.GrandTotal);
        Assert.Equal(550m, bill.DueAmount);
        Assert.Equal("PartiallyPaid", bill.Status);

        var updatedProd = (await new ProductService(_db, _tenantContext, audit).GetAllAsync(null, null, false)).First(p => p.Id == prod.Id);
        Assert.Equal(20m, updatedProd.CurrentStock); // 10 initial + 10 purchase
        Assert.Equal(100m, updatedProd.CostPrice);
        Assert.Equal("B-2026A", updatedProd.BatchNumber);
        Assert.True(updatedProd.IsExpiringSoon);

        // Settle supplier due ₹550
        var settledBill = await purchaseService.PayPurchaseBillAsync(bill.Id, new PaySupplierBillRequest(550m));
        Assert.Equal(0m, settledBill.DueAmount);
        Assert.Equal("Paid", settledBill.Status);

        // Sell 4 units @ ₹150 + 5% GST = ₹630 (output tax ₹30, COGS ₹400, gross profit ₹200)
        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());
        await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id,
            0m,
            null,
            [new CreateInvoiceItemRequest(prod.Id, 4m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 630m, null)]));

        // Record Cash Expense ₹80
        var expenseService = new ExpenseService(_db, _tenantContext, audit);
        await expenseService.CreateExpenseAsync(new CreateExpenseRequest(
            ExpenseCategory.Utilities, "Electricity & courier", 80m, PaymentMethod.Cash));

        // Verify Dashboard Expiring alert
        var dash = await new DashboardService(_db, _tenantContext).GetSummaryAsync();
        Assert.Equal(1, dash.ExpiringSoonCount);

        // Verify Reports: Output tax 30 - ITC 50 = -20 NetGstPayable; Gross profit 200 - Expense 80 = 120 NetProfitAfterExpenses
        var today = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve("Asia/Kolkata"));
        var report = await new ReportService(_db, _tenantContext).GetDailyReportAsync(today);
        Assert.Equal(50m, report.InputTaxCredit);
        Assert.Equal(-20m, report.NetGstPayable);
        Assert.Equal(80m, report.TotalExpenses);
        Assert.Equal(120m, report.NetProfitAfterExpenses);

        // Verify Shift Cash Summary & Close Z-Report
        var shiftService = new ShiftService(_db, _tenantContext, audit);
        var summary = await shiftService.GetCurrentSummaryAsync();
        Assert.Equal(630m, summary.CashSales);
        Assert.Equal(80m, summary.CashExpenses);
        Assert.Equal(550m, summary.NetExpectedCashBeforeFloat);

        var closed = await shiftService.CloseShiftAsync(new CloseShiftRequest(1000m, 1545m, "Shift 1 done"));
        Assert.Equal(1550m, closed.ExpectedCash);
        Assert.Equal(-5m, closed.Variance);
    }

    [Fact]
    public async Task Quotations_CreateWithoutStockDeduction_AndConvertToInvoice()
    {
        var audit = new AuditService(_db, _tenantContext);
        var (prod, cust) = await SetupTenantAsync(audit);
        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());
        var quoteService = new QuotationService(_db, _tenantContext, audit, billing);

        // Creating quote for 3 units must NOT deduct stock (still 10)
        var quote = await quoteService.CreateAsync(new CreateQuotationRequest(
            cust.Id,
            15,
            0m,
            "Festival bulk quote",
            [new CreateInvoiceItemRequest(prod.Id, 3m, 0m)]));

        Assert.Equal("Open", quote.Status);
        var stockBefore = (await new ProductService(_db, _tenantContext, audit).GetAllAsync(null, null, false)).First(p => p.Id == prod.Id).CurrentStock;
        Assert.Equal(10m, stockBefore);

        // Convert quote -> creates invoice & deducts stock to 7
        var inv = await quoteService.ConvertToInvoiceAsync(quote.Id, new ConvertQuotationRequest());
        Assert.Equal(quote.GrandTotal, inv.GrandTotal);

        var refreshedQuote = await quoteService.GetByIdAsync(quote.Id);
        Assert.Equal("Converted", refreshedQuote.Status);
        Assert.Equal(inv.Id, refreshedQuote.ConvertedInvoiceId);

        var stockAfter = (await new ProductService(_db, _tenantContext, audit).GetAllAsync(null, null, false)).First(p => p.Id == prod.Id).CurrentStock;
        Assert.Equal(7m, stockAfter);
    }

    private async Task<(ProductDto Product, CustomerDto Customer)> SetupTenantAsync(AuditService audit)
    {
        var auth = new AuthService(_db, new PasswordService(), new DummyJwtService(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Ops Test Mart",
            "Owner",
            $"ops-{Guid.NewGuid():N}@shop.in",
            "9800112233",
            "Bengaluru",
            "Karnataka",
            "Pass@1234",
            true,
            "29AABCO1234F1Z5",
            "STARTER",
            null));

        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);

        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("General", null));
        var prod = await new ProductService(_db, _tenantContext, audit).CreateAsync(new SaveProductRequest(
            cat.Id, "Herbal Syrup", "SYR-1", null, "3004", "BTL", 90m, 150m, 5m, 10m, 3m));
        var cust = await new CustomerService(_db, _tenantContext, audit).CreateAsync(
            new SaveCustomerRequest("Ravi Kumar", "9911223344", null, null, null));

        return (prod, cust);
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
