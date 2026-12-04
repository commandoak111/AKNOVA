using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/public/shop")]
public sealed class PublicStorefrontController(IStorefrontService storefrontService) : ControllerBase
{
    [HttpGet("{slug}")]
    [AllowAnonymous]
    public async Task<ActionResult<PublicStoreCatalogDto>> GetCatalog(
        string slug,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
        => Ok(await storefrontService.GetPublicCatalogAsync(slug, branchId, ct));

    [HttpPost("{slug}/orders")]
    [AllowAnonymous]
    [EnableRateLimiting("public-submit")]
    public async Task<ActionResult<StorefrontOrderDto>> PlaceOrder(
        string slug,
        [FromBody] PlaceStorefrontOrderRequest request,
        CancellationToken ct)
    {
        var created = await storefrontService.PlacePublicOrderAsync(slug, request, ct);
        return Created($"/api/storefront/orders/{created.Id}", created);
    }
}

[ApiController]
[Route("api/storefront/orders")]
[Authorize]
public sealed class StorefrontOrdersController(IStorefrontService storefrontService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(RolePermissionCatalog.PosView)]
    public async Task<ActionResult<IReadOnlyList<StorefrontOrderDto>>> GetAll(
        [FromQuery] string? status,
        CancellationToken ct)
        => Ok(await storefrontService.GetOrdersAsync(status, ct));

    [HttpPost("{id:guid}/status")]
    [RequirePermission(RolePermissionCatalog.PosEdit)]
    public async Task<ActionResult<StorefrontOrderDto>> UpdateStatus(
        Guid id,
        [FromBody] UpdateStorefrontOrderStatusRequest request,
        CancellationToken ct)
        => Ok(await storefrontService.UpdateStatusAsync(id, request, ct));

    [HttpPost("{id:guid}/convert")]
    [RequirePermission(RolePermissionCatalog.PosEdit)]
    public async Task<ActionResult<InvoiceDetailDto>> ConvertToInvoice(
        Guid id,
        [FromBody] ConvertStorefrontOrderRequest request,
        CancellationToken ct)
        => Ok(await storefrontService.ConvertToInvoiceAsync(id, request, ct));
}
