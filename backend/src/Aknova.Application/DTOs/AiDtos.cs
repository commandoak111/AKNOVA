using System.ComponentModel.DataAnnotations;

namespace Aknova.Application.DTOs;

public record AiReorderPredictionDto(
    Guid ProductId,
    string ProductName,
    string? Sku,
    string Unit,
    decimal CurrentStock,
    decimal AverageDailyUnits,
    int? EstimatedDaysLeft,
    int SuggestedOrderQty,
    decimal EstimatedRestockCost,
    string Urgency);

public record AiSlowMovingItemDto(
    Guid ProductId,
    string ProductName,
    decimal CurrentStock,
    string Unit,
    decimal LockedCapital,
    int DaysSinceLastSale);

public record AiAlertDto(
    string Severity,
    string Title,
    string Detail,
    string ActionRoute);

public record AiInsightsDto(
    decimal ProjectedNext7DaysRevenue,
    decimal Previous7DaysRevenue,
    decimal WeekOverWeekChangePercent,
    string TrendDirection,
    string? PeakSalesDayLabel,
    decimal AverageBasketValue,
    IReadOnlyList<AiReorderPredictionDto> ReorderPredictions,
    IReadOnlyList<AiSlowMovingItemDto> SlowMovingItems,
    IReadOnlyList<AiAlertDto> Alerts,
    IReadOnlyList<string> ExecutiveSummaryBullets,
    bool LlmEnhanced);

public record AiChatRequest([Required, MaxLength(500)] string Question);

public record AiMetricHighlightDto(string Label, string Value);

public record AiChatResponse(
    string Answer,
    IReadOnlyList<AiMetricHighlightDto> Highlights,
    IReadOnlyList<string> SuggestedFollowUps,
    bool LlmEnhanced);

public record AiOrderParseRequest([Required, MaxLength(4000)] string Text);

public record AiParsedOrderLineDto(
    Guid ProductId,
    string ProductName,
    string? Sku,
    string Unit,
    decimal Quantity,
    decimal UnitPrice,
    decimal AvailableStock,
    double Confidence);

public record AiParsedOrderResultDto(
    IReadOnlyList<AiParsedOrderLineDto> MatchedItems,
    IReadOnlyList<string> UnmatchedLines,
    bool LlmEnhanced);

public record AiPosRecommendationDto(
    Guid ProductId,
    string ProductName,
    string? Sku,
    string Unit,
    decimal SellingPrice,
    decimal CurrentStock,
    string Reason);

public record AiPosRecommendationRequest([Required, MaxLength(50)] IReadOnlyList<Guid> CartProductIds);
