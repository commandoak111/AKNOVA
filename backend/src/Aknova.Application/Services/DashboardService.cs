using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IDashboardService
{
    Task<DashboardSummaryDto> GetSummaryAsync(Guid? branchId = null, CancellationToken ct = default);
}

public sealed class DashboardService(IAppDbContext db, ITenantContext tenantContext) : IDashboardService
{
    public async Task<DashboardSummaryDto> GetSummaryAsync(Guid? branchId = null, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);

        var tzId = await db.BusinessSettings
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId)
            .Select(s => s.TimeZoneId)
            .FirstOrDefaultAsync(ct);

        var tz = TimeZoneHelper.Resolve(tzId);
        var localToday = TimeZoneHelper.GetLocalToday(tz);
        var (todayStart, _) = TimeZoneHelper.GetLocalDayRangeUtc(localToday, tz);
        var (monthStart, _) = TimeZoneHelper.GetLocalMonthRangeUtc(localToday.Year, localToday.Month, tz);

        var isDefaultBranch = effectiveBranchId.HasValue
            && await db.Branches.AsNoTracking().AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);

        var paidMonthInvoices = await db.Invoices
            .AsNoTracking()
            .Where(i => i.Status != InvoiceStatus.Cancelled
                && i.InvoiceDate >= monthStart
                && (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)))
            .Select(i => new { i.InvoiceDate, NetTotal = i.GrandTotal - i.ReturnedAmount })
            .ToListAsync(ct);

        var todayList = paidMonthInvoices.Where(i => i.InvoiceDate >= todayStart).ToList();

        var totalProducts = await db.Products.AsNoTracking().CountAsync(p => p.IsActive, ct);
        var totalCustomers = await db.Customers.AsNoTracking().CountAsync(c => c.IsActive, ct);

        var dueInvoices = await db.Invoices
            .AsNoTracking()
            .Where(i => i.Status != InvoiceStatus.Cancelled
                && i.DueAmount > 0m
                && i.CustomerId != null
                && (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)))
            .Select(i => new { i.CustomerId, i.DueAmount })
            .ToListAsync(ct);
        var totalPendingDues = dueInvoices.Sum(d => d.DueAmount);
        var pendingDueCustomers = dueInvoices.Select(d => d.CustomerId).Distinct().Count();

        IReadOnlyList<ProductDto> lowStockDtos;
        int lowStockCount;
        if (effectiveBranchId.HasValue)
        {
            var activeProducts = await db.Products
                .AsNoTracking()
                .Include(p => p.Category)
                .Where(p => p.IsActive)
                .ToListAsync(ct);
            var branchStockMap = await db.BranchProductStocks
                .AsNoTracking()
                .Where(s => s.BranchId == effectiveBranchId.Value)
                .ToDictionaryAsync(s => s.ProductId, s => s.Quantity, ct);
            var lowStockBranch = activeProducts
                .Select(p => new
                {
                    Product = p,
                    Stock = branchStockMap.TryGetValue(p.Id, out var qty)
                        ? qty
                        : (isDefaultBranch ? Math.Max(0m, p.CurrentStock) : 0m)
                })
                .Where(x => x.Stock <= x.Product.ReorderLevel)
                .OrderBy(x => x.Stock)
                .ToList();
            lowStockCount = lowStockBranch.Count;
            lowStockDtos = lowStockBranch.Take(8)
                .Select(x => ProductService.MapForBranch(x.Product, x.Stock))
                .ToList();
        }
        else
        {
            var lowStockEntities = await db.Products
                .AsNoTracking()
                .Include(p => p.Category)
                .Where(p => p.IsActive && p.CurrentStock <= p.ReorderLevel)
                .OrderBy(p => p.CurrentStock)
                .Take(8)
                .ToListAsync(ct);

            lowStockCount = await db.Products.AsNoTracking().CountAsync(p => p.IsActive && p.CurrentStock <= p.ReorderLevel, ct);
            lowStockDtos = lowStockEntities.Select(ProductService.Map).ToList();
        }

        var expiryCutoff = localToday.AddDays(30);
        var expiringQuery = db.Products
            .AsNoTracking()
            .Where(p => p.IsActive && p.Batches.Any(b => b.RemainingQuantity > 0m && b.ExpiryDate != null && b.ExpiryDate <= expiryCutoff));

        var expiringCount = await expiringQuery.CountAsync(ct);
        var expiringEntities = new List<Aknova.Domain.Entities.Product>();
        if (expiringCount > 0)
        {
            var expiringTopIds = await db.ProductBatches
                .AsNoTracking()
                .Where(b => b.RemainingQuantity > 0m && b.ExpiryDate != null && b.ExpiryDate <= expiryCutoff && b.Product.IsActive)
                .GroupBy(b => b.ProductId)
                .Select(g => new { ProductId = g.Key, EarliestExpiry = g.Min(b => b.ExpiryDate) })
                .OrderBy(x => x.EarliestExpiry)
                .Take(8)
                .Select(x => x.ProductId)
                .ToListAsync(ct);

            expiringEntities = (await db.Products
                .AsNoTracking()
                .Include(p => p.Category)
                .Include(p => p.Batches)
                .Where(p => expiringTopIds.Contains(p.Id))
                .ToListAsync(ct))
                .OrderBy(p => p.Batches
                    .Where(b => b.RemainingQuantity > 0m && b.ExpiryDate != null)
                    .Min(b => b.ExpiryDate))
                .ToList();
        }

        var recent = await db.Invoices
            .AsNoTracking()
            .Where(i => !effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null))
            .OrderByDescending(i => i.InvoiceDate)
            .Take(6)
            .Select(i => new
            {
                i.Id,
                i.InvoiceNumber,
                i.InvoiceDate,
                Status = i.Status.ToString(),
                CustomerName = i.Customer != null ? i.Customer.Name : "Walk-in Customer",
                CustomerPhone = i.Customer != null ? i.Customer.Phone : null,
                i.Subtotal,
                i.DiscountAmount,
                i.TaxAmount,
                i.GrandTotal,
                PaymentMethods = i.Payments.Select(p => p.PaymentMethod).ToList(),
                i.PaidAmount,
                i.DueAmount,
                i.CustomerId,
                i.ReturnedAmount,
                i.BranchId,
                BranchName = i.Branch != null ? i.Branch.Name : null
            })
            .ToListAsync(ct);

        return new DashboardSummaryDto(
            todayList.Sum(x => x.NetTotal),
            todayList.Count,
            paidMonthInvoices.Sum(x => x.NetTotal),
            paidMonthInvoices.Count,
            totalProducts,
            lowStockCount,
            totalCustomers,
            lowStockDtos,
            recent.Select(i => new InvoiceSummaryDto(
                i.Id,
                i.InvoiceNumber,
                i.InvoiceDate,
                i.Status,
                i.CustomerName,
                i.CustomerPhone,
                i.Subtotal,
                i.DiscountAmount,
                i.TaxAmount,
                i.GrandTotal,
                string.Join(", ", i.PaymentMethods.Select(m => m.ToString()).Distinct()),
                i.PaidAmount,
                i.DueAmount,
                i.CustomerId,
                i.ReturnedAmount,
                i.BranchId,
                i.BranchName)).ToList(),
            totalPendingDues,
            pendingDueCustomers,
            expiringCount,
            expiringEntities.Select(ProductService.Map).ToList());
    }
}

