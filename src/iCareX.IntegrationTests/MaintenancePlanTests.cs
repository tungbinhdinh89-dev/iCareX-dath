using System.Net;
using System.Net.Http.Json;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Application.Features.Authorization.Contracts;
using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;
using iCareX.Infrastructure.Services.Implementations;
using iCareX.Shared.Contracts.Identity;
using iCareX.Shared.Contracts.Maintenance;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace iCareX.IntegrationTests;

public sealed partial class DatabaseTests
{
    private static PlanService Plans(GarageDbContext db) => new(db, new VehicleMembershipResolver(db, new CostClock()), new CostClock());
    private static PlanWriteRequest PlanRequest(string title = "Thay dầu") => new(title, "Either", "TrackingStart", new(2026, 11, 1), 10000, 6, 5000, 30, 500, null);

    [Fact]
    public async Task MaintenancePlanCrudPermissionsUniquenessAndNoFakeCosts()
    {
        var (owner, contributor, car, other) = await CostFixture();
        PlanResponse created;
        await using (var db = Context()) created = await Plans(db).WriteAsync(owner, car.Id, null, PlanRequest(), default);
        await using (var db = Context())
        {
            var time = await Plans(db).WriteAsync(owner, car.Id, null, PlanRequest("Theo thời gian") with
                { Mode = "Time", BaselineOdo = null, CycleKm = null, ThresholdKm = null }, default);
            Assert.Equal("Time", time.Mode); Assert.Null(time.BaselineOdo); Assert.Null(time.LegacyDueDate);
            var distance = await Plans(db).WriteAsync(owner, car.Id, null, PlanRequest("Theo quãng đường") with
                { Mode = "Distance", BaselineDate = null, CycleMonths = null, ThresholdDays = null }, default);
            Assert.Equal("Distance", distance.Mode); Assert.Null(distance.BaselineDate);
        }
        await using (var db = Context())
        {
            Assert.Empty(await db.MaintenanceRecords.ToArrayAsync()); Assert.Empty(await db.FuelEntries.ToArrayAsync());
            Assert.Empty(await db.OdometerReadings.ToArrayAsync());
            Assert.Equal(created, await Plans(db).GetAsync(owner, car.Id, created.Id, default));
            await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Plans(db).ListAsync(contributor, car.Id, default));
            await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Plans(db).WriteAsync(contributor, car.Id, null, PlanRequest("Denied"), default));
            await Assert.ThrowsAsync<VehicleNotFoundException>(() => Plans(db).GetAsync(owner, other.Id, created.Id, default));
            await Assert.ThrowsAsync<VehicleNotFoundException>(() => Plans(db).ListAsync(Guid.NewGuid(), car.Id, default));
        }
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleConflictException>(() => Plans(db).WriteAsync(owner, car.Id, null, PlanRequest("  THAY   DẦU  "), default));
        await using (var db = Context()) await Plans(db).WriteAsync(owner, other.Id, null, PlanRequest(), default);
        // Current membership, not cookie/global role, grants Manager operations.
        await using (var db = Context()) await db.VehicleMembers.Where(m => m.VehicleId == car.Id && m.UserId == contributor)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.Role, VehicleMemberRole.Manager));
        await using (var db = Context()) created = await Plans(db).WriteAsync(contributor, car.Id, created.Id, PlanRequest("Đổi tên") with { Version = created.Version }, default);
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleConflictException>(() => Plans(db).WriteAsync(owner, car.Id, created.Id, PlanRequest() with { Version = 0 }, default));
        await using (var db = Context()) created = await Plans(db).PauseAsync(contributor, car.Id, created.Id, true, created.Version, default);
        Assert.True(created.IsPaused);
        await using (var db = Context()) created = await Plans(db).PauseAsync(owner, car.Id, created.Id, false, created.Version, default);
        Assert.False(created.IsPaused);
        await using (var db = Context())
        {
            var count = await db.AuditLogs.CountAsync();
            await Assert.ThrowsAsync<VehicleValidationException>(() => Plans(db).WriteAsync(owner, car.Id, created.Id, PlanRequest("Invalid") with { Version = created.Version, ThresholdKm = 6000 }, default));
            Assert.Equal(count, await db.AuditLogs.CountAsync());
        }
        await using (var db = Context()) Assert.Equal("Đổi tên", (await Plans(db).GetAsync(owner, car.Id, created.Id, default)).Title);
        await using (var db = Context()) await Plans(db).DeleteAsync(contributor, car.Id, created.Id, created.Version, default);
        await using (var db = Context()) Assert.False(await db.Plans.AnyAsync(p => p.Id == created.Id));
    }

    [Fact]
    public async Task MaintenancePlanConcurrentNamesRollbackArchiveAndCompletionGuards()
    {
        var (owner, contributor, car, _) = await CostFixture();
        async Task<bool> Create()
        {
            await using var db = Context();
            try { await Plans(db).WriteAsync(owner, car.Id, null, PlanRequest(), default); return true; }
            catch (VehicleConflictException) { return false; }
        }
        var attempts = await Task.WhenAll(Create(), Create()); Assert.Single(attempts, x => x);
        await using (var db = new GarageDbContext(new DbContextOptionsBuilder<GarageDbContext>().UseNpgsql(postgres.GetConnectionString()).AddInterceptors(new CostSaveFailure()).Options))
            await Assert.ThrowsAsync<InvalidOperationException>(() => Plans(db).WriteAsync(owner, car.Id, null, PlanRequest("Rollback"), default));
        Guid id;
        await using (var db = Context())
        {
            Assert.False(await db.Plans.AnyAsync(p => p.Title == "Rollback"));
            id = (await db.Plans.SingleAsync()).Id;
            var record = new MaintenanceRecord { AccountId = owner, CreatedByUserId = owner, VehicleId = car.Id,
                Date = new(2026, 11, 2), Odo = 10000, Title = "Completion", Cost = 50000, PlanId = id };
            db.MaintenanceRecords.Add(record); await db.SaveChangesAsync();
        }
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleConflictException>(() => Plans(db).DeleteAsync(owner, car.Id, id, 0, default));
        await using (var db = Context())
        {
            var record = await db.MaintenanceRecords.SingleAsync(); record.PlanId = null;
            db.ServiceItems.Add(new ServiceItem { MaintenanceRecordId = record.Id, Type = "Maintenance", Title = "Linked item", Cost = 50000, PlanId = id });
            await db.SaveChangesAsync();
        }
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleConflictException>(() => Plans(db).DeleteAsync(owner, car.Id, id, 0, default));
        await using (var db = Context()) await db.Vehicles.Where(v => v.Id == car.Id).ExecuteUpdateAsync(s => s.SetProperty(v => v.ArchivedAtUtc, DateTimeOffset.UtcNow));
        await using (var db = Context())
        {
            Assert.Single(await Plans(db).ListAsync(owner, car.Id, default));
            await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Plans(db).WriteAsync(owner, car.Id, null, PlanRequest("Archived"), default));
            await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Plans(db).PauseAsync(owner, car.Id, id, true, 0, default));
        }
        await using (var db = Context()) await db.VehicleMembers.Where(m => m.UserId == contributor).ExecuteUpdateAsync(s => s.SetProperty(m => m.Role, VehicleMemberRole.Viewer));
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Plans(db).ListAsync(contributor, car.Id, default));
    }

    [Fact]
    public async Task MaintenancePlanAuthenticatedHttpCrudAndStrictContracts()
    {
        var mail = new CapturedEmail(); using var host = SecurityHost(mail); using var client = await SecurityClient(host);
        var email = $"{Guid.NewGuid():N}@example.test"; const string password = "MaintenanceTest@123";
        var registration = await client.PostAsJsonAsync("/api/v1/auth/register", new { name = "Plan owner", email, password, phone = "" });
        Assert.Equal(HttpStatusCode.Created, registration.StatusCode);
        var owner = (await registration.Content.ReadFromJsonAsync<RegistrationResponse>())!.Id;
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/api/v1/auth/verify-email", new { email, token = mail.Token(email) })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/api/v1/auth/login", new { email, password })).StatusCode);
        Guid vehicleId;
        await using (var db = Context())
        {
            var model = TestVehicleModel(); db.VehicleModels.Add(model);
            var car = new Vehicle { AccountId = owner, CreatedByUserId = owner, VehicleModelId = model.Id,
                VehicleBrandId = model.VehicleBrandId, VehicleType = iCareX.Domain.Enums.VehicleType.Car, FuelType = iCareX.Domain.Enums.FuelType.Gasoline, Odometer = 10000 };
            vehicleId = car.Id; db.Vehicles.Add(car); db.VehicleMembers.Add(new() { VehicleId = car.Id, UserId = owner, Role = VehicleMemberRole.Owner });
            await db.SaveChangesAsync();
        }
        var url = $"/api/v1/vehicles/{vehicleId}/maintenance-plans";
        var response = await client.PostAsJsonAsync(url, PlanRequest()); Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var plan = (await response.Content.ReadFromJsonAsync<PlanResponse>())!;
        Assert.Equal(plan, await client.GetFromJsonAsync<PlanResponse>(response.Headers.Location));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.DeleteAsync(url + $"/{plan.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(url + $"/{plan.Id}/pause", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(url + $"/{plan.Id}", new { title = "Injected", mode = "Time", baselineMeaning = "TrackingStart", baselineDate = "2026-11-01", cycleMonths = 1, thresholdDays = 0, version = 0, accountId = owner })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(url + $"/{plan.Id}", PlanRequest("Updated") with { Version = plan.Version })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync(url + $"/{plan.Id}", PlanRequest() with { Version = plan.Version })).StatusCode);
        var paused = await client.PostAsJsonAsync(url + $"/{plan.Id}/pause", new PlanVersionRequest(1)); Assert.Equal(HttpStatusCode.OK, paused.StatusCode);
        var resumed = await client.PostAsJsonAsync(url + $"/{plan.Id}/resume", new PlanVersionRequest(2)); Assert.Equal(HttpStatusCode.OK, resumed.StatusCode);
        using var guest = host.CreateClient(); Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync(url)).StatusCode);
        client.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
        Assert.Equal(HttpStatusCode.BadRequest, (await client.DeleteAsync(url + $"/{plan.Id}?version=3")).StatusCode);
        var csrf = (await client.GetFromJsonAsync<CsrfResponse>("/api/v1/auth/csrf"))!.Token; client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(url + $"/{plan.Id}?version=3")).StatusCode);
        Assert.Empty((await client.GetFromJsonAsync<PlanResponse[]>(url))!);
    }
}
