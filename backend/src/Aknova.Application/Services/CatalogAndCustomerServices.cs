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
}

public sealed class CategoryService(IAppDbContext db, ITenantContext tenantContext) : ICategoryService
{
    public async Task<IReadOnlyList<CategoryDto>> GetAllAsync(CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        return await db.Categories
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
}

public interface IProductService
{
    Task<IReadOnlyList<ProductDto>> GetAllAsync(string? search, Guid? categoryId, bool lowStockOnly, CancellationToken ct = default);
    Task<ProductDto> CreateAsync(SaveProductRequest request, CancellationToken ct = default);
    Task<ProductDto> UpdateAsync(Guid id, SaveProductRequest request, CancellationToken ct = default);
    Task<BulkProductImportResult> BulkImportAsync(IReadOnlyList<BulkProductImportItem> items, CancellationToken ct = default);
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
        CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var query = db.Products.Include(p => p.Category).AsQueryable();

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

        if (lowStockOnly)
        {
            query = query.Where(p => p.IsActive && p.CurrentStock <= p.ReorderLevel);
        }

        var list = await query.OrderBy(p => p.Name).ToListAsync(ct);
        return list.Select(Map).ToList();
    }

    public async Task<ProductDto> CreateAsync(SaveProductRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var activeSub = await db.Subscriptions
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(s => s.Status == SubscriptionStatus.Active || s.Status == SubscriptionStatus.Trial, ct);

        if (activeSub is not null)
        {
            var currentCount = await db.Products.CountAsync(ct);
            if (currentCount >= activeSub.Plan.MaxProducts)
            {
                throw new DomainException(
                    $"Product limit ({activeSub.Plan.MaxProducts}) reached for your {activeSub.Plan.Name} plan. Please upgrade your subscription.");
            }
        }

        var category = await db.Categories.FirstOrDefaultAsync(c => c.Id == request.CategoryId, ct)
            ?? throw new NotFoundException("Selected category not found.");

        var sku = string.IsNullOrWhiteSpace(request.Sku) ? null : request.Sku.Trim().ToUpperInvariant();
        if (sku is not null && await db.Products.AnyAsync(p => p.Sku == sku, ct))
            throw new ConflictException($"SKU '{sku}' already exists.");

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
            IsActive = request.IsActive
        };

        db.Products.Add(product);

