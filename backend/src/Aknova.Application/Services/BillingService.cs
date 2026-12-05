using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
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
    Task<IReadOnlyList<InvoiceSummaryDto>> GetInvoicesAsync(DateTime? fromDate, DateTime? toDate, string? search, Guid? customerId = null, Guid? branchId = null, CancellationToken ct = default, int? skip = null, int? take = null);
    Task<InvoiceDetailDto> GetInvoiceByIdAsync(Guid id, CancellationToken ct = default);
    Task<InvoiceDetailDto> GetInvoiceByPublicTokenAsync(string token, CancellationToken ct = default);
    Task<InvoiceDetailDto> CancelInvoiceAsync(Guid id, CancelInvoiceRequest request, CancellationToken ct = default);
    Task<InvoiceDetailDto> ReturnItemsAsync(Guid id, ReturnInvoiceRequest request, CancellationToken ct = default);
    Task<InvoiceDetailDto> GenerateIrnAsync(Guid id, CancellationToken ct = default);
    Task<InvoiceDetailDto> AttachEWayBillAsync(Guid id, AttachEWayBillRequest request, CancellationToken ct = default);
    Task<(byte[] Content, string FileName)> GetInvoicePdfAsync(Guid id, CancellationToken ct = default);
    Task<EmailInvoicePdfResultDto> EmailInvoicePdfAsync(Guid id, EmailInvoicePdfRequest request, CancellationToken ct = default);
}

