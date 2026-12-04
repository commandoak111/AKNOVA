using System.Text;
using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IReportService
{
    Task<SalesReportDto> GetDailyReportAsync(DateOnly date, CancellationToken ct = default, Guid? branchId = null);
    Task<SalesReportDto> GetMonthlyReportAsync(int year, int month, CancellationToken ct = default, Guid? branchId = null);
    Task<SalesReportDto> GetRangeReportAsync(DateOnly fromDate, DateOnly toDate, CancellationToken ct = default, Guid? branchId = null);
    Task<byte[]> ExportSalesCsvAsync(DateOnly? date, int? year, int? month, CancellationToken ct = default, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null);
    Task<byte[]> ExportGstSummaryCsvAsync(DateOnly? date, int? year, int? month, CancellationToken ct = default, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null);
    Task<byte[]> ExportB2BInvoicesCsvAsync(DateOnly? date, int? year, int? month, CancellationToken ct = default, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null);
    Task<byte[]> ExportPurchaseItcCsvAsync(DateOnly? date, int? year, int? month, CancellationToken ct = default, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null);
    Task<IReadOnlyList<AuditLogDto>> GetAuditLogsAsync(CancellationToken ct = default, int? skip = null, int? take = null);
    Task<byte[]> ExportTenantBackupJsonAsync(CancellationToken ct = default);
}

public sealed class ReportService(IAppDbContext db, ITenantContext tenantContext) : IReportService
{
    private async Task<TimeZoneInfo> GetBusinessTimeZoneAsync(CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var tzId = await db.BusinessSettings
            .Where(s => s.BusinessId == businessId)
            .Select(s => s.TimeZoneId)
            .FirstOrDefaultAsync(ct);
        return TimeZoneHelper.Resolve(tzId);
    }

    public async Task<SalesReportDto> GetDailyReportAsync(DateOnly date, CancellationToken ct = default, Guid? branchId = null)
    {
        var tz = await GetBusinessTimeZoneAsync(ct);
        var (start, end) = TimeZoneHelper.GetLocalDayRangeUtc(date, tz);
        return await BuildReportAsync(date.ToString("dd MMM yyyy"), start, end, tz, branchId, ct);
    }

    public async Task<SalesReportDto> GetMonthlyReportAsync(int year, int month, CancellationToken ct = default, Guid? branchId = null)
    {
        if (month < 1 || month > 12 || year < 2000 || year > 2100)
            throw new DomainException("Invalid year or month specified.");

        var tz = await GetBusinessTimeZoneAsync(ct);
        var (start, end) = TimeZoneHelper.GetLocalMonthRangeUtc(year, month, tz);
        var label = new DateTime(year, month, 1).ToString("MMMM yyyy");
        return await BuildReportAsync(label, start, end, tz, branchId, ct);
    }

    public async Task<SalesReportDto> GetRangeReportAsync(DateOnly fromDate, DateOnly toDate, CancellationToken ct = default, Guid? branchId = null)
    {
        if (toDate < fromDate)
            throw new DomainException("End date must be on or after start date.");
        if (toDate.DayNumber - fromDate.DayNumber > 366)
            throw new DomainException("Custom report range cannot exceed 366 days.");

        var tz = await GetBusinessTimeZoneAsync(ct);
        var (start, _) = TimeZoneHelper.GetLocalDayRangeUtc(fromDate, tz);
        var (_, end) = TimeZoneHelper.GetLocalDayRangeUtc(toDate, tz);
        var label = fromDate == toDate
            ? fromDate.ToString("dd MMM yyyy")
            : $"{fromDate:dd MMM yyyy} – {toDate:dd MMM yyyy}";
        return await BuildReportAsync(label, start, end, tz, branchId, ct);
    }

    private async Task<(TimeZoneInfo Tz, DateTime StartUtc, DateTime EndUtc)> ResolveDateRangeAsync(
        DateOnly? date,
        int? year,
        int? month,
        DateOnly? fromDate = null,
        DateOnly? toDate = null,
        CancellationToken ct = default)
    {
        var tz = await GetBusinessTimeZoneAsync(ct);
        if (fromDate.HasValue && toDate.HasValue)
        {
            if (toDate.Value < fromDate.Value)
                throw new DomainException("End date must be on or after start date.");
            if (toDate.Value.DayNumber - fromDate.Value.DayNumber > 366)
                throw new DomainException("Custom export range cannot exceed 366 days.");

            var (rs, _) = TimeZoneHelper.GetLocalDayRangeUtc(fromDate.Value, tz);
            var (_, re) = TimeZoneHelper.GetLocalDayRangeUtc(toDate.Value, tz);
            return (tz, rs, re);
        }

        if (date.HasValue)
        {
            var (s, e) = TimeZoneHelper.GetLocalDayRangeUtc(date.Value, tz);
            return (tz, s, e);
        }

        var localToday = TimeZoneHelper.GetLocalToday(tz);
        var (ms, me) = TimeZoneHelper.GetLocalMonthRangeUtc(year ?? localToday.Year, month ?? localToday.Month, tz);
        return (tz, ms, me);
    }

    public async Task<byte[]> ExportSalesCsvAsync(DateOnly? date, int? year, int? month, CancellationToken ct = default, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);
        var (tz, startUtc, endUtc) = await ResolveDateRangeAsync(date, year, month, fromDate, toDate, ct);

