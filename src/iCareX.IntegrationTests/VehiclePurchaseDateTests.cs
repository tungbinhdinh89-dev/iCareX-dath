using Microsoft.EntityFrameworkCore;
using iCareX.Domain.Entities;
using iCareX.Domain.Enums;
using Xunit;
using iCareX.Infrastructure.Persistence;

namespace iCareX.IntegrationTests;

public sealed partial class DatabaseTests
{
    [Fact]
    public async Task PurchaseDateRoundTripsAndCanBeClearedWithoutLosingZeroPrice()
    {
        await using var db = Context();
        var owner = Guid.NewGuid();
        db.Users.Add(new ApplicationUser { Id = owner, UserName = owner.ToString() });
        db.Accounts.Add(new Account { Id = owner, Name = "Purchase date test" });
        var model = TestVehicleModel();
        db.VehicleModels.Add(model);
        var vehicle = new Vehicle
        {
            AccountId = owner, CreatedByUserId = owner, VehicleType = VehicleType.Car,
            VehicleBrandId = model.VehicleBrandId, VehicleModelId = model.Id,
            FuelType = FuelType.Gasoline, PurchaseDate = new DateOnly(2024, 2, 29), PurchasePrice = 0m
        };
        db.Vehicles.Add(vehicle);
        db.VehicleMembers.Add(new VehicleMember { VehicleId = vehicle.Id, UserId = owner, Role = VehicleMemberRole.Owner });
        await db.SaveChangesAsync();
        await using (var fresh = Context())
        {
            var saved = await fresh.Vehicles.SingleAsync(x => x.Id == vehicle.Id);
            Assert.Equal(new DateOnly(2024, 2, 29), saved.PurchaseDate);
            Assert.Equal(0m, saved.PurchasePrice);
            saved.PurchaseDate = null;
            await fresh.SaveChangesAsync();
        }
        await using var reloaded = Context();
        var cleared = await reloaded.Vehicles.SingleAsync(x => x.Id == vehicle.Id);
        Assert.Null(cleared.PurchaseDate);
        Assert.Equal(0m, cleared.PurchasePrice);
    }
}
