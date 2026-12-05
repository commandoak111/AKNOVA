using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface ICategoryService
{
    Task<IReadOnlyList<CategoryDto>> GetAllAsync(CancellationToken ct = default);
    Task<CategoryDto> CreateAsync(SaveCategoryRequest request, CancellationToken ct = default);
    Task<CategoryDto> UpdateAsync(Guid id, SaveCategoryRequest request, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
}

public sealed class CategoryService(IAppDbContext db, ITenantContext tenantContext) : ICategoryService
{
    public async Task<IReadOnlyList<CategoryDto>> GetAllAsync(CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        return await db.Categories
            .AsNoTracking()
            .OrderBy(c => c.Name)
            .Select(c => new CategoryDto(c.Id, c.Name, c.Description, c.IsActive, c.Products.Count))
            .ToListAsync(ct);
    }

    public async Task<CategoryDto> CreateAsync(SaveCategoryRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var name = request.Name.Trim();

        if (await db.Categories.AnyAsync(c => c.Name.ToLower() == name.ToLower(), ct))
            throw new ConflictException($"Category '{name}' already exists.");

        var category = new Category
        {
            BusinessId = businessId,
            Name = name,
            Description = request.Description?.Trim(),
            IsActive = request.IsActive
        };

        db.Categories.Add(category);
        await db.SaveChangesAsync(ct);
        return new CategoryDto(category.Id, category.Name, category.Description, category.IsActive, 0);
    }

    public async Task<CategoryDto> UpdateAsync(Guid id, SaveCategoryRequest request, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var category = await db.Categories.Include(c => c.Products).FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("Category not found.");

        var name = request.Name.Trim();
        if (await db.Categories.AnyAsync(c => c.Id != id && c.Name.ToLower() == name.ToLower(), ct))
            throw new ConflictException($"Category '{name}' already exists.");

        category.Name = name;
        category.Description = request.Description?.Trim();
        category.IsActive = request.IsActive;
        await db.SaveChangesAsync(ct);

        return new CategoryDto(category.Id, category.Name, category.Description, category.IsActive, category.Products.Count);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var category = await db.Categories.FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("Category not found.");

        if (await db.Products.AnyAsync(p => p.CategoryId == id, ct))
            throw new DomainException("Cannot delete category while products are assigned to it. Mark it inactive instead.");

        db.Categories.Remove(category);
        await db.SaveChangesAsync(ct);
    }
}

public interface IProductService
{
    Task<IReadOnlyList<ProductDto>> GetAllAsync(string? search, Guid? categoryId, bool lowStockOnly, CancellationToken ct = default, int? skip = null, int? take = null, Guid? branchId = null);
    Task<ProductDto> CreateAsync(SaveProductRequest request, CancellationToken ct = default);
    Task<ProductDto> UpdateAsync(Guid id, SaveProductRequest request, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<ProductBatchDto>> GetBatchesAsync(Guid productId, CancellationToken ct = default);
    Task<BulkProductImportResult> BulkImportAsync(IReadOnlyList<BulkProductImportItem> items, CancellationToken ct = default);
    Task<BulkProductImportResult> ApplyStarterPackAsync(string packCode, CancellationToken ct = default);
}

public sealed class ProductService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : IProductService
{
    public async Task<IReadOnlyList<ProductDto>> GetAllAsync(
        string? search,
        Guid? categoryId,
        bool lowStockOnly,
        CancellationToken ct = default,
        int? skip = null,
        int? take = null,
        Guid? branchId = null)
    {
        var businessId = tenantContext.RequireBusinessId();
        var query = db.Products
            .AsNoTracking()
            .Include(p => p.Category)
            .Include(p => p.Batches)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(p =>
                p.Name.ToLower().Contains(term) ||
                (p.Sku != null && p.Sku.ToLower().Contains(term)) ||
                (p.Barcode != null && p.Barcode.ToLower().Contains(term)));
        }

        if (categoryId.HasValue)
        {
            query = query.Where(p => p.CategoryId == categoryId.Value);
        }

        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);

        if (lowStockOnly && !effectiveBranchId.HasValue)
        {
            query = query.Where(p => p.IsActive && p.CurrentStock <= p.ReorderLevel);
        }

        if (effectiveBranchId.HasValue)
        {
            var targetBranch = await BranchStockSync.ResolveTargetBranchAsync(db, tenantContext, businessId, effectiveBranchId, ct);
            var isDefault = targetBranch.IsDefault;
            var branchScoped = query
                .Select(p => new
                {
                    Product = p,
                    BranchQty = db.BranchProductStocks
                        .Where(s => s.BranchId == targetBranch.Id && s.ProductId == p.Id)
                        .Select(s => (decimal?)s.Quantity)
                        .FirstOrDefault()
                })
                .Select(x => new
                {
                    x.Product,
                    EffectiveStock = x.BranchQty ?? (isDefault ? x.Product.CurrentStock : 0m)
                });

            if (lowStockOnly)
            {
                branchScoped = branchScoped.Where(x => x.Product.IsActive && x.EffectiveStock <= x.Product.ReorderLevel);
            }

            var paged = await branchScoped
                .OrderBy(x => x.Product.Name)
                .ApplyPaging(skip, take)
                .ToListAsync(ct);

            return paged.Select(x => MapForBranch(x.Product, x.EffectiveStock)).ToList();
        }

        var list = await query
            .OrderBy(p => p.Name)
            .ApplyPaging(skip, take)
            .ToListAsync(ct);
        return list.Select(p => Map(p)).ToList();
    }

    public async Task<ProductDto> CreateAsync(SaveProductRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        await EnsureProductCapacityAsync(businessId, ct);

        var category = await db.Categories.FirstOrDefaultAsync(c => c.Id == request.CategoryId, ct)
            ?? throw new NotFoundException("Selected category not found.");

        var sku = string.IsNullOrWhiteSpace(request.Sku) ? null : request.Sku.Trim().ToUpperInvariant();
        if (sku is not null && await db.Products.AnyAsync(p => p.Sku == sku, ct))
            throw new ConflictException($"SKU '{sku}' already exists.");

        var bulkUnitName = string.IsNullOrWhiteSpace(request.BulkUnitName) ? null : request.BulkUnitName.Trim().ToUpperInvariant();
        if (bulkUnitName is not null && (!request.UnitsPerBulk.HasValue || request.UnitsPerBulk.Value <= 0m))
            throw new DomainException("Units per bulk pack must be greater than zero when a bulk pack unit is specified.");

        var product = new Product
        {
            BusinessId = businessId,
            CategoryId = category.Id,
            Name = request.Name.Trim(),
            Sku = sku,
            Barcode = string.IsNullOrWhiteSpace(request.Barcode) ? null : request.Barcode.Trim(),
            HsnSacCode = string.IsNullOrWhiteSpace(request.HsnSacCode) ? null : request.HsnSacCode.Trim(),
            Unit = request.Unit.Trim().ToUpperInvariant(),
            CostPrice = request.CostPrice,
            SellingPrice = request.SellingPrice,
            TaxRate = request.TaxRate,
            CurrentStock = request.InitialStock,
            ReorderLevel = request.ReorderLevel,
            WholesalePrice = request.WholesalePrice,
            WholesaleMinQty = request.WholesaleMinQty,
            VariantLabel = string.IsNullOrWhiteSpace(request.VariantLabel) ? null : request.VariantLabel.Trim(),
            BulkUnitName = bulkUnitName,
            UnitsPerBulk = bulkUnitName is not null ? request.UnitsPerBulk : null,
            IsActive = request.IsActive
        };

        db.Products.Add(product);

        if (request.InitialStock > 0)
        {
            var defaultBranch = await BranchStockSync.ResolveTargetBranchAsync(db, tenantContext, businessId, null, ct);
            await BranchStockSync.AdjustBranchStockAsync(
                db, businessId, defaultBranch, product.Id, product.Name, request.InitialStock, 0m,
                enforceBranchStockCheck: false, ct);

            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                BranchId = defaultBranch.Id,
                ProductId = product.Id,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Opening,
                QuantityDelta = request.InitialStock,
                StockAfter = request.InitialStock,
                ReferenceType = "OpeningStock",
                Notes = $"Initial stock on product creation ({defaultBranch.Code})"
            });

            if (!string.IsNullOrWhiteSpace(request.BatchNumber) || request.ExpiryDate.HasValue)
            {
                var openingLot = new ProductBatch
                {
                    BusinessId = businessId,
                    ProductId = product.Id,
                    BatchNumber = string.IsNullOrWhiteSpace(request.BatchNumber) ? "OPENING" : request.BatchNumber.Trim(),
                    ExpiryDate = request.ExpiryDate,
                    CostPrice = product.CostPrice,
                    RemainingQuantity = request.InitialStock
                };
                db.ProductBatches.Add(openingLot);
                product.Batches.Add(openingLot);
            }
        }

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("ProductCreated", nameof(Product), product.Id.ToString(), null,
            new { product.Name, product.Sku, product.SellingPrice, product.CurrentStock }, businessId, ct);

        product.Category = category;
        return Map(product);
    }

    public async Task<ProductDto> UpdateAsync(Guid id, SaveProductRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var product = await db.Products.Include(p => p.Batches).FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("Product not found.");

        if (!product.IsActive && request.IsActive)
        {
            await EnsureProductCapacityAsync(businessId, ct);
        }

        var category = await db.Categories.FirstOrDefaultAsync(c => c.Id == request.CategoryId, ct)
            ?? throw new NotFoundException("Selected category not found.");

        var sku = string.IsNullOrWhiteSpace(request.Sku) ? null : request.Sku.Trim().ToUpperInvariant();
        if (sku is not null && await db.Products.AnyAsync(p => p.Id != id && p.Sku == sku, ct))
            throw new ConflictException($"SKU '{sku}' already exists.");

        var bulkUnitName = string.IsNullOrWhiteSpace(request.BulkUnitName) ? null : request.BulkUnitName.Trim().ToUpperInvariant();
        if (bulkUnitName is not null && (!request.UnitsPerBulk.HasValue || request.UnitsPerBulk.Value <= 0m))
            throw new DomainException("Units per bulk pack must be greater than zero when a bulk pack unit is specified.");

        product.CategoryId = category.Id;
        product.Name = request.Name.Trim();
        product.Sku = sku;
        product.Barcode = string.IsNullOrWhiteSpace(request.Barcode) ? null : request.Barcode.Trim();
        product.HsnSacCode = string.IsNullOrWhiteSpace(request.HsnSacCode) ? null : request.HsnSacCode.Trim();
        product.Unit = request.Unit.Trim().ToUpperInvariant();
        product.CostPrice = request.CostPrice;
        product.SellingPrice = request.SellingPrice;
        product.TaxRate = request.TaxRate;
        product.ReorderLevel = request.ReorderLevel;
        product.WholesalePrice = request.WholesalePrice;
        product.WholesaleMinQty = request.WholesaleMinQty;
        product.VariantLabel = string.IsNullOrWhiteSpace(request.VariantLabel) ? null : request.VariantLabel.Trim();
        product.BulkUnitName = bulkUnitName;
        product.UnitsPerBulk = request.UnitsPerBulk;
        product.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("ProductUpdated", nameof(Product), product.Id.ToString(), null,
            new { product.Name, product.SellingPrice, product.TaxRate, product.IsActive }, businessId, ct);

        product.Category = category;
        return Map(product);
    }

    private async Task EnsureProductCapacityAsync(Guid businessId, CancellationToken ct)
    {
        var latestSub = await db.Subscriptions
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (latestSub is not null &&
            latestSub.Status != SubscriptionStatus.Active &&
            latestSub.Status != SubscriptionStatus.Trial)
        {
            throw new DomainException("An active or trial subscription is required to add or reactivate products.");
        }

        var maxProductsOverride = await db.Businesses.AsNoTracking()
            .Where(b => b.Id == businessId)
            .Select(b => b.MaxProductsOverride)
            .FirstOrDefaultAsync(ct);
        var effectiveMaxProducts = maxProductsOverride ?? latestSub?.Plan.MaxProducts;

        if (!effectiveMaxProducts.HasValue) return;

        var currentCount = await db.Products.CountAsync(p => p.IsActive, ct);
        if (currentCount >= effectiveMaxProducts.Value)
        {
            throw new DomainException(
                $"Product limit ({effectiveMaxProducts.Value}) reached for your {latestSub?.Plan.Name ?? "workspace"} plan. Please upgrade your subscription.");
        }
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("Product not found.");

        if (await db.InvoiceItems.AnyAsync(i => i.ProductId == id, ct) ||
            await db.PurchaseBillItems.AnyAsync(i => i.ProductId == id, ct) ||
            await db.QuotationItems.AnyAsync(i => i.ProductId == id, ct))
        {
            throw new DomainException("Cannot delete product referenced by bills or quotations. Mark it inactive instead.");
        }

        db.Products.Remove(product);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("ProductDeleted", nameof(Product), id.ToString(), new { product.Name, product.Sku }, null, businessId, ct);
    }

    public async Task<BulkProductImportResult> BulkImportAsync(
        IReadOnlyList<BulkProductImportItem> items,
        CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        if (items is null || items.Count == 0)
            throw new DomainException("At least one product row is required for import.");

        if (items.Count > 500)
            throw new DomainException("You can import at most 500 products per batch.");

        var activeSub = await db.Subscriptions
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(s => s.Status == SubscriptionStatus.Active || s.Status == SubscriptionStatus.Trial, ct);

        var maxOverride = await db.Businesses.AsNoTracking()
            .Where(b => b.Id == businessId)
            .Select(b => b.MaxProductsOverride)
            .FirstOrDefaultAsync(ct);

        return await StarterPackCatalog.ImportItemsForTenantAsync(
            db, businessId, userId, maxOverride ?? activeSub?.Plan.MaxProducts, items, auditService, ct);
    }

    public async Task<BulkProductImportResult> ApplyStarterPackAsync(string packCode, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var items = StarterPackCatalog.GetPackItems(packCode)
            ?? throw new DomainException("Unknown starter catalog pack code.");

        var activeSub = await db.Subscriptions
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(s => s.Status == SubscriptionStatus.Active || s.Status == SubscriptionStatus.Trial, ct);

        var maxOverride = await db.Businesses.AsNoTracking()
            .Where(b => b.Id == businessId)
            .Select(b => b.MaxProductsOverride)
            .FirstOrDefaultAsync(ct);

        return await StarterPackCatalog.ImportItemsForTenantAsync(
            db, businessId, userId, maxOverride ?? activeSub?.Plan.MaxProducts, items, auditService, ct);
    }

    public async Task<IReadOnlyList<ProductBatchDto>> GetBatchesAsync(Guid productId, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var batches = await db.ProductBatches
            .AsNoTracking()
            .Where(b => b.ProductId == productId && b.RemainingQuantity > 0m)
            .OrderBy(b => b.ExpiryDate ?? DateOnly.MaxValue)
            .ThenBy(b => b.CreatedAt)
            .ToListAsync(ct);

        return batches.Select(b =>
        {
            var isExpired = b.ExpiryDate.HasValue && b.ExpiryDate.Value < today;
            var isExpiringSoon = b.ExpiryDate.HasValue && b.ExpiryDate.Value >= today && b.ExpiryDate.Value <= today.AddDays(30);
            return new ProductBatchDto(b.Id, b.ProductId, b.BatchNumber, b.ExpiryDate, b.CostPrice, b.RemainingQuantity, isExpired, isExpiringSoon);
        }).ToList();
    }

    internal static ProductDto Map(Product p) => MapForBranch(p, null);

    internal static ProductDto MapForBranch(Product p, decimal? stockOverride)
    {
        var stock = stockOverride ?? p.CurrentStock;
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var nextLot = p.Batches
            .Where(b => b.RemainingQuantity > 0m)
            .OrderBy(b => b.ExpiryDate ?? DateOnly.MaxValue)
            .ThenBy(b => b.CreatedAt)
            .FirstOrDefault();
        var batchNumber = nextLot?.BatchNumber;
        var expiryDate = nextLot?.ExpiryDate;
        var isExpired = p.IsActive && expiryDate.HasValue && expiryDate.Value < today;
        var isExpiringSoon = p.IsActive && expiryDate.HasValue && expiryDate.Value >= today && expiryDate.Value <= today.AddDays(30);
        return new(
            p.Id,
            p.CategoryId,
            p.Category.Name,
            p.Name,
            p.Sku,
            p.Barcode,
            p.HsnSacCode,
            p.Unit,
            p.CostPrice,
            p.SellingPrice,
            p.TaxRate,
            stock,
            p.ReorderLevel,
            p.IsActive,
            p.IsActive && stock <= p.ReorderLevel,
            batchNumber,
            expiryDate,
            isExpiringSoon,
            isExpired,
            p.WholesalePrice,
            p.WholesaleMinQty,
            p.VariantLabel,
            p.BulkUnitName,
            p.UnitsPerBulk);
    }
}

