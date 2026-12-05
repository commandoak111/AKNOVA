using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IAiAssistantService
{
    Task<AiInsightsDto> GetInsightsAsync(CancellationToken ct = default);
    Task<AiChatResponse> AskAsync(string question, CancellationToken ct = default);
    Task<IReadOnlyList<AiPosRecommendationDto>> GetPosRecommendationsAsync(
        IReadOnlyList<Guid> cartProductIds,
        CancellationToken ct = default);
    Task<AiParsedOrderResultDto> ParseNaturalOrderAsync(string text, CancellationToken ct = default);
}

public sealed partial class AiAssistantService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAiLlmClient? llmClient = null) : IAiAssistantService
{
    private sealed record StoreContext(
        TimeZoneInfo TimeZone,
        DateOnly LocalToday,
        List<Product> ActiveProducts,
        List<Invoice> RecentInvoices);

    public async Task<AiInsightsDto> GetInsightsAsync(CancellationToken ct = default)
    {
        var ctx = await LoadStoreContextAsync(lookbackDays: 35, ct);
        var paidInvoices = ctx.RecentInvoices.Where(i => i.Status != InvoiceStatus.Cancelled).ToList();

        var forecast = ComputeSalesForecast(paidInvoices, ctx.TimeZone, ctx.LocalToday);
        var reorders = ComputeReorderPredictions(ctx.ActiveProducts, paidInvoices, ctx.TimeZone, ctx.LocalToday);
        var slowMoving = ComputeSlowMovingItems(ctx.ActiveProducts, paidInvoices, ctx.TimeZone, ctx.LocalToday);
        var alerts = BuildAlerts(paidInvoices, ctx.RecentInvoices, reorders, slowMoving, forecast, ctx.TimeZone, ctx.LocalToday);
        var bullets = BuildExecutiveBullets(forecast, reorders, slowMoving, paidInvoices.Count);

        return new AiInsightsDto(
            forecast.Projected7Days,
            forecast.Prev7Days,
            forecast.ChangePct,
            forecast.Trend,
            forecast.PeakDayLabel,
            forecast.AvgBasket,
            reorders,
            slowMoving,
            alerts,
            bullets,
            LlmEnhanced: false);
    }

