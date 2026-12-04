using System.Text.Json;
using Aknova.Application.Common;
using Aknova.Application.Services;
using Aknova.Domain.Entities;
using Aknova.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace Aknova.Infrastructure.Persistence;

public static class DbSeeder
{
    public static async Task SeedAsync(
        AppDbContext db,
        IPasswordService passwordService,
        IConfiguration configuration,
        CancellationToken ct = default)
    {
        var roleDefinitions = new (string Name, string Desc)[]
        {
            (RoleNames.SuperAdmin, "Platform administrator managing businesses, plans, and enquiries."),
            (RoleNames.BusinessOwner, "Full control of a tenant business, users, billing, and settings."),
            (RoleNames.Manager, "Manages catalog, inventory, billing, cancellations, and reports."),
            (RoleNames.Cashier, "Creates sales invoices, prints bills, and views customers."),
            (RoleNames.Accountant, "Read-only access to financial reports, GST/ITC exports, purchases, expenses, and audit logs."),
            (RoleNames.InventoryClerk, "Manages product catalog, categories, stock batches, and purchase inward bills.")
        };

        foreach (var (name, desc) in roleDefinitions)
        {
            if (!await db.Roles.AnyAsync(r => r.Name == name, ct))
            {
                db.Roles.Add(new Role { Name = name, Description = desc });
            }
        }
        await db.SaveChangesAsync(ct);

        var planDefinitions = new[]
        {
            new SubscriptionPlan
            {
                Code = "STARTER",
                Name = "Starter",
                MonthlyPrice = 299m,
                MaxUsers = 1,
                MaxProducts = 250,
                FeaturesJson = JsonSerializer.Serialize(new[]
                {
                    "POS Sales Billing & Invoice Print",
                    "PDF Invoice Download",
                    "Configurable Tax / Non-GST Billing",
                    "Customer Directory & Basic Reports"
                }),
                IsActive = true
            },
            new SubscriptionPlan
            {
                Code = "BASIC",
                Name = "Basic",
                MonthlyPrice = 499m,
                MaxUsers = 3,
                MaxProducts = 1500,
                FeaturesJson = JsonSerializer.Serialize(new[]
                {
                    "Everything in Starter",
                    "Inventory & Stock Ledger Tracking",
                    "Low-Stock Reorder Alerts",
                    "Invoice Cancellation with Stock Reversal"
                }),
                IsActive = true
            },
            new SubscriptionPlan
            {
                Code = "STANDARD",
                Name = "Standard",
                MonthlyPrice = 999m,
                MaxUsers = 8,
                MaxProducts = 10000,
                FeaturesJson = JsonSerializer.Serialize(new[]
                {
                    "Everything in Basic",
                    "Role-Based Access (Owner, Manager, Cashier)",
                    "Daily & Monthly Sales + Payment Reports",
                    "Custom Logo & Tax Invoice Header/Footer"
                }),
                IsActive = true
            },
            new SubscriptionPlan
            {
                Code = "PREMIUM",
                Name = "Premium",
                MonthlyPrice = 1499m,
                MaxUsers = 100,
                MaxProducts = 100000,
                FeaturesJson = JsonSerializer.Serialize(new[]
                {
                    "Everything in Standard",
                    "Full Audit Log History",
                    "One-Click JSON/CSV Data Backup",
                    "Priority Onboarding & Support"
                }),
                IsActive = true
            }
        };

        foreach (var plan in planDefinitions)
        {
            if (!await db.SubscriptionPlans.AnyAsync(p => p.Code == plan.Code, ct))
            {
                db.SubscriptionPlans.Add(plan);
            }
        }
        await db.SaveChangesAsync(ct);

        var adminEmail = configuration["Seed:SuperAdminEmail"]?.Trim().ToLowerInvariant();
        var adminPassword = configuration["Seed:SuperAdminPassword"];
        if (!string.IsNullOrWhiteSpace(adminEmail) && !string.IsNullOrWhiteSpace(adminPassword))
        {
            var exists = await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Email == adminEmail, ct);
            if (!exists)
            {
                var superAdminRole = await db.Roles.FirstAsync(r => r.Name == RoleNames.SuperAdmin, ct);
                var adminUser = new User
                {
                    BusinessId = null,
                    FullName = "AKNOVA Super Admin",
                    Email = adminEmail,
                    Phone = "+91 00000 00000",
                    IsActive = true
                };
                adminUser.PasswordHash = passwordService.HashPassword(adminUser, adminPassword);
                db.Users.Add(adminUser);
                db.UserRoles.Add(new UserRole { UserId = adminUser.Id, RoleId = superAdminRole.Id });
                await db.SaveChangesAsync(ct);
            }
        }

