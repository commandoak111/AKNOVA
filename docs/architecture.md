# AKNOVA Platform Architecture

## 1. Overview
**AKNOVA** combines:
1. **Company Marketing & Customer Acquisition Website** (`/`) — Website development packages & Cloud Billing SaaS product showcase with enquiry/demo capture.
2. **Multi-Tenant Billing & Inventory SaaS** (`/app`) — Cloud POS billing, GST/non-GST configurable invoicing, stock control, reporting, user management, and subscriptions.
3. **Super Admin Portal** (`/admin`) — Platform-level business management, subscription plan configuration, usage statistics, and enquiry tracking.

## 2. Technology Stack
- **Frontend**: Angular 18+ (Standalone Components), SCSS design system, Lucide (`lucide-angular`).
- **Backend**: ASP.NET Core Web API (.NET 10, C#), Clean Architecture (`Domain`, `Application`, `Infrastructure`, `API`).
- **Database**: PostgreSQL (`Npgsql.EntityFrameworkCore.PostgreSQL`), EF Core Migrations.
- **Auth & Security**: JWT Bearer tokens, `PasswordHasher<User>`, claim-based `BusinessId` tenant isolation, EF Core Global Query Filters, RBAC (`SuperAdmin`, `BusinessOwner`, `Manager`, `Cashier`).
- **PDF & Docs**: QuestPDF (Community License) for server-side PDF invoices, Swashbuckle/Swagger OpenAPI.

## 3. Multi-Tenancy Isolation Rules
- Every tenant-owned entity implements `ITenantEntity` (`Guid BusinessId`).
- `ITenantContext` reads `BusinessId` and `Roles` exclusively from the authenticated JWT principal.
- EF Core `AppDbContext` applies global query filters to all `ITenantEntity` sets unless the caller is in `SuperAdmin` context on admin endpoints.
- Write operations validate entity ownership (`entity.BusinessId == _tenantContext.BusinessId`) and wrap multi-step billing/cancellation mutations in database transactions.

## 4. Development Phases
1. **Phase 1**: Solution scaffolding, Clean Architecture projects, PostgreSQL Docker setup, Angular workspace & SCSS tokens.
2. **Phase 2**: AKNOVA marketing website (Home, About, Website Services, Billing Product, Pricing, Portfolio, Contact) + Enquiry forms.
3. **Phase 3**: Backend Domain entities, EF Core PostgreSQL migrations, seeders, JWT auth, RBAC, Enquiries API, Business onboarding.
4. **Phase 4**: Billing & Inventory SaaS modules (Categories, Products, Customers, POS Billing, Print/PDF Invoices, Cancellations, Stock Transactions, Settings, Dashboard).
5. **Phase 5**: Tenant User management, Subscription management, Sales Reports, Data Backup export, Super Admin Portal.
6. **Phase 6**: Security hardening, unit/integration test suite, optimization, and deployment guide.

