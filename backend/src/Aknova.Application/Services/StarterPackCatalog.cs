using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public static class StarterPackCatalog
{
    private sealed record StarterPackDefinition(
        StarterPackDto Meta,
        IReadOnlyList<BulkProductImportItem> Items);

    private static readonly IReadOnlyList<StarterPackDefinition> Packs =
    [
        new(
            new StarterPackDto("KIRANA", "Kirana & Grocery Mart", "Grocery / Supermarket",
                "Daily staples, cooking oils, dairy, beverages, and snacks with HSN & GST.", 10),
            [
                new("Royal Basmati Rice (5kg)", "Staples", "STR-K01", "89010101", "1006", "BAG", 440m, 590m, 5m, 25m, 6m),
                new("Chakki Fresh Atta (5kg)", "Staples", "STR-K02", "89010102", "1101", "BAG", 195m, 265m, 0m, 24m, 6m),
                new("Unpolished Toor Dal (1kg)", "Staples", "STR-K03", "89010103", "0713", "PKT", 135m, 185m, 0m, 20m, 5m),
                new("Cold-Pressed Groundnut Oil (1L)", "Oils & Ghee", "STR-K04", "89010104", "1508", "BTL", 240m, 320m, 5m, 18m, 5m),
                new("A2 Cow Ghee (500ml)", "Oils & Ghee", "STR-K05", "89010105", "0405", "JAR", 420m, 580m, 12m, 12m, 3m),
                new("Organic Assam Tea (250g)", "Beverages", "STR-K06", "89010106", "0902", "BOX", 140m, 210m, 5m, 16m, 4m),
                new("Filter Coffee Blend (200g)", "Beverages", "STR-K07", "89010107", "0901", "PKT", 155m, 225m, 5m, 15m, 4m),
                new("Multigrain Loaf Bread", "Dairy & Bakery", "STR-K08", "89010108", "1905", "PKT", 38m, 55m, 0m, 18m, 5m),
                new("Butter Cashew Cookies (200g)", "Snacks", "STR-K09", "89010109", "1905", "BOX", 85m, 135m, 18m, 22m, 5m),
                new("Masala Roasted Makhana (90g)", "Snacks", "STR-K10", "89010110", "2106", "PKT", 75m, 120m, 12m, 20m, 5m)
            ]),
        new(
            new StarterPackDto("PHARMACY", "Pharmacy & Wellness Store", "Medical / Pharmacy",
                "Essential OTC relief, vitamins, first aid, and hygiene essentials.", 8),
            [
                new("Paracetamol 650mg Strip (15 Tabs)", "Pain & Fever", "STR-P01", "89020101", "3004", "STRIP", 18m, 32m, 12m, 60m, 15m),
                new("Electrolyte ORS Sachet (21g)", "Hydration", "STR-P02", "89020102", "2106", "PKT", 12m, 22m, 12m, 50m, 10m),
                new("Vitamin C + Zinc Chewable (30s)", "Vitamins", "STR-P03", "89020103", "2106", "BTL", 130m, 210m, 18m, 20m, 5m),
                new("Antiseptic Liquid (250ml)", "First Aid", "STR-P04", "89020104", "3004", "BTL", 88m, 135m, 12m, 24m, 6m),
                new("Waterproof Bandage Pack (20s)", "First Aid", "STR-P05", "89020105", "3005", "BOX", 42m, 75m, 12m, 30m, 8m),
                new("Digital Thermometer", "Devices", "STR-P06", "89020106", "9025", "PCS", 145m, 249m, 18m, 12m, 3m),
                new("Herbal Cough Syrup (100ml)", "Pain & Fever", "STR-P07", "89020107", "3004", "BTL", 68m, 115m, 12m, 22m, 6m),
                new("Hand Sanitizer Gel (500ml)", "Personal Care", "STR-P08", "89020108", "3808", "BTL", 110m, 180m, 18m, 18m, 5m)
            ]),
        new(
            new StarterPackDto("BAKERY", "Bakery & Cafe Counter", "Bakery / Cafe",
                "Fresh breads, pastries, specialty coffee, and cafe snacks.", 8),
            [
                new("Sourdough Country Loaf", "Breads", "STR-B01", "89030101", "1905", "PCS", 85m, 150m, 5m, 16m, 4m),
                new("Butter Croissant", "Pastries", "STR-B02", "89030102", "1905", "PCS", 48m, 95m, 5m, 25m, 6m),
                new("Belgian Chocolate Truffle Pastry", "Pastries", "STR-B03", "89030103", "1905", "PCS", 72m, 140m, 18m, 18m, 5m),
                new("Classic Cold Coffee (300ml)", "Beverages", "STR-B04", "89030104", "2202", "CUP", 55m, 130m, 5m, 40m, 10m),
                new("Masala Chai Flask (250ml)", "Beverages", "STR-B05", "89030105", "2202", "CUP", 24m, 60m, 5m, 50m, 10m),
                new("Veg Paneer Puff", "Savouries", "STR-B06", "89030106", "1905", "PCS", 25m, 55m, 5m, 30m, 8m),
                new("Almond Biscotti Jar (200g)", "Cookies", "STR-B07", "89030107", "1905", "JAR", 120m, 220m, 18m, 15m, 4m),
                new("Half-Kg Celebration Vanilla Cake", "Cakes", "STR-B08", "89030108", "1905", "PCS", 260m, 480m, 18m, 8m, 2m)
            ]),
        new(
            new StarterPackDto("ELECTRONICS", "Mobile & Electronics Shop", "Mobile / Accessories",
                "Fast chargers, cables, audio earbuds, power banks, and cases.", 8),
            [
                new("USB-C Fast Cable (1.5m Braided)", "Cables", "STR-E01", "89040101", "8544", "PCS", 120m, 299m, 18m, 30m, 8m),
                new("33W PD Dual-Port Charger", "Chargers", "STR-E02", "89040102", "8504", "PCS", 420m, 799m, 18m, 18m, 5m),
                new("TWS Bluetooth Earbuds Pro", "Audio", "STR-E03", "89040103", "8518", "BOX", 780m, 1499m, 18m, 14m, 4m),
                new("10000mAh Slim Power Bank", "Power", "STR-E04", "89040104", "8507", "PCS", 690m, 1199m, 18m, 12m, 3m),
                new("Tempered Glass Guard (HD)", "Protection", "STR-E05", "89040105", "7007", "PCS", 35m, 199m, 18m, 45m, 10m),
                new("MagSafe Clear Shockproof Case", "Protection", "STR-E06", "89040106", "3926", "PCS", 95m, 349m, 18m, 25m, 6m),
                new("64GB MicroSD Class-10 Card", "Storage", "STR-E07", "89040107", "8523", "PCS", 260m, 499m, 18m, 20m, 5m),
                new("Magnetic Car Vent Phone Mount", "Accessories", "STR-E08", "89040108", "8708", "PCS", 190m, 449m, 18m, 15m, 4m)
            ]),
        new(
            new StarterPackDto("TEXTILE", "Textile & Garment Showroom", "Textile / Apparel",
                "Sarees, readymade garments, cut-meter cotton/suiting fabrics, and bedsheets with HSN, variants, and wholesale rates.", 10),
            [
                new("Kanchipuram Silk Blend Saree", "Sarees", "STR-T01", "89050101", "5407", "PCS", 1450m, 2499m, 5m, 12m, 3m, "6.3m / Maroon Gold", 1950m, 5m, "BOX", 5m),
                new("Pure Cotton Printed Kurti", "Women's Ethnic", "STR-T02", "89050102", "6204", "PCS", 360m, 699m, 5m, 20m, 5m, "M / Indigo", 520m, 6m),
                new("Pure Cotton Printed Kurti", "Women's Ethnic", "STR-T03", "89050103", "6204", "PCS", 360m, 699m, 5m, 18m, 5m, "L / Indigo", 520m, 6m),
                new("Men's Formal Twill Shirt", "Men's Wear", "STR-T04", "89050104", "6205", "PCS", 480m, 899m, 5m, 24m, 6m, "40 / White", 680m, 6m, "BOX", 6m),
                new("Men's Slim Stretch Denim Jeans", "Men's Wear", "STR-T05", "89050105", "6203", "PCS", 740m, 1399m, 12m, 16m, 4m, "32 / Dark Blue", 1050m, 5m),
                new("Combed Cotton Shirting Fabric", "Cut Fabrics", "STR-T06", "89050106", "5208", "MTR", 135m, 240m, 5m, 80m, 15m, "58\" Width / Sky", 195m, 10m, "THAAN", 25m),
                new("Raymond-Style Poly-Wool Suiting", "Cut Fabrics", "STR-T07", "89050107", "5515", "MTR", 290m, 520m, 5m, 60m, 12m, "58\" Width / Charcoal", 430m, 10m, "THAAN", 20m),
                new("Kids Festive Kurta Pyjama Set", "Kids Wear", "STR-T08", "89050108", "6209", "SET", 390m, 749m, 5m, 15m, 4m, "6-7Y / Mustard", 560m, 6m),
                new("Jaipur King Cotton Bedsheet Set", "Home Linen", "STR-T09", "89050109", "6304", "SET", 520m, 999m, 5m, 14m, 4m, "King / Floral", 780m, 5m),
                new("Cotton Petticoat / Lining Cloth", "Cut Fabrics", "STR-T10", "89050110", "5208", "MTR", 55m, 95m, 5m, 100m, 20m, "36\" Width / Assorted", 75m, 20m, "THAAN", 20m)
            ])
    ];

    public static IReadOnlyList<StarterPackDto> GetAllPacks()
        => Packs.Select(p => p.Meta).ToList();

    public static IReadOnlyList<BulkProductImportItem>? GetPackItems(string? packCode)
    {
        if (string.IsNullOrWhiteSpace(packCode))
            return null;

        var normalized = packCode.Trim().ToUpperInvariant();
        return Packs.FirstOrDefault(p => p.Meta.Code == normalized)?.Items;
    }

    public static async Task<BulkProductImportResult> ImportItemsForTenantAsync(
        IAppDbContext db,
        Guid businessId,
        Guid userId,
        int? maxProducts,
        IReadOnlyList<BulkProductImportItem> items,
        IAuditService auditService,
        CancellationToken ct = default)
    {
        if (items.Count == 0)
            throw new DomainException("Provide at least one product row to import.");

        var currentCount = await db.Products
            .IgnoreQueryFilters()
            .CountAsync(p => p.BusinessId == businessId, ct);

        var existingCategories = await db.Categories
            .IgnoreQueryFilters()
            .Where(c => c.BusinessId == businessId)
            .ToDictionaryAsync(c => c.Name.Trim().ToLower(), c => c, ct);

        var existingSkus = (await db.Products
            .IgnoreQueryFilters()
            .Where(p => p.BusinessId == businessId && p.Sku != null)
            .Select(p => p.Sku!)
            .ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var defaultBranch = await db.Branches
            .IgnoreQueryFilters()
            .OrderByDescending(b => b.IsDefault)
            .ThenBy(b => b.CreatedAt)
            .FirstOrDefaultAsync(b => b.BusinessId == businessId && b.IsActive, ct);

        var errors = new List<BulkImportRowError>();
        var importedCount = 0;
        var categoriesCreated = 0;

        for (var idx = 0; idx < items.Count; idx++)
        {
            var row = items[idx];
            var rowNum = idx + 1;
            var name = row.Name?.Trim() ?? string.Empty;

            if (string.IsNullOrWhiteSpace(name))
            {
                errors.Add(new BulkImportRowError(rowNum, "(Blank)", "Product name is required."));
                continue;
            }

            if (row.SellingPrice <= 0)
            {
                errors.Add(new BulkImportRowError(rowNum, name, "Selling price must be greater than zero."));
                continue;
            }

            if (row.CostPrice < 0 || row.TaxRate < 0 || row.TaxRate > 100 || row.InitialStock < 0 || row.ReorderLevel < 0)
            {
                errors.Add(new BulkImportRowError(rowNum, name, "Numeric prices, tax rate (0-100), and stock must be valid."));
                continue;
            }

            if (maxProducts.HasValue && currentCount >= maxProducts.Value)
            {
                errors.Add(new BulkImportRowError(rowNum, name, $"Plan limit ({maxProducts.Value} products) reached."));
                continue;
            }

            var sku = string.IsNullOrWhiteSpace(row.Sku) ? null : row.Sku.Trim().ToUpperInvariant();
            if (sku is not null && !existingSkus.Add(sku))
            {
                errors.Add(new BulkImportRowError(rowNum, name, $"SKU '{sku}' already exists."));
                continue;
            }

            var catName = string.IsNullOrWhiteSpace(row.CategoryName) ? "General" : row.CategoryName.Trim();
            if (catName.Length > 100) catName = catName[..100];
            var catKey = catName.ToLowerInvariant();
            if (!existingCategories.TryGetValue(catKey, out var category))
            {
                category = new Category
                {
                    BusinessId = businessId,
                    Name = catName,
                    IsActive = true
                };
                db.Categories.Add(category);
                existingCategories[catKey] = category;
                categoriesCreated++;
            }

            var unit = string.IsNullOrWhiteSpace(row.Unit) ? "PCS" : row.Unit.Trim().ToUpperInvariant();
            if (unit.Length > 20) unit = unit[..20];

            var product = new Product
            {
                BusinessId = businessId,
                CategoryId = category.Id,
                Name = name.Length > 160 ? name[..160] : name,
                Sku = sku,
                Barcode = string.IsNullOrWhiteSpace(row.Barcode) ? null : row.Barcode.Trim(),
                HsnSacCode = string.IsNullOrWhiteSpace(row.HsnSacCode) ? null : row.HsnSacCode.Trim(),
                Unit = unit,
                CostPrice = Math.Max(0m, row.CostPrice),
                SellingPrice = row.SellingPrice,
                TaxRate = Math.Clamp(row.TaxRate, 0m, 100m),
                CurrentStock = Math.Max(0m, row.InitialStock),
                ReorderLevel = Math.Max(0m, row.ReorderLevel),
                VariantLabel = string.IsNullOrWhiteSpace(row.VariantLabel) ? null : row.VariantLabel.Trim(),
                WholesalePrice = row.WholesalePrice is > 0m ? row.WholesalePrice : null,
                WholesaleMinQty = row.WholesaleMinQty is > 0m ? row.WholesaleMinQty : null,
                BulkUnitName = string.IsNullOrWhiteSpace(row.BulkUnitName) ? null : row.BulkUnitName.Trim().ToUpperInvariant(),
                UnitsPerBulk = row.UnitsPerBulk is > 0m ? row.UnitsPerBulk : null,
                IsActive = true
            };

            db.Products.Add(product);

            if (product.CurrentStock > 0)
            {
                if (defaultBranch is not null)
                {
                    db.BranchProductStocks.Add(new BranchProductStock
                    {
                        BusinessId = businessId,
                        BranchId = defaultBranch.Id,
                        ProductId = product.Id,
                        Quantity = product.CurrentStock
                    });
                }

                db.StockTransactions.Add(new StockTransaction
                {
                    BusinessId = businessId,
                    BranchId = defaultBranch?.Id,
                    ProductId = product.Id,
                    CreatedByUserId = userId,
                    TransactionType = StockTransactionType.Opening,
                    QuantityDelta = product.CurrentStock,
                    StockAfter = product.CurrentStock,
                    ReferenceType = "BulkImport",
                    Notes = "Imported via catalog batch / starter pack"
                });
            }

            currentCount++;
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
}
