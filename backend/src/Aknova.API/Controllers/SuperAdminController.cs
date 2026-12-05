using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/admin")]
[Authorize(Roles = RoleNames.SuperAdmin)]
public sealed class SuperAdminController(
    ISuperAdminService adminService,
    IPlatformConfigService configService) : ControllerBase
{
    [HttpGet("stats")]
    public async Task<ActionResult<PlatformStatsDto>> GetStats(CancellationToken ct)
        => Ok(await adminService.GetStatsAsync(ct));

    [HttpGet("businesses")]
    public async Task<ActionResult<IReadOnlyList<AdminBusinessDto>>> GetBusinesses(CancellationToken ct)
        => Ok(await adminService.GetBusinessesAsync(ct));

    [HttpGet("businesses/{id:guid}")]
    public async Task<ActionResult<AdminBusinessDetailDto>> GetBusinessDetail(Guid id, CancellationToken ct)
        => Ok(await adminService.GetBusinessDetailAsync(id, ct));

    [HttpPatch("businesses/{id:guid}/status")]
    public async Task<ActionResult<AdminBusinessDto>> UpdateBusinessStatus(
        Guid id,
        [FromBody] UpdateBusinessStatusRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateBusinessStatusAsync(id, request, ct));

    [HttpPut("businesses/{id:guid}/controls")]
    public async Task<ActionResult<AdminBusinessDetailDto>> UpdateBusinessControls(
        Guid id,
        [FromBody] UpdateAdminBusinessControlsRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateBusinessControlsAsync(id, request, ct));

    [HttpPut("businesses/{id:guid}/subscription")]
    public async Task<ActionResult<AdminBusinessDetailDto>> UpdateBusinessSubscription(
        Guid id,
        [FromBody] UpdateAdminBusinessSubscriptionRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateBusinessSubscriptionAsync(id, request, ct));

    [HttpPut("businesses/{id:guid}/settings")]
    public async Task<ActionResult<AdminBusinessDetailDto>> UpdateBusinessSettings(
        Guid id,
        [FromBody] UpdateBusinessSettingsRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateBusinessSettingsAsync(id, request, ct));

    [HttpPatch("businesses/{id:guid}/users/{userId:guid}/status")]
    public async Task<ActionResult<AdminClientUserDto>> UpdateClientUserStatus(
        Guid id,
        Guid userId,
        [FromBody] UpdateUserStatusRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateClientUserStatusAsync(id, userId, request, ct));

    [HttpPost("businesses/{id:guid}/users/{userId:guid}/reset-password")]
    public async Task<ActionResult<AdminClientUserDto>> ResetClientUserPassword(
        Guid id,
        Guid userId,
        [FromBody] ResetUserPasswordRequest request,
        CancellationToken ct)
        => Ok(await adminService.ResetClientUserPasswordAsync(id, userId, request, ct));

    [HttpPatch("businesses/{id:guid}/users/{userId:guid}/access")]
    public async Task<ActionResult<AdminClientUserDto>> UpdateClientUserAccess(
        Guid id,
        Guid userId,
        [FromBody] UpdateAdminClientUserAccessRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateClientUserAccessAsync(id, userId, request, ct));

    [HttpGet("subscriptions")]
    public async Task<ActionResult<IReadOnlyList<AdminSubscriptionDto>>> GetSubscriptions(CancellationToken ct)
        => Ok(await adminService.GetSubscriptionsAsync(ct));

    [HttpGet("plans")]
    public async Task<ActionResult<IReadOnlyList<SubscriptionPlanDto>>> GetPlans(CancellationToken ct)
        => Ok(await adminService.GetPlansAsync(ct));

    [HttpGet("feature-modules")]
    public async Task<ActionResult<IReadOnlyList<AdminFeatureModuleDto>>> GetFeatureModules(CancellationToken ct)
        => Ok(await adminService.GetFeatureModulesAsync(ct));

    [HttpPost("plans")]
    public async Task<ActionResult<SubscriptionPlanDto>> CreatePlan(
        [FromBody] SaveSubscriptionPlanRequest request,
        CancellationToken ct)
    {
        var created = await adminService.CreatePlanAsync(request, ct);
        return Created($"/api/admin/plans/{created.Id}", created);
    }

    [HttpPut("plans/{id:guid}")]
    public async Task<ActionResult<SubscriptionPlanDto>> UpdatePlan(
        Guid id,
        [FromBody] SaveSubscriptionPlanRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdatePlanAsync(id, request, ct));

    [HttpGet("config")]
    public async Task<ActionResult<PlatformSettingsDto>> GetConfig(CancellationToken ct)
        => Ok(await configService.GetSettingsAsync(ct));

    [HttpPut("config")]
    public async Task<ActionResult<PlatformSettingsDto>> UpdateConfig(
        [FromBody] UpdatePlatformSettingsRequest request,
        CancellationToken ct)
        => Ok(await configService.UpdateSettingsAsync(request, ct));

    [HttpGet("website-packages")]
    public async Task<ActionResult<IReadOnlyList<WebsitePackageDto>>> GetWebsitePackages(CancellationToken ct)
        => Ok(await configService.GetWebsitePackagesAsync(ct));

    [HttpPost("website-packages")]
    public async Task<ActionResult<WebsitePackageDto>> CreateWebsitePackage(
        [FromBody] SaveWebsitePackageRequest request,
        CancellationToken ct)
    {
        var created = await configService.CreateWebsitePackageAsync(request, ct);
        return Created($"/api/admin/website-packages/{created.Id}", created);
    }

    [HttpPut("website-packages/{id:guid}")]
    public async Task<ActionResult<WebsitePackageDto>> UpdateWebsitePackage(
        Guid id,
        [FromBody] SaveWebsitePackageRequest request,
        CancellationToken ct)
        => Ok(await configService.UpdateWebsitePackageAsync(id, request, ct));

    [HttpDelete("website-packages/{id:guid}")]
    public async Task<IActionResult> DeleteWebsitePackage(Guid id, CancellationToken ct)
    {
        await configService.DeleteWebsitePackageAsync(id, ct);
        return NoContent();
    }
}

