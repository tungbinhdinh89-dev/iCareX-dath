using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using iCareX.Application.Abstractions;
using iCareX.Application.Features.Authorization.Contracts;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Common;
using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;
using iCareX.Infrastructure.Services.Implementations;
using iCareX.Shared.Contracts.Identity;
using iCareX.Shared.Contracts.Maintenance;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace iCareX.IntegrationTests;

public sealed partial class DatabaseTests
{
    private sealed class EvaluationClock : IBusinessClock
    {
        public DateTimeOffset UtcNow => new(2026, 4, 29, 17, 0, 0, TimeSpan.Zero);
        public DateOnly Today => MaintenanceEvaluator.VietnamDate(UtcNow);
    }
    private static PlanService Evaluations(GarageDbContext db) => new(db, new VehicleMembershipResolver(db, new EvaluationClock()), new EvaluationClock());
    private static PlanWriteRequest EvaluationPlan(string mode = "Either") => new("Evaluation", mode, "TrackingStart",
        mode == "Distance" ? null : new(2026, 1, 1), mode == "Time" ? null : 10000,
        mode == "Distance" ? null : 1, mode == "Time" ? null : 1000, mode == "Distance" ? null : 5,
        mode == "Time" ? null : 100, null);

    [Fact]
    public async Task MaintenanceEvaluationUsesLatestLinkedMaintenanceAndDoesNotMutateHistory()
    {
        var (owner, _, car, other) = await CostFixture(); PlanResponse plan;
        await using (var db = Context()) plan = await Evaluations(db).WriteAsync(owner, car.Id, null, EvaluationPlan(), default);
        Guid firstId, firstRecordId, latestId, latestRecordId, legacyId;
        await using (var db = Context())
        {
            MaintenanceRecord Record(Guid vehicle, DateOnly date, decimal odo, string type, Guid? legacy = null)
            {
                var r = new MaintenanceRecord { VehicleId = vehicle, AccountId = owner, CreatedByUserId = owner, Date = date,
                    Odo = odo, Cost = 50000, Title = type, PlanId = legacy };
                r.Items.Add(new ServiceItem { Type = type, Title = type, Cost = 50000, PlanId = type == "Maintenance" ? plan.Id : null });
                db.MaintenanceRecords.Add(r); return r;
            }
            var legacy = new MaintenanceRecord { VehicleId = car.Id, AccountId = owner, CreatedByUserId = owner,
                Date = new(2026, 1, 15), Odo = 10300, Cost = 50000, Title = "Legacy completion", PlanId = plan.Id };
            legacyId = legacy.Id; db.MaintenanceRecords.Add(legacy);
            var first = Record(car.Id, new(2026, 2, 1), 10500, "Maintenance", plan.Id); firstId = first.Items.Single().Id; firstRecordId = first.Id;
            var latest = Record(car.Id, new(2026, 3, 31), 11000, "Maintenance"); latestId = latest.Items.Single().Id; latestRecordId = latest.Id;
            Record(car.Id, new(2026, 4, 1), 11100, "Repair", plan.Id); // Invalid legacy/header + Repair must not complete.
            Record(other.Id, new(2026, 4, 2), 11200, "Maintenance"); // Cross-vehicle item link must not leak.
            Record(car.Id, new(2026, 5, 1), 13000, "Maintenance"); // Future completion ignored as of evaluation day.
            db.OdometerReadings.Add(new OdometerReading { VehicleId = car.Id, AccountId = owner, CreatedByUserId = owner,
                Date = new(2026, 4, 30), Odo = 12000, UpdatedAtUtc = new EvaluationClock().UtcNow });
            await db.SaveChangesAsync();
        }
        PlanEvaluationResponse a, b;
        await using (var db = Context()) a = await Evaluations(db).EvaluateAsync(owner, car.Id, plan.Id, default);
        await using (var db = Context()) b = await Evaluations(db).EvaluateAsync(owner, car.Id, plan.Id, default);
        Assert.Equal(JsonSerializer.Serialize(a), JsonSerializer.Serialize(b));
        Assert.Equal("Due", a.Status); Assert.Equal(latestId, a.CompletionId); Assert.Equal(new DateOnly(2026, 4, 30), a.DueDate);
        Assert.Equal(12000, a.DueOdo); Assert.Equal(0, a.RemainingKm); Assert.Equal(0, a.RemainingDays); Assert.False(a.IsOdoStale);
        await using (var db = Context())
        {
            Assert.Equal(6, await db.MaintenanceRecords.CountAsync()); Assert.Equal(1, await db.OdometerReadings.CountAsync());
            Assert.Equal(0, (await db.Plans.SingleAsync()).Version); Assert.Single(await db.AuditLogs.ToArrayAsync());
        }
        Guid duplicateId;
        await using (var db = Context())
        {
            var duplicate = new ServiceItem { MaintenanceRecordId = latestRecordId, Type = "Maintenance", Title = "Duplicate completion", Cost = 0, PlanId = plan.Id };
            duplicateId = duplicate.Id; db.ServiceItems.Add(duplicate); await db.SaveChangesAsync();
        }
        await using (var db = Context())
        {
            var ambiguous = await Evaluations(db).EvaluateAsync(owner, car.Id, plan.Id, default);
            Assert.Equal("Unknown", ambiguous.Status); Assert.Contains("AMBIGUOUS_COMPLETION", ambiguous.ReasonCodes);
            await db.ServiceItems.Where(i => i.Id == duplicateId).ExecuteDeleteAsync();
            await db.MaintenanceRecords.Where(r => r.Id == latestRecordId).ExecuteDeleteAsync();
        }
        await using (var db = Context())
        {
            var afterDelete = await Evaluations(db).EvaluateAsync(owner, car.Id, plan.Id, default);
            Assert.Equal(firstId, afterDelete.CompletionId); Assert.Equal(new DateOnly(2026, 3, 1), afterDelete.DueDate); Assert.Equal("Overdue", afterDelete.Status);
            await db.MaintenanceRecords.Where(r => r.Id == firstRecordId).ExecuteDeleteAsync();
        }
        await using (var db = Context())
        {
            var fallback = await Evaluations(db).EvaluateAsync(owner, car.Id, plan.Id, default);
            Assert.Equal(legacyId, fallback.CompletionId); Assert.Equal(new DateOnly(2026, 2, 15), fallback.DueDate);
        }
    }

