using System.ComponentModel.DataAnnotations;
using Aknova.Domain.Enums;

namespace Aknova.Application.DTOs;

public sealed record TenantUserDto(
    Guid Id,
    string FullName,
    string Email,
    string Phone,
    string Role,
    bool IsActive,
    DateTime? LastLoginAt,
    DateTime CreatedAt,
    bool HasCounterPin = false,
    Guid? AssignedBranchId = null,
    string? AssignedBranchName = null
);

public sealed record CreateTenantUserRequest(
    [Required, MaxLength(120)] string FullName,
    [Required, EmailAddress, MaxLength(180)] string Email,
    [Required, MaxLength(25)] string Phone,
    [Required] string Role,
    [Required, MinLength(8), MaxLength(100)] string Password,
    [RegularExpression(@"^\d{4,6}$", ErrorMessage = "Counter PIN must be 4 to 6 digits.")] string? CounterPin = null,
    Guid? AssignedBranchId = null
);

public sealed record UpdateTenantUserRequest(
    [Required, MaxLength(120)] string FullName,
    [Required, MaxLength(25)] string Phone,
    [Required] string Role,
    [RegularExpression(@"^\d{4,6}$", ErrorMessage = "Counter PIN must be 4 to 6 digits.")] string? CounterPin = null,
    Guid? AssignedBranchId = null
);

public sealed record ResetUserPasswordRequest(
    [Required, MinLength(8), MaxLength(100)] string NewPassword
);

public sealed record UpdateUserStatusRequest(bool IsActive);

public sealed record UserSeatUsageDto(int ActiveUsers, int MaxUsers, string PlanName);

public sealed record CounterRosterUserDto(Guid Id, string FullName, string Role);

public sealed record StaffRecentInvoiceDto(
    Guid Id,
    string InvoiceNumber,
    DateTime InvoiceDate,
    decimal GrandTotal,
    string Status
);

public sealed record StaffRecentShiftDto(
    Guid Id,
    DateTime ClosedAt,
    decimal ExpectedCash,
    decimal CountedCash,
    decimal Variance
);

public sealed record StaffActivitySummaryDto(
    Guid UserId,
    string FullName,
    string Role,
    int InvoiceCount,
    decimal TotalSalesAmount,
    int ShiftCloseCount,
    IReadOnlyList<StaffRecentInvoiceDto> RecentInvoices,
    IReadOnlyList<StaffRecentShiftDto> RecentShifts
);

public sealed record PermissionModuleDto(
    string Key,
    string Label,
    string Description,
    string ViewPermission,
    string EditPermission
);

public sealed record RolePermissionConfigDto(
    string RoleName,
    bool IsCustomized,
    IReadOnlyList<string> Permissions,
    string? Description = null,
    bool IsCustom = false,
    int AssignedUserCount = 0
);

public sealed record RolePermissionMatrixDto(
    IReadOnlyList<PermissionModuleDto> Modules,
    IReadOnlyList<RolePermissionConfigDto> Roles
);

public sealed record UpdateRolePermissionsRequest(IReadOnlyList<string> Permissions);

public sealed record CreateCustomRoleRequest(
    [Required, MaxLength(50)] string Name,
    [MaxLength(250)] string? Description = null,
    IReadOnlyList<string>? Permissions = null
);

public sealed record UpdateCustomRoleRequest(
    [Required, MaxLength(50)] string Name,
    [MaxLength(250)] string? Description = null,
    IReadOnlyList<string>? Permissions = null
);

public sealed record SubscriptionPlanDto(
    Guid Id,
    string Code,
    string Name,
    decimal MonthlyPrice,
    int MaxUsers,
    int MaxProducts,
    IReadOnlyList<string> Features,
    bool IsActive,
    IReadOnlyList<string>? DisabledModules = null
);

public sealed record SaveSubscriptionPlanRequest(
    [Required, MaxLength(30)] string Code,
    [Required, MaxLength(80)] string Name,
    [Range(0, 1000000)] decimal MonthlyPrice,
    [Range(1, 10000)] int MaxUsers,
    [Range(1, 10000000)] int MaxProducts,
    [Required] IReadOnlyList<string> Features,
    bool IsActive = true,
    IReadOnlyList<string>? DisabledModules = null
);

public sealed record TenantSubscriptionDto(
    Guid SubscriptionId,
    string PlanCode,
    string PlanName,
    decimal MonthlyPrice,
    int MaxUsers,
    int MaxProducts,
    string Status,
    DateTime StartDate,
    DateTime EndDate,
    bool AutoRenew,
    int CurrentUsers,
    int CurrentProducts,
    bool IsExpired = false
);

public sealed record ChangePlanRequest([Required] string PlanCode);

public sealed record CreateCheckoutRequest([Required] string PlanCode);

public sealed record CheckoutOrderDto(
    string OrderId,
    string PlanCode,
    string PlanName,
    decimal Amount,
    string Currency,
    string Provider,
    string? GatewayKeyId,
    bool RequiresGatewayPayment
);

