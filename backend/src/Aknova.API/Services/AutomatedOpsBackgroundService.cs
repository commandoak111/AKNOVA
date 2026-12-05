using Aknova.Application.Services;

namespace Aknova.API.Services;

/// <summary>
/// Periodic background worker that triggers automatic customer due reminders and expiring-batch alerts.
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
                await using var scope = scopeFactory.CreateAsyncScope();
                var opsService = scope.ServiceProvider.GetRequiredService<IAutomatedOpsService>();
                await opsService.RunScheduledCycleAsync(stoppingToken);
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
}
