using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IPurchaseService
{
    Task<IReadOnlyList<SupplierDto>> GetSuppliersAsync(string? search, CancellationToken ct = default);
    Task<SupplierDto> CreateSupplierAsync(SaveSupplierRequest request, CancellationToken ct = default);
    Task<SupplierDto> UpdateSupplierAsync(Guid id, SaveSupplierRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<PurchaseBillDto>> GetPurchaseBillsAsync(CancellationToken ct = default);
    Task<PurchaseBillDto> CreatePurchaseBillAsync(CreatePurchaseBillRequest request, CancellationToken ct = default);
    Task<PurchaseBillDto> PayPurchaseBillAsync(Guid billId, PaySupplierBillRequest request, CancellationToken ct = default);
}

public interface IExpenseService
{
    Task<IReadOnlyList<ExpenseDto>> GetExpensesAsync(DateTime? fromDate, DateTime? toDate, CancellationToken ct = default);
    Task<ExpenseDto> CreateExpenseAsync(CreateExpenseRequest request, CancellationToken ct = default);
    Task DeleteExpenseAsync(Guid id, CancellationToken ct = default);
}

public interface IQuotationService
{
    Task<IReadOnlyList<QuotationDto>> GetQuotationsAsync(CancellationToken ct = default);
    Task<QuotationDto> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<QuotationDto> CreateAsync(CreateQuotationRequest request, CancellationToken ct = default);
    Task<InvoiceDetailDto> ConvertToInvoiceAsync(Guid id, ConvertQuotationRequest request, CancellationToken ct = default);
    Task<QuotationDto> CancelAsync(Guid id, CancellationToken ct = default);
    Task<(byte[] Content, string FileName)> GetPdfAsync(Guid id, CancellationToken ct = default);
}

public interface IShiftService
{
    Task<CurrentShiftSummaryDto> GetCurrentSummaryAsync(CancellationToken ct = default);
    Task<ShiftCloseDto> CloseShiftAsync(CloseShiftRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<ShiftCloseDto>> GetHistoryAsync(CancellationToken ct = default);
    Task<(byte[] Content, string FileName)> GetPdfAsync(Guid id, CancellationToken ct = default);
}

/// <summary>
/// Manages suppliers, purchase bill inward stock updates, weighted/latest cost pricing, and vendor payables.
/// </summary>
public sealed class PurchaseService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : IPurchaseService
{
    public async Task<IReadOnlyList<SupplierDto>> GetSuppliersAsync(string? search, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var query = db.Suppliers.Include(s => s.PurchaseBills).AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(s => s.Name.ToLower().Contains(term) || s.Phone.Contains(term));
        }

        var list = await query.OrderBy(s => s.Name).ToListAsync(ct);
        return list.Select(MapSupplier).ToList();
    }

    public async Task<SupplierDto> CreateSupplierAsync(SaveSupplierRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var supplier = new Supplier
        {
            BusinessId = businessId,
            Name = request.Name.Trim(),
            Phone = request.Phone.Trim(),
            Email = request.Email?.Trim(),
            Gstin = request.Gstin?.Trim().ToUpperInvariant(),
            Address = request.Address?.Trim(),
            IsActive = request.IsActive
        };

        db.Suppliers.Add(supplier);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("SupplierCreated", nameof(Supplier), supplier.Id.ToString(), null,
            new { supplier.Name, supplier.Phone }, businessId, ct);

        return MapSupplier(supplier);
    }

    public async Task<SupplierDto> UpdateSupplierAsync(Guid id, SaveSupplierRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var supplier = await db.Suppliers.Include(s => s.PurchaseBills).FirstOrDefaultAsync(s => s.Id == id, ct)
            ?? throw new NotFoundException("Supplier not found.");

        supplier.Name = request.Name.Trim();
        supplier.Phone = request.Phone.Trim();
        supplier.Email = request.Email?.Trim();
        supplier.Gstin = request.Gstin?.Trim().ToUpperInvariant();
        supplier.Address = request.Address?.Trim();
        supplier.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("SupplierUpdated", nameof(Supplier), supplier.Id.ToString(), null,
            new { supplier.Name, supplier.IsActive }, businessId, ct);

        return MapSupplier(supplier);
    }

    public async Task<IReadOnlyList<PurchaseBillDto>> GetPurchaseBillsAsync(CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var bills = await db.PurchaseBills
            .Include(b => b.Supplier)
            .Include(b => b.Items)
            .OrderByDescending(b => b.BillDate)
            .Take(150)
            .ToListAsync(ct);

        return bills.Select(MapBill).ToList();
    }

    public async Task<PurchaseBillDto> CreatePurchaseBillAsync(CreatePurchaseBillRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        if (request.Items is null || request.Items.Count == 0)
            throw new DomainException("Add at least one item to record a purchase bill.");

        var supplier = await db.Suppliers.FirstOrDefaultAsync(s => s.Id == request.SupplierId && s.IsActive, ct)
            ?? throw new NotFoundException("Selected supplier not found or inactive.");

        var productIds = request.Items.Select(i => i.ProductId).Distinct().ToList();
        var products = await db.Products.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
        if (products.Count != productIds.Count)
            throw new DomainException("One or more purchase products were not found.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var count = await db.PurchaseBills.CountAsync(ct);
        var billNumber = string.IsNullOrWhiteSpace(request.BillNumber)
            ? $"PUR-{DateTime.UtcNow:yyyyMMdd}-{count + 1:D4}"
            : request.BillNumber.Trim().ToUpperInvariant();

        var bill = new PurchaseBill
        {
            BusinessId = businessId,
            SupplierId = supplier.Id,
            CreatedByUserId = userId,
            BillNumber = billNumber,
            BillDate = DateTime.UtcNow,
            Notes = request.Notes?.Trim()
        };

        decimal subtotal = 0m;
        decimal taxTotal = 0m;

        foreach (var reqItem in request.Items)
        {
            var prod = products[reqItem.ProductId];
            var lineSub = Math.Round(reqItem.Quantity * reqItem.UnitCost, 2, MidpointRounding.AwayFromZero);
            var lineTax = Math.Round(lineSub * (reqItem.TaxRate / 100m), 2, MidpointRounding.AwayFromZero);
            var lineTotal = lineSub + lineTax;

            subtotal += lineSub;
            taxTotal += lineTax;

            prod.CurrentStock += reqItem.Quantity;
            if (reqItem.UnitCost > 0)
                prod.CostPrice = reqItem.UnitCost;
            var batchNo = string.IsNullOrWhiteSpace(reqItem.BatchNumber) ? $"LOT-{DateTime.UtcNow:yyMMdd}" : reqItem.BatchNumber.Trim();
            if (reqItem.ExpiryDate.HasValue && (!prod.ExpiryDate.HasValue || reqItem.ExpiryDate.Value < prod.ExpiryDate.Value))
            {
                prod.BatchNumber = batchNo;
                prod.ExpiryDate = reqItem.ExpiryDate.Value;
            }
            else if (string.IsNullOrWhiteSpace(prod.BatchNumber))
            {
                prod.BatchNumber = batchNo;
                if (reqItem.ExpiryDate.HasValue)
                    prod.ExpiryDate = reqItem.ExpiryDate.Value;
            }

            var billLine = new PurchaseBillItem
            {
                BusinessId = businessId,
                PurchaseBillId = bill.Id,
                ProductId = prod.Id,
                ProductNameSnapshot = prod.Name,
                Quantity = reqItem.Quantity,
                UnitCost = reqItem.UnitCost,
                TaxRate = reqItem.TaxRate,
                TaxAmount = lineTax,
                LineTotal = lineTotal,
                BatchNumber = batchNo,
                ExpiryDate = reqItem.ExpiryDate
            };
            bill.Items.Add(billLine);

            db.ProductBatches.Add(new ProductBatch
            {
                BusinessId = businessId,
                ProductId = prod.Id,
                BatchNumber = batchNo,
                ExpiryDate = reqItem.ExpiryDate,
                CostPrice = reqItem.UnitCost > 0 ? reqItem.UnitCost : prod.CostPrice,
                RemainingQuantity = reqItem.Quantity,
                PurchaseBillItemId = billLine.Id
            });

            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                ProductId = prod.Id,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Purchase,
                QuantityDelta = reqItem.Quantity,
                StockAfter = prod.CurrentStock,
                ReferenceType = "PurchaseBill",
                ReferenceId = bill.Id,
                Notes = $"Purchase {billNumber} from {supplier.Name}"
            });
        }

        var grandTotal = Math.Round(subtotal + taxTotal, 2, MidpointRounding.AwayFromZero);
        if (request.PaidAmount > grandTotal + 0.01m)
            throw new DomainException("Paid amount cannot exceed purchase bill total.");

        var paidAmount = Math.Min(grandTotal, Math.Round(request.PaidAmount, 2));
        var dueAmount = Math.Max(0m, grandTotal - paidAmount);

        bill.Subtotal = subtotal;
        bill.TaxAmount = taxTotal;
        bill.GrandTotal = grandTotal;
        bill.PaidAmount = paidAmount;
        bill.DueAmount = dueAmount;
        bill.Status = dueAmount <= 0.01m
            ? InvoiceStatus.Paid
            : paidAmount > 0m ? InvoiceStatus.PartiallyPaid : InvoiceStatus.Credit;

        db.PurchaseBills.Add(bill);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("PurchaseBillCreated", nameof(PurchaseBill), bill.Id.ToString(), null,
            new { bill.BillNumber, Supplier = supplier.Name, bill.GrandTotal, bill.DueAmount }, businessId, ct);

        await tx.CommitAsync(ct);

        bill.Supplier = supplier;
        return MapBill(bill);
    }

    public async Task<PurchaseBillDto> PayPurchaseBillAsync(Guid billId, PaySupplierBillRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var bill = await db.PurchaseBills
            .Include(b => b.Supplier)
            .Include(b => b.Items)
            .FirstOrDefaultAsync(b => b.Id == billId, ct)
            ?? throw new NotFoundException("Purchase bill not found.");

        if (bill.DueAmount <= 0.01m)
            throw new DomainException("This purchase bill is already fully settled.");

        var apply = Math.Min(bill.DueAmount, Math.Round(request.Amount, 2));
        bill.PaidAmount += apply;
        bill.DueAmount = Math.Max(0m, bill.GrandTotal - bill.PaidAmount);
        bill.Status = bill.DueAmount <= 0.01m ? InvoiceStatus.Paid : InvoiceStatus.PartiallyPaid;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("SupplierBillPaid", nameof(PurchaseBill), bill.Id.ToString(), null,
            new { bill.BillNumber, Paid = apply, RemainingDue = bill.DueAmount }, businessId, ct);

        return MapBill(bill);
    }

    private static SupplierDto MapSupplier(Supplier s)
    {
        var bills = s.PurchaseBills;
        return new SupplierDto(
            s.Id,
            s.Name,
            s.Phone,
            s.Email,
            s.Gstin,
            s.Address,
            s.IsActive,
            bills.Count,
            bills.Sum(b => b.GrandTotal),
            bills.Sum(b => b.DueAmount));
    }

    private static PurchaseBillDto MapBill(PurchaseBill b) => new(
        b.Id,
        b.SupplierId,
        b.Supplier?.Name ?? "Supplier",
        b.BillNumber,
        b.BillDate,
        b.Status.ToString(),
        b.Subtotal,
        b.TaxAmount,
        b.GrandTotal,
        b.PaidAmount,
        b.DueAmount,
        b.Notes,
        b.Items.Select(i => new PurchaseBillItemDto(
            i.Id, i.ProductId, i.ProductNameSnapshot, i.Quantity, i.UnitCost,
            i.TaxRate, i.TaxAmount, i.LineTotal, i.BatchNumber, i.ExpiryDate)).ToList());
}

