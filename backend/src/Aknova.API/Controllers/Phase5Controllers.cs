using Aknova.API.Security;
using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/users")]
[Authorize]
public sealed class UsersController(
    ITenantUserService userService,
    IRolePermissionService permissionService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(RolePermissionCatalog.UsersView)]
    public async Task<ActionResult<IReadOnlyList<TenantUserDto>>> GetAll(CancellationToken ct)
        => Ok(await userService.GetAllAsync(ct));

    [HttpGet("seat-usage")]
    [RequirePermission(RolePermissionCatalog.UsersView)]
    public async Task<ActionResult<UserSeatUsageDto>> GetSeatUsage(CancellationToken ct)
        => Ok(await userService.GetSeatUsageAsync(ct));

    [HttpGet("counter-roster")]
    public async Task<ActionResult<IReadOnlyList<CounterRosterUserDto>>> GetCounterRoster(CancellationToken ct)
        => Ok(await userService.GetCounterRosterAsync(ct));

    [HttpGet("{id:guid}/activity")]
    [RequirePermission(RolePermissionCatalog.UsersView)]
    public async Task<ActionResult<StaffActivitySummaryDto>> GetActivity(Guid id, CancellationToken ct)
        => Ok(await userService.GetActivityAsync(id, ct));

    [HttpPost]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<TenantUserDto>> Create([FromBody] CreateTenantUserRequest request, CancellationToken ct)
    {
        var created = await userService.CreateAsync(request, ct);
        return Created($"/api/users/{created.Id}", created);
    }

    [HttpPut("{id:guid}")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<TenantUserDto>> Update(
        Guid id,
        [FromBody] UpdateTenantUserRequest request,
        CancellationToken ct)
        => Ok(await userService.UpdateAsync(id, request, ct));

    [HttpPost("{id:guid}/reset-password")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<TenantUserDto>> ResetPassword(
        Guid id,
        [FromBody] ResetUserPasswordRequest request,
        CancellationToken ct)
        => Ok(await userService.ResetPasswordAsync(id, request, ct));

    [HttpPatch("{id:guid}/status")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<TenantUserDto>> UpdateStatus(
        Guid id,
        [FromBody] UpdateUserStatusRequest request,
        CancellationToken ct)
        => Ok(await userService.UpdateStatusAsync(id, request, ct));

    [HttpGet("roles/permissions")]
    [RequirePermission(RolePermissionCatalog.UsersView)]
    public async Task<ActionResult<RolePermissionMatrixDto>> GetRolePermissions(CancellationToken ct)
        => Ok(await permissionService.GetMatrixAsync(ct));

    [HttpPost("roles")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<RolePermissionConfigDto>> CreateRole(
        [FromBody] CreateCustomRoleRequest request,
        CancellationToken ct)
    {
        var created = await permissionService.CreateCustomRoleAsync(request, ct);
        return Created($"/api/users/roles/{Uri.EscapeDataString(created.RoleName)}", created);
    }

    [HttpPut("roles/{roleName}")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<RolePermissionConfigDto>> UpdateRole(
        string roleName,
        [FromBody] UpdateCustomRoleRequest request,
        CancellationToken ct)
        => Ok(await permissionService.UpdateCustomRoleAsync(roleName, request, ct));

    [HttpDelete("roles/{roleName}")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<IActionResult> DeleteRole(string roleName, CancellationToken ct)
    {
        await permissionService.DeleteCustomRoleAsync(roleName, ct);
        return NoContent();
    }

    [HttpPut("roles/{roleName}/permissions")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<RolePermissionConfigDto>> UpdateRolePermissions(
        string roleName,
        [FromBody] UpdateRolePermissionsRequest request,
        CancellationToken ct)
        => Ok(await permissionService.UpdateRolePermissionsAsync(roleName, request, ct));

    [HttpDelete("roles/{roleName}/permissions")]
    [RequirePermission(RolePermissionCatalog.UsersEdit)]
    public async Task<ActionResult<RolePermissionConfigDto>> ResetRolePermissions(
        string roleName,
        CancellationToken ct)
        => Ok(await permissionService.ResetRolePermissionsAsync(roleName, ct));
}

[ApiController]
[Route("api/subscriptions")]
[Authorize]
public sealed class SubscriptionsController(ITenantSubscriptionService subscriptionService) : ControllerBase
{
    [HttpGet("current")]
    [RequirePermission(RolePermissionCatalog.SettingsView)]
    public async Task<ActionResult<TenantSubscriptionDto>> GetCurrent(CancellationToken ct)
        => Ok(await subscriptionService.GetCurrentAsync(ct));

    [HttpGet("plans")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<SubscriptionPlanDto>>> GetPlans(CancellationToken ct)
        => Ok(await subscriptionService.GetAvailablePlansAsync(ct));

    [HttpPost("change-plan")]
    [RequirePermission(RolePermissionCatalog.SettingsEdit)]
    public async Task<ActionResult<TenantSubscriptionDto>> ChangePlan(
        [FromBody] ChangePlanRequest request,
        CancellationToken ct)
        => Ok(await subscriptionService.ChangePlanAsync(request, ct));

    [HttpPost("checkout")]
    [RequirePermission(RolePermissionCatalog.SettingsEdit)]
    public async Task<ActionResult<CheckoutOrderDto>> CreateCheckout(
        [FromBody] CreateCheckoutRequest request,
        CancellationToken ct)
        => Ok(await subscriptionService.CreateCheckoutAsync(request, ct));

    [HttpPost("verify-payment")]
    [RequirePermission(RolePermissionCatalog.SettingsEdit)]
    public async Task<ActionResult<TenantSubscriptionDto>> VerifyPayment(
        [FromBody] VerifySubscriptionPaymentRequest request,
        CancellationToken ct)
        => Ok(await subscriptionService.VerifyPaymentAsync(request, ct));

    [HttpGet("payments")]
    [RequirePermission(RolePermissionCatalog.SettingsView)]
    public async Task<ActionResult<IReadOnlyList<SubscriptionPaymentDto>>> GetPayments(CancellationToken ct)
        => Ok(await subscriptionService.GetPaymentsAsync(ct));
}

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

    [HttpGet("businesses/{id:guid}")]
    public async Task<ActionResult<AdminBusinessDetailDto>> GetBusinessDetail(Guid id, CancellationToken ct)
        => Ok(await adminService.GetBusinessDetailAsync(id, ct));

    [HttpPatch("businesses/{id:guid}/status")]
    public async Task<ActionResult<AdminBusinessDto>> UpdateBusinessStatus(
        Guid id,
        [FromBody] UpdateBusinessStatusRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateBusinessStatusAsync(id, request, ct));

    [HttpPut("businesses/{id:guid}/controls")]
    public async Task<ActionResult<AdminBusinessDetailDto>> UpdateBusinessControls(
        Guid id,
        [FromBody] UpdateAdminBusinessControlsRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateBusinessControlsAsync(id, request, ct));

    [HttpPut("businesses/{id:guid}/subscription")]
    public async Task<ActionResult<AdminBusinessDetailDto>> UpdateBusinessSubscription(
        Guid id,
        [FromBody] UpdateAdminBusinessSubscriptionRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateBusinessSubscriptionAsync(id, request, ct));

    [HttpPut("businesses/{id:guid}/settings")]
    public async Task<ActionResult<AdminBusinessDetailDto>> UpdateBusinessSettings(
        Guid id,
        [FromBody] UpdateBusinessSettingsRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateBusinessSettingsAsync(id, request, ct));

    [HttpPatch("businesses/{id:guid}/users/{userId:guid}/status")]
    public async Task<ActionResult<AdminClientUserDto>> UpdateClientUserStatus(
        Guid id,
        Guid userId,
        [FromBody] UpdateUserStatusRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateClientUserStatusAsync(id, userId, request, ct));

    [HttpPost("businesses/{id:guid}/users/{userId:guid}/reset-password")]
    public async Task<ActionResult<AdminClientUserDto>> ResetClientUserPassword(
        Guid id,
        Guid userId,
        [FromBody] ResetUserPasswordRequest request,
        CancellationToken ct)
        => Ok(await adminService.ResetClientUserPasswordAsync(id, userId, request, ct));

    [HttpPatch("businesses/{id:guid}/users/{userId:guid}/access")]
    public async Task<ActionResult<AdminClientUserDto>> UpdateClientUserAccess(
        Guid id,
        Guid userId,
        [FromBody] UpdateAdminClientUserAccessRequest request,
        CancellationToken ct)
        => Ok(await adminService.UpdateClientUserAccessAsync(id, userId, request, ct));

    [HttpGet("subscriptions")]
    public async Task<ActionResult<IReadOnlyList<AdminSubscriptionDto>>> GetSubscriptions(CancellationToken ct)
        => Ok(await adminService.GetSubscriptionsAsync(ct));

    [HttpGet("plans")]
    public async Task<ActionResult<IReadOnlyList<SubscriptionPlanDto>>> GetPlans(CancellationToken ct)
        => Ok(await adminService.GetPlansAsync(ct));

    [HttpGet("feature-modules")]
    public async Task<ActionResult<IReadOnlyList<AdminFeatureModuleDto>>> GetFeatureModules(CancellationToken ct)
        => Ok(await adminService.GetFeatureModulesAsync(ct));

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

