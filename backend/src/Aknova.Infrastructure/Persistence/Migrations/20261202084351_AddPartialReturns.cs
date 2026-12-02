using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aknova.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPartialReturns : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "ReturnedAmount",
                table: "Invoices",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "ReturnedQuantity",
                table: "InvoiceItems",
                type: "numeric(18,3)",
                precision: 18,
                scale: 3,
                nullable: false,
                defaultValue: 0m);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ReturnedAmount",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "ReturnedQuantity",
                table: "InvoiceItems");
        }
    }
}
