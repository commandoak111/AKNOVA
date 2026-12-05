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
    Task DeleteSupplierAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<PurchaseBillDto>> GetPurchaseBillsAsync(CancellationToken ct = default);
    Task<PurchaseBillDto> CreatePurchaseBillAsync(CreatePurchaseBillRequest request, CancellationToken ct = default);
    Task<PurchaseBillDto> PayPurchaseBillAsync(Guid billId, PaySupplierBillRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<PurchaseOrderDto>> GetPurchaseOrdersAsync(CancellationToken ct = default);
    Task<PurchaseOrderDto> CreatePurchaseOrderAsync(CreatePurchaseOrderRequest request, CancellationToken ct = default);
    Task<PurchaseBillDto> ReceivePurchaseOrderAsync(Guid orderId, ReceivePurchaseOrderRequest? request = null, CancellationToken ct = default);
    Task<PurchaseOrderDto> CancelPurchaseOrderAsync(Guid orderId, CancellationToken ct = default);
    Task<IReadOnlyList<PurchaseReturnDto>> GetPurchaseReturnsAsync(CancellationToken ct = default);
    Task<PurchaseReturnDto> ReturnPurchaseBillAsync(Guid billId, CreatePurchaseReturnRequest request, CancellationToken ct = default);
}

public interface IExpenseService
{
    Task<IReadOnlyList<ExpenseDto>> GetExpensesAsync(DateTime? fromDate, DateTime? toDate, Guid? branchId = null, CancellationToken ct = default);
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
    Task<CurrentShiftSummaryDto> GetCurrentSummaryAsync(Guid? branchId = null, CancellationToken ct = default);
    Task<CurrentShiftSummaryDto> OpenShiftAsync(OpenShiftRequest request, CancellationToken ct = default);
    Task<CashDrawerMovementDto> RecordCashMovementAsync(RecordCashMovementRequest request, CancellationToken ct = default);
    Task<ShiftCloseDto> CloseShiftAsync(CloseShiftRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<ShiftCloseDto>> GetHistoryAsync(Guid? branchId = null, CancellationToken ct = default);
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
        var query = db.Suppliers.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(s => s.Name.ToLower().Contains(term) || s.Phone.Contains(term));
        }

