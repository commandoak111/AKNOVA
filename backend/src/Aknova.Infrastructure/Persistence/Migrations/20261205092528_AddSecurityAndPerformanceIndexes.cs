using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aknova.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSecurityAndPerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "ManagerOverridePin",
                table: "BusinessSettings",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(20)",
                oldMaxLength: 20,
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ShiftCloses_BusinessId_ClosedByUserId",
                table: "ShiftCloses",
                columns: new[] { "BusinessId", "ClosedByUserId" });

            migrationBuilder.CreateIndex(
                name: "IX_RefreshTokens_UserId_RevokedAt",
                table: "RefreshTokens",
                columns: new[] { "UserId", "RevokedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Quotations_BusinessId_Status",
                table: "Quotations",
                columns: new[] { "BusinessId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseOrders_BusinessId_Status",
                table: "PurchaseOrders",
                columns: new[] { "BusinessId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_BusinessId_CreatedByUserId",
                table: "Invoices",
                columns: new[] { "BusinessId", "CreatedByUserId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ShiftCloses_BusinessId_ClosedByUserId",
                table: "ShiftCloses");

            migrationBuilder.DropIndex(
                name: "IX_RefreshTokens_UserId_RevokedAt",
                table: "RefreshTokens");

            migrationBuilder.DropIndex(
                name: "IX_Quotations_BusinessId_Status",
                table: "Quotations");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseOrders_BusinessId_Status",
                table: "PurchaseOrders");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_BusinessId_CreatedByUserId",
                table: "Invoices");

            migrationBuilder.AlterColumn<string>(
                name: "ManagerOverridePin",
                table: "BusinessSettings",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(500)",
                oldMaxLength: 500,
                oldNullable: true);
        }
    }
}
