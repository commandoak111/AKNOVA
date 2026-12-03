using Aknova.Domain.Common;

namespace Aknova.Domain.Entities;

/// <summary>
/// Stores tenant-specific overrides of granted module view/edit permissions for a given role name.
/// </summary>
public class TenantRolePermission : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public string RoleName { get; set; } = string.Empty;
    public string PermissionsJson { get; set; } = "[]";
}