        return await query
            .OrderBy(s => s.Name)
            .Take(500)
            .Select(s => new SupplierDto(
                s.Id,
                s.Name,
                s.Phone,
                s.Email,
                s.Gstin,
                s.Address,
                s.IsActive,
                s.PurchaseBills.Count,
                s.PurchaseBills.Sum(b => (decimal?)b.GrandTotal) ?? 0m,
                s.PurchaseBills.Sum(b => (decimal?)b.DueAmount) ?? 0m))
            .ToListAsync(ct);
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
            .AsNoTracking()
            .OrderByDescending(b => b.BillDate)
            .Take(150)
            .Select(b => new PurchaseBillDto(
                b.Id,
                b.SupplierId,
                b.Supplier != null ? b.Supplier.Name : "Supplier",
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
                    i.TaxRate, i.TaxAmount, i.LineTotal, i.BatchNumber, i.ExpiryDate, i.ReturnedQuantity)).ToList(),
                b.BranchId,
                b.Branch != null ? b.Branch.Name : null))
            .ToListAsync(ct);

        return bills;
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

        var ownsTx = db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await db.Database.BeginTransactionAsync(ct) : null;

        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, tenantContext, businessId, request.BranchId, ct);
        var branchStocks = await BranchStockSync.LoadBranchStocksAsync(db, branch.Id, productIds, ct);

        var billNumber = string.IsNullOrWhiteSpace(request.BillNumber)
            ? $"PUR-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}"
            : request.BillNumber.Trim().ToUpperInvariant();

        var bill = new PurchaseBill
        {
            BusinessId = businessId,
            BranchId = branch.Id,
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
            var baseQty = reqItem.Quantity;
            var baseUnitCost = reqItem.UnitCost;
            if (reqItem.PurchaseInBulk)
            {
                if (prod.UnitsPerBulk is not > 0m)
                    throw new DomainException($"Bulk pack conversion (UnitsPerBulk) is not configured for '{prod.Name}'.");
                baseQty = Math.Round(reqItem.Quantity * prod.UnitsPerBulk.Value, 3, MidpointRounding.AwayFromZero);
                baseUnitCost = Math.Round(reqItem.UnitCost / prod.UnitsPerBulk.Value, 2, MidpointRounding.AwayFromZero);
            }

            var lineSub = Math.Round(reqItem.Quantity * reqItem.UnitCost, 2, MidpointRounding.AwayFromZero);
            var lineTax = Math.Round(lineSub * (reqItem.TaxRate / 100m), 2, MidpointRounding.AwayFromZero);
            var lineTotal = lineSub + lineTax;

            subtotal += lineSub;
            taxTotal += lineTax;

            var priorStock = prod.CurrentStock;
            prod.CurrentStock += baseQty;
            if (baseUnitCost > 0)
                prod.CostPrice = baseUnitCost;
            BranchStockSync.AdjustBranchStock(
                db, businessId, branch, branchStocks, prod.Id, prod.Name, baseQty, priorStock,
                enforceBranchStockCheck: false);

            var batchNo = string.IsNullOrWhiteSpace(reqItem.BatchNumber) ? $"LOT-{DateTime.UtcNow:yyMMdd}" : reqItem.BatchNumber.Trim();

            var billLine = new PurchaseBillItem
            {
                BusinessId = businessId,
                PurchaseBillId = bill.Id,
                ProductId = prod.Id,
                ProductNameSnapshot = prod.Name,
                Quantity = baseQty,
                UnitCost = baseUnitCost,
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
                CostPrice = baseUnitCost > 0 ? baseUnitCost : prod.CostPrice,
                RemainingQuantity = baseQty,
                PurchaseBillItemId = billLine.Id
            });

            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                BranchId = branch.Id,
                ProductId = prod.Id,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Purchase,
                QuantityDelta = baseQty,
                StockAfter = prod.CurrentStock,
                ReferenceType = "PurchaseBill",
                ReferenceId = bill.Id,
                Notes = reqItem.PurchaseInBulk
                    ? $"Purchase {billNumber} ({reqItem.Quantity:0.##} {prod.BulkUnitName ?? "BULK"} -> {baseQty:0.###} {prod.Unit}) from {supplier.Name} ({branch.Code})"
                    : $"Purchase {billNumber} from {supplier.Name} ({branch.Code})"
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

        if (tx is not null) await tx.CommitAsync(ct);

        bill.Supplier = supplier;
        bill.Branch = branch;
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

    public async Task DeleteSupplierAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var supplier = await db.Suppliers.FirstOrDefaultAsync(s => s.Id == id, ct)
            ?? throw new NotFoundException("Supplier not found.");

        if (await db.PurchaseBills.AnyAsync(b => b.SupplierId == id, ct) ||
            await db.PurchaseOrders.AnyAsync(o => o.SupplierId == id, ct))
        {
            throw new DomainException("Cannot delete supplier with existing purchase orders or bills. Mark them inactive instead.");
        }

        db.Suppliers.Remove(supplier);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("SupplierDeleted", nameof(Supplier), id.ToString(), new { supplier.Name }, null, businessId, ct);
    }

    public async Task<IReadOnlyList<PurchaseOrderDto>> GetPurchaseOrdersAsync(CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        return await db.PurchaseOrders
            .AsNoTracking()
            .OrderByDescending(o => o.OrderDate)
            .Take(100)
            .Select(o => new PurchaseOrderDto(
                o.Id,
                o.SupplierId,
                o.Supplier != null ? o.Supplier.Name : "Supplier",
                o.OrderNumber,
                o.OrderDate,
                o.ExpectedDate,
                o.Status,
                o.Subtotal,
                o.TaxAmount,
                o.GrandTotal,
                o.Notes,
                o.Items.Select(i => new PurchaseOrderItemDto(
                    i.Id, i.ProductId, i.ProductNameSnapshot, i.Quantity, i.UnitCost,
                    i.TaxRate, i.TaxAmount, i.LineTotal)).ToList()))
            .ToListAsync(ct);
    }

    public async Task<PurchaseOrderDto> CreatePurchaseOrderAsync(CreatePurchaseOrderRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var supplier = await db.Suppliers.FirstOrDefaultAsync(s => s.Id == request.SupplierId && s.IsActive, ct)
            ?? throw new NotFoundException("Selected supplier not found.");

        var prodIds = request.Items.Select(i => i.ProductId).Distinct().ToList();
        var products = await db.Products.Where(p => prodIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);

        var orderNo = $"PO-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
        var order = new PurchaseOrder
        {
            BusinessId = businessId,
            SupplierId = supplier.Id,
            CreatedByUserId = userId,
            OrderNumber = orderNo,
            ExpectedDate = request.ExpectedDate,
            Status = "Draft",
            Notes = request.Notes?.Trim()
        };

        decimal subtotal = 0m, taxTotal = 0m;
        foreach (var reqItem in request.Items)
        {
            if (!products.TryGetValue(reqItem.ProductId, out var prod))
                throw new NotFoundException($"Product {reqItem.ProductId} not found.");

            var lineNet = Math.Round(reqItem.Quantity * reqItem.UnitCost, 2, MidpointRounding.AwayFromZero);
            var lineTax = Math.Round(lineNet * (reqItem.TaxRate / 100m), 2, MidpointRounding.AwayFromZero);
            subtotal += lineNet;
            taxTotal += lineTax;

            order.Items.Add(new PurchaseOrderItem
            {
                BusinessId = businessId,
                PurchaseOrderId = order.Id,
                ProductId = prod.Id,
                ProductNameSnapshot = prod.Name,
                Quantity = reqItem.Quantity,
                UnitCost = reqItem.UnitCost,
                TaxRate = reqItem.TaxRate,
                TaxAmount = lineTax,
                LineTotal = lineNet + lineTax
            });
        }

        order.Subtotal = subtotal;
        order.TaxAmount = taxTotal;
        order.GrandTotal = Math.Round(subtotal + taxTotal, 2, MidpointRounding.AwayFromZero);
        db.PurchaseOrders.Add(order);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("PurchaseOrderCreated", nameof(PurchaseOrder), order.Id.ToString(), null,
            new { order.OrderNumber, Supplier = supplier.Name, order.GrandTotal }, businessId, ct);

        order.Supplier = supplier;
        return MapOrder(order);
    }

    public async Task<PurchaseBillDto> ReceivePurchaseOrderAsync(Guid orderId, ReceivePurchaseOrderRequest? request = null, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var order = await db.PurchaseOrders
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == orderId, ct)
            ?? throw new NotFoundException("Purchase order not found.");

        if (order.Status != "Draft")
            throw new DomainException($"Purchase order {order.OrderNumber} has already been {order.Status.ToLowerInvariant()}.");

        var noteText = !string.IsNullOrWhiteSpace(request?.Notes)
            ? request.Notes.Trim()
            : string.IsNullOrWhiteSpace(order.Notes) ? $"Received from {order.OrderNumber}" : $"{order.Notes} ({order.OrderNumber})";

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var bill = await CreatePurchaseBillAsync(new CreatePurchaseBillRequest(
            order.SupplierId,
            request?.BillNumber,
            request?.PaidAmount ?? 0m,
            noteText,
            order.Items.Select(i => new CreatePurchaseItemRequest(i.ProductId, i.Quantity, i.UnitCost, i.TaxRate)).ToList(),
            request?.BranchId), ct);

        order.Status = "Received";
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("PurchaseOrderReceived", nameof(PurchaseOrder), order.Id.ToString(), null,
            new { order.OrderNumber, bill.BillNumber }, businessId, ct);

        await tx.CommitAsync(ct);
        return bill;
    }

    public async Task<PurchaseOrderDto> CancelPurchaseOrderAsync(Guid orderId, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var order = await db.PurchaseOrders
            .Include(o => o.Supplier)
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == orderId, ct)
            ?? throw new NotFoundException("Purchase order not found.");

        if (order.Status != "Draft")
            throw new DomainException($"Only draft purchase orders can be cancelled (current status: {order.Status}).");

        order.Status = "Cancelled";
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("PurchaseOrderCancelled", nameof(PurchaseOrder), order.Id.ToString(), null,
            new { order.OrderNumber }, businessId, ct);

        return MapOrder(order);
    }

    public async Task<IReadOnlyList<PurchaseReturnDto>> GetPurchaseReturnsAsync(CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        return await db.PurchaseReturns
            .AsNoTracking()
            .OrderByDescending(r => r.ReturnDate)
            .Take(100)
            .Select(r => new PurchaseReturnDto(
                r.Id,
                r.PurchaseBillId,
                r.PurchaseBill.BillNumber,
                r.PurchaseBill.Supplier.Name,
                r.ReturnNumber,
                r.ReturnDate,
                r.Reason,
                r.TotalAmount))
            .ToListAsync(ct);
    }

    public async Task<PurchaseReturnDto> ReturnPurchaseBillAsync(Guid billId, CreatePurchaseReturnRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var bill = await db.PurchaseBills
            .Include(b => b.Supplier)
            .Include(b => b.Items)
            .FirstOrDefaultAsync(b => b.Id == billId, ct)
            ?? throw new NotFoundException("Purchase bill not found.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var returnNo = $"PRT-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
        var ret = new PurchaseReturn
        {
            BusinessId = businessId,
            PurchaseBillId = bill.Id,
            CreatedByUserId = userId,
            ReturnNumber = returnNo,
            Reason = request.Reason?.Trim()
        };

        var prodIds = bill.Items.Select(i => i.ProductId).Distinct().ToList();
        var products = await db.Products.Where(p => prodIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
        var batches = await db.ProductBatches
            .Where(b => prodIds.Contains(b.ProductId) && b.RemainingQuantity > 0m)
            .OrderByDescending(b => b.PurchaseBillItemId != null)
            .ThenBy(b => b.ExpiryDate ?? DateOnly.MaxValue)
            .ToListAsync(ct);

        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, businessId, bill.BranchId, ct);
        var branchStocks = await BranchStockSync.LoadBranchStocksAsync(db, branch.Id, prodIds, ct);

        decimal totalAmount = 0m;
        foreach (var reqLine in request.Items)
        {
            var billLine = bill.Items.FirstOrDefault(i => i.Id == reqLine.PurchaseBillItemId)
                ?? throw new NotFoundException("Purchase bill item not found.");
            var remainingReturnable = billLine.Quantity - billLine.ReturnedQuantity;
            if (reqLine.Quantity > remainingReturnable + 0.0001m)
                throw new DomainException($"Cannot return {reqLine.Quantity:0.##} of {billLine.ProductNameSnapshot} — only {remainingReturnable:0.##} remaining returnable.");

            if (!products.TryGetValue(billLine.ProductId, out var prod))
                throw new NotFoundException("Product not found.");
            if (prod.CurrentStock < reqLine.Quantity)
                throw new DomainException($"Insufficient stock of {prod.Name} to return to supplier.");

            var priorStock = prod.CurrentStock;
            prod.CurrentStock -= reqLine.Quantity;
            billLine.ReturnedQuantity = Math.Min(billLine.Quantity, Math.Round(billLine.ReturnedQuantity + reqLine.Quantity, 3));

            BranchStockSync.AdjustBranchStock(
                db, businessId, branch, branchStocks, prod.Id, prod.Name, -reqLine.Quantity, priorStock,
                enforceBranchStockCheck: true);

            var rem = reqLine.Quantity;
            foreach (var batch in batches.Where(b => b.ProductId == prod.Id && b.RemainingQuantity > 0m))
            {
                if (rem <= 0m) break;
                var take = Math.Min(batch.RemainingQuantity, rem);
                batch.RemainingQuantity -= take;
                rem -= take;
            }

            var lineCredit = Math.Round(reqLine.Quantity * billLine.UnitCost * (1m + billLine.TaxRate / 100m), 2, MidpointRounding.AwayFromZero);
            totalAmount += lineCredit;

            ret.Items.Add(new PurchaseReturnItem
            {
                BusinessId = businessId,
                PurchaseReturnId = ret.Id,
                ProductId = prod.Id,
                ProductNameSnapshot = prod.Name,
                Quantity = reqLine.Quantity,
                UnitCost = billLine.UnitCost,
                LineTotal = lineCredit
            });

            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                BranchId = branch.Id,
                ProductId = prod.Id,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Adjustment,
                QuantityDelta = -reqLine.Quantity,
                StockAfter = prod.CurrentStock,
                ReferenceType = "PurchaseReturn",
                ReferenceId = ret.Id,
                Notes = $"Supplier return {returnNo} against {bill.BillNumber} ({branch.Code})"
            });
        }

        ret.TotalAmount = Math.Round(totalAmount, 2);
        if (bill.DueAmount > 0m)
        {
            bill.DueAmount = Math.Max(0m, bill.DueAmount - ret.TotalAmount);
            if (bill.DueAmount <= 0.01m)
            {
                bill.Status = InvoiceStatus.Paid;
            }
        }

        db.PurchaseReturns.Add(ret);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("PurchaseReturned", nameof(PurchaseReturn), ret.Id.ToString(), null,
            new { returnNo, bill.BillNumber, ret.TotalAmount }, businessId, ct);
        if (tx is not null) await tx.CommitAsync(ct);

        return new PurchaseReturnDto(ret.Id, bill.Id, bill.BillNumber, bill.Supplier?.Name ?? "Supplier",
            ret.ReturnNumber, ret.ReturnDate, ret.Reason, ret.TotalAmount);
    }

    private static PurchaseOrderDto MapOrder(PurchaseOrder o) => new(
        o.Id,
        o.SupplierId,
        o.Supplier?.Name ?? "Supplier",
        o.OrderNumber,
        o.OrderDate,
        o.ExpectedDate,
        o.Status,
        o.Subtotal,
        o.TaxAmount,
        o.GrandTotal,
        o.Notes,
        o.Items.Select(i => new PurchaseOrderItemDto(
            i.Id, i.ProductId, i.ProductNameSnapshot, i.Quantity, i.UnitCost,
            i.TaxRate, i.TaxAmount, i.LineTotal)).ToList());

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
            i.TaxRate, i.TaxAmount, i.LineTotal, i.BatchNumber, i.ExpiryDate, i.ReturnedQuantity)).ToList(),
        b.BranchId,
        b.Branch?.Name);
}