        await SeedPlatformConfigAsync(db, ct);
        await SeedDemoBusinessAsync(db, passwordService, configuration, ct);
    }

    private static async Task SeedPlatformConfigAsync(AppDbContext db, CancellationToken ct)
    {
        if (!await db.PlatformSettings.AnyAsync(ct))
        {
            db.PlatformSettings.Add(new PlatformSettings
            {
                BrandName = "AKNOVA",
                Tagline = "Web Engineering & Cloud Billing SaaS",
                Email = "hello@aknova.in",
                Phone = "+91 98765 43210",
                WhatsAppNumber = "919876543210",
                Location = "Bengaluru, India",
                BusinessHours = "Mon–Sat, 9:30 AM – 7:00 PM IST",
                AnnouncementText = "Business Websites from ₹5,999 • Cloud Retail Billing from ₹299/mo"
            });
            await db.SaveChangesAsync(ct);
        }

        if (!await db.WebsitePackages.AnyAsync(ct))
        {
            db.WebsitePackages.AddRange(
                new WebsitePackage
                {
                    Code = "BASIC",
                    Name = "Basic Website",
                    Price = 5999m,
                    PricePrefix = null,
                    Tagline = "Ideal for local shops, clinics, and service providers launching online.",
                    AudienceLabel = "Local Shops, Clinics & Consultants",
                    DeliveryEstimate = "5–7 business days",
                    FeaturesJson = JsonSerializer.Serialize(new[]
                    {
                        "Up to 5 custom responsive pages",
                        "Mobile-first modern UI design",
                        "Enquiry & contact form integration",
                        "Direct WhatsApp chat button",
                        "Basic on-page SEO setup"
                    }),
                    IsPopular = false,
                    DisplayOrder = 1,
                    IsActive = true
                },
                new WebsitePackage
                {
                    Code = "PROFESSIONAL",
                    Name = "Professional Website",
                    Price = 9999m,
                    PricePrefix = null,
                    Tagline = "Built for growing SMEs needing strong credibility and lead conversion.",
                    AudienceLabel = "Growing SMEs, Agencies & Service Brands",
                    DeliveryEstimate = "7–12 business days",
                    FeaturesJson = JsonSerializer.Serialize(new[]
                    {
                        "Up to 10 structured pages",
                        "Advanced SaaS-grade UI & visual hierarchy",
                        "Lead capture & contact forms",
                        "WhatsApp business integration",
                        "Comprehensive technical SEO setup"
                    }),
                    IsPopular = true,
                    DisplayOrder = 2,
                    IsActive = true
                },
                new WebsitePackage
                {
                    Code = "ECOMMERCE",
                    Name = "E-commerce Website",
                    Price = 19999m,
                    PricePrefix = "Starting",
                    Tagline = "Complete online storefront with catalogue, cart, payments, and admin tools.",
                    AudienceLabel = "Retail Stores & Online Brands",
                    DeliveryEstimate = "2–3 weeks",
                    FeaturesJson = JsonSerializer.Serialize(new[]
                    {
                        "Structured product catalogue & categories",
                        "Shopping cart & checkout workflow",
                        "Order management & status tracking",
                        "Payment gateway integration (UPI / Cards)",
                        "Dedicated store admin dashboard"
                    }),
                    IsPopular = false,
                    DisplayOrder = 3,
                    IsActive = true
                });
            await db.SaveChangesAsync(ct);
        }
    }

    private static async Task SeedDemoBusinessAsync(
        AppDbContext db,
        IPasswordService passwordService,
        IConfiguration configuration,
        CancellationToken ct)
    {
        var demoEmail = configuration["Seed:DemoBusinessEmail"]?.Trim().ToLowerInvariant();
        var demoPassword = configuration["Seed:DemoBusinessPassword"];
        if (string.IsNullOrWhiteSpace(demoEmail) || string.IsNullOrWhiteSpace(demoPassword))
            return;

        var existingDemo = await db.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Email == demoEmail, ct);
        if (existingDemo is not null)
        {
            if (existingDemo.BusinessId.HasValue)
            {
                var sub = await db.Subscriptions.IgnoreQueryFilters()
                    .OrderByDescending(s => s.CreatedAt)
                    .FirstOrDefaultAsync(s => s.BusinessId == existingDemo.BusinessId.Value, ct);
                if (sub is not null && sub.EndDate < DateTime.UtcNow.AddDays(5))
                {
                    sub.EndDate = DateTime.UtcNow.AddDays(30);
                    sub.Status = SubscriptionStatus.Active;
                    await db.SaveChangesAsync(ct);
                }
            }
            return;
        }

        var ownerRole = await db.Roles.FirstAsync(r => r.Name == RoleNames.BusinessOwner, ct);
        var managerRole = await db.Roles.FirstAsync(r => r.Name == RoleNames.Manager, ct);
        var cashierRole = await db.Roles.FirstAsync(r => r.Name == RoleNames.Cashier, ct);
        var standardPlan = await db.SubscriptionPlans.FirstAsync(p => p.Code == "STANDARD", ct);

        var business = new Business
        {
            Name = "Kaveri Fresh Mart (Demo Store)",
            OwnerName = "Ramesh Nair",
            Email = demoEmail,
            Phone = "+91 98450 11223",
            City = "Bengaluru",
            State = "Karnataka",
            IsActive = true
        };

        var settings = new BusinessSettings
        {
            BusinessId = business.Id,
            BusinessDisplayName = business.Name,
            Address = "42 Indiranagar 100ft Road, Bengaluru 560038",
            Phone = business.Phone,
            Email = business.Email,
            IsGstRegistered = true,
            Gstin = "29AABCK1234F1Z5",
            TaxLabel = "GST",
            DefaultTaxRate = 5m,
            InvoicePrefix = "KFM",
            NextInvoiceSequence = 1,
            UpiId = "kaverimart@okicici",
            InvoiceFooterNote = "Sample Demo Invoice — Thank you for shopping at Kaveri Fresh Mart!"
        };

        var subscription = new Subscription
        {
            BusinessId = business.Id,
            PlanId = standardPlan.Id,
            Status = SubscriptionStatus.Active,
            StartDate = DateTime.UtcNow.AddDays(-12),
            EndDate = DateTime.UtcNow.AddDays(18),
            AmountPaid = standardPlan.MonthlyPrice,
            AutoRenew = true
        };

        var ownerUser = new User
        {
            BusinessId = business.Id,
            FullName = "Ramesh Nair (Demo Owner)",
            Email = demoEmail,
            Phone = "+91 98450 11223",
            IsActive = true
        };
        ownerUser.PasswordHash = passwordService.HashPassword(ownerUser, demoPassword);

        var managerUser = new User
        {
            BusinessId = business.Id,
            FullName = "Divya Shetty (Demo Manager)",
            Email = "manager.demo@aknova.in",
            Phone = "+91 98450 11224",
            IsActive = true
        };
        managerUser.PasswordHash = passwordService.HashPassword(managerUser, demoPassword);

        var cashierUser = new User
        {
            BusinessId = business.Id,
            FullName = "Arjun Kumar (Demo Cashier)",
            Email = "cashier.demo@aknova.in",
            Phone = "+91 98450 11225",
            IsActive = true
        };
        cashierUser.PasswordHash = passwordService.HashPassword(cashierUser, demoPassword);

        db.Businesses.Add(business);
        db.BusinessSettings.Add(settings);
        db.Subscriptions.Add(subscription);
        db.Users.AddRange(ownerUser, managerUser, cashierUser);
        db.UserRoles.AddRange(
            new UserRole { UserId = ownerUser.Id, RoleId = ownerRole.Id },
            new UserRole { UserId = managerUser.Id, RoleId = managerRole.Id },
            new UserRole { UserId = cashierUser.Id, RoleId = cashierRole.Id });

        var catGroceries = new Category { BusinessId = business.Id, Name = "Groceries & Staples", Description = "Rice, pulses, flours & cooking oils" };
        var catBeverages = new Category { BusinessId = business.Id, Name = "Beverages", Description = "Tea, coffee & cold drinks" };
        var catDairy = new Category { BusinessId = business.Id, Name = "Dairy & Bakery", Description = "Milk, curd, ghee & breads" };
        var catPersonal = new Category { BusinessId = business.Id, Name = "Personal Care", Description = "Soaps, shampoos & daily essentials" };
        var catSnacks = new Category { BusinessId = business.Id, Name = "Snacks & Biscuits", Description = "Packaged snacks & namkeen" };
        db.Categories.AddRange(catGroceries, catBeverages, catDairy, catPersonal, catSnacks);

        var products = new List<Product>
        {
            new() { BusinessId = business.Id, CategoryId = catGroceries.Id, Name = "Royal Basmati Rice (5kg)", Sku = "KFM-101", HsnSacCode = "1006", Unit = "BAG", CostPrice = 440m, SellingPrice = 590m, TaxRate = 5m, CurrentStock = 32m, ReorderLevel = 8m },
            new() { BusinessId = business.Id, CategoryId = catGroceries.Id, Name = "Cold-Pressed Groundnut Oil (1L)", Sku = "KFM-102", HsnSacCode = "1508", Unit = "BTL", CostPrice = 240m, SellingPrice = 320m, TaxRate = 5m, CurrentStock = 2m, ReorderLevel = 5m },
            new() { BusinessId = business.Id, CategoryId = catGroceries.Id, Name = "Chakki Fresh Atta (5kg)", Sku = "KFM-103", HsnSacCode = "1101", Unit = "BAG", CostPrice = 195m, SellingPrice = 265m, TaxRate = 0m, CurrentStock = 24m, ReorderLevel = 6m },
            new() { BusinessId = business.Id, CategoryId = catGroceries.Id, Name = "Unpolished Toor Dal (1kg)", Sku = "KFM-104", HsnSacCode = "0713", Unit = "PKT", CostPrice = 135m, SellingPrice = 185m, TaxRate = 0m, CurrentStock = 18m, ReorderLevel = 5m },
            new() { BusinessId = business.Id, CategoryId = catBeverages.Id, Name = "Organic Assam Tea (250g)", Sku = "KFM-201", HsnSacCode = "0902", Unit = "BOX", CostPrice = 140m, SellingPrice = 210m, TaxRate = 5m, CurrentStock = 3m, ReorderLevel = 6m },
            new() { BusinessId = business.Id, CategoryId = catBeverages.Id, Name = "Filter Coffee Blend (200g)", Sku = "KFM-202", HsnSacCode = "0901", Unit = "PKT", CostPrice = 155m, SellingPrice = 225m, TaxRate = 5m, CurrentStock = 16m, ReorderLevel = 4m },
            new() { BusinessId = business.Id, CategoryId = catDairy.Id, Name = "A2 Cow Ghee (500ml)", Sku = "KFM-301", HsnSacCode = "0405", Unit = "JAR", CostPrice = 420m, SellingPrice = 580m, TaxRate = 12m, CurrentStock = 11m, ReorderLevel = 3m },
            new() { BusinessId = business.Id, CategoryId = catDairy.Id, Name = "Multigrain Loaf Bread", Sku = "KFM-302", HsnSacCode = "1905", Unit = "PKT", CostPrice = 38m, SellingPrice = 55m, TaxRate = 0m, CurrentStock = 14m, ReorderLevel = 5m },
            new() { BusinessId = business.Id, CategoryId = catPersonal.Id, Name = "Herbal Almond Soap (Pack of 3)", Sku = "KFM-401", HsnSacCode = "3401", Unit = "BOX", CostPrice = 110m, SellingPrice = 165m, TaxRate = 18m, CurrentStock = 1m, ReorderLevel = 8m },
            new() { BusinessId = business.Id, CategoryId = catPersonal.Id, Name = "Neem & Tulsi Face Wash (100ml)", Sku = "KFM-402", HsnSacCode = "3304", Unit = "PCS", CostPrice = 95m, SellingPrice = 149m, TaxRate = 18m, CurrentStock = 20m, ReorderLevel = 5m },
            new() { BusinessId = business.Id, CategoryId = catSnacks.Id, Name = "Masala Roasted Makhana (90g)", Sku = "KFM-501", HsnSacCode = "2106", Unit = "PKT", CostPrice = 75m, SellingPrice = 120m, TaxRate = 12m, CurrentStock = 25m, ReorderLevel = 6m },
            new() { BusinessId = business.Id, CategoryId = catSnacks.Id, Name = "Butter Cashew Cookies (200g)", Sku = "KFM-502", HsnSacCode = "1905", Unit = "BOX", CostPrice = 85m, SellingPrice = 135m, TaxRate = 18m, CurrentStock = 19m, ReorderLevel = 5m }
        };
        db.Products.AddRange(products);

        foreach (var p in products)
        {
            db.StockTransactions.Add(new StockTransaction
            {
                BusinessId = business.Id,
                ProductId = p.Id,
                CreatedByUserId = ownerUser.Id,
                TransactionType = StockTransactionType.Opening,
                QuantityDelta = p.CurrentStock + 4m,
                StockAfter = p.CurrentStock + 4m,
                ReferenceType = "DemoSeed",
                Notes = "Demo opening inventory"
            });
        }

        var custAnanya = new Customer { BusinessId = business.Id, Name = "Ananya Rao", Phone = "+91 98801 44551", Email = "ananya.rao@example.com", Address = "HAL 2nd Stage, Bengaluru" };
        var custVikram = new Customer { BusinessId = business.Id, Name = "Vikram Desai", Phone = "+91 98802 55662", Address = "Domlur Layout, Bengaluru" };
        var custHotel = new Customer { BusinessId = business.Id, Name = "Hotel Nandini Foods (B2B)", Phone = "+91 98455 77889", Email = "accounts@hotelnandini.example.com", Address = "CMH Road, Bengaluru", Gstin = "29AABCH9876K1Z2" };
        var custMeera = new Customer { BusinessId = business.Id, Name = "Meera Krishnan", Phone = "+91 97400 33221", Address = "Koramangala 4th Block, Bengaluru" };
        db.Customers.AddRange(custAnanya, custVikram, custHotel, custMeera);

        var now = DateTime.UtcNow;
        var demoBills = new (DateTime Date, Customer? Cust, User Actor, PaymentMethod PayMethod, string? Ref, bool Cancel, string? CancelReason, decimal InvDisc, (Product Prod, decimal Qty, decimal Disc)[] Items)[]
        {
            (now.AddDays(-6), custHotel, ownerUser, PaymentMethod.UPI, "UPI-882011", false, null, 50m, [(products[0], 4m, 0m), (products[6], 2m, 0m)]),
            (now.AddDays(-4), custAnanya, cashierUser, PaymentMethod.Card, "CARD-4491", false, null, 0m, [(products[2], 2m, 0m), (products[5], 1m, 15m), (products[10], 2m, 0m)]),
            (now.AddDays(-2), custVikram, cashierUser, PaymentMethod.Cash, null, true, "Customer exchanged pack size", 0m, [(products[8], 1m, 0m), (products[9], 1m, 0m)]),
            (now.AddHours(-5), custMeera, cashierUser, PaymentMethod.UPI, "UPI-993412", false, null, 0m, [(products[0], 1m, 0m), (products[3], 2m, 0m), (products[7], 2m, 0m)]),
            (now.AddHours(-2), custHotel, managerUser, PaymentMethod.Card, "CARD-7710", false, null, 100m, [(products[1], 3m, 0m), (products[4], 2m, 0m), (products[11], 4m, 0m)]),
            (now.AddMinutes(-25), null, cashierUser, PaymentMethod.Cash, null, false, null, 0m, [(products[5], 1m, 0m), (products[10], 2m, 0m), (products[11], 1m, 0m)])
        };

        foreach (var bill in demoBills)
        {
            var inputs = bill.Items.Select(x => new LineCalcInput(
                x.Prod.Id, x.Prod.Name, x.Prod.HsnSacCode, x.Qty, x.Prod.SellingPrice, x.Disc, x.Prod.TaxRate)).ToList();
            var calc = InvoiceCalculator.Calculate(inputs, bill.InvDisc, true, settings.DefaultTaxRate);

            var invNum = $"{settings.InvoicePrefix}-{bill.Date:yyyyMM}-{settings.NextInvoiceSequence:D4}";
            settings.NextInvoiceSequence += 1;

            var invoice = new Invoice
            {
                BusinessId = business.Id,
                CustomerId = bill.Cust?.Id,
                CreatedByUserId = bill.Actor.Id,
                InvoiceNumber = invNum,
                InvoiceDate = bill.Date,
                Status = bill.Cancel ? InvoiceStatus.Cancelled : InvoiceStatus.Paid,
                IsGstInvoice = true,
                Subtotal = calc.Subtotal,
                DiscountAmount = calc.DiscountAmount,
                TaxAmount = calc.TaxAmount,
                GrandTotal = calc.GrandTotal,
                PaidAmount = bill.Cancel ? 0m : calc.GrandTotal,
                DueAmount = 0m,
                Notes = "Sample demo transaction",
                CancelledAt = bill.Cancel ? bill.Date.AddMinutes(15) : null,
                CancelledByUserId = bill.Cancel ? managerUser.Id : null,
                CancellationReason = bill.CancelReason
            };

            foreach (var line in calc.Lines)
            {
                invoice.Items.Add(new InvoiceItem
                {
                    BusinessId = business.Id,
                    InvoiceId = invoice.Id,
                    ProductId = line.ProductId,
                    ProductNameSnapshot = line.ProductName,
                    HsnSacSnapshot = line.HsnSac,
                    Quantity = line.Quantity,
                    UnitPrice = line.UnitPrice,
                    DiscountAmount = line.DiscountAmount,
                    TaxRate = line.TaxRate,
                    TaxAmount = line.TaxAmount,
                    LineTotal = line.LineTotal
                });

                db.StockTransactions.Add(new StockTransaction
                {
                    BusinessId = business.Id,
                    ProductId = line.ProductId!.Value,
                    CreatedByUserId = bill.Actor.Id,
                    TransactionType = StockTransactionType.Sale,
                    QuantityDelta = -line.Quantity,
                    StockAfter = products.First(p => p.Id == line.ProductId).CurrentStock,
                    ReferenceType = "Invoice",
                    ReferenceId = invoice.Id,
                    Notes = $"Demo sale {invNum}"
                });

                if (bill.Cancel)
                {
                    db.StockTransactions.Add(new StockTransaction
                    {
                        BusinessId = business.Id,
                        ProductId = line.ProductId!.Value,
                        CreatedByUserId = managerUser.Id,
                        TransactionType = StockTransactionType.SaleCancellation,
                        QuantityDelta = line.Quantity,
                        StockAfter = products.First(p => p.Id == line.ProductId).CurrentStock,
                        ReferenceType = "InvoiceCancellation",
                        ReferenceId = invoice.Id,
                        Notes = $"Demo cancellation {invNum}: {bill.CancelReason}"
                    });
                }
            }

            invoice.Payments.Add(new Payment
            {
                BusinessId = business.Id,
                InvoiceId = invoice.Id,
                PaymentMethod = bill.PayMethod,
                Amount = calc.GrandTotal,
                ReferenceNumber = bill.Ref,
                PaidAt = bill.Date
            });

            db.Invoices.Add(invoice);
        }

        if (!await db.Enquiries.AnyAsync(ct))
        {
            db.Enquiries.AddRange(
                new Enquiry
                {
                    EnquiryType = EnquiryType.WebsiteProject,
                    Name = "Sanjay Verma",
                    Email = "sanjay@vermaclinics.example.com",
                    Phone = "+91 98111 22334",
                    CompanyName = "Verma Dental Care (Demo Lead)",
                    SelectedPackage = "Professional Website (₹9,999)",
                    Message = "Looking for a 10-page clinic website with appointment enquiry form and WhatsApp chat.",
                    Status = EnquiryStatus.New
                },
                new Enquiry
                {
                    EnquiryType = EnquiryType.BillingDemo,
                    Name = "Kavita Joshi",
                    Email = "kavita@joshimart.example.com",
                    Phone = "+91 98222 33445",
                    CompanyName = "Joshi Supermarket (Demo Lead)",
                    SelectedPackage = "Standard (₹999/month)",
                    Message = "Need a live walkthrough of multi-cashier billing and low-stock alerts.",
                    Status = EnquiryStatus.InProgress,
                    AdminNotes = "Demo call scheduled for tomorrow at 4 PM."
                },
                new Enquiry
                {
                    EnquiryType = EnquiryType.ContactSupport,
                    Name = "Prakash Rao",
                    Email = "prakash@raotraders.example.com",
                    Phone = "+91 98333 44556",
                    CompanyName = "Rao Traders (Demo Lead)",
                    SelectedPackage = "Website: E-commerce Website (₹19,999)",
                    Message = "Interested in bundling an e-commerce store with retail counter billing.",
                    Status = EnquiryStatus.Resolved,
                    AdminNotes = "Proposal sent via email."
                });
        }

        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = business.Id,
            UserId = ownerUser.Id,
            Action = "DemoBusinessSeeded",
            EntityName = nameof(Business),
            EntityId = business.Id.ToString(),
            NewValuesJson = JsonSerializer.Serialize(new { business.Name, Plan = standardPlan.Code, DemoProducts = products.Count })
        });

        await db.SaveChangesAsync(ct);
    }
}

