using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IStorefrontService
{
    Task<PublicStoreCatalogDto> GetPublicCatalogAsync(string slug, Guid? branchId = null, CancellationToken ct = default);
    Task<StorefrontOrderDto> PlacePublicOrderAsync(string slug, PlaceStorefrontOrderRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<StorefrontOrderDto>> GetOrdersAsync(string? status = null, CancellationToken ct = default);
    Task<StorefrontOrderDto> UpdateStatusAsync(Guid id, UpdateStorefrontOrderStatusRequest request, CancellationToken ct = default);
    Task<InvoiceDetailDto> ConvertToInvoiceAsync(Guid id, ConvertStorefrontOrderRequest request, CancellationToken ct = default);
}

/// <summary>
/// Powers tenant mini-storefront online catalogs (/shop/{slug}) and incoming order conversion at POS.
/// </summary>
public sealed class StorefrontService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IBillingService billingService,
    IAuditService auditService,
    IRealtimeEventBus? eventBus = null) : IStorefrontService
{
    public async Task<PublicStoreCatalogDto> GetPublicCatalogAsync(string slug, Guid? branchId = null, CancellationToken ct = default)
    {
        var normalized = slug.Trim().ToLowerInvariant();
        var settings = await db.BusinessSettings
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Include(s => s.Business)
            .FirstOrDefaultAsync(s => s.StorefrontSlug == normalized && s.EnablePublicStorefront && s.Business.IsActive, ct)
            ?? throw new NotFoundException("Online store not found or storefront is disabled.");

        var branches = await db.Branches
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(b => b.BusinessId == settings.BusinessId && b.IsActive)
            .OrderByDescending(b => b.IsDefault)
            .ThenBy(b => b.Name)
            .ToListAsync(ct);

        var targetBranch = branchId.HasValue
            ? branches.FirstOrDefault(b => b.Id == branchId.Value) ?? branches.FirstOrDefault()
            : branches.FirstOrDefault();

        var categories = await db.Categories
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(c => c.BusinessId == settings.BusinessId && c.IsActive)
            .OrderBy(c => c.Name)
            .ToListAsync(ct);

        var products = await db.Products
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Include(p => p.Category)
            .Include(p => p.Batches)
            .Where(p => p.BusinessId == settings.BusinessId && p.IsActive && p.Category.IsActive)
            .OrderBy(p => p.Name)
            .ToListAsync(ct);

        Dictionary<Guid, decimal>? stockMap = null;
        if (targetBranch is not null)
        {
            stockMap = await db.BranchProductStocks
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(s => s.BusinessId == settings.BusinessId && s.BranchId == targetBranch.Id)
                .ToDictionaryAsync(s => s.ProductId, s => s.Quantity, ct);
        }

        var mappedProducts = products.Select(p =>
        {
            decimal? stockOverride = targetBranch is null
                ? null
                : stockMap!.TryGetValue(p.Id, out var qty)
                    ? qty
                    : (targetBranch.IsDefault ? p.CurrentStock : 0m);
            return ProductService.MapForBranch(p, stockOverride);
        }).ToList();

        return new PublicStoreCatalogDto(
            normalized,
            settings.BusinessDisplayName,
            settings.Phone,
            settings.Business.City,
            settings.Business.State,
            settings.CurrencyCode,
            settings.UpiId,
            branches.Select(b => new BranchDto(b.Id, b.Name, b.Code, b.Address, b.Phone, b.IsDefault, b.IsActive)).ToList(),
            categories.Select(c => new CategoryDto(c.Id, c.Name, c.Description, c.IsActive, 0)).ToList(),
            mappedProducts);
    }

    public async Task<StorefrontOrderDto> PlacePublicOrderAsync(string slug, PlaceStorefrontOrderRequest request, CancellationToken ct = default)
    {
        if (request.Items is null || request.Items.Count == 0)
            throw new DomainException("Add at least one item to place an order.");

        var normalized = slug.Trim().ToLowerInvariant();
        var settings = await db.BusinessSettings
            .IgnoreQueryFilters()
            .Include(s => s.Business)
            .FirstOrDefaultAsync(s => s.StorefrontSlug == normalized && s.EnablePublicStorefront && s.Business.IsActive, ct)
            ?? throw new NotFoundException("Online store not found or storefront is disabled.");

        var businessId = settings.BusinessId;
        var branch = await db.Branches
            .IgnoreQueryFilters()
            .Where(b => b.BusinessId == businessId && b.IsActive && (!request.BranchId.HasValue || b.Id == request.BranchId.Value))
            .OrderByDescending(b => b.IsDefault)
            .FirstOrDefaultAsync(ct);

        var prodIds = request.Items.Select(i => i.ProductId).Distinct().ToList();
        var products = await db.Products
            .IgnoreQueryFilters()
            .Where(p => p.BusinessId == businessId && p.IsActive && prodIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, ct);

        if (products.Count != prodIds.Count)
            throw new DomainException("One or more ordered items are unavailable.");

        var calcInputs = request.Items
            .GroupBy(i => i.ProductId)
            .Select(g =>
            {
                var p = products[g.Key];
                var qty = g.Sum(x => x.Quantity);
                var unitPrice = p.WholesalePrice is > 0 && p.WholesaleMinQty is > 0 && qty >= p.WholesaleMinQty.Value
                    ? p.WholesalePrice.Value
                    : p.SellingPrice;
                return new LineCalcInput(p.Id, p.Name, p.HsnSacCode, qty, unitPrice, 0m, p.TaxRate);
            })
            .ToList();

        var applyTax = settings.IsGstRegistered || settings.DefaultTaxRate > 0m || products.Values.Any(p => p.TaxRate > 0m);
        var calc = InvoiceCalculator.Calculate(calcInputs, 0m, applyTax, settings.DefaultTaxRate, settings.IsTaxInclusive);

        var orderNo = $"ORD-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}";
        var order = new StorefrontOrder
        {
            BusinessId = businessId,
            BranchId = branch?.Id,
            OrderNumber = orderNo,
            CustomerName = request.CustomerName.Trim(),
            CustomerPhone = request.CustomerPhone.Trim(),
            CustomerEmail = string.IsNullOrWhiteSpace(request.CustomerEmail) ? null : request.CustomerEmail.Trim(),
            DeliveryAddress = string.IsNullOrWhiteSpace(request.DeliveryAddress) ? null : request.DeliveryAddress.Trim(),
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
            Status = "Pending",
            TotalAmount = calc.GrandTotal
        };

        foreach (var line in calc.Lines)
        {
            order.Items.Add(new StorefrontOrderItem
            {
                BusinessId = businessId,
                StorefrontOrderId = order.Id,
                ProductId = line.ProductId,
                ProductNameSnapshot = line.ProductName,
                Quantity = line.Quantity,
                UnitPrice = line.UnitPrice,
                TaxRate = line.TaxRate,
                LineTotal = line.LineTotal
            });
        }

        db.StorefrontOrders.Add(order);
        await db.SaveChangesAsync(ct);

        order.Branch = branch;
        var dto = MapOrder(order);
        eventBus?.Publish(businessId, "storefront.order", new { order.Id, order.OrderNumber, order.CustomerName, order.TotalAmount, order.Status });
        return dto;
    }

    public async Task<IReadOnlyList<StorefrontOrderDto>> GetOrdersAsync(string? status = null, CancellationToken ct = default)
    {
        tenantContext.RequireBusinessId();
        var query = db.StorefrontOrders
            .AsNoTracking()
            .Include(o => o.Branch)
            .Include(o => o.Items)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(o => o.Status == status.Trim());

        var list = await query.OrderByDescending(o => o.CreatedAt).Take(100).ToListAsync(ct);
        return list.Select(MapOrder).ToList();
    }

    public async Task<StorefrontOrderDto> UpdateStatusAsync(Guid id, UpdateStorefrontOrderStatusRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var order = await db.StorefrontOrders
            .Include(o => o.Branch)
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == id, ct)
            ?? throw new NotFoundException("Storefront order not found.");

        if (order.Status == "Completed")
            throw new DomainException("Completed orders already converted to an invoice cannot change status.");

        var allowed = new[] { "Pending", "Accepted", "Ready", "Cancelled" };
        var next = allowed.FirstOrDefault(s => string.Equals(s, request.Status.Trim(), StringComparison.OrdinalIgnoreCase))
            ?? throw new DomainException("Invalid order status.");

        order.Status = next;
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("StorefrontOrderStatusUpdated", nameof(StorefrontOrder), order.Id.ToString(), null,
            new { order.OrderNumber, order.Status }, businessId, ct);

        eventBus?.Publish(businessId, "storefront.order", new { order.Id, order.OrderNumber, order.Status });
        return MapOrder(order);
    }

    public async Task<InvoiceDetailDto> ConvertToInvoiceAsync(Guid id, ConvertStorefrontOrderRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var order = await db.StorefrontOrders
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == id, ct)
            ?? throw new NotFoundException("Storefront order not found.");

        if (order.Status == "Completed" && order.ConvertedInvoiceId.HasValue)
            throw new DomainException("This online order has already been billed.");
        if (order.Status == "Cancelled")
            throw new DomainException("Cannot bill a cancelled online order.");

        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Phone == order.CustomerPhone, ct);
        if (customer is null)
        {
            customer = new Customer
            {
                BusinessId = businessId,
                Name = order.CustomerName,
                Phone = order.CustomerPhone,
                Email = order.CustomerEmail,
                Address = order.DeliveryAddress,
                IsActive = true
            };
            db.Customers.Add(customer);
            await db.SaveChangesAsync(ct);
        }

        var payments = request.Payments is { Count: > 0 }
            ? request.Payments
            : new[] { new CreateInvoicePaymentRequest(PaymentMethod.Cash, order.TotalAmount, $"Web {order.OrderNumber}") };

        var invoice = await billingService.CreateInvoiceAsync(new CreateInvoiceRequest(
            customer.Id,
            0m,
            $"Online Storefront Order {order.OrderNumber}",
            order.Items.Select(i => new CreateInvoiceItemRequest(i.ProductId, i.Quantity, 0m)).ToList(),
            payments,
            0m,
            null,
            order.BranchId), ct);

        order.Status = "Completed";
        order.ConvertedInvoiceId = invoice.Id;
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("StorefrontOrderBilled", nameof(StorefrontOrder), order.Id.ToString(), null,
            new { order.OrderNumber, invoice.InvoiceNumber }, businessId, ct);
        eventBus?.Publish(businessId, "storefront.order", new { order.Id, order.OrderNumber, order.Status, ConvertedInvoiceId = invoice.Id });

        return invoice;
    }

    private static StorefrontOrderDto MapOrder(StorefrontOrder o) => new(
        o.Id,
        o.OrderNumber,
        o.CustomerName,
        o.CustomerPhone,
        o.CustomerEmail,
        o.DeliveryAddress,
        o.Notes,
        o.Status,
        o.TotalAmount,
        o.CreatedAt,
        o.BranchId,
        o.Branch?.Name,
        o.ConvertedInvoiceId,
        o.Items.Select(i => new StorefrontOrderItemDto(
            i.Id, i.ProductId, i.ProductNameSnapshot, i.Quantity, i.UnitPrice, i.TaxRate, i.LineTotal)).ToList());
}
