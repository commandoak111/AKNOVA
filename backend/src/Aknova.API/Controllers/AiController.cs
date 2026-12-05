using Aknova.API.Security;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/ai")]
[Authorize]
[RequireFeature("ai")]
public sealed class AiController(
    IAiAssistantService aiService,
    ITenantContext tenantContext,
    ITenantReadCache readCache) : ControllerBase
{
    [HttpGet("insights")]
    [RequirePermission(RolePermissionCatalog.InventoryView)]
    public async Task<ActionResult<AiInsightsDto>> GetInsights(CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        return Ok(await readCache.GetOrCreateAsync(
            businessId,
            $"ai:insights:{tenantContext.UserId:N}",
            TimeSpan.FromSeconds(45),
            () => aiService.GetInsightsAsync(ct)));
    }

    [HttpPost("ask")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<ActionResult<AiChatResponse>> Ask(
        [FromBody] AiChatRequest request,
        CancellationToken ct)
        => Ok(await aiService.AskAsync(request.Question, ct));

    [HttpPost("pos-recommendations")]
    [RequirePermission(RolePermissionCatalog.PosView)]
    public async Task<ActionResult<IReadOnlyList<AiPosRecommendationDto>>> GetPosRecommendations(
        [FromBody] AiPosRecommendationRequest request,
        CancellationToken ct)
        => Ok(await aiService.GetPosRecommendationsAsync(request.CartProductIds, ct));

    [HttpPost("parse-order")]
    [RequirePermission(RolePermissionCatalog.PosView)]
    public async Task<ActionResult<AiParsedOrderResultDto>> ParseOrder(
        [FromBody] AiOrderParseRequest request,
        CancellationToken ct)
        => Ok(await aiService.ParseNaturalOrderAsync(request.Text, ct));
}
