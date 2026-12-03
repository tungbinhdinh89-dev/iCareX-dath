using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Application.Features.Authorization.Contracts;
using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;
using iCareX.Infrastructure.Services.Implementations;
using iCareX.Shared.Contracts.Maintenance;
using iCareX.Shared.Contracts.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Xunit;

namespace iCareX.IntegrationTests;

public sealed partial class DatabaseTests
{
    private static ServiceWriteRequest CompletionRequest(Guid? planId, int day = 3, decimal odo = 10200) =>
        new(Guid.NewGuid(), new(2026, 11, day), odo, "Completion source", [
            new("Repair", "Sửa xe", 100000, null), new("Maintenance", "Thay dầu", 150000, planId)
        ], null);

    private async Task<PlanResponse> CompletionPlan(Guid owner, Guid car, string title = "Completion plan")
    {
        await using var db = Context();
        return await Plans(db).WriteAsync(owner, car, null, PlanRequest(title), default);
    }

    private async Task AssertPeriod(Guid owner, Guid vehicle, Guid plan, DateOnly date, decimal odo, DateOnly? anchor)
    {
        // A different physical connection observes only committed source + period state.
        await using var db = Context();
        var evaluation = await Plans(db).EvaluateAsync(owner, vehicle, plan, default);
        Assert.Equal(date, evaluation.DueDate); Assert.Equal(odo, evaluation.DueOdo);
        Assert.Equal(anchor, evaluation.AnchorDate);
        var projection = await db.Plans.AsNoTracking().SingleAsync(p => p.Id == plan);
        Assert.Equal(date, projection.DueDate); Assert.Equal(odo, projection.DueOdo);
    }

