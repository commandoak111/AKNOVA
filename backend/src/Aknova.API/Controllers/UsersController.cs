using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/users")]
[Authorize]
public sealed class UsersController(
    ITenantUserService userService,
    IRolePermissionService permissionService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(RolePermissionCatalog.UsersView)]
    public async Task<ActionResult<IReadOnlyList<TenantUserDto>>> GetAll(CancellationToken ct)
        => Ok(await userService.GetAllAsync(ct));

    [HttpGet("seat-usage")]
    [RequirePermission(RolePermissionCatalog.UsersView)]
    public async Task<ActionResult<UserSeatUsageDto>> GetSeatUsage(CancellationToken ct)
        => Ok(await userService.GetSeatUsageAsync(ct));

    [HttpGet("counter-roster")]
    public async Task<ActionResult<IReadOnlyList<CounterRosterUserDto>>> GetCounterRoster(CancellationToken ct)
        => Ok(await userService.GetCounterRosterAsync(ct));

    [HttpGet("{id:guid}/activity")]
    [RequirePermission(RolePermissionCatalog.UsersView)]
    public async Task<ActionResult<StaffActivitySummaryDto>> GetActivity(Guid id, CancellationToken ct)
        => Ok(await userService.GetActivityAsync(id, ct));

    [HttpPost]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<TenantUserDto>> Create([FromBody] CreateTenantUserRequest request, CancellationToken ct)
    {
        var created = await userService.CreateAsync(request, ct);
        return Created($"/api/users/{created.Id}", created);
    }

    [HttpPut("{id:guid}")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<TenantUserDto>> Update(
        Guid id,
        [FromBody] UpdateTenantUserRequest request,
        CancellationToken ct)
        => Ok(await userService.UpdateAsync(id, request, ct));

    [HttpPost("{id:guid}/reset-password")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<TenantUserDto>> ResetPassword(
        Guid id,
        [FromBody] ResetUserPasswordRequest request,
        CancellationToken ct)
        => Ok(await userService.ResetPasswordAsync(id, request, ct));

    [HttpPatch("{id:guid}/status")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<TenantUserDto>> UpdateStatus(
        Guid id,
        [FromBody] UpdateUserStatusRequest request,
        CancellationToken ct)
        => Ok(await userService.UpdateStatusAsync(id, request, ct));

    [HttpGet("roles/permissions")]
    [RequirePermission(RolePermissionCatalog.UsersView)]
    public async Task<ActionResult<RolePermissionMatrixDto>> GetRolePermissions(CancellationToken ct)
        => Ok(await permissionService.GetMatrixAsync(ct));

    [HttpPost("roles")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<RolePermissionConfigDto>> CreateRole(
        [FromBody] CreateCustomRoleRequest request,
        CancellationToken ct)
    {
        var created = await permissionService.CreateCustomRoleAsync(request, ct);
        return Created($"/api/users/roles/{Uri.EscapeDataString(created.RoleName)}", created);
    }

    [HttpPut("roles/{roleName}")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<RolePermissionConfigDto>> UpdateRole(
        string roleName,
        [FromBody] UpdateCustomRoleRequest request,
        CancellationToken ct)
        => Ok(await permissionService.UpdateCustomRoleAsync(roleName, request, ct));

    [HttpDelete("roles/{roleName}")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<IActionResult> DeleteRole(string roleName, CancellationToken ct)
    {
        await permissionService.DeleteCustomRoleAsync(roleName, ct);
        return NoContent();
    }

    [HttpPut("roles/{roleName}/permissions")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<RolePermissionConfigDto>> UpdateRolePermissions(
        string roleName,
        [FromBody] UpdateRolePermissionsRequest request,
        CancellationToken ct)
        => Ok(await permissionService.UpdateRolePermissionsAsync(roleName, request, ct));

    [HttpDelete("roles/{roleName}/permissions")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<RolePermissionConfigDto>> ResetRolePermissions(
        string roleName,
        CancellationToken ct)
        => Ok(await permissionService.ResetRolePermissionsAsync(roleName, ct));
}

