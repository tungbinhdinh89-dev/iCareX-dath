using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace iCareX.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddRecordReceipts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ReceiptRevision",
                table: "maintenance_records",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReceiptRevision",
                table: "fuel_entries",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "record_receipts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    VehicleId = table.Column<Guid>(type: "uuid", nullable: false),
                    FuelEntryId = table.Column<Guid>(type: "uuid", nullable: true),
                    MaintenanceRecordId = table.Column<Guid>(type: "uuid", nullable: true),
                    ImageData = table.Column<byte[]>(type: "bytea", nullable: false),
                    UploadedByUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    UploadedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_record_receipts", x => x.Id);
                    table.CheckConstraint("ck_record_receipt_owner", "(\"FuelEntryId\" IS NOT NULL AND \"MaintenanceRecordId\" IS NULL) OR (\"FuelEntryId\" IS NULL AND \"MaintenanceRecordId\" IS NOT NULL)");
                    table.CheckConstraint("ck_record_receipt_size", "octet_length(\"ImageData\") BETWEEN 1 AND 2097152");
                    table.ForeignKey(
                        name: "FK_record_receipts_AspNetUsers_UploadedByUserId",
                        column: x => x.UploadedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_record_receipts_fuel_entries_FuelEntryId",
                        column: x => x.FuelEntryId,
                        principalTable: "fuel_entries",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_record_receipts_maintenance_records_MaintenanceRecordId",
                        column: x => x.MaintenanceRecordId,
                        principalTable: "maintenance_records",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_record_receipts_vehicles_VehicleId",
                        column: x => x.VehicleId,
                        principalTable: "vehicles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_record_receipts_FuelEntryId",
                table: "record_receipts",
                column: "FuelEntryId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_record_receipts_MaintenanceRecordId",
                table: "record_receipts",
                column: "MaintenanceRecordId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_record_receipts_UploadedByUserId",
                table: "record_receipts",
                column: "UploadedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_record_receipts_VehicleId",
                table: "record_receipts",
                column: "VehicleId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "record_receipts");

            migrationBuilder.DropColumn(
                name: "ReceiptRevision",
                table: "maintenance_records");

            migrationBuilder.DropColumn(
                name: "ReceiptRevision",
                table: "fuel_entries");
        }
    }
}
