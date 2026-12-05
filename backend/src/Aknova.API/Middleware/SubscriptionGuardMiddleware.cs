using Aknova.Application.Common;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace Aknova.API.Middleware;

/// <summary>
/// Blocks mutating tenant operations when the active business subscription is missing or expired,
/// while leaving read views and subscription renewal routes accessible.
/// </summary>
public sealed class SubscriptionGuardMiddleware(RequestDelegate next)
{
    private sealed record CachedSubStatus(
        bool IsBlocked,
        string Title,
        string Detail);

    private static readonly TimeSpan CacheTtl = TimeSpan.FromSeconds(15);

    public async Task InvokeAsync(
        HttpContext context,
        ITenantContext tenantContext,
        IAppDbContext db,
        IMemoryCache? memoryCache = null)
    {
        if (tenantContext.IsAuthenticated &&
            !tenantContext.IsSuperAdmin &&
            tenantContext.BusinessId.HasValue &&
            IsWriteMethod(context.Request.Method) &&
            !IsExemptPath(context.Request.Path))
        {
            var bizId = tenantContext.BusinessId.Value;
            var cacheKey = $"sub-guard:{bizId:N}";
            CachedSubStatus? status = null;

            if (memoryCache is null || !memoryCache.TryGetValue(cacheKey, out status))
            {
                var latestSub = await db.Subscriptions
                    .AsNoTracking()
                    .Include(s => s.Plan)
                    .Where(s => s.BusinessId == bizId)
                    .OrderByDescending(s => s.CreatedAt)
                    .Select(s => new { s.Status, s.EndDate, PlanName = s.Plan.Name })
                    .FirstOrDefaultAsync(context.RequestAborted);

                if (latestSub is null)
                {
                    status = new CachedSubStatus(
                        true,
                        "Subscription Required",
                        "No active subscription plan was found for your workspace. Please activate a plan under Subscription settings.");
                }
                else if (latestSub.Status == SubscriptionStatus.Expired ||
                         latestSub.Status == SubscriptionStatus.Cancelled ||
                         latestSub.Status == SubscriptionStatus.PastDue ||
                         latestSub.EndDate < DateTime.UtcNow)
                {
                    var statusLabel = latestSub.Status == SubscriptionStatus.Cancelled
                        ? "cancelled"
                        : latestSub.Status == SubscriptionStatus.PastDue
                            ? "past due"
                            : $"expired on {latestSub.EndDate:dd MMM yyyy}";

                    status = new CachedSubStatus(
                        true,
                        latestSub.Status == SubscriptionStatus.Cancelled ? "Subscription Cancelled" : "Subscription Expired",
                        $"Your {latestSub.PlanName} plan is {statusLabel}. Please renew or activate a plan under Subscription settings to continue creating or modifying records.");
                }
                else
                {
                    status = new CachedSubStatus(false, string.Empty, string.Empty);
                }

                memoryCache?.Set(cacheKey, status, CacheTtl);
            }

            if (status is { IsBlocked: true })
            {
                context.Response.StatusCode = StatusCodes.Status402PaymentRequired;
                context.Response.ContentType = "application/problem+json";
                await context.Response.WriteAsJsonAsync(new ProblemDetails
                {
                    Status = StatusCodes.Status402PaymentRequired,
                    Title = status.Title,
                    Detail = status.Detail,
                    Instance = context.Request.Path
                }, context.RequestAborted);
                return;
            }
        }
        else if (tenantContext.BusinessId.HasValue &&
                 IsWriteMethod(context.Request.Method) &&
                 context.Request.Path.StartsWithSegments("/api/subscriptions"))
        {
            memoryCache?.Remove($"sub-guard:{tenantContext.BusinessId.Value:N}");
        }

        await next(context);
    }

    private static bool IsWriteMethod(string method) =>
        HttpMethods.IsPost(method) || HttpMethods.IsPut(method) || HttpMethods.IsPatch(method) || HttpMethods.IsDelete(method);

    private static bool IsExemptPath(PathString path) =>
        path.StartsWithSegments("/api/auth") ||
        path.StartsWithSegments("/api/subscriptions") ||
        path.StartsWithSegments("/api/health") ||
        path.StartsWithSegments("/api/public") ||
        path.StartsWithSegments("/api/webhooks");
}
