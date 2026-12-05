using System.Collections.Concurrent;
using System.Threading.Channels;
using Aknova.Application.Common;

namespace Aknova.Application.Services;

/// <summary>
/// Thread-safe per-tenant SSE event bus pushing live stock, billing, and storefront updates across open counters.
/// </summary>
public sealed class InMemoryRealtimeEventBus(ITenantReadCache? readCache = null) : IRealtimeEventStream
{
    private readonly ConcurrentDictionary<Guid, ConcurrentDictionary<Guid, Channel<RealtimeStoreEvent>>> _channels = new();

    public void Publish(Guid businessId, string eventType, object? payload = null)
    {
        readCache?.InvalidateBusiness(businessId);

        if (!_channels.TryGetValue(businessId, out var subscribers) || subscribers.IsEmpty)
            return;

        var evt = new RealtimeStoreEvent(eventType, payload, DateTime.UtcNow);
        foreach (var ch in subscribers.Values)
        {
            ch.Writer.TryWrite(evt);
        }
    }

    public (Guid SubscriptionId, ChannelReader<RealtimeStoreEvent> Reader) Subscribe(Guid businessId)
    {
        var subscribers = _channels.GetOrAdd(businessId, _ => new ConcurrentDictionary<Guid, Channel<RealtimeStoreEvent>>());
        var id = Guid.NewGuid();
        var channel = Channel.CreateBounded<RealtimeStoreEvent>(new BoundedChannelOptions(64)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleReader = true
        });
        subscribers[id] = channel;
        return (id, channel.Reader);
    }

    public void Unsubscribe(Guid businessId, Guid subscriptionId)
    {
        if (!_channels.TryGetValue(businessId, out var subscribers))
            return;

        if (subscribers.TryRemove(subscriptionId, out var channel))
        {
            channel.Writer.TryComplete();
        }
    }
}
