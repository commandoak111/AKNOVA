# AKNOVA — Website Development & Multi-Tenant Cloud Billing SaaS

Official company website, lead acquisition platform, multi-tenant retail billing/inventory SaaS, and Super Admin console for **AKNOVA**.

## Architecture & Stack
- **Frontend**: Angular 18 (Standalone Components), SCSS design system, Lucide (`lucide-angular`)
- **Backend**: ASP.NET Core Web API (.NET 10, C#), Clean Architecture (`Domain`, `Application`, `Infrastructure`, `API`)
- **Database**: PostgreSQL + Entity Framework Core Migrations (`Npgsql.EntityFrameworkCore.PostgreSQL`)
- **Auth & Multi-Tenancy**: JWT Bearer authentication, `BusinessId` claim-based tenant isolation, EF Core Global Query Filters, RBAC (`SuperAdmin`, `BusinessOwner`, `Manager`, `Cashier`)
- **PDF & Docs**: QuestPDF (Community License) invoice PDFs, Swagger / OpenAPI

## Key Documentation
- [Architecture Overview](docs/architecture.md)
- [Deployment & Setup Guide](docs/deployment.md)

## Quick Verification Commands
```powershell
dotnet build --no-restore -m:1
dotnet test backend/tests/Aknova.UnitTests/Aknova.UnitTests.csproj --no-build
cd frontend/aknova-web && npx ng build
```

