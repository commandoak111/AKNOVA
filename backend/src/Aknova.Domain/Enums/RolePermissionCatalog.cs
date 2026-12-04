namespace Aknova.Domain.Enums;

public sealed record PermissionModuleDefinition(
    string Key,
    string Label,
    string Description,
    string ViewPermission,
    string EditPermission
);

/// <summary>
/// Canonical module view/edit permission keys and default templates per assignable store role.
/// </summary>
public static class RolePermissionCatalog
{
    public const string PosView = "pos.view";
    public const string PosEdit = "pos.edit";
    public const string InvoicesView = "invoices.view";
    public const string InvoicesEdit = "invoices.edit";
    public const string CustomersView = "customers.view";
    public const string CustomersEdit = "customers.edit";
    public const string ProductsView = "products.view";
    public const string ProductsEdit = "products.edit";
    public const string InventoryView = "inventory.view";
    public const string InventoryEdit = "inventory.edit";
    public const string PurchasesView = "purchases.view";
    public const string PurchasesEdit = "purchases.edit";
    public const string ExpensesView = "expenses.view";
    public const string ExpensesEdit = "expenses.edit";
    public const string RegisterView = "register.view";
    public const string RegisterEdit = "register.edit";
    public const string ReportsView = "reports.view";
    public const string ReportsEdit = "reports.edit";
    public const string UsersView = "users.view";
    public const string UsersEdit = "users.edit";
    public const string SettingsView = "settings.view";
    public const string SettingsEdit = "settings.edit";

    public static readonly IReadOnlyList<PermissionModuleDefinition> Modules =
    [
        new("pos", "POS Billing & Quotations", "POS counter terminal, held bills, quotations & PDF estimates", PosView, PosEdit),
        new("invoices", "Invoices & Returns", "View/print invoices (View) and cancel or process returns (Edit)", InvoicesView, InvoicesEdit),
        new("customers", "Customers & Credit Dues", "View shopper ledger (View) and add/edit customers or collect dues (Edit)", CustomersView, CustomersEdit),
        new("products", "Products & Batch Lots", "View products, categories & FEFO batches (View) and edit catalog/imports (Edit)", ProductsView, ProductsEdit),
        new("inventory", "Inventory & Stock Ledger", "View stock alerts & ledger (View) and perform stock adjustments (Edit)", InventoryView, InventoryEdit),
        new("purchases", "Suppliers & Purchases", "View suppliers & purchase bills (View) and create bills or pay vendors (Edit)", PurchasesView, PurchasesEdit),
        new("expenses", "Store Expenses", "View shop expenses (View) and log or delete expense entries (Edit)", ExpensesView, ExpensesEdit),
        new("register", "Cash Register (Shifts)", "View shift summary/Z-report history (View) and close counter shifts (Edit)", RegisterView, RegisterEdit),
        new("reports", "Reports, GST & Audit Logs", "View sales, GST/CA exports & audit logs (View) and export JSON backups (Edit)", ReportsView, ReportsEdit),
        new("users", "Users & Editable Roles", "View staff roster & activity (View) and manage users, passwords & roles (Edit)", UsersView, UsersEdit),
        new("settings", "Business Settings & Plan", "View store configuration & subscription (View) and edit settings or plan (Edit)", SettingsView, SettingsEdit)
    ];

    public static readonly IReadOnlyList<PermissionModuleDefinition> ClientFeatureOptions =
    [
        .. Modules,
        new("ai", "AI Copilot & Forecasts", "AI assistant chat, smart POS suggestions & demand forecasting", "ai.use", "ai.use"),
        new("branches", "Multi-Branch & Transfers", "Add extra store locations, transfer stock & dispatch challans", "branches.use", "branches.use")
    ];

    public static readonly IReadOnlySet<string> AllPermissionKeys = Modules
        .SelectMany(m => new[] { m.ViewPermission, m.EditPermission })
        .ToHashSet(StringComparer.Ordinal);

    public static IReadOnlyList<string> NormalizeWithImpliedViews(IEnumerable<string> requested)
    {
        var set = requested
            .Where(AllPermissionKeys.Contains)
            .ToHashSet(StringComparer.Ordinal);

        // Selecting Edit for any module automatically grants View for that module
        foreach (var mod in Modules)
        {
            if (set.Contains(mod.EditPermission))
            {
                set.Add(mod.ViewPermission);
            }
        }

        return Modules
            .SelectMany(m => new[] { m.ViewPermission, m.EditPermission })
            .Where(set.Contains)
            .ToList();
    }

    public static IReadOnlyList<string> GetDefaultPermissions(string roleName) => roleName switch
    {
        RoleNames.BusinessOwner or RoleNames.SuperAdmin => Modules
            .SelectMany(m => new[] { m.ViewPermission, m.EditPermission })
            .ToList(),

        RoleNames.Manager =>
        [
            PosView, PosEdit,
            InvoicesView, InvoicesEdit,
            CustomersView, CustomersEdit,
            ProductsView, ProductsEdit,
            InventoryView, InventoryEdit,
            PurchasesView, PurchasesEdit,
            ExpensesView, ExpensesEdit,
            RegisterView, RegisterEdit,
            ReportsView,
            UsersView,
            SettingsView
        ],

        RoleNames.Cashier =>
        [
            PosView, PosEdit,
            InvoicesView,
            CustomersView, CustomersEdit,
            ProductsView,
            InventoryView,
            ExpensesView, ExpensesEdit,
            RegisterView, RegisterEdit,
            SettingsView
        ],

        RoleNames.InventoryClerk =>
        [
            ProductsView, ProductsEdit,
            InventoryView, InventoryEdit,
            PurchasesView, PurchasesEdit,
            SettingsView
        ],

        RoleNames.Accountant =>
        [
            InvoicesView,
            ProductsView,
            InventoryView,
            PurchasesView, PurchasesEdit,
            ExpensesView,
            RegisterView,
            ReportsView,
            SettingsView
        ],

        _ => [ProductsView, SettingsView]
    };
}
