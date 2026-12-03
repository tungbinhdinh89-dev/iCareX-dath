using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;
using iCareX.Infrastructure.Services.Implementations;
using iCareX.Application.Features.Vehicles.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Testcontainers.PostgreSql;
using Xunit;

namespace iCareX.IntegrationTests;

public sealed class MaintenancePlanMigrationTests : IAsyncLifetime
{
    private readonly PostgreSqlContainer postgres = new PostgreSqlBuilder("postgres:18-alpine").Build();
    private readonly Guid planId = Guid.NewGuid();
    private readonly Guid vehicleId = Guid.NewGuid();
    private readonly Guid owner = Guid.NewGuid();
    private GarageDbContext Context() => new(new DbContextOptionsBuilder<GarageDbContext>().UseNpgsql(postgres.GetConnectionString()).Options);
    public async Task InitializeAsync()
    {
        await postgres.StartAsync(); await using var db = Context();
        await db.GetService<IMigrator>().MigrateAsync("20261120031330_AddTransactionalCostRecords");
        db.Users.Add(new ApplicationUser { Id = owner, UserName = owner.ToString(), EmailConfirmed = true });
        db.Accounts.Add(new Account { Id = owner, Name = "Legacy owner" });
        var brand = new VehicleBrand { Name = "Migration brand", VehicleType = iCareX.Domain.Enums.VehicleType.Car };
        var model = new VehicleModel { VehicleBrand = brand, VehicleBrandId = brand.Id, Name = "Migration model" };
        db.VehicleModels.Add(model);
        db.Vehicles.Add(new Vehicle { Id = vehicleId, AccountId = owner, CreatedByUserId = owner, VehicleModelId = model.Id,
            VehicleBrandId = brand.Id, VehicleType = brand.VehicleType, FuelType = iCareX.Domain.Enums.FuelType.Gasoline });
        db.VehicleMembers.Add(new() { VehicleId = vehicleId, UserId = owner, Role = VehicleMemberRole.Owner });
        await db.SaveChangesAsync();
        await Insert(planId, "  Thay   dầu  ");
        await using var history = Context();
        history.MaintenanceRecords.Add(new MaintenanceRecord { AccountId = owner, VehicleId = vehicleId, CreatedByUserId = owner,
            PlanId = planId, Title = "Legacy completion", Date = new(2026, 11, 1), Odo = 10000, Cost = 50000 });
        await history.SaveChangesAsync();
    }
    private async Task Insert(Guid id, string title)
    {
        await using var db = Context();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO maintenance_plans ("Id","AccountId","VehicleId","Title","DueDate","DueOdo","IntervalMonths","IntervalKm","CreatedAtUtc","UpdatedAtUtc","Version")
            VALUES ({id},{owner},{vehicleId},{title},'2026-12-31',15000,6,5000,now(),now(),7)
            """);
    }
    public Task DisposeAsync() => postgres.DisposeAsync().AsTask();
    [Fact]
    public async Task MaintenancePlanUpgradePreservesLegacyDeadlineAndRequiresExplicitBaseline()
    {
        await using var db = Context(); await db.Database.MigrateAsync();
        var plan = await db.Plans.SingleAsync(p => p.Id == planId);
        Assert.Equal(new DateOnly(2026, 12, 31), plan.DueDate); Assert.Equal(15000, plan.DueOdo);
        Assert.Equal(7, plan.Version); Assert.Equal("THAY DẦU", plan.NormalizedTitle);
        Assert.Null(plan.Mode); Assert.Null(plan.BaselineMeaning); Assert.Null(plan.BaselineDate); Assert.True(plan.IsPaused);
        var completion = await db.MaintenanceRecords.SingleAsync(); Assert.Equal(planId, completion.PlanId); Assert.Equal(50000, completion.Cost);
        Assert.Empty(await db.ServiceItems.ToArrayAsync()); Assert.Empty(await db.OdometerReadings.ToArrayAsync());
        var clock = new BusinessClock();
        var service = new PlanService(db, new VehicleMembershipResolver(db, clock), clock);
        Assert.True((await service.GetAsync(owner, vehicleId, planId, default)).LegacyNeedsConfiguration);
        await Assert.ThrowsAsync<VehicleConflictException>(() => service.PauseAsync(owner, vehicleId, planId, false, 7, default));
        db.Plans.Add(new MaintenancePlan { AccountId = owner, VehicleId = vehicleId, Title = "THAY DẦU", DueDate = plan.DueDate, DueOdo = 1, IntervalMonths = 1, IntervalKm = 1 });
        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }
    [Fact]
    public async Task MaintenancePlanUpgradeStopsOnDuplicateNamesWithoutPartialSchema()
    {
        await Insert(Guid.NewGuid(), "THAY DẦU"); await using var db = Context();
        var error = await Assert.ThrowsAsync<PostgresException>(() => db.Database.MigrateAsync());
        Assert.Contains("owner reconciliation", error.MessageText);
        Assert.DoesNotContain("20261203025623_AddMaintenancePlanConfiguration", await db.Database.GetAppliedMigrationsAsync());
        Assert.Equal(0, await db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name='maintenance_plans' AND column_name='Mode'").SingleAsync());
        Assert.Equal(2, await db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM maintenance_plans").SingleAsync());
    }
}
