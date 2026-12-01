using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Domain.Entities;

namespace Aknova.Infrastructure.Identity;

public sealed class AuditService(IAppDbContext db, ITenantContext tenantContext) : IAuditService
{
    public async Task LogAsync(
        string action,
        string entityName,
        string entityId,
        object? oldValues = null,
        object? newValues = null,
        Guid? businessIdOverride = null,
        CancellationToken cancellationToken = default)
    {
        var log = new AuditLog
        {
            BusinessId = businessIdOverride ?? tenantContext.BusinessId,
            UserId = tenantContext.UserId,
            Action = action,
            EntityName = entityName,
            EntityId = entityId,
            OldValuesJson = oldValues is null ? null : JsonSerializer.Serialize(oldValues),
            NewValuesJson = newValues is null ? null : JsonSerializer.Serialize(newValues),
            IpAddress = tenantContext.IpAddress
        };

        db.AuditLogs.Add(log);
        await db.SaveChangesAsync(cancellationToken);
    }
}

