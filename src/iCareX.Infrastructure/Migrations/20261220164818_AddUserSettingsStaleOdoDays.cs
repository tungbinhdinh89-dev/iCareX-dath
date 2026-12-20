using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace iCareX.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddUserSettingsStaleOdoDays : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "StaleOdoDays",
                table: "user_settings",
                type: "integer",
                nullable: false,
                defaultValue: 30);

            migrationBuilder.AddCheckConstraint(
                name: "ck_settings_stale_odo_days",
                table: "user_settings",
                sql: "\"StaleOdoDays\" BETWEEN 1 AND 365");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_settings_stale_odo_days",
                table: "user_settings");

            migrationBuilder.DropColumn(
                name: "StaleOdoDays",
                table: "user_settings");
        }
    }
}
