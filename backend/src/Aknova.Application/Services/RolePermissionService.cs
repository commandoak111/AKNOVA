using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Application.DTOs;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Aknova.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace Aknova.Application.Services;

public interface IRolePermissionService
{
    Task<RolePermissionMatrixDto> GetMatrixAsync(CancellationToken ct = default);
    Task<RolePermissionConfigDto> CreateCustomRoleAsync(CreateCustomRoleRequest request, CancellationToken ct = default);
    Task<RolePermissionConfigDto> UpdateCustomRoleAsync(string roleName, UpdateCustomRoleRequest request, CancellationToken ct = default);
    Task DeleteCustomRoleAsync(string roleName, CancellationToken ct = default);
    Task<RolePermissionConfigDto> UpdateRolePermissionsAsync(string roleName, UpdateRolePermissionsRequest request, CancellationToken ct = default);
    Task<RolePermissionConfigDto> ResetRolePermissionsAsync(string roleName, CancellationToken ct = default);
    Task<bool> HasPermissionAsync(Guid? businessId, IEnumerable<string> roles, string permissionKey, CancellationToken ct = default);
    Task<IReadOnlyList<string>> GetDisabledModulesAsync(Guid? businessId, CancellationToken ct = default);
    void InvalidateTenantCache(Guid businessId);
}

