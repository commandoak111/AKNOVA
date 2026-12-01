using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IInventoryService
{
    Task<IReadOnlyList<ProductDto>> GetLowStockAsync(CancellationToken ct = default);
    Task<IReadOnlyList<StockTransactionDto>> GetTransactionsAsync(Guid? productId, CancellationToken ct = default);
    Task<ProductDto> AdjustStockAsync(StockAdjustmentRequest request, CancellationToken ct = default);
}

public sealed class InventoryService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : IInventoryService
{
    public async Task<IReadOnlyList<ProductDto>> GetLowStockAsync(CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var items = await db.Products
            .Include(p => p.Category)
            .Where(p => p.IsActive && p.CurrentStock <= p.ReorderLevel)
            .OrderBy(p => p.CurrentStock)
            .ToListAsync(ct);

        return items.Select(ProductService.Map).ToList();
    }

    public async Task<IReadOnlyList<StockTransactionDto>> GetTransactionsAsync(Guid? productId, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var query = db.StockTransactions
            .Include(t => t.Product)
            .Include(t => t.CreatedByUser)
            .AsQueryable();

        if (productId.HasValue)
        {
            query = query.Where(t => t.ProductId == productId.Value);
        }

        return await query
            .OrderByDescending(t => t.CreatedAt)
            .Take(200)
            .Select(t => new StockTransactionDto(
                t.Id,
                t.ProductId,
                t.Product.Name,
                t.TransactionType.ToString(),
                t.QuantityDelta,
                t.StockAfter,
                t.ReferenceType,
                t.Notes,
                t.CreatedByUser.FullName,
                t.CreatedAt))
            .ToListAsync(ct);
    }

    public async Task<ProductDto> AdjustStockAsync(StockAdjustmentRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var product = await db.Products
            .Include(p => p.Category)
            .FirstOrDefaultAsync(p => p.Id == request.ProductId, ct)
            ?? throw new NotFoundException("Product not found.");

        var delta = request.TransactionType switch
        {
            StockTransactionType.Purchase or StockTransactionType.Opening or StockTransactionType.Return => request.Quantity,
            StockTransactionType.Adjustment => -request.Quantity,
            _ => throw new DomainException("Unsupported manual stock transaction type.")
        };

        var newStock = product.CurrentStock + delta;
        if (newStock < 0)
        {
            throw new DomainException($"Insufficient stock for {product.Name}. Available: {product.CurrentStock} {product.Unit}.");
        }

        var oldStock = product.CurrentStock;
        product.CurrentStock = newStock;

        db.StockTransactions.Add(new StockTransaction
        {
            BusinessId = businessId,
            ProductId = product.Id,
            CreatedByUserId = userId,
            TransactionType = request.TransactionType,
            QuantityDelta = delta,
            StockAfter = newStock,
            ReferenceType = "ManualAdjustment",
            Notes = request.Notes?.Trim()
        });

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("StockAdjusted", nameof(Product), product.Id.ToString(),
            new { Stock = oldStock }, new { Stock = newStock, Type = request.TransactionType.ToString() }, businessId, ct);

        return ProductService.Map(product);
    }
}

