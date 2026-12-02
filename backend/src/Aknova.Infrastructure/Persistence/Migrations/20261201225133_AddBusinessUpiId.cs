using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aknova.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddBusinessUpiId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "UpiId",
                table: "BusinessSettings",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.Sql(
                "UPDATE \"BusinessSettings\" SET \"UpiId\" = 'kaverimart@okicici' WHERE \"Email\" = 'demo@aknova.in' AND \"UpiId\" IS NULL;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "UpiId",
                table: "BusinessSettings");
        }
    }
}
