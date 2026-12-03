namespace Aknova.Domain.Enums;

public static class RoleNames
{
    public const string SuperAdmin = "SuperAdmin";
    public const string BusinessOwner = "BusinessOwner";
    public const string Manager = "Manager";
    public const string Cashier = "Cashier";
    public const string Accountant = "Accountant";
    public const string InventoryClerk = "InventoryClerk";

    public const string OwnerOrManager = BusinessOwner + "," + Manager;
    public const string BillingStaff = BusinessOwner + "," + Manager + "," + Cashier;
    public const string CatalogStaff = BusinessOwner + "," + Manager + "," + InventoryClerk;
    public const string FinanceReadStaff = BusinessOwner + "," + Manager + "," + Accountant;
    public const string AllStoreStaff = BusinessOwner + "," + Manager + "," + Cashier + "," + InventoryClerk + "," + Accountant;

    public static readonly string[] All = [SuperAdmin, BusinessOwner, Manager, Cashier, Accountant, InventoryClerk];
    public static readonly string[] AssignableStaff = [Manager, Cashier, Accountant, InventoryClerk];
}

public enum SubscriptionStatus
{
    Trial = 1,
    Active = 2,
    PastDue = 3,
    Cancelled = 4,
    Expired = 5
}

public enum InvoiceStatus
{
    Paid = 1,
    Cancelled = 2,
    PartiallyPaid = 3,
    Credit = 4
}

public enum PaymentMethod
{
    Cash = 1,
    UPI = 2,
    Card = 3
}

public enum StockTransactionType
{
    Opening = 1,
    Purchase = 2,
    Sale = 3,
    SaleCancellation = 4,
    Adjustment = 5,
    Return = 6
}

public enum EnquiryType
{
    WebsiteProject = 1,
    BillingDemo = 2,
    ContactSupport = 3
}

public enum EnquiryStatus
{
    New = 1,
    InProgress = 2,
    Resolved = 3
}

public enum ExpenseCategory
{
    Rent = 1,
    Utilities = 2,
    Salary = 3,
    Transport = 4,
    Supplies = 5,
    Marketing = 6,
    Other = 7
}

public enum QuotationStatus
{
    Open = 1,
    Converted = 2,
    Cancelled = 3
}