    [Fact]
    public async Task CompletionSelectsBusinessDateAndRecomputesOldAndNewPlansOnEditRelinkDelete()
    {
        var (owner, _, car, _) = await CostFixture();
        var a = await CompletionPlan(owner, car.Id, "Plan A"); var b = await CompletionPlan(owner, car.Id, "Plan B");
        ServiceResponse latest, earlier;
        await using (var db = Context()) latest = await Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(a.Id), default);
        await AssertPeriod(owner, car.Id, a.Id, new(2027, 5, 3), 15200, new(2026, 11, 3));
        // Enter an earlier business date later in wall-clock time.
        await using (var db = Context()) earlier = await Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(a.Id, 2, 10100), default);
        await using (var db = Context()) earlier = await Records(db).WriteServiceAsync(owner, car.Id, earlier.Id,
            CompletionRequest(a.Id, 2, 10100) with { Version = earlier.Version, Note = "Sửa bản ghi cũ sau khi có completion mới" }, default);
        await AssertPeriod(owner, car.Id, a.Id, new(2027, 5, 3), 15200, new(2026, 11, 3));
        await using (var db = Context()) await Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(null, 4, 10300), default);
        await AssertPeriod(owner, car.Id, a.Id, new(2027, 5, 3), 15200, new(2026, 11, 3));
        await using (var db = Context()) latest = await Records(db).WriteServiceAsync(owner, car.Id, latest.Id,
            CompletionRequest(b.Id) with { Version = latest.Version }, default);
        await AssertPeriod(owner, car.Id, a.Id, new(2027, 5, 2), 15100, new(2026, 11, 2));
        await AssertPeriod(owner, car.Id, b.Id, new(2027, 5, 3), 15200, new(2026, 11, 3));
        await using (var db = Context()) latest = await Records(db).WriteServiceAsync(owner, car.Id, latest.Id,
            CompletionRequest(b.Id, 3, 10250) with { Version = latest.Version }, default);
        await AssertPeriod(owner, car.Id, b.Id, new(2027, 5, 3), 15250, new(2026, 11, 3));
        await using (var db = Context()) await Records(db).DeleteAsync(owner, car.Id, latest.Id, false, latest.Version, default);
        await AssertPeriod(owner, car.Id, b.Id, new(2027, 5, 1), 15000, new(2026, 11, 1));
        await using (var db = Context()) await Records(db).DeleteAsync(owner, car.Id, earlier.Id, false, earlier.Version, default);
        await AssertPeriod(owner, car.Id, a.Id, new(2027, 5, 1), 15000, new(2026, 11, 1));
        await using (var db = Context())
        {
            Assert.False(await db.ServiceItems.AnyAsync(i => i.MaintenanceRecordId == latest.Id));
            Assert.False(await db.OdometerReadings.AnyAsync(i => i.MaintenanceRecordId == latest.Id));
            Assert.Equal(250000, await db.MaintenanceRecords.Where(r => r.VehicleId == car.Id).SumAsync(r => r.Cost));
            Assert.Equal(10300, await db.OdometerReadings.Where(r => r.VehicleId == car.Id).MaxAsync(r => r.Odo));
        }
    }

    [Fact]
    public async Task CompletionRejectsCrossVehicleBaselineRepairDuplicateAndUnconfiguredLinksAtomically()
    {
        var (owner, _, car, other) = await CostFixture();
        var plan = await CompletionPlan(owner, car.Id); var cross = await CompletionPlan(owner, other.Id);
        // A later date baseline is independent of the vehicle's ODO baseline.
        await using (var db = Context()) plan = await Plans(db).WriteAsync(owner, car.Id, plan.Id,
            PlanRequest() with { BaselineDate = new(2026, 11, 2), Version = plan.Version }, default);
        Guid legacy;
        await using (var db = Context())
        {
            var p = new MaintenancePlan { VehicleId = car.Id, AccountId = owner, Title = "Legacy", NormalizedTitle = "LEGACY",
                DueDate = new(2026, 12, 1), DueOdo = 15000, IntervalKm = 5000, IntervalMonths = 6, IsPaused = true };
            db.Plans.Add(p); legacy = p.Id; await db.SaveChangesAsync();
        }
        var invalid = new[] {
            CompletionRequest(cross.Id), CompletionRequest(Guid.NewGuid()), CompletionRequest(legacy),
            CompletionRequest(plan.Id, 1, 10000), CompletionRequest(plan.Id) with { Items = [new("Repair", "Sai loại", 1, plan.Id)] },
            CompletionRequest(plan.Id) with { Items = [new("Maintenance", "Trùng một", 1, plan.Id), new("Maintenance", "Trùng hai", 1, plan.Id)] },
            CompletionRequest(plan.Id) with { Items = [new("Maintenance", "Hợp lệ", 1, plan.Id), new("Maintenance", "Sai tiền", -1, null)] }
        };
        foreach (var request in invalid)
        {
            await using var db = Context();
            await Assert.ThrowsAsync<VehicleValidationException>(() => Records(db).WriteServiceAsync(owner, car.Id, null, request, default));
        }
        await using (var db = Context())
        {
            Assert.False(await db.MaintenanceRecords.AnyAsync(r => r.VehicleId == car.Id));
            Assert.False(await db.OdometerReadings.AnyAsync(r => r.VehicleId == car.Id));
            Assert.False(await db.IdempotencyRecords.AnyAsync(r => r.AccountId == owner));
        }
        // Valid vehicle reading can still precede the plan's higher ODO baseline.
        await using (var db = Context()) await Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(null), default);
        await using (var db = Context()) plan = await Plans(db).WriteAsync(owner, car.Id, plan.Id,
            PlanRequest() with { BaselineDate = new(2026, 11, 2), BaselineOdo = 10100, Version = plan.Version }, default);
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleValidationException>(() => Records(db).WriteServiceAsync(owner, car.Id, null,
            CompletionRequest(plan.Id, 2, 10050), default));
        await using (var db = Context()) await Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(plan.Id, 2, 10100), default);
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleConflictException>(() => Records(db).WriteServiceAsync(owner, car.Id, null,
            CompletionRequest(plan.Id, 2, 10100), default));
    }

    [Fact]
    public async Task CompletionConcurrentRetryAndDifferentKeysCannotDuplicateSamePlanDay()
    {
        var (owner, _, car, _) = await CostFixture(); var plan = await CompletionPlan(owner, car.Id);
        var request = CompletionRequest(plan.Id);
        async Task<ServiceResponse> Send(ServiceWriteRequest value)
        {
            await using var db = Context(); return await Records(db).WriteServiceAsync(owner, car.Id, null, value, default);
        }
        var responses = await Task.WhenAll(Send(request), Send(request));
        Assert.Equal(responses[0].Id, responses[1].Id);
        var next = CompletionRequest(plan.Id, 4, 10300);
        async Task<bool> Compete(ServiceWriteRequest value)
        {
            try { await Send(value); return true; }
            catch (VehicleConflictException) { return false; }
        }
        var wins = await Task.WhenAll(Compete(next), Compete(next with { RequestId = Guid.NewGuid() }));
        Assert.Single(wins, x => x);
        await using (var db = Context())
        {
            Assert.Equal(2, await db.MaintenanceRecords.CountAsync(r => r.VehicleId == car.Id));
            Assert.Equal(2, await db.ServiceItems.CountAsync(i => i.PlanId == plan.Id));
            Assert.Equal(2, await db.OdometerReadings.CountAsync(r => r.VehicleId == car.Id));
            Assert.Equal(500000, await db.MaintenanceRecords.Where(r => r.VehicleId == car.Id).SumAsync(r => r.Cost));
            Assert.Equal(2, await db.IdempotencyRecords.CountAsync(r => r.AccountId == owner));
            Assert.Equal(2, (await db.Plans.SingleAsync(p => p.Id == plan.Id)).Version);
        }
        await AssertPeriod(owner, car.Id, plan.Id, new(2027, 5, 4), 15300, new(2026, 11, 4));
    }

    [Fact]
    public async Task CompletionDateMovePlanEditLatestDeleteAndUnlinkReturnToCorrectAnchor()
    {
        var (owner, _, car, _) = await CostFixture(); var plan = await CompletionPlan(owner, car.Id);
        ServiceResponse earlier, latest;
        await using (var db = Context()) earlier = await Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(plan.Id, 2, 10100), default);
        await using (var db = Context()) latest = await Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(plan.Id, 4, 10300), default);
        await using (var db = Context()) latest = await Records(db).WriteServiceAsync(owner, car.Id, latest.Id,
            CompletionRequest(plan.Id, 3, 10200) with { Version = latest.Version }, default);
        await AssertPeriod(owner, car.Id, plan.Id, new(2027, 5, 3), 15200, new(2026, 11, 3));
        await using (var db = Context())
        {
            var current = await Plans(db).GetAsync(owner, car.Id, plan.Id, default);
            await Plans(db).WriteAsync(owner, car.Id, plan.Id, PlanRequest() with { Version = current.Version, CycleKm = 6000 }, default);
        }
        await AssertPeriod(owner, car.Id, plan.Id, new(2027, 5, 3), 16200, new(2026, 11, 3));
        await using (var db = Context()) await Records(db).DeleteAsync(owner, car.Id, latest.Id, false, latest.Version, default);
        await AssertPeriod(owner, car.Id, plan.Id, new(2027, 5, 2), 16100, new(2026, 11, 2));
        await using (var db = Context()) await Records(db).WriteServiceAsync(owner, car.Id, earlier.Id,
            CompletionRequest(null, 2, 10100) with { Version = earlier.Version, Items = [new("Repair", "Chuyển sửa chữa", 250000, null)] }, default);
        await AssertPeriod(owner, car.Id, plan.Id, new(2027, 5, 1), 16000, new(2026, 11, 1));
    }

    [Fact]
    public async Task CompletionPreservesContributorAuthorshipManagerScopeAndArchiveReplayGuards()
    {
        var (owner, contributor, car, _) = await CostFixture(); var plan = await CompletionPlan(owner, car.Id);
        var request = CompletionRequest(plan.Id);
        ServiceResponse source;
        await using (var db = Context()) source = await Records(db).WriteServiceAsync(contributor, car.Id, null, request, default);
        Assert.Equal(contributor, source.CreatedByUserId);
        ServiceResponse other;
        await using (var db = Context()) other = await Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(null, 4, 10300), default);
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Records(db).WriteServiceAsync(contributor, car.Id, other.Id,
            CompletionRequest(null, 4, 10300) with { Version = other.Version }, default));
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Records(db).DeleteAsync(contributor, car.Id, other.Id, false, other.Version, default));
        await using (var db = Context()) await db.VehicleMembers.Where(m => m.VehicleId == car.Id && m.UserId == contributor)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.Role, VehicleMemberRole.Manager));
        await using (var db = Context()) other = await Records(db).WriteServiceAsync(contributor, car.Id, other.Id,
            CompletionRequest(null, 4, 10300) with { Version = other.Version }, default);
        Assert.Equal(owner, other.CreatedByUserId);
        await using (var db = Context())
        {
            Assert.Equal(owner, (await db.MaintenanceRecords.SingleAsync(r => r.Id == source.Id)).AccountId);
            await db.VehicleMembers.Where(m => m.VehicleId == car.Id && m.UserId == contributor)
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.Role, VehicleMemberRole.Viewer));
        }
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Records(db).WriteServiceAsync(contributor, car.Id, null, request, default));
        await using (var db = Context()) await db.VehicleMembers.Where(m => m.VehicleId == car.Id && m.UserId == contributor)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.RevokedAtUtc, DateTimeOffset.UtcNow));
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleNotFoundException>(() => Records(db).DeleteAsync(contributor, car.Id, source.Id, false, source.Version, default));
        await using (var db = Context()) await db.Vehicles.Where(v => v.Id == car.Id).ExecuteUpdateAsync(s => s.SetProperty(v => v.ArchivedAtUtc, DateTimeOffset.UtcNow));
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(plan.Id, 5, 10400), default));
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleAccessDeniedException>(() => Records(db).DeleteAsync(owner, car.Id, source.Id, false, source.Version, default));
    }

    [Fact]
    public async Task CompletionAndBaselineEditSerializeWithoutCommittingAnInvalidAnchor()
    {
        var (owner, _, car, _) = await CostFixture(); var plan = await CompletionPlan(owner, car.Id);
        async Task<bool> Source()
        {
            await using var db = Context();
            try { await Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(plan.Id), default); return true; }
            catch (VehicleValidationException) { return false; }
        }
        async Task<bool> Config()
        {
            await using var db = Context();
            try
            {
                await Plans(db).WriteAsync(owner, car.Id, plan.Id,
                    PlanRequest() with { BaselineDate = new(2026, 11, 4), Version = plan.Version }, default);
                return true;
            }
            catch (VehicleConflictException) { return false; }
        }
        var wins = await Task.WhenAll(Source(), Config());
        Assert.Single(wins, x => x);
        await using var fresh = Context();
        var savedPlan = await fresh.Plans.SingleAsync(p => p.Id == plan.Id);
        Assert.False(await fresh.MaintenanceRecords.AnyAsync(r => r.VehicleId == car.Id && r.Date < savedPlan.BaselineDate));
        Assert.Equal(1, savedPlan.Version);
    }

    [Fact]
    public async Task CompletionLegacyHeaderCanBeUnlinkedAndDoesNotCountTwiceWithTypedItem()
    {
        var (owner, _, car, _) = await CostFixture(); var plan = await CompletionPlan(owner, car.Id);
        MaintenanceRecord source;
        await using (var db = Context())
        {
            source = new MaintenanceRecord { AccountId = owner, VehicleId = car.Id, CreatedByUserId = owner,
                PlanId = plan.Id, Title = "Legacy completion", Date = new(2026, 11, 2), Odo = 10100, Cost = 250000 };
            source.Items.Add(new ServiceItem { MaintenanceRecordId = source.Id, Type = "Maintenance", Title = source.Title, Cost = source.Cost, PlanId = plan.Id });
            db.MaintenanceRecords.Add(source); await db.SaveChangesAsync();
        }
        await using (var db = Context()) await Assert.ThrowsAsync<VehicleConflictException>(() => Records(db).WriteServiceAsync(owner, car.Id, null, CompletionRequest(plan.Id, 2, 10100), default));
        await using (var db = Context()) await Records(db).WriteServiceAsync(owner, car.Id, source.Id,
            CompletionRequest(plan.Id, 2, 10100) with { Version = 0 }, default);
        await AssertPeriod(owner, car.Id, plan.Id, new(2027, 5, 2), 15100, new(2026, 11, 2));
        await using (var db = Context()) Assert.Null((await db.MaintenanceRecords.SingleAsync(r => r.Id == source.Id)).PlanId);
        await using (var db = Context()) await Records(db).DeleteAsync(owner, car.Id, source.Id, false, 1, default);
        await AssertPeriod(owner, car.Id, plan.Id, new(2027, 5, 1), 15000, new(2026, 11, 1));
    }

    private sealed class CompletionSecondSaveFailure : SaveChangesInterceptor
    {
        private int saves;
        public override ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result, CancellationToken cancellationToken = default)
        {
            if (++saves == 2) throw new InvalidOperationException("Injected after source AND period SQL, before commit.");
            return ValueTask.FromResult(result);
        }
    }
    private GarageDbContext CompletionFailingContext() => new(new DbContextOptionsBuilder<GarageDbContext>()
        .UseNpgsql(postgres.GetConnectionString()).AddInterceptors(new CompletionSecondSaveFailure()).Options);

    [Fact]
    public async Task CompletionRollbackRestoresSourceItemsReadingOldNewPeriodsReplayAndAudit()
    {
        var (owner, _, car, _) = await CostFixture();
        var a = await CompletionPlan(owner, car.Id, "Rollback A"); var b = await CompletionPlan(owner, car.Id, "Rollback B");
        var request = CompletionRequest(a.Id);
        await using (var db = CompletionFailingContext()) await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Records(db).WriteServiceAsync(owner, car.Id, null, request, default));
        await using (var db = Context())
        {
            Assert.False(await db.MaintenanceRecords.AnyAsync(r => r.VehicleId == car.Id));
            Assert.False(await db.OdometerReadings.AnyAsync(r => r.VehicleId == car.Id));
            Assert.False(await db.ServiceItems.AnyAsync(i => i.PlanId == a.Id));
            Assert.False(await db.IdempotencyRecords.AnyAsync(r => r.AccountId == owner));
            Assert.False(await db.AuditLogs.AnyAsync(r => r.VehicleId == car.Id && r.Action == "service.created"));
            Assert.Equal(0, (await db.Plans.SingleAsync(p => p.Id == a.Id)).Version);
        }
        ServiceResponse source;
        await using (var db = Context()) source = await Records(db).WriteServiceAsync(owner, car.Id, null, request, default);
        var relink = CompletionRequest(b.Id, 4, 10300) with { Version = source.Version };
        await using (var db = CompletionFailingContext()) await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Records(db).WriteServiceAsync(owner, car.Id, source.Id, relink, default));
        await AssertPeriod(owner, car.Id, a.Id, new(2027, 5, 3), 15200, new(2026, 11, 3));
        await AssertPeriod(owner, car.Id, b.Id, new(2027, 5, 1), 15000, new(2026, 11, 1));
        await using (var db = Context())
        {
            var saved = await db.MaintenanceRecords.Include(r => r.Items).SingleAsync(r => r.Id == source.Id);
            Assert.Equal(0, saved.Version); Assert.Equal(new DateOnly(2026, 11, 3), saved.Date);
            Assert.Equal(a.Id, saved.Items.Single(i => i.PlanId != null).PlanId);
            Assert.Equal(10200, (await db.OdometerReadings.SingleAsync(r => r.MaintenanceRecordId == source.Id)).Odo);
            Assert.False(await db.IdempotencyRecords.AnyAsync(r => r.Key == relink.RequestId.ToString()));
            Assert.False(await db.AuditLogs.AnyAsync(r => r.EntityId == source.Id && r.Action == "service.updated"));
            Assert.Equal(1, (await db.Plans.SingleAsync(p => p.Id == a.Id)).Version);
            Assert.Equal(0, (await db.Plans.SingleAsync(p => p.Id == b.Id)).Version);
        }
        await using (var db = CompletionFailingContext()) await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Records(db).DeleteAsync(owner, car.Id, source.Id, false, source.Version, default));
        await AssertPeriod(owner, car.Id, a.Id, new(2027, 5, 3), 15200, new(2026, 11, 3));
        await using (var db = Context()) Assert.True(await db.MaintenanceRecords.AnyAsync(r => r.Id == source.Id));
        // Retry the rolled-back update with the same key succeeds once.
        await using (var db = Context()) source = await Records(db).WriteServiceAsync(owner, car.Id, source.Id, relink, default);
        await using (var db = Context()) Assert.Equal(source.Id, (await Records(db).WriteServiceAsync(owner, car.Id, source.Id, relink, default)).Id);
        await AssertPeriod(owner, car.Id, a.Id, new(2027, 5, 1), 15000, new(2026, 11, 1));
        await AssertPeriod(owner, car.Id, b.Id, new(2027, 5, 4), 15300, new(2026, 11, 4));
    }
}