public sealed record VerifySubscriptionPaymentRequest(
    [Required, MaxLength(100)] string OrderId,
    [MaxLength(100)] string? PaymentId = null,
    [MaxLength(200)] string? Signature = null
);

public sealed record SubscriptionPaymentDto(
    Guid Id,
    string PlanCode,
    decimal Amount,
    string Currency,
    string Provider,
    string ProviderOrderId,
    string? ProviderPaymentId,
    string Status,
    DateTime CreatedAt,
    DateTime? PaidAt
);

public sealed record PaymentBreakdownDto(string PaymentMethod, decimal Amount, int Count);

public sealed record TopProductSalesDto(Guid? ProductId, string ProductName, decimal QuantitySold, decimal Revenue);

public sealed record DailySalesBucketDto(DateOnly Date, int InvoiceCount, decimal TotalSales);

public sealed record GstSlabBreakdownDto(
    decimal TaxRate,
    decimal TaxableValue,
    decimal TaxAmount,
    decimal CgstAmount,
    decimal SgstAmount,
    decimal IgstAmount = 0m);

public sealed record CashierBreakdownDto(
    Guid UserId,
    string StaffName,
    int InvoiceCount,
    decimal NetRevenue);

public sealed record CategoryBreakdownDto(
    Guid CategoryId,
    string CategoryName,
    decimal QuantitySold,
    decimal Revenue);

public sealed record CreditAgeingSummaryDto(
    decimal Current0To30Days,
    decimal Days31To60,
    decimal Days61Plus,
    int CustomersWithDue);

public sealed record BranchSalesBreakdownDto(
    Guid? BranchId,
    string BranchName,
    int InvoiceCount,
    decimal NetRevenue,
    decimal TaxAmount,
    decimal CashCollected,
    decimal UpiCollected,
    decimal CardCollected);

public sealed record ExpenseCategoryBreakdownDto(
    string Category,
    decimal Amount,
    int Count,
    decimal SharePercent);

public sealed record SalesReportDto(
    string PeriodLabel,
    int PaidInvoiceCount,
    int CancelledInvoiceCount,
    decimal GrossSales,
    decimal TotalDiscounts,
    decimal TotalTax,
    decimal NetRevenue,
    decimal CostOfGoodsSold,
    decimal EstimatedProfit,
    IReadOnlyList<PaymentBreakdownDto> PaymentBreakdown,
    IReadOnlyList<TopProductSalesDto> TopProducts,
    IReadOnlyList<DailySalesBucketDto> DailySeries,
    IReadOnlyList<GstSlabBreakdownDto>? TaxBreakdown = null,
    decimal InputTaxCredit = 0m,
    decimal NetGstPayable = 0m,
    decimal TotalExpenses = 0m,
    decimal CashExpenses = 0m,
    decimal NetProfitAfterExpenses = 0m,
    IReadOnlyList<CashierBreakdownDto>? CashierBreakdown = null,
    IReadOnlyList<CategoryBreakdownDto>? CategoryBreakdown = null,
    CreditAgeingSummaryDto? CreditAgeing = null,
    IReadOnlyList<BranchSalesBreakdownDto>? BranchBreakdown = null,
    IReadOnlyList<ExpenseCategoryBreakdownDto>? ExpenseCategoryBreakdown = null
);

public sealed record AuditLogDto(
    Guid Id,
    string Action,
    string EntityName,
    string EntityId,
    string? OldValuesJson,
    string? NewValuesJson,
    string? IpAddress,
    string? PerformedByName,
    DateTime CreatedAt
);

public sealed record PlatformStatsDto(
    int TotalBusinesses,
    int ActiveBusinesses,
    int ActiveSubscriptions,
    int TotalUsers,
    int TotalInvoices,
    decimal PlatformBilledVolume,
    int TotalEnquiries,
    int OpenEnquiries
);

public sealed record AdminBusinessDto(
    Guid Id,
    string Name,
    string OwnerName,
    string Email,
    string Phone,
    string City,
    string State,
    bool IsActive,
    string? PlanName,
    string? SubscriptionStatus,
    int UserCount,
    int InvoiceCount,
    DateTime CreatedAt,
    string? PlanCode = null,
    DateTime? SubscriptionEndDate = null,
    int ProductCount = 0,
    int BranchCount = 0,
    decimal BilledVolume = 0m,
    int? MaxUsersOverride = null,
    int? MaxProductsOverride = null,
    IReadOnlyList<string>? DisabledModules = null,
    string? AdminNotes = null
);

public sealed record AdminFeatureModuleDto(
    string Key,
    string Label,
    string Description,
    bool Enabled,
    bool LockedByPlan = false
);

public sealed record AdminClientUserDto(
    Guid Id,
    string FullName,
    string Email,
    string Phone,
    string Role,
    bool IsActive,
    bool EmailVerified,
    DateTime? LastLoginAt,
    DateTime CreatedAt,
    Guid? AssignedBranchId,
    string? AssignedBranchName
);