    public async Task<AiChatResponse> AskAsync(string question, CancellationToken ct = default)
    {
        var cleanQuestion = (question ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(cleanQuestion))
            cleanQuestion = "Give me a business briefing";

        var ctx = await LoadStoreContextAsync(lookbackDays: 35, ct);
        var paidInvoices = ctx.RecentInvoices.Where(i => i.Status != InvoiceStatus.Cancelled).ToList();
        var (todayStartUtc, _) = TimeZoneHelper.GetLocalDayRangeUtc(ctx.LocalToday, ctx.TimeZone);
        var (monthStartUtc, _) = TimeZoneHelper.GetLocalMonthRangeUtc(ctx.LocalToday.Year, ctx.LocalToday.Month, ctx.TimeZone);

        var todayPaid = paidInvoices.Where(i => i.InvoiceDate >= todayStartUtc).ToList();
        var monthPaid = paidInvoices.Where(i => i.InvoiceDate >= monthStartUtc).ToList();
        var forecast = ComputeSalesForecast(paidInvoices, ctx.TimeZone, ctx.LocalToday);
        var reorders = ComputeReorderPredictions(ctx.ActiveProducts, paidInvoices, ctx.TimeZone, ctx.LocalToday);
        var slowMoving = ComputeSlowMovingItems(ctx.ActiveProducts, paidInvoices, ctx.TimeZone, ctx.LocalToday);
        var cancelledRecent = ctx.RecentInvoices
            .Where(i => i.Status == InvoiceStatus.Cancelled && i.InvoiceDate >= todayStartUtc.AddDays(-7))
            .OrderByDescending(i => i.InvoiceDate)
            .ToList();

        var topProducts = paidInvoices
            .SelectMany(i => i.Items)
            .GroupBy(it => new { it.ProductId, it.ProductNameSnapshot })
            .Select(g => new
            {
                Name = g.Key.ProductNameSnapshot,
                Units = g.Sum(x => Math.Max(0m, x.Quantity - x.ReturnedQuantity)),
                Revenue = g.Sum(x => x.Quantity > 0m ? x.LineTotal * (Math.Max(0m, x.Quantity - x.ReturnedQuantity) / x.Quantity) : 0m)
            })
            .Where(x => x.Units > 0m)
            .OrderByDescending(x => x.Revenue)
            .Take(5)
            .ToList();

        var topCustomers = paidInvoices
            .Where(i => i.CustomerId.HasValue && i.Customer is not null)
            .GroupBy(i => new { Id = i.CustomerId!.Value, Name = i.Customer!.Name })
            .Select(g => new
            {
                g.Key.Name,
                TotalInvoices = g.Count(),
                TotalSpent = g.Sum(x => Math.Max(0m, x.GrandTotal - x.ReturnedAmount))
            })
            .OrderByDescending(c => c.TotalSpent)
            .Take(5)
            .ToList();

        var paymentMix = monthPaid
            .SelectMany(i => i.Payments)
            .GroupBy(p => p.PaymentMethod.ToString())
            .Select(g => new { Method = g.Key, Amount = g.Sum(x => x.Amount) })
            .OrderByDescending(x => x.Amount)
            .ToList();

        var highlights = new List<AiMetricHighlightDto>
        {
            new("Today's Sales", FormatInr(todayPaid.Sum(i => Math.Max(0m, i.GrandTotal - i.ReturnedAmount)))),
            new("7d Forecast", FormatInr(forecast.Projected7Days)),
            new("Urgent Restocks", reorders.Count(r => r.Urgency is "Critical" or "Soon").ToString()),
            new("Month Bills", monthPaid.Count.ToString())
        };

        var followUps = new[]
        {
            "Which products need restocking urgently?",
            "What are my top-selling items this month?",
            "Show slow-moving stock locking up cash",
            "How is my 7-day sales forecast looking?"
        };

        if (llmClient is { IsConfigured: true })
        {
            var snapshot = new
            {
                todaySales = todayPaid.Sum(i => Math.Max(0m, i.GrandTotal - i.ReturnedAmount)),
                todayBills = todayPaid.Count,
                monthSales = monthPaid.Sum(i => Math.Max(0m, i.GrandTotal - i.ReturnedAmount)),
                monthBills = monthPaid.Count,
                monthTax = monthPaid.Sum(i => i.TaxAmount),
                monthDiscounts = monthPaid.Sum(i => i.DiscountAmount),
                forecast7d = forecast.Projected7Days,
                previous7d = forecast.Prev7Days,
                trend = forecast.Trend,
                peakDay = forecast.PeakDayLabel,
                urgentReorders = reorders.Take(6),
                slowMoving = slowMoving.Take(5),
                topProducts,
                topCustomers = topCustomers.Select(c => new { c.Name, c.TotalSpent, c.TotalInvoices }),
                paymentMix,
                recentCancelled = cancelledRecent.Take(5).Select(c => new { c.InvoiceNumber, c.GrandTotal, c.CancellationReason })
            };

            const string sysPrompt =
                "You are AKNOVA Store Copilot, an accurate Indian retail billing and inventory advisor. " +
                "Answer using ONLY numbers present in the JSON store snapshot. Keep responses concise (3-6 bullet/short lines), actionable, and format currency in INR (₹).";
            var userPrompt = $"Question: {cleanQuestion}\n\nStore JSON Snapshot:\n{JsonSerializer.Serialize(snapshot)}";
            var llmReply = await llmClient.GenerateTextAsync(sysPrompt, userPrompt, ct);
            if (!string.IsNullOrWhiteSpace(llmReply))
            {
                return new AiChatResponse(llmReply, highlights, followUps, LlmEnhanced: true);
            }
        }

        var lower = cleanQuestion.ToLowerInvariant();
        string answer;

        if (ContainsAny(lower, "stock", "reorder", "restock", "low", "inventory", "out of stock", "dead", "slow"))
        {
            if (ContainsAny(lower, "dead", "slow", "lock", "unsold", "idle"))
            {
                answer = slowMoving.Count == 0
                    ? "Great news: all in-stock active products had movement in the past 30 days — zero dead-stock capital detected."
                    : $"Found {slowMoving.Count} slow-moving product(s) with zero sales in 30 days, locking {FormatInr(slowMoving.Sum(s => s.LockedCapital))}. Top candidates for bundle offers or markdowns: " +
                      string.Join("; ", slowMoving.Take(4).Select(s => $"{s.ProductName} ({s.CurrentStock} {s.Unit}, {FormatInr(s.LockedCapital)})")) + ".";
            }
            else
            {
                answer = reorders.Count == 0
                    ? "All active products currently have healthy stock runway above 14 days based on your recent sales velocity."
                    : $"AI detected {reorders.Count} item(s) to watch/reorder. Priority items: " +
                      string.Join("; ", reorders.Take(5).Select(r =>
                          $"{r.ProductName} ({r.CurrentStock} {r.Unit} left, {(r.EstimatedDaysLeft.HasValue ? $"~{r.EstimatedDaysLeft}d cover" : "at threshold")}, suggest +{r.SuggestedOrderQty})")) + ".";
            }
        }
        else if (ContainsAny(lower, "top", "best", "product", "selling", "popular"))
        {
            answer = topProducts.Count == 0
                ? "No paid product sales recorded in the last 35 days yet."
                : "Top revenue drivers over the last 35 days: " +
                  string.Join("; ", topProducts.Select((p, idx) => $"{idx + 1}. {p.Name} ({p.Units:0.##} units, {FormatInr(p.Revenue)})")) + ".";
        }
        else if (ContainsAny(lower, "customer", "vip", "repeat", "buyer"))
        {
            answer = topCustomers.Count == 0
                ? "No saved customer purchase totals yet. Select or add customers at POS checkout to build loyalty tracking."
                : "Top repeat customers by lifetime spend: " +
                  string.Join("; ", topCustomers.Select((c, idx) => $"{idx + 1}. {c.Name} ({c.TotalInvoices} bills, {FormatInr(c.TotalSpent)})")) + ".";
        }
        else if (ContainsAny(lower, "tax", "gst", "discount", "cancel", "refund"))
        {
            var tax = monthPaid.Sum(i => i.TaxAmount);
            var disc = monthPaid.Sum(i => i.DiscountAmount);
            answer = $"This month across {monthPaid.Count} paid invoices: Tax collected is {FormatInr(tax)} and discounts given total {FormatInr(disc)}. " +
                     $"Cancelled bills in the last 7 days: {cancelledRecent.Count}" +
                     (cancelledRecent.Count > 0 ? $" ({string.Join(", ", cancelledRecent.Take(3).Select(c => $"{c.InvoiceNumber}: {FormatInr(c.GrandTotal)}"))})." : ".");
        }
        else if (ContainsAny(lower, "payment", "upi", "cash", "card"))
        {
            answer = paymentMix.Count == 0
                ? "No payment transactions recorded this month yet."
                : "This month's collection mix: " + string.Join(", ", paymentMix.Select(p => $"{p.Method}: {FormatInr(p.Amount)}")) + ".";
        }
        else if (ContainsAny(lower, "forecast", "predict", "trend", "next week", "future"))
        {
            var peakNote = forecast.PeakDayLabel is not null ? $" Peak revenue day tends to be {forecast.PeakDayLabel}." : string.Empty;
            answer = $"Projected next 7 days revenue: {FormatInr(forecast.Projected7Days)} ({forecast.Trend}, {forecast.ChangePct:+0.0;-0.0;0.0}% vs prior 7 days at {FormatInr(forecast.Prev7Days)}). Average ticket size is {FormatInr(forecast.AvgBasket)}.{peakNote}";
        }
        else
        {
            var topItemNote = topProducts.Count > 0 ? $" Top item: {topProducts[0].Name} ({FormatInr(topProducts[0].Revenue)})." : string.Empty;
            answer = $"Today: {FormatInr(todayPaid.Sum(i => Math.Max(0m, i.GrandTotal - i.ReturnedAmount)))} across {todayPaid.Count} bill(s). Month-to-date: {FormatInr(monthPaid.Sum(i => Math.Max(0m, i.GrandTotal - i.ReturnedAmount)))} ({monthPaid.Count} bills). " +
                     $"Next 7-day AI forecast: {FormatInr(forecast.Projected7Days)} ({forecast.Trend}). " +
                     $"{reorders.Count(r => r.Urgency is "Critical" or "Soon")} urgent reorder item(s) and {slowMoving.Count} slow-moving item(s).{topItemNote}";
        }

        return new AiChatResponse(answer, highlights, followUps, LlmEnhanced: false);
    }

