using System.ComponentModel.DataAnnotations;
using Aknova.Domain.Enums;

namespace Aknova.Application.DTOs;

public sealed record CreateEnquiryRequest(
    [Required] EnquiryType EnquiryType,
    [Required, MaxLength(120)] string Name,
    [Required, EmailAddress, MaxLength(180)] string Email,
    [Required, MaxLength(25)] string Phone,
    [MaxLength(150)] string? CompanyName,
    [MaxLength(120)] string? SelectedPackage,
    [Required, MinLength(10), MaxLength(2000)] string Message
);

public sealed record EnquiryDto(
    Guid Id,
    string EnquiryType,
    string Name,
    string Email,
    string Phone,
    string? CompanyName,
    string? SelectedPackage,
    string Message,
    string Status,
    string? AdminNotes,
    DateTime CreatedAt
);

public sealed record UpdateEnquiryStatusRequest(
    [Required] EnquiryStatus Status,
    [MaxLength(1000)] string? AdminNotes
);