        if (request.InitialStock > 0)
        {
            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                ProductId = product.Id,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Opening,
                QuantityDelta = request.InitialStock,
                StockAfter = request.InitialStock,
                ReferenceType = "OpeningStock",
                Notes = "Initial stock on product creation"
            });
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
        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("Product not found.");

        var category = await db.Categories.FirstOrDefaultAsync(c => c.Id == request.CategoryId, ct)
            ?? throw new NotFoundException("Selected category not found.");

        var sku = string.IsNullOrWhiteSpace(request.Sku) ? null : request.Sku.Trim().ToUpperInvariant();
        if (sku is not null && await db.Products.AnyAsync(p => p.Id != id && p.Sku == sku, ct))
            throw new ConflictException($"SKU '{sku}' already exists.");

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
        product.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("ProductUpdated", nameof(Product), product.Id.ToString(), null,
            new { product.Name, product.SellingPrice, product.TaxRate, product.IsActive }, businessId, ct);

        product.Category = category;
        return Map(product);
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

        var currentCount = await db.Products.CountAsync(ct);

        var existingCategories = await db.Categories.ToListAsync(ct);
        var categoryMap = new Dictionary<string, Category>(StringComparer.OrdinalIgnoreCase);
        foreach (var cat in existingCategories)
        {
            categoryMap[cat.Name.Trim()] = cat;
        }

        var existingSkus = (await db.Products
            .Where(p => p.Sku != null)
            .Select(p => p.Sku!)
            .ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var errors = new List<BulkImportRowError>();
        var importedCount = 0;
        var categoriesCreated = 0;

        for (var i = 0; i < items.Count; i++)
        {
            var row = items[i];
            var rowNum = i + 1;
            var name = (row.Name ?? string.Empty).Trim();

            if (string.IsNullOrWhiteSpace(name))
            {
                errors.Add(new BulkImportRowError(rowNum, "(Blank)", "Product name is required."));
                continue;
            }

            if (row.SellingPrice <= 0)
            {
                errors.Add(new BulkImportRowError(rowNum, name, "Selling price must be greater than 0."));
                continue;
            }

            if (row.CostPrice < 0 || row.TaxRate < 0 || row.TaxRate > 100 || row.InitialStock < 0 || row.ReorderLevel < 0)
            {
                errors.Add(new BulkImportRowError(rowNum, name, "Numeric prices, tax rate (0-100), and stock must be valid."));
                continue;
            }

            if (activeSub is not null && currentCount + importedCount >= activeSub.Plan.MaxProducts)
            {
                errors.Add(new BulkImportRowError(
                    rowNum,
                    name,
                    $"Plan product limit ({activeSub.Plan.MaxProducts}) reached on {activeSub.Plan.Name} plan."));
                continue;
            }

            var sku = string.IsNullOrWhiteSpace(row.Sku) ? null : row.Sku.Trim().ToUpperInvariant();
            if (sku is not null && !existingSkus.Add(sku))
            {
                errors.Add(new BulkImportRowError(rowNum, name, $"Duplicate SKU '{sku}'."));
                continue;
            }

            var categoryName = string.IsNullOrWhiteSpace(row.CategoryName) ? "General" : row.CategoryName.Trim();
            if (categoryName.Length > 100)
                categoryName = categoryName[..100];

            if (!categoryMap.TryGetValue(categoryName, out var category))
            {
                category = new Category
                {
                    BusinessId = businessId,
                    Name = categoryName,
                    IsActive = true
                };
                db.Categories.Add(category);
                categoryMap[categoryName] = category;
                categoriesCreated++;
            }

            var unit = string.IsNullOrWhiteSpace(row.Unit) ? "PCS" : row.Unit.Trim().ToUpperInvariant();
            if (unit.Length > 20)
                unit = unit[..20];

            var product = new Product
            {
                BusinessId = businessId,
                CategoryId = category.Id,
                Name = name.Length > 160 ? name[..160] : name,
                Sku = sku,
                Barcode = string.IsNullOrWhiteSpace(row.Barcode) ? null : row.Barcode.Trim(),
                HsnSacCode = string.IsNullOrWhiteSpace(row.HsnSacCode) ? null : row.HsnSacCode.Trim(),
                Unit = unit,
                CostPrice = row.CostPrice,
                SellingPrice = row.SellingPrice,
                TaxRate = row.TaxRate,
                CurrentStock = row.InitialStock,
                ReorderLevel = row.ReorderLevel,
                IsActive = true
            };

            db.Products.Add(product);

            if (row.InitialStock > 0)
            {
                db.StockTransactions.Add(new StockTransaction
                {
                    BusinessId = businessId,
                    ProductId = product.Id,
                    CreatedByUserId = userId,
                    TransactionType = StockTransactionType.Opening,
                    QuantityDelta = row.InitialStock,
                    StockAfter = row.InitialStock,
                    ReferenceType = "BulkImport",
                    Notes = "Opening stock via CSV bulk import"
                });
            }

            importedCount++;
        }

        if (importedCount > 0 || categoriesCreated > 0)
        {
            await db.SaveChangesAsync(ct);
            await auditService.LogAsync(
                "ProductsBulkImported",
                nameof(Product),
                businessId.ToString(),
                null,
                new { importedCount, categoriesCreated, skippedCount = errors.Count },
                businessId,
                ct);
        }

        return new BulkProductImportResult(importedCount, categoriesCreated, errors.Count, errors);
    }

    internal static ProductDto Map(Product p) => new(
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
        p.CurrentStock,
        p.ReorderLevel,
        p.IsActive,
        p.IsActive && p.CurrentStock <= p.ReorderLevel);
}

public interface ICustomerService
{
    Task<IReadOnlyList<CustomerDto>> GetAllAsync(string? search, CancellationToken ct = default);
    Task<CustomerDto> CreateAsync(SaveCustomerRequest request, CancellationToken ct = default);
    Task<CustomerDto> UpdateAsync(Guid id, SaveCustomerRequest request, CancellationToken ct = default);
}

public sealed class CustomerService(IAppDbContext db, ITenantContext tenantContext) : ICustomerService
{
    public async Task<IReadOnlyList<CustomerDto>> GetAllAsync(string? search, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var query = db.Customers.AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(c => c.Name.ToLower().Contains(term) || c.Phone.Contains(term));
        }

        return await query
            .OrderBy(c => c.Name)
            .Select(c => new CustomerDto(
                c.Id,
                c.Name,
                c.Phone,
                c.Email,
                c.Address,
                c.Gstin,
                c.IsActive,
                c.Invoices.Count(i => i.Status == InvoiceStatus.Paid),
                c.Invoices.Where(i => i.Status == InvoiceStatus.Paid).Sum(i => (decimal?)i.GrandTotal) ?? 0m))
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

        return new CustomerDto(customer.Id, customer.Name, customer.Phone, customer.Email, customer.Address, customer.Gstin, customer.IsActive, 0, 0m);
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

        var paidInvoices = customer.Invoices.Where(i => i.Status == InvoiceStatus.Paid).ToList();
        return new CustomerDto(
            customer.Id,
            customer.Name,
            customer.Phone,
            customer.Email,
            customer.Address,
            customer.Gstin,
            customer.IsActive,
            paidInvoices.Count,
            paidInvoices.Sum(i => i.GrandTotal));
    }
}

