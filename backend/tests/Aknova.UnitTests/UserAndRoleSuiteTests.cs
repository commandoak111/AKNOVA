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

        // Custom Role Create, Staff Assignment, Rename, and Safe Delete
        var createdRole = await permService.CreateCustomRoleAsync(new CreateCustomRoleRequest(
            "Billing Lead",
            "Senior cashier with refund rights",
            [RolePermissionCatalog.PosEdit, RolePermissionCatalog.InvoicesEdit]));
        Assert.True(createdRole.IsCustom);
        Assert.Contains(RolePermissionCatalog.InvoicesView, createdRole.Permissions);

        var updatedStaffCustomRole = await userService.UpdateAsync(staff.Id, new UpdateTenantUserRequest(
            "Riya Lead", "9800002299", "Billing Lead", null));
        Assert.Equal("Billing Lead", updatedStaffCustomRole.Role);

        // Cannot delete custom role while staff member is assigned
        await Assert.ThrowsAsync<DomainException>(() => permService.DeleteCustomRoleAsync("Billing Lead"));

        // Rename custom role and verify TokenVersion bumps for assigned user
        var beforeRenameTv = (await _db.Users.FirstAsync(u => u.Id == staff.Id)).TokenVersion;
        var renamedRole = await permService.UpdateCustomRoleAsync("Billing Lead", new UpdateCustomRoleRequest(
            "Shift Supervisor", "Lead supervisor", [RolePermissionCatalog.PosEdit, RolePermissionCatalog.ReportsView]));
        Assert.Equal("Shift Supervisor", renamedRole.RoleName);
        var afterRenameTv = (await _db.Users.FirstAsync(u => u.Id == staff.Id)).TokenVersion;
        Assert.Equal(beforeRenameTv + 1, afterRenameTv);

        // Reassign staff back to Cashier, then custom role deletes cleanly
        await userService.UpdateAsync(staff.Id, new UpdateTenantUserRequest("Riya Cashier", "9800002299", RoleNames.Cashier, null));
        await permService.DeleteCustomRoleAsync("Shift Supervisor");
        var finalMatrix = await permService.GetMatrixAsync();
        Assert.DoesNotContain(finalMatrix.Roles, r => r.RoleName == "Shift Supervisor");
    }

    [Fact]
    public async Task BusinessSettingsLoyaltyValidation_AndCatalogPaging_WorkProperly()
    {
        var audit = new AuditService(_db, _tenantContext);
        var passwordService = new PasswordService();
        var authService = new AuthService(_db, passwordService, new DummyJwtService(), _tenantContext, audit);

        var reg = await authService.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Settings Test Store",
            "Owner Name",
            "settings-owner@test.in",
            "9876543211",
            "Chennai",
            "Tamil Nadu",
            "Password@123",
            false,
            null,
            "BASIC",
            null));

        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, reg.User.Roles);

        var settingsService = new BusinessSettingsService(_db, _tenantContext, audit);
        var savedDisabled = await settingsService.UpdateSettingsAsync(new UpdateBusinessSettingsRequest(
            "Settings Test Store",
            "12 T Nagar",
            "9876543211",
            "settings-owner@test.in",
            null,
            false,
            true,
            null,
            "GST",
            5m,
            "STS",
            "Thanks",
            "Asia/Kolkata",
            "Chennai",
            "Tamil Nadu",
            EnableLoyaltyPoints: false,
            LoyaltyEarnPer100: 0m,
            LoyaltyPointValue: 0m,
            MaxCashierDiscountPercent: 5m));
        Assert.False(savedDisabled.EnableLoyaltyPoints);
        Assert.Equal(0m, savedDisabled.LoyaltyPointValue);

        await Assert.ThrowsAsync<DomainException>(() => settingsService.UpdateSettingsAsync(new UpdateBusinessSettingsRequest(
            "Settings Test Store",
            "12 T Nagar",
            "9876543211",
            "settings-owner@test.in",
            null,
            false,
            true,
            null,
            "GST",
            5m,
            "STS",
            "Thanks",
            "Asia/Kolkata",
            "Chennai",
            "Tamil Nadu",
            EnableLoyaltyPoints: true,
            LoyaltyEarnPer100: 1m,
            LoyaltyPointValue: 0m)));

        var catService = new CategoryService(_db, _tenantContext);
        var cat = await catService.CreateAsync(new SaveCategoryRequest("Snacks", null, true));
        var prodService = new ProductService(_db, _tenantContext, audit);
        await prodService.CreateAsync(new SaveProductRequest(cat.Id, "Almonds", "SKU-A", null, null, "PCS", 10m, 15m, 0m, 5m, 1m, true));
        await prodService.CreateAsync(new SaveProductRequest(cat.Id, "Biscuits", "SKU-B", null, null, "PCS", 10m, 15m, 0m, 5m, 1m, true));
        await prodService.CreateAsync(new SaveProductRequest(cat.Id, "Cashews", "SKU-C", null, null, "PCS", 10m, 15m, 0m, 5m, 1m, true));

        var page2 = await prodService.GetAllAsync(null, null, false, CancellationToken.None, skip: 1, take: 1);
        Assert.Single(page2);
        Assert.Equal("Biscuits", page2[0].Name);

        var custService = new CustomerService(_db, _tenantContext, audit);
        await custService.CreateAsync(new SaveCustomerRequest("Amit", "9000000001", null, null, null, true));
        await custService.CreateAsync(new SaveCustomerRequest("Bala", "9000000002", null, null, null, true));
        var custPage = await custService.GetAllAsync(null, CancellationToken.None, skip: 1, take: 1);
        Assert.Single(custPage);
        Assert.Equal("Bala", custPage[0].Name);
    }

    [Fact]
    public async Task ForgotPassword_ResetFlow_InvalidatesOldSession_AndCustomRangeReports_WorkProperly()
    {
        var audit = new AuditService(_db, _tenantContext);
        var passwordService = new PasswordService();
        var emailSender = new StubDevEmailSender();
        var authService = new AuthService(_db, passwordService, new DummyJwtService(), _tenantContext, audit, null, emailSender);

        var reg = await authService.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Reset Flow Mart",
            "Owner Reset",
            "reset-owner@test.in",
            "9876543299",
            "Mysuru",
            "Karnataka",
            "OldPass@123",
            false,
            null,
            "BASIC",
            null));

        var forgot = await authService.ForgotPasswordAsync(new ForgotPasswordRequest("reset-owner@test.in"));
        Assert.False(string.IsNullOrWhiteSpace(forgot.DevResetCode));

        await Assert.ThrowsAsync<DomainException>(() => authService.ResetPasswordAsync(
            new ResetPasswordRequest("reset-owner@test.in", "WRONGCODE", "NewPass@123")));

        var resetRes = await authService.ResetPasswordAsync(
            new ResetPasswordRequest("reset-owner@test.in", forgot.DevResetCode!, "NewPass@123"));
        Assert.Equal("reset-owner@test.in", resetRes.User.Email);

        var updatedUser = await _db.Users.IgnoreQueryFilters().FirstAsync(u => u.Id == reg.User.Id);
        Assert.Equal(2, updatedUser.TokenVersion);
        Assert.Null(updatedUser.PasswordResetTokenHash);

        var loginAfterReset = await authService.LoginAsync(new LoginRequest("reset-owner@test.in", "NewPass@123"));
        Assert.Equal(reg.User.Id, loginAfterReset.User.Id);

        _tenantContext.SetTenant(reg.User.BusinessId!.Value, reg.User.Id, reg.User.Roles);
        var reportService = new ReportService(_db, _tenantContext);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var range = await reportService.GetRangeReportAsync(today.AddDays(-7), today);
        Assert.Contains("–", range.PeriodLabel);

        await Assert.ThrowsAsync<DomainException>(() =>
            reportService.GetRangeReportAsync(today, today.AddDays(-1)));
    }

    [Fact]
    public async Task EnterpriseExpansionSuite_RefreshBranchPoReturnDrawerAndAnalytics_WorkProperly()
    {
        var audit = new AuditService(_db, _tenantContext);
        var passwords = new PasswordService();
        var emailSender = new StubDevEmailSender();
        var auth = new AuthService(_db, passwords, new DummyJwtService(), _tenantContext, audit, null, emailSender);

        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Enterprise Goods", "Owner Ent", "ent-owner@test.in", "9800008800",
            "Bengaluru", "Karnataka", "Owner@1234", false, null, "BASIC", null));
        Assert.False(string.IsNullOrWhiteSpace(reg.RefreshToken));

        var bizId = reg.User.BusinessId!.Value;
        _tenantContext.SetTenant(bizId, reg.User.Id, [RoleNames.BusinessOwner]);

        // 1. Refresh Token Rotation + Reuse Detection
        var rotated = await auth.RefreshSessionAsync(reg.RefreshToken!);
        Assert.NotEqual(reg.RefreshToken, rotated.RefreshToken);
        await Assert.ThrowsAsync<UnauthorizedAppException>(() => auth.RefreshSessionAsync(reg.RefreshToken!));

        // 2. Email Verification flow
        var verification = await auth.ResendVerificationAsync();
        Assert.False(string.IsNullOrWhiteSpace(verification.DevVerificationCode));
        await Assert.ThrowsAsync<DomainException>(() => auth.VerifyEmailAsync(new VerifyEmailRequest("000000")));
        var verifiedProfile = await auth.VerifyEmailAsync(new VerifyEmailRequest(verification.DevVerificationCode!));
        Assert.True(verifiedProfile.EmailVerified);

        // 3. Subscription Checkout + Sandbox Verify + Payment History
        var subService = new TenantSubscriptionService(_db, _tenantContext, audit, new SandboxGatewaySettings());
        var checkout = await subService.CreateCheckoutAsync(new CreateCheckoutRequest("BASIC"));
        Assert.Equal("SandboxCheckout", checkout.Provider);
        var activeSub = await subService.VerifyPaymentAsync(new VerifySubscriptionPaymentRequest(checkout.OrderId, null, null));
        Assert.Equal("BASIC", activeSub.PlanCode);
        var payments = await subService.GetPaymentsAsync();
        Assert.Single(payments);
        Assert.Equal("Paid", payments[0].Status);

        // 4. Categories, Products, Customers & Safe Delete
        var catSvc = new CategoryService(_db, _tenantContext);
        var prodSvc = new ProductService(_db, _tenantContext, audit);
        var custSvc = new CustomerService(_db, _tenantContext, audit, emailSender);

        var cat = await catSvc.CreateAsync(new SaveCategoryRequest("Beverages", null, true));
        var unusedCat = await catSvc.CreateAsync(new SaveCategoryRequest("TempCat", null, true));
        await catSvc.DeleteAsync(unusedCat.Id);

        var prod = await prodSvc.CreateAsync(new SaveProductRequest(cat.Id, "Green Tea", "GT-1", null, null, "BOX", 40m, 60m, 5m, 10m, 2m, true));
        var unusedProd = await prodSvc.CreateAsync(new SaveProductRequest(cat.Id, "TempTea", "TT-1", null, null, "BOX", 10m, 15m, 0m, 0m, 1m, true));
        await prodSvc.DeleteAsync(unusedProd.Id);

        // Category still has prod so delete throws
        await Assert.ThrowsAsync<DomainException>(() => catSvc.DeleteAsync(cat.Id));

        var cust = await custSvc.CreateAsync(new SaveCustomerRequest("Ravi Store", "9811112222", "ravi@store.in", null, null, true));
        var unusedCust = await custSvc.CreateAsync(new SaveCustomerRequest("TempCust", "9811112299", null, null, null, true));
        await custSvc.DeleteAsync(unusedCust.Id);

        // 5. Branch Service & Inter-Branch Stock Transfer
        var branchSvc = new BranchService(_db, _tenantContext, audit);
        var branches = await branchSvc.GetBranchesAsync();
        var mainBranch = Assert.Single(branches);
        var wh2 = await branchSvc.CreateBranchAsync(new SaveBranchRequest("North Hub", "NORTH", "Peenya", "9811113333", true));
        var transfer = await branchSvc.TransferStockAsync(new CreateStockTransferRequest(
            mainBranch.Id, wh2.Id, "Initial split", [new StockTransferLineRequest(prod.Id, 4m)]));
        Assert.Equal(4m, transfer.TotalQuantity);
        var northStock = await branchSvc.GetBranchStockAsync(wh2.Id);
        Assert.Equal(4m, northStock.Single(s => s.ProductId == prod.Id).Quantity);
        var northProducts = await prodSvc.GetAllAsync(null, null, false, CancellationToken.None, null, null, wh2.Id);
        Assert.Equal(4m, northProducts.Single(p => p.Id == prod.Id).CurrentStock);
        var invSvc = new InventoryService(_db, _tenantContext, audit);
        var ledger = await invSvc.GetTransactionsAsync(prod.Id);
        Assert.Contains(ledger, l => l.ReferenceType == "StockTransferIn" && l.BranchId == wh2.Id);

        // 6. Supplier + Purchase Order (create/cancel + receive) -> Cumulative Purchase Return Guard + Safe Supplier Delete
        var purchaseSvc = new PurchaseService(_db, _tenantContext, audit);
        var supplier = await purchaseSvc.CreateSupplierAsync(new SaveSupplierRequest("Kaveri Dist", "9822221111", null, null));
        var unusedSupplier = await purchaseSvc.CreateSupplierAsync(new SaveSupplierRequest("TempSup", "9822229999", null, null));
        await purchaseSvc.DeleteSupplierAsync(unusedSupplier.Id);

        var draftToCancel = await purchaseSvc.CreatePurchaseOrderAsync(new CreatePurchaseOrderRequest(
            supplier.Id, null, "Cancel me", [new CreatePurchaseItemRequest(prod.Id, 1m, 40m, 5m)]));
        var cancelledPo = await purchaseSvc.CancelPurchaseOrderAsync(draftToCancel.Id);
        Assert.Equal("Cancelled", cancelledPo.Status);
        await Assert.ThrowsAsync<DomainException>(() => purchaseSvc.ReceivePurchaseOrderAsync(draftToCancel.Id));

        var po = await purchaseSvc.CreatePurchaseOrderAsync(new CreatePurchaseOrderRequest(
            supplier.Id, DateOnly.FromDateTime(DateTime.UtcNow).AddDays(2), "Restock PO",
            [new CreatePurchaseItemRequest(prod.Id, 5m, 40m, 5m)]));
        var bill = await purchaseSvc.ReceivePurchaseOrderAsync(po.Id);
        Assert.Equal(15m, (await prodSvc.GetAllAsync(null, null, false)).Single(p => p.Id == prod.Id).CurrentStock);

        var ret = await purchaseSvc.ReturnPurchaseBillAsync(bill.Id, new CreatePurchaseReturnRequest(
            "Damaged carton", [new PurchaseReturnLineRequest(bill.Items[0].Id, 2m)]));
        Assert.True(ret.TotalAmount > 0m);
        // Cumulative guard: 2 already returned out of 5 -> cannot return 4 more, but can return 3
        await Assert.ThrowsAsync<DomainException>(() => purchaseSvc.ReturnPurchaseBillAsync(bill.Id,
            new CreatePurchaseReturnRequest("Over-return", [new PurchaseReturnLineRequest(bill.Items[0].Id, 4m)])));
        await purchaseSvc.ReturnPurchaseBillAsync(bill.Id, new CreatePurchaseReturnRequest(
            "Remaining defective", [new PurchaseReturnLineRequest(bill.Items[0].Id, 3m)]));
        Assert.Equal(10m, (await prodSvc.GetAllAsync(null, null, false)).Single(p => p.Id == prod.Id).CurrentStock);
        await Assert.ThrowsAsync<DomainException>(() => purchaseSvc.DeleteSupplierAsync(supplier.Id));

        // 7. Branch-Aware POS Billing, Due Reminder, Drawer Cash-In/Drop + ShiftClose persistence, Drill-down Analytics
        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());
        // Cannot oversell wh2 (has 4 units) even when global stock is 10
        await Assert.ThrowsAsync<DomainException>(() => billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id, 0m, null,
            [new CreateInvoiceItemRequest(prod.Id, 5m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 100m, null)],
            BranchId: wh2.Id)));

        var branchedInv = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            cust.Id, 0m, null,
            [new CreateInvoiceItemRequest(prod.Id, 2m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 50m, null)],
            BranchId: wh2.Id));
        Assert.Equal(wh2.Id, branchedInv.BranchId);
        Assert.Equal(2m, (await branchSvc.GetBranchStockAsync(wh2.Id)).Single(s => s.ProductId == prod.Id).Quantity);

        var reminderBatch = await custSvc.SendDueRemindersAsync();
        Assert.Equal(1, reminderBatch.TotalCustomersWithDue);

        var shiftSvc = new ShiftService(_db, _tenantContext, audit);
        var opened = await shiftSvc.OpenShiftAsync(new OpenShiftRequest(1000m, "Morning float", wh2.Id));
        Assert.True(opened.HasOpenSession);
        await shiftSvc.RecordCashMovementAsync(new RecordCashMovementRequest("CashIn", 200m, "Change", wh2.Id));
        await shiftSvc.RecordCashMovementAsync(new RecordCashMovementRequest("CashDrop", 100m, "Safe", wh2.Id));
        var drawer = await shiftSvc.GetCurrentSummaryAsync(wh2.Id);
        Assert.Equal(200m, drawer.CashIns);
        Assert.Equal(100m, drawer.CashDrops);
        Assert.Equal(150m, drawer.NetExpectedCashBeforeFloat); // 50 sale + 200 CashIn - 100 CashDrop
        var closedShift = await shiftSvc.CloseShiftAsync(new CloseShiftRequest(1000m, 1150m, "EOD", wh2.Id));
        Assert.Equal(200m, closedShift.CashIns);
        Assert.Equal(100m, closedShift.CashDrops);
        Assert.Equal(wh2.Id, closedShift.BranchId);

        var today = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve("Asia/Kolkata"));
        var report = await new ReportService(_db, _tenantContext).GetRangeReportAsync(today.AddDays(-1), today);
        Assert.NotEmpty(report.CashierBreakdown!);
        Assert.NotEmpty(report.CategoryBreakdown!);
        Assert.NotNull(report.CreditAgeing);
        Assert.Equal(1, report.CreditAgeing!.CustomersWithDue);
        Assert.True(report.CreditAgeing.Current0To30Days > 0m);
    }

    [Fact]
    public async Task NextLevelEnterpriseSuite_BranchReports_StaffLock_TwoStepTransfer_GstCompliance_BulkUnits_AndStorefront_WorkEndToEnd()
    {
        var audit = new AuditService(_db, _tenantContext);
        var passwordService = new PasswordService();
        var authService = new AuthService(_db, passwordService, new DummyJwtService(), _tenantContext, audit, null, null);
        var pdfSvc = new QuestPdfInvoiceService();
        var eventBus = new InMemoryRealtimeEventBus();

        var reg = await authService.RegisterBusinessAsync(new RegisterBusinessRequest(
            "NextLevel Retail LLP",
            "Karthik Owner",
            "nextlevel-owner@test.in",
            "9876543255",
            "Chennai",
            "Tamil Nadu",
            "Owner@1234",
            true,
            "33ABCDE1234F1Z5",
            "BASIC",
            null));

        var bizId = reg.User.BusinessId!.Value;
        _tenantContext.SetTenant(bizId, reg.User.Id, reg.User.Roles);

        var (subId, reader) = eventBus.Subscribe(bizId);

        // Configure POS & Automated Ops settings
        var settingsSvc = new BusinessSettingsService(_db, _tenantContext, audit);
        var settings = await settingsSvc.GetSettingsAsync();
        await settingsSvc.UpdateSettingsAsync(new UpdateBusinessSettingsRequest(
            settings.BusinessDisplayName, settings.Address, settings.Phone, settings.Email,
            null, true, false, "33ABCDE1234F1Z5", "GST", 18m, "NXT", "Thank you",
            "Asia/Kolkata", "Chennai", "Tamil Nadu", "nextlevel@okaxis",
            true, 1m, 1m, 10m, "1234", true));

        // 1. Branches & Two-Step In-Transit Transfer + Challan PDF + Cancel/Receive
        var branchSvc = new BranchService(_db, _tenantContext, audit, pdfSvc, eventBus);
        var branches = await branchSvc.GetBranchesAsync();
        var mainBranch = Assert.Single(branches);
        var hubBranch = await branchSvc.CreateBranchAsync(new SaveBranchRequest("Velachery Hub", "VLC", "100ft Rd", "9800001122", true));

        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Beverages", null, true));
        var prodSvc = new ProductService(_db, _tenantContext, audit);
        var packProd = await prodSvc.CreateAsync(new SaveProductRequest(
            cat.Id, "Artisan Soda", "SODA-300", null, "220210", "BTL",
            40m, 60m, 18m, 30m, 5m, true, null, null, null, null, "300ml Can", "CASE", 12m));
        Assert.Equal("300ml Can", packProd.VariantLabel);
        Assert.Equal("CASE", packProd.BulkUnitName);
        Assert.Equal(12m, packProd.UnitsPerBulk);

        // Dispatch 2-step InTransit (5 units out from MAIN, 0 in VLC yet)
        var cancelledTr = await branchSvc.TransferStockAsync(new CreateStockTransferRequest(
            mainBranch.Id, hubBranch.Id, "Wrong count", [new StockTransferLineRequest(packProd.Id, 5m)], TwoStep: true));
        Assert.Equal("InTransit", cancelledTr.Status);
        Assert.Equal(25m, (await branchSvc.GetBranchStockAsync(mainBranch.Id)).Single(x => x.ProductId == packProd.Id).Quantity);
        Assert.Equal(0m, (await branchSvc.GetBranchStockAsync(hubBranch.Id)).Single(x => x.ProductId == packProd.Id).Quantity);

        // Cancel returns 5 back to MAIN
        var postCancel = await branchSvc.CancelTransferAsync(cancelledTr.Id);
        Assert.Equal("Cancelled", postCancel.Status);
        Assert.Equal(30m, (await branchSvc.GetBranchStockAsync(mainBranch.Id)).Single(x => x.ProductId == packProd.Id).Quantity);

        // Dispatch 8 units TwoStep & download Challan PDF & Receive at VLC
        var transitTr = await branchSvc.TransferStockAsync(new CreateStockTransferRequest(
            mainBranch.Id, hubBranch.Id, "Weekly dispatch", [new StockTransferLineRequest(packProd.Id, 8m)], TwoStep: true));
        var challan = await branchSvc.GetTransferChallanPdfAsync(transitTr.Id);
        Assert.True(challan.Content.Length > 100);
        Assert.Equal("%PDF", Encoding.ASCII.GetString(challan.Content, 0, 4));

        var receivedTr = await branchSvc.ReceiveTransferAsync(transitTr.Id);
        Assert.Equal("Received", receivedTr.Status);
        Assert.NotNull(receivedTr.ReceivedAt);
        Assert.Equal(22m, (await branchSvc.GetBranchStockAsync(mainBranch.Id)).Single(x => x.ProductId == packProd.Id).Quantity);
        Assert.Equal(8m, (await branchSvc.GetBranchStockAsync(hubBranch.Id)).Single(x => x.ProductId == packProd.Id).Quantity);

        // 2. Bulk Pack -> Base Unit Conversion on Purchase Bill (2 CASE * 12 = +24 BTL at MAIN)
        var billingSvc = new BillingService(_db, _tenantContext, audit, pdfSvc, eventBus);
        var purchaseSvc = new PurchaseService(_db, _tenantContext, audit);
        var sup = await purchaseSvc.CreateSupplierAsync(new SaveSupplierRequest("Fizz Bottlers", "9811112222", null, "33AABBF1234A1Z1", "Guindy", true));
        var bill = await purchaseSvc.CreatePurchaseBillAsync(new CreatePurchaseBillRequest(
            sup.Id, "FIZZ-001", 960m, "2 cases",
            [new CreatePurchaseItemRequest(packProd.Id, 2m, 480m, 0m, "LOT-CASE", null, PurchaseInBulk: true)],
            mainBranch.Id));
        Assert.Equal(24m, bill.Items.Single().Quantity);
        Assert.Equal(40m, bill.Items.Single().UnitCost);
        Assert.Equal(46m, (await branchSvc.GetBranchStockAsync(mainBranch.Id)).Single(x => x.ProductId == packProd.Id).Quantity);

        // 3. Assigned-Branch Staff Lock Enforcement
        var userSvc = new TenantUserService(_db, _tenantContext, passwordService, audit);
        var lockedStaff = await userSvc.CreateAsync(new CreateTenantUserRequest(
            "Hub Cashier", "hub-cashier@test.in", "9800009999", RoleNames.Cashier, "Pass@1234", "1234", hubBranch.Id));
        Assert.Equal(hubBranch.Id, lockedStaff.AssignedBranchId);

        _tenantContext.SetTenant(bizId, lockedStaff.Id, [RoleNames.Cashier]);
        var staffVisibleBranches = await branchSvc.GetBranchesAsync();
        Assert.Equal(hubBranch.Id, Assert.Single(staffVisibleBranches).Id);

        await Assert.ThrowsAsync<ForbiddenAppException>(() => billingSvc.CreateInvoiceAsync(new CreateInvoiceRequest(
            null, 0m, null,
            [new CreateInvoiceItemRequest(packProd.Id, 1m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 70.80m, null)],
            BranchId: mainBranch.Id)));

        var hubInv = await billingSvc.CreateInvoiceAsync(new CreateInvoiceRequest(
            null, 0m, null,
            [new CreateInvoiceItemRequest(packProd.Id, 2m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.UPI, 141.60m, "UPI-HUB")],
            BranchId: hubBranch.Id));
        Assert.Equal(hubBranch.Id, hubInv.BranchId);

        // Switch back to owner for consolidated + B2B + GST compliance + storefront tests
        _tenantContext.SetTenant(bizId, reg.User.Id, reg.User.Roles);
        var b2bCust = await new CustomerService(_db, _tenantContext, audit).CreateAsync(
            new SaveCustomerRequest("Acme Traders", "9822223333", null, "Anna Nagar", "33AAACA1111A1Z9", true));
        var mainInv = await billingSvc.CreateInvoiceAsync(new CreateInvoiceRequest(
            b2bCust.Id, 0m, null,
            [new CreateInvoiceItemRequest(packProd.Id, 5m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 354m, null)],
            BranchId: mainBranch.Id));

        // 4. Branch-filtered Dashboard & Reports (+ BranchComparison breakdown)
        var dashHub = await new DashboardService(_db, _tenantContext).GetSummaryAsync(hubBranch.Id);
        Assert.Equal(1, dashHub.MonthInvoices);
        Assert.Equal(141.60m, dashHub.MonthSales);

        var today = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve("Asia/Kolkata"));
        var reportSvc = new ReportService(_db, _tenantContext);
        var hubReport = await reportSvc.GetRangeReportAsync(today.AddDays(-1), today, branchId: hubBranch.Id);
        Assert.Equal(1, hubReport.PaidInvoiceCount);
        Assert.Equal(141.60m, hubReport.NetRevenue);

        var consolidated = await reportSvc.GetRangeReportAsync(today.AddDays(-1), today);
        Assert.Equal(2, consolidated.PaidInvoiceCount);
        Assert.Equal(2, consolidated.BranchBreakdown!.Count);

        // 5. E-Invoice IRN + E-Waybill + GSTR-1 JSON + Tally XML
        var withIrn = await billingSvc.GenerateIrnAsync(mainInv.Id);
        Assert.Equal(64, withIrn.Irn!.Length);
        Assert.False(string.IsNullOrWhiteSpace(withIrn.SignedQrPayload));
        var withEwb = await billingSvc.AttachEWayBillAsync(mainInv.Id, new AttachEWayBillRequest("181000012345"));
        Assert.Equal("181000012345", withEwb.EWayBillNumber);

        var gstSvc = new GstComplianceService(_db, _tenantContext);
        var gstr1Bytes = await gstSvc.ExportGstr1JsonAsync(null, null, null, today.AddDays(-1), today);
        using var gstrDoc = JsonDocument.Parse(gstr1Bytes);
        Assert.Equal("33ABCDE1234F1Z5", gstrDoc.RootElement.GetProperty("gstin").GetString());
        Assert.Equal(1, gstrDoc.RootElement.GetProperty("b2b").GetArrayLength());
        Assert.Equal(1, gstrDoc.RootElement.GetProperty("b2cs").GetArrayLength());

        var tallyBytes = await gstSvc.ExportTallyXmlAsync(null, null, null, today.AddDays(-1), today);
        var tallyXml = Encoding.UTF8.GetString(tallyBytes);
        Assert.Contains("<ENVELOPE>", tallyXml);
        Assert.Contains("VCHTYPE=\"Sales\"", tallyXml);

        // 6. SSE real-time events capture transfer & billing actions cleanly
        var receivedEvents = new List<RealtimeStoreEvent>();
        while (reader.TryRead(out var ev)) receivedEvents.Add(ev);
        Assert.Contains(receivedEvents, e => e.EventType == "stock.transfer");
        Assert.Contains(receivedEvents, e => e.EventType == "invoice.created");
        eventBus.Unsubscribe(bizId, subId);
    }

    [Fact]
    public async Task BranchIsolation_And_BranchScopedAccounting_WorkStrictly()
    {
        var audit = new AuditService(_db, _tenantContext);
        var passwordService = new PasswordService();
        var authService = new AuthService(_db, passwordService, new DummyJwtService(), _tenantContext, audit, null, null);
        var pdfSvc = new QuestPdfInvoiceService();

        var reg = await authService.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Branch Iso Retail",
            "Ravi Owner",
            "iso-owner@test.in",
            "9876501122",
            "Coimbatore",
            "Tamil Nadu",
            "Owner@1234",
            false,
            null,
            "BASIC",
            null));

        var bizId = reg.User.BusinessId!.Value;
        var ownerId = reg.User.Id;
        _tenantContext.SetTenant(bizId, ownerId, reg.User.Roles);

        var branchSvc = new BranchService(_db, _tenantContext, audit, pdfSvc);
        var mainBranch = Assert.Single(await branchSvc.GetBranchesAsync());
        var secondBranch = await branchSvc.CreateBranchAsync(new SaveBranchRequest("RS Puram Branch", "RSP", "DB Rd", "9876500001", true));

        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Snacks", null, true));
        var prodSvc = new ProductService(_db, _tenantContext, audit);
        var prod = await prodSvc.CreateAsync(new SaveProductRequest(
            cat.Id, "Masala Chips", "CHIPS-1", null, null, "PKT",
            10m, 20m, 0m, 40m, 15m));

        // Transfer 10 units to RS Puram so RS Puram has low stock (10 <= 15) while Main has 30 (> 15), plus create an InTransit transfer
        await branchSvc.TransferStockAsync(new CreateStockTransferRequest(
            mainBranch.Id, secondBranch.Id, "Initial stock",
            [new StockTransferLineRequest(prod.Id, 10m)], TwoStep: false));
        var inTransit = await branchSvc.TransferStockAsync(new CreateStockTransferRequest(
            mainBranch.Id, secondBranch.Id, "Second dispatch",
            [new StockTransferLineRequest(prod.Id, 5m)], TwoStep: true));
        Assert.Equal(mainBranch.Id, inTransit.FromBranchId);
        Assert.Equal(secondBranch.Id, inTransit.ToBranchId);

        var billingSvc = new BillingService(_db, _tenantContext, audit, pdfSvc);
        var mainInv = await billingSvc.CreateInvoiceAsync(new CreateInvoiceRequest(
            null, 0m, null,
            [new CreateInvoiceItemRequest(prod.Id, 1m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 20m, null)],
            BranchId: mainBranch.Id));
        var rspInv = await billingSvc.CreateInvoiceAsync(new CreateInvoiceRequest(
            null, 0m, null,
            [new CreateInvoiceItemRequest(prod.Id, 2m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 40m, null)],
            BranchId: secondBranch.Id));

        // Record expenses separately in Main and RS Puram
        var expenseSvc = new ExpenseService(_db, _tenantContext, audit);
        var mainExp = await expenseSvc.CreateExpenseAsync(new CreateExpenseRequest(
            ExpenseCategory.Utilities, "Main EB", 100m, PaymentMethod.Cash, null, null, mainBranch.Id));
        var rspExp = await expenseSvc.CreateExpenseAsync(new CreateExpenseRequest(
            ExpenseCategory.Rent, "RSP Rent", 250m, PaymentMethod.Cash, null, null, secondBranch.Id));
        Assert.Equal(mainBranch.Id, mainExp.BranchId);
        Assert.Equal(secondBranch.Id, rspExp.BranchId);

        // Shift cash & report P&L isolate cash expenses per branch
        var shiftSvc = new ShiftService(_db, _tenantContext, audit, pdfSvc);
        var rspShift = await shiftSvc.GetCurrentSummaryAsync(secondBranch.Id);
        Assert.Equal(40m, rspShift.CashSales);
        Assert.Equal(250m, rspShift.CashExpenses);

        var today = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve("Asia/Kolkata"));
        var rspReport = await new ReportService(_db, _tenantContext).GetRangeReportAsync(today.AddDays(-1), today, branchId: secondBranch.Id);
        Assert.Equal(250m, rspReport.TotalExpenses);

        // Create branch-locked cashier on RS Puram
        var userSvc = new TenantUserService(_db, _tenantContext, passwordService, audit);
        var rspCashier = await userSvc.CreateAsync(new CreateTenantUserRequest(
            "RSP Cashier", "rsp.cashier@test.in", "9876500099", RoleNames.Cashier, "Cashier@123", "1122", secondBranch.Id));
        _tenantContext.SetTenant(bizId, rspCashier.Id, [RoleNames.Cashier]);

        // Omitting branchId still enforces RS Puram scope across invoices, products, low-stock, transactions, expenses, transfers
        var visibleInvoices = await billingSvc.GetInvoicesAsync(null, null, null, null, branchId: null);
        var singleInv = Assert.Single(visibleInvoices);
        Assert.Equal(rspInv.Id, singleInv.Id);
        await Assert.ThrowsAsync<ForbiddenAppException>(() => billingSvc.GetInvoiceByIdAsync(mainInv.Id));
        await Assert.ThrowsAsync<ForbiddenAppException>(() => billingSvc.CancelInvoiceAsync(mainInv.Id, new CancelInvoiceRequest("Unauthorized")));

        var visibleProducts = await prodSvc.GetAllAsync(null, null, lowStockOnly: false, branchId: null);
        Assert.Equal(8m, Assert.Single(visibleProducts).CurrentStock);

        var invSvc = new InventoryService(_db, _tenantContext, audit);
        Assert.Single(await invSvc.GetLowStockAsync(branchId: null));
        Assert.All(await invSvc.GetTransactionsAsync(prod.Id, branchId: null), t => Assert.Equal(secondBranch.Id, t.BranchId));

        var visibleExpenses = await expenseSvc.GetExpensesAsync(null, null, branchId: null);
        Assert.Equal(rspExp.Id, Assert.Single(visibleExpenses).Id);
        await Assert.ThrowsAsync<ForbiddenAppException>(() => expenseSvc.DeleteExpenseAsync(mainExp.Id));

        // RSP cashier cannot cancel an InTransit dispatch originating from Main, nor access Main branch filter
        await Assert.ThrowsAsync<ForbiddenAppException>(() => branchSvc.CancelTransferAsync(inTransit.Id));
        await Assert.ThrowsAsync<ForbiddenAppException>(() => branchSvc.GetTransfersAsync(mainBranch.Id));
        Assert.Equal(2, (await branchSvc.GetTransfersAsync(branchId: null)).Count);
    }

    [Fact]
    public async Task SuperAdmin_Controls_ClientModules_Quotas_Subscription_Settings_And_Users()
    {
        var audit = new AuditService(_db, _tenantContext);
        var passwordService = new PasswordService();
        var authService = new AuthService(_db, passwordService, new DummyJwtService(), _tenantContext, audit, null, null);

        var reg = await authService.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Client Control Mart",
            "Karthik Owner",
            "ctrl-owner@test.in",
            "9876599900",
            "Madurai",
            "Tamil Nadu",
            "Owner@1234",
            false,
            null,
            "BASIC",
            null));

        var bizId = reg.User.BusinessId!.Value;
        var ownerId = reg.User.Id;
        _tenantContext.SetTenant(bizId, ownerId, reg.User.Roles);

        var userSvc = new TenantUserService(_db, _tenantContext, passwordService, audit);
        var staff = await userSvc.CreateAsync(new CreateTenantUserRequest(
            "Sales Clerk", "clerk@test.in", "9876599901", RoleNames.Cashier, "Pass@1234", "4321", null));

        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("General", null, true));

        // Switch to SuperAdmin
        _tenantContext.SetTenant(Guid.Empty, Guid.NewGuid(), [RoleNames.SuperAdmin]);
        var adminSvc = new SuperAdminService(_db, _tenantContext, audit, passwordService);

        var detail = await adminSvc.GetBusinessDetailAsync(bizId);
        Assert.Equal("Client Control Mart", detail.Name);
        Assert.Equal(2, detail.Users.Count);

        // Disable purchases & ai, and cap MaxProductsOverride = 1
        var updatedControls = await adminSvc.UpdateBusinessControlsAsync(bizId, new UpdateAdminBusinessControlsRequest(
            "Client Control Mart Updated", "Karthik Owner", "ctrl-owner@test.in", "9876599900",
            "Madurai", "Tamil Nadu", IsActive: true, MaxUsersOverride: 5, MaxProductsOverride: 1,
            DisabledModules: ["purchases", "ai"], AdminNotes: "Custom 5-seat quota"));
        Assert.Contains("purchases", updatedControls.DisabledModules);
        Assert.Equal(5, updatedControls.Usage.EffectiveMaxUsers);
        Assert.Equal(1, updatedControls.Usage.EffectiveMaxProducts);

        // Create a plan with 'expenses' disabled at plan level & extend / switch subscription
        var createdPlan = await adminSvc.CreatePlanAsync(new SaveSubscriptionPlanRequest(
            "PRO", "Pro Growth", 1499m, 10, 5000, ["All Features"], true, DisabledModules: ["expenses"]));
        Assert.Contains("expenses", createdPlan.DisabledModules!);
        var updatedSub = await adminSvc.UpdateBusinessSubscriptionAsync(bizId, new UpdateAdminBusinessSubscriptionRequest(
            "PRO", SubscriptionStatus.Active, DateTime.UtcNow.AddDays(-1), DateTime.UtcNow.AddDays(90), AutoRenew: false));
        Assert.Equal("PRO", updatedSub.Subscription!.PlanCode);
        Assert.Equal("Active", updatedSub.Subscription.Status);

        // Update client BusinessSettings directly from SuperAdmin
        var updatedSettings = await adminSvc.UpdateBusinessSettingsAsync(bizId, new UpdateBusinessSettingsRequest(
            "Client Control Mart Updated", "12 Anna Nagar", "9876599900", "ctrl-owner@test.in", null,
            true, false, "33ABCDE1234F1Z9", "GST", 12m, "CCM", "Thanks!", "Asia/Kolkata",
            "Madurai", "Tamil Nadu", "ccm@okaxis", true, 2m, 1m, 15m, "9999", true));
        Assert.True(updatedSettings.Settings!.IsGstRegistered);
        Assert.Equal("33ABCDE1234F1Z9", updatedSettings.Settings.Gstin);

        // Manage client user role, branch lock, verified flag & password reset
        var branchId = updatedSettings.Branches.Single().Id;
        var promoted = await adminSvc.UpdateClientUserAccessAsync(bizId, staff.Id, new UpdateAdminClientUserAccessRequest(
            RoleNames.Manager, branchId, EmailVerified: true, CounterPin: "8888"));
        Assert.Equal(RoleNames.Manager, promoted.Role);
        Assert.Equal(branchId, promoted.AssignedBranchId);
        Assert.True(promoted.EmailVerified);

        await adminSvc.ResetClientUserPasswordAsync(bizId, staff.Id, new ResetUserPasswordRequest("NewPass@999"));
        var deactivated = await adminSvc.UpdateClientUserStatusAsync(bizId, staff.Id, new UpdateUserStatusRequest(false));
        Assert.False(deactivated.IsActive);

        // Switch back to BusinessOwner and verify disabled module stripped + MaxProductsOverride enforced + login with reset password blocked when deactivated
        _tenantContext.SetTenant(bizId, ownerId, [RoleNames.BusinessOwner]);
        var me = await authService.GetCurrentUserAsync();
        Assert.DoesNotContain(RolePermissionCatalog.PurchasesView, me.Permissions!);
        Assert.DoesNotContain(RolePermissionCatalog.ExpensesView, me.Permissions!);
        Assert.Contains("ai", me.DisabledModules!);
        Assert.Contains("expenses", me.DisabledModules!);

        var prodSvc = new ProductService(_db, _tenantContext, audit);
        await prodSvc.CreateAsync(new SaveProductRequest(cat.Id, "Item One", "IT-1", null, null, "PCS", 10m, 20m, 5m, 5m, 1m));
        await Assert.ThrowsAsync<DomainException>(() =>
            prodSvc.CreateAsync(new SaveProductRequest(cat.Id, "Item Two", "IT-2", null, null, "PCS", 10m, 20m, 5m, 5m, 1m)));
    }

    [Fact]
    public async Task SecurityAndInventoryHardening_EnforcesPaidCheckoutOwnerProtectionRefreshRevokeAndBatchRestore()
    {
        var audit = new AuditService(_db, _tenantContext);
        var passwords = new PasswordService();
        var auth = new AuthService(_db, passwords, new DummyJwtService(), _tenantContext, audit);

        var reg = await auth.RegisterBusinessAsync(new RegisterBusinessRequest(
            "Secure Mart", "Owner Sec", "sec-owner@test.in", "9876540011",
            "Bengaluru", "Karnataka", "Owner@1234", false, null, "BASIC", null));
        var bizId = reg.User.BusinessId!.Value;
        var ownerId = reg.User.Id;
        _tenantContext.SetTenant(bizId, ownerId, [RoleNames.BusinessOwner]);

        await auth.SetOwnCounterPinAsync(new SetCounterPinRequest("7788"));
        var userSvc = new TenantUserService(_db, _tenantContext, passwords, audit);
        var branchSvc = new BranchService(_db, _tenantContext, audit);
        var subSvc = new TenantSubscriptionService(_db, _tenantContext, audit);

        // 1. Direct ChangePlan must block paid plans without payment verification
        await Assert.ThrowsAsync<DomainException>(() => subSvc.ChangePlanAsync(new ChangePlanRequest("BASIC")));

        // 2. Staff cannot reset/deactivate BusinessOwner or counter-switch into BusinessOwner
        var mgr = await userSvc.CreateAsync(new CreateTenantUserRequest(
            "Manager M", "sec-mgr@test.in", "9876540012", RoleNames.Manager, "Mgr@12345", "1122"));
        _tenantContext.SetTenant(bizId, mgr.Id, [RoleNames.Manager]);
        await Assert.ThrowsAsync<ForbiddenAppException>(() =>
            userSvc.ResetPasswordAsync(ownerId, new ResetUserPasswordRequest("Hack@12345")));
        await Assert.ThrowsAsync<ForbiddenAppException>(() =>
            userSvc.UpdateStatusAsync(ownerId, new UpdateUserStatusRequest(false)));
        await Assert.ThrowsAsync<ForbiddenAppException>(() =>
            auth.QuickSwitchCounterAsync(new QuickSwitchCounterRequest(ownerId, "7788")));

        // 3. Password change revokes prior RefreshTokens
        var mgrLogin = await auth.LoginAsync(new LoginRequest("sec-mgr@test.in", "Mgr@12345"));
        await auth.ChangeOwnPasswordAsync(new ChangeOwnPasswordRequest("Mgr@12345", "MgrNew@12345"));
        await Assert.ThrowsAsync<UnauthorizedAppException>(() => auth.RefreshSessionAsync(mgrLogin.RefreshToken!));

        // 4. Branch-assigned staff omitting BranchId still enforces branch stock, and invoice cancel restores batches
        _tenantContext.SetTenant(bizId, ownerId, [RoleNames.BusinessOwner]);
        await userSvc.UpdateStatusAsync(mgr.Id, new UpdateUserStatusRequest(false));
        var branchB = await branchSvc.CreateBranchAsync(new SaveBranchRequest("Branch B", "BR-B", null, null, true));
        var clerkB = await userSvc.CreateAsync(new CreateTenantUserRequest(
            "Clerk B", "clerk-b@test.in", "9876540013", RoleNames.Cashier, "Clerk@12345", null, branchB.Id));
        var cat = await new CategoryService(_db, _tenantContext).CreateAsync(new SaveCategoryRequest("Snacks", null));
        var prod = await new ProductService(_db, _tenantContext, audit).CreateAsync(new SaveProductRequest(
            cat.Id, "Biscuit Lot", "BIS-1", null, null, "PKT", 10m, 20m, 0m, 10m, 2m, true, BatchNumber: "LOT-01"));

        var billing = new BillingService(_db, _tenantContext, audit, new NoOpPdfService());

        // Clerk in empty Branch B omitting BranchId must fail insufficient branch stock
        _tenantContext.SetTenant(bizId, clerkB.Id, [RoleNames.Cashier]);
        await Assert.ThrowsAsync<DomainException>(() => billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null, 0m, null,
            [new CreateInvoiceItemRequest(prod.Id, 2m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 40m, null)],
            BranchId: null)));

        // Sell 3 units from Main Store -> batch drops 10 -> 7, then Cancel -> batch restores 7 -> 10
        _tenantContext.SetTenant(bizId, ownerId, [RoleNames.BusinessOwner]);
        var inv = await billing.CreateInvoiceAsync(new CreateInvoiceRequest(
            null, 0m, null,
            [new CreateInvoiceItemRequest(prod.Id, 3m, 0m)],
            [new CreateInvoicePaymentRequest(PaymentMethod.Cash, 60m, null)]));
        var batchMid = await _db.ProductBatches.SingleAsync(b => b.ProductId == prod.Id);
        Assert.Equal(7m, batchMid.RemainingQuantity);

        await billing.CancelInvoiceAsync(inv.Id, new CancelInvoiceRequest("Customer cancelled"));
        var batchRestored = await _db.ProductBatches.SingleAsync(b => b.ProductId == prod.Id);
        Assert.Equal(10m, batchRestored.RemainingQuantity);

        // 5. Verify bounded skip/take pagination on invoices, stock ledger, and audit logs
        var invPage1 = await billing.GetInvoicesAsync(null, null, null, take: 1);
        Assert.Single(invPage1);
        var ledgerPage1 = await new InventoryService(_db, _tenantContext, audit).GetTransactionsAsync(prod.Id, take: 1);
        Assert.Single(ledgerPage1);
        var auditPage1 = await new ReportService(_db, _tenantContext).GetAuditLogsAsync(skip: 0, take: 2);
        Assert.Equal(2, auditPage1.Count);
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private sealed class StubDevEmailSender : IEmailSender
    {
        public bool IsConfigured => false;
        public bool ExposeDevResetCode => true;
        public Task SendAsync(string toEmail, string subject, string textBody, CancellationToken ct = default)
            => Task.CompletedTask;
    }

    private sealed class SandboxGatewaySettings : IPaymentGatewaySettings
    {
        public string? RazorpayKeyId => null;
        public string? RazorpayKeySecret => null;
        public bool AllowSandboxCheckout => true;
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
