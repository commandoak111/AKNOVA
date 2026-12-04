using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aknova.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RemoveStorefrontFeature : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "StorefrontOrderItems");

            migrationBuilder.DropTable(
                name: "StorefrontOrders");

            migrationBuilder.DropIndex(
                name: "IX_BusinessSettings_StorefrontSlug",
                table: "BusinessSettings");

            migrationBuilder.DropColumn(
                name: "EnablePublicStorefront",
                table: "BusinessSettings");

            migrationBuilder.DropColumn(
                name: "StorefrontSlug",
                table: "BusinessSettings");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "EnablePublicStorefront",
                table: "BusinessSettings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "StorefrontSlug",
                table: "BusinessSettings",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "StorefrontOrders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    BranchId = table.Column<Guid>(type: "uuid", nullable: true),
                    BusinessId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConvertedInvoiceId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CustomerEmail = table.Column<string>(type: "character varying(180)", maxLength: 180, nullable: true),
                    CustomerName = table.Column<string>(type: "character varying(140)", maxLength: 140, nullable: false),
                    CustomerPhone = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: false),
                    DeliveryAddress = table.Column<string>(type: "character varying(350)", maxLength: 350, nullable: true),
                    Notes = table.Column<string>(type: "character varying(400)", maxLength: 400, nullable: true),
                    OrderNumber = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    Status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    TotalAmount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StorefrontOrders", x => x.Id);
                    table.ForeignKey(
                        name: "FK_StorefrontOrders_Branches_BranchId",
                        column: x => x.BranchId,
                        principalTable: "Branches",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "StorefrontOrderItems",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ProductId = table.Column<Guid>(type: "uuid", nullable: false),
                    StorefrontOrderId = table.Column<Guid>(type: "uuid", nullable: false),
                    BusinessId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    LineTotal = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    ProductNameSnapshot = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    Quantity = table.Column<decimal>(type: "numeric(18,3)", precision: 18, scale: 3, nullable: false),
                    TaxRate = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: false),
                    UnitPrice = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StorefrontOrderItems", x => x.Id);
                    table.ForeignKey(
                        name: "FK_StorefrontOrderItems_Products_ProductId",
                        column: x => x.ProductId,
                        principalTable: "Products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_StorefrontOrderItems_StorefrontOrders_StorefrontOrderId",
                        column: x => x.StorefrontOrderId,
                        principalTable: "StorefrontOrders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BusinessSettings_StorefrontSlug",
                table: "BusinessSettings",
                column: "StorefrontSlug",
                unique: true,
                filter: "\"StorefrontSlug\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_StorefrontOrderItems_ProductId",
                table: "StorefrontOrderItems",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_StorefrontOrderItems_StorefrontOrderId",
                table: "StorefrontOrderItems",
                column: "StorefrontOrderId");

            migrationBuilder.CreateIndex(
                name: "IX_StorefrontOrders_BranchId",
                table: "StorefrontOrders",
                column: "BranchId");

            migrationBuilder.CreateIndex(
                name: "IX_StorefrontOrders_BusinessId_OrderNumber",
                table: "StorefrontOrders",
                columns: new[] { "BusinessId", "OrderNumber" },
                unique: true);
        }
    }
}
