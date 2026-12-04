using Aknova.Domain.Common;

namespace Aknova.Domain.Entities;

public class Product : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid CategoryId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Sku { get; set; }
    public string? Barcode { get; set; }
    public string? HsnSacCode { get; set; }
    public string Unit { get; set; } = "PCS";
    public decimal CostPrice { get; set; }
    public decimal SellingPrice { get; set; }
    public decimal TaxRate { get; set; }
    public decimal CurrentStock { get; set; }
    public decimal ReorderLevel { get; set; } = 5;
    public decimal? WholesalePrice { get; set; }
    public decimal? WholesaleMinQty { get; set; }
    public string? VariantLabel { get; set; }
    public string? BulkUnitName { get; set; }
    public decimal? UnitsPerBulk { get; set; }
    public bool IsActive { get; set; } = true;

    public Category Category { get; set; } = null!;
    public ICollection<StockTransaction> StockTransactions { get; set; } = new List<StockTransaction>();
    public ICollection<ProductBatch> Batches { get; set; } = new List<ProductBatch>();
}

