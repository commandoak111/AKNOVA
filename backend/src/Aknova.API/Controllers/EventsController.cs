using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/events")]
[Authorize]
public sealed class EventsController(
    InMemoryRealtimeEventBus eventBus,
    ITenantContext tenantContext) : ControllerBase
{
    [HttpGet("stream")]
    public async Task Stream(CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();

        Response.StatusCode = StatusCodes.Status200OK;
        Response.Headers.ContentType = "text/event-stream; charset=utf-8";
        Response.Headers.CacheControl = "no-cache";
        Response.Headers["X-Accel-Buffering"] = "no";

        var (subId, reader) = eventBus.Subscribe(businessId);
        try
        {
            await Response.WriteAsync("event: connected\ndata: {\"status\":\"ok\"}\n\n", ct);
            await Response.Body.FlushAsync(ct);

            while (!ct.IsCancellationRequested)
            {
                using var delayCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                var readTask = reader.WaitToReadAsync(delayCts.Token).AsTask();
                var pingTask = Task.Delay(TimeSpan.FromSeconds(20), ct);
                var completed = await Task.WhenAny(readTask, pingTask);

                if (completed == readTask)
                {
                    if (!await readTask) break;
                    while (reader.TryRead(out var evt))
                    {
                        var json = JsonSerializer.Serialize(evt);
                        await Response.WriteAsync($"event: {evt.EventType}\ndata: {json}\n\n", ct);
                    }
                    await Response.Body.FlushAsync(ct);
                }
                else
                {
                    await delayCts.CancelAsync();
                    try
                    {
                        await readTask;
                    }
                    catch (OperationCanceledException)
                    {
                        // Expected cancellation when keepalive triggers first
                    }
                    await Response.WriteAsync(": keepalive\n\n", ct);
                    await Response.Body.FlushAsync(ct);
                }
            }
        }
        catch (OperationCanceledException)
        {
            // Client closed stream cleanly
        }
        finally
        {
            eventBus.Unsubscribe(businessId, subId);
        }
    }
}
