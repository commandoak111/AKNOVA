using Aknova.Application.Common;
using Aknova.Domain.Common;
using Aknova.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Infrastructure.Persistence;

public sealed class AppDbContext(
    DbContextOptions<AppDbContext> options,
    ITenantContext tenantContext) : DbContext(options), IAppDbContext
{
    private readonly ITenantContext _tenantContext = tenantContext;

    public DbSet<Business> Businesses => Set<Business>();
    public DbSet<BusinessSettings> BusinessSettings => Set<BusinessSettings>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<UserRole> UserRoles => Set<UserRole>();
    public DbSet<SubscriptionPlan> SubscriptionPlans => Set<SubscriptionPlan>();
    public DbSet<Subscription> Subscriptions => Set<Subscription>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<InvoiceItem> InvoiceItems => Set<InvoiceItem>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<StockTransaction> StockTransactions => Set<StockTransaction>();
    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<PurchaseBill> PurchaseBills => Set<PurchaseBill>();
    public DbSet<PurchaseBillItem> PurchaseBillItems => Set<PurchaseBillItem>();
    public DbSet<Expense> Expenses => Set<Expense>();
    public DbSet<Quotation> Quotations => Set<Quotation>();
    public DbSet<QuotationItem> QuotationItems => Set<QuotationItem>();
    public DbSet<ShiftClose> ShiftCloses => Set<ShiftClose>();
    public DbSet<ProductBatch> ProductBatches => Set<ProductBatch>();
    public DbSet<TenantRolePermission> TenantRolePermissions => Set<TenantRolePermission>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<Enquiry> Enquiries => Set<Enquiry>();
    public DbSet<PlatformSettings> PlatformSettings => Set<PlatformSettings>();
    public DbSet<WebsitePackage> WebsitePackages => Set<WebsitePackage>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<SubscriptionPayment> SubscriptionPayments => Set<SubscriptionPayment>();
    public DbSet<Branch> Branches => Set<Branch>();
    public DbSet<BranchProductStock> BranchProductStocks => Set<BranchProductStock>();
    public DbSet<StockTransfer> StockTransfers => Set<StockTransfer>();
    public DbSet<StockTransferItem> StockTransferItems => Set<StockTransferItem>();
    public DbSet<PurchaseOrder> PurchaseOrders => Set<PurchaseOrder>();
    public DbSet<PurchaseOrderItem> PurchaseOrderItems => Set<PurchaseOrderItem>();
    public DbSet<PurchaseReturn> PurchaseReturns => Set<PurchaseReturn>();
    public DbSet<PurchaseReturnItem> PurchaseReturnItems => Set<PurchaseReturnItem>();
    public DbSet<CashDrawerMovement> CashDrawerMovements => Set<CashDrawerMovement>();
    public DbSet<StorefrontOrder> StorefrontOrders => Set<StorefrontOrder>();
    public DbSet<StorefrontOrderItem> StorefrontOrderItems => Set<StorefrontOrderItem>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        EntityConfigurations.Configure(modelBuilder);

        // Tenant-level global query filters enforced at database access layer
        modelBuilder.Entity<BusinessSettings>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<Subscription>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<Category>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<Product>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<Customer>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<Invoice>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<InvoiceItem>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<Payment>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<StockTransaction>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<Supplier>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<PurchaseBill>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<PurchaseBillItem>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<Expense>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<Quotation>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<QuotationItem>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<ShiftClose>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<ProductBatch>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<TenantRolePermission>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId.HasValue && e.BusinessId == _tenantContext.BusinessId.Value));
        modelBuilder.Entity<SubscriptionPayment>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<Branch>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<BranchProductStock>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<StockTransfer>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<StockTransferItem>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<PurchaseOrder>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<PurchaseOrderItem>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<PurchaseReturn>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<PurchaseReturnItem>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<CashDrawerMovement>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<StorefrontOrder>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<StorefrontOrderItem>().HasQueryFilter(e =>
            _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && e.BusinessId == _tenantContext.BusinessId));
        modelBuilder.Entity<Role>().HasQueryFilter(r =>
            r.BusinessId == null || _tenantContext.IsSuperAdmin || (_tenantContext.BusinessId != null && r.BusinessId == _tenantContext.BusinessId));
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var utcNow = DateTime.UtcNow;
        foreach (var entry in ChangeTracker.Entries<BaseEntity>())
        {
            if (entry.State == EntityState.Added)
            {
                entry.Entity.CreatedAt = utcNow;
                entry.Entity.UpdatedAt = utcNow;
            }
            else if (entry.State == EntityState.Modified)
            {
                entry.Entity.UpdatedAt = utcNow;
            }
        }

        return base.SaveChangesAsync(cancellationToken);
    }
}

