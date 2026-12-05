using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IBranchService
{
    Task<IReadOnlyList<BranchDto>> GetBranchesAsync(CancellationToken ct = default);
    Task<BranchDto> CreateBranchAsync(SaveBranchRequest request, CancellationToken ct = default);
    Task<BranchDto> UpdateBranchAsync(Guid id, SaveBranchRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<BranchStockItemDto>> GetBranchStockAsync(Guid branchId, CancellationToken ct = default);
    Task<IReadOnlyList<StockTransferDto>> GetTransfersAsync(Guid? branchId = null, CancellationToken ct = default);
    Task<StockTransferDto> TransferStockAsync(CreateStockTransferRequest request, CancellationToken ct = default);
    Task<StockTransferDto> ReceiveTransferAsync(Guid id, CancellationToken ct = default);
    Task<StockTransferDto> CancelTransferAsync(Guid id, CancellationToken ct = default);
    Task<(byte[] Content, string FileName)> GetTransferChallanPdfAsync(Guid id, CancellationToken ct = default);
}

/// <summary>
/// Shared helper that resolves the target store branch and synchronizes BranchProductStock balances
/// across product creation, POS invoicing/returns, purchases, manual adjustments, and transfers.
/// </summary>
internal static class BranchStockSync
{
    public static async Task<Branch> EnsureDefaultBranchAsync(IAppDbContext db, Guid businessId, CancellationToken ct)
    {
        var existing = await db.Branches
            .OrderByDescending(b => b.IsDefault)
            .ThenBy(b => b.CreatedAt)
            .FirstOrDefaultAsync(ct);
        if (existing is not null)
        {
            return existing;
        }

        var biz = await db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessId, ct);
        var main = new Branch
        {
            BusinessId = businessId,
            Name = "Main Store",
            Code = "MAIN",
            Address = biz?.City,
            Phone = biz?.Phone,
            IsDefault = true,
            IsActive = true
        };
        db.Branches.Add(main);
        await db.SaveChangesAsync(ct);

        await EnsureBranchStocksInitializedAsync(db, businessId, main.Id, isDefault: true, ct);
        return main;
    }

    public static async Task EnsureBranchStocksInitializedAsync(
        IAppDbContext db,
        Guid businessId,
        Guid branchId,
        bool isDefault,
        CancellationToken ct)
    {
        if (!isDefault) return;

        var existingProductIds = await db.BranchProductStocks
            .Where(s => s.BranchId == branchId)
            .Select(s => s.ProductId)
            .ToHashSetAsync(ct);

        var products = await db.Products.AsNoTracking().ToListAsync(ct);
        var added = false;
        foreach (var prod in products)
        {
            if (existingProductIds.Contains(prod.Id)) continue;
            db.BranchProductStocks.Add(new BranchProductStock
            {
                BusinessId = businessId,
                BranchId = branchId,
                ProductId = prod.Id,
                Quantity = Math.Max(0m, prod.CurrentStock)
            });
            added = true;
        }

        if (added)
        {
            await db.SaveChangesAsync(ct);
        }
    }

    public static async Task<Guid?> GetAssignedBranchIdAsync(
        IAppDbContext db,
        ITenantContext tenantContext,
        Guid businessId,
        CancellationToken ct)
    {
        if (!tenantContext.UserId.HasValue) return null;

        return await db.Users
            .AsNoTracking()
            .Where(u => u.Id == tenantContext.UserId.Value && u.BusinessId == businessId)
            .Select(u => u.AssignedBranchId)
            .FirstOrDefaultAsync(ct);
    }

    public static async Task EnsureEntityBranchAccessAsync(
        IAppDbContext db,
        ITenantContext tenantContext,
        Guid businessId,
        Guid? entityBranchId,
        CancellationToken ct)
    {
        var assignedBranchId = await GetAssignedBranchIdAsync(db, tenantContext, businessId, ct);
        if (!assignedBranchId.HasValue) return;
        if (entityBranchId == assignedBranchId.Value) return;

        if (!entityBranchId.HasValue)
        {
            var isAssignedDefault = await db.Branches.AsNoTracking()
                .AnyAsync(b => b.Id == assignedBranchId.Value && b.IsDefault, ct);
            if (isAssignedDefault) return;
        }

        throw new ForbiddenAppException("Your staff account is restricted to its assigned store branch.");
    }

    public static async Task<Guid?> ResolveAssignedBranchFilterAsync(
        IAppDbContext db,
        ITenantContext tenantContext,
        Guid businessId,
        Guid? requestedBranchId,
        CancellationToken ct)
    {
        var assignedBranchId = await GetAssignedBranchIdAsync(db, tenantContext, businessId, ct);
        if (assignedBranchId.HasValue)
        {
            if (requestedBranchId.HasValue && requestedBranchId.Value != assignedBranchId.Value)
                throw new ForbiddenAppException("Your staff account is restricted to its assigned store branch.");
            return assignedBranchId.Value;
        }

        if (requestedBranchId.HasValue)
        {
            var exists = await db.Branches.AsNoTracking()
                .AnyAsync(b => b.Id == requestedBranchId.Value && b.IsActive, ct);
            if (!exists)
                throw new NotFoundException("Selected store branch was not found or is inactive.");
        }

        return requestedBranchId;
    }

    public static async Task<Branch> ResolveTargetBranchAsync(
        IAppDbContext db,
        Guid businessId,
        Guid? requestedBranchId,
        CancellationToken ct)
    {
        var defaultBranch = await EnsureDefaultBranchAsync(db, businessId, ct);
        if (!requestedBranchId.HasValue || requestedBranchId.Value == defaultBranch.Id)
            return defaultBranch;

        return await db.Branches.FirstOrDefaultAsync(b => b.Id == requestedBranchId.Value && b.IsActive, ct)
            ?? throw new NotFoundException("Selected store branch was not found or is inactive.");
    }

    public static async Task<Branch> ResolveTargetBranchAsync(
        IAppDbContext db,
        ITenantContext tenantContext,
        Guid businessId,
        Guid? requestedBranchId,
        CancellationToken ct)
    {
        var enforced = await ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, requestedBranchId, ct);
        return await ResolveTargetBranchAsync(db, businessId, enforced, ct);
    }

    public static async Task<Dictionary<Guid, BranchProductStock>> LoadBranchStocksAsync(
        IAppDbContext db,
        Guid branchId,
        IReadOnlyCollection<Guid> productIds,
        CancellationToken ct)
    {
        if (productIds.Count == 0) return new Dictionary<Guid, BranchProductStock>();
        return await db.BranchProductStocks
            .Where(s => s.BranchId == branchId && productIds.Contains(s.ProductId))
            .ToDictionaryAsync(s => s.ProductId, ct);
    }

    public static void AdjustBranchStock(
        IAppDbContext db,
        Guid businessId,
        Branch branch,
        IDictionary<Guid, BranchProductStock> stockMap,
        Guid productId,
        string productName,
        decimal delta,
        decimal priorGlobalStock,
        bool enforceBranchStockCheck)
    {
        if (!stockMap.TryGetValue(productId, out var stockRow))
        {
            stockRow = new BranchProductStock
            {
                BusinessId = businessId,
                BranchId = branch.Id,
                ProductId = productId,
                Quantity = branch.IsDefault ? Math.Max(0m, priorGlobalStock) : 0m
            };
            db.BranchProductStocks.Add(stockRow);
            stockMap[productId] = stockRow;
        }

        var nextQty = stockRow.Quantity + delta;
        if (delta < 0m && nextQty < -0.0001m)
        {
            if (enforceBranchStockCheck)
            {
                throw new DomainException(
                    $"Insufficient stock in branch '{branch.Name}' for '{productName}'. Available: {stockRow.Quantity:0.##}.");
            }
            nextQty = 0m;
        }

        stockRow.Quantity = Math.Max(0m, nextQty);
    }

    public static async Task AdjustBranchStockAsync(
        IAppDbContext db,
        Guid businessId,
        Branch branch,
        Guid productId,
        string productName,
        decimal delta,
        decimal priorGlobalStock,
        bool enforceBranchStockCheck,
        CancellationToken ct)
    {
        var stockRow = await db.BranchProductStocks
            .FirstOrDefaultAsync(s => s.BranchId == branch.Id && s.ProductId == productId, ct);

        var map = new Dictionary<Guid, BranchProductStock>();
        if (stockRow is not null)
        {
            map[productId] = stockRow;
        }

        AdjustBranchStock(db, businessId, branch, map, productId, productName, delta, priorGlobalStock, enforceBranchStockCheck);
    }
}

