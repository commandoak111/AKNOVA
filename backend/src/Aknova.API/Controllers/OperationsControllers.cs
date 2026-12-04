using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/purchases")]
[Authorize]
public sealed class PurchasesController(IPurchaseService purchaseService) : ControllerBase
{
    [HttpGet("suppliers")]
    [RequirePermission(RolePermissionCatalog.PurchasesView)]
    public async Task<ActionResult<IReadOnlyList<SupplierDto>>> GetSuppliers([FromQuery] string? search, CancellationToken ct)
        => Ok(await purchaseService.GetSuppliersAsync(search, ct));

    [HttpPost("suppliers")]
    [RequirePermission(RolePermissionCatalog.PurchasesEdit)]
    public async Task<ActionResult<SupplierDto>> CreateSupplier([FromBody] SaveSupplierRequest request, CancellationToken ct)
        => Ok(await purchaseService.CreateSupplierAsync(request, ct));

    [HttpPut("suppliers/{id:guid}")]
    [RequirePermission(RolePermissionCatalog.PurchasesEdit)]
    public async Task<ActionResult<SupplierDto>> UpdateSupplier(Guid id, [FromBody] SaveSupplierRequest request, CancellationToken ct)
        => Ok(await purchaseService.UpdateSupplierAsync(id, request, ct));

    [HttpGet("bills")]
    [RequirePermission(RolePermissionCatalog.PurchasesView)]
    public async Task<ActionResult<IReadOnlyList<PurchaseBillDto>>> GetBills(CancellationToken ct)
        => Ok(await purchaseService.GetPurchaseBillsAsync(ct));

    [HttpPost("bills")]
    [RequirePermission(RolePermissionCatalog.PurchasesEdit)]
    public async Task<ActionResult<PurchaseBillDto>> CreateBill([FromBody] CreatePurchaseBillRequest request, CancellationToken ct)
        => Ok(await purchaseService.CreatePurchaseBillAsync(request, ct));

    [HttpPost("bills/{id:guid}/pay")]
    [RequirePermission(RolePermissionCatalog.PurchasesEdit)]
    public async Task<ActionResult<PurchaseBillDto>> PayBill(Guid id, [FromBody] PaySupplierBillRequest request, CancellationToken ct)
        => Ok(await purchaseService.PayPurchaseBillAsync(id, request, ct));

    [HttpDelete("suppliers/{id:guid}")]
    [RequirePermission(RolePermissionCatalog.PurchasesEdit)]
    public async Task<IActionResult> DeleteSupplier(Guid id, CancellationToken ct)
    {
        await purchaseService.DeleteSupplierAsync(id, ct);
        return NoContent();
    }

    [HttpGet("orders")]
    [RequirePermission(RolePermissionCatalog.PurchasesView)]
    public async Task<ActionResult<IReadOnlyList<PurchaseOrderDto>>> GetOrders(CancellationToken ct)
        => Ok(await purchaseService.GetPurchaseOrdersAsync(ct));

    [HttpPost("orders")]
    [RequirePermission(RolePermissionCatalog.PurchasesEdit)]
    public async Task<ActionResult<PurchaseOrderDto>> CreateOrder([FromBody] CreatePurchaseOrderRequest request, CancellationToken ct)
        => Ok(await purchaseService.CreatePurchaseOrderAsync(request, ct));

    [HttpPost("orders/{id:guid}/receive")]
    [RequirePermission(RolePermissionCatalog.PurchasesEdit)]
    public async Task<ActionResult<PurchaseBillDto>> ReceiveOrder(Guid id, [FromBody] ReceivePurchaseOrderRequest? request, CancellationToken ct)
        => Ok(await purchaseService.ReceivePurchaseOrderAsync(id, request, ct));

    [HttpPost("orders/{id:guid}/cancel")]
    [RequirePermission(RolePermissionCatalog.PurchasesEdit)]
    public async Task<ActionResult<PurchaseOrderDto>> CancelOrder(Guid id, CancellationToken ct)
        => Ok(await purchaseService.CancelPurchaseOrderAsync(id, ct));

    [HttpGet("returns")]
    [RequirePermission(RolePermissionCatalog.PurchasesView)]
    public async Task<ActionResult<IReadOnlyList<PurchaseReturnDto>>> GetReturns(CancellationToken ct)
        => Ok(await purchaseService.GetPurchaseReturnsAsync(ct));

    [HttpPost("bills/{id:guid}/return")]
    [RequirePermission(RolePermissionCatalog.PurchasesEdit)]
    public async Task<ActionResult<PurchaseReturnDto>> ReturnBill(Guid id, [FromBody] CreatePurchaseReturnRequest request, CancellationToken ct)
        => Ok(await purchaseService.ReturnPurchaseBillAsync(id, request, ct));
}

