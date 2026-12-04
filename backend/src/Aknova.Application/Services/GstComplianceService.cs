using System.Security;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;
using Aknova.Application.Common;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IGstComplianceService
{
    Task<byte[]> ExportGstr1JsonAsync(DateOnly? date, int? year, int? month, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null, CancellationToken ct = default);
    Task<byte[]> ExportTallyXmlAsync(DateOnly? date, int? year, int? month, DateOnly? fromDate = null, DateOnly? toDate = null, Guid? branchId = null, CancellationToken ct = default);
}

/// <summary>
/// Generates Indian GST portal GSTR-1 JSON filings and Tally Prime XML sales voucher imports for CA handoff.
/// </summary>
public sealed class GstComplianceService(IAppDbContext db, ITenantContext tenantContext) : IGstComplianceService
{
    private sealed record ResolvedPeriodData(
        BusinessSettings Settings,
        TimeZoneInfo Tz,
        DateTime StartUtc,
        List<Invoice> Invoices,
        Dictionary<Guid, string> ProductUnits);

    private async Task<ResolvedPeriodData> ResolvePeriodDataAsync(
        DateOnly? date,
        int? year,
        int? month,
        DateOnly? fromDate,
        DateOnly? toDate,
        Guid? branchId,
        CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);

        var settings = await db.BusinessSettings
            .AsNoTracking()
            .Include(s => s.Business)
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");

        var tz = TimeZoneHelper.Resolve(settings.TimeZoneId);
        DateTime startUtc, endUtc;
        if (fromDate.HasValue && toDate.HasValue)
        {
            if (toDate.Value < fromDate.Value) throw new DomainException("End date must be on or after start date.");
            if (toDate.Value.DayNumber - fromDate.Value.DayNumber > 366) throw new DomainException("Custom range cannot exceed 366 days.");
            (startUtc, _) = TimeZoneHelper.GetLocalDayRangeUtc(fromDate.Value, tz);
            (_, endUtc) = TimeZoneHelper.GetLocalDayRangeUtc(toDate.Value, tz);
        }
        else if (date.HasValue)
        {
            (startUtc, endUtc) = TimeZoneHelper.GetLocalDayRangeUtc(date.Value, tz);
        }
        else
        {
            var localToday = TimeZoneHelper.GetLocalToday(tz);
            (startUtc, endUtc) = TimeZoneHelper.GetLocalMonthRangeUtc(year ?? localToday.Year, month ?? localToday.Month, tz);
        }

