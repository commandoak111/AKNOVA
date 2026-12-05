using System.Text;
using Aknova.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/webhooks")]
public sealed class WebhooksController(ITenantSubscriptionService subscriptionService) : ControllerBase
{
    [HttpPost("razorpay")]
    [AllowAnonymous]
    [EnableRateLimiting("public-submit")]
    [RequestSizeLimit(65_536)]
    public async Task<IActionResult> RazorpayWebhook(CancellationToken ct)
    {
        using var reader = new StreamReader(Request.Body, Encoding.UTF8);
        var rawBody = await reader.ReadToEndAsync(ct);

        var providedSig = Request.Headers.TryGetValue("X-Razorpay-Signature", out var signatureValues)
            ? signatureValues.ToString()
            : null;

        var result = await subscriptionService.ProcessRazorpayWebhookAsync(rawBody, providedSig, ct);
        return Ok(result);
    }
}
