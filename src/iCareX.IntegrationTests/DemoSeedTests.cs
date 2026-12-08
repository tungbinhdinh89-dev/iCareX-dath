extern alias DemoTool;

using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using DemoTool::iCareX.DatabaseTool.Seed;
using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;
using Xunit;

namespace iCareX.IntegrationTests;

[Trait("Category", "Host")]
public sealed class DemoSeedFixtureTests
{
    internal static Task<DemoData> Fixture() => DemoDataSeeder.LoadAsync(Path.Combine(AppContext.BaseDirectory, "Seed", "demo-data.json"));

    [Fact]
    public async Task DemoFixtureHasRequiredCountsAndSharedVehicleRoles()
    {
        var data = await Fixture();
        Assert.Equal(200, data.Users.Count);
        Assert.Equal(300, data.Vehicles.Count);
        Assert.Equal(330, data.Vehicles.Sum(x => x.Members.Count));
        var shared = data.Vehicles[0];
        Assert.Equal(4, shared.Members.Count);
        Assert.Equal(Enum.GetValues<VehicleMemberRole>().Order(), shared.Members.Select(x => x.Role).Order());
        Assert.Single(data.Users, x => x.IsAdmin);
        Assert.NotNull(data.Activity);
        Assert.Equal(900, data.Activity.Fuel.Count);
        Assert.Equal(600, data.Activity.Services.Count);
        Assert.Equal(1200, data.Activity.Plans.Count);
        Assert.Equal(600, data.Activity.Reminders.Count);
        Assert.Equal(48, data.Activity.Invitations.Count);
    }

    [Theory]
    [InlineData("Host=192.168.1.20;Database=icarex")]
    [InlineData("Host=nas;Database=vehiclecare")]
    [InlineData("Host=127.0.0.1;Database=production")]
    public void RefusesRemoteOrNonDemoDatabase(string connection) =>
        Assert.Throws<InvalidOperationException>(() => DemoDataSeeder.EnsureLocalTarget(connection));
}

