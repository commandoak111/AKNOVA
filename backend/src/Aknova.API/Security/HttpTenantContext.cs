using System.Security.Claims;
using Aknova.Application.Common;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;

namespace Aknova.API.Security;

public sealed class HttpTenantContext(IHttpContextAccessor httpContextAccessor) : ITenantContext
{
    private ClaimsPrincipal? User => httpContextAccessor.HttpContext?.User;

    public bool IsAuthenticated => User?.Identity?.IsAuthenticated ?? false;

    public Guid? UserId
    {
        get
        {
            var raw = User?.FindFirstValue(ClaimTypes.NameIdentifier);
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public Guid? BusinessId
    {
        get
        {
            var raw = User?.FindFirstValue("business_id");
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public string? Email => User?.FindFirstValue(ClaimTypes.Email);

    public string? IpAddress => httpContextAccessor.HttpContext?.Connection.RemoteIpAddress?.ToString();

    public IReadOnlyCollection<string> Roles =>
        User?.FindAll(ClaimTypes.Role).Select(c => c.Value).Distinct().ToList()
        ?? [];

    public bool IsSuperAdmin => Roles.Contains(RoleNames.SuperAdmin);

    public Guid RequireBusinessId()
    {
        if (!BusinessId.HasValue)
        {
            throw new ForbiddenAppException("This operation requires an authenticated business tenant context.");
        }
        return BusinessId.Value;
    }

    public Guid RequireUserId()
    {
        if (!UserId.HasValue)
        {
            throw new UnauthorizedAppException("Authentication is required.");
        }
        return UserId.Value;
    }
}

