using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/branches")]
[Authorize]
public sealed class BranchesController(IBranchService branchService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(RolePermissionCatalog.InventoryView)]
    public async Task<ActionResult<IReadOnlyList<BranchDto>>> GetAll(CancellationToken ct)
        => Ok(await branchService.GetBranchesAsync(ct));

    [HttpPost]
    [RequirePermission(RolePermissionCatalog.SettingsEdit)]
    [RequireFeature("branches")]
    public async Task<ActionResult<BranchDto>> Create([FromBody] SaveBranchRequest request, CancellationToken ct)
        => Ok(await branchService.CreateBranchAsync(request, ct));

    [HttpPut("{id:guid}")]
    [RequirePermission(RolePermissionCatalog.SettingsEdit)]
    [RequireFeature("branches")]
    public async Task<ActionResult<BranchDto>> Update(Guid id, [FromBody] SaveBranchRequest request, CancellationToken ct)
        => Ok(await branchService.UpdateBranchAsync(id, request, ct));

    [HttpGet("{id:guid}/stock")]
    [RequirePermission(RolePermissionCatalog.InventoryView)]
    public async Task<ActionResult<IReadOnlyList<BranchStockItemDto>>> GetStock(Guid id, CancellationToken ct)
        => Ok(await branchService.GetBranchStockAsync(id, ct));

    [HttpGet("transfers")]
    [RequirePermission(RolePermissionCatalog.InventoryView)]
    public async Task<ActionResult<IReadOnlyList<StockTransferDto>>> GetTransfers(
        [FromQuery] Guid? branchId,
        CancellationToken ct)
        => Ok(await branchService.GetTransfersAsync(branchId, ct));

    [HttpPost("transfer")]
    [RequirePermission(RolePermissionCatalog.InventoryEdit)]
    [RequireFeature("branches")]
    public async Task<ActionResult<StockTransferDto>> Transfer([FromBody] CreateStockTransferRequest request, CancellationToken ct)
        => Ok(await branchService.TransferStockAsync(request, ct));

    [HttpPost("transfers/{id:guid}/receive")]
    [RequirePermission(RolePermissionCatalog.InventoryEdit)]
    [RequireFeature("branches")]
    public async Task<ActionResult<StockTransferDto>> ReceiveTransfer(Guid id, CancellationToken ct)
        => Ok(await branchService.ReceiveTransferAsync(id, ct));

    [HttpPost("transfers/{id:guid}/cancel")]
    [RequirePermission(RolePermissionCatalog.InventoryEdit)]
    [RequireFeature("branches")]
    public async Task<ActionResult<StockTransferDto>> CancelTransfer(Guid id, CancellationToken ct)
        => Ok(await branchService.CancelTransferAsync(id, ct));

    [HttpGet("transfers/{id:guid}/challan-pdf")]
    [RequirePermission(RolePermissionCatalog.InventoryView)]
    [RequireFeature("branches")]
    public async Task<IActionResult> DownloadChallanPdf(Guid id, CancellationToken ct)
    {
        var (content, fileName) = await branchService.GetTransferChallanPdfAsync(id, ct);
        return File(content, "application/pdf", fileName);
    }
}
