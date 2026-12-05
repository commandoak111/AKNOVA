using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/reports")]
[Authorize]
public sealed class ReportsController(
    IReportService reportService,
    IGstComplianceService gstCompliance) : ControllerBase
{
    [HttpGet("daily")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<ActionResult<SalesReportDto>> GetDaily([FromQuery] DateOnly? date, [FromQuery] Guid? branchId, CancellationToken ct)
        => Ok(await reportService.GetDailyReportAsync(date ?? DateOnly.FromDateTime(DateTime.UtcNow), ct, branchId));

    [HttpGet("monthly")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<ActionResult<SalesReportDto>> GetMonthly(
        [FromQuery] int? year,
        [FromQuery] int? month,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        return Ok(await reportService.GetMonthlyReportAsync(year ?? now.Year, month ?? now.Month, ct, branchId));
    }

    [HttpGet("range")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<ActionResult<SalesReportDto>> GetRange(
        [FromQuery] DateOnly fromDate,
        [FromQuery] DateOnly toDate,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
        => Ok(await reportService.GetRangeReportAsync(fromDate, toDate, ct, branchId));

    [HttpGet("backup")]
    [RequirePermission(RolePermissionCatalog.ReportsEdit)]
    public async Task<IActionResult> DownloadBackup(CancellationToken ct)
    {
        var bytes = await reportService.ExportTenantBackupJsonAsync(ct);
        return File(bytes, "application/json", $"aknova-backup-{DateTime.UtcNow:yyyyMMdd}.json");
    }

    private static string ResolveSuffix(DateOnly? date, int? year, int? month, DateOnly? fromDate, DateOnly? toDate) =>
        fromDate.HasValue && toDate.HasValue
            ? $"{fromDate.Value:yyyyMMdd}-{toDate.Value:yyyyMMdd}"
            : date.HasValue
                ? date.Value.ToString("yyyyMMdd")
                : $"{year ?? DateTime.UtcNow.Year}-{month ?? DateTime.UtcNow.Month:D2}";

    [HttpGet("export-csv")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<IActionResult> ExportCsv(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        [FromQuery] DateOnly? fromDate,
        [FromQuery] DateOnly? toDate,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
    {
        var bytes = await reportService.ExportSalesCsvAsync(date, year, month, ct, fromDate, toDate, branchId);
        return File(bytes, "text/csv", $"aknova-sales-{ResolveSuffix(date, year, month, fromDate, toDate)}.csv");
    }

    [HttpGet("export-gst-csv")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<IActionResult> ExportGstCsv(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        [FromQuery] DateOnly? fromDate,
        [FromQuery] DateOnly? toDate,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
    {
        var bytes = await reportService.ExportGstSummaryCsvAsync(date, year, month, ct, fromDate, toDate, branchId);
        return File(bytes, "text/csv", $"aknova-gst-hsn-{ResolveSuffix(date, year, month, fromDate, toDate)}.csv");
    }

    [HttpGet("export-b2b-csv")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<IActionResult> ExportB2BCsv(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        [FromQuery] DateOnly? fromDate,
        [FromQuery] DateOnly? toDate,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
    {
        var bytes = await reportService.ExportB2BInvoicesCsvAsync(date, year, month, ct, fromDate, toDate, branchId);
        return File(bytes, "text/csv", $"aknova-b2b-gstin-{ResolveSuffix(date, year, month, fromDate, toDate)}.csv");
    }

    [HttpGet("export-purchase-itc-csv")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<IActionResult> ExportPurchaseItcCsv(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        [FromQuery] DateOnly? fromDate,
        [FromQuery] DateOnly? toDate,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
    {
        var bytes = await reportService.ExportPurchaseItcCsvAsync(date, year, month, ct, fromDate, toDate, branchId);
        return File(bytes, "text/csv", $"aknova-purchase-itc-{ResolveSuffix(date, year, month, fromDate, toDate)}.csv");
    }

    [HttpGet("export-gstr1-json")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<IActionResult> ExportGstr1Json(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        [FromQuery] DateOnly? fromDate,
        [FromQuery] DateOnly? toDate,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
    {
        var bytes = await gstCompliance.ExportGstr1JsonAsync(date, year, month, fromDate, toDate, branchId, ct);
        return File(bytes, "application/json", $"aknova-gstr1-{ResolveSuffix(date, year, month, fromDate, toDate)}.json");
    }

    [HttpGet("export-tally-xml")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<IActionResult> ExportTallyXml(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        [FromQuery] DateOnly? fromDate,
        [FromQuery] DateOnly? toDate,
        [FromQuery] Guid? branchId,
        CancellationToken ct)
    {
        var bytes = await gstCompliance.ExportTallyXmlAsync(date, year, month, fromDate, toDate, branchId, ct);
        return File(bytes, "application/xml", $"aknova-tally-vouchers-{ResolveSuffix(date, year, month, fromDate, toDate)}.xml");
    }

    [HttpGet("audit-logs")]
    [RequirePermission(RolePermissionCatalog.ReportsView)]
    public async Task<ActionResult<IReadOnlyList<AuditLogDto>>> GetAuditLogs(
        [FromQuery] int? skip = null,
        [FromQuery] int? take = null,
        CancellationToken ct = default)
        => Ok(await reportService.GetAuditLogsAsync(ct, skip, take));
}