/// <summary>
/// Manages operating store expenses deducted from gross profit for net P&amp;L and cash register reconciliation.
/// </summary>
public sealed class ExpenseService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : IExpenseService
{
    public async Task<IReadOnlyList<ExpenseDto>> GetExpensesAsync(DateTime? fromDate, DateTime? toDate, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var query = db.Expenses.Include(e => e.CreatedByUser).AsQueryable();

        if (fromDate.HasValue)
        {
            var start = DateTime.SpecifyKind(fromDate.Value.Date, DateTimeKind.Utc);
            query = query.Where(e => e.ExpenseDate >= start);
        }

        if (toDate.HasValue)
        {
            var end = DateTime.SpecifyKind(toDate.Value.Date.AddDays(1), DateTimeKind.Utc);
            query = query.Where(e => e.ExpenseDate < end);
        }

        var list = await query.OrderByDescending(e => e.ExpenseDate).Take(200).ToListAsync(ct);
        return list.Select(e => new ExpenseDto(
            e.Id,
            e.Category.ToString(),
            e.Description,
            e.Amount,
            e.PaymentMethod.ToString(),
            e.ExpenseDate,
            e.Notes,
            e.CreatedByUser?.FullName ?? "Staff")).ToList();
    }

    public async Task<ExpenseDto> CreateExpenseAsync(CreateExpenseRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var expense = new Expense
        {
            BusinessId = businessId,
            CreatedByUserId = userId,
            Category = request.Category,
            Description = request.Description.Trim(),
            Amount = Math.Round(request.Amount, 2),
            PaymentMethod = request.PaymentMethod,
            ExpenseDate = request.ExpenseDate?.ToUniversalTime() ?? DateTime.UtcNow,
            Notes = request.Notes?.Trim()
        };

        db.Expenses.Add(expense);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("ExpenseRecorded", nameof(Expense), expense.Id.ToString(), null,
            new { expense.Category, expense.Description, expense.Amount, expense.PaymentMethod }, businessId, ct);

        var userName = await db.Users.Where(u => u.Id == userId).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Staff";
        return new ExpenseDto(
            expense.Id,
            expense.Category.ToString(),
            expense.Description,
            expense.Amount,
            expense.PaymentMethod.ToString(),
            expense.ExpenseDate,
            expense.Notes,
            userName);
    }

