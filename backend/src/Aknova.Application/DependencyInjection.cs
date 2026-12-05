using Aknova.Application.Services;
using Microsoft.Extensions.DependencyInjection;

namespace Aknova.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IEnquiryService, EnquiryService>();
        services.AddScoped<IBusinessSettingsService, BusinessSettingsService>();
        services.AddScoped<ICategoryService, CategoryService>();
        services.AddScoped<IProductService, ProductService>();
        services.AddScoped<ICustomerService, CustomerService>();
        services.AddScoped<IInventoryService, InventoryService>();
        services.AddScoped<IBillingService, BillingService>();
        services.AddScoped<IDashboardService, DashboardService>();
        services.AddScoped<ITenantUserService, TenantUserService>();
        services.AddScoped<IRolePermissionService, RolePermissionService>();
        services.AddScoped<ITenantSubscriptionService, TenantSubscriptionService>();
        services.AddScoped<IReportService, ReportService>();
        services.AddScoped<ISuperAdminService, SuperAdminService>();
        services.AddScoped<IPlatformConfigService, PlatformConfigService>();
        services.AddScoped<IAiAssistantService, AiAssistantService>();
        services.AddScoped<IPurchaseService, PurchaseService>();
        services.AddScoped<IExpenseService, ExpenseService>();
        services.AddScoped<IQuotationService, QuotationService>();
        services.AddScoped<IShiftService, ShiftService>();
        services.AddScoped<IBranchService, BranchService>();
        services.AddScoped<IGstComplianceService, GstComplianceService>();
        services.AddScoped<ICouponService, CouponService>();
        services.AddScoped<IAutomatedOpsService, AutomatedOpsService>();
        services.AddSingleton<InMemoryRealtimeEventBus>();
        services.AddSingleton<Aknova.Application.Common.IRealtimeEventBus>(sp => sp.GetRequiredService<InMemoryRealtimeEventBus>());
        services.AddSingleton<Aknova.Application.Common.IRealtimeEventStream>(sp => sp.GetRequiredService<InMemoryRealtimeEventBus>());
        return services;
    }
}

