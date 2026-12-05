using Aknova.Application.Common;
using Aknova.Application.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Aknova.API.Security;

/// <summary>
/// Dynamically enforces a tenant-configurable module view/edit permission on an endpoint.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequirePermissionAttribute(string permissionKey) : Attribute, IAsyncAuthorizationFilter
{
    public string PermissionKey { get; } = permissionKey;

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        if (context.HttpContext.User.Identity?.IsAuthenticated != true)
        {
            context.Result = new UnauthorizedResult();
            return;
        }

        var tenantContext = context.HttpContext.RequestServices.GetRequiredService<ITenantContext>();
        var permissionService = context.HttpContext.RequestServices.GetRequiredService<IRolePermissionService>();

        var allowed = await permissionService.HasPermissionAsync(
            tenantContext.BusinessId,
            tenantContext.Roles,
            PermissionKey,
            context.HttpContext.RequestAborted);

        if (!allowed)
        {
            context.Result = new ForbidResult();
        }
    }
}

/// <summary>
/// Enforces that a SuperAdmin-controlled tenant feature flag has not been disabled for the workspace.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequireFeatureAttribute(string moduleKey) : Attribute, IAsyncAuthorizationFilter
{
    public string ModuleKey { get; } = moduleKey;

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        if (context.HttpContext.User.Identity?.IsAuthenticated != true)
        {
            context.Result = new UnauthorizedResult();
            return;
        }

        var tenantContext = context.HttpContext.RequestServices.GetRequiredService<ITenantContext>();
        if (tenantContext.IsSuperAdmin || !tenantContext.BusinessId.HasValue) return;

        var permissionService = context.HttpContext.RequestServices.GetRequiredService<IRolePermissionService>();
        var disabled = await permissionService.GetDisabledModulesAsync(
            tenantContext.BusinessId,
            context.HttpContext.RequestAborted);

        if (disabled.Contains(ModuleKey, StringComparer.OrdinalIgnoreCase))
        {
            context.Result = new ForbidResult();
        }
    }
}
