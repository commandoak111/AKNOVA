using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/webhooks")]
public sealed class WebhooksController(
    IAppDbContext db,
    IPaymentGatewaySettings gateway,
    IAuditService auditService,
    IRealtimeEventBus? eventBus = null) : ControllerBase
{
    [HttpPost("razorpay")]
    [AllowAnonymous]
    public async Task<IActionResult> RazorpayWebhook(CancellationToken ct)
    {
        var secret = !string.IsNullOrWhiteSpace(gateway.RazorpayWebhookSecret)
            ? gateway.RazorpayWebhookSecret
            : gateway.RazorpayKeySecret;

        if (string.IsNullOrWhiteSpace(secret))
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Razorpay webhook secret is not configured." });

        using var reader = new StreamReader(Request.Body, Encoding.UTF8);
        var rawBody = await reader.ReadToEndAsync(ct);

        if (!Request.Headers.TryGetValue("X-Razorpay-Signature", out var signatureValues))
            return Unauthorized(new { message = "Missing Razorpay webhook signature." });

        var providedSig = signatureValues.ToString().Trim();
        var computedBytes = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(rawBody));
        var computedHex = Convert.ToHexString(computedBytes).ToLowerInvariant();

        if (!CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(computedHex),
                Encoding.UTF8.GetBytes(providedSig.ToLowerInvariant())))
        {
            return Unauthorized(new { message = "Invalid Razorpay webhook signature." });
        }

        using var doc = JsonDocument.Parse(rawBody);
        var root = doc.RootElement;
        var eventName = root.TryGetProperty("event", out var evtEl) ? evtEl.GetString() : null;
        if (!string.Equals(eventName, "payment.captured", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(eventName, "order.paid", StringComparison.OrdinalIgnoreCase))
        {
            return Ok(new { ignored = true, eventName });
        }

        if (!root.TryGetProperty("payload", out var payloadEl) ||
            !payloadEl.TryGetProperty("payment", out var payWrap) ||
            !payWrap.TryGetProperty("entity", out var payEntity))
        {
            return Ok(new { ignored = true });
        }

        var orderId = payEntity.TryGetProperty("order_id", out var oidEl) ? oidEl.GetString() : null;
        var paymentId = payEntity.TryGetProperty("id", out var pidEl) ? pidEl.GetString() : null;
        if (string.IsNullOrWhiteSpace(orderId))
            return Ok(new { ignored = true });

        var subPayment = await db.SubscriptionPayments
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(p => p.ProviderOrderId == orderId, ct);

        if (subPayment is null)
            return Ok(new { ignored = true, orderId });

        var expectedPaise = (long)Math.Round(subPayment.Amount * 100m, MidpointRounding.AwayFromZero);
        var paidPaise = payEntity.TryGetProperty("amount", out var amtEl) && amtEl.TryGetInt64(out var parsedAmt) ? parsedAmt : -1L;
        var paidCurrency = payEntity.TryGetProperty("currency", out var curEl) ? curEl.GetString() : null;
        if (paidPaise < expectedPaise || !string.Equals(paidCurrency, subPayment.Currency, StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Webhook payment amount or currency mismatch." });
        }

        if (!string.Equals(subPayment.Status, "Paid", StringComparison.OrdinalIgnoreCase))
        {
            subPayment.Status = "Paid";
            subPayment.ProviderPaymentId = paymentId;
            subPayment.PaidAt = DateTime.UtcNow;

            var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Code == subPayment.PlanCode, ct);
            if (plan is not null)
            {
                var sub = await db.Subscriptions
                    .IgnoreQueryFilters()
                    .OrderByDescending(s => s.CreatedAt)
                    .FirstOrDefaultAsync(s => s.BusinessId == subPayment.BusinessId, ct);

                if (sub is not null)
                {
                    sub.PlanId = plan.Id;
                    sub.Status = SubscriptionStatus.Active;
                    sub.StartDate = DateTime.UtcNow;
                    sub.EndDate = DateTime.UtcNow.AddMonths(1);
                    sub.AmountPaid = plan.MonthlyPrice;
                }
                else
                {
                    db.Subscriptions.Add(new Subscription
                    {
                        BusinessId = subPayment.BusinessId,
                        PlanId = plan.Id,
                        Status = SubscriptionStatus.Active,
                        StartDate = DateTime.UtcNow,
                        EndDate = DateTime.UtcNow.AddMonths(1),
                        AmountPaid = plan.MonthlyPrice,
                        AutoRenew = true
                    });
                }
            }

            await db.SaveChangesAsync(ct);
            await auditService.LogAsync("SubscriptionActivatedViaWebhook", nameof(SubscriptionPayment), subPayment.Id.ToString(),
                null, new { subPayment.PlanCode, orderId, paymentId }, subPayment.BusinessId, ct);
            eventBus?.Publish(subPayment.BusinessId, "subscription.updated", new { subPayment.PlanCode, Status = "Active" });
        }

        return Ok(new { received = true, orderId });
    }
}