/// <summary>
/// Manages operating store expenses deducted from gross profit for net P&amp;L and cash register reconciliation.
/// </summary>
public sealed class ExpenseService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : IExpenseService
{
    public async Task<IReadOnlyList<ExpenseDto>> GetExpensesAsync(
        DateTime? fromDate,
        DateTime? toDate,
        Guid? branchId = null,
        CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);
        var query = db.Expenses
            .AsNoTracking()
            .AsQueryable();

        if (effectiveBranchId.HasValue)
        {
            var isDefaultBranch = await db.Branches.AsNoTracking()
                .AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);
            query = query.Where(e => e.BranchId == effectiveBranchId.Value || (isDefaultBranch && e.BranchId == null));
        }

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

        return await query
            .OrderByDescending(e => e.ExpenseDate)
            .Take(200)
            .Select(e => new ExpenseDto(
                e.Id,
                e.Category.ToString(),
                e.Description,
                e.Amount,
                e.PaymentMethod.ToString(),
                e.ExpenseDate,
                e.Notes,
                e.CreatedByUser != null ? e.CreatedByUser.FullName : "Staff",
                e.BranchId,
                e.Branch != null ? e.Branch.Name : null))
            .ToListAsync(ct);
    }

    public async Task<ExpenseDto> CreateExpenseAsync(CreateExpenseRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();
        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, tenantContext, businessId, request.BranchId, ct);

        var expense = new Expense
        {
            BusinessId = businessId,
            BranchId = branch.Id,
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
            new { expense.Category, expense.Description, expense.Amount, expense.PaymentMethod, Branch = branch.Name }, businessId, ct);

        var userName = await db.Users.Where(u => u.Id == userId).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Staff";
        return new ExpenseDto(
            expense.Id,
            expense.Category.ToString(),
            expense.Description,
            expense.Amount,
            expense.PaymentMethod.ToString(),
            expense.ExpenseDate,
            expense.Notes,
            userName,
            branch.Id,
            branch.Name);
    }

    public async Task DeleteExpenseAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var expense = await db.Expenses.FirstOrDefaultAsync(e => e.Id == id, ct)
            ?? throw new NotFoundException("Expense not found.");

        await BranchStockSync.EnsureEntityBranchAccessAsync(db, tenantContext, businessId, expense.BranchId, ct);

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

        if (request.Items.Any(i => !i.ProductId.HasValue))
            throw new DomainException("Quotations currently support catalog inventory products only.");

        var productIds = request.Items.Where(i => i.ProductId.HasValue).Select(i => i.ProductId!.Value).Distinct().ToList();
        var products = await db.Products.Where(p => productIds.Contains(p.Id) && p.IsActive).ToDictionaryAsync(p => p.Id, ct);
        if (products.Count != productIds.Count)
            throw new DomainException("One or more quotation products were not found.");

        var calcInputs = request.Items.Select(reqItem =>
        {
            var prod = products[reqItem.ProductId!.Value];
            return new LineCalcInput(prod.Id, prod.Name, prod.HsnSacCode, reqItem.Quantity, prod.SellingPrice, reqItem.DiscountAmount, prod.TaxRate);
        }).ToList();

        var applyTax = settings.IsGstRegistered || settings.DefaultTaxRate > 0 || products.Values.Any(p => p.TaxRate > 0);
        var calc = InvoiceCalculator.Calculate(calcInputs, request.DiscountAmount, applyTax, settings.DefaultTaxRate, settings.IsTaxInclusive);

        var quoteNo = $"QTN-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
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
                ProductId = line.ProductId!.Value,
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

        await using var tx = await db.Database.BeginTransactionAsync(ct);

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

        await tx.CommitAsync(ct);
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
    public async Task<CurrentShiftSummaryDto> GetCurrentSummaryAsync(Guid? branchId = null, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, tenantContext, businessId, branchId, ct);
        var tzId = await db.BusinessSettings
            .Where(s => s.BusinessId == businessId)
            .Select(s => s.TimeZoneId)
            .FirstOrDefaultAsync(ct);
        var tz = TimeZoneHelper.Resolve(tzId);
        var (todayStartUtc, _) = TimeZoneHelper.GetLocalDayRangeUtc(TimeZoneHelper.GetLocalToday(tz), tz);

        var lastClose = await db.ShiftCloses
            .Where(s => s.BranchId == branch.Id || (branch.IsDefault && s.BranchId == null))
            .OrderByDescending(s => s.ClosedAt)
            .FirstOrDefaultAsync(ct);

        var periodStartUtc = lastClose?.ClosedAt ?? todayStartUtc;

        var payments = await db.Payments
            .Include(p => p.Invoice)
            .Where(p => p.PaidAt >= periodStartUtc
                && p.Invoice.Status != InvoiceStatus.Cancelled
                && (p.Invoice.BranchId == branch.Id || (branch.IsDefault && p.Invoice.BranchId == null)))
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
            .Where(e => e.ExpenseDate >= periodStartUtc
                && e.PaymentMethod == PaymentMethod.Cash
                && (e.BranchId == branch.Id || (branch.IsDefault && e.BranchId == null)))
            .SumAsync(e => (decimal?)e.Amount, ct) ?? 0m;

        // Cash refunds: sum cash-proportion of returns/cancellations audited within this shift window only.
        var shiftReturnLogs = await db.AuditLogs
            .AsNoTracking()
            .Where(a => a.BusinessId == businessId
                && a.CreatedAt >= periodStartUtc
                && (a.Action == "InvoiceReturned" || a.Action == "InvoiceCancelled"))
            .Select(a => new { a.Action, a.EntityId, a.NewValuesJson })
            .ToListAsync(ct);

        var returnInvIds = shiftReturnLogs
            .Select(l => Guid.TryParse(l.EntityId, out var gid) ? gid : Guid.Empty)
            .Where(id => id != Guid.Empty)
            .Distinct()
            .ToList();

        var refundInvMap = returnInvIds.Count == 0
            ? new Dictionary<Guid, Invoice>()
            : await db.Invoices
                .AsNoTracking()
                .Include(i => i.Payments)
                .Where(i => returnInvIds.Contains(i.Id)
                    && (i.BranchId == branch.Id || (branch.IsDefault && i.BranchId == null)))
                .ToDictionaryAsync(i => i.Id, ct);

        decimal cashRefunds = 0m;
        foreach (var log in shiftReturnLogs)
        {
            if (!Guid.TryParse(log.EntityId, out var invId) || !refundInvMap.TryGetValue(invId, out var inv))
                continue;

            var totalCollected = inv.Payments.Sum(p => p.Amount);
            if (totalCollected <= 0m) continue;

            var cashPaid = inv.Payments.Where(p => p.PaymentMethod == PaymentMethod.Cash).Sum(p => p.Amount);
            var cashShare = Math.Min(1m, cashPaid / totalCollected);
            if (cashShare <= 0m) continue;

            if (log.Action == "InvoiceReturned" && !string.IsNullOrWhiteSpace(log.NewValuesJson))
            {
                try
                {
                    using var doc = System.Text.Json.JsonDocument.Parse(log.NewValuesJson);
                    if (doc.RootElement.TryGetProperty("ReturnValue", out var valEl) && valEl.TryGetDecimal(out var retVal))
                    {
                        var totalRefundedOut = Math.Max(0m, totalCollected - inv.PaidAmount);
                        var refundApplied = Math.Min(retVal, totalRefundedOut > 0m ? totalRefundedOut : retVal);
                        cashRefunds += Math.Round(refundApplied * cashShare, 2);
                    }
                }
                catch
                {
                    // Ignore malformed audit JSON
                }
            }
            else if (log.Action == "InvoiceCancelled" && inv.PaidAmount > 0m)
            {
                cashRefunds += Math.Round(inv.PaidAmount * cashShare, 2);
            }
        }

        var movements = await db.CashDrawerMovements
            .AsNoTracking()
            .Include(m => m.User)
            .Where(m => m.OccurredAt >= periodStartUtc
                && (m.BranchId == branch.Id || (branch.IsDefault && m.BranchId == null)))
            .OrderByDescending(m => m.OccurredAt)
            .ToListAsync(ct);

        var openFloatRecord = movements.FirstOrDefault(m => m.MovementType == "OpenFloat");
        var cashIns = Math.Round(movements.Where(m => m.MovementType == "CashIn").Sum(m => m.Amount), 2);
        var cashDrops = Math.Round(movements.Where(m => m.MovementType == "CashDrop").Sum(m => m.Amount), 2);

        var netBeforeFloat = Math.Round((directCash + creditCash + cashIns) - cashExpenses - cashRefunds - cashDrops, 2);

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
            lastClose?.CountedCash,
            cashIns,
            cashDrops,
            openFloatRecord?.Amount ?? (lastClose?.CountedCash ?? 0m),
            openFloatRecord is not null,
            movements.Select(m => new CashDrawerMovementDto(
                m.Id,
                m.MovementType,
                m.Amount,
                m.Notes,
                m.User?.FullName ?? "Staff",
                m.OccurredAt)).ToList(),
            branch.Id,
            branch.Name);
    }

    public async Task<CurrentShiftSummaryDto> OpenShiftAsync(OpenShiftRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();
        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, tenantContext, businessId, request.BranchId, ct);

        db.CashDrawerMovements.Add(new CashDrawerMovement
        {
            BusinessId = businessId,
            BranchId = branch.Id,
            UserId = userId,
            MovementType = "OpenFloat",
            Amount = Math.Round(request.OpeningFloat, 2),
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? $"Register opened ({branch.Code})" : request.Notes.Trim(),
            OccurredAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("ShiftOpened", nameof(CashDrawerMovement), businessId.ToString(), null,
            new { OpeningFloat = request.OpeningFloat, Branch = branch.Name }, businessId, ct);

        return await GetCurrentSummaryAsync(branch.Id, ct);
    }

    public async Task<CashDrawerMovementDto> RecordCashMovementAsync(RecordCashMovementRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();
        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, tenantContext, businessId, request.BranchId, ct);

        var type = request.MovementType.Trim();
        if (!string.Equals(type, "CashIn", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(type, "CashDrop", StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainException("Movement type must be CashIn or CashDrop.");
        }

        var normalizedType = string.Equals(type, "CashIn", StringComparison.OrdinalIgnoreCase) ? "CashIn" : "CashDrop";
        var entry = new CashDrawerMovement
        {
            BusinessId = businessId,
            BranchId = branch.Id,
            UserId = userId,
            MovementType = normalizedType,
            Amount = Math.Round(request.Amount, 2),
            Notes = request.Notes?.Trim(),
            OccurredAt = DateTime.UtcNow
        };
        db.CashDrawerMovements.Add(entry);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("CashDrawerMovementRecorded", nameof(CashDrawerMovement), entry.Id.ToString(), null,
            new { entry.MovementType, entry.Amount, entry.Notes, Branch = branch.Name }, businessId, ct);

        var userName = await db.Users.Where(u => u.Id == userId).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Staff";
        return new CashDrawerMovementDto(entry.Id, entry.MovementType, entry.Amount, entry.Notes, userName, entry.OccurredAt);
    }

    public async Task<ShiftCloseDto> CloseShiftAsync(CloseShiftRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();
        var branch = await BranchStockSync.ResolveTargetBranchAsync(db, tenantContext, businessId, request.BranchId, ct);

        var summary = await GetCurrentSummaryAsync(branch.Id, ct);
        var openingFloat = summary.HasOpenSession
            ? summary.ActiveOpeningFloat
            : Math.Round(request.OpeningFloat, 2);
        var counted = Math.Round(request.CountedCash, 2);
        var expected = Math.Round(openingFloat + summary.NetExpectedCashBeforeFloat, 2);
        var variance = Math.Round(counted - expected, 2);

        var close = new ShiftClose
        {
            BusinessId = businessId,
            BranchId = branch.Id,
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
            CashIns = summary.CashIns,
            CashDrops = summary.CashDrops,
            ExpectedCash = expected,
            CountedCash = counted,
            Variance = variance,
            Notes = request.Notes?.Trim()
        };

        db.ShiftCloses.Add(close);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("ShiftClosed", nameof(ShiftClose), close.Id.ToString(), null,
            new { expected, counted, variance, Branch = branch.Name }, businessId, ct);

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
            close.Notes,
            close.CashIns,
            close.CashDrops,
            branch.Id,
            branch.Name);
    }

    public async Task<IReadOnlyList<ShiftCloseDto>> GetHistoryAsync(Guid? branchId = null, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);
        var isDefaultBranch = effectiveBranchId.HasValue
            && await db.Branches.AsNoTracking().AnyAsync(b => b.Id == effectiveBranchId.Value && b.IsDefault, ct);

        var list = await db.ShiftCloses
            .Include(s => s.ClosedByUser)
            .Include(s => s.Branch)
            .Where(s => !effectiveBranchId.HasValue || s.BranchId == effectiveBranchId.Value || (isDefaultBranch && s.BranchId == null))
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
            s.Notes,
            s.CashIns,
            s.CashDrops,
            s.BranchId,
            s.Branch?.Name)).ToList();
    }

    public async Task<(byte[] Content, string FileName)> GetPdfAsync(Guid id, CancellationToken ct = default)
    {
        if (pdfService is null)
            throw new DomainException("PDF service unavailable.");

        var businessId = tenantContext.RequireBusinessId();
        var s = await db.ShiftCloses.Include(x => x.ClosedByUser)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("Shift close record not found.");
        await BranchStockSync.EnsureEntityBranchAccessAsync(db, tenantContext, businessId, s.BranchId, ct);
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
