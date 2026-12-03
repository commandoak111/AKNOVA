using Aknova.Application.Common;
using Microsoft.Extensions.Caching.Memory;

namespace Aknova.API.Security;

/// <summary>
/// Caches short-lived user session state (active flag and token version) to avoid querying PostgreSQL on every API request.
/// </summary>
public sealed class MemorySessionValidationCache(IMemoryCache cache) : ISessionValidationCache
{
    private static readonly TimeSpan CacheTtl = TimeSpan.FromSeconds(30);

    public async Task<UserSessionState?> GetOrFetchAsync(Guid userId, Func<Task<UserSessionState?>> loader)
    {
        var key = CacheKey(userId);
        if (cache.TryGetValue(key, out UserSessionState? cached))
        {
            return cached;
        }

        var loaded = await loader();
        if (loaded is not null)
        {
            cache.Set(key, loaded, CacheTtl);
        }

        return loaded;
    }

    public void Invalidate(Guid userId) => cache.Remove(CacheKey(userId));

    private static string CacheKey(Guid userId) => $"session-state:{userId:N}";
}
