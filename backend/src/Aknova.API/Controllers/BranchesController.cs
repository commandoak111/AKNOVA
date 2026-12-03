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
    public async Task<ActionResult<BranchDto>> Create([FromBody] SaveBranchRequest request, CancellationToken ct)
        => Ok(await branchService.CreateBranchAsync(request, ct));

    [HttpPut("{id:guid}")]
    [RequirePermission(RolePermissionCatalog.SettingsEdit)]
    public async Task<ActionResult<BranchDto>> Update(Guid id, [FromBody] SaveBranchRequest request, CancellationToken ct)
        => Ok(await branchService.UpdateBranchAsync(id, request, ct));

    [HttpGet("{id:guid}/stock")]
    [RequirePermission(RolePermissionCatalog.InventoryView)]
    public async Task<ActionResult<IReadOnlyList<BranchStockItemDto>>> GetStock(Guid id, CancellationToken ct)
        => Ok(await branchService.GetBranchStockAsync(id, ct));

    [HttpGet("transfers")]
    [RequirePermission(RolePermissionCatalog.InventoryView)]
    public async Task<ActionResult<IReadOnlyList<StockTransferDto>>> GetTransfers(CancellationToken ct)
        => Ok(await branchService.GetTransfersAsync(ct));

    [HttpPost("transfer")]
    [RequirePermission(RolePermissionCatalog.InventoryEdit)]
    public async Task<ActionResult<StockTransferDto>> Transfer([FromBody] CreateStockTransferRequest request, CancellationToken ct)
        => Ok(await branchService.TransferStockAsync(request, ct));
}
