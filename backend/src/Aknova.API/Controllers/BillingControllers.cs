using Aknova.API.Security;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/inventory")]
[Authorize]
public sealed class InventoryController(IInventoryService inventoryService) : ControllerBase
{
    [HttpGet("low-stock")]
    [RequirePermission(RolePermissionCatalog.InventoryView)]
    public async Task<ActionResult<IReadOnlyList<ProductDto>>> GetLowStock(
        [FromQuery] Guid? branchId,
        CancellationToken ct)
        => Ok(await inventoryService.GetLowStockAsync(branchId, ct));

    [HttpGet("transactions")]
    [RequirePermission(RolePermissionCatalog.InventoryView)]
    public async Task<ActionResult<IReadOnlyList<StockTransactionDto>>> GetTransactions(
        [FromQuery] Guid? productId,
        [FromQuery] Guid? branchId,
        [FromQuery] int? skip = null,
        [FromQuery] int? take = null,
        CancellationToken ct = default)
        => Ok(await inventoryService.GetTransactionsAsync(productId, branchId, ct, skip, take));

    [HttpPost("adjust")]
    [RequirePermission(RolePermissionCatalog.InventoryEdit)]
    public async Task<ActionResult<ProductDto>> AdjustStock([FromBody] StockAdjustmentRequest request, CancellationToken ct)
        => Ok(await inventoryService.AdjustStockAsync(request, ct));
}

[ApiController]
[Route("api/invoices")]
[Authorize]
public sealed class InvoicesController(IBillingService billingService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(RolePermissionCatalog.InvoicesView)]
    public async Task<ActionResult<IReadOnlyList<InvoiceSummaryDto>>> GetAll(
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] string? search,
        [FromQuery] Guid? customerId,
        [FromQuery] Guid? branchId,
        [FromQuery] int? skip = null,
        [FromQuery] int? take = null,
        CancellationToken ct = default)
        => Ok(await billingService.GetInvoicesAsync(fromDate, toDate, search, customerId, branchId, ct, skip, take));

    [HttpGet("{id:guid}")]
    [RequirePermission(RolePermissionCatalog.InvoicesView)]
    public async Task<ActionResult<InvoiceDetailDto>> GetById(Guid id, CancellationToken ct)
        => Ok(await billingService.GetInvoiceByIdAsync(id, ct));

    [HttpPost]
    [RequirePermission(RolePermissionCatalog.PosEdit)]
    public async Task<ActionResult<InvoiceDetailDto>> Create([FromBody] CreateInvoiceRequest request, CancellationToken ct)
    {
        var created = await billingService.CreateInvoiceAsync(request, ct);
        return Created($"/api/invoices/{created.Id}", created);
    }

    [HttpPost("{id:guid}/cancel")]
    [RequirePermission(RolePermissionCatalog.InvoicesEdit)]
    public async Task<ActionResult<InvoiceDetailDto>> Cancel(
        Guid id,
        [FromBody] CancelInvoiceRequest request,
        CancellationToken ct)
        => Ok(await billingService.CancelInvoiceAsync(id, request, ct));

    [HttpPost("{id:guid}/return")]
    [RequirePermission(RolePermissionCatalog.InvoicesEdit)]
    public async Task<ActionResult<InvoiceDetailDto>> ReturnItems(
        Guid id,
        [FromBody] ReturnInvoiceRequest request,
        CancellationToken ct)
        => Ok(await billingService.ReturnItemsAsync(id, request, ct));

    [HttpGet("{id:guid}/pdf")]
    [RequirePermission(RolePermissionCatalog.InvoicesView)]
    public async Task<IActionResult> DownloadPdf(Guid id, CancellationToken ct)
    {
        var (content, fileName) = await billingService.GetInvoicePdfAsync(id, ct);
        return File(content, "application/pdf", fileName);
    }

    [HttpPost("{id:guid}/generate-irn")]
    [RequirePermission(RolePermissionCatalog.InvoicesEdit)]
    public async Task<ActionResult<InvoiceDetailDto>> GenerateIrn(Guid id, CancellationToken ct)
        => Ok(await billingService.GenerateIrnAsync(id, ct));

    [HttpPost("{id:guid}/eway-bill")]
    [RequirePermission(RolePermissionCatalog.InvoicesEdit)]
    public async Task<ActionResult<InvoiceDetailDto>> AttachEWayBill(
        Guid id,
        [FromBody] AttachEWayBillRequest request,
        CancellationToken ct)
        => Ok(await billingService.AttachEWayBillAsync(id, request, ct));

    [HttpPost("{id:guid}/email-pdf")]
    [RequirePermission(RolePermissionCatalog.InvoicesView)]
    public async Task<ActionResult<EmailInvoicePdfResultDto>> EmailPdf(
        Guid id,
        [FromBody] EmailInvoicePdfRequest request,
        CancellationToken ct)
        => Ok(await billingService.EmailInvoicePdfAsync(id, request, ct));
}

[ApiController]
[Route("api/dashboard")]
[Authorize]
public sealed class DashboardController(
    IDashboardService dashboardService,
    ITenantContext tenantContext,
    ITenantReadCache readCache) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<DashboardSummaryDto>> GetSummary([FromQuery] Guid? branchId, CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var scope = $"dash:summary:{tenantContext.UserId:N}:{branchId?.ToString("N") ?? "all"}";
        return Ok(await readCache.GetOrCreateAsync(
            businessId,
            scope,
            TimeSpan.FromSeconds(25),
            () => dashboardService.GetSummaryAsync(branchId, ct)));
    }

    [HttpGet("alerts")]
    public async Task<ActionResult<IReadOnlyList<DashboardAlertDto>>> GetAlerts([FromQuery] Guid? branchId, CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var scope = $"dash:alerts:{tenantContext.UserId:N}:{branchId?.ToString("N") ?? "all"}";
        return Ok(await readCache.GetOrCreateAsync(
            businessId,
            scope,
            TimeSpan.FromSeconds(25),
            () => dashboardService.GetAlertsAsync(branchId, ct)));
    }
}

[ApiController]
[Route("api/coupons")]
[Authorize]
public sealed class CouponsController(ICouponService couponService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(RolePermissionCatalog.PosView)]
    public async Task<ActionResult<IReadOnlyList<CouponDto>>> GetAll(CancellationToken ct)
        => Ok(await couponService.GetAllAsync(ct));

    [HttpPost]
    [RequirePermission(RolePermissionCatalog.PosEdit)]
    public async Task<ActionResult<CouponDto>> Create([FromBody] SaveCouponRequest request, CancellationToken ct)
        => Ok(await couponService.CreateAsync(request, ct));

    [HttpPut("{id:guid}")]
    [RequirePermission(RolePermissionCatalog.PosEdit)]
    public async Task<ActionResult<CouponDto>> Update(Guid id, [FromBody] SaveCouponRequest request, CancellationToken ct)
        => Ok(await couponService.UpdateAsync(id, request, ct));

    [HttpDelete("{id:guid}")]
    [RequirePermission(RolePermissionCatalog.PosEdit)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await couponService.DeleteAsync(id, ct);
        return NoContent();
    }

    [HttpPost("validate")]
    [RequirePermission(RolePermissionCatalog.PosView)]
    public async Task<ActionResult<ValidateCouponResultDto>> Validate([FromBody] ValidateCouponRequest request, CancellationToken ct)
        => Ok(await couponService.ValidateAsync(request, ct));
}