        var isDefaultBranch = effectiveBranchId.HasValue
            && await db.Branches.AsNoTracking().AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);

        var invoices = await db.Invoices
            .AsNoTracking()
            .Include(i => i.Customer)
            .Include(i => i.Items)
            .Include(i => i.Payments)
            .Where(i => i.InvoiceDate >= startUtc && i.InvoiceDate < endUtc
                && (!effectiveBranchId.HasValue || i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null)))
            .OrderBy(i => i.InvoiceDate)
            .ToListAsync(ct);

        var prodIds = invoices.SelectMany(i => i.Items).Where(x => x.ProductId.HasValue).Select(x => x.ProductId!.Value).Distinct().ToList();
        var units = await db.Products.AsNoTracking()
            .Where(p => prodIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => p.Unit, ct);

        return new ResolvedPeriodData(settings, tz, startUtc, invoices, units);
    }

    private static (decimal Taxable, decimal Tax, decimal Cgst, decimal Sgst, decimal Igst) SplitNetTax(Invoice inv)
    {
        var netTotal = Math.Max(0m, inv.GrandTotal - inv.ReturnedAmount);
        var ratio = inv.GrandTotal > 0m ? netTotal / inv.GrandTotal : 0m;
        var netTax = Math.Round(inv.TaxAmount * ratio, 2, MidpointRounding.AwayFromZero);
        var taxable = Math.Max(0m, Math.Round(netTotal - netTax, 2, MidpointRounding.AwayFromZero));
        var cgst = inv.IsInterState ? 0m : Math.Round(netTax / 2m, 2, MidpointRounding.AwayFromZero);
        var sgst = inv.IsInterState ? 0m : Math.Round(netTax - cgst, 2, MidpointRounding.AwayFromZero);
        var igst = inv.IsInterState ? netTax : 0m;
        return (taxable, netTax, cgst, sgst, igst);
    }

    private static string StatePos(string? gstin) =>
        !string.IsNullOrWhiteSpace(gstin) && gstin.Trim().Length >= 2 ? gstin.Trim()[..2] : "33";

    public async Task<byte[]> ExportGstr1JsonAsync(
        DateOnly? date,
        int? year,
        int? month,
        DateOnly? fromDate = null,
        DateOnly? toDate = null,
        Guid? branchId = null,
        CancellationToken ct = default)
    {
        var resolved = await ResolvePeriodDataAsync(date, year, month, fromDate, toDate, branchId, ct);
        var localStart = TimeZoneInfo.ConvertTimeFromUtc(resolved.StartUtc, resolved.Tz);
        var fp = $"{localStart:MMyyyy}";
        var sellerGstin = resolved.Settings.Gstin?.Trim().ToUpperInvariant() ?? "";
        var sellerPos = StatePos(sellerGstin);

        var active = resolved.Invoices.Where(i => i.Status != InvoiceStatus.Cancelled).ToList();
        var cancelledCount = resolved.Invoices.Count(i => i.Status == InvoiceStatus.Cancelled);

        // 1. B2B Invoices (Registered Buyers with GSTIN)
        var b2b = active
            .Where(i => !string.IsNullOrWhiteSpace(i.Customer?.Gstin))
            .GroupBy(i => i.Customer!.Gstin!.Trim().ToUpperInvariant())
            .Select(grp => new
            {
                ctin = grp.Key,
                inv = grp.Select(i =>
                {
                    var localDt = TimeZoneInfo.ConvertTimeFromUtc(i.InvoiceDate, resolved.Tz);
                    var (txval, _, camt, samt, iamt) = SplitNetTax(i);
                    var val = Math.Round(txval + camt + samt + iamt, 2);
                    var rateGroups = i.Items
                        .Where(x => x.Quantity > x.ReturnedQuantity)
                        .GroupBy(x => x.TaxRate)
                        .Select((rg, idx) =>
                        {
                            var lineNetTax = rg.Sum(x =>
                            {
                                var r = x.Quantity > 0m ? (x.Quantity - x.ReturnedQuantity) / x.Quantity : 0m;
                                return Math.Round(x.TaxAmount * r, 2);
                            });
                            var lineNetTot = rg.Sum(x =>
                            {
                                var r = x.Quantity > 0m ? (x.Quantity - x.ReturnedQuantity) / x.Quantity : 0m;
                                return Math.Round(x.LineTotal * r, 2);
                            });
                            var lTx = Math.Max(0m, Math.Round(lineNetTot - lineNetTax, 2));
                            var lc = i.IsInterState ? 0m : Math.Round(lineNetTax / 2m, 2);
                            var ls = i.IsInterState ? 0m : Math.Round(lineNetTax - lc, 2);
                            var li = i.IsInterState ? lineNetTax : 0m;
                            return new
                            {
                                num = (int)(rg.Key * 100) + idx + 1,
                                itm_det = new { txval = lTx, rt = rg.Key, camt = lc, samt = ls, iamt = li }
                            };
                        })
                        .ToList();

                    return new
                    {
                        inum = i.InvoiceNumber,
                        idt = localDt.ToString("dd-MM-yyyy"),
                        val,
                        pos = StatePos(grp.Key),
                        rchrg = "N",
                        inv_typ = "R",
                        irn = i.Irn,
                        itms = rateGroups
                    };
                }).ToList()
            })
            .ToList();

        // 2. B2CS (Unregistered B2C Summary by Supply Type & Rate)
        var b2cs = active
            .Where(i => string.IsNullOrWhiteSpace(i.Customer?.Gstin))
            .SelectMany(i => i.Items
                .Where(x => x.Quantity > x.ReturnedQuantity)
                .Select(x =>
                {
                    var r = x.Quantity > 0m ? (x.Quantity - x.ReturnedQuantity) / x.Quantity : 0m;
                    var netTax = Math.Round(x.TaxAmount * r, 2);
                    var netTot = Math.Round(x.LineTotal * r, 2);
                    return new
                    {
                        i.IsInterState,
                        x.TaxRate,
                        Txval = Math.Max(0m, Math.Round(netTot - netTax, 2)),
                        Tax = netTax
                    };
                }))
            .GroupBy(x => new { x.IsInterState, x.TaxRate })
            .Select(g =>
            {
                var tax = Math.Round(g.Sum(x => x.Tax), 2);
                var cgst = g.Key.IsInterState ? 0m : Math.Round(tax / 2m, 2);
                var sgst = g.Key.IsInterState ? 0m : Math.Round(tax - cgst, 2);
                var igst = g.Key.IsInterState ? tax : 0m;
                return new
                {
                    sply_ty = g.Key.IsInterState ? "INTER" : "INTRA",
                    pos = sellerPos,
                    typ = "OE",
                    rt = g.Key.TaxRate,
                    txval = Math.Round(g.Sum(x => x.Txval), 2),
                    camt = cgst,
                    samt = sgst,
                    iamt = igst
                };
            })
            .ToList();

        // 3. CDNR (Credit Notes for B2B Returns)
        var cdnr = resolved.Invoices
            .Where(i => !string.IsNullOrWhiteSpace(i.Customer?.Gstin) && i.ReturnedAmount > 0m)
            .GroupBy(i => i.Customer!.Gstin!.Trim().ToUpperInvariant())
            .Select(grp => new
            {
                ctin = grp.Key,
                nt = grp.Select(i =>
                {
                    var localDt = TimeZoneInfo.ConvertTimeFromUtc(i.InvoiceDate, resolved.Tz);
                    var retRatio = i.GrandTotal > 0m ? i.ReturnedAmount / i.GrandTotal : 0m;
                    var retTax = Math.Round(i.TaxAmount * retRatio, 2);
                    var retTx = Math.Max(0m, Math.Round(i.ReturnedAmount - retTax, 2));
                    var cgst = i.IsInterState ? 0m : Math.Round(retTax / 2m, 2);
                    var sgst = i.IsInterState ? 0m : Math.Round(retTax - cgst, 2);
                    var igst = i.IsInterState ? retTax : 0m;
                    return new
                    {
                        nt_num = $"CN-{i.InvoiceNumber}",
                        nt_dt = localDt.ToString("dd-MM-yyyy"),
                        ntty = "C",
                        val = Math.Round(i.ReturnedAmount, 2),
                        pos = StatePos(grp.Key),
                        txval = retTx,
                        camt = cgst,
                        samt = sgst,
                        iamt = igst
                    };
                }).ToList()
            })
            .ToList();

        // 4. HSN Summary
        var hsnRows = active
            .SelectMany(i => i.Items
                .Where(x => x.Quantity > x.ReturnedQuantity)
                .Select(x =>
                {
                    var netQty = x.Quantity - x.ReturnedQuantity;
                    var r = x.Quantity > 0m ? netQty / x.Quantity : 0m;
                    var netTax = Math.Round(x.TaxAmount * r, 2);
                    var netTot = Math.Round(x.LineTotal * r, 2);
                    var txval = Math.Max(0m, Math.Round(netTot - netTax, 2));
                    return new
                    {
                        Hsn = string.IsNullOrWhiteSpace(x.HsnSacSnapshot) ? "UNSPECIFIED" : x.HsnSacSnapshot.Trim(),
                        Unit = x.ProductId.HasValue ? resolved.ProductUnits.GetValueOrDefault(x.ProductId.Value, "PCS") : "SVC",
                        x.TaxRate,
                        Qty = netQty,
                        Val = netTot,
                        Txval = txval,
                        Cgst = i.IsInterState ? 0m : Math.Round(netTax / 2m, 2),
                        Sgst = i.IsInterState ? 0m : Math.Round(netTax - Math.Round(netTax / 2m, 2), 2),
                        Igst = i.IsInterState ? netTax : 0m
                    };
                }))
            .GroupBy(x => new { x.Hsn, x.Unit, x.TaxRate })
            .Select((g, idx) => new
            {
                num = idx + 1,
                hsn_sc = g.Key.Hsn,
                uqc = g.Key.Unit,
                rt = g.Key.TaxRate,
                qty = Math.Round(g.Sum(x => x.Qty), 3),
                val = Math.Round(g.Sum(x => x.Val), 2),
                txval = Math.Round(g.Sum(x => x.Txval), 2),
                iamt = Math.Round(g.Sum(x => x.Igst), 2),
                camt = Math.Round(g.Sum(x => x.Cgst), 2),
                samt = Math.Round(g.Sum(x => x.Sgst), 2)
            })
            .ToList();

        // 5. Document Summary
        var docNumbers = resolved.Invoices.Select(i => i.InvoiceNumber).OrderBy(n => n).ToList();
        var gstr1 = new
        {
            gstin = sellerGstin,
            fp,
            gt = Math.Round(active.Sum(i => Math.Max(0m, i.GrandTotal - i.ReturnedAmount)), 2),
            b2b,
            b2cs,
            cdnr,
            hsn = new { data = hsnRows },
            doc_issue = new
            {
                doc_det = new[]
                {
                    new
                    {
                        doc_num = 1,
                        docs = docNumbers.Count == 0
                            ? Array.Empty<object>()
                            :
                            [
                                new
                                {
                                    num = 1,
                                    from = docNumbers.First(),
                                    to = docNumbers.Last(),
                                    totnum = docNumbers.Count,
                                    cancel = cancelledCount,
                                    net_issue = docNumbers.Count - cancelledCount
                                }
                            ]
                    }
                }
            }
        };

        var json = JsonSerializer.Serialize(gstr1, new JsonSerializerOptions { WriteIndented = true });
        return Encoding.UTF8.GetBytes(json);
    }

    public async Task<byte[]> ExportTallyXmlAsync(
        DateOnly? date,
        int? year,
        int? month,
        DateOnly? fromDate = null,
        DateOnly? toDate = null,
        Guid? branchId = null,
        CancellationToken ct = default)
    {
        var resolved = await ResolvePeriodDataAsync(date, year, month, fromDate, toDate, branchId, ct);
        var active = resolved.Invoices.Where(i => i.Status != InvoiceStatus.Cancelled).ToList();

        var requestData = new XElement("REQUESTDATA");
        foreach (var inv in active)
        {
            var localDt = TimeZoneInfo.ConvertTimeFromUtc(inv.InvoiceDate, resolved.Tz);
            var (txval, _, cgst, sgst, igst) = SplitNetTax(inv);
            var netGrand = Math.Round(txval + cgst + sgst + igst, 2);
            var partyName = inv.Customer?.Name ?? "Cash";

            var voucher = new XElement("VOUCHER",
                new XAttribute("VCHTYPE", "Sales"),
                new XAttribute("ACTION", "Create"),
                new XElement("DATE", localDt.ToString("yyyyMMdd")),
                new XElement("VOUCHERTYPENAME", "Sales"),
                new XElement("VOUCHERNUMBER", inv.InvoiceNumber),
                new XElement("PARTYLEDGERNAME", partyName),
                new XElement("NARRATION", inv.Notes ?? $"POS Invoice {inv.InvoiceNumber}"));

            voucher.Add(LedgerEntry(partyName, true, -netGrand));
            voucher.Add(LedgerEntry("Sales Account", false, txval));
            if (cgst > 0m) voucher.Add(LedgerEntry("Output CGST", false, cgst));
            if (sgst > 0m) voucher.Add(LedgerEntry("Output SGST", false, sgst));
            if (igst > 0m) voucher.Add(LedgerEntry("Output IGST", false, igst));

            requestData.Add(new XElement("TALLYMESSAGE",
                new XAttribute(XNamespace.Xmlns + "UDF", "TallyUDF"),
                voucher));
        }

        var envelope = new XElement("ENVELOPE",
            new XElement("HEADER", new XElement("TALLYREQUEST", "Import Data")),
            new XElement("BODY",
                new XElement("IMPORTDATA",
                    new XElement("REQUESTDESC",
                        new XElement("REPORTNAME", "Vouchers"),
                        new XElement("STATICVARIABLES",
                            new XElement("SVCURRENTCOMPANY", resolved.Settings.BusinessDisplayName))),
                    requestData)));

        var doc = new XDocument(new XDeclaration("1.0", "utf-8", null), envelope);
        return Encoding.UTF8.GetBytes(doc.ToString());
    }

    private static XElement LedgerEntry(string ledgerName, bool isDeemedPositive, decimal amount) =>
        new("ALLLEDGERENTRIES.LIST",
            new XElement("LEDGERNAME", SecurityElement.Escape(ledgerName)),
            new XElement("ISDEEMEDPOSITIVE", isDeemedPositive ? "Yes" : "No"),
            new XElement("AMOUNT", amount.ToString("F2")));
}
