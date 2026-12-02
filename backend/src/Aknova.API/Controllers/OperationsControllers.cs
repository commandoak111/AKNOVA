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
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<IReadOnlyList<SupplierDto>>> GetSuppliers([FromQuery] string? search, CancellationToken ct)
        => Ok(await purchaseService.GetSuppliersAsync(search, ct));

    [HttpPost("suppliers")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<SupplierDto>> CreateSupplier([FromBody] SaveSupplierRequest request, CancellationToken ct)
        => Ok(await purchaseService.CreateSupplierAsync(request, ct));

    [HttpPut("suppliers/{id:guid}")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<SupplierDto>> UpdateSupplier(Guid id, [FromBody] SaveSupplierRequest request, CancellationToken ct)
        => Ok(await purchaseService.UpdateSupplierAsync(id, request, ct));

    [HttpGet("bills")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<IReadOnlyList<PurchaseBillDto>>> GetBills(CancellationToken ct)
        => Ok(await purchaseService.GetPurchaseBillsAsync(ct));

    [HttpPost("bills")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<PurchaseBillDto>> CreateBill([FromBody] CreatePurchaseBillRequest request, CancellationToken ct)
        => Ok(await purchaseService.CreatePurchaseBillAsync(request, ct));

    [HttpPost("bills/{id:guid}/pay")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<PurchaseBillDto>> PayBill(Guid id, [FromBody] PaySupplierBillRequest request, CancellationToken ct)
        => Ok(await purchaseService.PayPurchaseBillAsync(id, request, ct));
}

[ApiController]
[Route("api/expenses")]
[Authorize]
public sealed class ExpensesController(IExpenseService expenseService) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<IReadOnlyList<ExpenseDto>>> GetAll(
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        CancellationToken ct)
        => Ok(await expenseService.GetExpensesAsync(fromDate, toDate, ct));

    [HttpPost]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<ExpenseDto>> Create([FromBody] CreateExpenseRequest request, CancellationToken ct)
        => Ok(await expenseService.CreateExpenseAsync(request, ct));

    [HttpDelete("{id:guid}")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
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
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<IReadOnlyList<QuotationDto>>> GetAll(CancellationToken ct)
        => Ok(await quotationService.GetQuotationsAsync(ct));

    [HttpGet("{id:guid}")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<QuotationDto>> GetById(Guid id, CancellationToken ct)
        => Ok(await quotationService.GetByIdAsync(id, ct));

    [HttpPost]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<QuotationDto>> Create([FromBody] CreateQuotationRequest request, CancellationToken ct)
        => Ok(await quotationService.CreateAsync(request, ct));

    [HttpPost("{id:guid}/convert")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<InvoiceDetailDto>> ConvertToInvoice(
        Guid id,
        [FromBody] ConvertQuotationRequest request,
        CancellationToken ct)
        => Ok(await quotationService.ConvertToInvoiceAsync(id, request, ct));

    [HttpPost("{id:guid}/cancel")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<QuotationDto>> Cancel(Guid id, CancellationToken ct)
        => Ok(await quotationService.CancelAsync(id, ct));

    [HttpGet("{id:guid}/pdf")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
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
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<CurrentShiftSummaryDto>> GetCurrentSummary(CancellationToken ct)
        => Ok(await shiftService.GetCurrentSummaryAsync(ct));

    [HttpPost("close")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<ShiftCloseDto>> CloseShift([FromBody] CloseShiftRequest request, CancellationToken ct)
        => Ok(await shiftService.CloseShiftAsync(request, ct));

    [HttpGet("history")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<IReadOnlyList<ShiftCloseDto>>> GetHistory(CancellationToken ct)
        => Ok(await shiftService.GetHistoryAsync(ct));

    [HttpGet("{id:guid}/pdf")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<IActionResult> DownloadPdf(Guid id, CancellationToken ct)
    {
        var (content, fileName) = await shiftService.GetPdfAsync(id, ct);
        return File(content, "application/pdf", fileName);
    }
}