public sealed class BillingService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService,
    IInvoicePdfService pdfService,
    IRealtimeEventBus? eventBus = null,
    IEmailSender? emailSender = null) : IBillingService
{
    public async Task<InvoiceDetailDto> CreateInvoiceAsync(CreateInvoiceRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var ownsTx = db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await db.Database.BeginTransactionAsync(ct) : null;

        var settings = await db.BusinessSettings
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not configured.");

        Customer? customer = null;
        if (request.CustomerId.HasValue)
        {
            customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == request.CustomerId.Value, ct)
                ?? throw new NotFoundException("Selected customer not found.");
        }

        // Separate catalog lines (consolidating identical product + override rate) from custom non-inventory charge lines
        var catalogGroups = request.Items
            .Where(i => i.ProductId.HasValue)
            .GroupBy(i => new { ProductId = i.ProductId!.Value, i.UnitPrice })
            .Select(g => new
            {
                g.Key.ProductId,
                OverrideUnitPrice = g.Key.UnitPrice,
                Quantity = g.Sum(x => x.Quantity),
                DiscountAmount = g.Sum(x => x.DiscountAmount)
            })
            .ToList();

        var customLines = request.Items
            .Where(i => !i.ProductId.HasValue)
            .ToList();

        var productIds = catalogGroups.Select(x => x.ProductId).Distinct().ToList();
        var products = await db.Products
            .Where(p => productIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, ct);

        foreach (var prodGroup in catalogGroups.GroupBy(x => x.ProductId))
        {
            if (!products.TryGetValue(prodGroup.Key, out var prod) || !prod.IsActive)
                throw new NotFoundException("One or more selected products are unavailable.");

            var totalRequested = prodGroup.Sum(x => x.Quantity);
            if (prod.CurrentStock < totalRequested)
            {
                throw new DomainException(
                    $"Insufficient stock for '{prod.Name}'. Available: {prod.CurrentStock:0.##} {prod.Unit}, requested: {totalRequested:0.##}.");
            }
        }

        var calcInputs = new List<LineCalcInput>(catalogGroups.Count + customLines.Count);
        decimal catalogBaseSubtotal = 0m;
        decimal priceOverrideDiscount = 0m;
        foreach (var item in catalogGroups)
        {
            var product = products[item.ProductId];
            if (item.OverrideUnitPrice is <= 0m)
                throw new DomainException($"Override unit price for '{product.Name}' must be greater than zero.");

            var catalogPrice = (product.WholesalePrice is > 0 &&
                                product.WholesaleMinQty is > 0 &&
                                item.Quantity >= product.WholesaleMinQty.Value)
                ? product.WholesalePrice.Value
                : product.SellingPrice;

            var unitPrice = item.OverrideUnitPrice ?? catalogPrice;
            catalogBaseSubtotal += Math.Round(item.Quantity * catalogPrice, 2);
            if (item.OverrideUnitPrice.HasValue && unitPrice < catalogPrice)
            {
                priceOverrideDiscount += Math.Round((catalogPrice - unitPrice) * item.Quantity, 2);
            }

            calcInputs.Add(new LineCalcInput(
                product.Id,
                product.Name,
                product.HsnSacCode,
                item.Quantity,
                unitPrice,
                item.DiscountAmount,
                product.TaxRate));
        }

        foreach (var custom in customLines)
        {
            var customName = custom.CustomName?.Trim();
            if (string.IsNullOrWhiteSpace(customName))
                throw new DomainException("Custom charge or service line items require a description.");

            if (custom.UnitPrice is null or <= 0m)
                throw new DomainException($"Unit price for '{customName}' must be greater than zero.");

            calcInputs.Add(new LineCalcInput(
                null,
                customName,
                "9997",
                custom.Quantity,
                Math.Round(custom.UnitPrice.Value, 2),
                custom.DiscountAmount,
                custom.TaxRate ?? 0m));
        }

        var tz = TimeZoneHelper.Resolve(settings.TimeZoneId);
        var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
        var localToday = DateOnly.FromDateTime(localNow);

        Coupon? appliedCoupon = null;
        decimal couponDiscount = 0m;
        if (!string.IsNullOrWhiteSpace(request.CouponCode))
        {
            var normalizedCode = request.CouponCode.Trim().ToUpperInvariant();
            appliedCoupon = await db.Coupons.FirstOrDefaultAsync(c => c.Code == normalizedCode, ct)
                ?? throw new DomainException($"Coupon code '{normalizedCode}' not found.");

            var preCouponOrderBase = calcInputs.Sum(c => Math.Round(c.Quantity * c.UnitPrice, 2) - c.ItemDiscountAmount);
            var (valid, discountAmt, message) = CouponService.EvaluateCoupon(appliedCoupon, preCouponOrderBase, localToday);
            if (!valid)
                throw new DomainException(message);

            couponDiscount = discountAmt;
            appliedCoupon.UsedCount += 1;
        }

        decimal loyaltyPointsRedeemed = 0m;
        decimal loyaltyDiscount = 0m;
        if (request.RedeemLoyaltyPoints > 0m)
        {
            if (customer is null || !settings.EnableLoyaltyPoints)
                throw new DomainException("Select a saved customer with loyalty rewards enabled to redeem points.");

            if (customer.LoyaltyPoints < request.RedeemLoyaltyPoints)
                throw new DomainException($"Customer only has {customer.LoyaltyPoints:0.##} loyalty points available.");

            loyaltyPointsRedeemed = Math.Round(request.RedeemLoyaltyPoints, 2);
            loyaltyDiscount = Math.Round(loyaltyPointsRedeemed * settings.LoyaltyPointValue, 2);
            customer.LoyaltyPoints = Math.Max(0m, customer.LoyaltyPoints - loyaltyPointsRedeemed);
        }

        var applyTax = settings.IsGstRegistered || settings.DefaultTaxRate > 0 || products.Values.Any(p => p.TaxRate > 0) || calcInputs.Any(c => c.ProductTaxRate > 0);
        var calc = InvoiceCalculator.Calculate(
            calcInputs,
            request.InvoiceDiscountAmount + loyaltyDiscount + couponDiscount,
            applyTax,
            settings.DefaultTaxRate,
            settings.IsTaxInclusive,
            settings.EnableAutoRoundOff);

        // Enforce cashier discount limit unless Manager/Owner role or valid Manager PIN is supplied (coupon & loyalty excluded)
        // Also counts downward catalog UnitPrice overrides so price overrides cannot bypass discount caps.
        var isCashierOnly = !tenantContext.Roles.Contains(RoleNames.BusinessOwner)
            && !tenantContext.Roles.Contains(RoleNames.Manager)
            && !tenantContext.Roles.Contains(RoleNames.SuperAdmin);
        var manualDiscount = Math.Max(0m, calc.DiscountAmount - loyaltyDiscount - couponDiscount) + priceOverrideDiscount;
        var discountBase = Math.Max(calc.Subtotal, catalogBaseSubtotal);
        var discountPercent = discountBase > 0m ? (manualDiscount / discountBase) * 100m : 0m;
        if (isCashierOnly && discountPercent > settings.MaxCashierDiscountPercent)
        {
            var validPin = SecretHashHelper.VerifySecret(settings.ManagerOverridePin, request.ManagerPin);
            if (!validPin)
            {
                throw new DomainException(
                    $"Discount ({discountPercent:0.#}%) exceeds cashier limit ({settings.MaxCashierDiscountPercent:0.#}%). Enter Manager Override PIN.");
            }
        }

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

        var isInterState = settings.IsGstRegistered
            && !string.IsNullOrWhiteSpace(settings.Gstin)
            && !string.IsNullOrWhiteSpace(customer?.Gstin)
            && settings.Gstin.Trim().Length >= 2
            && customer.Gstin.Trim().Length >= 2
            && !settings.Gstin.Trim()[..2].Equals(customer.Gstin.Trim()[..2], StringComparison.OrdinalIgnoreCase);

        decimal loyaltyPointsEarned = 0m;
        if (customer is not null && settings.EnableLoyaltyPoints && settings.LoyaltyEarnPer100 > 0m && calc.GrandTotal > 0m)
        {
            loyaltyPointsEarned = Math.Round((calc.GrandTotal / 100m) * settings.LoyaltyEarnPer100, 2);
            customer.LoyaltyPoints += loyaltyPointsEarned;
        }

        var invoiceNumber = $"{settings.InvoicePrefix}-{localNow:yyyyMM}-{settings.NextInvoiceSequence:D4}";
        settings.NextInvoiceSequence += 1;

        var assignedBranchId = await BranchStockSync.GetAssignedBranchIdAsync(db, tenantContext, businessId, ct);
        if (assignedBranchId.HasValue && request.BranchId.HasValue && request.BranchId.Value != assignedBranchId.Value)
        {
            throw new ForbiddenAppException("Your staff account is restricted to its assigned store branch.");
        }
        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, businessId, assignedBranchId ?? request.BranchId, ct);
        var branchStocks = await BranchStockSync.LoadBranchStocksAsync(db, branch.Id, productIds, ct);

        var invoice = new Invoice
        {
            BusinessId = businessId,
            BranchId = branch.Id,
            CustomerId = customer?.Id,
            CreatedByUserId = userId,
            InvoiceNumber = invoiceNumber,
            InvoiceDate = DateTime.UtcNow,
            Status = status,
            IsGstInvoice = settings.IsGstRegistered,
            IsInterState = isInterState,
            PublicToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(12)).ToLowerInvariant(),
            LoyaltyPointsEarned = loyaltyPointsEarned,
            LoyaltyPointsRedeemed = loyaltyPointsRedeemed,
            LoyaltyDiscountAmount = loyaltyDiscount,
            RoundOffAmount = calc.RoundOffAmount,
            CouponCode = appliedCoupon?.Code,
            CouponDiscountAmount = couponDiscount,
            Subtotal = calc.Subtotal,
            DiscountAmount = calc.DiscountAmount,
            TaxAmount = calc.TaxAmount,
            GrandTotal = calc.GrandTotal,
            PaidAmount = paidAmount,
            DueAmount = dueAmount,
            Notes = request.Notes?.Trim()
        };

        // Load active batches sorted FEFO (earliest expiry first) for lot-wise stock deduction
        var activeBatches = productIds.Count > 0
            ? await db.ProductBatches
                .Where(b => productIds.Contains(b.ProductId) && b.RemainingQuantity > 0m)
                .OrderBy(b => b.ExpiryDate ?? DateOnly.MaxValue)
                .ThenBy(b => b.CreatedAt)
                .ToListAsync(ct)
            : [];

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

            if (!line.ProductId.HasValue)
            {
                continue;
            }

            var product = products[line.ProductId.Value];
            var priorStock = product.CurrentStock;
            product.CurrentStock -= line.Quantity;

            BranchStockSync.AdjustBranchStock(
                db, businessId, branch, branchStocks, product.Id, product.Name, -line.Quantity, priorStock,
                enforceBranchStockCheck: request.BranchId.HasValue || assignedBranchId.HasValue);

            var toDeduct = line.Quantity;
            var prodBatches = activeBatches.Where(b => b.ProductId == product.Id && b.RemainingQuantity > 0m).ToList();
            foreach (var batch in prodBatches)
            {
                if (toDeduct <= 0m) break;
                var take = Math.Min(batch.RemainingQuantity, toDeduct);
                batch.RemainingQuantity -= take;
                toDeduct -= take;
            }

            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                BranchId = branch.Id,
                ProductId = product.Id,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Sale,
                QuantityDelta = -line.Quantity,
                StockAfter = product.CurrentStock,
                ReferenceType = "Invoice",
                ReferenceId = invoice.Id,
                Notes = $"Sold via {invoiceNumber} ({branch.Code})"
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

        if (tx is not null) await tx.CommitAsync(ct);

        eventBus?.Publish(businessId, "invoice.created", new { invoice.Id, invoice.InvoiceNumber, invoice.GrandTotal, invoice.BranchId });
        return await GetInvoiceByIdAsync(invoice.Id, ct);
    }

    public async Task<IReadOnlyList<InvoiceSummaryDto>> GetInvoicesAsync(
        DateTime? fromDate,
        DateTime? toDate,
        string? search,
        Guid? customerId = null,
        Guid? branchId = null,
        CancellationToken ct = default,
        int? skip = null,
        int? take = null)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);

        var query = db.Invoices
            .AsNoTracking()
            .AsQueryable();

        if (effectiveBranchId.HasValue)
        {
            var isDefaultBranch = await db.Branches.AsNoTracking()
                .AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);
            query = query.Where(i => i.BranchId == effectiveBranchId.Value || (isDefaultBranch && i.BranchId == null));
        }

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
            .ApplyPaging(skip, take ?? 250, defaultTake: 250)
            .Select(i => new
            {
                i.Id,
                i.InvoiceNumber,
                i.InvoiceDate,
                Status = i.Status.ToString(),
                CustomerName = i.Customer != null ? i.Customer.Name : "Walk-in Customer",
                CustomerPhone = i.Customer != null ? i.Customer.Phone : null,
                i.Subtotal,
                i.DiscountAmount,
                i.TaxAmount,
                i.GrandTotal,
                PaymentMethods = i.Payments.Select(p => p.PaymentMethod).ToList(),
                i.PaidAmount,
                i.DueAmount,
                i.CustomerId,
                i.ReturnedAmount,
                i.BranchId,
                BranchName = i.Branch != null ? i.Branch.Name : null,
                i.RoundOffAmount,
                i.CouponDiscountAmount,
                i.CouponCode
            })
            .ToListAsync(ct);

        return items.Select(i => new InvoiceSummaryDto(
            i.Id,
            i.InvoiceNumber,
            i.InvoiceDate,
            i.Status,
            i.CustomerName,
            i.CustomerPhone,
            i.Subtotal,
            i.DiscountAmount,
            i.TaxAmount,
            i.GrandTotal,
            string.Join(", ", i.PaymentMethods.Select(m => m.ToString()).Distinct()),
            i.PaidAmount,
            i.DueAmount,
            i.CustomerId,
            i.ReturnedAmount,
            i.BranchId,
            i.BranchName,
            i.RoundOffAmount,
            i.CouponDiscountAmount,
            i.CouponCode))
            .ToList();
    }

    public async Task<InvoiceDetailDto> GetInvoiceByIdAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        var invoice = await db.Invoices
            .Include(i => i.Branch)
            .Include(i => i.Customer)
            .Include(i => i.Items)
            .Include(i => i.Payments)
            .FirstOrDefaultAsync(i => i.Id == id, ct)
            ?? throw new NotFoundException("Invoice not found.");

        await BranchStockSync.EnsureEntityBranchAccessAsync(db, tenantContext, businessId, invoice.BranchId, ct);

        if (string.IsNullOrWhiteSpace(invoice.PublicToken))
        {
            invoice.PublicToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(12)).ToLowerInvariant();
            await db.SaveChangesAsync(ct);
        }

        var settings = await db.BusinessSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");

        return MapInvoiceDetail(invoice, settings);
    }

    public async Task<InvoiceDetailDto> GetInvoiceByPublicTokenAsync(string token, CancellationToken ct = default)
    {
        var cleanToken = token?.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(cleanToken))
            throw new NotFoundException("Digital receipt not found.");

        var invoice = await db.Invoices
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Include(i => i.Branch)
            .Include(i => i.Customer)
            .Include(i => i.Items)
            .Include(i => i.Payments)
            .FirstOrDefaultAsync(i => i.PublicToken == cleanToken, ct)
            ?? throw new NotFoundException("Digital receipt not found.");

        var settings = await db.BusinessSettings
            .IgnoreQueryFilters()
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.BusinessId == invoice.BusinessId, ct)
            ?? throw new NotFoundException("Business details unavailable.");

        var dto = MapInvoiceDetail(invoice, settings);
        return dto with
        {
            CustomerId = null,
            CustomerPhone = PhoneMaskHelper.Mask(dto.CustomerPhone),
            Notes = null,
            CancellationReason = null
        };
    }

    private static InvoiceDetailDto MapInvoiceDetail(Invoice invoice, BusinessSettings settings) => new(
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
            x.Quantity, x.UnitPrice, x.DiscountAmount, x.TaxRate, x.TaxAmount, x.LineTotal, x.ReturnedQuantity)).ToList(),
        invoice.Payments.Select(p => new InvoicePaymentDto(
            p.Id, p.PaymentMethod.ToString(), p.Amount, p.ReferenceNumber, p.PaidAt)).ToList(),
        invoice.PaidAmount,
        invoice.DueAmount,
        settings.UpiId,
        invoice.ReturnedAmount,
        invoice.PublicToken,
        invoice.IsInterState,
        invoice.LoyaltyPointsEarned,
        invoice.LoyaltyPointsRedeemed,
        invoice.LoyaltyDiscountAmount,
        invoice.BranchId,
        invoice.Branch?.Name,
        invoice.Irn,
        invoice.AckNumber,
        invoice.SignedQrPayload,
        invoice.EWayBillNumber,
        invoice.RoundOffAmount,
        invoice.CouponCode,
        invoice.CouponDiscountAmount);

    public async Task<InvoiceDetailDto> CancelInvoiceAsync(Guid id, CancelInvoiceRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var ownsTx = db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await db.Database.BeginTransactionAsync(ct) : null;

        var invoice = await db.Invoices
            .Include(i => i.Items)
            .FirstOrDefaultAsync(i => i.Id == id, ct)
            ?? throw new NotFoundException("Invoice not found.");

        await BranchStockSync.EnsureEntityBranchAccessAsync(db, tenantContext, businessId, invoice.BranchId, ct);

        if (invoice.Status == InvoiceStatus.Cancelled)
        {
            throw new DomainException("This invoice is already cancelled.");
        }

        var productIds = invoice.Items.Where(x => x.ProductId.HasValue).Select(x => x.ProductId!.Value).Distinct().ToList();
        var products = productIds.Count > 0
            ? await db.Products.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct)
            : new Dictionary<Guid, Product>();

        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, businessId, invoice.BranchId, ct);
        var branchStocks = await BranchStockSync.LoadBranchStocksAsync(db, branch.Id, productIds, ct);
        var restoredQuantities = new Dictionary<Guid, decimal>();

        foreach (var item in invoice.Items)
        {
            var remainingQty = Math.Max(0m, item.Quantity - item.ReturnedQuantity);
            if (remainingQty > 0m && item.ProductId.HasValue && products.TryGetValue(item.ProductId.Value, out var product))
            {
                var priorStock = product.CurrentStock;
                product.CurrentStock += remainingQty;
                item.ReturnedQuantity = item.Quantity;
                restoredQuantities[product.Id] = restoredQuantities.GetValueOrDefault(product.Id, 0m) + remainingQty;

                BranchStockSync.AdjustBranchStock(
                    db, businessId, branch, branchStocks, product.Id, product.Name, remainingQty, priorStock, enforceBranchStockCheck: false);

                db.StockTransactions.Add(new StockTransaction
                {
                    BusinessId = businessId,
                    BranchId = branch.Id,
                    ProductId = product.Id,
                    CreatedByUserId = userId,
                    TransactionType = StockTransactionType.SaleCancellation,
                    QuantityDelta = remainingQty,
                    StockAfter = product.CurrentStock,
                    ReferenceType = "InvoiceCancellation",
                    ReferenceId = invoice.Id,
                    Notes = $"Restored from cancelled {invoice.InvoiceNumber}: {request.Reason.Trim()}"
                });
            }
        }

        await RestoreProductBatchesAsync(restoredQuantities, ct);

        if (invoice.CustomerId.HasValue && (invoice.LoyaltyPointsEarned > 0m || invoice.LoyaltyPointsRedeemed > 0m))
        {
            var customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == invoice.CustomerId.Value, ct);
            if (customer is not null)
            {
                customer.LoyaltyPoints = Math.Max(0m, Math.Round(
                    customer.LoyaltyPoints + invoice.LoyaltyPointsRedeemed - invoice.LoyaltyPointsEarned, 2));
            }
        }

        if (!string.IsNullOrWhiteSpace(invoice.CouponCode))
        {
            var usedCoupon = await db.Coupons.FirstOrDefaultAsync(c => c.Code == invoice.CouponCode, ct);
            if (usedCoupon is not null && usedCoupon.UsedCount > 0)
            {
                usedCoupon.UsedCount -= 1;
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

        if (tx is not null) await tx.CommitAsync(ct);

        eventBus?.Publish(businessId, "invoice.cancelled", new { invoice.Id, invoice.InvoiceNumber, invoice.BranchId });
        return await GetInvoiceByIdAsync(invoice.Id, ct);
    }

    public async Task<InvoiceDetailDto> ReturnItemsAsync(Guid id, ReturnInvoiceRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        if (request.Items is null || request.Items.Count == 0)
            throw new DomainException("Select at least one item quantity to return.");

        var ownsTx = db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await db.Database.BeginTransactionAsync(ct) : null;

        var invoice = await db.Invoices
            .Include(i => i.Items)
            .FirstOrDefaultAsync(i => i.Id == id, ct)
            ?? throw new NotFoundException("Invoice not found.");

        await BranchStockSync.EnsureEntityBranchAccessAsync(db, tenantContext, businessId, invoice.BranchId, ct);

        if (invoice.Status == InvoiceStatus.Cancelled)
            throw new DomainException("Cannot process partial return on a cancelled invoice.");

        var itemMap = invoice.Items.ToDictionary(i => i.Id);
        var groupedReturns = request.Items
            .GroupBy(r => r.InvoiceItemId)
            .Select(g => new { InvoiceItemId = g.Key, Quantity = g.Sum(x => x.Quantity) })
            .Where(g => g.Quantity > 0m)
            .ToList();

        if (groupedReturns.Count == 0)
            throw new DomainException("Return quantity must be greater than zero.");

        var productIds = invoice.Items.Where(x => x.ProductId.HasValue).Select(x => x.ProductId!.Value).Distinct().ToList();
        var products = productIds.Count > 0
            ? await db.Products.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct)
            : new Dictionary<Guid, Product>();

        decimal totalRefundValue = 0m;
        var reason = request.Reason.Trim();
        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, businessId, invoice.BranchId, ct);
        var branchStocks = await BranchStockSync.LoadBranchStocksAsync(db, branch.Id, productIds, ct);
        var restoredQuantities = new Dictionary<Guid, decimal>();

        foreach (var reqItem in groupedReturns)
        {
            if (!itemMap.TryGetValue(reqItem.InvoiceItemId, out var invItem))
                throw new NotFoundException("Returned invoice line item not found.");

            var returnable = invItem.Quantity - invItem.ReturnedQuantity;
            if (reqItem.Quantity > returnable + 0.0001m)
            {
                throw new DomainException(
                    $"Cannot return {reqItem.Quantity:0.##} of '{invItem.ProductNameSnapshot}' — only {returnable:0.##} remaining.");
            }

            var returnRatio = invItem.Quantity > 0m ? reqItem.Quantity / invItem.Quantity : 0m;
            var lineRefund = Math.Round(invItem.LineTotal * returnRatio, 2, MidpointRounding.AwayFromZero);

            invItem.ReturnedQuantity = Math.Min(invItem.Quantity, Math.Round(invItem.ReturnedQuantity + reqItem.Quantity, 3));
            totalRefundValue += lineRefund;

            if (invItem.ProductId.HasValue && products.TryGetValue(invItem.ProductId.Value, out var product))
            {
                var priorStock = product.CurrentStock;
                product.CurrentStock += reqItem.Quantity;
                restoredQuantities[product.Id] = restoredQuantities.GetValueOrDefault(product.Id, 0m) + reqItem.Quantity;

                BranchStockSync.AdjustBranchStock(
                    db, businessId, branch, branchStocks, product.Id, product.Name, reqItem.Quantity, priorStock, enforceBranchStockCheck: false);

                db.StockTransactions.Add(new StockTransaction
                {
                    BusinessId = businessId,
                    BranchId = branch.Id,
                    ProductId = product.Id,
                    CreatedByUserId = userId,
                    TransactionType = StockTransactionType.Return,
                    QuantityDelta = reqItem.Quantity,
                    StockAfter = product.CurrentStock,
                    ReferenceType = "InvoiceReturn",
                    ReferenceId = invoice.Id,
                    Notes = $"Returned {reqItem.Quantity:0.##} from {invoice.InvoiceNumber}: {reason}"
                });
            }
        }

        await RestoreProductBatchesAsync(restoredQuantities, ct);

        // Proportionally reflect invoice-level discount if present
        var netItemSum = invoice.Items.Sum(i => i.LineTotal);
        if (netItemSum > 0m && invoice.GrandTotal < netItemSum)
        {
            var ratio = invoice.GrandTotal / netItemSum;
            totalRefundValue = Math.Round(totalRefundValue * ratio, 2, MidpointRounding.AwayFromZero);
        }

        var maxAllowedReturn = Math.Max(0m, invoice.GrandTotal - invoice.ReturnedAmount);
        totalRefundValue = Math.Min(maxAllowedReturn, totalRefundValue);
        invoice.ReturnedAmount = Math.Round(invoice.ReturnedAmount + totalRefundValue, 2);

        var reduceDue = Math.Min(invoice.DueAmount, totalRefundValue);
        invoice.DueAmount = Math.Max(0m, Math.Round(invoice.DueAmount - reduceDue, 2));
        var cashRefund = Math.Max(0m, Math.Round(totalRefundValue - reduceDue, 2));
        invoice.PaidAmount = Math.Max(0m, Math.Round(invoice.PaidAmount - cashRefund, 2));

        var allReturned = invoice.Items.All(i => i.Quantity - i.ReturnedQuantity <= 0.0001m);
        if (allReturned)
        {
            invoice.Status = InvoiceStatus.Cancelled;
            invoice.DueAmount = 0m;
            invoice.CancelledAt = DateTime.UtcNow;
            invoice.CancelledByUserId = userId;
            invoice.CancellationReason = $"Full return: {reason}";
        }
        else if (invoice.DueAmount <= 0.01m)
        {
            invoice.DueAmount = 0m;
            invoice.Status = InvoiceStatus.Paid;
        }
        else if (invoice.PaidAmount > 0m)
        {
            invoice.Status = InvoiceStatus.PartiallyPaid;
        }

        if (invoice.CustomerId.HasValue && invoice.GrandTotal > 0m &&
            (invoice.LoyaltyPointsEarned > 0m || invoice.LoyaltyPointsRedeemed > 0m))
        {
            var customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == invoice.CustomerId.Value, ct);
            if (customer is not null)
            {
                var returnShare = Math.Min(1m, totalRefundValue / invoice.GrandTotal);
                var earnedClawback = Math.Round(invoice.LoyaltyPointsEarned * returnShare, 2);
                var redeemedRefund = allReturned ? invoice.LoyaltyPointsRedeemed : 0m;
                customer.LoyaltyPoints = Math.Max(0m, Math.Round(customer.LoyaltyPoints + redeemedRefund - earnedClawback, 2));
                if (allReturned)
                {
                    invoice.LoyaltyPointsEarned = 0m;
                    invoice.LoyaltyPointsRedeemed = 0m;
                }
            }
        }

        await db.SaveChangesAsync(ct);

        await auditService.LogAsync(
            "InvoiceReturned",
            nameof(Invoice),
            invoice.Id.ToString(),
            null,
            new { invoice.InvoiceNumber, ReturnValue = totalRefundValue, reason },
            businessId,
            ct);

        if (tx is not null) await tx.CommitAsync(ct);

        eventBus?.Publish(businessId, "invoice.returned", new { invoice.Id, invoice.InvoiceNumber, ReturnValue = totalRefundValue, invoice.BranchId });
        return await GetInvoiceByIdAsync(invoice.Id, ct);
    }

    public async Task<InvoiceDetailDto> GenerateIrnAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var invoice = await db.Invoices
            .Include(i => i.Customer)
            .Include(i => i.Items)
            .FirstOrDefaultAsync(i => i.Id == id, ct)
            ?? throw new NotFoundException("Invoice not found.");

        await BranchStockSync.EnsureEntityBranchAccessAsync(db, tenantContext, businessId, invoice.BranchId, ct);

        if (invoice.Status == InvoiceStatus.Cancelled)
            throw new DomainException("Cannot generate E-Invoice IRN for a cancelled invoice.");

        var settings = await db.BusinessSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Business settings not found.");

        if (!settings.IsGstRegistered || string.IsNullOrWhiteSpace(settings.Gstin))
            throw new DomainException("Enable GST registration and configure your GSTIN in Store Settings before generating an IRN.");

        if (string.IsNullOrWhiteSpace(invoice.Irn))
        {
            var sellerGstin = settings.Gstin.Trim().ToUpperInvariant();
            var fyStart = invoice.InvoiceDate.Month >= 4 ? invoice.InvoiceDate.Year : invoice.InvoiceDate.Year - 1;
            var fy = $"{fyStart}-{(fyStart + 1) % 100:D2}";
            var irnSeed = $"{sellerGstin}|{fy}|INV|{invoice.InvoiceNumber.ToUpperInvariant()}";
            var irnHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(irnSeed))).ToLowerInvariant();
            var ackNo = $"{DateTime.UtcNow:yyMMdd}{Random.Shared.Next(100000000, 999999999)}";
            var mainHsn = invoice.Items.FirstOrDefault()?.HsnSacSnapshot ?? "UNSPECIFIED";
            var ackDate = DateTime.UtcNow;

            var qrPayload = JsonSerializer.Serialize(new
            {
                SellerGstin = sellerGstin,
                BuyerGstin = invoice.Customer?.Gstin ?? "URP",
                DocNo = invoice.InvoiceNumber,
                DocTyp = "INV",
                DocDt = invoice.InvoiceDate.ToString("dd/MM/yyyy"),
                TotInvVal = invoice.GrandTotal,
                ItemCnt = invoice.Items.Count,
                MainHsnCode = mainHsn,
                Irn = irnHash,
                IrnDt = ackDate.ToString("yyyy-MM-dd HH:mm:ss")
            });

            invoice.Irn = irnHash;
            invoice.AckNumber = ackNo;
            invoice.AckDate = ackDate;
            invoice.SignedQrPayload = qrPayload;

            await db.SaveChangesAsync(ct);
            await auditService.LogAsync("EInvoiceIrnGenerated", nameof(Invoice), invoice.Id.ToString(), null,
                new { invoice.InvoiceNumber, invoice.Irn, invoice.AckNumber }, businessId, ct);
        }

        return await GetInvoiceByIdAsync(invoice.Id, ct);
    }

    public async Task<InvoiceDetailDto> AttachEWayBillAsync(Guid id, AttachEWayBillRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var invoice = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id, ct)
            ?? throw new NotFoundException("Invoice not found.");

        await BranchStockSync.EnsureEntityBranchAccessAsync(db, tenantContext, businessId, invoice.BranchId, ct);

        if (invoice.Status == InvoiceStatus.Cancelled)
            throw new DomainException("Cannot attach an E-Waybill to a cancelled invoice.");

        var ewb = request.EWayBillNumber.Trim().ToUpperInvariant();
        if (ewb.Length < 6)
            throw new DomainException("Enter a valid E-Waybill number (minimum 6 characters).");

        invoice.EWayBillNumber = ewb;
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("EWayBillAttached", nameof(Invoice), invoice.Id.ToString(), null,
            new { invoice.InvoiceNumber, invoice.EWayBillNumber }, businessId, ct);

        return await GetInvoiceByIdAsync(invoice.Id, ct);
    }

    public async Task<(byte[] Content, string FileName)> GetInvoicePdfAsync(Guid id, CancellationToken ct = default)
    {
        var detail = await GetInvoiceByIdAsync(id, ct);
        var productIds = detail.Items.Where(i => i.ProductId.HasValue).Select(i => i.ProductId!.Value).Distinct().ToList();
        var productUnits = productIds.Count > 0
            ? await db.Products.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Unit, ct)
            : new Dictionary<Guid, string>();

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
                i.ProductId.HasValue ? productUnits.GetValueOrDefault(i.ProductId.Value, "PCS") : "SVC",
                i.UnitPrice,
                i.DiscountAmount,
                i.TaxRate,
                i.TaxAmount,
                i.LineTotal)).ToList(),
            detail.Payments.Select(p => new InvoicePdfPayment(p.PaymentMethod, p.Amount, p.ReferenceNumber)).ToList(),
            detail.PaidAmount,
            detail.DueAmount,
            detail.ReturnedAmount,
            detail.IsInterState,
            detail.RoundOffAmount,
            detail.CouponDiscountAmount,
            detail.CouponCode);

        var bytes = pdfService.GenerateInvoicePdf(pdfData);
        return (bytes, $"{detail.InvoiceNumber}.pdf");
    }

    public async Task<EmailInvoicePdfResultDto> EmailInvoicePdfAsync(Guid id, EmailInvoicePdfRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var detail = await GetInvoiceByIdAsync(id, ct);

        var recipientEmail = request.Email?.Trim();
        if (string.IsNullOrWhiteSpace(recipientEmail) && detail.CustomerId.HasValue)
        {
            recipientEmail = await db.Customers
                .AsNoTracking()
                .Where(c => c.Id == detail.CustomerId.Value)
                .Select(c => c.Email)
                .FirstOrDefaultAsync(ct);
        }

        if (string.IsNullOrWhiteSpace(recipientEmail))
            throw new DomainException("Enter a recipient email address or save one on the customer profile.");

        var (pdfBytes, fileName) = await GetInvoicePdfAsync(id, ct);

        var customNote = string.IsNullOrWhiteSpace(request.Message) ? string.Empty : $"\n\nNote from store:\n{request.Message.Trim()}\n";
        var subject = $"Invoice {detail.InvoiceNumber} from {detail.BusinessName}";
        var body =
            $"Hello {detail.CustomerName},\n\n" +
            $"Please find attached your invoice {detail.InvoiceNumber} dated {detail.InvoiceDate:dd MMM yyyy} for ₹{detail.GrandTotal:N2}.\n" +
            (detail.DueAmount > 0m ? $"Balance Due: ₹{detail.DueAmount:N2}\n" : $"Status: {detail.Status}\n") +
            customNote +
            $"\nRegards,\n{detail.BusinessName}\nPhone: {detail.BusinessPhone}";

        if (emailSender is null)
            throw new DomainException("Email delivery service is unavailable.");

        await emailSender.SendWithAttachmentAsync(
            recipientEmail.Trim(),
            subject,
            body,
            pdfBytes,
            fileName,
            "application/pdf",
            ct);

        await auditService.LogAsync(
            "InvoicePdfEmailed",
            nameof(Invoice),
            id.ToString(),
            null,
            new { detail.InvoiceNumber, RecipientEmail = recipientEmail.Trim(), SmtpConfigured = emailSender.IsConfigured },
            businessId,
            ct);

        var msg = emailSender.IsConfigured
            ? $"Invoice PDF sent to {recipientEmail.Trim()}."
            : $"SMTP is not configured on this server; PDF email to {recipientEmail.Trim()} was logged in dev mode.";

        return new EmailInvoicePdfResultDto(emailSender.IsConfigured, recipientEmail.Trim(), msg);
    }

    private async Task RestoreProductBatchesAsync(
        IReadOnlyDictionary<Guid, decimal> quantitiesToRestore,
        CancellationToken ct)
    {
        if (quantitiesToRestore.Count == 0) return;

        var prodIds = quantitiesToRestore.Keys.ToList();
        var batches = await db.ProductBatches
            .Where(b => prodIds.Contains(b.ProductId))
            .OrderByDescending(b => b.ExpiryDate ?? DateOnly.MaxValue)
            .ThenByDescending(b => b.CreatedAt)
            .ToListAsync(ct);

        foreach (var kv in quantitiesToRestore)
        {
            if (kv.Value <= 0m) continue;
            var targetBatch = batches.FirstOrDefault(b => b.ProductId == kv.Key);
            if (targetBatch is not null)
            {
                targetBatch.RemainingQuantity += kv.Value;
            }
        }
    }
}

