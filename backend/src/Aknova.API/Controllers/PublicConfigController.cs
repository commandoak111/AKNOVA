using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Aknova.API.Controllers;


[ApiController]
[Route("api/public")]
public sealed class PublicConfigController(
    IPlatformConfigService configService,
    IBillingService billingService) : ControllerBase
{
    [HttpGet("site-config")]
    [AllowAnonymous]
    public async Task<ActionResult<PublicSiteConfigDto>> GetSiteConfig(CancellationToken ct)
        => Ok(await configService.GetPublicSiteConfigAsync(ct));

    [HttpGet("receipt/{token}")]
    [AllowAnonymous]
    [EnableRateLimiting("public-submit")]
    public async Task<ActionResult<InvoiceDetailDto>> GetDigitalReceipt(string token, CancellationToken ct)
        => Ok(await billingService.GetInvoiceByPublicTokenAsync(token, ct));
}

