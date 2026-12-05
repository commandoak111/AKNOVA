using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aknova.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddScalePerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_PurchaseBills_BusinessId_DueAmount",
                table: "PurchaseBills",
                columns: new[] { "BusinessId", "DueAmount" });

            migrationBuilder.CreateIndex(
                name: "IX_ProductBatches_BusinessId_ExpiryDate_RemainingQuantity",
                table: "ProductBatches",
                columns: new[] { "BusinessId", "ExpiryDate", "RemainingQuantity" });

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_BusinessId_Status_InvoiceDate",
                table: "Invoices",
                columns: new[] { "BusinessId", "Status", "InvoiceDate" });

            if (ActiveProvider == "Npgsql.EntityFrameworkCore.PostgreSQL")
            {
                migrationBuilder.Sql("CREATE EXTENSION IF NOT EXISTS pg_trgm;");
                migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS \"IX_Products_Name_Trgm\" ON \"Products\" USING gin (\"Name\" gin_trgm_ops);");
                migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS \"IX_Products_Barcode_Trgm\" ON \"Products\" USING gin (\"Barcode\" gin_trgm_ops) WHERE \"Barcode\" IS NOT NULL;");
                migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS \"IX_Products_Sku_Trgm\" ON \"Products\" USING gin (\"Sku\" gin_trgm_ops) WHERE \"Sku\" IS NOT NULL;");
                migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS \"IX_Customers_Name_Trgm\" ON \"Customers\" USING gin (\"Name\" gin_trgm_ops);");
                migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS \"IX_Customers_Phone_Trgm\" ON \"Customers\" USING gin (\"Phone\" gin_trgm_ops);");
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            if (ActiveProvider == "Npgsql.EntityFrameworkCore.PostgreSQL")
            {
                migrationBuilder.Sql("DROP INDEX IF EXISTS \"IX_Customers_Phone_Trgm\";");
                migrationBuilder.Sql("DROP INDEX IF EXISTS \"IX_Customers_Name_Trgm\";");
                migrationBuilder.Sql("DROP INDEX IF EXISTS \"IX_Products_Sku_Trgm\";");
                migrationBuilder.Sql("DROP INDEX IF EXISTS \"IX_Products_Barcode_Trgm\";");
                migrationBuilder.Sql("DROP INDEX IF EXISTS \"IX_Products_Name_Trgm\";");
            }

            migrationBuilder.DropIndex(
                name: "IX_PurchaseBills_BusinessId_DueAmount",
                table: "PurchaseBills");

            migrationBuilder.DropIndex(
                name: "IX_ProductBatches_BusinessId_ExpiryDate_RemainingQuantity",
                table: "ProductBatches");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_BusinessId_Status_InvoiceDate",
                table: "Invoices");
        }
    }
}
