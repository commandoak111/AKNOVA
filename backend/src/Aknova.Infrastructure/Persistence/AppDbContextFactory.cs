using Aknova.Application.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Aknova.Infrastructure.Persistence;

public sealed class AppDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("AKNOVA_CONNECTION_STRING")
            ?? "Host=localhost;Port=5432;Database=aknova_db;Username=aknova;Password=aknova_dev_password";

        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
        optionsBuilder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsAssembly(typeof(AppDbContext).Assembly.FullName));

        return new AppDbContext(optionsBuilder.Options, new DesignTimeTenantContext());
    }

    private sealed class DesignTimeTenantContext : ITenantContext
    {
        public Guid? BusinessId => null;
        public Guid? UserId => null;
        public string? Email => null;
        public string? IpAddress => null;
        public IReadOnlyCollection<string> Roles => [];
        public bool IsSuperAdmin => true;
        public bool IsAuthenticated => false;
        public Guid RequireBusinessId() => throw new NotSupportedException();
        public Guid RequireUserId() => throw new NotSupportedException();
    }
}

