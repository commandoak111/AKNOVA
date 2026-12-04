using System.Net;
using System.Net.Mail;
using Aknova.Application.Common;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Aknova.Infrastructure.Identity;

/// <summary>
/// Sends transactional emails over SMTP when configured; logs safely in local development when omitted.
/// </summary>
public sealed class SmtpEmailSender(
    IConfiguration configuration,
    ILogger<SmtpEmailSender> logger) : IEmailSender
{
    private readonly string? _host = configuration["Email:SmtpHost"];

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_host);

    public bool ExposeDevResetCode =>
        string.Equals(configuration["ASPNETCORE_ENVIRONMENT"], "Development", StringComparison.OrdinalIgnoreCase) ||
        string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Development", StringComparison.OrdinalIgnoreCase);

    public async Task SendAsync(string toEmail, string subject, string textBody, CancellationToken ct = default)
        => await SendInternalAsync(toEmail, subject, textBody, null, null, null, ct);

    public async Task SendWithAttachmentAsync(
        string toEmail,
        string subject,
        string textBody,
        byte[] attachmentBytes,
        string attachmentFileName,
        string contentType = "application/pdf",
        CancellationToken ct = default)
        => await SendInternalAsync(toEmail, subject, textBody, attachmentBytes, attachmentFileName, contentType, ct);

    private async Task SendInternalAsync(
        string toEmail,
        string subject,
        string textBody,
        byte[]? attachmentBytes,
        string? attachmentFileName,
        string? contentType,
        CancellationToken ct)
    {
        if (!IsConfigured)
        {
            logger.LogInformation("SMTP not configured; skipping email to {Email} ({Subject}).", toEmail, subject);
            return;
        }

        var port = configuration.GetValue("Email:SmtpPort", 587);
        var from = configuration["Email:FromEmail"] ?? configuration["Email:FromAddress"] ?? "noreply@aknova.in";
        var fromName = configuration["Email:FromName"];
        var username = configuration["Email:Username"];
        var password = configuration["Email:Password"];
        var enableSsl = configuration.GetValue<bool?>("Email:UseSsl") ?? configuration.GetValue("Email:EnableSsl", true);

        var senderAddress = string.IsNullOrWhiteSpace(fromName)
            ? new MailAddress(from)
            : new MailAddress(from, fromName);

        using var message = new MailMessage(senderAddress, new MailAddress(toEmail))
        {
            Subject = subject,
            Body = textBody
        };
        if (attachmentBytes is { Length: > 0 } && !string.IsNullOrWhiteSpace(attachmentFileName))
        {
            var stream = new MemoryStream(attachmentBytes);
            message.Attachments.Add(new Attachment(stream, attachmentFileName, contentType ?? "application/pdf"));
        }
        using var client = new SmtpClient(_host, port)
        {
            EnableSsl = enableSsl,
            Timeout = 15000
        };
        if (!string.IsNullOrWhiteSpace(username))
        {
            client.Credentials = new NetworkCredential(username, password);
        }

        await client.SendMailAsync(message, ct);
    }
}
