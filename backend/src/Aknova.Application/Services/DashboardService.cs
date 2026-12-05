using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IDashboardService
{
    Task<DashboardSummaryDto> GetSummaryAsync(Guid? branchId = null, CancellationToken ct = default);
    Task<IReadOnlyList<DashboardAlertDto>> GetAlertsAsync(Guid? branchId = null, CancellationToken ct = default);
}

public sealed class DashboardService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IRolePermissionService? permissionService = null) : IDashboardService
{
    public async Task<DashboardSummaryDto> GetSummaryAsync(Guid? branchId = null, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);

        var canViewFinancials = permissionService is null ||
            await permissionService.HasPermissionAsync(businessId, tenantContext.Roles, RolePermissionCatalog.InvoicesView, ct) ||
            await permissionService.HasPermissionAsync(businessId, tenantContext.Roles, RolePermissionCatalog.ReportsView, ct);

        var settingsMeta = await db.BusinessSettings
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId)
            .Select(s => new { s.TimeZoneId, s.MonthlySalesTarget })
            .FirstOrDefaultAsync(ct);

        var tz = TimeZoneHelper.Resolve(settingsMeta?.TimeZoneId);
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

        var currentMonthExpenses = Math.Round(
            await db.Expenses
                .AsNoTracking()
                .Where(e => e.ExpenseDate >= monthStart
                    && (!effectiveBranchId.HasValue || e.BranchId == effectiveBranchId.Value || (isDefaultBranch && e.BranchId == null)))
                .SumAsync(e => (decimal?)e.Amount, ct) ?? 0m,
            2);

        return new DashboardSummaryDto(
            canViewFinancials ? todayList.Sum(x => x.NetTotal) : 0m,
            canViewFinancials ? todayList.Count : 0,
            canViewFinancials ? paidMonthInvoices.Sum(x => x.NetTotal) : 0m,
            canViewFinancials ? paidMonthInvoices.Count : 0,
            totalProducts,
            lowStockCount,
            totalCustomers,
            lowStockDtos,
            canViewFinancials
                ? recent.Select(i => new InvoiceSummaryDto(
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
                    i.BranchName)).ToList()
                : [],
            canViewFinancials ? totalPendingDues : 0m,
            canViewFinancials ? pendingDueCustomers : 0,
            expiringCount,
            expiringEntities.Select(ProductService.Map).ToList(),
            canViewFinancials ? settingsMeta?.MonthlySalesTarget : null,
            canViewFinancials ? currentMonthExpenses : 0m);
    }

    public async Task<IReadOnlyList<DashboardAlertDto>> GetAlertsAsync(Guid? branchId = null, CancellationToken ct = default)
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
        var alerts = new List<DashboardAlertDto>();

        var isDefaultBranch = effectiveBranchId.HasValue
            && await db.Branches.AsNoTracking().AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);

        // 1. Low stock & out-of-stock SKUs
        if (effectiveBranchId.HasValue)
        {
            var products = await db.Products.AsNoTracking()
                .Where(p => p.IsActive)
                .Select(p => new { p.Id, p.CurrentStock, p.ReorderLevel })
                .ToListAsync(ct);
            var branchStock = await db.BranchProductStocks.AsNoTracking()
                .Where(s => s.BranchId == effectiveBranchId.Value)
                .ToDictionaryAsync(s => s.ProductId, s => s.Quantity, ct);

            var lowItems = products
                .Select(p => new
                {
                    Stock = branchStock.TryGetValue(p.Id, out var qty) ? qty : (isDefaultBranch ? Math.Max(0m, p.CurrentStock) : 0m),
                    p.ReorderLevel
                })
                .Where(x => x.Stock <= x.ReorderLevel)
                .ToList();

            if (lowItems.Count > 0)
            {
                var zeroCount = lowItems.Count(x => x.Stock <= 0m);
                alerts.Add(new DashboardAlertDto(
                    "low-stock",
                    zeroCount > 0 ? "danger" : "warning",
                    "Inventory",
                    $"{lowItems.Count} Low Stock Item{(lowItems.Count == 1 ? "" : "s")}",
                    zeroCount > 0 ? $"{zeroCount} out of stock right now in this branch." : "At or below reorder threshold.",
                    "/app/products"));
            }
        }
        else
        {
            var lowCount = await db.Products.AsNoTracking().CountAsync(p => p.IsActive && p.CurrentStock <= p.ReorderLevel, ct);
            if (lowCount > 0)
            {
                var zeroCount = await db.Products.AsNoTracking().CountAsync(p => p.IsActive && p.CurrentStock <= 0m, ct);
                alerts.Add(new DashboardAlertDto(
                    "low-stock",
                    zeroCount > 0 ? "danger" : "warning",
                    "Inventory",
                    $"{lowCount} Low Stock Item{(lowCount == 1 ? "" : "s")}",
                    zeroCount > 0 ? $"{zeroCount} SKU{(zeroCount == 1 ? " is" : "s are")} completely out of stock." : "Reorder levels reached across catalog.",
                    "/app/products"));
            }
        }

        // 2. Expiring / expired batches within 30 days
        var expiryCutoff = localToday.AddDays(30);
        var expiringBatches = await db.ProductBatches
            .AsNoTracking()
            .Where(b => b.RemainingQuantity > 0m && b.ExpiryDate != null && b.ExpiryDate <= expiryCutoff && b.Product.IsActive)
            .Select(b => b.ExpiryDate!.Value)
            .ToListAsync(ct);

        if (expiringBatches.Count > 0)
        {
            var expiredCount = expiringBatches.Count(d => d < localToday);
            alerts.Add(new DashboardAlertDto(
                "expiring-batches",
                expiredCount > 0 ? "danger" : "warning",
                "Batch Expiry",
                $"{expiringBatches.Count} Expiring Batch{(expiringBatches.Count == 1 ? "" : "es")}",
                expiredCount > 0
                    ? $"{expiredCount} batch{(expiredCount == 1 ? " is" : "es are")} already past expiry date."
                    : "Batches expiring within the next 30 days.",
                "/app/inventory"));
        }

        // 3. Pending customer dues
        var dueSummary = await db.Invoices
            .AsNoTracking()
            .Where(i => i.Status != InvoiceStatus.Cancelled
                && i.DueAmount > 0m
                && i.CustomerId != null
                && (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)))
            .GroupBy(_ => 1)
            .Select(g => new { Total = g.Sum(x => x.DueAmount), Customers = g.Select(x => x.CustomerId).Distinct().Count() })
            .FirstOrDefaultAsync(ct);

        if (dueSummary is not null && dueSummary.Total > 0m)
        {
            alerts.Add(new DashboardAlertDto(
                "pending-dues",
                "info",
                "Credit Dues",
                $"₹{dueSummary.Total:N0} Pending Collection",
                $"Outstanding across {dueSummary.Customers} customer{(dueSummary.Customers == 1 ? "" : "s")}.",
                "/app/customers"));
        }

        // 4. Incoming InTransit branch stock transfers
        var inTransitTransfers = await db.StockTransfers
            .AsNoTracking()
            .Where(t => t.Status == "InTransit"
                && (!effectiveBranchId.HasValue || t.ToBranchId == effectiveBranchId.Value))
            .OrderByDescending(t => t.TransferDate)
            .Select(t => new { t.TransferNumber, t.TransferDate })
            .ToListAsync(ct);

        if (inTransitTransfers.Count > 0)
        {
            alerts.Add(new DashboardAlertDto(
                "incoming-transfers",
                "warning",
                "Branch Transfers",
                $"{inTransitTransfers.Count} Incoming Transfer{(inTransitTransfers.Count == 1 ? "" : "s")}",
                $"Dispatched ({string.Join(", ", inTransitTransfers.Take(2).Select(t => t.TransferNumber))}) awaiting receipt.",
                "/app/branches",
                inTransitTransfers[0].TransferDate));
        }

        // 5. Subscription expiry within 7 days or expired
        var sub = await db.Subscriptions
            .AsNoTracking()
            .OrderByDescending(s => s.EndDate)
            .Select(s => new { s.EndDate, s.Status })
            .FirstOrDefaultAsync(ct);

        if (sub is not null)
        {
            var daysRemaining = (sub.EndDate - DateTime.UtcNow).TotalDays;
            if (daysRemaining <= 7)
            {
                var expired = daysRemaining < 0 || sub.Status == SubscriptionStatus.Expired;
                alerts.Add(new DashboardAlertDto(
                    "subscription-expiry",
                    expired ? "danger" : "warning",
                    "Subscription",
                    expired ? "Subscription Expired" : $"Plan Renews in {Math.Max(0, (int)Math.Ceiling(daysRemaining))} Day(s)",
                    expired ? "Renew your plan to avoid feature restrictions." : $"Current subscription ends on {sub.EndDate:dd MMM yyyy}.",
                    "/app/subscription",
                    sub.EndDate));
            }
        }

        // 6. Recent Auto-Ops background summary (last 48 hours)
        var recentAutoOps = await db.AuditLogs
            .AsNoTracking()
            .Where(a => a.BusinessId == businessId
                && a.Action == "AutoOpsCycleCompleted"
                && a.CreatedAt >= DateTime.UtcNow.AddHours(-48))
            .OrderByDescending(a => a.CreatedAt)
            .Select(a => new { a.CreatedAt, a.NewValuesJson })
            .FirstOrDefaultAsync(ct);

        if (recentAutoOps is not null)
        {
            alerts.Add(new DashboardAlertDto(
                "auto-ops",
                "info",
                "Auto-Ops",
                "Automated Reminders Ran",
                "Scheduled customer due & expiry check completed in the last 48 hours.",
                "/app/audit-logs",
                recentAutoOps.CreatedAt));
        }

        return alerts;
    }
}

