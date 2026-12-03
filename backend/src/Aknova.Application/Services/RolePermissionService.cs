using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Aknova.Application.Services;

public interface IRolePermissionService
{
    Task<RolePermissionMatrixDto> GetMatrixAsync(CancellationToken ct = default);
    Task<RolePermissionConfigDto> UpdateRolePermissionsAsync(string roleName, UpdateRolePermissionsRequest request, CancellationToken ct = default);
    Task<RolePermissionConfigDto> ResetRolePermissionsAsync(string roleName, CancellationToken ct = default);
    Task<bool> HasPermissionAsync(Guid? businessId, IEnumerable<string> roles, string permissionKey, CancellationToken ct = default);
}

public sealed class RolePermissionService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService) : IRolePermissionService
{
    public async Task<RolePermissionMatrixDto> GetMatrixAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var overrides = await db.TenantRolePermissions
            .AsNoTracking()
            .Where(x => x.BusinessId == businessId)
            .ToDictionaryAsync(x => x.RoleName, StringComparer.Ordinal, ct);

        var modules = RolePermissionCatalog.Modules
            .Select(m => new PermissionModuleDto(m.Key, m.Label, m.Description, m.ViewPermission, m.EditPermission))
            .ToList();

        var roleConfigs = RoleNames.AssignableStaff.Select(role =>
        {
            if (overrides.TryGetValue(role, out var row))
            {
                return new RolePermissionConfigDto(role, true, DeserializePermissions(row.PermissionsJson));
            }
            return new RolePermissionConfigDto(role, false, RolePermissionCatalog.GetDefaultPermissions(role));
        }).ToList();

        return new RolePermissionMatrixDto(modules, roleConfigs);
    }

    public async Task<RolePermissionConfigDto> UpdateRolePermissionsAsync(
        string roleName,
        UpdateRolePermissionsRequest request,
        CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var canonicalRole = NormalizeEditableRole(roleName);
        var normalized = RolePermissionCatalog.NormalizeWithImpliedViews(request.Permissions ?? []);
        var json = JsonSerializer.Serialize(normalized);

        var existing = await db.TenantRolePermissions
            .FirstOrDefaultAsync(x => x.BusinessId == businessId && x.RoleName == canonicalRole, ct);

        if (existing is null)
        {
            db.TenantRolePermissions.Add(new TenantRolePermission
            {
                BusinessId = businessId,
                RoleName = canonicalRole,
                PermissionsJson = json
            });
        }
        else
        {
            existing.PermissionsJson = json;
        }

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("RolePermissionsUpdated", nameof(TenantRolePermission), canonicalRole, null,
            new { Role = canonicalRole, Permissions = normalized }, businessId, ct);

        return new RolePermissionConfigDto(canonicalRole, true, normalized);
    }

    public async Task<RolePermissionConfigDto> ResetRolePermissionsAsync(string roleName, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var canonicalRole = NormalizeEditableRole(roleName);

        var existing = await db.TenantRolePermissions
            .FirstOrDefaultAsync(x => x.BusinessId == businessId && x.RoleName == canonicalRole, ct);

        if (existing is not null)
        {
            db.TenantRolePermissions.Remove(existing);
            await db.SaveChangesAsync(ct);
            await auditService.LogAsync("RolePermissionsReset", nameof(TenantRolePermission), canonicalRole, null,
                new { Role = canonicalRole }, businessId, ct);
        }

        return new RolePermissionConfigDto(canonicalRole, false, RolePermissionCatalog.GetDefaultPermissions(canonicalRole));
    }

    public async Task<bool> HasPermissionAsync(
        Guid? businessId,
        IEnumerable<string> roles,
        string permissionKey,
        CancellationToken ct = default)
    {
        var granted = await ResolveEffectivePermissionsAsync(db, businessId, roles, ct);
        return granted.Contains(permissionKey, StringComparer.Ordinal);
    }

    internal static async Task<IReadOnlyList<string>> ResolveEffectivePermissionsAsync(
        IAppDbContext db,
        Guid? businessId,
        IEnumerable<string> roles,
        CancellationToken ct = default)
    {
        var roleList = roles.Where(r => !string.IsNullOrWhiteSpace(r)).Distinct(StringComparer.Ordinal).ToList();
        if (roleList.Contains(RoleNames.BusinessOwner) || roleList.Contains(RoleNames.SuperAdmin))
        {
            return RolePermissionCatalog.GetDefaultPermissions(RoleNames.BusinessOwner);
        }

        if (!businessId.HasValue || roleList.Count == 0)
        {
            return [];
        }

        var overrides = await db.TenantRolePermissions
            .AsNoTracking()
            .IgnoreQueryFilters()
            .Where(x => x.BusinessId == businessId.Value && roleList.Contains(x.RoleName))
            .ToDictionaryAsync(x => x.RoleName, StringComparer.Ordinal, ct);

        var combined = new HashSet<string>(StringComparer.Ordinal);
        foreach (var role in roleList)
        {
            var perms = overrides.TryGetValue(role, out var custom)
                ? DeserializePermissions(custom.PermissionsJson)
                : RolePermissionCatalog.GetDefaultPermissions(role);

            foreach (var p in perms)
            {
                combined.Add(p);
            }
        }

        return RolePermissionCatalog.NormalizeWithImpliedViews(combined);
    }

    private static string NormalizeEditableRole(string roleName)
    {
        var trimmed = roleName?.Trim() ?? string.Empty;
        var matched = RoleNames.AssignableStaff.FirstOrDefault(r => string.Equals(r, trimmed, StringComparison.OrdinalIgnoreCase));
        if (matched is null)
        {
            throw new DomainException("Only Manager, Cashier, InventoryClerk, and Accountant role permissions can be customized.");
        }
        return matched;
    }

    private static IReadOnlyList<string> DeserializePermissions(string json)
    {
        try
        {
            var parsed = JsonSerializer.Deserialize<List<string>>(json) ?? [];
            return RolePermissionCatalog.NormalizeWithImpliedViews(parsed);
        }
        catch
        {
            return [];
        }
    }
}
