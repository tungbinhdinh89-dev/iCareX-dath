using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;

namespace iCareX.DatabaseTool.Seed;

public static class DemoActivitySeeder
{
    public static Guid RelatedId(Guid id, string prefix) => Guid.Parse(prefix + id.ToString()[8..]);

    // Called inside the base seeder's transaction and advisory lock.
    public static async Task<DemoActivitySeedResult> SeedAsync(GarageDbContext db, DemoData data)
    {
        var activity = data.Activity!;
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.ToOffset(TimeSpan.FromHours(7)).DateTime);
        var fixtureVehicles = data.Vehicles.ToDictionary(x => x.Id);
        var vehicles = db.Vehicles.Local.Where(x => fixtureVehicles.ContainsKey(x.Id)).ToDictionary(x => x.Id);
        var users = data.Users.ToDictionary(x => x.Id);
        var plans = activity.Plans.Select(x => x.Id).ToHashSet();
        var readingIds = activity.Fuel.Select(x => RelatedId(x.Id, "d3e40000"))
            .Concat(activity.Services.Select(x => RelatedId(x.Id, "d3e41000"))).ToArray();
        var vehicleIds = fixtureVehicles.Keys.ToArray();
        var externalHistory = await db.OdometerReadings.AsNoTracking()
            .Where(x => vehicleIds.Contains(x.VehicleId) && !readingIds.Contains(x.Id))
            .Select(x => x.VehicleId).Distinct().ToHashSetAsync();
        var blocked = vehicles.Values.Where(x => x.ArchivedAtUtc != null
            || x.AccountId != fixtureVehicles[x.Id].OwnerId || x.Odometer != fixtureVehicles[x.Id].Odometer
            || externalHistory.Contains(x.Id)).Select(x => x.Id).ToHashSet();
        var memberships = await db.VehicleMembers.AsNoTracking().Where(x => vehicleIds.Contains(x.VehicleId)).ToListAsync();
        memberships.AddRange(db.VehicleMembers.Local.Where(x => db.Entry(x).State == EntityState.Added));
        bool CanAuthor(Guid vehicleId, Guid actor) => memberships.Any(x => x.VehicleId == vehicleId
            && x.UserId == actor && x.RevokedAtUtc == null && x.Role != VehicleMemberRole.Viewer);
        Vehicle Vehicle(Guid id) => vehicles.TryGetValue(id, out var value) ? value
            : throw new InvalidOperationException("Activity fixture references an unknown vehicle.");
        foreach (var row in activity.Fuel)
            if (!row.Id.ToString().StartsWith("d3e20000-") || !fixtureVehicles.ContainsKey(row.VehicleId)
                || row.DaysAgo < 0 || row.OdoOffset < 0 || row.Liters <= 0 || row.Cost <= 0)
                throw new InvalidOperationException("Invalid demo fuel fixture.");
        foreach (var row in activity.Services)
            if (!row.Id.ToString().StartsWith("d3e30000-") || !fixtureVehicles.ContainsKey(row.VehicleId)
                || row.DaysAgo < 0 || row.OdoOffset < 0 || row.Items.Count == 0
                || row.Items.Any(x => x.Cost < 0 || x.PlanId is { } p && !plans.Contains(p)))
                throw new InvalidOperationException("Invalid demo service fixture.");

