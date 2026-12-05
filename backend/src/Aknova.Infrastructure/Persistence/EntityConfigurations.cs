using Aknova.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Infrastructure.Persistence;

internal static class EntityConfigurations
{
    public static void Configure(ModelBuilder modelBuilder, bool isNpgsql = false)
    {
        modelBuilder.Entity<Business>(b =>
        {
            b.Property(x => x.Name).HasMaxLength(150).IsRequired();
            b.Property(x => x.OwnerName).HasMaxLength(120).IsRequired();
            b.Property(x => x.Email).HasMaxLength(180).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(25).IsRequired();
            b.Property(x => x.City).HasMaxLength(80).IsRequired();
            b.Property(x => x.State).HasMaxLength(80).IsRequired();
            b.Property(x => x.DisabledModulesJson).HasMaxLength(1000).IsRequired();
            b.Property(x => x.AdminNotes).HasMaxLength(1000);
            b.HasIndex(x => x.Email).IsUnique();
            b.HasIndex(x => x.IsActive);
        });

        modelBuilder.Entity<BusinessSettings>(b =>
        {
            b.Property(x => x.BusinessDisplayName).HasMaxLength(150).IsRequired();
            b.Property(x => x.Address).HasMaxLength(350).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(25).IsRequired();
            b.Property(x => x.Email).HasMaxLength(180).IsRequired();
            b.Property(x => x.LogoUrl).HasMaxLength(50000);
            b.Property(x => x.Gstin).HasMaxLength(20);
            b.Property(x => x.TaxLabel).HasMaxLength(30).IsRequired();
            b.Property(x => x.DefaultTaxRate).HasPrecision(5, 2);
            b.Property(x => x.InvoicePrefix).HasMaxLength(12).IsRequired();
            b.Property(x => x.InvoiceFooterNote).HasMaxLength(400);
            b.Property(x => x.CurrencyCode).HasMaxLength(10).IsRequired();
            b.Property(x => x.TimeZoneId).HasMaxLength(64).IsRequired();
            b.Property(x => x.UpiId).HasMaxLength(100);
            b.Property(x => x.ShopType).HasMaxLength(32).HasDefaultValue("general").IsRequired();
            b.Property(x => x.LoyaltyEarnPer100).HasPrecision(10, 2);
            b.Property(x => x.LoyaltyPointValue).HasPrecision(10, 2);
            b.Property(x => x.MaxCashierDiscountPercent).HasPrecision(5, 2);
            b.Property(x => x.ManagerOverridePin).HasMaxLength(500);
            b.Property(x => x.MonthlySalesTarget).HasPrecision(18, 2);
            b.HasIndex(x => x.BusinessId).IsUnique();
            b.HasOne(x => x.Business)
                .WithOne(x => x.Settings)
                .HasForeignKey<BusinessSettings>(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<User>(b =>
        {
            b.Property(x => x.FullName).HasMaxLength(120).IsRequired();
            b.Property(x => x.Email).HasMaxLength(180).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(25).IsRequired();
            b.Property(x => x.PasswordHash).HasMaxLength(500).IsRequired();
            b.Property(x => x.CounterPinHash).HasMaxLength(500);
            b.Property(x => x.PasswordResetTokenHash).HasMaxLength(128);
            b.Property(x => x.VerificationCodeHash).HasMaxLength(128);
            b.HasIndex(x => x.Email).IsUnique();
            b.HasIndex(x => x.BusinessId);
            b.HasIndex(x => new { x.BusinessId, x.IsActive });
            b.HasOne(x => x.Business)
                .WithMany(x => x.Users)
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.AssignedBranch)
                .WithMany()
                .HasForeignKey(x => x.AssignedBranchId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Role>(b =>
        {
            b.Property(x => x.Name).HasMaxLength(50).IsRequired();
            b.Property(x => x.Description).HasMaxLength(250);
            b.HasIndex(x => x.Name).IsUnique().HasFilter("\"BusinessId\" IS NULL");
            b.HasIndex(x => new { x.BusinessId, x.Name }).IsUnique().HasFilter("\"BusinessId\" IS NOT NULL");
        });

        modelBuilder.Entity<UserRole>(b =>
        {
            b.HasKey(x => new { x.UserId, x.RoleId });
            b.HasOne(x => x.User)
                .WithMany(x => x.UserRoles)
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Role)
                .WithMany(x => x.UserRoles)
                .HasForeignKey(x => x.RoleId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<SubscriptionPlan>(b =>
        {
            b.Property(x => x.Code).HasMaxLength(30).IsRequired();
            b.Property(x => x.Name).HasMaxLength(80).IsRequired();
            b.Property(x => x.MonthlyPrice).HasPrecision(18, 2);
            b.Property(x => x.DisabledModulesJson).HasMaxLength(1000).IsRequired();
            b.HasIndex(x => x.Code).IsUnique();
        });

        modelBuilder.Entity<Subscription>(b =>
        {
            b.Property(x => x.AmountPaid).HasPrecision(18, 2);
            b.HasIndex(x => new { x.BusinessId, x.Status });
            b.HasIndex(x => new { x.BusinessId, x.CreatedAt });
            b.HasOne(x => x.Business)
                .WithMany(x => x.Subscriptions)
                .HasForeignKey(x => x.BusinessId)
                .OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Plan)
                .WithMany(x => x.Subscriptions)
                .HasForeignKey(x => x.PlanId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Category>(b =>
        {
            b.Property(x => x.Name).HasMaxLength(100).IsRequired();
            b.Property(x => x.Description).HasMaxLength(300);
            b.HasIndex(x => new { x.BusinessId, x.Name }).IsUnique();
        });

        modelBuilder.Entity<Product>(b =>
        {
            b.Property(x => x.Name).HasMaxLength(160).IsRequired();
            b.Property(x => x.Sku).HasMaxLength(60);
            b.Property(x => x.Barcode).HasMaxLength(80);
            b.Property(x => x.HsnSacCode).HasMaxLength(20);
            b.Property(x => x.Unit).HasMaxLength(20).IsRequired();
            b.Property(x => x.CostPrice).HasPrecision(18, 2);
            b.Property(x => x.SellingPrice).HasPrecision(18, 2);
            b.Property(x => x.TaxRate).HasPrecision(5, 2);
            b.Property(x => x.CurrentStock).HasPrecision(18, 3);
            b.Property(x => x.ReorderLevel).HasPrecision(18, 3);
            b.Property(x => x.WholesalePrice).HasPrecision(18, 2);
            b.Property(x => x.WholesaleMinQty).HasPrecision(18, 3);
            b.Property(x => x.VariantLabel).HasMaxLength(80);
            b.Property(x => x.BulkUnitName).HasMaxLength(20);
            b.Property(x => x.UnitsPerBulk).HasPrecision(18, 3);
            b.HasIndex(x => new { x.BusinessId, x.Sku }).IsUnique().HasFilter("\"Sku\" IS NOT NULL");
            b.HasIndex(x => new { x.BusinessId, x.Barcode }).HasFilter("\"Barcode\" IS NOT NULL");
            b.HasIndex(x => new { x.BusinessId, x.CurrentStock });
            b.HasIndex(x => new { x.BusinessId, x.IsActive, x.Name });
            b.HasIndex(x => new { x.BusinessId, x.CategoryId });
            b.HasOne(x => x.Category)
                .WithMany(x => x.Products)
                .HasForeignKey(x => x.CategoryId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Customer>(b =>
        {
            b.Property(x => x.Name).HasMaxLength(140).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(25).IsRequired();
            b.Property(x => x.Email).HasMaxLength(180);
            b.Property(x => x.Address).HasMaxLength(350);
            b.Property(x => x.Gstin).HasMaxLength(20);
            b.Property(x => x.LoyaltyPoints).HasPrecision(18, 2);
            b.HasIndex(x => new { x.BusinessId, x.Phone });
            b.HasIndex(x => new { x.BusinessId, x.IsActive, x.Name });
        });

        modelBuilder.Entity<Invoice>(b =>
        {
            b.Property(x => x.InvoiceNumber).HasMaxLength(40).IsRequired();
            b.Property(x => x.Subtotal).HasPrecision(18, 2);
            b.Property(x => x.DiscountAmount).HasPrecision(18, 2);
            b.Property(x => x.TaxAmount).HasPrecision(18, 2);
            b.Property(x => x.GrandTotal).HasPrecision(18, 2);
            b.Property(x => x.PaidAmount).HasPrecision(18, 2);
            b.Property(x => x.DueAmount).HasPrecision(18, 2);
            b.Property(x => x.ReturnedAmount).HasPrecision(18, 2);
            b.Property(x => x.PublicToken).HasMaxLength(48);
            b.Property(x => x.LoyaltyPointsEarned).HasPrecision(18, 2);
            b.Property(x => x.LoyaltyPointsRedeemed).HasPrecision(18, 2);
            b.Property(x => x.LoyaltyDiscountAmount).HasPrecision(18, 2);
            b.Property(x => x.RoundOffAmount).HasPrecision(18, 2);
            b.Property(x => x.CouponCode).HasMaxLength(30);
            b.Property(x => x.CouponDiscountAmount).HasPrecision(18, 2);
            b.Property(x => x.Notes).HasMaxLength(500);
            b.Property(x => x.CancellationReason).HasMaxLength(400);
            b.Property(x => x.Irn).HasMaxLength(80);
            b.Property(x => x.AckNumber).HasMaxLength(40);
            b.Property(x => x.SignedQrPayload).HasMaxLength(1200);
            b.Property(x => x.EWayBillNumber).HasMaxLength(40);
            b.HasIndex(x => new { x.BusinessId, x.InvoiceNumber }).IsUnique();
            b.HasIndex(x => new { x.BusinessId, x.InvoiceDate });
            b.HasIndex(x => new { x.BusinessId, x.BranchId, x.InvoiceDate });
            b.HasIndex(x => new { x.BusinessId, x.Status, x.InvoiceDate });
            b.HasIndex(x => new { x.BusinessId, x.Status, x.DueAmount });
            b.HasIndex(x => new { x.BusinessId, x.CustomerId, x.InvoiceDate });
            b.HasIndex(x => new { x.BusinessId, x.CreatedByUserId });
            b.HasIndex(x => x.PublicToken).IsUnique().HasFilter("\"PublicToken\" IS NOT NULL");
            b.HasOne(x => x.Branch)
                .WithMany()
                .HasForeignKey(x => x.BranchId)
                .OnDelete(DeleteBehavior.SetNull);
            b.HasOne(x => x.Customer)
                .WithMany(x => x.Invoices)
                .HasForeignKey(x => x.CustomerId)
                .OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.CreatedByUser)
                .WithMany()
                .HasForeignKey(x => x.CreatedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<InvoiceItem>(b =>
        {
            b.Property(x => x.ProductNameSnapshot).HasMaxLength(160).IsRequired();
            b.Property(x => x.HsnSacSnapshot).HasMaxLength(20);
            b.Property(x => x.Quantity).HasPrecision(18, 3);
            b.Property(x => x.UnitPrice).HasPrecision(18, 2);
            b.Property(x => x.DiscountAmount).HasPrecision(18, 2);
            b.Property(x => x.TaxRate).HasPrecision(5, 2);
            b.Property(x => x.TaxAmount).HasPrecision(18, 2);
            b.Property(x => x.LineTotal).HasPrecision(18, 2);
            b.Property(x => x.ReturnedQuantity).HasPrecision(18, 3);
            b.HasIndex(x => x.InvoiceId);
            b.HasIndex(x => new { x.BusinessId, x.ProductId });
            b.HasOne(x => x.Invoice)
                .WithMany(x => x.Items)
                .HasForeignKey(x => x.InvoiceId)
                .OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Product)
                .WithMany()
                .HasForeignKey(x => x.ProductId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Payment>(b =>
        {
            b.Property(x => x.Amount).HasPrecision(18, 2);
            b.Property(x => x.ReferenceNumber).HasMaxLength(100);
            b.HasIndex(x => new { x.BusinessId, x.PaidAt });
            b.HasIndex(x => x.InvoiceId);
            b.HasOne(x => x.Invoice)
                .WithMany(x => x.Payments)
                .HasForeignKey(x => x.InvoiceId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<StockTransaction>(b =>
        {
            b.Property(x => x.QuantityDelta).HasPrecision(18, 3);
            b.Property(x => x.StockAfter).HasPrecision(18, 3);
            b.Property(x => x.ReferenceType).HasMaxLength(50);
            b.Property(x => x.Notes).HasMaxLength(350);
            b.HasIndex(x => new { x.BusinessId, x.ProductId, x.CreatedAt });
            b.HasIndex(x => new { x.BusinessId, x.BranchId, x.CreatedAt });
            b.HasOne(x => x.Product)
                .WithMany(x => x.StockTransactions)
                .HasForeignKey(x => x.ProductId)
                .OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.CreatedByUser)
                .WithMany()
                .HasForeignKey(x => x.CreatedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<AuditLog>(b =>
        {
            b.Property(x => x.Action).HasMaxLength(100).IsRequired();
            b.Property(x => x.EntityName).HasMaxLength(80).IsRequired();
            b.Property(x => x.EntityId).HasMaxLength(80).IsRequired();
            b.Property(x => x.IpAddress).HasMaxLength(64);
            b.HasIndex(x => new { x.BusinessId, x.CreatedAt });
            b.HasIndex(x => new { x.BusinessId, x.Action, x.CreatedAt });
        });

        modelBuilder.Entity<Enquiry>(b =>
        {
            b.Property(x => x.Name).HasMaxLength(120).IsRequired();
            b.Property(x => x.Email).HasMaxLength(180).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(25).IsRequired();
            b.Property(x => x.CompanyName).HasMaxLength(150);
            b.Property(x => x.SelectedPackage).HasMaxLength(120);
            b.Property(x => x.Message).HasMaxLength(2000).IsRequired();
            b.Property(x => x.AdminNotes).HasMaxLength(1000);
            b.HasIndex(x => new { x.Status, x.CreatedAt });
        });

        modelBuilder.Entity<PlatformSettings>(b =>
        {
            b.Property(x => x.BrandName).HasMaxLength(100).IsRequired();
            b.Property(x => x.Tagline).HasMaxLength(200).IsRequired();
            b.Property(x => x.Email).HasMaxLength(180).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(30).IsRequired();
            b.Property(x => x.WhatsAppNumber).HasMaxLength(25).IsRequired();
            b.Property(x => x.Location).HasMaxLength(150).IsRequired();
            b.Property(x => x.BusinessHours).HasMaxLength(150).IsRequired();
            b.Property(x => x.AnnouncementText).HasMaxLength(300).IsRequired();
        });

        modelBuilder.Entity<WebsitePackage>(b =>
        {
            b.Property(x => x.Code).HasMaxLength(40).IsRequired();
            b.Property(x => x.Name).HasMaxLength(120).IsRequired();
            b.Property(x => x.Price).HasPrecision(18, 2);
            b.Property(x => x.PricePrefix).HasMaxLength(30);
            b.Property(x => x.Tagline).HasMaxLength(300).IsRequired();
            b.Property(x => x.AudienceLabel).HasMaxLength(120).IsRequired();
            b.Property(x => x.DeliveryEstimate).HasMaxLength(60).IsRequired();
            b.HasIndex(x => x.Code).IsUnique();
            b.HasIndex(x => x.DisplayOrder);
        });

        modelBuilder.Entity<Supplier>(b =>
        {
            b.Property(x => x.Name).HasMaxLength(150).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(25).IsRequired();
            b.Property(x => x.Email).HasMaxLength(180);
            b.Property(x => x.Gstin).HasMaxLength(20);
            b.Property(x => x.Address).HasMaxLength(350);
            b.HasIndex(x => new { x.BusinessId, x.Name });
        });

        modelBuilder.Entity<PurchaseBill>(b =>
        {
            b.Property(x => x.BillNumber).HasMaxLength(50).IsRequired();
            b.Property(x => x.Subtotal).HasPrecision(18, 2);
            b.Property(x => x.TaxAmount).HasPrecision(18, 2);
            b.Property(x => x.GrandTotal).HasPrecision(18, 2);
            b.Property(x => x.PaidAmount).HasPrecision(18, 2);
            b.Property(x => x.DueAmount).HasPrecision(18, 2);
            b.Property(x => x.Notes).HasMaxLength(500);
            b.HasIndex(x => new { x.BusinessId, x.BillDate });
            b.HasIndex(x => new { x.BusinessId, x.BranchId, x.BillDate });
            b.HasIndex(x => new { x.BusinessId, x.DueAmount });
            b.HasOne(x => x.Branch)
                .WithMany()
                .HasForeignKey(x => x.BranchId)
                .OnDelete(DeleteBehavior.SetNull);
            b.HasOne(x => x.Supplier)
                .WithMany(x => x.PurchaseBills)
                .HasForeignKey(x => x.SupplierId)
                .OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.CreatedByUser)
                .WithMany()
                .HasForeignKey(x => x.CreatedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PurchaseBillItem>(b =>
        {
            b.Property(x => x.ProductNameSnapshot).HasMaxLength(160).IsRequired();
            b.Property(x => x.Quantity).HasPrecision(18, 3);
            b.Property(x => x.UnitCost).HasPrecision(18, 2);
            b.Property(x => x.TaxRate).HasPrecision(5, 2);
            b.Property(x => x.TaxAmount).HasPrecision(18, 2);
            b.Property(x => x.LineTotal).HasPrecision(18, 2);
            b.Property(x => x.ReturnedQuantity).HasPrecision(18, 3);
            b.Property(x => x.BatchNumber).HasMaxLength(60);
            b.HasOne(x => x.PurchaseBill)
                .WithMany(x => x.Items)
                .HasForeignKey(x => x.PurchaseBillId)
                .OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.Product)
                .WithMany()
                .HasForeignKey(x => x.ProductId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Expense>(b =>
        {
            b.Property(x => x.Description).HasMaxLength(220).IsRequired();
            b.Property(x => x.Amount).HasPrecision(18, 2);
            b.Property(x => x.Notes).HasMaxLength(400);
            b.HasIndex(x => new { x.BusinessId, x.ExpenseDate });
            b.HasIndex(x => new { x.BusinessId, x.BranchId, x.ExpenseDate });
            b.HasOne(x => x.Branch)
                .WithMany()
                .HasForeignKey(x => x.BranchId)
                .OnDelete(DeleteBehavior.SetNull);
            b.HasOne(x => x.CreatedByUser)
                .WithMany()
                .HasForeignKey(x => x.CreatedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Quotation>(b =>
        {
            b.Property(x => x.QuotationNumber).HasMaxLength(40).IsRequired();
            b.Property(x => x.Subtotal).HasPrecision(18, 2);
            b.Property(x => x.DiscountAmount).HasPrecision(18, 2);
            b.Property(x => x.TaxAmount).HasPrecision(18, 2);
            b.Property(x => x.GrandTotal).HasPrecision(18, 2);
            b.Property(x => x.Notes).HasMaxLength(500);
            b.HasIndex(x => new { x.BusinessId, x.QuotationNumber }).IsUnique();
            b.HasIndex(x => new { x.BusinessId, x.QuotationDate });
            b.HasIndex(x => new { x.BusinessId, x.Status });
            b.HasOne(x => x.Customer)
                .WithMany()
                .HasForeignKey(x => x.CustomerId)
                .OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.CreatedByUser)
                .WithMany()
                .HasForeignKey(x => x.CreatedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<QuotationItem>(b =>
        {
            b.Property(x => x.ProductNameSnapshot).HasMaxLength(160).IsRequired();
            b.Property(x => x.Quantity).HasPrecision(18, 3);
            b.Property(x => x.UnitPrice).HasPrecision(18, 2);
            b.Property(x => x.DiscountAmount).HasPrecision(18, 2);
            b.Property(x => x.TaxRate).HasPrecision(5, 2);
            b.Property(x => x.TaxAmount).HasPrecision(18, 2);
            b.Property(x => x.LineTotal).HasPrecision(18, 2);
            b.HasOne(x => x.Quotation)
                .WithMany(x => x.Items)
                .HasForeignKey(x => x.QuotationId)
                .OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.Product)
                .WithMany()
                .HasForeignKey(x => x.ProductId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ShiftClose>(b =>
        {
            b.Property(x => x.OpeningFloat).HasPrecision(18, 2);
            b.Property(x => x.CashSales).HasPrecision(18, 2);
            b.Property(x => x.UpiSales).HasPrecision(18, 2);
            b.Property(x => x.CardSales).HasPrecision(18, 2);
            b.Property(x => x.CreditCollectedCash).HasPrecision(18, 2);
            b.Property(x => x.CashRefunds).HasPrecision(18, 2);
            b.Property(x => x.CashExpenses).HasPrecision(18, 2);
            b.Property(x => x.CashIns).HasPrecision(18, 2);
            b.Property(x => x.CashDrops).HasPrecision(18, 2);
            b.Property(x => x.ExpectedCash).HasPrecision(18, 2);
            b.Property(x => x.CountedCash).HasPrecision(18, 2);
            b.Property(x => x.Variance).HasPrecision(18, 2);
            b.Property(x => x.Notes).HasMaxLength(400);
            b.HasIndex(x => new { x.BusinessId, x.ClosedAt });
            b.HasIndex(x => new { x.BusinessId, x.BranchId, x.ClosedAt });
            b.HasIndex(x => new { x.BusinessId, x.ClosedByUserId });
            b.HasOne(x => x.Branch)
                .WithMany()
                .HasForeignKey(x => x.BranchId)
                .OnDelete(DeleteBehavior.SetNull);
            b.HasOne(x => x.ClosedByUser)
                .WithMany()
                .HasForeignKey(x => x.ClosedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ProductBatch>(b =>
        {
            b.Property(x => x.BatchNumber).HasMaxLength(60).IsRequired();
            b.Property(x => x.CostPrice).HasPrecision(18, 2);
            b.Property(x => x.RemainingQuantity).HasPrecision(18, 3);
            b.HasIndex(x => new { x.BusinessId, x.ProductId, x.ExpiryDate });
            b.HasIndex(x => new { x.BusinessId, x.ExpiryDate, x.RemainingQuantity });
            b.HasOne(x => x.Product)
                .WithMany(x => x.Batches)
                .HasForeignKey(x => x.ProductId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<TenantRolePermission>(b =>
        {
            b.Property(x => x.RoleName).HasMaxLength(50).IsRequired();
            b.Property(x => x.PermissionsJson).IsRequired();
            b.HasIndex(x => new { x.BusinessId, x.RoleName }).IsUnique();
        });

        modelBuilder.Entity<RefreshToken>(b =>
        {
            b.Property(x => x.TokenHash).HasMaxLength(128).IsRequired();
            b.Property(x => x.ReplacedByTokenHash).HasMaxLength(128);
            b.HasIndex(x => x.TokenHash).IsUnique();
            b.HasIndex(x => new { x.UserId, x.ExpiresAt });
            b.HasIndex(x => new { x.UserId, x.RevokedAt });
            b.HasOne(x => x.User)
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<SubscriptionPayment>(b =>
        {
            b.Property(x => x.PlanCode).HasMaxLength(30).IsRequired();
            b.Property(x => x.Amount).HasPrecision(18, 2);
            b.Property(x => x.Currency).HasMaxLength(10).IsRequired();
            b.Property(x => x.Provider).HasMaxLength(30).IsRequired();
            b.Property(x => x.ProviderOrderId).HasMaxLength(100).IsRequired();
            b.Property(x => x.ProviderPaymentId).HasMaxLength(100);
            b.Property(x => x.Status).HasMaxLength(20).IsRequired();
            b.HasIndex(x => new { x.BusinessId, x.CreatedAt });
            b.HasIndex(x => x.ProviderOrderId).IsUnique();
        });

        modelBuilder.Entity<Branch>(b =>
        {
            b.Property(x => x.Name).HasMaxLength(100).IsRequired();
            b.Property(x => x.Code).HasMaxLength(20).IsRequired();
            b.Property(x => x.Address).HasMaxLength(350);
            b.Property(x => x.Phone).HasMaxLength(25);
            b.HasIndex(x => new { x.BusinessId, x.Code }).IsUnique();
            b.HasIndex(x => new { x.BusinessId, x.IsActive, x.IsDefault });
        });

        modelBuilder.Entity<BranchProductStock>(b =>
        {
            b.Property(x => x.Quantity).HasPrecision(18, 3);
            b.HasIndex(x => new { x.BusinessId, x.BranchId, x.ProductId }).IsUnique();
            b.HasOne(x => x.Branch).WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<StockTransfer>(b =>
        {
            b.Property(x => x.TransferNumber).HasMaxLength(30).IsRequired();
            b.Property(x => x.Notes).HasMaxLength(400);
            b.Property(x => x.Status).HasMaxLength(20).IsRequired();
            b.HasIndex(x => new { x.BusinessId, x.TransferNumber }).IsUnique();
            b.HasIndex(x => new { x.BusinessId, x.TransferDate });
            b.HasIndex(x => new { x.BusinessId, x.ToBranchId, x.Status });
            b.HasOne(x => x.FromBranch).WithMany().HasForeignKey(x => x.FromBranchId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.ToBranch).WithMany().HasForeignKey(x => x.ToBranchId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.CreatedByUser).WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<StockTransferItem>(b =>
        {
            b.Property(x => x.ProductNameSnapshot).HasMaxLength(160).IsRequired();
            b.Property(x => x.Quantity).HasPrecision(18, 3);
            b.HasOne(x => x.StockTransfer).WithMany(x => x.Items).HasForeignKey(x => x.StockTransferId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PurchaseOrder>(b =>
        {
            b.Property(x => x.OrderNumber).HasMaxLength(30).IsRequired();
            b.Property(x => x.Status).HasMaxLength(20).IsRequired();
            b.Property(x => x.Subtotal).HasPrecision(18, 2);
            b.Property(x => x.TaxAmount).HasPrecision(18, 2);
            b.Property(x => x.GrandTotal).HasPrecision(18, 2);
            b.Property(x => x.Notes).HasMaxLength(400);
            b.HasIndex(x => new { x.BusinessId, x.OrderNumber }).IsUnique();
            b.HasIndex(x => new { x.BusinessId, x.Status });
            b.HasOne(x => x.Supplier).WithMany().HasForeignKey(x => x.SupplierId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.CreatedByUser).WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PurchaseOrderItem>(b =>
        {
            b.Property(x => x.ProductNameSnapshot).HasMaxLength(160).IsRequired();
            b.Property(x => x.Quantity).HasPrecision(18, 3);
            b.Property(x => x.UnitCost).HasPrecision(18, 2);
            b.Property(x => x.TaxRate).HasPrecision(5, 2);
            b.Property(x => x.TaxAmount).HasPrecision(18, 2);
            b.Property(x => x.LineTotal).HasPrecision(18, 2);
            b.HasOne(x => x.PurchaseOrder).WithMany(x => x.Items).HasForeignKey(x => x.PurchaseOrderId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PurchaseReturn>(b =>
        {
            b.Property(x => x.ReturnNumber).HasMaxLength(30).IsRequired();
            b.Property(x => x.Reason).HasMaxLength(300);
            b.Property(x => x.TotalAmount).HasPrecision(18, 2);
            b.HasIndex(x => new { x.BusinessId, x.ReturnNumber }).IsUnique();
            b.HasOne(x => x.PurchaseBill).WithMany().HasForeignKey(x => x.PurchaseBillId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.CreatedByUser).WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PurchaseReturnItem>(b =>
        {
            b.Property(x => x.ProductNameSnapshot).HasMaxLength(160).IsRequired();
            b.Property(x => x.Quantity).HasPrecision(18, 3);
            b.Property(x => x.UnitCost).HasPrecision(18, 2);
            b.Property(x => x.LineTotal).HasPrecision(18, 2);
            b.HasOne(x => x.PurchaseReturn).WithMany(x => x.Items).HasForeignKey(x => x.PurchaseReturnId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<CashDrawerMovement>(b =>
        {
            b.Property(x => x.MovementType).HasMaxLength(20).IsRequired();
            b.Property(x => x.Amount).HasPrecision(18, 2);
            b.Property(x => x.Notes).HasMaxLength(300);
            b.HasIndex(x => new { x.BusinessId, x.OccurredAt });
            b.HasIndex(x => new { x.BusinessId, x.BranchId, x.OccurredAt });
            b.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Coupon>(b =>
        {
            b.Property(x => x.Code).HasMaxLength(30).IsRequired();
            b.Property(x => x.Title).HasMaxLength(120).IsRequired();
            b.Property(x => x.DiscountType).HasMaxLength(16).IsRequired();
            b.Property(x => x.DiscountValue).HasPrecision(18, 2);
            b.Property(x => x.MinOrderAmount).HasPrecision(18, 2);
            b.Property(x => x.MaxDiscountAmount).HasPrecision(18, 2);
            b.HasIndex(x => new { x.BusinessId, x.Code }).IsUnique();
            b.HasIndex(x => new { x.BusinessId, x.IsActive });
        });

        if (isNpgsql)
        {
            modelBuilder.Entity<BusinessSettings>().Property<uint>("xmin").IsRowVersion();
            modelBuilder.Entity<Product>().Property<uint>("xmin").IsRowVersion();
            modelBuilder.Entity<BranchProductStock>().Property<uint>("xmin").IsRowVersion();
            modelBuilder.Entity<Coupon>().Property<uint>("xmin").IsRowVersion();
            modelBuilder.Entity<Customer>().Property<uint>("xmin").IsRowVersion();
            modelBuilder.Entity<Invoice>().Property<uint>("xmin").IsRowVersion();
            modelBuilder.Entity<PurchaseBill>().Property<uint>("xmin").IsRowVersion();
            modelBuilder.Entity<SubscriptionPayment>().Property<uint>("xmin").IsRowVersion();
            modelBuilder.Entity<RefreshToken>().Property<uint>("xmin").IsRowVersion();
        }
    }
}

