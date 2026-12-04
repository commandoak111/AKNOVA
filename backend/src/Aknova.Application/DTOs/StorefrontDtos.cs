using System.ComponentModel.DataAnnotations;

namespace Aknova.Application.DTOs;

public sealed record PublicStoreCatalogDto(
    string Slug,
    string BusinessName,
    string Phone,
    string City,
    string State,
    string CurrencyCode,
    string? UpiId,
    IReadOnlyList<BranchDto> Branches,
    IReadOnlyList<CategoryDto> Categories,
    IReadOnlyList<ProductDto> Products
);

public sealed record PlaceStorefrontOrderItemRequest(
    [Required] Guid ProductId,
    [Range(0.001, 100000)] decimal Quantity
);

public sealed record PlaceStorefrontOrderRequest(
    [Required, MaxLength(140)] string CustomerName,
    [Required, MaxLength(25)] string CustomerPhone,
    [EmailAddress, MaxLength(180)] string? CustomerEmail = null,
    [MaxLength(350)] string? DeliveryAddress = null,
    [MaxLength(400)] string? Notes = null,
    Guid? BranchId = null,
    [Required, MinLength(1)] IReadOnlyList<PlaceStorefrontOrderItemRequest> Items = null!
);

public sealed record StorefrontOrderItemDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    decimal Quantity,
    decimal UnitPrice,
    decimal TaxRate,
    decimal LineTotal
);

public sealed record StorefrontOrderDto(
    Guid Id,
    string OrderNumber,
    string CustomerName,
    string CustomerPhone,
    string? CustomerEmail,
    string? DeliveryAddress,
    string? Notes,
    string Status,
    decimal TotalAmount,
    DateTime CreatedAt,
    Guid? BranchId,
    string? BranchName,
    Guid? ConvertedInvoiceId,
    IReadOnlyList<StorefrontOrderItemDto> Items
);

public sealed record UpdateStorefrontOrderStatusRequest(
    [Required, MaxLength(20)] string Status
);

public sealed record ConvertStorefrontOrderRequest(
    IReadOnlyList<CreateInvoicePaymentRequest>? Payments = null
);