    public async Task DeleteExpenseAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var expense = await db.Expenses.FirstOrDefaultAsync(e => e.Id == id, ct)
            ?? throw new NotFoundException("Expense not found.");

        db.Expenses.Remove(expense);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("ExpenseDeleted", nameof(Expense), id.ToString(),
            new { expense.Description, expense.Amount }, null, businessId, ct);
    }
}

/// <summary>
/// Manages non-stock-deducting customer quotations and 1-click conversion into sales invoices.
/// </summary>
public sealed class QuotationService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService,
    IBillingService billingService,
    IInvoicePdfService? pdfService = null) : IQuotationService
{
    public async Task<IReadOnlyList<QuotationDto>> GetQuotationsAsync(CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var list = await db.Quotations
            .Include(q => q.Customer)
            .Include(q => q.Items)
            .OrderByDescending(q => q.QuotationDate)
            .Take(150)
            .ToListAsync(ct);

        return list.Select(MapQuotation).ToList();
    }

    public async Task<QuotationDto> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var q = await db.Quotations
            .Include(x => x.Customer)
            .Include(x => x.Items)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("Quotation not found.");

        return MapQuotation(q);
    }

    public async Task<QuotationDto> CreateAsync(CreateQuotationRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var settings = await db.BusinessSettings.FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not configured.");

        Customer? customer = null;
        if (request.CustomerId.HasValue)
        {
            customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == request.CustomerId.Value, ct)
                ?? throw new NotFoundException("Selected customer not found.");
        }

        var productIds = request.Items.Select(i => i.ProductId).Distinct().ToList();
        var products = await db.Products.Where(p => productIds.Contains(p.Id) && p.IsActive).ToDictionaryAsync(p => p.Id, ct);
        if (products.Count != productIds.Count)
            throw new DomainException("One or more quotation products were not found.");

        var calcInputs = request.Items.Select(reqItem =>
        {
            var prod = products[reqItem.ProductId];
            return new LineCalcInput(prod.Id, prod.Name, prod.HsnSacCode, reqItem.Quantity, prod.SellingPrice, reqItem.DiscountAmount, prod.TaxRate);
        }).ToList();

        var applyTax = settings.IsGstRegistered || settings.DefaultTaxRate > 0 || products.Values.Any(p => p.TaxRate > 0);
        var calc = InvoiceCalculator.Calculate(calcInputs, request.DiscountAmount, applyTax, settings.DefaultTaxRate, settings.IsTaxInclusive);

        var count = await db.Quotations.CountAsync(ct);
        var quoteNo = $"QTN-{DateTime.UtcNow:yyyyMMdd}-{count + 1:D4}";
        var localToday = TimeZoneHelper.GetLocalToday(TimeZoneHelper.Resolve(settings.TimeZoneId));

        var quote = new Quotation
        {
            BusinessId = businessId,
            CustomerId = customer?.Id,
            CreatedByUserId = userId,
            QuotationNumber = quoteNo,
            QuotationDate = DateTime.UtcNow,
            ValidUntil = localToday.AddDays(request.ValidDays),
            Status = QuotationStatus.Open,
            Subtotal = calc.Subtotal,
            DiscountAmount = calc.DiscountAmount,
            TaxAmount = calc.TaxAmount,
            GrandTotal = calc.GrandTotal,
            Notes = request.Notes?.Trim(),
            Customer = customer
        };

        foreach (var line in calc.Lines)
        {
            quote.Items.Add(new QuotationItem
            {
                BusinessId = businessId,
                QuotationId = quote.Id,
                ProductId = line.ProductId,
                ProductNameSnapshot = line.ProductName,
                Quantity = line.Quantity,
                UnitPrice = line.UnitPrice,
                DiscountAmount = line.DiscountAmount,
                TaxRate = line.TaxRate,
                TaxAmount = line.TaxAmount,
                LineTotal = line.LineTotal
            });
        }

        db.Quotations.Add(quote);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("QuotationCreated", nameof(Quotation), quote.Id.ToString(), null,
            new { quote.QuotationNumber, quote.GrandTotal }, businessId, ct);

        return MapQuotation(quote);
    }

    public async Task<InvoiceDetailDto> ConvertToInvoiceAsync(Guid id, ConvertQuotationRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var quote = await db.Quotations
            .Include(q => q.Items)
            .FirstOrDefaultAsync(q => q.Id == id, ct)
            ?? throw new NotFoundException("Quotation not found.");

        if (quote.Status == QuotationStatus.Converted)
            throw new DomainException("This quotation has already been converted to an invoice.");
        if (quote.Status == QuotationStatus.Cancelled)
            throw new DomainException("Cannot convert a cancelled quotation.");

        var itemDiscounts = quote.Items.Sum(i => i.DiscountAmount);
        var invoiceDiscount = Math.Max(0m, quote.DiscountAmount - itemDiscounts);
        var payments = request.Payments is { Count: > 0 }
            ? request.Payments
            : new[] { new CreateInvoicePaymentRequest(PaymentMethod.Cash, quote.GrandTotal, $"From {quote.QuotationNumber}") };

        var createdInvoice = await billingService.CreateInvoiceAsync(new CreateInvoiceRequest(
            quote.CustomerId,
            invoiceDiscount,
            string.IsNullOrWhiteSpace(quote.Notes) ? $"Converted from {quote.QuotationNumber}" : $"{quote.Notes} ({quote.QuotationNumber})",
            quote.Items.Select(i => new CreateInvoiceItemRequest(i.ProductId, i.Quantity, i.DiscountAmount)).ToList(),
            payments), ct);

        quote.Status = QuotationStatus.Converted;
        quote.ConvertedInvoiceId = createdInvoice.Id;
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("QuotationConverted", nameof(Quotation), quote.Id.ToString(), null,
            new { quote.QuotationNumber, createdInvoice.InvoiceNumber }, businessId, ct);

        return createdInvoice;
    }

    public async Task<QuotationDto> CancelAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var quote = await db.Quotations.Include(q => q.Customer).Include(q => q.Items)
            .FirstOrDefaultAsync(q => q.Id == id, ct)
            ?? throw new NotFoundException("Quotation not found.");

        if (quote.Status == QuotationStatus.Converted)
            throw new DomainException("Converted quotations cannot be cancelled.");

        quote.Status = QuotationStatus.Cancelled;
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("QuotationCancelled", nameof(Quotation), quote.Id.ToString(), null,
            new { quote.QuotationNumber }, businessId, ct);

        return MapQuotation(quote);
    }

    public async Task<(byte[] Content, string FileName)> GetPdfAsync(Guid id, CancellationToken ct = default)
    {
        if (pdfService is null)
            throw new DomainException("PDF service unavailable.");

        var businessId = tenantContext.RequireBusinessId();
        var q = await db.Quotations.Include(x => x.Customer).Include(x => x.Items)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("Quotation not found.");
        var settings = await db.BusinessSettings.FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");
        var unitLookup = await db.Products
            .Where(p => q.Items.Select(i => i.ProductId).Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => p.Unit, ct);

        var bytes = pdfService.GenerateQuotationPdf(new QuotationPdfData(
            settings.BusinessDisplayName,
            settings.Address,
            settings.Phone,
            settings.Email,
            settings.IsGstRegistered,
            settings.Gstin,
            settings.TaxLabel,
            settings.InvoiceFooterNote,
            q.QuotationNumber,
            q.QuotationDate,
            q.ValidUntil,
            q.Status.ToString(),
            q.Customer?.Name ?? "Walk-in Customer",
            q.Customer?.Phone,
            q.Subtotal,
            q.DiscountAmount,
            q.TaxAmount,
            q.GrandTotal,
            q.Notes,
            q.Items.Select(i => new InvoicePdfLineItem(
                i.ProductNameSnapshot,
                null,
                i.Quantity,
                unitLookup.GetValueOrDefault(i.ProductId, "PCS"),
                i.UnitPrice,
                i.DiscountAmount,
                i.TaxRate,
                i.TaxAmount,
                i.LineTotal)).ToList()));

        return (bytes, $"{q.QuotationNumber}.pdf");
    }

    private static QuotationDto MapQuotation(Quotation q) => new(
        q.Id,
        q.QuotationNumber,
        q.QuotationDate,
        q.ValidUntil,
        q.Status.ToString(),
        q.CustomerId,
        q.Customer?.Name ?? "Walk-in Customer",
        q.Customer?.Phone,
        q.Subtotal,
        q.DiscountAmount,
        q.TaxAmount,
        q.GrandTotal,
        q.Notes,
        q.ConvertedInvoiceId,
        q.Items.Select(i => new QuotationItemDto(
            i.Id, i.ProductId, i.ProductNameSnapshot, i.Quantity,
            i.UnitPrice, i.DiscountAmount, i.TaxRate, i.TaxAmount, i.LineTotal)).ToList());
}