    public async Task<IReadOnlyList<AiPosRecommendationDto>> GetPosRecommendationsAsync(
        IReadOnlyList<Guid> cartProductIds,
        CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();

        var cartSet = cartProductIds?.ToHashSet() ?? [];
        var inStockProducts = await db.Products
            .Where(p => p.IsActive && p.CurrentStock > 0)
            .ToListAsync(ct);

        var productLookup = inStockProducts.ToDictionary(p => p.Id);

        var recentPaidInvoices = await db.Invoices
            .Include(i => i.Items)
            .Where(i => i.Status != InvoiceStatus.Cancelled)
            .OrderByDescending(i => i.InvoiceDate)
            .Take(150)
            .ToListAsync(ct);

        var coScores = new Dictionary<Guid, (int Score, string? AnchorName)>();
        var totalFreq = new Dictionary<Guid, int>();

        foreach (var inv in recentPaidInvoices)
        {
            var itemIds = inv.Items.Where(x => x.ProductId.HasValue).Select(x => x.ProductId!.Value).Distinct().ToList();
            foreach (var id in itemIds)
            {
                totalFreq[id] = totalFreq.GetValueOrDefault(id) + 1;
            }

            if (cartSet.Count == 0) continue;

            var matchedCartItem = inv.Items.FirstOrDefault(x => x.ProductId.HasValue && cartSet.Contains(x.ProductId.Value));
            if (matchedCartItem is null) continue;

            var overlapCount = itemIds.Count(id => cartSet.Contains(id));
            foreach (var candidateId in itemIds)
            {
                if (cartSet.Contains(candidateId) || !productLookup.ContainsKey(candidateId))
                    continue;

                var existing = coScores.GetValueOrDefault(candidateId);
                coScores[candidateId] = (existing.Score + overlapCount, existing.AnchorName ?? matchedCartItem.ProductNameSnapshot);
            }
        }

        var recommendations = new List<AiPosRecommendationDto>();

        foreach (var kv in coScores.OrderByDescending(x => x.Value.Score).Take(4))
        {
            var prod = productLookup[kv.Key];
            recommendations.Add(new AiPosRecommendationDto(
                prod.Id,
                prod.Name,
                prod.Sku,
                prod.Unit,
                prod.SellingPrice,
                prod.CurrentStock,
                $"Often bought with {kv.Value.AnchorName}"));
        }

        if (recommendations.Count < 4)
        {
            var picked = recommendations.Select(r => r.ProductId).Concat(cartSet).ToHashSet();
            var popularIds = totalFreq
                .Where(kv => !picked.Contains(kv.Key) && productLookup.ContainsKey(kv.Key))
                .OrderByDescending(kv => kv.Value)
                .Select(kv => kv.Key)
                .Take(4 - recommendations.Count);

            foreach (var id in popularIds)
            {
                var prod = productLookup[id];
                recommendations.Add(new AiPosRecommendationDto(
                    prod.Id,
                    prod.Name,
                    prod.Sku,
                    prod.Unit,
                    prod.SellingPrice,
                    prod.CurrentStock,
                    "Store fast mover"));
            }
        }

        return recommendations;
    }

