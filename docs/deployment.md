# AKNOVA Deployment & Operations Guide

## 1. Local Development Quick Start (Free & Reliable)

### Prerequisites
- .NET 10 SDK (`dotnet --version`)
- Node.js 20+ / 22+ (`node -v`)
- PostgreSQL 16 (via Docker Compose or local PostgreSQL installation)

### Step 1: Start PostgreSQL
Using Docker Compose from the repository root:
```powershell
docker compose up -d
```
Wait ~5 seconds until `aknova-postgres` is healthy.

*(Alternatively, point `ConnectionStrings:DefaultConnection` in `backend/src/Aknova.API/appsettings.Development.json` to an existing local PostgreSQL instance and create database `aknova_db`.)*

### Step 2: Run the Backend API
```powershell
dotnet run --project backend/src/Aknova.API
```
On startup in Development:
- EF Core automatically applies PostgreSQL migrations (`InitialCreate`).
- Baseline `Roles` (`SuperAdmin`, `BusinessOwner`, `Manager`, `Cashier`), `SubscriptionPlans` (`STARTER`, `BASIC`, `STANDARD`, `PREMIUM`), and the dev `SuperAdmin` account (`admin@aknova.in` / `AknovaAdmin@2026!`) are seeded.
- Swagger UI is available at `http://localhost:5000/swagger` (or the HTTPS/HTTP port printed in console; update `frontend/aknova-web/src/environments/environment.ts` if using a different port).

### Step 3: Run the Angular Frontend
```powershell
cd frontend/aknova-web
npm start
```
Open `http://localhost:4200`:
- **Public Marketing Site**: `/`
- **Register Business Workspace**: `/auth/register`
- **Login (Shop Owner / Staff / Super Admin)**: `/auth/login`
- **Cloud Billing SaaS**: `/app`
- **Super Admin Portal**: `/admin`

---

## 2. Production Environment Configuration

**Never store production secrets in `appsettings.json`.** Configure the following environment variables on your host:

- `ASPNETCORE_ENVIRONMENT=Production`
- `ConnectionStrings__DefaultConnection=Host=...;Port=5432;Database=aknova_db;Username=...;Password=...;SSL Mode=Require`
- `Jwt__SigningKey=<at-least-32-character-random-secret>`
- `Jwt__Issuer=Aknova.API`
- `Jwt__Audience=Aknova.Web`
- `Cors__AllowedOrigins__0=https://your-domain.com`
- `Seed__SuperAdminEmail=admin@your-domain.com`
- `Seed__SuperAdminPassword=<strong-initial-password>`
- `Database__MigrateOnStartup=false` *(recommended once production schema is up to date so cold starts stay fast)*
- `Email__SmtpHost` / `Email__SmtpPort` / `Email__Username` / `Email__Password` / `Email__FromAddress` *(optional SMTP credentials for forgot-password emails)*

### Health & Readiness Endpoints
- **Liveness**: `GET /api/health` (fast ping suitable for keeping free instances awake)
- **Readiness**: `GET /api/health/ready` (verifies live PostgreSQL connectivity via EF Core `CanConnectAsync`)

### Free / Low-Cost Hosting Options
- **PostgreSQL**: Neon, Supabase, or self-hosted PostgreSQL 16 via Docker.
- **ASP.NET Core API**: Render, Railway, Fly.io, or a single Linux VPS behind Caddy/Nginx with automatic HTTPS.
- **Angular Frontend (`dist/aknova-web/browser`)**: Cloudflare Pages, Netlify, Vercel, or served directly via Nginx.