public interface ICustomerService
{
    Task<IReadOnlyList<CustomerDto>> GetAllAsync(string? search, CancellationToken ct = default, int? skip = null, int? take = null);
    Task<CustomerDto> CreateAsync(SaveCustomerRequest request, CancellationToken ct = default);
    Task<CustomerDto> UpdateAsync(Guid id, SaveCustomerRequest request, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
    Task<CustomerDto> CollectDuePaymentAsync(Guid id, CollectDuePaymentRequest request, CancellationToken ct = default);
    Task<DueReminderBatchResultDto> SendDueRemindersAsync(CancellationToken ct = default);
}

public sealed class CustomerService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService? auditService = null,
    IEmailSender? emailSender = null) : ICustomerService
{
    public async Task<IReadOnlyList<CustomerDto>> GetAllAsync(string? search, CancellationToken ct = default, int? skip = null, int? take = null)
    {
        tenantContext.RequireBusinessId();
        var query = db.Customers.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(c => c.Name.ToLower().Contains(term) || c.Phone.Contains(term));
        }

        return await query
            .OrderBy(c => c.Name)
            .ApplyPaging(skip, take)
            .Select(c => new CustomerDto(
                c.Id,
                c.Name,
                c.Phone,
                c.Email,
                c.Address,
                c.Gstin,
                c.IsActive,
                c.Invoices.Count(i => i.Status != InvoiceStatus.Cancelled),
                c.Invoices.Where(i => i.Status != InvoiceStatus.Cancelled).Sum(i => (decimal?)(i.GrandTotal - i.ReturnedAmount)) ?? 0m,
                c.Invoices.Where(i => i.Status != InvoiceStatus.Cancelled).Sum(i => (decimal?)i.DueAmount) ?? 0m,
                c.LoyaltyPoints))
            .ToListAsync(ct);
    }

    public async Task<CustomerDto> CreateAsync(SaveCustomerRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var customer = new Customer
        {
            BusinessId = businessId,
            Name = request.Name.Trim(),
            Phone = request.Phone.Trim(),
            Email = string.IsNullOrWhiteSpace(request.Email) ? null : request.Email.Trim().ToLowerInvariant(),
            Address = request.Address?.Trim(),
            Gstin = string.IsNullOrWhiteSpace(request.Gstin) ? null : request.Gstin.Trim().ToUpperInvariant(),
            IsActive = request.IsActive
        };

        db.Customers.Add(customer);
        await db.SaveChangesAsync(ct);

        return new CustomerDto(customer.Id, customer.Name, customer.Phone, customer.Email, customer.Address, customer.Gstin, customer.IsActive, 0, 0m, 0m, 0m);
    }

    public async Task<CustomerDto> UpdateAsync(Guid id, SaveCustomerRequest request, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var customer = await db.Customers.Include(c => c.Invoices).FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("Customer not found.");

        customer.Name = request.Name.Trim();
        customer.Phone = request.Phone.Trim();
        customer.Email = string.IsNullOrWhiteSpace(request.Email) ? null : request.Email.Trim().ToLowerInvariant();
        customer.Address = request.Address?.Trim();
        customer.Gstin = string.IsNullOrWhiteSpace(request.Gstin) ? null : request.Gstin.Trim().ToUpperInvariant();
        customer.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);

        return MapCustomer(customer);
    }

    public async Task<CustomerDto> CollectDuePaymentAsync(Guid id, CollectDuePaymentRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        if (request.Amount <= 0m)
            throw new DomainException("Payment amount must be greater than zero.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var customer = await db.Customers
            .Include(c => c.Invoices)
            .FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("Customer not found.");

        var openDueInvoices = customer.Invoices
            .Where(i => i.Status != InvoiceStatus.Cancelled && i.DueAmount > 0m)
            .Where(i => !request.InvoiceId.HasValue || i.Id == request.InvoiceId.Value)
            .OrderBy(i => i.InvoiceDate)
            .ToList();

        if (openDueInvoices.Count == 0)
            throw new DomainException("No pending credit dues found for this customer.");

        var totalPending = openDueInvoices.Sum(i => i.DueAmount);
        if (request.Amount > totalPending + 0.01m)
            throw new DomainException($"Collected amount (₹{request.Amount:N2}) exceeds pending due balance (₹{totalPending:N2}).");

        var remainingToAllocate = Math.Min(totalPending, Math.Round(request.Amount, 2));
        var reference = string.IsNullOrWhiteSpace(request.ReferenceNumber) ? "Credit Due Collection" : request.ReferenceNumber.Trim();
        var settledNumbers = new List<string>();

        foreach (var inv in openDueInvoices)
        {
            if (remainingToAllocate <= 0m) break;
            var apply = Math.Min(inv.DueAmount, remainingToAllocate);
            inv.PaidAmount = Math.Round(inv.PaidAmount + apply, 2);
            inv.DueAmount = Math.Max(0m, Math.Round(inv.DueAmount - apply, 2));
            if (inv.DueAmount <= 0.01m)
            {
                inv.PaidAmount = inv.GrandTotal;
                inv.DueAmount = 0m;
                inv.Status = InvoiceStatus.Paid;
            }
            else
            {
                inv.Status = InvoiceStatus.PartiallyPaid;
            }

            db.Payments.Add(new Payment
            {
                BusinessId = businessId,
                InvoiceId = inv.Id,
                PaymentMethod = request.PaymentMethod,
                Amount = apply,
                ReferenceNumber = reference,
                PaidAt = DateTime.UtcNow
            });

            settledNumbers.Add(inv.InvoiceNumber);
            remainingToAllocate = Math.Round(remainingToAllocate - apply, 2);
        }

        await db.SaveChangesAsync(ct);

        if (auditService is not null)
        {
            await auditService.LogAsync(
                "CustomerDueCollected",
                nameof(Customer),
                customer.Id.ToString(),
                new { PendingBefore = totalPending },
                new { Collected = request.Amount, Method = request.PaymentMethod.ToString(), Invoices = settledNumbers },
                businessId,
                ct);
        }

        await tx.CommitAsync(ct);

        return MapCustomer(customer);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("Customer not found.");

        if (await db.Invoices.AnyAsync(i => i.CustomerId == id, ct) ||
            await db.Quotations.AnyAsync(q => q.CustomerId == id, ct))
        {
            throw new DomainException("Cannot delete customer with existing invoices or quotations. Mark them inactive instead.");
        }

        db.Customers.Remove(customer);
        await db.SaveChangesAsync(ct);
        if (auditService is not null)
        {
            await auditService.LogAsync("CustomerDeleted", nameof(Customer), id.ToString(), new { customer.Name, customer.Phone }, null, businessId, ct);
        }
    }

    public async Task<DueReminderBatchResultDto> SendDueRemindersAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var settings = await db.BusinessSettings.AsNoTracking().FirstOrDefaultAsync(s => s.BusinessId == businessId, ct);
        var storeName = settings?.BusinessDisplayName ?? "AKNOVA Store";

        var dueCustomers = await db.Customers
            .AsNoTracking()
            .Where(c => c.IsActive)
            .Select(c => new
            {
                c.Name,
                c.Email,
                Due = c.Invoices
                    .Where(i => i.Status != InvoiceStatus.Cancelled && i.DueAmount > 0m)
                    .Sum(i => (decimal?)i.DueAmount) ?? 0m
            })
            .ToListAsync(ct);

        var targets = dueCustomers.Where(c => c.Due > 0m).ToList();
        var emailsSent = 0;
        var whatsAppOnly = 0;

        foreach (var target in targets)
        {
            if (emailSender is { IsConfigured: true } && !string.IsNullOrWhiteSpace(target.Email))
            {
                try
                {
                    var body = $"Hello {target.Name},\n\nThis is a friendly payment reminder from {storeName} for your pending balance of ₹{target.Due:F2}.\n" +
                               (string.IsNullOrWhiteSpace(settings?.UpiId) ? "" : $"You can pay via UPI: {settings.UpiId}\n") +
                               "\nThank you for your business!";
                    await emailSender.SendAsync(target.Email, $"Payment Reminder from {storeName}", body, ct);
                    emailsSent++;
                }
                catch
                {
                    whatsAppOnly++;
                }
            }
            else
            {
                whatsAppOnly++;
            }
        }

        if (auditService is not null)
        {
            await auditService.LogAsync("DueReminderBatchProcessed", nameof(Customer), businessId.ToString(), null,
                new { targets.Count, emailsSent, whatsAppOnly }, businessId, ct);
        }

        return new DueReminderBatchResultDto(targets.Count, emailsSent, whatsAppOnly);
    }

    private static CustomerDto MapCustomer(Customer customer)
    {
        var activeInvoices = customer.Invoices.Where(i => i.Status != InvoiceStatus.Cancelled).ToList();
        return new CustomerDto(
            customer.Id,
            customer.Name,
            customer.Phone,
            customer.Email,
            customer.Address,
            customer.Gstin,
            customer.IsActive,
            activeInvoices.Count,
            activeInvoices.Sum(i => i.GrandTotal - i.ReturnedAmount),
            activeInvoices.Sum(i => i.DueAmount),
            customer.LoyaltyPoints);
    }
}

internal static class QueryPagingExtensions
{
    public static IQueryable<T> ApplyPaging<T>(this IQueryable<T> query, int? skip, int? take, int defaultTake = 1000)
    {
        if (skip is > 0)
        {
            query = query.Skip(skip.Value);
        }

        var boundedTake = take is > 0
            ? Math.Min(take.Value, 1000)
            : Math.Min(defaultTake, 1000);

        return query.Take(boundedTake);
    }
}

