using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/ai")]
[Authorize(Roles = RoleNames.AllStoreStaff)]
[RequireFeature("ai")]
public sealed class AiController(IAiAssistantService aiService) : ControllerBase
{
    [HttpGet("insights")]
    public async Task<ActionResult<AiInsightsDto>> GetInsights(CancellationToken ct)
        => Ok(await aiService.GetInsightsAsync(ct));

    [HttpPost("ask")]
    public async Task<ActionResult<AiChatResponse>> Ask(
        [FromBody] AiChatRequest request,
        CancellationToken ct)
        => Ok(await aiService.AskAsync(request.Question, ct));

    [HttpPost("pos-recommendations")]
    public async Task<ActionResult<IReadOnlyList<AiPosRecommendationDto>>> GetPosRecommendations(
        [FromBody] AiPosRecommendationRequest request,
        CancellationToken ct)
        => Ok(await aiService.GetPosRecommendationsAsync(request.CartProductIds, ct));

    [HttpPost("parse-order")]
    public async Task<ActionResult<AiParsedOrderResultDto>> ParseOrder(
        [FromBody] AiOrderParseRequest request,
        CancellationToken ct)
        => Ok(await aiService.ParseNaturalOrderAsync(request.Text, ct));
}
