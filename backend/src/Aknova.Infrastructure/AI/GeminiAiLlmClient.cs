using System.Net.Http.Json;
using System.Text.Json;
using Aknova.Application.Common;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Aknova.Infrastructure.AI;

/// <summary>
/// Optional Gemini API integration used to enrich answers when Ai:GeminiApiKey is configured.
/// Returns null seamlessly when unconfigured or unreachable so deterministic insights always work.
/// </summary>
public sealed class GeminiAiLlmClient(
    IConfiguration configuration,
    ILogger<GeminiAiLlmClient> logger) : IAiLlmClient
{
    private static readonly HttpClient SharedHttpClient = new(new SocketsHttpHandler
    {
        PooledConnectionLifetime = TimeSpan.FromMinutes(2)
    })
    {
        Timeout = TimeSpan.FromSeconds(12)
    };

    public bool IsConfigured => !string.IsNullOrWhiteSpace(configuration["Ai:GeminiApiKey"]);

    public async Task<string?> GenerateTextAsync(
        string systemPrompt,
        string userPrompt,
        CancellationToken ct = default)
    {
        var apiKey = configuration["Ai:GeminiApiKey"];
        if (string.IsNullOrWhiteSpace(apiKey))
            return null;

        var model = configuration["Ai:GeminiModel"];
        if (string.IsNullOrWhiteSpace(model))
            model = "gemini-2.5-flash";

        try
        {
            var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={Uri.EscapeDataString(apiKey)}";
            var payload = new
            {
                systemInstruction = new { parts = new[] { new { text = systemPrompt } } },
                contents = new[] { new { parts = new[] { new { text = userPrompt } } } },
                generationConfig = new { temperature = 0.25, maxOutputTokens = 512 }
            };

            using var response = await SharedHttpClient.PostAsJsonAsync(endpoint, payload, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Gemini API returned HTTP {StatusCode}; falling back to deterministic AI response.", (int)response.StatusCode);
                return null;
            }

            using var doc = await response.Content.ReadFromJsonAsync<JsonDocument>(ct);
            if (doc is null || !doc.RootElement.TryGetProperty("candidates", out var candidates) || candidates.GetArrayLength() == 0)
                return null;

            var first = candidates[0];
            if (first.TryGetProperty("content", out var content) &&
                content.TryGetProperty("parts", out var parts) &&
                parts.GetArrayLength() > 0 &&
                parts[0].TryGetProperty("text", out var textProp))
            {
                return textProp.GetString()?.Trim();
            }

            return null;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Gemini API call failed; using deterministic local AI engine.");
            return null;
        }
    }
}