    public async Task<AiParsedOrderResultDto> ParseNaturalOrderAsync(string text, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();

        var input = (text ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(input))
            return new AiParsedOrderResultDto([], [], LlmEnhanced: false);

        var products = await db.Products
            .Where(p => p.IsActive)
            .OrderBy(p => p.Name)
            .ToListAsync(ct);

        var rawChunks = SplitOrderChunks(input);

        var matchedByProduct = new Dictionary<Guid, AiParsedOrderLineDto>();
        var unmatched = new List<string>();

        foreach (var chunk in rawChunks)
        {
            var (qty, searchTerm) = ExtractQuantityAndTerm(chunk);
            if (string.IsNullOrWhiteSpace(searchTerm))
            {
                unmatched.Add(chunk);
                continue;
            }

            var (bestProduct, confidence) = MatchBestProduct(products, searchTerm);
            if (bestProduct is null || confidence < 0.42)
            {
                unmatched.Add(chunk);
                continue;
            }

            if (matchedByProduct.TryGetValue(bestProduct.Id, out var existing))
            {
                matchedByProduct[bestProduct.Id] = existing with
                {
                    Quantity = existing.Quantity + qty,
                    Confidence = Math.Max(existing.Confidence, confidence)
                };
            }
            else
            {
                matchedByProduct[bestProduct.Id] = new AiParsedOrderLineDto(
                    bestProduct.Id,
                    bestProduct.Name,
                    bestProduct.Sku,
                    bestProduct.Unit,
                    qty,
                    bestProduct.SellingPrice,
                    bestProduct.CurrentStock,
                    Math.Round(confidence, 2));
            }
        }

        return new AiParsedOrderResultDto(matchedByProduct.Values.ToList(), unmatched, LlmEnhanced: false);
    }

