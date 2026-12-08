using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using iCareX.Domain.Common;
using iCareX.Domain.Authorization;
using iCareX.Domain.Entities;
using iCareX.Domain.Enums;
using iCareX.Infrastructure.Persistence;
using Npgsql;

namespace iCareX.DatabaseTool.Seed;

public static class DemoDataSeeder
{
    // Public, local-only demo credential. Never use these accounts in production.
    public const string DemoPassword = "DemoIcarex@2026";

    public static void EnsureLocalTarget(string connectionString)
    {
        var target = new NpgsqlConnectionStringBuilder(connectionString);
        var local = string.Equals(target.Host, "localhost", StringComparison.OrdinalIgnoreCase)
            || (IPAddress.TryParse(target.Host, out var address) && IPAddress.IsLoopback(address));
        if (!local || target.Database != "icarex")
            throw new InvalidOperationException("Demo seed requires a loopback PostgreSQL host and database icarex. Remote/NAS targets are refused.");
        if (string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Production", StringComparison.OrdinalIgnoreCase)
            || string.Equals(Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT"), "Production", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Demo seed is disabled in Production.");
    }

    public static async Task<DemoData> LoadAsync(string path)
    {
        var json = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
        json.Converters.Add(new JsonStringEnumConverter());
        await using var stream = File.OpenRead(path);
        var data = await JsonSerializer.DeserializeAsync<DemoData>(stream, json)
            ?? throw new InvalidOperationException("Demo fixture is empty.");
        Validate(data);
        return data;
    }

    private static void Validate(DemoData data)
    {
        if (data.Users.Count != 200 || data.Vehicles.Count != 300
            || data.Users.Select(x => x.Id).Distinct().Count() != 200
            || data.Users.Select(x => x.Email.ToUpperInvariant()).Distinct().Count() != 200
            || data.Vehicles.Select(x => x.Id).Distinct().Count() != 300
            || data.Catalog.Select(x => x.Key).Distinct().Count() != data.Catalog.Count)
            throw new InvalidOperationException("Fixture must contain 200 unique demo users and 300 unique demo vehicles.");
        var users = data.Users.Select(x => x.Id).ToHashSet();
        var catalog = data.Catalog.Select(x => x.Key).ToHashSet();
        if (data.Users.Any(x => !x.Id.ToString().StartsWith("d3e00000-")
                || !x.Email.EndsWith("@demo.icarex.test", StringComparison.Ordinal)
                || x.Name.Length is < 2 or > 60)
            || data.Vehicles.Any(x => !x.Id.ToString().StartsWith("d3e10000-")
                || !users.Contains(x.OwnerId) || !catalog.Contains(x.CatalogKey)
                || x.Members.Count(m => m.Role == VehicleMemberRole.Owner && m.UserId == x.OwnerId) != 1
                || x.Members.Count(m => m.Role == VehicleMemberRole.Owner) != 1
                || x.Members.Select(m => m.UserId).Distinct().Count() != x.Members.Count
                || x.Members.Any(m => !users.Contains(m.UserId) || !Enum.IsDefined(m.Role)))
            || data.Vehicles.GroupBy(x => (x.OwnerId, x.Plate)).Any(x => x.Count() > 1))
            throw new InvalidOperationException("Invalid demo namespace, ownership, catalog or memberships in fixture.");
    }

    public static async Task<DemoSeedResult> SeedAsync(GarageDbContext db, DemoData data)
    {
        Validate(data);
        if ((await db.Database.GetPendingMigrationsAsync()).Any())
            throw new InvalidOperationException("Apply pending migrations explicitly with scripts/updatedb.ps1 before seeding.");
        await using var transaction = await db.Database.BeginTransactionAsync();
        // Serialize seed runs, including runs started from different terminals.
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(734192601)");
        var userIds = data.Users.Select(x => x.Id).ToArray();
        var existingUsers = await db.Users.Where(x => userIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id);
        var existingAccounts = await db.Accounts.Where(x => userIds.Contains(x.Id)).Select(x => x.Id).ToHashSetAsync();
        var existingSettings = await db.Settings.Where(x => userIds.Contains(x.AccountId)).Select(x => x.AccountId).ToHashSetAsync();
        var roles = await db.Roles.ToListAsync();
        IdentityRole<Guid> EnsureRole(string name)
        {
            var role = roles.SingleOrDefault(x => x.NormalizedName == name.ToUpperInvariant());
            if (role is not null) return role;
            role = new IdentityRole<Guid>(name) { Id = Guid.NewGuid(), NormalizedName = name.ToUpperInvariant(), ConcurrencyStamp = Guid.NewGuid().ToString() };
            roles.Add(role);
            db.Roles.Add(role);
            return role;
        }
        var userRole = EnsureRole(GlobalRoles.User);
        var adminRole = EnsureRole(GlobalRoles.SystemAdmin);
        var hasher = new PasswordHasher<ApplicationUser>();
        var addedUsers = 0;
        foreach (var row in data.Users)
        {
            if (existingUsers.TryGetValue(row.Id, out var existing))
            {
                if (existing.NormalizedEmail != row.Email.ToUpperInvariant()
                    || !existingAccounts.Contains(row.Id) || !existingSettings.Contains(row.Id))
                    throw new InvalidOperationException("Demo user ID collision or incomplete account; existing data was not overwritten.");
                continue; // Preserve password, lockout, profile, roles and sessions on rerun.
            }
            var user = new ApplicationUser
            {
                Id = row.Id, Email = row.Email, UserName = row.Email,
                NormalizedEmail = row.Email.ToUpperInvariant(), NormalizedUserName = row.Email.ToUpperInvariant(),
                // Only fixture accounts are pre-confirmed. No verification email is sent.
                EmailConfirmed = true, LockoutEnabled = true,
                SecurityStamp = Guid.NewGuid().ToString(), ConcurrencyStamp = Guid.NewGuid().ToString()
            };
            user.PasswordHash = hasher.HashPassword(user, DemoPassword);
            db.Users.Add(user);
            db.Accounts.Add(new Account { Id = row.Id, Name = row.Name, Phone = row.Phone });
            db.Settings.Add(new UserSettings { AccountId = row.Id });
            db.UserRoles.Add(new IdentityUserRole<Guid> { UserId = row.Id, RoleId = userRole.Id });
            if (row.IsAdmin) db.UserRoles.Add(new IdentityUserRole<Guid> { UserId = row.Id, RoleId = adminRole.Id });
            addedUsers++;
        }
        var brands = await db.VehicleBrands.ToListAsync();
        var models = await db.VehicleModels.ToListAsync();
        var catalog = new Dictionary<int, VehicleModel>();
        foreach (var row in data.Catalog)
        {
            var brandName = VehicleRegistrationRules.NormalizeName(row.Brand);
            var modelName = VehicleRegistrationRules.NormalizeName(row.Model);
            var brand = brands.SingleOrDefault(x => x.VehicleType == row.VehicleType && x.NormalizedName == brandName);
            if (brand is null)
            {
                brand = new VehicleBrand { VehicleType = row.VehicleType, Name = row.Brand, NormalizedName = brandName };
                brands.Add(brand);
                db.VehicleBrands.Add(brand);
            }
            var model = models.SingleOrDefault(x => x.VehicleBrandId == brand.Id && x.NormalizedName == modelName);
            if (model is null)
            {
                model = new VehicleModel { VehicleBrandId = brand.Id, Name = row.Model, NormalizedName = modelName };
                models.Add(model);
                db.VehicleModels.Add(model);
            }
            if (!brand.IsActive || !model.IsActive) throw new InvalidOperationException("Demo catalog item is inactive; existing catalog was not modified.");
            catalog.Add(row.Key, model);
        }
        var vehicleIds = data.Vehicles.Select(x => x.Id).ToArray();
        var existingVehicles = await db.Vehicles.Where(x => vehicleIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id);
        var addedVehicles = 0;
        var addedMembers = 0;
        foreach (var row in data.Vehicles)
        {
            if (existingVehicles.TryGetValue(row.Id, out var existing))
            {
                if (existing.CreatedByUserId != row.OwnerId) throw new InvalidOperationException("Demo vehicle ID collision; existing data was not overwritten.");
                continue; // Preserve edits, archive, transfers and revoked/changed memberships.
            }
            var model = catalog[row.CatalogKey];
            var type = data.Catalog.Single(x => x.Key == row.CatalogKey).VehicleType;
            db.Vehicles.Add(new Vehicle
            {
                Id = row.Id, AccountId = row.OwnerId, CreatedByUserId = row.OwnerId,
                Name = row.Name, Plate = row.Plate, PlateNormalized = GarageRules.NormalizePlate(row.Plate),
                VehicleType = type, VehicleBrandId = model.VehicleBrandId, VehicleModelId = model.Id,
                FuelType = row.FuelType, Year = row.Year, Odometer = row.Odometer,
                Notes = "Dữ liệu demo iCareX — không phải thông tin phương tiện thật."
            });
            foreach (var member in row.Members)
            {
                db.VehicleMembers.Add(new VehicleMember { VehicleId = row.Id, UserId = member.UserId, Role = member.Role });
                addedMembers++;
            }
            addedVehicles++;
        }
        var activity = data.Activity is null ? null : await DemoActivitySeeder.SeedAsync(db, data);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return new DemoSeedResult(addedUsers, addedVehicles, addedMembers, activity);
    }
}

public sealed record DemoData(List<DemoUser> Users, List<DemoCatalog> Catalog, List<DemoVehicle> Vehicles, DemoActivityData? Activity = null);
public sealed record DemoUser(Guid Id, string Email, string Name, string Phone, bool IsAdmin);
public sealed record DemoCatalog(int Key, VehicleType VehicleType, string Brand, string Model);
public sealed record DemoVehicle(Guid Id, Guid OwnerId, int CatalogKey, string Name, string Plate,
    int Year, decimal Odometer, FuelType FuelType, List<DemoMember> Members);
public sealed record DemoMember(Guid UserId, VehicleMemberRole Role);
public sealed record DemoSeedResult(int AddedUsers, int AddedVehicles, int AddedMembers, DemoActivitySeedResult? Activity = null);
