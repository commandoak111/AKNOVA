using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aknova.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQueryPerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_Users_BusinessId_IsActive",
                table: "Users",
                columns: new[] { "BusinessId", "IsActive" });

            migrationBuilder.CreateIndex(
                name: "IX_Subscriptions_BusinessId_CreatedAt",
                table: "Subscriptions",
                columns: new[] { "BusinessId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_StockTransfers_BusinessId_ToBranchId_Status",
                table: "StockTransfers",
                columns: new[] { "BusinessId", "ToBranchId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_StockTransfers_BusinessId_TransferDate",
                table: "StockTransfers",
                columns: new[] { "BusinessId", "TransferDate" });

            migrationBuilder.CreateIndex(
                name: "IX_StockTransactions_BusinessId_BranchId_CreatedAt",
                table: "StockTransactions",
                columns: new[] { "BusinessId", "BranchId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseBills_BusinessId_BranchId_BillDate",
                table: "PurchaseBills",
                columns: new[] { "BusinessId", "BranchId", "BillDate" });

            migrationBuilder.CreateIndex(
                name: "IX_Products_BusinessId_Barcode",
                table: "Products",
                columns: new[] { "BusinessId", "Barcode" },
                filter: "\"Barcode\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Products_BusinessId_CategoryId",
                table: "Products",
                columns: new[] { "BusinessId", "CategoryId" });

            migrationBuilder.CreateIndex(
                name: "IX_Products_BusinessId_IsActive_Name",
                table: "Products",
                columns: new[] { "BusinessId", "IsActive", "Name" });

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_BusinessId_BranchId_InvoiceDate",
                table: "Invoices",
                columns: new[] { "BusinessId", "BranchId", "InvoiceDate" });

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_BusinessId_CustomerId_InvoiceDate",
                table: "Invoices",
                columns: new[] { "BusinessId", "CustomerId", "InvoiceDate" });

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_BusinessId_Status_DueAmount",
                table: "Invoices",
                columns: new[] { "BusinessId", "Status", "DueAmount" });

            migrationBuilder.CreateIndex(
                name: "IX_Customers_BusinessId_IsActive_Name",
                table: "Customers",
                columns: new[] { "BusinessId", "IsActive", "Name" });

            migrationBuilder.CreateIndex(
                name: "IX_Branches_BusinessId_IsActive_IsDefault",
                table: "Branches",
                columns: new[] { "BusinessId", "IsActive", "IsDefault" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditLogs_BusinessId_Action_CreatedAt",
                table: "AuditLogs",
                columns: new[] { "BusinessId", "Action", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Users_BusinessId_IsActive",
                table: "Users");

            migrationBuilder.DropIndex(
                name: "IX_Subscriptions_BusinessId_CreatedAt",
                table: "Subscriptions");

            migrationBuilder.DropIndex(
                name: "IX_StockTransfers_BusinessId_ToBranchId_Status",
                table: "StockTransfers");

            migrationBuilder.DropIndex(
                name: "IX_StockTransfers_BusinessId_TransferDate",
                table: "StockTransfers");

            migrationBuilder.DropIndex(
                name: "IX_StockTransactions_BusinessId_BranchId_CreatedAt",
                table: "StockTransactions");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseBills_BusinessId_BranchId_BillDate",
                table: "PurchaseBills");

            migrationBuilder.DropIndex(
                name: "IX_Products_BusinessId_Barcode",
                table: "Products");

            migrationBuilder.DropIndex(
                name: "IX_Products_BusinessId_CategoryId",
                table: "Products");

            migrationBuilder.DropIndex(
                name: "IX_Products_BusinessId_IsActive_Name",
                table: "Products");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_BusinessId_BranchId_InvoiceDate",
                table: "Invoices");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_BusinessId_CustomerId_InvoiceDate",
                table: "Invoices");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_BusinessId_Status_DueAmount",
                table: "Invoices");

            migrationBuilder.DropIndex(
                name: "IX_Customers_BusinessId_IsActive_Name",
                table: "Customers");

            migrationBuilder.DropIndex(
                name: "IX_Branches_BusinessId_IsActive_IsDefault",
                table: "Branches");

            migrationBuilder.DropIndex(
                name: "IX_AuditLogs_BusinessId_Action_CreatedAt",
                table: "AuditLogs");
        }
    }
}
