using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/business/settings")]
[Authorize]
public sealed class BusinessSettingsController(IBusinessSettingsService settingsService) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    [ProducesResponseType<BusinessSettingsDto>(StatusCodes.Status200OK)]
    public async Task<ActionResult<BusinessSettingsDto>> Get(CancellationToken ct)
    {
        var settings = await settingsService.GetSettingsAsync(ct);
        return Ok(settings);
    }

    [HttpPut]
    [Authorize(Roles = RoleNames.BusinessOwner)]
    [ProducesResponseType<BusinessSettingsDto>(StatusCodes.Status200OK)]
    public async Task<ActionResult<BusinessSettingsDto>> Update(
        [FromBody] UpdateBusinessSettingsRequest request,
        CancellationToken ct)
    {
        var settings = await settingsService.UpdateSettingsAsync(request, ct);
        return Ok(settings);
    }
}