    [Fact]
    public async Task MaintenanceEvaluationPreservesUnknownStaleFlagsAndVehiclePermissions()
    {
        var (owner, contributor, car, other) = await CostFixture(); PlanResponse plan;
        await using (var db = Context()) plan = await Evaluations(db).WriteAsync(owner, car.Id, null,
            EvaluationPlan() with { CycleMonths = 12 }, default);
        await using (var db = Context())
        {
            var missing = await Evaluations(db).EvaluateAsync(owner, car.Id, plan.Id, default);
            Assert.Equal("Unknown", missing.Status); Assert.Null(missing.LastOdoDate); Assert.True(missing.IsOdoStale);
            await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Evaluations(db).EvaluateAsync(contributor, car.Id, plan.Id, default));
        }
        await using (var db = Context())
        {
            db.OdometerReadings.Add(new OdometerReading { VehicleId = car.Id, AccountId = owner, CreatedByUserId = owner,
                Date = new(2026, 3, 1), Odo = 10500, UpdatedAtUtc = new EvaluationClock().UtcNow });
            await db.SaveChangesAsync();
            await db.VehicleMembers.Where(m => m.VehicleId == car.Id && m.UserId == contributor).ExecuteUpdateAsync(s => s.SetProperty(m => m.Role, VehicleMemberRole.Manager));
            await db.Plans.Where(p => p.Id == plan.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.IsPaused, true));
            await db.Vehicles.Where(v => v.Id == car.Id).ExecuteUpdateAsync(s => s.SetProperty(v => v.ArchivedAtUtc, DateTimeOffset.UtcNow));
        }
        await using (var db = Context())
        {
            var stale = await Evaluations(db).EvaluateAsync(contributor, car.Id, plan.Id, default);
            Assert.Equal("Unknown", stale.Status); Assert.True(stale.IsOdoStale); Assert.True(stale.IsPaused); Assert.True(stale.IsArchived);
            Assert.Equal(500, stale.RemainingKm); Assert.Contains("ODO_STALE", stale.ReasonCodes);
        }
        await using (var db = Context()) await db.VehicleMembers.Where(m => m.UserId == contributor).ExecuteUpdateAsync(s => s.SetProperty(m => m.RevokedAtUtc, DateTimeOffset.UtcNow));
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleNotFoundException>(() => Evaluations(db).EvaluateAsync(contributor, car.Id, plan.Id, default));
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleNotFoundException>(() => Evaluations(db).EvaluateAsync(owner, other.Id, plan.Id, default));
    }

    private sealed class EvaluationApiClock : IBusinessClock
    {
        public DateTimeOffset UtcNow { get; } = DateTimeOffset.UtcNow;
        public DateOnly Today => MaintenanceEvaluator.VietnamDate(UtcNow);
    }
    [Fact]
    public async Task MaintenanceEvaluationHttpReturnsReasonAndClockWithoutWriting()
    {
        var clock = new EvaluationApiClock(); var mail = new CapturedEmail(); using var baseHost = SecurityHost(mail);
        using var host = baseHost.WithWebHostBuilder(b => b.ConfigureServices(s => { s.RemoveAll<IBusinessClock>(); s.AddSingleton<IBusinessClock>(clock); }));
        using var client = await SecurityClient(host); var email = $"{Guid.NewGuid():N}@example.test"; const string password = "EvaluatePlan@123";
        var registered = await client.PostAsJsonAsync("/api/v1/auth/register", new { name = "Evaluation owner", email, password, phone = "" });
        Assert.Equal(HttpStatusCode.Created, registered.StatusCode); var owner = (await registered.Content.ReadFromJsonAsync<RegistrationResponse>())!.Id;
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/api/v1/auth/verify-email", new { email, token = mail.Token(email) })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/api/v1/auth/login", new { email, password })).StatusCode);
        Guid vehicleId, id;
        await using (var db = Context())
        {
            var model = TestVehicleModel(); db.VehicleModels.Add(model);
            var car = new Vehicle { AccountId = owner, CreatedByUserId = owner, VehicleModelId = model.Id, VehicleBrandId = model.VehicleBrandId,
                VehicleType = iCareX.Domain.Enums.VehicleType.Car, OdometerUnit = iCareX.Domain.Enums.OdometerUnit.Kilometres, FuelType = iCareX.Domain.Enums.FuelType.Gasoline, Odometer = 10000 };
            vehicleId = car.Id; db.Vehicles.Add(car); db.VehicleMembers.Add(new() { VehicleId = car.Id, UserId = owner, Role = VehicleMemberRole.Owner });
            await db.SaveChangesAsync();
            var service = new PlanService(db, new VehicleMembershipResolver(db, clock), clock);
            id = (await service.WriteAsync(owner, car.Id, null, EvaluationPlan() with { BaselineDate = clock.Today.AddDays(-1), ThresholdDays = 0 }, default)).Id;
            db.OdometerReadings.Add(new() { AccountId = owner, VehicleId = car.Id, CreatedByUserId = owner, Date = clock.Today, Odo = 11000, UpdatedAtUtc = clock.UtcNow });
            await db.SaveChangesAsync();
        }
        var url = $"/api/v1/vehicles/{vehicleId}/maintenance-plans/{id}/evaluation";
        var response = await client.GetAsync(url); Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var result = (await response.Content.ReadFromJsonAsync<PlanEvaluationResponse>())!;
        Assert.Equal("Due", result.Status); Assert.Equal("NotDue", result.TimeStatus); Assert.Equal("Due", result.DistanceStatus);
        Assert.Equal(clock.UtcNow, result.EvaluatedAtUtc); Assert.Equal(clock.Today, result.EvaluationDate);
        Assert.Equal(clock.Today, result.LastOdoDate); Assert.Equal(30, result.StaleOdoDays); Assert.NotEmpty(result.Reason);
        Assert.Contains("ODO_DUE", result.ReasonCodes); Assert.Equal(0, result.RemainingKm);
        Assert.Equal(await response.Content.ReadAsStringAsync(), await client.GetStringAsync(url));
        using var guest = host.CreateClient(); Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync(url)).StatusCode);
        await using var verify = Context(); Assert.Single(await verify.Plans.ToArrayAsync()); Assert.Empty(await verify.MaintenanceRecords.ToArrayAsync());
    }
}
