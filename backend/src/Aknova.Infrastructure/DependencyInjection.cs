using Aknova.Application.Common;
using Aknova.Infrastructure.AI;
using Aknova.Infrastructure.Documents;
using Aknova.Infrastructure.Identity;
using Aknova.Infrastructure.Payments;
using Aknova.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Aknova.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection")
            ?? throw new InvalidOperationException("ConnectionStrings:DefaultConnection is not configured.");

        services.Configure<JwtOptions>(configuration.GetSection(JwtOptions.SectionName));

        services.AddDbContext<AppDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
            {
                npgsql.MigrationsAssembly(typeof(AppDbContext).Assembly.FullName);
                npgsql.EnableRetryOnFailure(maxRetryCount: 3, maxRetryDelay: TimeSpan.FromSeconds(5), errorCodesToAdd: null);
                npgsql.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery);
            }));

        services.AddSingleton<IRazorpayOrderGateway, RazorpayOrderGateway>();

        services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<AppDbContext>());
        services.AddScoped<IPasswordService, PasswordService>();
        services.AddScoped<IJwtTokenService, JwtTokenService>();
        services.AddScoped<IAuditService, AuditService>();
        services.AddScoped<IInvoicePdfService, QuestPdfInvoiceService>();
        services.AddScoped<ITransferChallanPdfService, QuestPdfInvoiceService>();
        services.AddScoped<IAiLlmClient, GeminiAiLlmClient>();
        services.AddScoped<IEmailSender, SmtpEmailSender>();
        var isDev = string.Equals(configuration["ASPNETCORE_ENVIRONMENT"], "Development", StringComparison.OrdinalIgnoreCase)
            || string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Development", StringComparison.OrdinalIgnoreCase);

        services.AddSingleton<IPaymentGatewaySettings>(
            new ConfigPaymentGatewaySettings(
                configuration["Razorpay:KeyId"] ?? configuration["PaymentGateway:RazorpayKeyId"],
                configuration["Razorpay:KeySecret"] ?? configuration["PaymentGateway:RazorpayKeySecret"],
                configuration["Razorpay:WebhookSecret"] ?? configuration["PaymentGateway:RazorpayWebhookSecret"],
                configuration.GetValue("PaymentGateway:AllowSandboxCheckout", isDev)));

        return services;
    }

    private sealed record ConfigPaymentGatewaySettings(
        string? RazorpayKeyId,
        string? RazorpayKeySecret,
        string? RazorpayWebhookSecret,
        bool AllowSandboxCheckout) : IPaymentGatewaySettings;
}

