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
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<IReadOnlyList<ProductDto>>> GetLowStock(CancellationToken ct)
        => Ok(await inventoryService.GetLowStockAsync(ct));

    [HttpGet("transactions")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<IReadOnlyList<StockTransactionDto>>> GetTransactions(
        [FromQuery] Guid? productId,
        CancellationToken ct)
        => Ok(await inventoryService.GetTransactionsAsync(productId, ct));

    [HttpPost("adjust")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<ProductDto>> AdjustStock([FromBody] StockAdjustmentRequest request, CancellationToken ct)
        => Ok(await inventoryService.AdjustStockAsync(request, ct));
}

[ApiController]
[Route("api/invoices")]
[Authorize]
public sealed class InvoicesController(IBillingService billingService) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<IReadOnlyList<InvoiceSummaryDto>>> GetAll(
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] string? search,
        [FromQuery] Guid? customerId,
        CancellationToken ct)
        => Ok(await billingService.GetInvoicesAsync(fromDate, toDate, search, customerId, ct));

    [HttpGet("{id:guid}")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<InvoiceDetailDto>> GetById(Guid id, CancellationToken ct)
        => Ok(await billingService.GetInvoiceByIdAsync(id, ct));

    [HttpPost]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<InvoiceDetailDto>> Create([FromBody] CreateInvoiceRequest request, CancellationToken ct)
    {
        var created = await billingService.CreateInvoiceAsync(request, ct);
        return Created($"/api/invoices/{created.Id}", created);
    }

    [HttpPost("{id:guid}/cancel")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<InvoiceDetailDto>> Cancel(
        Guid id,
        [FromBody] CancelInvoiceRequest request,
        CancellationToken ct)
        => Ok(await billingService.CancelInvoiceAsync(id, request, ct));

    [HttpPost("{id:guid}/return")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<InvoiceDetailDto>> ReturnItems(
        Guid id,
        [FromBody] ReturnInvoiceRequest request,
        CancellationToken ct)
        => Ok(await billingService.ReturnItemsAsync(id, request, ct));

    [HttpGet("{id:guid}/pdf")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<IActionResult> DownloadPdf(Guid id, CancellationToken ct)
    {
        var (content, fileName) = await billingService.GetInvoicePdfAsync(id, ct);
        return File(content, "application/pdf", fileName);
    }
}

[ApiController]
[Route("api/dashboard")]
[Authorize]
public sealed class DashboardController(IDashboardService dashboardService) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<DashboardSummaryDto>> GetSummary(CancellationToken ct)
        => Ok(await dashboardService.GetSummaryAsync(ct));
}

