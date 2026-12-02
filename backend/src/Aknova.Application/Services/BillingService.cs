using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IBillingService
{
    Task<InvoiceDetailDto> CreateInvoiceAsync(CreateInvoiceRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<InvoiceSummaryDto>> GetInvoicesAsync(DateTime? fromDate, DateTime? toDate, string? search, Guid? customerId = null, CancellationToken ct = default);
    Task<InvoiceDetailDto> GetInvoiceByIdAsync(Guid id, CancellationToken ct = default);
    Task<InvoiceDetailDto> CancelInvoiceAsync(Guid id, CancelInvoiceRequest request, CancellationToken ct = default);
    Task<(byte[] Content, string FileName)> GetInvoicePdfAsync(Guid id, CancellationToken ct = default);
}

public sealed class BillingService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService,
    IInvoicePdfService pdfService) : IBillingService
{
    public async Task<InvoiceDetailDto> CreateInvoiceAsync(CreateInvoiceRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var settings = await db.BusinessSettings
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not configured.");

        Customer? customer = null;
        if (request.CustomerId.HasValue)
        {
            customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == request.CustomerId.Value, ct)
                ?? throw new NotFoundException("Selected customer not found.");
        }

        // Consolidate duplicate product lines while preserving order
        var groupedItems = request.Items
            .GroupBy(i => i.ProductId)
            .Select(g => new
            {
                ProductId = g.Key,
                Quantity = g.Sum(x => x.Quantity),
                DiscountAmount = g.Sum(x => x.DiscountAmount)
            })
            .ToList();

        var productIds = groupedItems.Select(x => x.ProductId).ToList();
        var products = await db.Products
            .Where(p => productIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, ct);

        var calcInputs = new List<LineCalcInput>(groupedItems.Count);
        foreach (var item in groupedItems)
        {
            if (!products.TryGetValue(item.ProductId, out var product) || !product.IsActive)
                throw new NotFoundException("One or more selected products are unavailable.");

            if (product.CurrentStock < item.Quantity)
            {
                throw new DomainException(
                    $"Insufficient stock for '{product.Name}'. Available: {product.CurrentStock:0.##} {product.Unit}, requested: {item.Quantity:0.##}.");
            }

            calcInputs.Add(new LineCalcInput(
                product.Id,
                product.Name,
                product.HsnSacCode,
                item.Quantity,
                product.SellingPrice,
                item.DiscountAmount,
                product.TaxRate));
        }

        var applyTax = settings.IsGstRegistered || settings.DefaultTaxRate > 0 || products.Values.Any(p => p.TaxRate > 0);
        var calc = InvoiceCalculator.Calculate(
            calcInputs,
            request.InvoiceDiscountAmount,
            applyTax,
            settings.DefaultTaxRate,
            settings.IsTaxInclusive);

        var paymentSum = request.Payments.Sum(p => p.Amount);
        if (paymentSum < 0m)
        {
            throw new DomainException("Payment amount cannot be negative.");
        }

        if (paymentSum > calc.GrandTotal + 0.01m)
        {
            throw new DomainException(
                $"Total payment amount (₹{paymentSum:N2}) cannot exceed invoice grand total (₹{calc.GrandTotal:N2}).");
        }

        var paidAmount = Math.Min(calc.GrandTotal, Math.Round(paymentSum, 2));
        var dueAmount = Math.Max(0m, Math.Round(calc.GrandTotal - paidAmount, 2));
        if (dueAmount <= 0.01m)
        {
            paidAmount = calc.GrandTotal;
            dueAmount = 0m;
        }

        if (dueAmount > 0m && customer is null)
        {
            throw new DomainException("Please select or add a saved customer to allow credit / partial due billing.");
        }

        var status = dueAmount == 0m
            ? InvoiceStatus.Paid
            : paidAmount > 0m
                ? InvoiceStatus.PartiallyPaid
                : InvoiceStatus.Credit;

        var tz = TimeZoneHelper.Resolve(settings.TimeZoneId);
        var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
        var invoiceNumber = $"{settings.InvoicePrefix}-{localNow:yyyyMM}-{settings.NextInvoiceSequence:D4}";
        settings.NextInvoiceSequence += 1;

        var invoice = new Invoice
        {
            BusinessId = businessId,
            CustomerId = customer?.Id,
            CreatedByUserId = userId,
            InvoiceNumber = invoiceNumber,
            InvoiceDate = DateTime.UtcNow,
            Status = status,
            IsGstInvoice = settings.IsGstRegistered,
            Subtotal = calc.Subtotal,
            DiscountAmount = calc.DiscountAmount,
            TaxAmount = calc.TaxAmount,
            GrandTotal = calc.GrandTotal,
            PaidAmount = paidAmount,
            DueAmount = dueAmount,
            Notes = request.Notes?.Trim()
        };

        foreach (var line in calc.Lines)
        {
            invoice.Items.Add(new InvoiceItem
            {
                BusinessId = businessId,
                InvoiceId = invoice.Id,
                ProductId = line.ProductId,
                ProductNameSnapshot = line.ProductName,
                HsnSacSnapshot = line.HsnSac,
                Quantity = line.Quantity,
                UnitPrice = line.UnitPrice,
                DiscountAmount = line.DiscountAmount,
                TaxRate = line.TaxRate,
                TaxAmount = line.TaxAmount,
                LineTotal = line.LineTotal
            });

            var product = products[line.ProductId];
            product.CurrentStock -= line.Quantity;

            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                ProductId = product.Id,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Sale,
                QuantityDelta = -line.Quantity,
                StockAfter = product.CurrentStock,
                ReferenceType = "Invoice",
                ReferenceId = invoice.Id,
                Notes = $"Sold via {invoiceNumber}"
            });
        }

        foreach (var pay in request.Payments)
        {
            invoice.Payments.Add(new Payment
            {
                BusinessId = businessId,
                InvoiceId = invoice.Id,
                PaymentMethod = pay.PaymentMethod,
                Amount = pay.Amount,
                ReferenceNumber = pay.ReferenceNumber?.Trim(),
                PaidAt = DateTime.UtcNow
            });
        }

        db.Invoices.Add(invoice);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync(
            "InvoiceCreated",
            nameof(Invoice),
            invoice.Id.ToString(),
            null,
            new { invoice.InvoiceNumber, invoice.GrandTotal, ItemCount = invoice.Items.Count },
            businessId,
            ct);

        await tx.CommitAsync(ct);

        return await GetInvoiceByIdAsync(invoice.Id, ct);
    }

    public async Task<IReadOnlyList<InvoiceSummaryDto>> GetInvoicesAsync(
        DateTime? fromDate,
        DateTime? toDate,
        string? search,
        Guid? customerId = null,
        CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var query = db.Invoices
            .Include(i => i.Customer)
            .Include(i => i.Payments)
            .AsQueryable();

        if (customerId.HasValue)
        {
            query = query.Where(i => i.CustomerId == customerId.Value);
        }

        if (fromDate.HasValue)
        {
            var fromUtc = DateTime.SpecifyKind(fromDate.Value.Date, DateTimeKind.Utc);
            query = query.Where(i => i.InvoiceDate >= fromUtc);
        }

        if (toDate.HasValue)
        {
            var toUtc = DateTime.SpecifyKind(toDate.Value.Date.AddDays(1), DateTimeKind.Utc);
            query = query.Where(i => i.InvoiceDate < toUtc);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(i =>
                i.InvoiceNumber.ToLower().Contains(term) ||
                (i.Customer != null && (i.Customer.Name.ToLower().Contains(term) || i.Customer.Phone.Contains(term))));
        }

        var items = await query
            .OrderByDescending(i => i.InvoiceDate)
            .Take(250)
            .ToListAsync(ct);

        return items.Select(i => new InvoiceSummaryDto(
            i.Id,
            i.InvoiceNumber,
            i.InvoiceDate,
            i.Status.ToString(),
            i.Customer?.Name ?? "Walk-in Customer",
            i.Customer?.Phone,
            i.Subtotal,
            i.DiscountAmount,
            i.TaxAmount,
            i.GrandTotal,
            string.Join(", ", i.Payments.Select(p => p.PaymentMethod.ToString()).Distinct()),
            i.PaidAmount,
            i.DueAmount,
            i.CustomerId))
            .ToList();
    }

    public async Task<InvoiceDetailDto> GetInvoiceByIdAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        var invoice = await db.Invoices
            .Include(i => i.Customer)
            .Include(i => i.Items)
            .Include(i => i.Payments)
            .FirstOrDefaultAsync(i => i.Id == id, ct)
            ?? throw new NotFoundException("Invoice not found.");

        var settings = await db.BusinessSettings
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");

        return new InvoiceDetailDto(
            invoice.Id,
            invoice.InvoiceNumber,
            invoice.InvoiceDate,
            invoice.Status.ToString(),
            invoice.IsGstInvoice,
            settings.BusinessDisplayName,
            settings.Address,
            settings.Phone,
            settings.Email,
            settings.LogoUrl,
            settings.IsGstRegistered ? settings.Gstin : null,
            settings.TaxLabel,
            settings.InvoiceFooterNote,
            invoice.CustomerId,
            invoice.Customer?.Name ?? "Walk-in Customer",
            invoice.Customer?.Phone,
            invoice.IsGstInvoice ? invoice.Customer?.Gstin : null,
            invoice.Subtotal,
            invoice.DiscountAmount,
            invoice.TaxAmount,
            invoice.GrandTotal,
            invoice.Notes,
            invoice.CancelledAt,
            invoice.CancellationReason,
            invoice.Items.Select(x => new InvoiceItemDto(
                x.Id, x.ProductId, x.ProductNameSnapshot, x.HsnSacSnapshot,
                x.Quantity, x.UnitPrice, x.DiscountAmount, x.TaxRate, x.TaxAmount, x.LineTotal)).ToList(),
            invoice.Payments.Select(p => new InvoicePaymentDto(
                p.Id, p.PaymentMethod.ToString(), p.Amount, p.ReferenceNumber, p.PaidAt)).ToList(),
            invoice.PaidAmount,
            invoice.DueAmount,
            settings.UpiId);
    }

    public async Task<InvoiceDetailDto> CancelInvoiceAsync(Guid id, CancelInvoiceRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var invoice = await db.Invoices
            .Include(i => i.Items)
            .FirstOrDefaultAsync(i => i.Id == id, ct)
            ?? throw new NotFoundException("Invoice not found.");

        if (invoice.Status == InvoiceStatus.Cancelled)
        {
            throw new DomainException("This invoice is already cancelled.");
        }

        var productIds = invoice.Items.Select(x => x.ProductId).Distinct().ToList();
        var products = await db.Products
            .Where(p => productIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, ct);

        foreach (var item in invoice.Items)
        {
            if (products.TryGetValue(item.ProductId, out var product))
            {
                product.CurrentStock += item.Quantity;

                db.StockTransactions.Add(new StockTransaction
                {
                    BusinessId = businessId,
                    ProductId = product.Id,
                    CreatedByUserId = userId,
                    TransactionType = StockTransactionType.SaleCancellation,
                    QuantityDelta = item.Quantity,
                    StockAfter = product.CurrentStock,
                    ReferenceType = "InvoiceCancellation",
                    ReferenceId = invoice.Id,
                    Notes = $"Restored from cancelled {invoice.InvoiceNumber}: {request.Reason.Trim()}"
                });
            }
        }

        var prevStatus = invoice.Status.ToString();
        invoice.Status = InvoiceStatus.Cancelled;
        invoice.DueAmount = 0m;
        invoice.CancelledAt = DateTime.UtcNow;
        invoice.CancelledByUserId = userId;
        invoice.CancellationReason = request.Reason.Trim();

        await db.SaveChangesAsync(ct);

        await auditService.LogAsync(
            "InvoiceCancelled",
            nameof(Invoice),
            invoice.Id.ToString(),
            new { Status = prevStatus },
            new { Status = nameof(InvoiceStatus.Cancelled), invoice.CancellationReason },
            businessId,
            ct);

        await tx.CommitAsync(ct);

        return await GetInvoiceByIdAsync(invoice.Id, ct);
    }

    public async Task<(byte[] Content, string FileName)> GetInvoicePdfAsync(Guid id, CancellationToken ct = default)
    {
        var detail = await GetInvoiceByIdAsync(id, ct);
        var productUnits = await db.Products
            .Where(p => detail.Items.Select(i => i.ProductId).Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => p.Unit, ct);

        var pdfData = new InvoicePdfData(
            detail.BusinessName,
            detail.BusinessAddress,
            detail.BusinessPhone,
            detail.BusinessEmail,
            detail.BusinessLogoUrl,
            detail.IsGstInvoice,
            detail.BusinessGstin,
            detail.TaxLabel,
            detail.InvoiceFooterNote,
            detail.InvoiceNumber,
            detail.InvoiceDate,
            detail.Status,
            detail.CustomerName,
            detail.CustomerPhone,
            detail.CustomerGstin,
            detail.Subtotal,
            detail.DiscountAmount,
            detail.TaxAmount,
            detail.GrandTotal,
            detail.Items.Select(i => new InvoicePdfLineItem(
                i.ProductName,
                i.HsnSac,
                i.Quantity,
                productUnits.GetValueOrDefault(i.ProductId, "PCS"),
                i.UnitPrice,
                i.DiscountAmount,
                i.TaxRate,
                i.TaxAmount,
                i.LineTotal)).ToList(),
            detail.Payments.Select(p => new InvoicePdfPayment(p.PaymentMethod, p.Amount, p.ReferenceNumber)).ToList(),
            detail.PaidAmount,
            detail.DueAmount);

        var bytes = pdfService.GenerateInvoicePdf(pdfData);
        return (bytes, $"{detail.InvoiceNumber}.pdf");
    }
}

