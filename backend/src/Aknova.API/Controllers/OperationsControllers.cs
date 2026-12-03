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
        CancellationToken ct)
        => Ok(await expenseService.GetExpensesAsync(fromDate, toDate, ct));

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
    public async Task<ActionResult<CurrentShiftSummaryDto>> GetCurrentSummary(CancellationToken ct)
        => Ok(await shiftService.GetCurrentSummaryAsync(ct));

    [HttpPost("close")]
    [RequirePermission(RolePermissionCatalog.RegisterEdit)]
    public async Task<ActionResult<ShiftCloseDto>> CloseShift([FromBody] CloseShiftRequest request, CancellationToken ct)
        => Ok(await shiftService.CloseShiftAsync(request, ct));

    [HttpGet("history")]
    [RequirePermission(RolePermissionCatalog.RegisterView)]
    public async Task<ActionResult<IReadOnlyList<ShiftCloseDto>>> GetHistory(CancellationToken ct)
        => Ok(await shiftService.GetHistoryAsync(ct));

    [HttpGet("{id:guid}/pdf")]
    [RequirePermission(RolePermissionCatalog.RegisterView)]
    public async Task<IActionResult> DownloadPdf(Guid id, CancellationToken ct)
    {
        var (content, fileName) = await shiftService.GetPdfAsync(id, ct);
        return File(content, "application/pdf", fileName);
    }
}