        var planRows = activity.Plans.Where(x => !blocked.Contains(x.VehicleId)).Select(row =>
        {
            var vehicle = Vehicle(row.VehicleId);
            var time = row.Mode is "Time" or "Either";
            var distance = row.Mode is "Distance" or "Either";
            return new MaintenancePlan
            {
                Id = row.Id, AccountId = vehicle.AccountId, VehicleId = vehicle.Id, Title = row.Title,
                Mode = row.Mode, BaselineMeaning = "TrackingStart",
                BaselineDate = time ? today.AddDays(-row.BaselineDaysAgo) : null,
                BaselineOdo = distance ? vehicle.Odometer : null,
                CycleMonths = time ? row.CycleMonths : null, CycleKm = distance ? row.CycleKm : null,
                ThresholdDays = time ? row.ThresholdDays : null, ThresholdKm = distance ? row.ThresholdKm : null,
                IsPaused = row.IsPaused,
                DueDate = today.AddDays(-row.BaselineDaysAgo).AddMonths(row.CycleMonths ?? 1),
                DueOdo = vehicle.Odometer + (row.CycleKm ?? 1000),
                IntervalMonths = row.CycleMonths ?? 1, IntervalKm = row.CycleKm ?? 1000
            };
        }).ToList();
        var fuelRows = activity.Fuel.Where(x => !blocked.Contains(x.VehicleId) && CanAuthor(x.VehicleId, x.CreatedByUserId))
            .Select(row => new FuelEntry
            {
                Id = row.Id, VehicleId = row.VehicleId, AccountId = Vehicle(row.VehicleId).AccountId,
                CreatedByUserId = row.CreatedByUserId, DriverUserId = Vehicle(row.VehicleId).AccountId,
                Date = today.AddDays(-row.DaysAgo), Odo = Vehicle(row.VehicleId).Odometer + row.OdoOffset,
                Cost = row.Cost, Liters = row.Liters, Note = "Demo: tiếp nhiên liệu theo lịch sử hành trình."
            }).ToList();
        var serviceRows = activity.Services.Where(x => !blocked.Contains(x.VehicleId) && CanAuthor(x.VehicleId, x.CreatedByUserId))
            .Select(row => new MaintenanceRecord
            {
                Id = row.Id, VehicleId = row.VehicleId, AccountId = Vehicle(row.VehicleId).AccountId,
                CreatedByUserId = row.CreatedByUserId, DriverUserId = Vehicle(row.VehicleId).AccountId,
                Date = today.AddDays(-row.DaysAgo), Odo = Vehicle(row.VehicleId).Odometer + row.OdoOffset,
                Title = row.Items[0].Title, Cost = row.Items.Sum(x => x.Cost), Note = "Demo: dịch vụ nhiều hạng mục."
            }).ToList();
        var serviceIds = serviceRows.Select(x => x.Id).ToHashSet();
        var itemRows = activity.Services.Where(x => serviceIds.Contains(x.Id)).SelectMany(row => row.Items.Select(item =>
            new ServiceItem { Id = item.Id, MaintenanceRecordId = row.Id, Type = item.Type,
                Title = item.Title, Cost = item.Cost, PlanId = item.PlanId })).ToList();
        var readings = fuelRows.Select(x => new OdometerReading
        {
            Id = RelatedId(x.Id, "d3e40000"), AccountId = x.AccountId, VehicleId = x.VehicleId,
            CreatedByUserId = x.CreatedByUserId, DriverUserId = x.DriverUserId, FuelEntryId = x.Id,
            Date = x.Date, Odo = x.Odo, Note = x.Note
        }).Concat(serviceRows.Select(x => new OdometerReading
        {
            Id = RelatedId(x.Id, "d3e41000"), AccountId = x.AccountId, VehicleId = x.VehicleId,
            CreatedByUserId = x.CreatedByUserId, DriverUserId = x.DriverUserId, MaintenanceRecordId = x.Id,
            Date = x.Date, Odo = x.Odo, Note = x.Note
        })).ToList();
        var reminderRows = activity.Reminders.Where(x => !blocked.Contains(x.VehicleId)).Select(row =>
        {
            var owner = Vehicle(row.VehicleId).AccountId;
            var completed = row.Status == ReminderStatus.Completed;
            return new Reminder
            {
                Id = row.Id, VehicleId = row.VehicleId, CreatedByUserId = owner, AssignedToUserId = owner,
                Title = row.Title, Description = "Nhắc bảo dưỡng demo; hạn được tính từ lần seed đầu.",
                DueAtUtc = now.AddDays(row.DueInDays), DueOdo = Vehicle(row.VehicleId).Odometer + row.OdoOffset,
                Status = row.Status, CompletedAtUtc = completed ? now.AddDays(-1) : null,
                CompletedByUserId = completed ? owner : null
            };
        }).ToList();
        var notifications = reminderRows.Select(row => new Notification
        {
            Id = RelatedId(row.Id, "d3e80000"), RecipientUserId = row.AssignedToUserId!.Value, VehicleId = row.VehicleId,
            ReferenceType = "Reminder", ReferenceId = row.Id, DeduplicationKey = $"demo-reminder:{row.Id}",
            Snapshot = JsonSerializer.Serialize(new { title = row.Title, message = row.Description }),
            ReadAtUtc = row.Status == ReminderStatus.Completed ? now.AddDays(-1) : null
        }).ToList();
        var existingInvites = await db.VehicleInvitations.AsNoTracking()
            .Where(x => vehicleIds.Contains(x.VehicleId)).ToListAsync();
        var inviteRows = new List<VehicleInvitation>();
        var links = new List<DemoInvitationLink>();
        foreach (var row in activity.Invitations)
        {
            if (blocked.Contains(row.VehicleId) || existingInvites.Any(x => x.Id == row.Id)) continue;
            var vehicle = Vehicle(row.VehicleId);
            var recipient = users[row.RecipientUserId];
            if (row.Role == VehicleMemberRole.Owner || row.Status == VehicleInvitationStatus.Accepted)
                throw new InvalidOperationException("Demo invitations must not grant Owner or fabricate acceptance.");
            if (memberships.Any(x => x.VehicleId == row.VehicleId && x.UserId == recipient.Id && x.RevokedAtUtc == null)) continue;
            if (row.Status == VehicleInvitationStatus.Pending && existingInvites.Any(x => x.VehicleId == row.VehicleId
                && x.NormalizedInvitedEmail == recipient.Email.ToUpperInvariant() && x.Status == VehicleInvitationStatus.Pending)) continue;
            var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
            var expires = row.Status == VehicleInvitationStatus.Pending ? now.AddDays(7) : now.AddDays(-1);
            inviteRows.Add(new VehicleInvitation
            {
                Id = row.Id, VehicleId = row.VehicleId, InvitedByUserId = vehicle.AccountId,
                InvitedEmail = recipient.Email, NormalizedInvitedEmail = recipient.Email.ToUpperInvariant(),
                Role = row.Role, Status = row.Status, TokenHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))),
                ExpiresAtUtc = expires, CreatedAtUtc = now.AddDays(-2), UpdatedAtUtc = now.AddDays(-1)
            });
            notifications.Add(new Notification
            {
                Id = RelatedId(row.Id, "d3ea0000"), VehicleId = row.VehicleId, RecipientUserId = recipient.Id,
                ReferenceType = "VehicleInvitation", ReferenceId = row.Id, DeduplicationKey = $"demo-invitation:{row.Id}",
                Snapshot = JsonSerializer.Serialize(new { title = "Lời mời chia sẻ xe", vehicle = vehicle.Name, role = row.Role.ToString() }),
                ReadAtUtc = row.Status == VehicleInvitationStatus.Pending ? null : now.AddDays(-1)
            });
            if (row.Status == VehicleInvitationStatus.Pending)
                links.Add(new DemoInvitationLink(row.Id, recipient.Email, vehicle.Plate!, row.Role.ToString(), expires,
                    $"http://localhost:8443/invitations/{row.Id}#token={Uri.EscapeDataString(token)}"));
        }
        var addedPlans = await AddMissing(db.Plans, planRows, x => x.Id, x => x.VehicleId);
        var addedFuel = await AddMissing(db.FuelEntries, fuelRows, x => x.Id, x => x.VehicleId);
        var addedServices = await AddMissing(db.MaintenanceRecords, serviceRows, x => x.Id, x => x.VehicleId);
        var addedItems = await AddMissing(db.ServiceItems, itemRows, x => x.Id, x => x.MaintenanceRecordId);
        var addedReadings = await AddMissing(db.OdometerReadings, readings, x => x.Id, x => x.VehicleId);
        var addedReminders = await AddMissing(db.Reminders, reminderRows, x => x.Id, x => x.VehicleId);
        var addedInvites = await AddMissing(db.VehicleInvitations, inviteRows, x => x.Id, x => x.VehicleId);
        var addedNotifications = await AddMissing(db.Notifications, notifications, x => x.Id, x => x.RecipientUserId);
        return new(addedFuel, addedServices, addedItems, addedReadings, addedPlans, addedReminders,
            addedNotifications, addedInvites, blocked.Count, links);
    }

    private static async Task<int> AddMissing<T>(DbSet<T> set, List<T> rows, Func<T, Guid> id, Func<T, Guid> scope) where T : class
    {
        var ids = rows.Select(id).ToArray();
        if (ids.Distinct().Count() != ids.Length) throw new InvalidOperationException("Duplicate IDs in demo activity fixture.");
        var existing = (await set.AsNoTracking().Where(x => ids.Contains(EF.Property<Guid>(x, "Id"))).ToListAsync()).ToDictionary(id);
        var added = 0;
        foreach (var row in rows)
        {
            if (existing.TryGetValue(id(row), out var current))
            {
                if (scope(current) != scope(row)) throw new InvalidOperationException("Demo activity ID collision; transaction cancelled.");
                continue;
            }
            set.Add(row);
            added++;
        }
        return added;
    }
}

