using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aknova.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class MoveExpiryToLotsOnly : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Preserve any legacy product-level batch/expiry rows into ProductBatches before dropping columns
            migrationBuilder.Sql("""
                INSERT INTO "ProductBatches" ("Id", "BusinessId", "ProductId", "BatchNumber", "ExpiryDate", "CostPrice", "RemainingQuantity", "CreatedAt", "UpdatedAt")
                SELECT
                    gen_random_uuid(),
                    p."BusinessId",
                    p."Id",
                    COALESCE(NULLIF(TRIM(p."BatchNumber"), ''), 'OPENING'),
                    p."ExpiryDate",
                    p."CostPrice",
                    p."CurrentStock",
                    NOW(),
                    NOW()
                FROM "Products" p
                WHERE p."CurrentStock" > 0
                  AND (p."BatchNumber" IS NOT NULL OR p."ExpiryDate" IS NOT NULL)
                  AND NOT EXISTS (
                      SELECT 1 FROM "ProductBatches" b WHERE b."ProductId" = p."Id"
                  );
                """);

            migrationBuilder.DropIndex(
                name: "IX_Products_BusinessId_ExpiryDate",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "BatchNumber",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "ExpiryDate",
                table: "Products");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "BatchNumber",
                table: "Products",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "ExpiryDate",
                table: "Products",
                type: "date",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Products_BusinessId_ExpiryDate",
                table: "Products",
                columns: new[] { "BusinessId", "ExpiryDate" });
        }
    }
}
