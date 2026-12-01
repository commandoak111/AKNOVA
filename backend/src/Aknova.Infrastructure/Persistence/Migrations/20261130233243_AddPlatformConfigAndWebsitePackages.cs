using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aknova.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPlatformConfigAndWebsitePackages : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "PlatformSettings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    BrandName = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Tagline = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Email = table.Column<string>(type: "character varying(180)", maxLength: 180, nullable: false),
                    Phone = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    WhatsAppNumber = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: false),
                    Location = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    BusinessHours = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    AnnouncementText = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PlatformSettings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "WebsitePackages",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Code = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    Name = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Price = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    PricePrefix = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: true),
                    Tagline = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    AudienceLabel = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    DeliveryEstimate = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    FeaturesJson = table.Column<string>(type: "text", nullable: false),
                    IsPopular = table.Column<bool>(type: "boolean", nullable: false),
                    DisplayOrder = table.Column<int>(type: "integer", nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WebsitePackages", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_WebsitePackages_Code",
                table: "WebsitePackages",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_WebsitePackages_DisplayOrder",
                table: "WebsitePackages",
                column: "DisplayOrder");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PlatformSettings");

            migrationBuilder.DropTable(
                name: "WebsitePackages");
        }
    }
}