        var isDefaultBranch = effectiveBranchId.HasValue
            && await db.Branches.AsNoTracking().AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);

        var invoices = await db.Invoices
            .Include(i => i.Customer)
            .Include(i => i.Payments)
            .Where(i => i.InvoiceDate >= startUtc && i.InvoiceDate < endUtc
                && (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)))
            .OrderByDescending(i => i.InvoiceDate)
            .ToListAsync(ct);

        var sb = new StringBuilder();
        sb.AppendLine("InvoiceNumber,LocalDateTime,Status,Customer,Phone,PaymentMethods,Subtotal,Discount,Tax,GrandTotal,Returned,PaidAmount,DueAmount");

        foreach (var inv in invoices)
        {
            var localDt = TimeZoneInfo.ConvertTimeFromUtc(inv.InvoiceDate, tz);
            var custName = CsvEscape(inv.Customer?.Name ?? "Walk-in Customer");
            var phone = CsvEscape(inv.Customer?.Phone ?? "");
            var methods = CsvEscape(string.Join(" / ", inv.Payments.Select(p => p.PaymentMethod.ToString()).Distinct()));
            sb.AppendLine(
                $"{CsvEscape(inv.InvoiceNumber)},{localDt:yyyy-MM-dd HH:mm:ss},{inv.Status},{custName},{phone},{methods},{inv.Subtotal:F2},{inv.DiscountAmount:F2},{inv.TaxAmount:F2},{inv.GrandTotal:F2},{inv.ReturnedAmount:F2},{inv.PaidAmount:F2},{inv.DueAmount:F2}");
        }

        return Encoding.UTF8.GetBytes(sb.ToString());
    }

    public async Task<byte[]> ExportGstSummaryCsvAsync(DateOnly? date, int? year, int? month, CancellationToken ct = default, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);
        var (_, startUtc, endUtc) = await ResolveDateRangeAsync(date, year, month, fromDate, toDate, ct);

        var isDefaultBranch = effectiveBranchId.HasValue
            && await db.Branches.AsNoTracking().AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);

        var activeInvoices = await db.Invoices
            .Include(i => i.Items)
            .Where(i => i.Status != InvoiceStatus.Cancelled && i.InvoiceDate >= startUtc && i.InvoiceDate < endUtc
                && (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)))
            .ToListAsync(ct);

        var rows = activeInvoices
            .SelectMany(i => i.Items)
            .Where(it => it.Quantity > it.ReturnedQuantity)
            .Select(it =>
            {
                var netQty = it.Quantity - it.ReturnedQuantity;
                var ratio = it.Quantity > 0m ? netQty / it.Quantity : 0m;
                var netTotal = Math.Round(it.LineTotal * ratio, 2);
                var netTax = Math.Round(it.TaxAmount * ratio, 2);
                var taxable = Math.Max(0m, netTotal - netTax);
                return new
                {
                    Hsn = string.IsNullOrWhiteSpace(it.HsnSacSnapshot) ? "UNSPECIFIED" : it.HsnSacSnapshot.Trim(),
                    it.TaxRate,
                    NetQty = netQty,
                    TaxableValue = taxable,
                    TaxAmount = netTax,
                    InvoiceValue = netTotal
                };
            })
            .GroupBy(x => new { x.Hsn, x.TaxRate })
            .OrderBy(g => g.Key.TaxRate)
            .ThenBy(g => g.Key.Hsn);

        var sb = new StringBuilder();
        sb.AppendLine("HSN_SAC,TaxRatePercent,NetQuantity,TaxableValue,CGST,SGST,TotalGST,TotalValue");

        foreach (var g in rows)
        {
            var tax = Math.Round(g.Sum(x => x.TaxAmount), 2);
            var cgst = Math.Round(tax / 2m, 2);
            var sgst = Math.Round(tax - cgst, 2);
            sb.AppendLine(
                $"{CsvEscape(g.Key.Hsn)},{g.Key.TaxRate:F2},{g.Sum(x => x.NetQty):0.###},{g.Sum(x => x.TaxableValue):F2},{cgst:F2},{sgst:F2},{tax:F2},{g.Sum(x => x.InvoiceValue):F2}");
        }

        return Encoding.UTF8.GetBytes(sb.ToString());
    }

    public async Task<byte[]> ExportB2BInvoicesCsvAsync(DateOnly? date, int? year, int? month, CancellationToken ct = default, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);
        var (tz, startUtc, endUtc) = await ResolveDateRangeAsync(date, year, month, fromDate, toDate, ct);

        var isDefaultBranch = effectiveBranchId.HasValue
            && await db.Branches.AsNoTracking().AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);

        var invoices = await db.Invoices
            .Include(i => i.Customer)
            .Where(i => i.Status != InvoiceStatus.Cancelled &&
                        i.InvoiceDate >= startUtc && i.InvoiceDate < endUtc &&
                        (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)) &&
                        i.Customer != null && i.Customer.Gstin != null && i.Customer.Gstin != "")
            .OrderByDescending(i => i.InvoiceDate)
            .ToListAsync(ct);

        var sb = new StringBuilder();
        sb.AppendLine("InvoiceNumber,InvoiceDate,CustomerName,CustomerGSTIN,SupplyType,TaxableValue,CGST,SGST,IGST,InvoiceValue");

        foreach (var inv in invoices)
        {
            var localDt = TimeZoneInfo.ConvertTimeFromUtc(inv.InvoiceDate, tz);
            var netTotal = Math.Max(0m, inv.GrandTotal - inv.ReturnedAmount);
            var ratio = inv.GrandTotal > 0m ? netTotal / inv.GrandTotal : 0m;
            var netTax = Math.Round(inv.TaxAmount * ratio, 2);
            var taxable = Math.Max(0m, netTotal - netTax);
            var cgst = inv.IsInterState ? 0m : Math.Round(netTax / 2m, 2);
            var sgst = inv.IsInterState ? 0m : Math.Round(netTax - cgst, 2);
            var igst = inv.IsInterState ? netTax : 0m;
            var supplyType = inv.IsInterState ? "INTER-STATE" : "INTRA-STATE";
            sb.AppendLine(
                $"{CsvEscape(inv.InvoiceNumber)},{localDt:yyyy-MM-dd},{CsvEscape(inv.Customer!.Name)},{CsvEscape(inv.Customer.Gstin!)},{supplyType},{taxable:F2},{cgst:F2},{sgst:F2},{igst:F2},{netTotal:F2}");
        }

        return Encoding.UTF8.GetBytes(sb.ToString());
    }

    public async Task<byte[]> ExportPurchaseItcCsvAsync(DateOnly? date, int? year, int? month, CancellationToken ct = default, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);
        var (tz, startUtc, endUtc) = await ResolveDateRangeAsync(date, year, month, fromDate, toDate, ct);

        var isDefaultBranch = effectiveBranchId.HasValue
            && await db.Branches.AsNoTracking().AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);

        var bills = await db.PurchaseBills
            .Include(b => b.Supplier)
            .Where(b => b.BillDate >= startUtc && b.BillDate < endUtc
                && (!effectiveBranchId.HasValue || b.BranchId == effectiveBranchId.Value || (isDefaultBranch && b.BranchId == null)))
            .OrderByDescending(b => b.BillDate)
            .ToListAsync(ct);

        var sb = new StringBuilder();
        sb.AppendLine("BillNumber,BillDate,SupplierName,SupplierGSTIN,TaxableSubtotal,InputTaxCreditGST,GrandTotal,PaidAmount,PendingPayable");

        foreach (var b in bills)
        {
            var localDt = TimeZoneInfo.ConvertTimeFromUtc(b.BillDate, tz);
            sb.AppendLine(
                $"{CsvEscape(b.BillNumber)},{localDt:yyyy-MM-dd},{CsvEscape(b.Supplier?.Name ?? "Supplier")},{CsvEscape(b.Supplier?.Gstin ?? "")},{b.Subtotal:F2},{b.TaxAmount:F2},{b.GrandTotal:F2},{b.PaidAmount:F2},{b.DueAmount:F2}");
        }

        return Encoding.UTF8.GetBytes(sb.ToString());
    }

    public async Task<IReadOnlyList<AuditLogDto>> GetAuditLogsAsync(CancellationToken ct = default, int? skip = null, int? take = null)
    {
        var businessId = tenantContext.RequireBusinessId();

        var logs = await db.AuditLogs
            .AsNoTracking()
            .Where(a => a.BusinessId == businessId)
            .OrderByDescending(a => a.CreatedAt)
            .ApplyPaging(skip, take ?? 150, defaultTake: 150)
            .ToListAsync(ct);

        var userIds = logs.Where(l => l.UserId.HasValue).Select(l => l.UserId!.Value).Distinct().ToList();
        var userNames = userIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await db.Users
                .AsNoTracking()
                .Where(u => userIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        return logs.Select(l => new AuditLogDto(
            l.Id,
            l.Action,
            l.EntityName,
            l.EntityId,
            l.OldValuesJson,
            l.NewValuesJson,
            l.IpAddress,
            l.UserId.HasValue ? userNames.GetValueOrDefault(l.UserId.Value, "Staff") : "System",
            l.CreatedAt)).ToList();
    }

    private static string CsvEscape(string value)
    {
        if (value.Contains(',') || value.Contains('"') || value.Contains('\n') || value.Contains('\r'))
        {
            return $"\"{value.Replace("\"", "\"\"")}\"";
        }
        return value;
    }

    public async Task<byte[]> ExportTenantBackupJsonAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        var settings = await db.BusinessSettings.AsNoTracking().FirstOrDefaultAsync(s => s.BusinessId == businessId, ct);
        var categories = await db.Categories.AsNoTracking().ToListAsync(ct);
        var products = await db.Products.AsNoTracking().ToListAsync(ct);
        var customers = await db.Customers.AsNoTracking().ToListAsync(ct);
        var invoices = await db.Invoices
            .AsNoTracking()
            .Include(i => i.Items)
            .Include(i => i.Payments)
            .ToListAsync(ct);

        var payload = new
        {
            ExportedAtUtc = DateTime.UtcNow,
            BusinessId = businessId,
            Settings = settings,
            Categories = categories.Select(c => new { c.Id, c.Name, c.Description, c.IsActive }),
            Products = products.Select(p => new { p.Id, p.CategoryId, p.Name, p.Sku, p.Unit, p.CostPrice, p.SellingPrice, p.TaxRate, p.CurrentStock, p.ReorderLevel, p.IsActive }),
            Customers = customers.Select(c => new { c.Id, c.Name, c.Phone, c.Email, c.Address, c.Gstin }),
            Invoices = invoices.Select(i => new
            {
                i.Id, i.InvoiceNumber, i.InvoiceDate, Status = i.Status.ToString(),
                i.Subtotal, i.DiscountAmount, i.TaxAmount, i.GrandTotal,
                Items = i.Items.Select(it => new { it.ProductId, it.ProductNameSnapshot, it.Quantity, it.UnitPrice, it.DiscountAmount, it.TaxAmount, it.LineTotal }),
                Payments = i.Payments.Select(pm => new { Method = pm.PaymentMethod.ToString(), pm.Amount, pm.ReferenceNumber })
            })
        };

        var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true });
        return Encoding.UTF8.GetBytes(json);
    }

    private async Task<SalesReportDto> BuildReportAsync(
        string label,
        DateTime startUtc,
        DateTime endUtc,
        TimeZoneInfo tz,
        Guid? branchId,
        CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);

        var isDefaultBranch = effectiveBranchId.HasValue
            && await db.Branches.AsNoTracking().AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);

        var invoices = await db.Invoices
            .AsNoTracking()
            .Include(i => i.Branch)
            .Include(i => i.Items)
            .Include(i => i.Payments)
            .Where(i => i.InvoiceDate >= startUtc && i.InvoiceDate < endUtc
                && (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)))
            .ToListAsync(ct);

        var paid = invoices.Where(i => i.Status != InvoiceStatus.Cancelled).ToList();
        var cancelledCount = invoices.Count(i => i.Status == InvoiceStatus.Cancelled);

        var soldProductIds = paid.SelectMany(i => i.Items).Where(it => it.ProductId.HasValue).Select(it => it.ProductId!.Value).Distinct().ToList();
        var productLookup = await db.Products
            .AsNoTracking()
            .Include(p => p.Category)
            .Where(p => soldProductIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => new { p.CostPrice, p.CategoryId, CategoryName = p.Category.Name }, ct);
        var costLookup = productLookup.ToDictionary(kv => kv.Key, kv => kv.Value.CostPrice);

        var activeItems = paid.SelectMany(i => i.Items.Select(it => new { Invoice = i, Item = it }))
            .Where(x => x.Item.Quantity > x.Item.ReturnedQuantity)
            .Select(x =>
            {
                var it = x.Item;
                var netQty = it.Quantity - it.ReturnedQuantity;
                var ratio = it.Quantity > 0m ? netQty / it.Quantity : 0m;
                var netLine = Math.Round(it.LineTotal * ratio, 2, MidpointRounding.AwayFromZero);
                var netTax = Math.Round(it.TaxAmount * ratio, 2, MidpointRounding.AwayFromZero);
                return new
                {
                    it.ProductId,
                    it.ProductNameSnapshot,
                    it.TaxRate,
                    x.Invoice.IsInterState,
                    NetQty = netQty,
                    NetLine = netLine,
                    NetTax = netTax,
                    TaxableValue = Math.Max(0m, netLine - netTax)
                };
            })
            .ToList();

        var cogs = Math.Round(
            activeItems.Sum(it => it.NetQty * (it.ProductId.HasValue ? costLookup.GetValueOrDefault(it.ProductId.Value, 0m) : 0m)),
            2,
            MidpointRounding.AwayFromZero);

        var netRevenue = Math.Round(paid.Sum(i => i.GrandTotal - i.ReturnedAmount), 2);
        var totalTax = Math.Round(activeItems.Sum(it => it.NetTax), 2);
        var estimatedProfit = Math.Round((netRevenue - totalTax) - cogs, 2, MidpointRounding.AwayFromZero);

        var paymentBreakdown = paid
            .SelectMany(i => i.Payments)
            .GroupBy(p => p.PaymentMethod.ToString())
            .Select(g => new PaymentBreakdownDto(g.Key, g.Sum(x => x.Amount), g.Count()))
            .OrderByDescending(x => x.Amount)
            .ToList();

        var topProducts = activeItems
            .GroupBy(it => new { it.ProductId, it.ProductNameSnapshot })
            .Select(g => new TopProductSalesDto(
                g.Key.ProductId,
                g.Key.ProductNameSnapshot,
                g.Sum(x => x.NetQty),
                g.Sum(x => x.NetLine)))
            .OrderByDescending(x => x.Revenue)
            .Take(10)
            .ToList();

        var dailySeries = paid
            .GroupBy(i => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(i.InvoiceDate, tz)))
            .Select(g => new DailySalesBucketDto(g.Key, g.Count(), g.Sum(x => x.GrandTotal - x.ReturnedAmount)))
            .OrderBy(x => x.Date)
            .ToList();

        var taxBreakdown = activeItems
            .GroupBy(it => it.TaxRate)
            .OrderBy(g => g.Key)
            .Select(g =>
            {
                var intraTax = Math.Round(g.Where(x => !x.IsInterState).Sum(x => x.NetTax), 2);
                var igst = Math.Round(g.Where(x => x.IsInterState).Sum(x => x.NetTax), 2);
                var cgst = Math.Round(intraTax / 2m, 2);
                var sgst = Math.Round(intraTax - cgst, 2);
                return new GstSlabBreakdownDto(
                    g.Key,
                    Math.Round(g.Sum(x => x.TaxableValue), 2),
                    Math.Round(intraTax + igst, 2),
                    cgst,
                    sgst,
                    igst);
            })
            .ToList();

        var purchaseItc = Math.Round(
            await db.PurchaseBills
                .Where(pb => pb.BillDate >= startUtc && pb.BillDate < endUtc
                    && (!effectiveBranchId.HasValue || pb.BranchId == effectiveBranchId.Value || (isDefaultBranch && pb.BranchId == null)))
                .SumAsync(pb => (decimal?)pb.TaxAmount, ct) ?? 0m,
            2);

        var expensesInPeriod = await db.Expenses
            .Where(e => e.ExpenseDate >= startUtc && e.ExpenseDate < endUtc
                && (!effectiveBranchId.HasValue || e.BranchId == effectiveBranchId.Value || (isDefaultBranch && e.BranchId == null)))
            .Select(e => new { e.Amount, e.PaymentMethod, e.Category })
            .ToListAsync(ct);

        var totalExpenses = Math.Round(expensesInPeriod.Sum(e => e.Amount), 2);
        var cashExpenses = Math.Round(expensesInPeriod.Where(e => e.PaymentMethod == PaymentMethod.Cash).Sum(e => e.Amount), 2);
        var expenseCategoryBreakdown = expensesInPeriod
            .GroupBy(e => e.Category.ToString())
            .Select(g =>
            {
                var amt = Math.Round(g.Sum(x => x.Amount), 2);
                var share = totalExpenses > 0m ? Math.Round(amt * 100m / totalExpenses, 1) : 0m;
                return new ExpenseCategoryBreakdownDto(g.Key, amt, g.Count(), share);
            })
            .OrderByDescending(x => x.Amount)
            .ToList();
        var netGstPayable = Math.Round(totalTax - purchaseItc, 2);
        var netProfitAfterExpenses = Math.Round(estimatedProfit - totalExpenses, 2);

        var staffIds = paid.Select(i => i.CreatedByUserId).Distinct().ToList();
        var staffNames = await db.Users
            .AsNoTracking()
            .Where(u => staffIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        var cashierBreakdown = paid
            .GroupBy(i => i.CreatedByUserId)
            .Select(g => new CashierBreakdownDto(
                g.Key,
                staffNames.GetValueOrDefault(g.Key, "Staff"),
                g.Count(),
                Math.Round(g.Sum(x => x.GrandTotal - x.ReturnedAmount), 2)))
            .OrderByDescending(x => x.NetRevenue)
            .ToList();

        var categoryBreakdown = activeItems
            .GroupBy(it => it.ProductId.HasValue && productLookup.TryGetValue(it.ProductId.Value, out var meta)
                ? new { meta.CategoryId, meta.CategoryName }
                : new { CategoryId = Guid.Empty, CategoryName = it.ProductId.HasValue ? "Uncategorized" : "Services & Custom" })
            .Select(g => new CategoryBreakdownDto(
                g.Key.CategoryId,
                g.Key.CategoryName,
                g.Sum(x => x.NetQty),
                Math.Round(g.Sum(x => x.NetLine), 2)))
            .OrderByDescending(x => x.Revenue)
            .ToList();

        var nowUtc = DateTime.UtcNow;
        var openDueInvoices = await db.Invoices
            .AsNoTracking()
            .Where(i => i.Status != InvoiceStatus.Cancelled && i.DueAmount > 0m
                && (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)))
            .Select(i => new { i.CustomerId, i.DueAmount, i.InvoiceDate })
            .ToListAsync(ct);

        var branches = await db.Branches.AsNoTracking().ToDictionaryAsync(b => b.Id, ct);
        var defaultBranch = branches.Values.OrderByDescending(b => b.IsDefault).FirstOrDefault();
        var branchBreakdown = paid
            .GroupBy(i => i.BranchId ?? defaultBranch?.Id)
            .Select(g =>
            {
                var b = g.Key.HasValue ? branches.GetValueOrDefault(g.Key.Value) : null;
                var pays = g.SelectMany(x => x.Payments).ToList();
                return new BranchSalesBreakdownDto(
                    g.Key,
                    b?.Name ?? "Main Store",
                    g.Count(),
                    Math.Round(g.Sum(x => x.GrandTotal - x.ReturnedAmount), 2),
                    Math.Round(g.Sum(x =>
                    {
                        var net = Math.Max(0m, x.GrandTotal - x.ReturnedAmount);
                        var ratio = x.GrandTotal > 0m ? net / x.GrandTotal : 0m;
                        return x.TaxAmount * ratio;
                    }), 2),
                    Math.Round(pays.Where(p => p.PaymentMethod == PaymentMethod.Cash).Sum(p => p.Amount), 2),
                    Math.Round(pays.Where(p => p.PaymentMethod == PaymentMethod.UPI).Sum(p => p.Amount), 2),
                    Math.Round(pays.Where(p => p.PaymentMethod == PaymentMethod.Card).Sum(p => p.Amount), 2));
            })
            .OrderByDescending(x => x.NetRevenue)
            .ToList();

        var b0To30 = Math.Round(openDueInvoices.Where(i => (nowUtc - i.InvoiceDate).TotalDays <= 30).Sum(i => i.DueAmount), 2);
        var b31To60 = Math.Round(openDueInvoices.Where(i => { var d = (nowUtc - i.InvoiceDate).TotalDays; return d > 30 && d <= 60; }).Sum(i => i.DueAmount), 2);
        var b61Plus = Math.Round(openDueInvoices.Where(i => (nowUtc - i.InvoiceDate).TotalDays > 60).Sum(i => i.DueAmount), 2);
        var ageing = new CreditAgeingSummaryDto(
            b0To30,
            b31To60,
            b61Plus,
            openDueInvoices.Where(i => i.CustomerId.HasValue).Select(i => i.CustomerId!.Value).Distinct().Count());

        return new SalesReportDto(
            label,
            paid.Count,
            cancelledCount,
            paid.Sum(i => i.Subtotal),
            paid.Sum(i => i.DiscountAmount),
            totalTax,
            netRevenue,
            cogs,
            estimatedProfit,
            paymentBreakdown,
            topProducts,
            dailySeries,
            taxBreakdown,
            purchaseItc,
            netGstPayable,
            totalExpenses,
            cashExpenses,
            netProfitAfterExpenses,
            cashierBreakdown,
            categoryBreakdown,
            ageing,
            branchBreakdown,
            expenseCategoryBreakdown);
    }
}

