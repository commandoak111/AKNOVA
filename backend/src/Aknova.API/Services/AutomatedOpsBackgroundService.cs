using Aknova.Application.Common;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Aknova.API.Services;

/// <summary>
/// Periodic background worker that runs automatic customer due reminders and expiring-batch alerts
/// for businesses that opted into automated operations in Store Settings.
/// </summary>
public sealed class AutomatedOpsBackgroundService(
    IServiceScopeFactory scopeFactory,
    ILogger<AutomatedOpsBackgroundService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunScheduledCycleAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Automated ops background cycle encountered an error.");
            }

            try
            {
                await Task.Delay(TimeSpan.FromHours(6), stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private async Task RunScheduledCycleAsync(CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<IAppDbContext>();
        var emailSender = scope.ServiceProvider.GetService<IEmailSender>();
        var eventBus = scope.ServiceProvider.GetService<IRealtimeEventBus>();

        var enabledStores = await db.BusinessSettings
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Include(s => s.Business)
            .Where(s => s.AutoDueRemindersEnabled && s.Business.IsActive)
            .ToListAsync(ct);

        var cutoff24h = DateTime.UtcNow.AddHours(-24);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var expiryThreshold = today.AddDays(7);

        foreach (var store in enabledStores)
        {
            try
            {
                var alreadyRanRecently = await db.AuditLogs
                    .IgnoreQueryFilters()
                    .AnyAsync(a => a.BusinessId == store.BusinessId
                        && a.Action == "AutoOpsCycleCompleted"
                        && a.CreatedAt >= cutoff24h, ct);

                if (alreadyRanRecently) continue;

                var emailed = 0;
                var dueCustomers = await db.Invoices
                    .IgnoreQueryFilters()
                    .AsNoTracking()
                    .Where(i => i.BusinessId == store.BusinessId && i.Status != InvoiceStatus.Cancelled && i.DueAmount > 0m && i.CustomerId != null)
                    .GroupBy(i => i.CustomerId!.Value)
                    .Select(g => new { CustomerId = g.Key, TotalDue = g.Sum(x => x.DueAmount) })
                    .ToListAsync(ct);

                if (dueCustomers.Count > 0 && emailSender is { IsConfigured: true })
                {
                    var ids = dueCustomers.Select(d => d.CustomerId).ToList();
                    var custMap = await db.Customers.IgnoreQueryFilters().AsNoTracking()
                        .Where(c => ids.Contains(c.Id) && c.IsActive && c.Email != null && c.Email != "")
                        .ToDictionaryAsync(c => c.Id, ct);

                    foreach (var entry in dueCustomers)
                    {
                        if (!custMap.TryGetValue(entry.CustomerId, out var c) || string.IsNullOrWhiteSpace(c.Email))
                            continue;

                        try
                        {
                            await emailSender.SendAsync(
                                c.Email,
                                $"Payment Reminder from {store.BusinessDisplayName}",
                                $"Hello {c.Name},\n\nThis is a friendly reminder of your pending balance of {store.CurrencyCode} {entry.TotalDue:N2} at {store.BusinessDisplayName}.\nContact: {store.Phone}.",
                                ct);
                            emailed++;
                        }
                        catch (Exception ex) when (ex is not OperationCanceledException)
                        {
                            logger.LogWarning(ex, "Failed to send automated reminder email to {Email} for business {BusinessId}.", c.Email, store.BusinessId);
                        }
                    }
                }

                var expiringSoonCount = await db.ProductBatches
                    .IgnoreQueryFilters()
                    .AsNoTracking()
                    .CountAsync(b => b.BusinessId == store.BusinessId
                        && b.RemainingQuantity > 0m
                        && b.ExpiryDate != null
                        && b.ExpiryDate >= today
                        && b.ExpiryDate <= expiryThreshold, ct);

                db.AuditLogs.Add(new AuditLog
                {
                    BusinessId = store.BusinessId,
                    Action = "AutoOpsCycleCompleted",
                    EntityName = nameof(Business),
                    EntityId = store.BusinessId.ToString(),
                    NewValuesJson = System.Text.Json.JsonSerializer.Serialize(new { DueCustomers = dueCustomers.Count, EmailsSent = emailed, Expiring7Days = expiringSoonCount })
                });
                await db.SaveChangesAsync(ct);

                if (expiringSoonCount > 0 || dueCustomers.Count > 0)
                {
                    eventBus?.Publish(store.BusinessId, "ops.daily-summary", new { DueCustomers = dueCustomers.Count, EmailsSent = emailed, Expiring7Days = expiringSoonCount });
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Automated ops cycle failed for business {BusinessId}; continuing with remaining stores.", store.BusinessId);
            }
        }
    }
}