    private async Task<StoreContext> LoadStoreContextAsync(int lookbackDays, CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();

        var tzId = await db.BusinessSettings
            .Where(s => s.BusinessId == businessId)
            .Select(s => s.TimeZoneId)
            .FirstOrDefaultAsync(ct);

        var tz = TimeZoneHelper.Resolve(tzId);
        var localToday = TimeZoneHelper.GetLocalToday(tz);
        var (cutoffUtc, _) = TimeZoneHelper.GetLocalDayRangeUtc(localToday.AddDays(-lookbackDays), tz);

        var products = await db.Products
            .AsNoTracking()
            .Where(p => p.IsActive)
            .OrderBy(p => p.Name)
            .ToListAsync(ct);

        var invoices = await db.Invoices
            .AsNoTracking()
            .Include(i => i.Items)
            .Include(i => i.Payments)
            .Include(i => i.Customer)
            .Where(i => i.InvoiceDate >= cutoffUtc)
            .ToListAsync(ct);

        return new StoreContext(tz, localToday, products, invoices);
    }

    private sealed record ForecastStats(
        decimal Projected7Days,
        decimal Prev7Days,
        decimal ChangePct,
        string Trend,
        string? PeakDayLabel,
        decimal AvgBasket);

    private static ForecastStats ComputeSalesForecast(
        IReadOnlyList<Invoice> paidInvoices,
        TimeZoneInfo tz,
        DateOnly localToday)
    {
        var start28 = localToday.AddDays(-27);
        var dailyTotals = new Dictionary<DateOnly, decimal>();
        for (var d = start28; d <= localToday; d = d.AddDays(1))
            dailyTotals[d] = 0m;

        foreach (var inv in paidInvoices)
        {
            var localDate = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(inv.InvoiceDate, tz));
            if (dailyTotals.ContainsKey(localDate))
                dailyTotals[localDate] += Math.Max(0m, inv.GrandTotal - inv.ReturnedAmount);
        }

        var last7Total = dailyTotals.Where(kv => kv.Key >= localToday.AddDays(-6)).Sum(kv => kv.Value);
        var prev7Total = dailyTotals.Where(kv => kv.Key >= localToday.AddDays(-13) && kv.Key <= localToday.AddDays(-7)).Sum(kv => kv.Value);
        var total28 = dailyTotals.Values.Sum();

        // Weighted forecast: 65% recent 7-day pace + 35% 28-day weekly baseline
        var baselineWeekly = total28 / 4m;
        var projected = Math.Round((last7Total * 0.65m) + (baselineWeekly * 0.35m), 2);

        decimal changePct = 0m;
        if (prev7Total > 0)
            changePct = Math.Round(((last7Total - prev7Total) / prev7Total) * 100m, 1);
        else if (last7Total > 0)
            changePct = 100m;

        var trend = changePct > 5m ? "Up" : changePct < -5m ? "Down" : "Steady";

        var peakDay = dailyTotals
            .GroupBy(kv => kv.Key.DayOfWeek)
            .Select(g => new { Day = g.Key, Avg = g.Average(x => x.Value) })
            .OrderByDescending(x => x.Avg)
            .FirstOrDefault();

        var peakLabel = peakDay is { Avg: > 0 }
            ? $"{peakDay.Day} ({FormatInr(peakDay.Avg)} avg)"
            : null;

        var avgBasket = paidInvoices.Count > 0
            ? Math.Round(paidInvoices.Average(i => Math.Max(0m, i.GrandTotal - i.ReturnedAmount)), 2)
            : 0m;