public sealed record DemoActivityData(List<DemoFuel> Fuel, List<DemoService> Services, List<DemoPlan> Plans,
    List<DemoReminder> Reminders, List<DemoInvitation> Invitations);
public sealed record DemoFuel(Guid Id, Guid VehicleId, Guid CreatedByUserId, int DaysAgo, decimal OdoOffset, decimal Liters, decimal Cost);
public sealed record DemoService(Guid Id, Guid VehicleId, Guid CreatedByUserId, int DaysAgo, decimal OdoOffset, List<DemoServiceItem> Items);
public sealed record DemoServiceItem(Guid Id, string Type, string Title, decimal Cost, Guid? PlanId);
public sealed record DemoPlan(Guid Id, Guid VehicleId, string Title, string Mode, int BaselineDaysAgo,
    int? CycleMonths, decimal? CycleKm, int? ThresholdDays, decimal? ThresholdKm, bool IsPaused);
public sealed record DemoReminder(Guid Id, Guid VehicleId, string Title, int DueInDays, decimal OdoOffset, ReminderStatus Status);
public sealed record DemoInvitation(Guid Id, Guid VehicleId, Guid RecipientUserId, VehicleMemberRole Role, VehicleInvitationStatus Status);
public sealed record DemoInvitationLink(Guid InvitationId, string Email, string Plate, string Role, DateTimeOffset ExpiresAtUtc, string Url);
public sealed record DemoActivitySeedResult(int Fuel, int Services, int ServiceItems, int Readings, int Plans, int Reminders,
    int Notifications, int Invitations, int SkippedVehicles, List<DemoInvitationLink> Links)
{
    public int AddedRows => Fuel + Services + ServiceItems + Readings + Plans + Reminders + Notifications + Invitations;
}
