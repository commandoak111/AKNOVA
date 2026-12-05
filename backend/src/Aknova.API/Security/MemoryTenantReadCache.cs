using System.Collections.Concurrent;
using Aknova.Application.Common;
using Microsoft.Extensions.Caching.Memory;

namespace Aknova.API.Security;

/// <summary>
/// Per-tenant IMemoryCache wrapper using atomic per-business generation tokens for O(1) tenant invalidation.
/// </summary>
public sealed class MemoryTenantReadCache(IMemoryCache cache) : ITenantReadCache
{
    private readonly ConcurrentDictionary<Guid, long> _versions = new();

    public async Task<T> GetOrCreateAsync<T>(Guid businessId, string scopeKey, TimeSpan ttl, Func<Task<T>> factory)
    {
        var version = _versions.GetOrAdd(businessId, 0);
        var cacheKey = $"tenant-read:{businessId:N}:v{version}:{scopeKey}";

        if (cache.TryGetValue(cacheKey, out T? existing) && existing is not null)
        {
            return existing;
        }

        var value = await factory();
        cache.Set(cacheKey, value, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = ttl
        });
        return value;
    }

    public void InvalidateBusiness(Guid businessId)
    {
        _versions.AddOrUpdate(businessId, 1, (_, current) => current + 1);
    }
}
