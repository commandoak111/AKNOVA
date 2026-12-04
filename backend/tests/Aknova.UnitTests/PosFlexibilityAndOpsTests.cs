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

public sealed class PosFlexibilityAndOpsTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly TestTenantContext _tenantContext;
    private readonly AppDbContext _db;

    public PosFlexibilityAndOpsTests()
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
            Code = "PRO",
            Name = "Pro",
            MonthlyPrice = 799m,
            MaxUsers = 10,
            MaxProducts = 1000,
            FeaturesJson = "[\"branches\",\"gst_compliance\"]"
        });

        _db.SaveChanges();
    }

    [Fact]
    public async Task CustomServiceLine_UnitPriceOverride_AutoRoundOff_AndEmailPdf_WorkEndToEnd()
    {
        var audit = new AuditService(_db, _tenantContext);
        var emailSender = new CapturingEmailSender();
        var (billing, prodService, settingsService, item, cust) = await SetupStoreAsync(audit, emailSender);

        // Enable auto round-off and set monthly sales target
        var cur = await settingsService.GetSettingsAsync();
        await settingsService.UpdateSettingsAsync(new UpdateBusinessSettingsRequest(
            cur.BusinessDisplayName, cur.Address, cur.Phone, cur.Email, cur.LogoUrl,
            cur.IsGstRegistered, cur.IsTaxInclusive, cur.Gstin, cur.TaxLabel, cur.DefaultTaxRate,
            cur.InvoicePrefix, cur.InvoiceFooterNote, cur.TimeZoneId, cur.City, cur.State,
            cur.UpiId, cur.EnableLoyaltyPoints, cur.LoyaltyEarnPer100, cur.LoyaltyPointValue,
            cur.MaxCashierDiscountPercent, cur.ManagerOverridePin, cur.AutoDueRemindersEnabled,
            EnableAutoRoundOff: true, MonthlySalesTarget: 25000m));

        // 1 catalog product with overridden rate 95.30 + 1 custom service charge (no ProductId) @ 50.40
        // Raw total: 95.30 + 50.40 = 145.70 -> rounded to 146.00 with RoundOffAmount = +0.30
        var invoice = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id,
            0m,
            "Custom rate & service test",
            new[]
            {
                new CreateInvoiceItemRequest(item.Id, 1m, 0m, UnitPrice: 95.30m),
                new CreateInvoiceItemRequest(null, 1m, 0m, CustomName: "Home Delivery & Installation", UnitPrice: 50.40m, TaxRate: 0m)
            },
            new[] { new CreateInvoicePaymentRequest(PaymentMethod.UPI, 146.00m, "UPI-TEST") }));

        Assert.Equal(146.00m, invoice.GrandTotal);
        Assert.Equal(0.30m, invoice.RoundOffAmount);
        Assert.Equal(2, invoice.Items.Count);
        Assert.Contains(invoice.Items, i => i.ProductId == item.Id && i.UnitPrice == 95.30m);
        Assert.Contains(invoice.Items, i => i.ProductId == null && i.ProductName == "Home Delivery & Installation" && i.UnitPrice == 50.40m);

        // Stock was deducted only for catalog item (10 -> 9); custom service line did not create StockTransaction
        var updatedProduct = await _db.Products.AsNoTracking().FirstAsync(p => p.Id == item.Id);
        Assert.Equal(9m, updatedProduct.CurrentStock);
        var txCount = await _db.StockTransactions.CountAsync(t => t.ReferenceId == invoice.Id);
        Assert.Equal(1, txCount);

        // Email PDF uses customer email by default
        var emailResult = await billing.EmailInvoicePdfAsync(invoice.Id, new EmailInvoicePdfRequest());
        Assert.True(emailResult.DeliveredViaSmtp);
        Assert.Equal("buyer@store.in", emailResult.RecipientEmail);
        Assert.Single(emailSender.Sent);
        Assert.Equal($"{invoice.InvoiceNumber}.pdf", emailSender.Sent[0].FileName);
    }

    [Fact]
    public async Task Coupon_ValidatesLimits_ExemptsCashierPin_AndRevertsUsageOnCancel()
    {
        var audit = new AuditService(_db, _tenantContext);
        var (billing, _, settingsService, item, cust) = await SetupStoreAsync(audit);
        var couponService = new CouponService(_db, _tenantContext, audit);

        var cur = await settingsService.GetSettingsAsync();
        await settingsService.UpdateSettingsAsync(new UpdateBusinessSettingsRequest(
            cur.BusinessDisplayName, cur.Address, cur.Phone, cur.Email, cur.LogoUrl,
            cur.IsGstRegistered, cur.IsTaxInclusive, cur.Gstin, cur.TaxLabel, cur.DefaultTaxRate,
            cur.InvoicePrefix, cur.InvoiceFooterNote, cur.TimeZoneId, cur.City, cur.State,
            cur.UpiId, cur.EnableLoyaltyPoints, cur.LoyaltyEarnPer100, cur.LoyaltyPointValue,
            MaxCashierDiscountPercent: 5m, ManagerOverridePin: "9999",
            cur.AutoDueRemindersEnabled, false, null));

        var coupon = await couponService.CreateAsync(new SaveCouponRequest(
            "FEST20", "Festival 20% Off", "Percent", 20m, MinOrderAmount: 200m, MaxDiscountAmount: 100m, UsageLimit: 1));

        var tooSmall = await couponService.ValidateAsync(new ValidateCouponRequest("FEST20", 150m));
        Assert.False(tooSmall.IsValid);

        var ok = await couponService.ValidateAsync(new ValidateCouponRequest("FEST20", 600m));
        Assert.True(ok.IsValid);
        Assert.Equal(100m, ok.DiscountAmount); // capped by MaxDiscountAmount

        // Switch to Cashier (max 5% manual discount) and apply 20% coupon WITHOUT Manager PIN
        _tenantContext.SetTenant(_tenantContext.BusinessId!.Value, _tenantContext.UserId!.Value, [RoleNames.Cashier]);

        var invoice = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id,
            0m,
            null,
            new[] { new CreateInvoiceItemRequest(item.Id, 2m, 0m) }, // 2 x 200 = 400 -> 20% = 80 off -> 320
            new[] { new CreateInvoicePaymentRequest(PaymentMethod.Cash, 320m) },
            CouponCode: "fest20"));

        Assert.Equal("FEST20", invoice.CouponCode);
        Assert.Equal(80m, invoice.CouponDiscountAmount);
        Assert.Equal(320m, invoice.GrandTotal);

        // Second use blocked by UsageLimit = 1
        await Assert.ThrowsAsync<DomainException>(() => billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id,
            0m,
            null,
            new[] { new CreateInvoiceItemRequest(item.Id, 2m, 0m) },
            new[] { new CreateInvoicePaymentRequest(PaymentMethod.Cash, 320m) },
            CouponCode: "FEST20")));

        // Cancel invoice restores coupon usage count so UsedCount returns to 0
        await billing.CancelInvoiceAsync(invoice.Id, new CancelInvoiceRequest("Customer returned before dispatch"));
        var postCancelCheck = await couponService.ValidateAsync(new ValidateCouponRequest("FEST20", 400m));
        Assert.True(postCancelCheck.IsValid);
    }

    [Fact]
    public async Task DashboardAlerts_SalesTarget_AndReportExpenseCategoryBreakdown_WorkTogether()
    {
        var audit = new AuditService(_db, _tenantContext);
        var (billing, prodService, settingsService, item, cust) = await SetupStoreAsync(audit);

        var cur = await settingsService.GetSettingsAsync();
        await settingsService.UpdateSettingsAsync(new UpdateBusinessSettingsRequest(
            cur.BusinessDisplayName, cur.Address, cur.Phone, cur.Email, cur.LogoUrl,
            cur.IsGstRegistered, cur.IsTaxInclusive, cur.Gstin, cur.TaxLabel, cur.DefaultTaxRate,
            cur.InvoicePrefix, cur.InvoiceFooterNote, cur.TimeZoneId, cur.City, cur.State,
            cur.UpiId, cur.EnableLoyaltyPoints, cur.LoyaltyEarnPer100, cur.LoyaltyPointValue,
            cur.MaxCashierDiscountPercent, cur.ManagerOverridePin, cur.AutoDueRemindersEnabled,
            false, MonthlySalesTarget: 5000m));

        // Add expenses in two categories
        var expenseService = new ExpenseService(_db, _tenantContext, audit);
        await expenseService.CreateExpenseAsync(new CreateExpenseRequest(ExpenseCategory.Rent, "Shop Rent", 1200m, PaymentMethod.Cash));
        await expenseService.CreateExpenseAsync(new CreateExpenseRequest(ExpenseCategory.Utilities, "Power Bill", 300m, PaymentMethod.UPI));

        // Create a low-stock product (stock 1, reorder 5) + credit invoice + custom service line
        var catId = item.CategoryId;
        var lowProd = await prodService.CreateAsync(new SaveProductRequest(catId, "Low Sugar", "SUG-1", null, null, "KG", 30m, 45m, 0m, 1m, 5m));

        await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id,
            0m,
            null,
            new[]
            {
                new CreateInvoiceItemRequest(lowProd.Id, 1m, 0m),
                new CreateInvoiceItemRequest(null, 1m, 0m, CustomName: "Packaging Charge", UnitPrice: 25m, TaxRate: 0m)
            },
            new[] { new CreateInvoicePaymentRequest(PaymentMethod.Cash, 20m) })); // 50 due

        var dash = new DashboardService(_db, _tenantContext);
        var summary = await dash.GetSummaryAsync();
        Assert.Equal(5000m, summary.MonthlySalesTarget);
        Assert.Equal(1500m, summary.CurrentMonthExpenses);

        var alerts = await dash.GetAlertsAsync();
        Assert.Contains(alerts, a => a.Id == "low-stock");
        Assert.Contains(alerts, a => a.Id == "pending-dues");

        var reports = new ReportService(_db, _tenantContext);
        var today = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve("Asia/Kolkata"));
        var rep = await reports.GetDailyReportAsync(today);
        Assert.NotNull(rep.ExpenseCategoryBreakdown);
        Assert.Equal(2, rep.ExpenseCategoryBreakdown!.Count);
        Assert.Equal("Rent", rep.ExpenseCategoryBreakdown[0].Category);
        Assert.Equal(1200m, rep.ExpenseCategoryBreakdown[0].Amount);
        Assert.Equal(80.0m, rep.ExpenseCategoryBreakdown[0].SharePercent);
    }

    private async Task<(BillingService Billing, ProductService Products, BusinessSettingsService Settings, ProductDto Item, CustomerDto Customer)>
        SetupStoreAsync(AuditService audit, IEmailSender? emailSender = null)
    {
        var auth = new AuthService(_db, new PasswordService(), new DummyJwtService(), _tenantContext, audit);
        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Flex POS Store",
            "Owner",
            "flex@store.in",
            "9800112233",
            "Bengaluru",
            "Karnataka",
            "Pass@1234",
            false,
            null,
            "PRO",
            null));

        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, [RoleNames.BusinessOwner]);

        var prodService = new ProductService(_db, _tenantContext, audit);
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("General", null));
        var item = await prodService.CreateAsync(new SaveProductRequest(cat.Id, "Almonds 250g", "ALM-250", null, "0802", "PKT", 150m, 200m, 0m, 10m, 2m));

        var cust = await new CustomerService(_db, _tenantContext, audit)
            .CreateAsync(new SaveCustomerRequest("Aditi", "9876543210", "buyer@store.in", null, null));

        var billing = new BillingService(_db, _tenantContext, audit, new FakePdfService(), null, emailSender);
        var settingsService = new BusinessSettingsService(_db, _tenantContext, audit);
        return (billing, prodService, settingsService, item, cust);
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

    private sealed class FakePdfService : IInvoicePdfService
    {
        public byte[] GenerateInvoicePdf(InvoicePdfData data) => "%PDF-1.4\n"u8.ToArray();
        public byte[] GenerateQuotationPdf(QuotationPdfData data) => [];
        public byte[] GenerateShiftReportPdf(ShiftClosePdfData data) => [];
    }

    private sealed class CapturingEmailSender : IEmailSender
    {
        public bool IsConfigured => true;
        public bool ExposeDevResetCode => true;
        public List<(string To, string Subject, string FileName, int Bytes)> Sent { get; } = [];

        public Task SendAsync(string toEmail, string subject, string textBody, CancellationToken ct = default)
            => Task.CompletedTask;

        public Task SendWithAttachmentAsync(
            string toEmail, string subject, string textBody,
            byte[] attachmentBytes, string attachmentFileName, string contentType = "application/pdf", CancellationToken ct = default)
        {
            Sent.Add((toEmail, subject, attachmentFileName, attachmentBytes.Length));
            return Task.CompletedTask;
        }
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
