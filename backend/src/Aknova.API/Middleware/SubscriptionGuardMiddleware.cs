using Aknova.Application.Common;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Aknova.API.Middleware;

/// <summary>
/// Blocks mutating tenant operations when the active business subscription has expired,
/// while leaving read views and subscription renewal routes accessible.
/// </summary>
public sealed class SubscriptionGuardMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, ITenantContext tenantContext, IAppDbContext db)
    {
        if (tenantContext.IsAuthenticated &&
            !tenantContext.IsSuperAdmin &&
            tenantContext.BusinessId.HasValue &&
            IsWriteMethod(context.Request.Method) &&
            !IsExemptPath(context.Request.Path))
        {
            var latestSub = await db.Subscriptions
                .AsNoTracking()
                .Include(s => s.Plan)
                .Where(s => s.BusinessId == tenantContext.BusinessId.Value)
                .OrderByDescending(s => s.CreatedAt)
                .FirstOrDefaultAsync(context.RequestAborted);

            if (latestSub is not null &&
                (latestSub.Status == SubscriptionStatus.Expired || latestSub.EndDate < DateTime.UtcNow))
            {
                context.Response.StatusCode = StatusCodes.Status402PaymentRequired;
                context.Response.ContentType = "application/problem+json";
                await context.Response.WriteAsJsonAsync(new ProblemDetails
                {
                    Status = StatusCodes.Status402PaymentRequired,
                    Title = "Subscription Expired",
                    Detail = $"Your {latestSub.Plan.Name} plan expired on {latestSub.EndDate:dd MMM yyyy}. Please renew under Subscription settings to continue creating or modifying records.",
                    Instance = context.Request.Path
                }, context.RequestAborted);
                return;
            }
        }

        await next(context);
    }

    private static bool IsWriteMethod(string method) =>
        HttpMethods.IsPost(method) || HttpMethods.IsPut(method) || HttpMethods.IsPatch(method) || HttpMethods.IsDelete(method);

    private static bool IsExemptPath(PathString path) =>
        path.StartsWithSegments("/api/auth") ||
        path.StartsWithSegments("/api/subscriptions") ||
        path.StartsWithSegments("/api/health") ||
        path.StartsWithSegments("/api/public");
}