public interface ISuperAdminService
{
    Task<PlatformStatsDto> GetStatsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<AdminBusinessDto>> GetBusinessesAsync(CancellationToken ct = default);
    Task<AdminBusinessDetailDto> GetBusinessDetailAsync(Guid businessId, CancellationToken ct = default);
    Task<AdminBusinessDto> UpdateBusinessStatusAsync(Guid businessId, UpdateBusinessStatusRequest request, CancellationToken ct = default);
    Task<AdminBusinessDetailDto> UpdateBusinessControlsAsync(Guid businessId, UpdateAdminBusinessControlsRequest request, CancellationToken ct = default);
    Task<AdminBusinessDetailDto> UpdateBusinessSubscriptionAsync(Guid businessId, UpdateAdminBusinessSubscriptionRequest request, CancellationToken ct = default);
    Task<AdminBusinessDetailDto> UpdateBusinessSettingsAsync(Guid businessId, UpdateBusinessSettingsRequest request, CancellationToken ct = default);
    Task<AdminClientUserDto> UpdateClientUserStatusAsync(Guid businessId, Guid userId, UpdateUserStatusRequest request, CancellationToken ct = default);
    Task<AdminClientUserDto> ResetClientUserPasswordAsync(Guid businessId, Guid userId, ResetUserPasswordRequest request, CancellationToken ct = default);
    Task<AdminClientUserDto> UpdateClientUserAccessAsync(Guid businessId, Guid userId, UpdateAdminClientUserAccessRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<AdminSubscriptionDto>> GetSubscriptionsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<SubscriptionPlanDto>> GetPlansAsync(CancellationToken ct = default);
    Task<IReadOnlyList<AdminFeatureModuleDto>> GetFeatureModulesAsync(CancellationToken ct = default);
    Task<SubscriptionPlanDto> CreatePlanAsync(SaveSubscriptionPlanRequest request, CancellationToken ct = default);
    Task<SubscriptionPlanDto> UpdatePlanAsync(Guid planId, SaveSubscriptionPlanRequest request, CancellationToken ct = default);
}

public sealed class SuperAdminService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService,
    IPasswordService? passwordService = null,
    ISessionValidationCache? sessionCache = null) : ISuperAdminService
{
    private void EnsureSuperAdmin()
    {
        if (!tenantContext.IsSuperAdmin)
            throw new ForbiddenAppException("SuperAdmin privileges are required.");
    }

    public async Task<PlatformStatsDto> GetStatsAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var totalBusinesses = await db.Businesses.CountAsync(ct);
        var activeBusinesses = await db.Businesses.CountAsync(b => b.IsActive, ct);
        var activeSubs = await db.Subscriptions.IgnoreQueryFilters()
            .CountAsync(s => s.Status == SubscriptionStatus.Active || s.Status == SubscriptionStatus.Trial, ct);
        var totalUsers = await db.Users.CountAsync(ct);
        var totalInvoices = await db.Invoices.IgnoreQueryFilters().CountAsync(ct);
        var billedVolume = await db.Invoices.IgnoreQueryFilters()
            .Where(i => i.Status != InvoiceStatus.Cancelled)
            .SumAsync(i => (decimal?)i.GrandTotal, ct) ?? 0m;
        var totalEnquiries = await db.Enquiries.CountAsync(ct);
        var openEnquiries = await db.Enquiries.CountAsync(e => e.Status != EnquiryStatus.Resolved, ct);

        return new PlatformStatsDto(
            totalBusinesses,
            activeBusinesses,
            activeSubs,
            totalUsers,
            totalInvoices,
            billedVolume,
            totalEnquiries,
            openEnquiries);
    }

    public async Task<IReadOnlyList<AdminBusinessDto>> GetBusinessesAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var businesses = await db.Businesses
            .Include(b => b.Users)
            .Include(b => b.Subscriptions)
                .ThenInclude(s => s.Plan)
            .OrderByDescending(b => b.CreatedAt)
            .ToListAsync(ct);

        var invoiceStats = await db.Invoices
            .IgnoreQueryFilters()
            .GroupBy(i => i.BusinessId)
            .Select(g => new
            {
                BusinessId = g.Key,
                Count = g.Count(),
                Volume = g.Sum(i => i.Status != InvoiceStatus.Cancelled ? i.GrandTotal : 0m)
            })
            .ToDictionaryAsync(x => x.BusinessId, ct);

        var productCounts = await db.Products
            .IgnoreQueryFilters()
            .Where(p => p.IsActive)
            .GroupBy(p => p.BusinessId)
            .Select(g => new { BusinessId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.BusinessId, x => x.Count, ct);

        var branchCounts = await db.Branches
            .IgnoreQueryFilters()
            .Where(b => b.IsActive)
            .GroupBy(b => b.BusinessId)
            .Select(g => new { BusinessId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.BusinessId, x => x.Count, ct);

        return businesses.Select(b =>
        {
            var latestSub = b.Subscriptions.OrderByDescending(s => s.CreatedAt).FirstOrDefault();
            var invStat = invoiceStats.GetValueOrDefault(b.Id);
            return new AdminBusinessDto(
                b.Id,
                b.Name,
                b.OwnerName,
                b.Email,
                b.Phone,
                b.City,
                b.State,
                b.IsActive,
                latestSub?.Plan.Name,
                latestSub?.Status.ToString(),
                b.Users.Count,
                invStat?.Count ?? 0,
                b.CreatedAt,
                latestSub?.Plan.Code,
                latestSub?.EndDate,
                productCounts.GetValueOrDefault(b.Id, 0),
                branchCounts.GetValueOrDefault(b.Id, 0),
                invStat?.Volume ?? 0m,
                b.MaxUsersOverride,
                b.MaxProductsOverride,
                ParseDisabledModules(b.DisabledModulesJson)
                    .Concat(ParseDisabledModules(latestSub?.Plan.DisabledModulesJson))
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList(),
                b.AdminNotes);
        }).ToList();
    }

    public async Task<AdminBusinessDetailDto> GetBusinessDetailAsync(Guid businessId, CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var business = await db.Businesses
            .AsNoTracking()
            .Include(b => b.Settings)
            .Include(b => b.Subscriptions)
                .ThenInclude(s => s.Plan)
            .FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        var latestSub = business.Subscriptions.OrderByDescending(s => s.CreatedAt).FirstOrDefault();
        var disabled = ParseDisabledModules(business.DisabledModulesJson);
        var planDisabled = ParseDisabledModules(latestSub?.Plan.DisabledModulesJson);
        var disabledSet = disabled.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var planDisabledSet = planDisabled.ToHashSet(StringComparer.OrdinalIgnoreCase);

        var modules = RolePermissionCatalog.ClientFeatureOptions
            .Select(m => new AdminFeatureModuleDto(
                m.Key,
                m.Label,
                m.Description,
                !disabledSet.Contains(m.Key),
                planDisabledSet.Contains(m.Key)))
            .ToList();

        var users = await db.Users
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(u => u.BusinessId == businessId)
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .Include(u => u.AssignedBranch)
            .OrderBy(u => u.CreatedAt)
            .ToListAsync(ct);

        var branches = await db.Branches
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(b => b.BusinessId == businessId)
            .OrderByDescending(b => b.IsDefault)
            .ThenBy(b => b.Name)
            .ToListAsync(ct);

        var activeProducts = await db.Products.IgnoreQueryFilters().CountAsync(p => p.BusinessId == businessId && p.IsActive, ct);
        var totalInvoices = await db.Invoices.IgnoreQueryFilters().CountAsync(i => i.BusinessId == businessId, ct);
        var billedVolume = await db.Invoices.IgnoreQueryFilters()
            .Where(i => i.BusinessId == businessId && i.Status != InvoiceStatus.Cancelled)
            .SumAsync(i => (decimal?)i.GrandTotal, ct) ?? 0m;

        var activeUsers = users.Count(u => u.IsActive);
        var activeBranches = branches.Count(b => b.IsActive);
        var planMaxUsers = latestSub?.Plan.MaxUsers ?? 1;
        var planMaxProducts = latestSub?.Plan.MaxProducts ?? 250;

        var usage = new AdminClientUsageDto(
            activeUsers,
            users.Count,
            business.MaxUsersOverride ?? planMaxUsers,
            activeProducts,
            business.MaxProductsOverride ?? planMaxProducts,
            activeBranches,
            totalInvoices,
            billedVolume);

        AdminClientSubscriptionDetailDto? subDto = latestSub is null
            ? null
            : new AdminClientSubscriptionDetailDto(
                latestSub.Id,
                latestSub.Plan.Code,
                latestSub.Plan.Name,
                latestSub.Plan.MonthlyPrice,
                latestSub.Status.ToString(),
                latestSub.StartDate,
                latestSub.EndDate,
                latestSub.AutoRenew,
                latestSub.Plan.MaxUsers,
                latestSub.Plan.MaxProducts);

        var s = business.Settings;
        var settingsDto = s is null
            ? null
            : new BusinessSettingsDto(
                s.BusinessId,
                s.BusinessDisplayName,
                s.Address,
                s.Phone,
                s.Email,
                s.LogoUrl,
                s.IsGstRegistered,
                s.IsTaxInclusive,
                s.Gstin,
                s.TaxLabel,
                s.DefaultTaxRate,
                s.InvoicePrefix,
                s.NextInvoiceSequence,
                s.InvoiceFooterNote,
                s.CurrencyCode,
                s.TimeZoneId,
                business.City,
                business.State,
                s.UpiId,
                s.EnableLoyaltyPoints,
                s.LoyaltyEarnPer100,
                s.LoyaltyPointValue,
                s.MaxCashierDiscountPercent,
                s.ManagerOverridePin,
                s.AutoDueRemindersEnabled);

        return new AdminBusinessDetailDto(
            business.Id,
            business.Name,
            business.OwnerName,
            business.Email,
            business.Phone,
            business.City,
            business.State,
            business.IsActive,
            business.CreatedAt,
            business.MaxUsersOverride,
            business.MaxProductsOverride,
            business.AdminNotes,
            disabled,
            modules,
            usage,
            subDto,
            settingsDto,
            users.Select(u => MapAdminClientUser(u, u.AssignedBranch?.Name)).ToList(),
            branches.Select(b => new AdminClientBranchDto(b.Id, b.Name, b.Code, b.Address, b.Phone, b.IsDefault, b.IsActive)).ToList());
    }

    public async Task<AdminBusinessDto> UpdateBusinessStatusAsync(Guid businessId, UpdateBusinessStatusRequest request, CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var business = await db.Businesses
            .Include(b => b.Users)
            .Include(b => b.Subscriptions)
                .ThenInclude(s => s.Plan)
            .FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        business.IsActive = request.IsActive;
        await db.SaveChangesAsync(ct);

        await InvalidateBusinessSessionsAsync(business.Id, revokeTokens: !request.IsActive, ct);
        await auditService.LogAsync("BusinessStatusUpdated", nameof(Business), business.Id.ToString(),
            null, new { business.Name, business.IsActive }, business.Id, ct);

        var latestSub = business.Subscriptions.OrderByDescending(s => s.CreatedAt).FirstOrDefault();
        var invoiceCount = await db.Invoices.IgnoreQueryFilters().CountAsync(i => i.BusinessId == business.Id, ct);
        var billedVolume = await db.Invoices.IgnoreQueryFilters()
            .Where(i => i.BusinessId == business.Id && i.Status != InvoiceStatus.Cancelled)
            .SumAsync(i => (decimal?)i.GrandTotal, ct) ?? 0m;
        var productCount = await db.Products.IgnoreQueryFilters().CountAsync(p => p.BusinessId == business.Id && p.IsActive, ct);
        var branchCount = await db.Branches.IgnoreQueryFilters().CountAsync(b => b.BusinessId == business.Id && b.IsActive, ct);

        return new AdminBusinessDto(
            business.Id,
            business.Name,
            business.OwnerName,
            business.Email,
            business.Phone,
            business.City,
            business.State,
            business.IsActive,
            latestSub?.Plan.Name,
            latestSub?.Status.ToString(),
            business.Users.Count,
            invoiceCount,
            business.CreatedAt,
            latestSub?.Plan.Code,
            latestSub?.EndDate,
            productCount,
            branchCount,
            billedVolume,
            business.MaxUsersOverride,
            business.MaxProductsOverride,
            ParseDisabledModules(business.DisabledModulesJson),
            business.AdminNotes);
    }

    public async Task<AdminBusinessDetailDto> UpdateBusinessControlsAsync(
        Guid businessId,
        UpdateAdminBusinessControlsRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        if (await db.Businesses.AnyAsync(b => b.Id != businessId && b.Email == normalizedEmail, ct))
            throw new ConflictException($"Another business already uses email '{normalizedEmail}'.");

        var validKeys = RolePermissionCatalog.ClientFeatureOptions
            .Select(m => m.Key)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var disabledList = (request.DisabledModules ?? [])
            .Where(k => !string.IsNullOrWhiteSpace(k) && validKeys.Contains(k.Trim()))
            .Select(k => k.Trim().ToLowerInvariant())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var wasActive = business.IsActive;
        business.Name = request.Name.Trim();
        business.OwnerName = request.OwnerName.Trim();
        business.Email = normalizedEmail;
        business.Phone = request.Phone.Trim();
        business.City = request.City.Trim();
        business.State = request.State.Trim();
        business.IsActive = request.IsActive;
        business.MaxUsersOverride = request.MaxUsersOverride;
        business.MaxProductsOverride = request.MaxProductsOverride;
        business.DisabledModulesJson = JsonSerializer.Serialize(disabledList);
        business.AdminNotes = string.IsNullOrWhiteSpace(request.AdminNotes) ? null : request.AdminNotes.Trim();

        await db.SaveChangesAsync(ct);
        await InvalidateBusinessSessionsAsync(businessId, revokeTokens: wasActive && !request.IsActive, ct);

        await auditService.LogAsync("AdminBusinessControlsUpdated", nameof(Business), business.Id.ToString(),
            null,
            new { business.Name, business.IsActive, business.MaxUsersOverride, business.MaxProductsOverride, DisabledModules = disabledList },
            businessId,
            ct);

        return await GetBusinessDetailAsync(businessId, ct);
    }

    public async Task<AdminBusinessDetailDto> UpdateBusinessSubscriptionAsync(
        Guid businessId,
        UpdateAdminBusinessSubscriptionRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        if (request.EndDate < request.StartDate)
            throw new DomainException("Subscription end date must be on or after start date.");

        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        var planCode = request.PlanCode.Trim().ToUpperInvariant();
        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Code == planCode, ct)
            ?? throw new NotFoundException($"Subscription plan '{planCode}' not found.");

        var sub = await db.Subscriptions
            .IgnoreQueryFilters()
            .Where(s => s.BusinessId == business.Id)
            .OrderByDescending(s => s.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (sub is null)
        {
            sub = new Subscription
            {
                BusinessId = business.Id,
                PlanId = plan.Id,
                Status = request.Status,
                StartDate = request.StartDate.ToUniversalTime(),
                EndDate = request.EndDate.ToUniversalTime(),
                AmountPaid = plan.MonthlyPrice,
                AutoRenew = request.AutoRenew
            };
            db.Subscriptions.Add(sub);
        }
        else
        {
            sub.PlanId = plan.Id;
            sub.Status = request.Status;
            sub.StartDate = request.StartDate.ToUniversalTime();
            sub.EndDate = request.EndDate.ToUniversalTime();
            sub.AutoRenew = request.AutoRenew;
        }

        await db.SaveChangesAsync(ct);
        await InvalidateBusinessSessionsAsync(businessId, revokeTokens: false, ct);
        await auditService.LogAsync("AdminBusinessSubscriptionUpdated", nameof(Subscription), sub.Id.ToString(),
            null, new { plan.Code, request.Status, sub.StartDate, sub.EndDate, sub.AutoRenew }, businessId, ct);

        return await GetBusinessDetailAsync(businessId, ct);
    }

    public async Task<AdminBusinessDetailDto> UpdateBusinessSettingsAsync(
        Guid businessId,
        UpdateBusinessSettingsRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        if (request.IsGstRegistered && string.IsNullOrWhiteSpace(request.Gstin))
            throw new DomainException("GSTIN is required when GST registration is enabled.");

        var settings = await db.BusinessSettings
            .IgnoreQueryFilters()
            .Include(s => s.Business)
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");

        settings.BusinessDisplayName = request.BusinessDisplayName.Trim();
        settings.Address = request.Address.Trim();
        settings.Phone = request.Phone.Trim();
        settings.Email = request.Email.Trim().ToLowerInvariant();
        settings.LogoUrl = string.IsNullOrWhiteSpace(request.LogoUrl) ? null : request.LogoUrl.Trim();
        settings.IsGstRegistered = request.IsGstRegistered;
        settings.IsTaxInclusive = request.IsTaxInclusive;
        settings.Gstin = request.IsGstRegistered ? request.Gstin?.Trim().ToUpperInvariant() : null;
        settings.TaxLabel = request.TaxLabel.Trim();
        settings.DefaultTaxRate = request.DefaultTaxRate;
        settings.InvoicePrefix = request.InvoicePrefix.Trim().ToUpperInvariant();
        settings.InvoiceFooterNote = request.InvoiceFooterNote?.Trim() ?? string.Empty;
        settings.TimeZoneId = string.IsNullOrWhiteSpace(request.TimeZoneId) ? "Asia/Kolkata" : request.TimeZoneId.Trim();
        settings.UpiId = string.IsNullOrWhiteSpace(request.UpiId) ? null : request.UpiId.Trim();
        settings.EnableLoyaltyPoints = request.EnableLoyaltyPoints;
        settings.LoyaltyEarnPer100 = request.LoyaltyEarnPer100;
        settings.LoyaltyPointValue = request.LoyaltyPointValue;
        settings.MaxCashierDiscountPercent = request.MaxCashierDiscountPercent;
        settings.ManagerOverridePin = string.IsNullOrWhiteSpace(request.ManagerOverridePin) ? null : request.ManagerOverridePin.Trim();
        settings.AutoDueRemindersEnabled = request.AutoDueRemindersEnabled;

        settings.Business.Name = settings.BusinessDisplayName;
        settings.Business.City = request.City.Trim();
        settings.Business.State = request.State.Trim();
        settings.Business.Phone = settings.Phone;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("AdminBusinessSettingsUpdated", nameof(BusinessSettings), settings.Id.ToString(),
            null, new { settings.BusinessDisplayName, settings.IsGstRegistered, settings.Gstin, settings.TimeZoneId }, businessId, ct);

        return await GetBusinessDetailAsync(businessId, ct);
    }

    public async Task<AdminClientUserDto> UpdateClientUserStatusAsync(
        Guid businessId,
        Guid userId,
        UpdateUserStatusRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .Include(u => u.AssignedBranch)
            .FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User account not found in this business.");

        user.IsActive = request.IsActive;
        user.TokenVersion += 1;
        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("AdminClientUserStatusUpdated", nameof(User), user.Id.ToString(),
            null, new { user.Email, user.IsActive }, businessId, ct);

        return MapAdminClientUser(user, user.AssignedBranch?.Name);
    }

    public async Task<AdminClientUserDto> ResetClientUserPasswordAsync(
        Guid businessId,
        Guid userId,
        ResetUserPasswordRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        if (passwordService is null)
            throw new DomainException("Password hashing service unavailable.");

        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .Include(u => u.AssignedBranch)
            .FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User account not found in this business.");

        user.PasswordHash = passwordService.HashPassword(user, request.NewPassword);
        user.PasswordResetTokenHash = null;
        user.PasswordResetExpiresAt = null;
        user.TokenVersion += 1;
        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("AdminClientUserPasswordReset", nameof(User), user.Id.ToString(),
            null, new { user.Email }, businessId, ct);

        return MapAdminClientUser(user, user.AssignedBranch?.Name);
    }

    public async Task<AdminClientUserDto> UpdateClientUserAccessAsync(
        Guid businessId,
        Guid userId,
        UpdateAdminClientUserAccessRequest request,
        CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        var user = await db.Users
            .IgnoreQueryFilters()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == businessId, ct)
            ?? throw new NotFoundException("User account not found in this business.");

        var requestedRole = request.Role.Trim();
        var role = await db.Roles
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(r =>
                (r.BusinessId == null || r.BusinessId == businessId) &&
                r.Name.ToLower() == requestedRole.ToLower() &&
                r.Name != RoleNames.SuperAdmin, ct)
            ?? throw new DomainException($"Role '{requestedRole}' is invalid or cannot be assigned.");

        string? branchName = null;
        if (request.AssignedBranchId.HasValue)
        {
            branchName = await db.Branches
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(b => b.Id == request.AssignedBranchId.Value && b.BusinessId == businessId && b.IsActive)
                .Select(b => b.Name)
                .FirstOrDefaultAsync(ct)
                ?? throw new NotFoundException("Assigned store branch not found in this business.");
        }

        foreach (var existing in user.UserRoles.ToList())
        {
            db.UserRoles.Remove(existing);
        }
        db.UserRoles.Add(new UserRole { UserId = user.Id, RoleId = role.Id });

        user.AssignedBranchId = request.AssignedBranchId;
        if (request.EmailVerified.HasValue)
        {
            user.EmailVerified = request.EmailVerified.Value;
        }
        if (!string.IsNullOrWhiteSpace(request.CounterPin) && passwordService is not null)
        {
            user.CounterPinHash = passwordService.HashPassword(user, request.CounterPin.Trim());
        }
        user.TokenVersion += 1;

        await db.SaveChangesAsync(ct);
        sessionCache?.Invalidate(user.Id);

        await auditService.LogAsync("AdminClientUserAccessUpdated", nameof(User), user.Id.ToString(),
            null, new { user.Email, Role = role.Name, user.AssignedBranchId, user.EmailVerified }, businessId, ct);

        return new AdminClientUserDto(
            user.Id,
            user.FullName,
            user.Email,
            user.Phone,
            role.Name,
            user.IsActive,
            user.EmailVerified,
            user.LastLoginAt,
            user.CreatedAt,
            user.AssignedBranchId,
            branchName);
    }

    private async Task InvalidateBusinessSessionsAsync(Guid businessId, bool revokeTokens, CancellationToken ct)
    {
        var users = await db.Users.IgnoreQueryFilters()
            .Where(u => u.BusinessId == businessId)
            .ToListAsync(ct);

        if (revokeTokens)
        {
            foreach (var u in users)
            {
                u.TokenVersion += 1;
                await AuthService.RevokeAllRefreshTokensAsync(db, u.Id, ct);
            }
            await db.SaveChangesAsync(ct);
        }

        if (sessionCache is not null)
        {
            foreach (var u in users) sessionCache.Invalidate(u.Id);
        }
    }

    private static AdminClientUserDto MapAdminClientUser(User u, string? assignedBranchName) => new(
        u.Id,
        u.FullName,
        u.Email,
        u.Phone,
        u.UserRoles.Select(ur => ur.Role.Name).FirstOrDefault() ?? RoleNames.Cashier,
        u.IsActive,
        u.EmailVerified,
        u.LastLoginAt,
        u.CreatedAt,
        u.AssignedBranchId,
        assignedBranchName);

    private static IReadOnlyList<string> ParseDisabledModules(string? json) =>
        RolePermissionService.ParseModuleKeys(json);

    private static IReadOnlyList<string> SanitizeModuleKeys(IReadOnlyList<string>? keys)
    {
        if (keys is null || keys.Count == 0) return [];
        var validKeys = RolePermissionCatalog.ClientFeatureOptions
            .Select(m => m.Key)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        return keys
            .Where(k => !string.IsNullOrWhiteSpace(k) && validKeys.Contains(k.Trim()))
            .Select(k => k.Trim().ToLowerInvariant())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private async Task InvalidatePlanSessionsAsync(Guid planId, CancellationToken ct)
    {
        if (sessionCache is null) return;
        var bizIds = await db.Subscriptions
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(s => s.PlanId == planId)
            .Select(s => s.BusinessId)
            .Distinct()
            .ToListAsync(ct);

        if (bizIds.Count == 0) return;
        var userIds = await db.Users
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(u => u.BusinessId.HasValue && bizIds.Contains(u.BusinessId.Value))
            .Select(u => u.Id)
            .ToListAsync(ct);

        foreach (var uid in userIds) sessionCache.Invalidate(uid);
    }

    public async Task<IReadOnlyList<AdminSubscriptionDto>> GetSubscriptionsAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();

        return await db.Subscriptions
            .IgnoreQueryFilters()
            .Include(s => s.Business)
            .Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt)
            .Select(s => new AdminSubscriptionDto(
                s.Id,
                s.BusinessId,
                s.Business.Name,
                s.Plan.Name,
                s.Plan.Code,
                s.Plan.MonthlyPrice,
                s.Status.ToString(),
                s.StartDate,
                s.EndDate,
                s.AutoRenew))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<SubscriptionPlanDto>> GetPlansAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var plans = await db.SubscriptionPlans.OrderBy(p => p.MonthlyPrice).ToListAsync(ct);
        return plans.Select(TenantSubscriptionService.MapPlan).ToList();
    }

    public Task<IReadOnlyList<AdminFeatureModuleDto>> GetFeatureModulesAsync(CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        IReadOnlyList<AdminFeatureModuleDto> modules = RolePermissionCatalog.ClientFeatureOptions
            .Select(m => new AdminFeatureModuleDto(m.Key, m.Label, m.Description, true))
            .ToList();
        return Task.FromResult(modules);
    }

    public async Task<SubscriptionPlanDto> CreatePlanAsync(SaveSubscriptionPlanRequest request, CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.SubscriptionPlans.AnyAsync(p => p.Code == code, ct))
            throw new ConflictException($"Plan code '{code}' already exists.");

        var disabledModules = SanitizeModuleKeys(request.DisabledModules);
        var plan = new SubscriptionPlan
        {
            Code = code,
            Name = request.Name.Trim(),
            MonthlyPrice = request.MonthlyPrice,
            MaxUsers = request.MaxUsers,
            MaxProducts = request.MaxProducts,
            FeaturesJson = JsonSerializer.Serialize(request.Features),
            DisabledModulesJson = JsonSerializer.Serialize(disabledModules),
            IsActive = request.IsActive
        };

        db.SubscriptionPlans.Add(plan);
        await db.SaveChangesAsync(ct);
        return TenantSubscriptionService.MapPlan(plan);
    }

    public async Task<SubscriptionPlanDto> UpdatePlanAsync(Guid planId, SaveSubscriptionPlanRequest request, CancellationToken ct = default)
    {
        EnsureSuperAdmin();
        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Id == planId, ct)
            ?? throw new NotFoundException("Subscription plan not found.");

        var disabledModules = SanitizeModuleKeys(request.DisabledModules);
        plan.Name = request.Name.Trim();
        plan.MonthlyPrice = request.MonthlyPrice;
        plan.MaxUsers = request.MaxUsers;
        plan.MaxProducts = request.MaxProducts;
        plan.FeaturesJson = JsonSerializer.Serialize(request.Features);
        plan.DisabledModulesJson = JsonSerializer.Serialize(disabledModules);
        plan.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);
        await InvalidatePlanSessionsAsync(plan.Id, ct);
        await auditService.LogAsync("SubscriptionPlanUpdated", nameof(SubscriptionPlan), plan.Id.ToString(),
            null, new { plan.Code, plan.MonthlyPrice, plan.MaxUsers, plan.MaxProducts, plan.IsActive, DisabledModules = disabledModules }, null, ct);

        return TenantSubscriptionService.MapPlan(plan);
    }
}