[ApiController]
[Route("api/expenses")]
[Authorize]
public sealed class ExpensesController(IExpenseService expenseService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(RolePermissionCatalog.ExpensesView)]
    public async Task<ActionResult<IReadOnlyList<ExpenseDto>>> GetAll(
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
        => Ok(await expenseService.GetExpensesAsync(fromDate, toDate, branchId, ct));

    [HttpPost]
    [RequirePermission(RolePermissionCatalog.ExpensesEdit)]
    public async Task<ActionResult<ExpenseDto>> Create([FromBody] CreateExpenseRequest request, CancellationToken ct)
        => Ok(await expenseService.CreateExpenseAsync(request, ct));

    [HttpDelete("{id:guid}")]
    [RequirePermission(RolePermissionCatalog.ExpensesEdit)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await expenseService.DeleteExpenseAsync(id, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/quotations")]
[Authorize]
public sealed class QuotationsController(IQuotationService quotationService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(RolePermissionCatalog.PosView)]
    public async Task<ActionResult<IReadOnlyList<QuotationDto>>> GetAll(CancellationToken ct)
        => Ok(await quotationService.GetQuotationsAsync(ct));

    [HttpGet("{id:guid}")]
    [RequirePermission(RolePermissionCatalog.PosView)]
    public async Task<ActionResult<QuotationDto>> GetById(Guid id, CancellationToken ct)
        => Ok(await quotationService.GetByIdAsync(id, ct));

    [HttpPost]
    [RequirePermission(RolePermissionCatalog.PosEdit)]
    public async Task<ActionResult<QuotationDto>> Create([FromBody] CreateQuotationRequest request, CancellationToken ct)
        => Ok(await quotationService.CreateAsync(request, ct));

    [HttpPost("{id:guid}/convert")]
    [RequirePermission(RolePermissionCatalog.PosEdit)]
    public async Task<ActionResult<InvoiceDetailDto>> ConvertToInvoice(
        Guid id,
        [FromBody] ConvertQuotationRequest request,
        CancellationToken ct)
        => Ok(await quotationService.ConvertToInvoiceAsync(id, request, ct));

    [HttpPost("{id:guid}/cancel")]
    [RequirePermission(RolePermissionCatalog.PosEdit)]
    public async Task<ActionResult<QuotationDto>> Cancel(Guid id, CancellationToken ct)
        => Ok(await quotationService.CancelAsync(id, ct));

    [HttpGet("{id:guid}/pdf")]
    [RequirePermission(RolePermissionCatalog.PosView)]
    public async Task<IActionResult> DownloadPdf(Guid id, CancellationToken ct)
    {
        var (content, fileName) = await quotationService.GetPdfAsync(id, ct);
        return File(content, "application/pdf", fileName);
    }
}

[ApiController]
[Route("api/shifts")]
[Authorize]
public sealed class ShiftsController(IShiftService shiftService) : ControllerBase
{
    [HttpGet("current-summary")]
    [RequirePermission(RolePermissionCatalog.RegisterView)]
    public async Task<ActionResult<CurrentShiftSummaryDto>> GetCurrentSummary([FromQuery] Guid? branchId, CancellationToken ct)
        => Ok(await shiftService.GetCurrentSummaryAsync(branchId, ct));

    [HttpPost("open")]
    [RequirePermission(RolePermissionCatalog.RegisterEdit)]
    public async Task<ActionResult<CurrentShiftSummaryDto>> OpenShift([FromBody] OpenShiftRequest request, CancellationToken ct)
        => Ok(await shiftService.OpenShiftAsync(request, ct));

    [HttpPost("cash-movement")]
    [RequirePermission(RolePermissionCatalog.RegisterEdit)]
    public async Task<ActionResult<CashDrawerMovementDto>> RecordCashMovement([FromBody] RecordCashMovementRequest request, CancellationToken ct)
        => Ok(await shiftService.RecordCashMovementAsync(request, ct));

    [HttpPost("close")]
    [RequirePermission(RolePermissionCatalog.RegisterEdit)]
    public async Task<ActionResult<ShiftCloseDto>> CloseShift([FromBody] CloseShiftRequest request, CancellationToken ct)
        => Ok(await shiftService.CloseShiftAsync(request, ct));

    [HttpGet("history")]
    [RequirePermission(RolePermissionCatalog.RegisterView)]
    public async Task<ActionResult<IReadOnlyList<ShiftCloseDto>>> GetHistory([FromQuery] Guid? branchId, CancellationToken ct)
        => Ok(await shiftService.GetHistoryAsync(branchId, ct));

    [HttpGet("{id:guid}/pdf")]
    [RequirePermission(RolePermissionCatalog.RegisterView)]
    public async Task<IActionResult> DownloadPdf(Guid id, CancellationToken ct)
    {
        var (content, fileName) = await shiftService.GetPdfAsync(id, ct);
        return File(content, "application/pdf", fileName);
    }
}