public sealed record AdminClientBranchDto(
    Guid Id,
    string Name,
    string Code,
    string? Address,
    string? Phone,
    bool IsDefault,
    bool IsActive
);

public sealed record AdminClientUsageDto(
    int ActiveUsers,
    int TotalUsers,
    int EffectiveMaxUsers,
    int ActiveProducts,
    int EffectiveMaxProducts,
    int ActiveBranches,
    int TotalInvoices,
    decimal BilledVolume
);

public sealed record AdminClientSubscriptionDetailDto(
    Guid? SubscriptionId,
    string PlanCode,
    string PlanName,
    decimal MonthlyPrice,
    string Status,
    DateTime StartDate,
    DateTime EndDate,
    bool AutoRenew,
    int PlanMaxUsers,
    int PlanMaxProducts
);

public sealed record AdminBusinessDetailDto(
    Guid Id,
    string Name,
    string OwnerName,
    string Email,
    string Phone,
    string City,
    string State,
    bool IsActive,
    DateTime CreatedAt,
    int? MaxUsersOverride,
    int? MaxProductsOverride,
    string? AdminNotes,
    IReadOnlyList<string> DisabledModules,
    IReadOnlyList<AdminFeatureModuleDto> Modules,
    AdminClientUsageDto Usage,
    AdminClientSubscriptionDetailDto? Subscription,
    BusinessSettingsDto? Settings,
    IReadOnlyList<AdminClientUserDto> Users,
    IReadOnlyList<AdminClientBranchDto> Branches
);

public sealed record UpdateAdminBusinessControlsRequest(
    [Required, MaxLength(150)] string Name,
    [Required, MaxLength(120)] string OwnerName,
    [Required, EmailAddress, MaxLength(180)] string Email,
    [Required, MaxLength(25)] string Phone,
    [Required, MaxLength(80)] string City,
    [Required, MaxLength(80)] string State,
    bool IsActive,
    [Range(1, 100000)] int? MaxUsersOverride = null,
    [Range(1, 10000000)] int? MaxProductsOverride = null,
    IReadOnlyList<string>? DisabledModules = null,
    [MaxLength(1000)] string? AdminNotes = null
);

public sealed record UpdateAdminBusinessSubscriptionRequest(
    [Required] string PlanCode,
    [Required] SubscriptionStatus Status,
    DateTime StartDate,
    DateTime EndDate,
    bool AutoRenew = true
);

public sealed record UpdateAdminClientUserAccessRequest(
    [Required] string Role,
    Guid? AssignedBranchId = null,
    bool? EmailVerified = null,
    [RegularExpression(@"^\d{4,6}$", ErrorMessage = "Counter PIN must be 4 to 6 digits.")] string? CounterPin = null
);

public sealed record AdminSubscriptionDto(
    Guid Id,
    Guid BusinessId,
    string BusinessName,
    string PlanName,
    string PlanCode,
    decimal MonthlyPrice,
    string Status,
    DateTime StartDate,
    DateTime EndDate,
    bool AutoRenew = true
);

public sealed record UpdateBusinessStatusRequest(bool IsActive);

public sealed record PlatformSettingsDto(
    string BrandName,
    string Tagline,
    string Email,
    string Phone,
    string WhatsAppNumber,
    string Location,
    string BusinessHours,
    string AnnouncementText
);

public sealed record UpdatePlatformSettingsRequest(
    [Required, MaxLength(100)] string BrandName,
    [Required, MaxLength(200)] string Tagline,
    [Required, EmailAddress, MaxLength(180)] string Email,
    [Required, MaxLength(30)] string Phone,
    [Required, MaxLength(25)] string WhatsAppNumber,
    [Required, MaxLength(150)] string Location,
    [Required, MaxLength(150)] string BusinessHours,
    [MaxLength(300)] string AnnouncementText
);

public sealed record WebsitePackageDto(
    Guid Id,
    string Code,
    string Name,
    decimal Price,
    string? PricePrefix,
    string Tagline,
    string AudienceLabel,
    string DeliveryEstimate,
    IReadOnlyList<string> Features,
    bool IsPopular,
    int DisplayOrder,
    bool IsActive
);

public sealed record SaveWebsitePackageRequest(
    [Required, MaxLength(40)] string Code,
    [Required, MaxLength(120)] string Name,
    [Range(0, 10000000)] decimal Price,
    [MaxLength(30)] string? PricePrefix,
    [Required, MaxLength(300)] string Tagline,
    [Required, MaxLength(120)] string AudienceLabel,
    [Required, MaxLength(60)] string DeliveryEstimate,
    [Required] IReadOnlyList<string> Features,
    bool IsPopular,
    int DisplayOrder,
    bool IsActive = true
);

public sealed record PublicSiteConfigDto(
    PlatformSettingsDto Brand,
    IReadOnlyList<WebsitePackageDto> WebsitePackages,
    IReadOnlyList<SubscriptionPlanDto> BillingPlans
);

