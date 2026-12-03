using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/enquiries")]
public sealed class EnquiriesController(IEnquiryService enquiryService) : ControllerBase
{
    [HttpPost]
    [AllowAnonymous]
    [EnableRateLimiting("public-submit")]
    [ProducesResponseType<EnquiryDto>(StatusCodes.Status201Created)]
    public async Task<ActionResult<EnquiryDto>> Create(
        [FromBody] CreateEnquiryRequest request,
        CancellationToken ct)
    {
        var created = await enquiryService.CreateAsync(request, ct);
        return Created($"/api/enquiries/{created.Id}", created);
    }

    [HttpGet]
    [Authorize(Roles = RoleNames.SuperAdmin)]
    [ProducesResponseType<IReadOnlyList<EnquiryDto>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<EnquiryDto>>> GetAll(CancellationToken ct)
    {
        var items = await enquiryService.GetAllAsync(ct);
        return Ok(items);
    }

    [HttpPatch("{id:guid}")]
    [Authorize(Roles = RoleNames.SuperAdmin)]
    [ProducesResponseType<EnquiryDto>(StatusCodes.Status200OK)]
    public async Task<ActionResult<EnquiryDto>> UpdateStatus(
        Guid id,
        [FromBody] UpdateEnquiryStatusRequest request,
        CancellationToken ct)
    {
        var updated = await enquiryService.UpdateStatusAsync(id, request, ct);
        return Ok(updated);
    }
}

