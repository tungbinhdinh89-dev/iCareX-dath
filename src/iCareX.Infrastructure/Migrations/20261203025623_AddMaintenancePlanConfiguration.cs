using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace iCareX.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddMaintenancePlanConfiguration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "BaselineDate",
                table: "maintenance_plans",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BaselineMeaning",
                table: "maintenance_plans",
                type: "character varying(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "BaselineOdo",
                table: "maintenance_plans",
                type: "numeric(20,6)",
                precision: 20,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "CycleKm",
                table: "maintenance_plans",
                type: "numeric(20,6)",
                precision: 20,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "CycleMonths",
                table: "maintenance_plans",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsPaused",
                table: "maintenance_plans",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Mode",
                table: "maintenance_plans",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "NormalizedTitle",
                table: "maintenance_plans",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "ThresholdDays",
                table: "maintenance_plans",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ThresholdKm",
                table: "maintenance_plans",
                type: "numeric(20,6)",
                precision: 20,
                scale: 6,
                nullable: true);

            // Legacy deadlines do not prove a baseline meaning. Preserve them and
            // require an explicit configuration before resuming; do not invent service history.
            migrationBuilder.Sql("""
                UPDATE maintenance_plans SET "NormalizedTitle" = upper(btrim(regexp_replace(normalize("Title", NFC), '\s+', ' ', 'g'))), "IsPaused" = true;
                DO $$ BEGIN
                  IF EXISTS (SELECT 1 FROM maintenance_plans WHERE length("NormalizedTitle") < 2)
                    OR EXISTS (SELECT 1 FROM maintenance_plans GROUP BY "VehicleId", "NormalizedTitle" HAVING count(*) > 1)
                  THEN RAISE EXCEPTION 'Maintenance plan titles need owner reconciliation before migration (empty/short or duplicate normalized title).';
                  END IF;
                END $$;
                """);

            migrationBuilder.CreateIndex(
                name: "IX_maintenance_plans_VehicleId_NormalizedTitle",
                table: "maintenance_plans",
                columns: new[] { "VehicleId", "NormalizedTitle" },
                unique: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_plan_mode",
                table: "maintenance_plans",
                sql: "\"Mode\" IS NULL OR (\"Mode\" IN ('Time','Distance','Either') AND \"BaselineMeaning\" IS NOT NULL AND \"BaselineMeaning\" IN ('LastMaintenance','TrackingStart'))");

            migrationBuilder.AddCheckConstraint(
                name: "ck_plan_shape",
                table: "maintenance_plans",
                sql: "(\"Mode\" IS NULL AND \"BaselineMeaning\" IS NULL AND \"BaselineDate\" IS NULL AND \"BaselineOdo\" IS NULL AND \"CycleMonths\" IS NULL AND \"CycleKm\" IS NULL AND \"ThresholdDays\" IS NULL AND \"ThresholdKm\" IS NULL)\r\nOR (\"Mode\" IS NOT NULL AND\r\n  ((\"Mode\" = 'Distance' AND \"BaselineDate\" IS NULL AND \"CycleMonths\" IS NULL AND \"ThresholdDays\" IS NULL)\r\n   OR (\"Mode\" IN ('Time','Either') AND \"BaselineDate\" IS NOT NULL AND \"CycleMonths\" IS NOT NULL AND \"CycleMonths\" BETWEEN 1 AND 120 AND \"ThresholdDays\" IS NOT NULL AND \"ThresholdDays\" >= 0))\r\n  AND ((\"Mode\" = 'Time' AND \"BaselineOdo\" IS NULL AND \"CycleKm\" IS NULL AND \"ThresholdKm\" IS NULL)\r\n   OR (\"Mode\" IN ('Distance','Either') AND \"BaselineOdo\" IS NOT NULL AND \"BaselineOdo\" BETWEEN 0 AND 9999999999.99 AND \"CycleKm\" IS NOT NULL AND \"CycleKm\" > 0 AND \"CycleKm\" <= 1000000 AND \"ThresholdKm\" IS NOT NULL AND \"ThresholdKm\" BETWEEN 0 AND \"CycleKm\")))");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException("Forward-only: restore a verified backup to preserve plan configuration.");
        }
    }
}
