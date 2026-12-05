using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Domain.Exceptions;

namespace Aknova.Infrastructure.Payments;

public sealed class RazorpayOrderGateway : IRazorpayOrderGateway
{
    private static readonly HttpClient SharedClient = new(new SocketsHttpHandler
    {
        PooledConnectionLifetime = TimeSpan.FromMinutes(2)
    })
    {
        Timeout = TimeSpan.FromSeconds(15)
    };

    public async Task<string> CreateOrderAsync(
        string keyId,
        string keySecret,
        string planCode,
        decimal amountInr,
        CancellationToken ct = default)
    {
        var authBytes = Encoding.ASCII.GetBytes($"{keyId}:{keySecret}");
        using var requestMessage = new HttpRequestMessage(HttpMethod.Post, "https://api.razorpay.com/v1/orders");
        requestMessage.Headers.Authorization =
            new AuthenticationHeaderValue("Basic", Convert.ToBase64String(authBytes));

        var amountPaise = (long)Math.Round(amountInr * 100m, MidpointRounding.AwayFromZero);
        var payload = JsonSerializer.Serialize(new
        {
            amount = amountPaise,
            currency = "INR",
            receipt = $"aknova_{planCode}_{Guid.NewGuid():N}"[..32]
        });

        requestMessage.Content = new StringContent(payload, Encoding.UTF8, "application/json");
        using var response = await SharedClient.SendAsync(requestMessage, ct);
        if (!response.IsSuccessStatusCode)
        {
            throw new DomainException("Could not initialize Razorpay checkout order. Please try again shortly.", 502);
        }

        var json = await response.Content.ReadAsStringAsync(ct);
        using var doc = JsonDocument.Parse(json);
        var orderId = doc.RootElement.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
        if (string.IsNullOrWhiteSpace(orderId))
        {
            throw new DomainException("Razorpay returned an invalid checkout order response.", 502);
        }

        return orderId;
    }
}
