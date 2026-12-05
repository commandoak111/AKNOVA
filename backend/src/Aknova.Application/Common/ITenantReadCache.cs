namespace Aknova.Application.Common;

/// <summary>
/// Short-TTL per-tenant read cache for heavy aggregate queries (dashboard KPIs, alerts, AI insights).
/// Invalidated automatically whenever a tenant write publishes a realtime event.
/// </summary>
public interface ITenantReadCache
{
    Task<T> GetOrCreateAsync<T>(Guid businessId, string scopeKey, TimeSpan ttl, Func<Task<T>> factory);
    void InvalidateBusiness(Guid businessId);
}
