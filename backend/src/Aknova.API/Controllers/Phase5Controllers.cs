using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/users")]
[Authorize]
public sealed class UsersController(ITenantUserService userService) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<IReadOnlyList<TenantUserDto>>> GetAll(CancellationToken ct)
        => Ok(await userService.GetAllAsync(ct));

    [HttpPost]
    [Authorize(Roles = RoleNames.BusinessOwner)]
    public async Task<ActionResult<TenantUserDto>> Create([FromBody] CreateTenantUserRequest request, CancellationToken ct)
    {
        var created = await userService.CreateAsync(request, ct);
        return Created($"/api/users/{created.Id}", created);
    }

    [HttpPatch("{id:guid}/status")]
    [Authorize(Roles = RoleNames.BusinessOwner)]
    public async Task<ActionResult<TenantUserDto>> UpdateStatus(
        Guid id,
        [FromBody] UpdateUserStatusRequest request,
        CancellationToken ct)
        => Ok(await userService.UpdateStatusAsync(id, request, ct));
}

[ApiController]
[Route("api/subscriptions")]
[Authorize]
public sealed class SubscriptionsController(ITenantSubscriptionService subscriptionService) : ControllerBase
{
    [HttpGet("current")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<TenantSubscriptionDto>> GetCurrent(CancellationToken ct)
        => Ok(await subscriptionService.GetCurrentAsync(ct));

    [HttpGet("plans")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<SubscriptionPlanDto>>> GetPlans(CancellationToken ct)
        => Ok(await subscriptionService.GetAvailablePlansAsync(ct));

    [HttpPost("change-plan")]
    [Authorize(Roles = RoleNames.BusinessOwner)]
    public async Task<ActionResult<TenantSubscriptionDto>> ChangePlan(
        [FromBody] ChangePlanRequest request,
        CancellationToken ct)
        => Ok(await subscriptionService.ChangePlanAsync(request, ct));
}

[ApiController]
[Route("api/reports")]
[Authorize]
public sealed class ReportsController(IReportService reportService) : ControllerBase
{
    [HttpGet("daily")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<SalesReportDto>> GetDaily([FromQuery] DateOnly? date, CancellationToken ct)
        => Ok(await reportService.GetDailyReportAsync(date ?? DateOnly.FromDateTime(DateTime.UtcNow), ct));

    [HttpGet("monthly")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<SalesReportDto>> GetMonthly(
        [FromQuery] int? year,
        [FromQuery] int? month,
        CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        return Ok(await reportService.GetMonthlyReportAsync(year ?? now.Year, month ?? now.Month, ct));
    }

    [HttpGet("backup")]
    [Authorize(Roles = RoleNames.BusinessOwner)]
    public async Task<IActionResult> DownloadBackup(CancellationToken ct)
    {
        var bytes = await reportService.ExportTenantBackupJsonAsync(ct);
        return File(bytes, "application/json", $"aknova-backup-{DateTime.UtcNow:yyyyMMdd}.json");
    }

    [HttpGet("export-csv")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<IActionResult> ExportCsv(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        CancellationToken ct)
    {
        var bytes = await reportService.ExportSalesCsvAsync(date, year, month, ct);
        var suffix = date.HasValue ? date.Value.ToString("yyyyMMdd") : $"{year ?? DateTime.UtcNow.Year}-{month ?? DateTime.UtcNow.Month:D2}";
        return File(bytes, "text/csv", $"aknova-sales-{suffix}.csv");
    }

    [HttpGet("export-gst-csv")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<IActionResult> ExportGstCsv(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        CancellationToken ct)
    {
        var bytes = await reportService.ExportGstSummaryCsvAsync(date, year, month, ct);
        var suffix = date.HasValue ? date.Value.ToString("yyyyMMdd") : $"{year ?? DateTime.UtcNow.Year}-{month ?? DateTime.UtcNow.Month:D2}";
        return File(bytes, "text/csv", $"aknova-gst-hsn-{suffix}.csv");
    }

    [HttpGet("export-b2b-csv")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<IActionResult> ExportB2BCsv(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        CancellationToken ct)
    {
        var bytes = await reportService.ExportB2BInvoicesCsvAsync(date, year, month, ct);
        var suffix = date.HasValue ? date.Value.ToString("yyyyMMdd") : $"{year ?? DateTime.UtcNow.Year}-{month ?? DateTime.UtcNow.Month:D2}";
        return File(bytes, "text/csv", $"aknova-b2b-gstin-{suffix}.csv");
    }

    [HttpGet("export-purchase-itc-csv")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<IActionResult> ExportPurchaseItcCsv(
        [FromQuery] DateOnly? date,
        [FromQuery] int? year,
        [FromQuery] int? month,
        CancellationToken ct)
    {
        var bytes = await reportService.ExportPurchaseItcCsvAsync(date, year, month, ct);
        var suffix = date.HasValue ? date.Value.ToString("yyyyMMdd") : $"{year ?? DateTime.UtcNow.Year}-{month ?? DateTime.UtcNow.Month:D2}";
        return File(bytes, "text/csv", $"aknova-purchase-itc-{suffix}.csv");
    }

    [HttpGet("audit-logs")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<IReadOnlyList<AuditLogDto>>> GetAuditLogs(CancellationToken ct)
        => Ok(await reportService.GetAuditLogsAsync(ct));
}

[ApiController]
[Route("api/public")]
public sealed class PublicConfigController(
    IPlatformConfigService configService,
    IBillingService billingService) : ControllerBase
{
    [HttpGet("site-config")]
    [AllowAnonymous]
    public async Task<ActionResult<PublicSiteConfigDto>> GetSiteConfig(CancellationToken ct)
        => Ok(await configService.GetPublicSiteConfigAsync(ct));

    [HttpGet("receipt/{token}")]
    [AllowAnonymous]
    public async Task<ActionResult<InvoiceDetailDto>> GetDigitalReceipt(string token, CancellationToken ct)
        => Ok(await billingService.GetInvoiceByPublicTokenAsync(token, ct));
}

[ApiController]
[Route("api/admin")]
[Authorize(Roles = RoleNames.SuperAdmin)]
public sealed class SuperAdminController(
    ISuperAdminService adminService,
    IPlatformConfigService configService) : ControllerBase
{
    [HttpGet("stats")]
    public async Task<ActionResult<PlatformStatsDto>> GetStats(CancellationToken ct)
        => Ok(await adminService.GetStatsAsync(ct));

    [HttpGet("businesses")]
    public async Task<ActionResult<IReadOnlyList<AdminBusinessDto>>> GetBusinesses(CancellationToken ct)
        => Ok(await adminService.GetBusinessesAsync(ct));

    [HttpPatch("businesses/{id:guid}/status")]
    public async Task<ActionResult<AdminBusinessDto>> UpdateBusinessStatus(
        Guid id,
        [FromBody] UpdateBusinessStatusRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateBusinessStatusAsync(id, request, ct));

    [HttpGet("subscriptions")]
    public async Task<ActionResult<IReadOnlyList<AdminSubscriptionDto>>> GetSubscriptions(CancellationToken ct)
        => Ok(await adminService.GetSubscriptionsAsync(ct));

    [HttpGet("plans")]
    public async Task<ActionResult<IReadOnlyList<SubscriptionPlanDto>>> GetPlans(CancellationToken ct)
        => Ok(await adminService.GetPlansAsync(ct));

    [HttpPost("plans")]
    public async Task<ActionResult<SubscriptionPlanDto>> CreatePlan(
        [FromBody] SaveSubscriptionPlanRequest request,
        CancellationToken ct)
    {
        var created = await adminService.CreatePlanAsync(request, ct);
        return Created($"/api/admin/plans/{created.Id}", created);
    }

    [HttpPut("plans/{id:guid}")]
    public async Task<ActionResult<SubscriptionPlanDto>> UpdatePlan(
        Guid id,
        [FromBody] SaveSubscriptionPlanRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdatePlanAsync(id, request, ct));

    [HttpGet("config")]
    public async Task<ActionResult<PlatformSettingsDto>> GetConfig(CancellationToken ct)
        => Ok(await configService.GetSettingsAsync(ct));

    [HttpPut("config")]
    public async Task<ActionResult<PlatformSettingsDto>> UpdateConfig(
        [FromBody] UpdatePlatformSettingsRequest request,
        CancellationToken ct)
        => Ok(await configService.UpdateSettingsAsync(request, ct));

    [HttpGet("website-packages")]
    public async Task<ActionResult<IReadOnlyList<WebsitePackageDto>>> GetWebsitePackages(CancellationToken ct)
        => Ok(await configService.GetWebsitePackagesAsync(ct));

    [HttpPost("website-packages")]
    public async Task<ActionResult<WebsitePackageDto>> CreateWebsitePackage(
        [FromBody] SaveWebsitePackageRequest request,
        CancellationToken ct)
    {
        var created = await configService.CreateWebsitePackageAsync(request, ct);
        return Created($"/api/admin/website-packages/{created.Id}", created);
    }

    [HttpPut("website-packages/{id:guid}")]
    public async Task<ActionResult<WebsitePackageDto>> UpdateWebsitePackage(
        Guid id,
        [FromBody] SaveWebsitePackageRequest request,
        CancellationToken ct)
        => Ok(await configService.UpdateWebsitePackageAsync(id, request, ct));

    [HttpDelete("website-packages/{id:guid}")]
    public async Task<IActionResult> DeleteWebsitePackage(Guid id, CancellationToken ct)
    {
        await configService.DeleteWebsitePackageAsync(id, ct);
        return NoContent();
    }
}