/// <summary>
/// Manages store branches/warehouses, per-branch stock allocation, and atomic inter-branch stock transfers.
/// </summary>
public sealed class BranchService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService,
    ITransferChallanPdfService? challanPdfService = null,
    IRealtimeEventBus? eventBus = null) : IBranchService
{
    public async Task<IReadOnlyList<BranchDto>> GetBranchesAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        await BranchStockSync.EnsureDefaultBranchAsync(db, businessId, ct);

        var assignedBranchId = await BranchStockSync.GetAssignedBranchIdAsync(db, tenantContext, businessId, ct);

        return await db.Branches
            .AsNoTracking()
            .Where(b => !assignedBranchId.HasValue || b.Id == assignedBranchId.Value)
            .OrderByDescending(b => b.IsDefault)
            .ThenBy(b => b.Name)
            .Select(b => new BranchDto(b.Id, b.Name, b.Code, b.Address, b.Phone, b.IsDefault, b.IsActive))
            .ToListAsync(ct);
    }

    public async Task<BranchDto> CreateBranchAsync(SaveBranchRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        await BranchStockSync.EnsureDefaultBranchAsync(db, businessId, ct);

        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Branches.AnyAsync(b => b.Code == code, ct))
            throw new ConflictException($"Branch code '{code}' already exists.");

        var branch = new Branch
        {
            BusinessId = businessId,
            Name = request.Name.Trim(),
            Code = code,
            Address = request.Address?.Trim(),
            Phone = request.Phone?.Trim(),
            IsDefault = false,
            IsActive = request.IsActive
        };
        db.Branches.Add(branch);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("BranchCreated", nameof(Branch), branch.Id.ToString(), null,
            new { branch.Name, branch.Code }, businessId, ct);

        return new BranchDto(branch.Id, branch.Name, branch.Code, branch.Address, branch.Phone, branch.IsDefault, branch.IsActive);
    }

    public async Task<BranchDto> UpdateBranchAsync(Guid id, SaveBranchRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var branch = await db.Branches.FirstOrDefaultAsync(b => b.Id == id, ct)
            ?? throw new NotFoundException("Branch not found.");

        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Branches.AnyAsync(b => b.Id != id && b.Code == code, ct))
            throw new ConflictException($"Branch code '{code}' already exists.");

        if (branch.IsDefault && !request.IsActive)
            throw new DomainException("The default branch cannot be deactivated.");

        branch.Name = request.Name.Trim();
        branch.Code = code;
        branch.Address = request.Address?.Trim();
        branch.Phone = request.Phone?.Trim();
        branch.IsActive = request.IsActive;
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("BranchUpdated", nameof(Branch), branch.Id.ToString(), null,
            new { branch.Name, branch.Code, branch.IsActive }, businessId, ct);

        return new BranchDto(branch.Id, branch.Name, branch.Code, branch.Address, branch.Phone, branch.IsDefault, branch.IsActive);
    }

    public async Task<IReadOnlyList<BranchStockItemDto>> GetBranchStockAsync(Guid branchId, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);
        var branch = await db.Branches.FirstOrDefaultAsync(b => b.Id == branchId, ct)
            ?? throw new NotFoundException("Branch not found.");

        await BranchStockSync.EnsureBranchStocksInitializedAsync(db, businessId, branch.Id, branch.IsDefault, ct);

        var stockMap = await db.BranchProductStocks
            .AsNoTracking()
            .Where(s => s.BranchId == branchId)
            .ToDictionaryAsync(s => s.ProductId, s => s.Quantity, ct);

        var products = await db.Products
            .AsNoTracking()
            .Where(p => p.IsActive)
            .OrderBy(p => p.Name)
            .Select(p => new { p.Id, p.Name, p.Sku, p.Unit, p.CurrentStock })
            .ToListAsync(ct);

        return products.Select(p => new BranchStockItemDto(
            p.Id,
            p.Name,
            p.Sku,
            p.Unit,
            stockMap.GetValueOrDefault(p.Id, branch.IsDefault ? p.CurrentStock : 0m))).ToList();
    }

    public async Task<IReadOnlyList<StockTransferDto>> GetTransfersAsync(Guid? branchId = null, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var effectiveBranchId = await BranchStockSync.ResolveAssignedBranchFilterAsync(db, tenantContext, businessId, branchId, ct);

        var query = db.StockTransfers
            .AsNoTracking()
            .AsQueryable();

        if (effectiveBranchId.HasValue)
        {
            query = query.Where(t => t.FromBranchId == effectiveBranchId.Value || t.ToBranchId == effectiveBranchId.Value);
        }

        return await query
            .OrderByDescending(t => t.TransferDate)
            .Take(100)
            .Select(t => new StockTransferDto(
                t.Id,
                t.TransferNumber,
                t.FromBranch.Name,
                t.ToBranch.Name,
                t.CreatedByUser.FullName,
                t.TransferDate,
                t.Notes,
                t.Items.Count,
                t.Items.Sum(i => i.Quantity),
                t.Status,
                t.ReceivedAt,
                t.FromBranchId,
                t.ToBranchId))
            .ToListAsync(ct);
    }

    private static StockTransferDto MapTransfer(
        StockTransfer t,
        string? fromName = null,
        string? toName = null,
        string? createdByName = null) => new(
        t.Id,
        t.TransferNumber,
        fromName ?? t.FromBranch.Name,
        toName ?? t.ToBranch.Name,
        createdByName ?? t.CreatedByUser.FullName,
        t.TransferDate,
        t.Notes,
        t.Items.Count,
        t.Items.Sum(i => i.Quantity),
        t.Status,
        t.ReceivedAt,
        t.FromBranchId,
        t.ToBranchId);

    public async Task<StockTransferDto> TransferStockAsync(CreateStockTransferRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        if (request.FromBranchId == request.ToBranchId)
            throw new DomainException("Source and destination branches must be different.");

        var assignedBranchId = await BranchStockSync.GetAssignedBranchIdAsync(db, tenantContext, businessId, ct);
        if (assignedBranchId.HasValue && assignedBranchId.Value != request.FromBranchId)
            throw new ForbiddenAppException("Your staff account can only dispatch stock from its assigned store branch.");

        var fromBranch = await db.Branches.FirstOrDefaultAsync(b => b.Id == request.FromBranchId && b.IsActive, ct)
            ?? throw new NotFoundException("Source branch not found or inactive.");
        var toBranch = await db.Branches.FirstOrDefaultAsync(b => b.Id == request.ToBranchId && b.IsActive, ct)
            ?? throw new NotFoundException("Destination branch not found or inactive.");

        await BranchStockSync.EnsureBranchStocksInitializedAsync(db, businessId, fromBranch.Id, fromBranch.IsDefault, ct);
        await BranchStockSync.EnsureBranchStocksInitializedAsync(db, businessId, toBranch.Id, toBranch.IsDefault, ct);

        var prodIds = request.Items.Select(i => i.ProductId).Distinct().ToList();
        var products = await db.Products.Where(p => prodIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var transferNo = $"TRF-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
        var now = DateTime.UtcNow;
        var transfer = new StockTransfer
        {
            BusinessId = businessId,
            TransferNumber = transferNo,
            FromBranchId = fromBranch.Id,
            ToBranchId = toBranch.Id,
            CreatedByUserId = userId,
            Notes = request.Notes?.Trim(),
            Status = request.TwoStep ? "InTransit" : "Received",
            ReceivedAt = request.TwoStep ? null : now,
            ReceivedByUserId = request.TwoStep ? null : userId
        };

        var fromStocks = await db.BranchProductStocks
            .Where(s => s.BranchId == fromBranch.Id && prodIds.Contains(s.ProductId))
            .ToDictionaryAsync(s => s.ProductId, ct);
        var toStocks = await db.BranchProductStocks
            .Where(s => s.BranchId == toBranch.Id && prodIds.Contains(s.ProductId))
            .ToDictionaryAsync(s => s.ProductId, ct);

        foreach (var line in request.Items)
        {
            if (!products.TryGetValue(line.ProductId, out var prod))
                throw new NotFoundException($"Product {line.ProductId} not found.");

            if (!fromStocks.TryGetValue(prod.Id, out var srcStock) || srcStock.Quantity < line.Quantity)
                throw new DomainException($"Insufficient stock in {fromBranch.Name} for {prod.Name}.");

            srcStock.Quantity -= line.Quantity;

            transfer.Items.Add(new StockTransferItem
            {
                BusinessId = businessId,
                StockTransferId = transfer.Id,
                ProductId = prod.Id,
                ProductNameSnapshot = prod.Name,
                Quantity = line.Quantity
            });

            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                BranchId = fromBranch.Id,
                ProductId = prod.Id,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Adjustment,
                QuantityDelta = -line.Quantity,
                StockAfter = srcStock.Quantity,
                ReferenceType = "StockTransferOut",
                ReferenceId = transfer.Id,
                Notes = request.TwoStep
                    ? $"{transferNo}: Dispatched (In-Transit) from {fromBranch.Name} to {toBranch.Name}"
                    : $"{transferNo}: Out from {fromBranch.Name} to {toBranch.Name}"
            });

            if (!request.TwoStep)
            {
                if (!toStocks.TryGetValue(prod.Id, out var dstStock))
                {
                    dstStock = new BranchProductStock
                    {
                        BusinessId = businessId,
                        BranchId = toBranch.Id,
                        ProductId = prod.Id,
                        Quantity = 0m
                    };
                    db.BranchProductStocks.Add(dstStock);
                    toStocks[prod.Id] = dstStock;
                }
                dstStock.Quantity += line.Quantity;

                db.StockTransactions.Add(new StockTransaction
                {
                    BusinessId = businessId,
                    BranchId = toBranch.Id,
                    ProductId = prod.Id,
                    CreatedByUserId = userId,
                    TransactionType = StockTransactionType.Adjustment,
                    QuantityDelta = line.Quantity,
                    StockAfter = dstStock.Quantity,
                    ReferenceType = "StockTransferIn",
                    ReferenceId = transfer.Id,
                    Notes = $"{transferNo}: In to {toBranch.Name} from {fromBranch.Name}"
                });
            }
        }

        db.StockTransfers.Add(transfer);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync(
            request.TwoStep ? "BranchStockDispatched" : "BranchStockTransferred",
            nameof(StockTransfer),
            transfer.Id.ToString(),
            null,
            new { transferNo, From = fromBranch.Name, To = toBranch.Name, ItemCount = transfer.Items.Count, transfer.Status },
            businessId,
            ct);

        await tx.CommitAsync(ct);

        eventBus?.Publish(businessId, "stock.transfer", new { transfer.Id, transfer.TransferNumber, transfer.Status, FromBranchId = fromBranch.Id, ToBranchId = toBranch.Id });

        var userName = await db.Users.Where(u => u.Id == userId).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Staff";
        return MapTransfer(transfer, fromBranch.Name, toBranch.Name, userName);
    }

    public async Task<StockTransferDto> ReceiveTransferAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var transfer = await db.StockTransfers
            .Include(t => t.FromBranch)
            .Include(t => t.ToBranch)
            .Include(t => t.CreatedByUser)
            .Include(t => t.Items)
            .FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Stock transfer not found.");

        if (transfer.Status != "InTransit")
            throw new DomainException($"Transfer '{transfer.TransferNumber}' is '{transfer.Status}' and cannot be received.");

        var assignedBranchId = await BranchStockSync.GetAssignedBranchIdAsync(db, tenantContext, businessId, ct);
        if (assignedBranchId.HasValue && assignedBranchId.Value != transfer.ToBranchId)
            throw new ForbiddenAppException("Only destination branch staff or an unrestricted manager can receive this transfer.");

        await BranchStockSync.EnsureBranchStocksInitializedAsync(db, businessId, transfer.ToBranchId, transfer.ToBranch.IsDefault, ct);

        var prodIds = transfer.Items.Select(i => i.ProductId).Distinct().ToList();
        var toStocks = await db.BranchProductStocks
            .Where(s => s.BranchId == transfer.ToBranchId && prodIds.Contains(s.ProductId))
            .ToDictionaryAsync(s => s.ProductId, ct);

        foreach (var line in transfer.Items)
        {
            if (!toStocks.TryGetValue(line.ProductId, out var dstStock))
            {
                dstStock = new BranchProductStock
                {
                    BusinessId = businessId,
                    BranchId = transfer.ToBranchId,
                    ProductId = line.ProductId,
                    Quantity = 0m
                };
                db.BranchProductStocks.Add(dstStock);
                toStocks[line.ProductId] = dstStock;
            }
            dstStock.Quantity += line.Quantity;

            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                BranchId = transfer.ToBranchId,
                ProductId = line.ProductId,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Adjustment,
                QuantityDelta = line.Quantity,
                StockAfter = dstStock.Quantity,
                ReferenceType = "StockTransferIn",
                ReferenceId = transfer.Id,
                Notes = $"{transfer.TransferNumber}: Received at {transfer.ToBranch.Name} from {transfer.FromBranch.Name}"
            });
        }

        transfer.Status = "Received";
        transfer.ReceivedAt = DateTime.UtcNow;
        transfer.ReceivedByUserId = userId;
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("BranchStockReceived", nameof(StockTransfer), transfer.Id.ToString(), null,
            new { transfer.TransferNumber, To = transfer.ToBranch.Name }, businessId, ct);
        await tx.CommitAsync(ct);

        eventBus?.Publish(businessId, "stock.transfer", new { transfer.Id, transfer.TransferNumber, transfer.Status, transfer.ToBranchId });

        return MapTransfer(transfer);
    }

    public async Task<StockTransferDto> CancelTransferAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        var transfer = await db.StockTransfers
            .Include(t => t.FromBranch)
            .Include(t => t.ToBranch)
            .Include(t => t.CreatedByUser)
            .Include(t => t.Items)
            .FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Stock transfer not found.");

        if (transfer.Status != "InTransit")
            throw new DomainException("Only In-Transit transfers can be cancelled.");

        var assignedBranchId = await BranchStockSync.GetAssignedBranchIdAsync(db, tenantContext, businessId, ct);
        if (assignedBranchId.HasValue && assignedBranchId.Value != transfer.FromBranchId)
            throw new ForbiddenAppException("Only source branch staff or an unrestricted manager can cancel an in-transit dispatch.");

        await BranchStockSync.EnsureBranchStocksInitializedAsync(db, businessId, transfer.FromBranchId, transfer.FromBranch.IsDefault, ct);

        var prodIds = transfer.Items.Select(i => i.ProductId).Distinct().ToList();
        var fromStocks = await db.BranchProductStocks
            .Where(s => s.BranchId == transfer.FromBranchId && prodIds.Contains(s.ProductId))
            .ToDictionaryAsync(s => s.ProductId, ct);

        foreach (var line in transfer.Items)
        {
            if (!fromStocks.TryGetValue(line.ProductId, out var srcStock))
            {
                srcStock = new BranchProductStock
                {
                    BusinessId = businessId,
                    BranchId = transfer.FromBranchId,
                    ProductId = line.ProductId,
                    Quantity = 0m
                };
                db.BranchProductStocks.Add(srcStock);
                fromStocks[line.ProductId] = srcStock;
            }
            srcStock.Quantity += line.Quantity;

            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = businessId,
                BranchId = transfer.FromBranchId,
                ProductId = line.ProductId,
                CreatedByUserId = userId,
                TransactionType = StockTransactionType.Adjustment,
                QuantityDelta = line.Quantity,
                StockAfter = srcStock.Quantity,
                ReferenceType = "StockTransferCancelled",
                ReferenceId = transfer.Id,
                Notes = $"{transfer.TransferNumber}: Cancelled In-Transit & returned to {transfer.FromBranch.Name}"
            });
        }

        transfer.Status = "Cancelled";
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("BranchStockTransferCancelled", nameof(StockTransfer), transfer.Id.ToString(), null,
            new { transfer.TransferNumber }, businessId, ct);
        await tx.CommitAsync(ct);

        eventBus?.Publish(businessId, "stock.transfer", new { transfer.Id, transfer.TransferNumber, transfer.Status, transfer.FromBranchId });

        return MapTransfer(transfer);
    }

    public async Task<(byte[] Content, string FileName)> GetTransferChallanPdfAsync(Guid id, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var transfer = await db.StockTransfers
            .AsNoTracking()
            .Include(t => t.FromBranch)
            .Include(t => t.ToBranch)
            .Include(t => t.CreatedByUser)
            .Include(t => t.Items).ThenInclude(i => i.Product)
            .FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Stock transfer not found.");

        var assignedBranchId = await BranchStockSync.GetAssignedBranchIdAsync(db, tenantContext, businessId, ct);
        if (assignedBranchId.HasValue && assignedBranchId.Value != transfer.FromBranchId && assignedBranchId.Value != transfer.ToBranchId)
            throw new ForbiddenAppException("Your staff account is restricted to its assigned store branch.");

        var settings = await db.BusinessSettings.AsNoTracking().FirstOrDefaultAsync(s => s.BusinessId == businessId, ct);
        var pdfSvc = challanPdfService ?? throw new InvalidOperationException("Challan PDF generator is not registered.");

        var data = new TransferChallanPdfData(
            settings?.BusinessDisplayName ?? "AKNOVA Store",
            settings?.Address ?? string.Empty,
            settings?.Phone ?? string.Empty,
            settings?.Gstin,
            transfer.TransferNumber,
            transfer.TransferDate,
            transfer.Status,
            transfer.ReceivedAt,
            transfer.FromBranch.Name,
            transfer.FromBranch.Code,
            transfer.FromBranch.Address,
            transfer.ToBranch.Name,
            transfer.ToBranch.Code,
            transfer.ToBranch.Address,
            transfer.Notes,
            transfer.CreatedByUser.FullName,
            transfer.Items.Select(i => new TransferChallanItemPdfData(
                i.ProductNameSnapshot,
                i.Product?.Sku,
                i.Product?.Unit ?? "pcs",
                i.Quantity)).ToList());

        return (pdfSvc.GenerateTransferChallanPdf(data), $"{transfer.TransferNumber}-challan.pdf");
    }
}
