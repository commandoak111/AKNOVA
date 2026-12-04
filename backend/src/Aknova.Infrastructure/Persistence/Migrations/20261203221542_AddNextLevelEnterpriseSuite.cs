using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aknova.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddNextLevelEnterpriseSuite : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "AssignedBranchId",
                table: "Users",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ReceivedAt",
                table: "StockTransfers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReceivedByUserId",
                table: "StockTransfers",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "StockTransfers",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<Guid>(
                name: "BranchId",
                table: "ShiftCloses",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BulkUnitName",
                table: "Products",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "UnitsPerBulk",
                table: "Products",
                type: "numeric(18,3)",
                precision: 18,
                scale: 3,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "VariantLabel",
                table: "Products",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "AckDate",
                table: "Invoices",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "AckNumber",
                table: "Invoices",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "EWayBillNumber",
                table: "Invoices",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Irn",
                table: "Invoices",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SignedQrPayload",
                table: "Invoices",
                type: "character varying(1200)",
                maxLength: 1200,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "BranchId",
                table: "CashDrawerMovements",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "AutoDueRemindersEnabled",
                table: "BusinessSettings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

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
                    BusinessId = table.Column<Guid>(type: "uuid", nullable: false),
                    BranchId = table.Column<Guid>(type: "uuid", nullable: true),
                    OrderNumber = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    CustomerName = table.Column<string>(type: "character varying(140)", maxLength: 140, nullable: false),
                    CustomerPhone = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: false),
                    CustomerEmail = table.Column<string>(type: "character varying(180)", maxLength: 180, nullable: true),
                    DeliveryAddress = table.Column<string>(type: "character varying(350)", maxLength: 350, nullable: true),
                    Notes = table.Column<string>(type: "character varying(400)", maxLength: 400, nullable: true),
                    Status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    TotalAmount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    ConvertedInvoiceId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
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
                    BusinessId = table.Column<Guid>(type: "uuid", nullable: false),
                    StorefrontOrderId = table.Column<Guid>(type: "uuid", nullable: false),
                    ProductId = table.Column<Guid>(type: "uuid", nullable: false),
                    ProductNameSnapshot = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    Quantity = table.Column<decimal>(type: "numeric(18,3)", precision: 18, scale: 3, nullable: false),
                    UnitPrice = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    TaxRate = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: false),
                    LineTotal = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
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
                name: "IX_Users_AssignedBranchId",
                table: "Users",
                column: "AssignedBranchId");

            migrationBuilder.CreateIndex(
                name: "IX_ShiftCloses_BranchId",
                table: "ShiftCloses",
                column: "BranchId");

            migrationBuilder.CreateIndex(
                name: "IX_ShiftCloses_BusinessId_BranchId_ClosedAt",
                table: "ShiftCloses",
                columns: new[] { "BusinessId", "BranchId", "ClosedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_CashDrawerMovements_BusinessId_BranchId_OccurredAt",
                table: "CashDrawerMovements",
                columns: new[] { "BusinessId", "BranchId", "OccurredAt" });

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

            migrationBuilder.AddForeignKey(
                name: "FK_ShiftCloses_Branches_BranchId",
                table: "ShiftCloses",
                column: "BranchId",
                principalTable: "Branches",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_Users_Branches_AssignedBranchId",
                table: "Users",
                column: "AssignedBranchId",
                principalTable: "Branches",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ShiftCloses_Branches_BranchId",
                table: "ShiftCloses");

            migrationBuilder.DropForeignKey(
                name: "FK_Users_Branches_AssignedBranchId",
                table: "Users");

            migrationBuilder.DropTable(
                name: "StorefrontOrderItems");

            migrationBuilder.DropTable(
                name: "StorefrontOrders");

            migrationBuilder.DropIndex(
                name: "IX_Users_AssignedBranchId",
                table: "Users");

            migrationBuilder.DropIndex(
                name: "IX_ShiftCloses_BranchId",
                table: "ShiftCloses");

            migrationBuilder.DropIndex(
                name: "IX_ShiftCloses_BusinessId_BranchId_ClosedAt",
                table: "ShiftCloses");

            migrationBuilder.DropIndex(
                name: "IX_CashDrawerMovements_BusinessId_BranchId_OccurredAt",
                table: "CashDrawerMovements");

            migrationBuilder.DropIndex(
                name: "IX_BusinessSettings_StorefrontSlug",
                table: "BusinessSettings");

            migrationBuilder.DropColumn(
                name: "AssignedBranchId",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "ReceivedAt",
                table: "StockTransfers");

            migrationBuilder.DropColumn(
                name: "ReceivedByUserId",
                table: "StockTransfers");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "StockTransfers");

            migrationBuilder.DropColumn(
                name: "BranchId",
                table: "ShiftCloses");

            migrationBuilder.DropColumn(
                name: "BulkUnitName",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "UnitsPerBulk",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "VariantLabel",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "AckDate",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "AckNumber",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "EWayBillNumber",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "Irn",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "SignedQrPayload",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "BranchId",
                table: "CashDrawerMovements");

            migrationBuilder.DropColumn(
                name: "AutoDueRemindersEnabled",
                table: "BusinessSettings");

            migrationBuilder.DropColumn(
                name: "EnablePublicStorefront",
                table: "BusinessSettings");

            migrationBuilder.DropColumn(
                name: "StorefrontSlug",
                table: "BusinessSettings");
        }
    }
}