/// <summary>
/// Computes live drawer cash reconciliation since the last shift close and records immutable Z-report close entries.
/// </summary>
public sealed class ShiftService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService,
    IInvoicePdfService? pdfService = null) : IShiftService
{
    public async Task<CurrentShiftSummaryDto> GetCurrentSummaryAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var tzId = await db.BusinessSettings
            .Where(s => s.BusinessId == businessId)
            .Select(s => s.TimeZoneId)
            .FirstOrDefaultAsync(ct);
        var tz = TimeZoneHelper.Resolve(tzId);
        var (todayStartUtc, _) = TimeZoneHelper.GetLocalDayRangeUtc(TimeZoneHelper.GetLocalToday(tz), tz);

        var lastClose = await db.ShiftCloses
            .OrderByDescending(s => s.ClosedAt)
            .FirstOrDefaultAsync(ct);

        var periodStartUtc = lastClose?.ClosedAt ?? todayStartUtc;

        var payments = await db.Payments
            .Include(p => p.Invoice)
            .Where(p => p.PaidAt >= periodStartUtc && p.Invoice.Status != InvoiceStatus.Cancelled)
            .ToListAsync(ct);

        var directCash = payments
            .Where(p => p.PaymentMethod == PaymentMethod.Cash && p.PaidAt <= p.Invoice.InvoiceDate.AddMinutes(1))
            .Sum(p => p.Amount);
        var creditCash = payments
            .Where(p => p.PaymentMethod == PaymentMethod.Cash && p.PaidAt > p.Invoice.InvoiceDate.AddMinutes(1))
            .Sum(p => p.Amount);
        var upiSales = payments.Where(p => p.PaymentMethod == PaymentMethod.UPI).Sum(p => p.Amount);
        var cardSales = payments.Where(p => p.PaymentMethod == PaymentMethod.Card).Sum(p => p.Amount);

        var cashExpenses = await db.Expenses
            .Where(e => e.ExpenseDate >= periodStartUtc && e.PaymentMethod == PaymentMethod.Cash)
            .SumAsync(e => (decimal?)e.Amount, ct) ?? 0m;

        // Cash refunds equal actual collected payments subsequently reduced by item returns on paid invoices.
        var returnedInvoices = await db.Invoices
            .Include(i => i.Payments)
            .Where(i => i.UpdatedAt >= periodStartUtc && i.ReturnedAmount > 0m)
            .ToListAsync(ct);

        var cashRefunds = returnedInvoices.Sum(i =>
        {
            var totalCollected = i.Payments.Sum(p => p.Amount);
            return Math.Max(0m, totalCollected - i.PaidAmount);
        });

        var netBeforeFloat = Math.Round((directCash + creditCash) - cashExpenses - cashRefunds, 2);

        return new CurrentShiftSummaryDto(
            periodStartUtc,
            Math.Round(directCash, 2),
            Math.Round(upiSales, 2),
            Math.Round(cardSales, 2),
            Math.Round(creditCash, 2),
            Math.Round(cashRefunds, 2),
            Math.Round(cashExpenses, 2),
            netBeforeFloat,
            lastClose?.ClosedAt,
            lastClose?.CountedCash);
    }

    public async Task<ShiftCloseDto> CloseShiftAsync(CloseShiftRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var summary = await GetCurrentSummaryAsync(ct);
        var openingFloat = Math.Round(request.OpeningFloat, 2);
        var counted = Math.Round(request.CountedCash, 2);
        var expected = Math.Round(openingFloat + summary.NetExpectedCashBeforeFloat, 2);
        var variance = Math.Round(counted - expected, 2);

        var close = new ShiftClose
        {
            BusinessId = businessId,
            ClosedByUserId = userId,
            OpenedAt = summary.PeriodStartUtc,
            ClosedAt = DateTime.UtcNow,
            OpeningFloat = openingFloat,
            CashSales = summary.CashSales,
            UpiSales = summary.UpiSales,
            CardSales = summary.CardSales,
            CreditCollectedCash = summary.CreditCollectedCash,
            CashRefunds = summary.CashRefunds,
            CashExpenses = summary.CashExpenses,
            ExpectedCash = expected,
            CountedCash = counted,
            Variance = variance,
            Notes = request.Notes?.Trim()
        };

        db.ShiftCloses.Add(close);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("ShiftClosed", nameof(ShiftClose), close.Id.ToString(), null,
            new { expected, counted, variance }, businessId, ct);

        var userName = await db.Users.Where(u => u.Id == userId).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Staff";
        return new ShiftCloseDto(
            close.Id,
            close.OpenedAt,
            close.ClosedAt,
            userName,
            close.OpeningFloat,
            close.CashSales,
            close.UpiSales,
            close.CardSales,
            close.CreditCollectedCash,
            close.CashRefunds,
            close.CashExpenses,
            close.ExpectedCash,
            close.CountedCash,
            close.Variance,
            close.Notes);
    }

    public async Task<IReadOnlyList<ShiftCloseDto>> GetHistoryAsync(CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var list = await db.ShiftCloses
            .Include(s => s.ClosedByUser)
            .OrderByDescending(s => s.ClosedAt)
            .Take(60)
            .ToListAsync(ct);

        return list.Select(s => new ShiftCloseDto(
            s.Id,
            s.OpenedAt,
            s.ClosedAt,
            s.ClosedByUser?.FullName ?? "Staff",
            s.OpeningFloat,
            s.CashSales,
            s.UpiSales,
            s.CardSales,
            s.CreditCollectedCash,
            s.CashRefunds,
            s.CashExpenses,
            s.ExpectedCash,
            s.CountedCash,
            s.Variance,
            s.Notes)).ToList();
    }

    public async Task<(byte[] Content, string FileName)> GetPdfAsync(Guid id, CancellationToken ct = default)
    {
        if (pdfService is null)
            throw new DomainException("PDF service unavailable.");

        var businessId = tenantContext.RequireBusinessId();
        var s = await db.ShiftCloses.Include(x => x.ClosedByUser)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("Shift close record not found.");
        var settings = await db.BusinessSettings.FirstOrDefaultAsync(x => x.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");

        var bytes = pdfService.GenerateShiftReportPdf(new ShiftClosePdfData(
            settings.BusinessDisplayName,
            settings.Address,
            settings.Phone,
            s.OpenedAt,
            s.ClosedAt,
            s.ClosedByUser?.FullName ?? "Staff",
            s.OpeningFloat,
            s.CashSales,
            s.UpiSales,
            s.CardSales,
            s.CreditCollectedCash,
            s.CashRefunds,
            s.CashExpenses,
            s.ExpectedCash,
            s.CountedCash,
            s.Variance,
            s.Notes));

        return (bytes, $"z-report-{s.ClosedAt:yyyyMMdd-HHmm}.pdf");
    }
}