        return new ForecastStats(projected, Math.Round(prev7Total, 2), changePct, trend, peakLabel, avgBasket);
    }

    private static IReadOnlyList<AiReorderPredictionDto> ComputeReorderPredictions(
        IReadOnlyList<Product> products,
        IReadOnlyList<Invoice> paidInvoices,
        TimeZoneInfo tz,
        DateOnly localToday)
    {
        var (cutoff30, _) = TimeZoneHelper.GetLocalDayRangeUtc(localToday.AddDays(-29), tz);

        var soldByProduct = paidInvoices
            .Where(i => i.InvoiceDate >= cutoff30)
            .SelectMany(i => i.Items)
            .Where(it => it.ProductId.HasValue)
            .GroupBy(it => it.ProductId!.Value)
            .ToDictionary(g => g.Key, g => g.Sum(x => Math.Max(0m, x.Quantity - x.ReturnedQuantity)));

        var list = new List<AiReorderPredictionDto>();
        foreach (var p in products)
        {
            var sold30 = soldByProduct.GetValueOrDefault(p.Id, 0m);
            var avgDaily = Math.Round(sold30 / 30m, 2);

            int? daysLeft = avgDaily > 0
                ? (int)Math.Floor(p.CurrentStock / avgDaily)
                : null;

            var atOrBelowThreshold = p.CurrentStock <= p.ReorderLevel;
            var withinRunwayWarning = daysLeft.HasValue && daysLeft.Value <= 14;
            if (!atOrBelowThreshold && !withinRunwayWarning)
                continue;

            var targetStock = Math.Max(p.ReorderLevel * 2m, avgDaily * 14m);
            var suggestedQty = Math.Max(1, (int)Math.Ceiling(Math.Max(0m, targetStock - p.CurrentStock)));
            if (p.CurrentStock <= 0 && suggestedQty < 5 && p.ReorderLevel > 0)
                suggestedQty = (int)Math.Ceiling(Math.Max(p.ReorderLevel * 2m, 5m));

            var urgency = p.CurrentStock <= 0 || (daysLeft.HasValue && daysLeft.Value <= 3)
                ? "Critical"
                : daysLeft.HasValue && daysLeft.Value <= 7 || atOrBelowThreshold
                    ? "Soon"
                    : "Watch";

            list.Add(new AiReorderPredictionDto(
                p.Id,
                p.Name,
                p.Sku,
                p.Unit,
                p.CurrentStock,
                avgDaily,
                daysLeft,
                suggestedQty,
                Math.Round(suggestedQty * p.CostPrice, 2),
                urgency));
        }

        return list
            .OrderBy(r => r.Urgency switch { "Critical" => 0, "Soon" => 1, _ => 2 })
            .ThenBy(r => r.EstimatedDaysLeft ?? 999)
            .ThenBy(r => r.CurrentStock)
            .Take(12)
            .ToList();
    }

    private static IReadOnlyList<AiSlowMovingItemDto> ComputeSlowMovingItems(
        IReadOnlyList<Product> products,
        IReadOnlyList<Invoice> paidInvoices,
        TimeZoneInfo tz,
        DateOnly localToday)
    {
        var (cutoff30, _) = TimeZoneHelper.GetLocalDayRangeUtc(localToday.AddDays(-29), tz);
        var soldSet = paidInvoices
            .Where(i => i.InvoiceDate >= cutoff30)
            .SelectMany(i => i.Items)
            .Where(it => it.ProductId.HasValue)
            .Select(it => it.ProductId!.Value)
            .ToHashSet();

        var slow = new List<AiSlowMovingItemDto>();
        foreach (var p in products)
        {
            if (p.CurrentStock <= 0 || soldSet.Contains(p.Id))
                continue;

            var lockedCapital = Math.Round(p.CurrentStock * p.CostPrice, 2);
            slow.Add(new AiSlowMovingItemDto(
                p.Id,
                p.Name,
                p.CurrentStock,
                p.Unit,
                lockedCapital,
                DaysSinceLastSale: 30));
        }

        return slow
            .OrderByDescending(s => s.LockedCapital)
            .Take(8)
            .ToList();
    }

    private static IReadOnlyList<AiAlertDto> BuildAlerts(
        IReadOnlyList<Invoice> paidInvoices,
        IReadOnlyList<Invoice> allRecentInvoices,
        IReadOnlyList<AiReorderPredictionDto> reorders,
        IReadOnlyList<AiSlowMovingItemDto> slowMoving,
        ForecastStats forecast,
        TimeZoneInfo tz,
        DateOnly localToday)
    {
        var alerts = new List<AiAlertDto>();
        var criticalCount = reorders.Count(r => r.Urgency == "Critical");
        if (criticalCount > 0)
        {
            var top = reorders.First(r => r.Urgency == "Critical");
            alerts.Add(new AiAlertDto(
                "danger",
                $"{criticalCount} Urgent Stockout Risk(s)",
                $"{top.ProductName} has {top.CurrentStock} {top.Unit} left. AI recommends ordering +{top.SuggestedOrderQty} {top.Unit}.",
                "/app/inventory"));
        }

        var (cutoff7, _) = TimeZoneHelper.GetLocalDayRangeUtc(localToday.AddDays(-6), tz);
        var cancelled7d = allRecentInvoices.Count(i => i.Status == InvoiceStatus.Cancelled && i.InvoiceDate >= cutoff7);
        if (cancelled7d >= 2)
        {
            alerts.Add(new AiAlertDto(
                "warning",
                $"{cancelled7d} Cancelled Bills (Last 7 Days)",
                "Review cancellation reasons in Invoices to spot billing mistakes or return patterns.",
                "/app/invoices"));
        }

        if (slowMoving.Count > 0)
        {
            var capital = slowMoving.Sum(s => s.LockedCapital);
            alerts.Add(new AiAlertDto(
                "info",
                $"{slowMoving.Count} Slow-Moving SKU(s) • {FormatInr(capital)} Locked",
                $"Consider combo bundles or small POS discounts to free working capital from {slowMoving[0].ProductName}.",
                "/app/products"));
        }

        if (forecast.ChangePct >= 10m && paidInvoices.Count >= 3)
        {
            alerts.Add(new AiAlertDto(
                "info",
                $"Sales Momentum Up {forecast.ChangePct:0.0}%",
                $"Weekly sales are outpacing the prior 7-day baseline ({FormatInr(forecast.Prev7Days)}).",
                "/app/reports"));
        }

        return alerts;
    }

    private static IReadOnlyList<string> BuildExecutiveBullets(
        ForecastStats forecast,
        IReadOnlyList<AiReorderPredictionDto> reorders,
        IReadOnlyList<AiSlowMovingItemDto> slowMoving,
        int paidCount)
    {
        var bullets = new List<string>
        {
            paidCount == 0
                ? "Start billing in POS to unlock personalized 7-day sales forecasts and co-purchase suggestions."
                : $"Next 7-day projected revenue is {FormatInr(forecast.Projected7Days)} ({forecast.Trend}, avg basket {FormatInr(forecast.AvgBasket)})."
        };

        if (forecast.PeakDayLabel is not null)
            bullets.Add($"Peak trading day: {forecast.PeakDayLabel}.");

        bullets.Add(reorders.Count > 0
            ? $"{reorders.Count} item(s) predicted to need restocking within 14 days (est. {FormatInr(reorders.Sum(r => r.EstimatedRestockCost))})."
            : "Inventory velocity looks balanced — no imminent stockouts predicted.");

        if (slowMoving.Count > 0)
            bullets.Add($"{slowMoving.Count} stocked product(s) had zero movement in 30 days ({FormatInr(slowMoving.Sum(s => s.LockedCapital))} capital idle).");

        return bullets;
    }

    private static readonly Dictionary<string, string> WordNumbers = new(StringComparer.OrdinalIgnoreCase)
    {
        ["one"] = "1", ["two"] = "2", ["three"] = "3", ["four"] = "4", ["five"] = "5",
        ["six"] = "6", ["seven"] = "7", ["eight"] = "8", ["nine"] = "9", ["ten"] = "10",
        ["eleven"] = "11", ["twelve"] = "12", ["dozen"] = "12",
        ["thirteen"] = "13", ["fourteen"] = "14", ["fifteen"] = "15",
        ["twenty"] = "20", ["thirty"] = "30", ["fifty"] = "50"
    };

    private static List<string> SplitOrderChunks(string input)
    {
        var normalized = WordNumberRegex().Replace(input, m => WordNumbers.GetValueOrDefault(m.Value, m.Value));
        var primaryChunks = ChunkSeparatorRegex().Split(normalized);
        var result = new List<string>();
        foreach (var raw in primaryChunks)
        {
            var trimmed = raw.Trim();
            if (string.IsNullOrWhiteSpace(trimmed)) continue;

            // Split consecutive spoken items like "2 bread 3 butter" while preserving unit tokens like "5 kg".
            foreach (var sub in InlineQtyBoundaryRegex().Split(trimmed))
            {
                var part = sub.Trim();
                if (!string.IsNullOrWhiteSpace(part))
                    result.Add(part);
            }
        }
        return result;
    }

    private static (decimal Qty, string Term) ExtractQuantityAndTerm(string raw)
    {
        var cleaned = BulletPrefixRegex().Replace(raw.Trim(), string.Empty).Trim();

        // Patterns like: "2 bread", "2x bread", "2.5 packets of atta"
        var prefix = PrefixQtyRegex().Match(cleaned);
        if (prefix.Success && decimal.TryParse(prefix.Groups["qty"].Value, NumberStyles.Number, CultureInfo.InvariantCulture, out var pq) && pq > 0)
        {
            return (pq, prefix.Groups["term"].Value.Trim());
        }

        // Patterns like: "bread 3", "bread x2", "bread - 3", "bread (4)", "milk qty 2"
        var suffix = SuffixQtyRegex().Match(cleaned);
        if (suffix.Success && decimal.TryParse(suffix.Groups["qty"].Value, NumberStyles.Number, CultureInfo.InvariantCulture, out var sq) && sq > 0)
        {
            return (sq, suffix.Groups["term"].Value.Trim());
        }

        return (1m, cleaned);
    }

    private static (Product? Product, double Confidence) MatchBestProduct(
        IReadOnlyList<Product> products,
        string searchTerm)
    {
        var normTerm = NormalizeText(searchTerm);
        if (string.IsNullOrWhiteSpace(normTerm))
            return (null, 0);

        var queryTokens = Tokenize(normTerm);
        Product? best = null;
        double bestScore = 0;

        foreach (var p in products)
        {
            if ((!string.IsNullOrWhiteSpace(p.Sku) && NormalizeText(p.Sku) == normTerm) ||
                (!string.IsNullOrWhiteSpace(p.Barcode) && NormalizeText(p.Barcode) == normTerm))
            {
                return (p, 1.0);
            }

            var normName = NormalizeText(p.Name);
            if (normName == normTerm)
                return (p, 1.0);

            double score = 0;
            if (normName.Contains(normTerm, StringComparison.Ordinal))
            {
                score = Math.Min(0.95, 0.72 + ((double)normTerm.Length / Math.Max(normName.Length, 1)) * 0.22);
            }
            else if (normTerm.Contains(normName, StringComparison.Ordinal))
            {
                score = 0.82;
            }
            else
            {
                var prodTokens = Tokenize(normName);
                if (queryTokens.Count > 0 && prodTokens.Count > 0)
                {
                    var matchedTokens = queryTokens.Count(qt =>
                        prodTokens.Any(pt => pt == qt || pt.StartsWith(qt, StringComparison.Ordinal) || qt.StartsWith(pt, StringComparison.Ordinal)));
                    var recall = (double)matchedTokens / queryTokens.Count;
                    var precision = (double)matchedTokens / prodTokens.Count;
                    score = recall * 0.75 + precision * 0.25;
                }
            }

            if (score > bestScore)
            {
                bestScore = score;
                best = p;
            }
        }

        return (best, bestScore);
    }

    private static string NormalizeText(string s)
        => NonAlphaNumRegex().Replace(s.ToLowerInvariant(), " ").Trim();

    private static List<string> Tokenize(string normalized)
        => normalized.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(t => t.Length >= 2)
            .ToList();

    private static bool ContainsAny(string text, params string[] terms)
        => terms.Any(t => text.Contains(t, StringComparison.Ordinal));

    private static string FormatInr(decimal amount)
        => $"₹{amount.ToString("N2", CultureInfo.GetCultureInfo("en-IN"))}";

    [GeneratedRegex(@"^(?:[-*•]+|\d+[\)\.]+)\s+(?=[a-zA-Z])")]
    private static partial Regex BulletPrefixRegex();

    [GeneratedRegex(@"\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|thirty|fifty|dozen)\b", RegexOptions.IgnoreCase)]
    private static partial Regex WordNumberRegex();

    [GeneratedRegex(@"[\r\n,;]+|\s+(?:and|plus|then)\s+", RegexOptions.IgnoreCase)]
    private static partial Regex ChunkSeparatorRegex();

    [GeneratedRegex(@"(?<=[a-zA-Z])\s+(?=\d+(?:\.\d+)?\s+(?!g\b|gm\b|gms\b|kg\b|kgs\b|ml\b|l\b|ltr\b)[a-zA-Z])", RegexOptions.IgnoreCase)]
    private static partial Regex InlineQtyBoundaryRegex();

    [GeneratedRegex(@"^(?<qty>\d+(?:\.\d+)?)\s*(?:x|\*|packets?|packs?|pkts?|pieces?|pcs?|units?|nos?|bottles?|btls?|bags?|boxes?|kg|l)?(?:\s+of)?\s+(?<term>.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex PrefixQtyRegex();

    [GeneratedRegex(@"^(?<term>.+?)(?:\s*(?:x|\*|-|:|\(|qty|quantity)\s*|\s+)(?<qty>\d+(?:\.\d+)?)\)?$", RegexOptions.IgnoreCase)]
    private static partial Regex SuffixQtyRegex();

    [GeneratedRegex(@"[^a-z0-9]+")]
    private static partial Regex NonAlphaNumRegex();
}
