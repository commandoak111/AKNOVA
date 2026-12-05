using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/subscriptions")]
[Authorize]
public sealed class SubscriptionsController(ITenantSubscriptionService subscriptionService) : ControllerBase
{
    [HttpGet("current")]
    [RequirePermission(RolePermissionCatalog.SettingsView)]
    public async Task<ActionResult<TenantSubscriptionDto>> GetCurrent(CancellationToken ct)
        => Ok(await subscriptionService.GetCurrentAsync(ct));

    [HttpGet("plans")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<SubscriptionPlanDto>>> GetPlans(CancellationToken ct)
        => Ok(await subscriptionService.GetAvailablePlansAsync(ct));

    [HttpPost("change-plan")]
    [RequirePermission(RolePermissionCatalog.SettingsEdit)]
    public async Task<ActionResult<TenantSubscriptionDto>> ChangePlan(
        [FromBody] ChangePlanRequest request,
        CancellationToken ct)
        => Ok(await subscriptionService.ChangePlanAsync(request, ct));

    [HttpPost("checkout")]
    [RequirePermission(RolePermissionCatalog.SettingsEdit)]
    public async Task<ActionResult<CheckoutOrderDto>> CreateCheckout(
        [FromBody] CreateCheckoutRequest request,
        CancellationToken ct)
        => Ok(await subscriptionService.CreateCheckoutAsync(request, ct));

    [HttpPost("verify-payment")]
    [RequirePermission(RolePermissionCatalog.SettingsEdit)]
    public async Task<ActionResult<TenantSubscriptionDto>> VerifyPayment(
        [FromBody] VerifySubscriptionPaymentRequest request,
        CancellationToken ct)
        => Ok(await subscriptionService.VerifyPaymentAsync(request, ct));

    [HttpGet("payments")]
    [RequirePermission(RolePermissionCatalog.SettingsView)]
    public async Task<ActionResult<IReadOnlyList<SubscriptionPaymentDto>>> GetPayments(CancellationToken ct)
        => Ok(await subscriptionService.GetPaymentsAsync(ct));
}