public sealed partial class DatabaseTests
{
    [Fact]
    public async Task DemoSeedIsAtomicIdempotentAndPreservesExistingEdits()
    {
        var data = await DemoSeedFixtureTests.Fixture();
        var unrelatedId = Guid.NewGuid();
        List<DemoInvitationLink> links;
        await using (var db = Context())
        {
            db.Users.Add(new ApplicationUser { Id = unrelatedId, UserName = "unrelated" });
            db.Accounts.Add(new Account { Id = unrelatedId, Name = "Existing profile" });
            await db.SaveChangesAsync();
            // Existing installs already have the original user/vehicle-only fixture.
            var result = await DemoDataSeeder.SeedAsync(db, data with { Activity = null });
            Assert.Equal(new DemoSeedResult(200, 300, 330), result);
            var upgrade = await DemoDataSeeder.SeedAsync(db, data);
            Assert.Equal(new DemoSeedResult(0, 0, 0), upgrade with { Activity = null });
            Assert.NotNull(upgrade.Activity);
            Assert.Equal(6696, upgrade.Activity.AddedRows);
            links = upgrade.Activity.Links;
            Assert.Equal(24, links.Count);
        }
        string passwordHash;
        await using (var db = Context())
        {
            Assert.Equal(201, await db.Users.CountAsync());
            Assert.Equal(200, await db.Settings.CountAsync());
            Assert.Equal(300, await db.Vehicles.CountAsync());
            Assert.Equal(900, await db.FuelEntries.CountAsync());
            Assert.Equal(600, await db.MaintenanceRecords.CountAsync());
            Assert.Equal(1200, await db.ServiceItems.CountAsync());
            Assert.Equal(1500, await db.OdometerReadings.CountAsync());
            Assert.Equal(1200, await db.Plans.CountAsync());
            Assert.Equal(600, await db.Reminders.CountAsync());
            Assert.Equal(648, await db.Notifications.CountAsync());
            Assert.Equal(48, await db.VehicleInvitations.CountAsync());
            Assert.Equal(24, await db.VehicleInvitations.CountAsync(x => x.Status == VehicleInvitationStatus.Pending));
            Assert.All(await db.MaintenanceRecords.Include(x => x.Items).ToListAsync(), row => Assert.Equal(row.Cost, row.Items.Sum(x => x.Cost)));
            Assert.All(await db.OdometerReadings.ToListAsync(), row => Assert.True(row.FuelEntryId.HasValue ^ row.MaintenanceRecordId.HasValue));
            Assert.Equal(300, await db.VehicleMembers.CountAsync(x => x.Role == VehicleMemberRole.Owner && x.RevokedAtUtc == null));
            Assert.All(await db.VehicleMembers.Where(x => x.Role == VehicleMemberRole.Owner && x.RevokedAtUtc == null)
                .GroupBy(x => x.VehicleId).Select(x => x.Count()).ToListAsync(), count => Assert.Equal(1, count));
            var owner = await db.Users.SingleAsync(x => x.Email == "owner@demo.icarex.test");
            Assert.True(owner.EmailConfirmed);
            passwordHash = owner.PasswordHash!;
            Assert.Equal(PasswordVerificationResult.Success,
                new PasswordHasher<ApplicationUser>().VerifyHashedPassword(owner, passwordHash, DemoDataSeeder.DemoPassword));
            var admin = await db.Users.SingleAsync(x => x.Email == "admin@demo.icarex.test");
            var adminRole = await db.Roles.SingleAsync(x => x.NormalizedName == "SYSTEMADMIN");
            Assert.True(await db.UserRoles.AnyAsync(x => x.UserId == admin.Id && x.RoleId == adminRole.Id));
            var vehicle = await db.Vehicles.SingleAsync(x => x.Id == data.Vehicles[0].Id);
            vehicle.Name = "Changed during demo";
            var viewer = await db.VehicleMembers.SingleAsync(x => x.VehicleId == vehicle.Id && x.Role == VehicleMemberRole.Viewer);
            viewer.RevokedAtUtc = DateTimeOffset.UtcNow;
            (await db.FuelEntries.FirstAsync()).Note = "Edited fuel note";
            (await db.Notifications.FirstAsync()).ReadAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
        }
        await using (var db = Context())
        {
            var rerun = await DemoDataSeeder.SeedAsync(db, data);
            Assert.Equal(new DemoSeedResult(0, 0, 0), rerun with { Activity = null });
            Assert.NotNull(rerun.Activity);
            Assert.Equal(0, rerun.Activity.AddedRows);
            Assert.Empty(rerun.Activity.Links);
            Assert.True(await db.FuelEntries.AnyAsync(x => x.Note == "Edited fuel note"));
            Assert.Equal(passwordHash, (await db.Users.SingleAsync(x => x.Email == "owner@demo.icarex.test")).PasswordHash);
            Assert.Equal("Changed during demo", (await db.Vehicles.SingleAsync(x => x.Id == data.Vehicles[0].Id)).Name);
            Assert.NotNull((await db.VehicleMembers.SingleAsync(x => x.VehicleId == data.Vehicles[0].Id && x.Role == VehicleMemberRole.Viewer)).RevokedAtUtc);
            Assert.Equal("Existing profile", (await db.Accounts.SingleAsync(x => x.Id == unrelatedId)).Name);
            Assert.Equal(201, await db.Users.CountAsync());
            Assert.Equal(300, await db.Vehicles.CountAsync());
        }
        using var host = SecurityHost(new CapturedEmail());
        using var recipient = await SecurityClient(host);
        Assert.Equal(HttpStatusCode.OK, (await recipient.PostAsJsonAsync("/api/v1/auth/login",
            new { email = "owner@demo.icarex.test", password = DemoDataSeeder.DemoPassword })).StatusCode);
        var vehicleId = data.Vehicles[0].Id;
        var fuel = await recipient.GetFromJsonAsync<JsonElement>($"/api/v1/vehicles/{vehicleId}/fuel-records");
        Assert.Equal(3, fuel.GetArrayLength());
        var services = await recipient.GetFromJsonAsync<JsonElement>($"/api/v1/vehicles/{vehicleId}/service-records");
        Assert.Equal(2, services.GetArrayLength());
        var plans = await recipient.GetFromJsonAsync<JsonElement>($"/api/v1/vehicles/{vehicleId}/maintenance-plans");
        Assert.Equal(4, plans.GetArrayLength());
        var statuses = new List<string?>();
        foreach (var plan in plans.EnumerateArray())
        {
            var evaluation = await recipient.GetFromJsonAsync<JsonElement>($"/api/v1/vehicles/{vehicleId}/maintenance-plans/{plan.GetProperty("id").GetGuid()}/evaluation");
            statuses.Add(evaluation.GetProperty("status").GetString());
        }
        Assert.Contains("Overdue", statuses);
        Assert.Contains("Soon", statuses);
        Assert.Contains("NotDue", statuses);
        var link = links.First(x => x.Email == "owner@demo.icarex.test");
        var token = QueryHelpers.ParseQuery(new Uri(link.Url).Fragment.TrimStart('#'))["token"].ToString();
        await using (var db = Context())
        {
            var invite = await db.VehicleInvitations.SingleAsync(x => x.Id == link.InvitationId);
            Assert.Equal(Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))), invite.TokenHash);
        }
        using var wrongRecipient = await SecurityClient(host);
        Assert.Equal(HttpStatusCode.OK, (await wrongRecipient.PostAsJsonAsync("/api/v1/auth/login",
            new { email = "viewer@demo.icarex.test", password = DemoDataSeeder.DemoPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await wrongRecipient.PostAsJsonAsync($"/api/v1/invitations/{link.InvitationId}/accept", new { token })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await recipient.PostAsJsonAsync($"/api/v1/invitations/{link.InvitationId}/accept", new { token })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await recipient.PostAsJsonAsync($"/api/v1/invitations/{link.InvitationId}/accept", new { token })).StatusCode);
        await using (var db = Context())
        {
            var rerun = await DemoDataSeeder.SeedAsync(db, data);
            Assert.Equal(0, rerun.Activity!.AddedRows);
            Assert.Equal(VehicleInvitationStatus.Accepted, (await db.VehicleInvitations.SingleAsync(x => x.Id == link.InvitationId)).Status);
        }
    }

    [Fact]
    public async Task InvalidVehicleRollsBackAllSeedAccountsCatalogAndMemberships()
    {
        var data = await DemoSeedFixtureTests.Fixture();
        data.Vehicles[^1] = data.Vehicles[^1] with { Name = new string('X', 151) };
        int brandsBefore;
        int modelsBefore;
        await using (var db = Context())
        {
            brandsBefore = await db.VehicleBrands.CountAsync();
            modelsBefore = await db.VehicleModels.CountAsync();
            await Assert.ThrowsAsync<DbUpdateException>(() => DemoDataSeeder.SeedAsync(db, data));
        }
        await using var fresh = Context();
        Assert.Equal(0, await fresh.Users.CountAsync());
        Assert.Equal(0, await fresh.Vehicles.CountAsync());
        Assert.Equal(0, await fresh.VehicleMembers.CountAsync());
        Assert.Equal(0, await fresh.FuelEntries.CountAsync());
        Assert.Equal(0, await fresh.MaintenanceRecords.CountAsync());
        Assert.Equal(0, await fresh.Plans.CountAsync());
        Assert.Equal(0, await fresh.VehicleInvitations.CountAsync());
        Assert.Equal(0, await fresh.Notifications.CountAsync());
        Assert.Equal(brandsBefore, await fresh.VehicleBrands.CountAsync());
        Assert.Equal(modelsBefore, await fresh.VehicleModels.CountAsync());
    }
}