public sealed class RolePermissionService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuditService auditService,
    ISessionValidationCache? sessionCache = null,
    IMemoryCache? memoryCache = null) : IRolePermissionService
{
    private static readonly TimeSpan CacheTtl = TimeSpan.FromSeconds(30);
    public async Task<RolePermissionMatrixDto> GetMatrixAsync(CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();

        var systemRoles = await db.Roles
            .AsNoTracking()
            .Where(r => r.BusinessId == null)
            .ToDictionaryAsync(r => r.Name, r => r.Description, StringComparer.Ordinal, ct);

        var customRoles = await db.Roles
            .AsNoTracking()
            .Where(r => r.BusinessId == businessId)
            .OrderBy(r => r.Name)
            .ToListAsync(ct);

        var overrides = await db.TenantRolePermissions
            .AsNoTracking()
            .Where(x => x.BusinessId == businessId)
            .ToDictionaryAsync(x => x.RoleName, StringComparer.Ordinal, ct);

        var roleCounts = await db.Users
            .AsNoTracking()
            .Where(u => u.BusinessId == businessId)
            .SelectMany(u => u.UserRoles)
            .GroupBy(ur => ur.Role.Name)
            .Select(g => new { RoleName = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.RoleName, x => x.Count, StringComparer.Ordinal, ct);

        var modules = RolePermissionCatalog.Modules
            .Select(m => new PermissionModuleDto(m.Key, m.Label, m.Description, m.ViewPermission, m.EditPermission))
            .ToList();

        var roleConfigs = new List<RolePermissionConfigDto>();

        foreach (var role in RoleNames.AssignableStaff)
        {
            var isCustom = overrides.TryGetValue(role, out var row);
            var perms = isCustom
                ? DeserializePermissions(row!.PermissionsJson)
                : RolePermissionCatalog.GetDefaultPermissions(role);
            systemRoles.TryGetValue(role, out var desc);
            roleCounts.TryGetValue(role, out var cnt);
            roleConfigs.Add(new RolePermissionConfigDto(role, isCustom, perms, desc, IsCustom: false, AssignedUserCount: cnt));
        }

        foreach (var cr in customRoles)
        {
            overrides.TryGetValue(cr.Name, out var row);
            var perms = row is not null ? DeserializePermissions(row.PermissionsJson) : [];
            roleCounts.TryGetValue(cr.Name, out var cnt);
            roleConfigs.Add(new RolePermissionConfigDto(cr.Name, true, perms, cr.Description, IsCustom: true, AssignedUserCount: cnt));
        }

        return new RolePermissionMatrixDto(modules, roleConfigs);
    }

    public async Task<RolePermissionConfigDto> CreateCustomRoleAsync(CreateCustomRoleRequest request, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var cleanName = request.Name.Trim();
        if (cleanName.Length < 2)
            throw new DomainException("Role name must be at least 2 characters.");

        if (RoleNames.All.Any(r => string.Equals(r, cleanName, StringComparison.OrdinalIgnoreCase)))
            throw new ConflictException($"'{cleanName}' is a reserved system role name.");

        var exists = await db.Roles.AnyAsync(r => r.BusinessId == businessId && r.Name.ToLower() == cleanName.ToLower(), ct);
        if (exists)
            throw new ConflictException($"A custom role named '{cleanName}' already exists.");

        var normalized = RolePermissionCatalog.NormalizeWithImpliedViews(request.Permissions ?? []);
        var desc = string.IsNullOrWhiteSpace(request.Description) ? "Custom store role" : request.Description.Trim();

        db.Roles.Add(new Role
        {
            BusinessId = businessId,
            Name = cleanName,
            Description = desc
        });
        db.TenantRolePermissions.Add(new TenantRolePermission
        {
            BusinessId = businessId,
            RoleName = cleanName,
            PermissionsJson = JsonSerializer.Serialize(normalized)
        });

        await db.SaveChangesAsync(ct);
        InvalidateTenantCache(businessId);
        await auditService.LogAsync("CustomRoleCreated", nameof(Role), cleanName, null,
            new { Name = cleanName, Description = desc, Permissions = normalized }, businessId, ct);

        return new RolePermissionConfigDto(cleanName, true, normalized, desc, IsCustom: true, AssignedUserCount: 0);
    }

    public async Task<RolePermissionConfigDto> UpdateCustomRoleAsync(
        string roleName,
        UpdateCustomRoleRequest request,
        CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var trimmedOld = roleName.Trim();
        var role = await db.Roles
            .FirstOrDefaultAsync(r => r.BusinessId == businessId && r.Name.ToLower() == trimmedOld.ToLower(), ct)
            ?? throw new NotFoundException($"Custom role '{roleName}' was not found.");

        var nextName = request.Name.Trim();
        if (nextName.Length < 2)
            throw new DomainException("Role name must be at least 2 characters.");

        if (RoleNames.All.Any(r => string.Equals(r, nextName, StringComparison.OrdinalIgnoreCase)))
            throw new ConflictException($"'{nextName}' is a reserved system role name.");

        if (!string.Equals(role.Name, nextName, StringComparison.OrdinalIgnoreCase) &&
            await db.Roles.AnyAsync(r => r.BusinessId == businessId && r.Id != role.Id && r.Name.ToLower() == nextName.ToLower(), ct))
        {
            throw new ConflictException($"Another role named '{nextName}' already exists.");
        }

        var oldName = role.Name;
        var renamed = !string.Equals(oldName, nextName, StringComparison.Ordinal);
        role.Name = nextName;
        role.Description = string.IsNullOrWhiteSpace(request.Description) ? "Custom store role" : request.Description.Trim();

        var permRow = await db.TenantRolePermissions
            .FirstOrDefaultAsync(x => x.BusinessId == businessId && x.RoleName == oldName, ct);

        var permissions = request.Permissions is not null
            ? RolePermissionCatalog.NormalizeWithImpliedViews(request.Permissions)
            : (permRow is not null ? DeserializePermissions(permRow.PermissionsJson) : []);

        if (permRow is null)
        {
            db.TenantRolePermissions.Add(new TenantRolePermission
            {
                BusinessId = businessId,
                RoleName = nextName,
                PermissionsJson = JsonSerializer.Serialize(permissions)
            });
        }
        else
        {
            permRow.RoleName = nextName;
            if (request.Permissions is not null)
            {
                permRow.PermissionsJson = JsonSerializer.Serialize(permissions);
            }
        }

        List<Guid> invalidatedUserIds = [];
        if (renamed)
        {
            var affectedUsers = await db.Users
                .Where(u => u.BusinessId == businessId && u.UserRoles.Any(ur => ur.RoleId == role.Id))
                .ToListAsync(ct);
            foreach (var u in affectedUsers)
            {
                u.TokenVersion += 1;
                invalidatedUserIds.Add(u.Id);
            }
        }

        await db.SaveChangesAsync(ct);
        InvalidateTenantCache(businessId);
        foreach (var uid in invalidatedUserIds)
        {
            sessionCache?.Invalidate(uid);
        }
        await auditService.LogAsync("CustomRoleUpdated", nameof(Role), role.Id.ToString(), null,
            new { OldName = oldName, NewName = nextName, role.Description, Permissions = permissions }, businessId, ct);

        var assignedCount = await db.UserRoles.CountAsync(ur => ur.RoleId == role.Id, ct);
        return new RolePermissionConfigDto(nextName, true, permissions, role.Description, IsCustom: true, AssignedUserCount: assignedCount);
    }

    public async Task DeleteCustomRoleAsync(string roleName, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var trimmed = roleName.Trim();
        if (RoleNames.All.Any(r => string.Equals(r, trimmed, StringComparison.OrdinalIgnoreCase)))
        {
            throw new DomainException("Built-in system roles cannot be deleted.");
        }

        var role = await db.Roles
            .FirstOrDefaultAsync(r => r.BusinessId == businessId && r.Name.ToLower() == trimmed.ToLower(), ct)
            ?? throw new NotFoundException($"Custom role '{roleName}' was not found.");

        if (await db.UserRoles.AnyAsync(ur => ur.RoleId == role.Id, ct))
        {
            throw new DomainException("Reassign staff members out of this role before deleting it.");
        }

        var permRow = await db.TenantRolePermissions
            .FirstOrDefaultAsync(x => x.BusinessId == businessId && x.RoleName == role.Name, ct);
        if (permRow is not null)
        {
            db.TenantRolePermissions.Remove(permRow);
        }

        db.Roles.Remove(role);
        await db.SaveChangesAsync(ct);
        InvalidateTenantCache(businessId);
        await auditService.LogAsync("CustomRoleDeleted", nameof(Role), role.Id.ToString(), null,
            new { role.Name }, businessId, ct);
    }

    public async Task<RolePermissionConfigDto> UpdateRolePermissionsAsync(
        string roleName,
        UpdateRolePermissionsRequest request,
        CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var roleInfo = await ResolveEditableRoleAsync(businessId, roleName, ct);
        var normalized = RolePermissionCatalog.NormalizeWithImpliedViews(request.Permissions ?? []);
        var json = JsonSerializer.Serialize(normalized);

        var existing = await db.TenantRolePermissions
            .FirstOrDefaultAsync(x => x.BusinessId == businessId && x.RoleName == roleInfo.Name, ct);

        if (existing is null)
        {
            db.TenantRolePermissions.Add(new TenantRolePermission
            {
                BusinessId = businessId,
                RoleName = roleInfo.Name,
                PermissionsJson = json
            });
        }
        else
        {
            existing.PermissionsJson = json;
        }

        await db.SaveChangesAsync(ct);
        InvalidateTenantCache(businessId);
        await auditService.LogAsync("RolePermissionsUpdated", nameof(TenantRolePermission), roleInfo.Name, null,
            new { Role = roleInfo.Name, Permissions = normalized }, businessId, ct);

        var assignedCount = await db.Users
            .Where(u => u.BusinessId == businessId)
            .SelectMany(u => u.UserRoles)
            .CountAsync(ur => ur.Role.Name == roleInfo.Name, ct);

        return new RolePermissionConfigDto(roleInfo.Name, true, normalized, roleInfo.Description, roleInfo.IsCustom, assignedCount);
    }

    public async Task<RolePermissionConfigDto> ResetRolePermissionsAsync(string roleName, CancellationToken ct = default)
    {
        var businessId = tenantContext.RequireBusinessId();
        var canonicalBuiltIn = RoleNames.AssignableStaff
            .FirstOrDefault(r => string.Equals(r, roleName.Trim(), StringComparison.OrdinalIgnoreCase))
            ?? throw new DomainException("Reset to defaults applies only to built-in staff roles.");

        var existing = await db.TenantRolePermissions
            .FirstOrDefaultAsync(x => x.BusinessId == businessId && x.RoleName == canonicalBuiltIn, ct);

        if (existing is not null)
        {
            db.TenantRolePermissions.Remove(existing);
            await db.SaveChangesAsync(ct);
            InvalidateTenantCache(businessId);
            await auditService.LogAsync("RolePermissionsReset", nameof(TenantRolePermission), canonicalBuiltIn, null,
                new { Role = canonicalBuiltIn }, businessId, ct);
        }

        var desc = await db.Roles.Where(r => r.BusinessId == null && r.Name == canonicalBuiltIn).Select(r => r.Description).FirstOrDefaultAsync(ct);
        var assignedCount = await db.Users
            .Where(u => u.BusinessId == businessId)
            .SelectMany(u => u.UserRoles)
            .CountAsync(ur => ur.Role.Name == canonicalBuiltIn, ct);

        return new RolePermissionConfigDto(
            canonicalBuiltIn,
            false,
            RolePermissionCatalog.GetDefaultPermissions(canonicalBuiltIn),
            desc,
            IsCustom: false,
            AssignedUserCount: assignedCount);
    }

    public async Task<bool> HasPermissionAsync(
        Guid? businessId,
        IEnumerable<string> roles,
        string permissionKey,
        CancellationToken ct = default)
    {
        var granted = await ResolveEffectivePermissionsAsync(db, businessId, roles, ct, memoryCache);
        return granted.Contains(permissionKey, StringComparer.Ordinal);
    }

    public Task<IReadOnlyList<string>> GetDisabledModulesAsync(Guid? businessId, CancellationToken ct = default) =>
        GetDisabledModulesAsync(db, businessId, ct, memoryCache);

    public void InvalidateTenantCache(Guid businessId)
    {
        memoryCache?.Remove($"tenant-disabled-modules:{businessId:N}");
        memoryCache?.Remove($"tenant-role-overrides:{businessId:N}");
    }

    public static async Task<IReadOnlyList<string>> GetDisabledModulesAsync(
        IAppDbContext db,
        Guid? businessId,
        CancellationToken ct = default,
        IMemoryCache? memoryCache = null)
    {
        if (!businessId.HasValue) return [];

        var cacheKey = $"tenant-disabled-modules:{businessId.Value:N}";
        if (memoryCache is not null && memoryCache.TryGetValue(cacheKey, out IReadOnlyList<string>? cached) && cached is not null)
        {
            return cached;
        }

        var bizJson = await db.Businesses
            .AsNoTracking()
            .Where(b => b.Id == businessId.Value)
            .Select(b => b.DisabledModulesJson)
            .FirstOrDefaultAsync(ct);

        var planJson = await db.Subscriptions
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId.Value)
            .OrderByDescending(s => s.CreatedAt)
            .Select(s => s.Plan.DisabledModulesJson)
            .FirstOrDefaultAsync(ct);

        IReadOnlyList<string> result = ParseModuleKeys(bizJson)
            .Concat(ParseModuleKeys(planJson))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        memoryCache?.Set(cacheKey, result, CacheTtl);
        return result;
    }

    internal static IReadOnlyList<string> ParseModuleKeys(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try
        {
            return (JsonSerializer.Deserialize<List<string>>(json) ?? [])
                .Where(x => !string.IsNullOrWhiteSpace(x))
                .Select(x => x.Trim().ToLowerInvariant())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
        }
        catch
        {
            return [];
        }
    }

    internal static async Task<IReadOnlyList<string>> ResolveEffectivePermissionsAsync(
        IAppDbContext db,
        Guid? businessId,
        IEnumerable<string> roles,
        CancellationToken ct = default,
        IMemoryCache? memoryCache = null)
    {
        var roleList = roles.Where(r => !string.IsNullOrWhiteSpace(r)).Distinct(StringComparer.Ordinal).ToList();
        var disabledModules = (await GetDisabledModulesAsync(db, businessId, ct, memoryCache))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        if (roleList.Contains(RoleNames.SuperAdmin))
        {
            return RolePermissionCatalog.GetDefaultPermissions(RoleNames.SuperAdmin);
        }

        if (roleList.Contains(RoleNames.BusinessOwner))
        {
            return FilterByDisabledModules(RolePermissionCatalog.GetDefaultPermissions(RoleNames.BusinessOwner), disabledModules);
        }

        if (!businessId.HasValue || roleList.Count == 0)
        {
            return [];
        }

        var overrideCacheKey = $"tenant-role-overrides:{businessId.Value:N}";
        Dictionary<string, IReadOnlyList<string>>? allOverrides = null;
        if (memoryCache is not null && memoryCache.TryGetValue(overrideCacheKey, out Dictionary<string, IReadOnlyList<string>>? cachedOverrides) && cachedOverrides is not null)
        {
            allOverrides = cachedOverrides;
        }
        else
        {
            var rows = await db.TenantRolePermissions
                .AsNoTracking()
                .IgnoreQueryFilters()
                .Where(x => x.BusinessId == businessId.Value)
                .Select(x => new { x.RoleName, x.PermissionsJson })
                .ToListAsync(ct);

            allOverrides = rows.ToDictionary(x => x.RoleName, x => DeserializePermissions(x.PermissionsJson), StringComparer.Ordinal);
            memoryCache?.Set(overrideCacheKey, allOverrides, CacheTtl);
        }

        var combined = new HashSet<string>(StringComparer.Ordinal);
        foreach (var role in roleList)
        {
            var perms = allOverrides.TryGetValue(role, out var custom)
                ? custom
                : RolePermissionCatalog.GetDefaultPermissions(role);

            foreach (var p in perms)
            {
                combined.Add(p);
            }
        }

        return FilterByDisabledModules(RolePermissionCatalog.NormalizeWithImpliedViews(combined), disabledModules);
    }

    internal static IReadOnlyList<string> FilterByDisabledModules(
        IReadOnlyList<string> permissions,
        HashSet<string> disabledModules)
    {
        if (disabledModules.Count == 0) return permissions;
        var blockedPerms = RolePermissionCatalog.Modules
            .Where(m => disabledModules.Contains(m.Key))
            .SelectMany(m => new[] { m.ViewPermission, m.EditPermission })
            .ToHashSet(StringComparer.Ordinal);

        return blockedPerms.Count == 0
            ? permissions
            : permissions.Where(p => !blockedPerms.Contains(p)).ToList();
    }

    private async Task<(string Name, string Description, bool IsCustom)> ResolveEditableRoleAsync(
        Guid businessId,
        string roleName,
        CancellationToken ct)
    {
        var trimmed = roleName?.Trim() ?? string.Empty;
        var builtIn = RoleNames.AssignableStaff.FirstOrDefault(r => string.Equals(r, trimmed, StringComparison.OrdinalIgnoreCase));
        if (builtIn is not null)
        {
            var desc = await db.Roles.Where(r => r.BusinessId == null && r.Name == builtIn).Select(r => r.Description).FirstOrDefaultAsync(ct) ?? "";
            return (builtIn, desc, false);
        }

        var custom = await db.Roles
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.BusinessId == businessId && r.Name.ToLower() == trimmed.ToLower(), ct);

        if (custom is not null)
        {
            return (custom.Name, custom.Description, true);
        }

        throw new DomainException("Only built-in staff roles or custom store roles can be edited.");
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
