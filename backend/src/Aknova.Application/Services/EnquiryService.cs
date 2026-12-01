using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IEnquiryService
{
    Task<EnquiryDto> CreateAsync(CreateEnquiryRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<EnquiryDto>> GetAllAsync(CancellationToken ct = default);
    Task<EnquiryDto> UpdateStatusAsync(Guid id, UpdateEnquiryStatusRequest request, CancellationToken ct = default);
}

public sealed class EnquiryService(IAppDbContext db, IAuditService auditService) : IEnquiryService
{
    public async Task<EnquiryDto> CreateAsync(CreateEnquiryRequest request, CancellationToken ct = default)
    {
        var enquiry = new Enquiry
        {
            EnquiryType = request.EnquiryType,
            Name = request.Name.Trim(),
            Email = request.Email.Trim().ToLowerInvariant(),
            Phone = request.Phone.Trim(),
            CompanyName = request.CompanyName?.Trim(),
            SelectedPackage = request.SelectedPackage?.Trim(),
            Message = request.Message.Trim(),
            Status = EnquiryStatus.New
        };

        db.Enquiries.Add(enquiry);
        await db.SaveChangesAsync(ct);

        return Map(enquiry);
    }

    public async Task<IReadOnlyList<EnquiryDto>> GetAllAsync(CancellationToken ct = default)
    {
        var items = await db.Enquiries
            .OrderByDescending(e => e.CreatedAt)
            .ToListAsync(ct);

        return items.Select(Map).ToList();
    }

    public async Task<EnquiryDto> UpdateStatusAsync(Guid id, UpdateEnquiryStatusRequest request, CancellationToken ct = default)
    {
        var enquiry = await db.Enquiries.FirstOrDefaultAsync(e => e.Id == id, ct)
            ?? throw new NotFoundException("Enquiry not found.");

        var oldStatus = enquiry.Status.ToString();
        enquiry.Status = request.Status;
        enquiry.AdminNotes = request.AdminNotes?.Trim();

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync(
            "EnquiryUpdated",
            nameof(Enquiry),
            enquiry.Id.ToString(),
            new { Status = oldStatus },
            new { Status = enquiry.Status.ToString(), enquiry.AdminNotes },
            null,
            ct);

        return Map(enquiry);
    }

    private static EnquiryDto Map(Enquiry e) => new(
        e.Id,
        e.EnquiryType.ToString(),
        e.Name,
        e.Email,
        e.Phone,
        e.CompanyName,
        e.SelectedPackage,
        e.Message,
        e.Status.ToString(),
        e.AdminNotes,
        e.CreatedAt);
}

