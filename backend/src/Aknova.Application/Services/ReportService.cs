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
            .AsNoTracking()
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
            var custName = CsvHelper.Escape(inv.Customer?.Name ?? "Walk-in Customer");
            var phone = CsvHelper.Escape(inv.Customer?.Phone ?? "");
            var methods = CsvHelper.Escape(string.Join(" / ", inv.Payments.Select(p => p.PaymentMethod.ToString()).Distinct()));
            sb.AppendLine(
                $"{CsvHelper.Escape(inv.InvoiceNumber)},{localDt:yyyy-MM-dd HH:mm:ss},{inv.Status},{custName},{phone},{methods},{inv.Subtotal:F2},{inv.DiscountAmount:F2},{inv.TaxAmount:F2},{inv.GrandTotal:F2},{inv.ReturnedAmount:F2},{inv.PaidAmount:F2},{inv.DueAmount:F2}");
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
            .AsNoTracking()
            .Include(i => i.Items)
            .Where(i => i.Status != InvoiceStatus.Cancelled && i.InvoiceDate >= startUtc && i.InvoiceDate < endUtc
                && (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)))
            .ToListAsync(ct);

        var rows = activeInvoices
            .SelectMany(i => i.Items.Select(it => new { i.IsInterState, Item = it }))
            .Where(x => x.Item.Quantity > x.Item.ReturnedQuantity)
            .Select(x =>
            {
                var it = x.Item;
                var netQty = it.Quantity - it.ReturnedQuantity;
                var ratio = it.Quantity > 0m ? netQty / it.Quantity : 0m;
                var netTotal = Math.Round(it.LineTotal * ratio, 2);
                var netTax = Math.Round(it.TaxAmount * ratio, 2);
                var taxable = Math.Max(0m, netTotal - netTax);
                return new
                {
                    Hsn = string.IsNullOrWhiteSpace(it.HsnSacSnapshot) ? "UNSPECIFIED" : it.HsnSacSnapshot.Trim(),
                    it.TaxRate,
                    x.IsInterState,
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
        sb.AppendLine("HSN_SAC,TaxRatePercent,NetQuantity,TaxableValue,CGST,SGST,TotalGST,TotalValue,IGST");

        foreach (var g in rows)
        {
            var intraTax = Math.Round(g.Where(x => !x.IsInterState).Sum(x => x.TaxAmount), 2);
            var igst = Math.Round(g.Where(x => x.IsInterState).Sum(x => x.TaxAmount), 2);
            var cgst = Math.Round(intraTax / 2m, 2);
            var sgst = Math.Round(intraTax - cgst, 2);
            var totalTax = Math.Round(intraTax + igst, 2);
            sb.AppendLine(
                $"{CsvHelper.Escape(g.Key.Hsn)},{g.Key.TaxRate:F2},{g.Sum(x => x.NetQty):0.###},{g.Sum(x => x.TaxableValue):F2},{cgst:F2},{sgst:F2},{totalTax:F2},{g.Sum(x => x.InvoiceValue):F2},{igst:F2}");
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
            .AsNoTracking()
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
                $"{CsvHelper.Escape(inv.InvoiceNumber)},{localDt:yyyy-MM-dd},{CsvHelper.Escape(inv.Customer!.Name)},{CsvHelper.Escape(inv.Customer.Gstin!)},{supplyType},{taxable:F2},{cgst:F2},{sgst:F2},{igst:F2},{netTotal:F2}");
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
            .AsNoTracking()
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
                $"{CsvHelper.Escape(b.BillNumber)},{localDt:yyyy-MM-dd},{CsvHelper.Escape(b.Supplier?.Name ?? "Supplier")},{CsvHelper.Escape(b.Supplier?.Gstin ?? "")},{b.Subtotal:F2},{b.TaxAmount:F2},{b.GrandTotal:F2},{b.PaidAmount:F2},{b.DueAmount:F2}");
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
                .Where(u => u.BusinessId == businessId && userIds.Contains(u.Id))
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
            Settings = settings is null ? null : new
            {
                settings.BusinessDisplayName,
                settings.Address,
                settings.Phone,
                settings.Email,
                settings.LogoUrl,
                settings.IsGstRegistered,
                settings.IsTaxInclusive,
                settings.Gstin,
                settings.TaxLabel,
                settings.DefaultTaxRate,
                settings.InvoicePrefix,
                settings.NextInvoiceSequence,
                settings.InvoiceFooterNote,
                settings.CurrencyCode,
                settings.TimeZoneId,
                settings.UpiId,
                settings.EnableLoyaltyPoints,
                settings.LoyaltyEarnPer100,
                settings.LoyaltyPointValue,
                settings.MaxCashierDiscountPercent,
                HasManagerOverridePin = !string.IsNullOrWhiteSpace(settings.ManagerOverridePin),
                settings.AutoDueRemindersEnabled,
                settings.EnableAutoRoundOff,
                settings.MonthlySalesTarget
            },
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
            .Where(u => u.BusinessId == businessId && staffIds.Contains(u.Id))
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

