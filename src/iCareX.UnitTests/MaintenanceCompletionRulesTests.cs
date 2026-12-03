using iCareX.Domain.Common;
using iCareX.Domain.Entities;
using iCareX.Domain.Exceptions;
using Xunit;

namespace iCareX.UnitTests;

public sealed class MaintenanceCompletionRulesTests
{
    private static MaintenancePlan Plan(string mode = "Either") => new()
    {
        VehicleId = Guid.NewGuid(), Mode = mode, BaselineMeaning = "TrackingStart",
        BaselineDate = mode == "Distance" ? null : new(2026, 1, 1), BaselineOdo = mode == "Time" ? null : 10000
    };

    [Theory]
    [InlineData("Time")] [InlineData("Distance")] [InlineData("Either")]
    public void CompletionAllowsBaselineEqualityAndPausedPlans(string mode)
    {
        var p = Plan(mode); p.IsPaused = true;
        MaintenanceCompletionRules.Validate(p, p.VehicleId, new(2026, 1, 1), 10000);
    }

    [Fact]
    public void CompletionRejectsDifferentVehicleLegacyAndEachEarlierDimension()
    {
        var p = Plan();
        Assert.Throws<RuleViolation>(() => MaintenanceCompletionRules.Validate(p, Guid.NewGuid(), new(2026, 1, 1), 10000));
        Assert.Throws<RuleViolation>(() => MaintenanceCompletionRules.Validate(p, p.VehicleId, new(2025, 12, 31), 10000));
        Assert.Throws<RuleViolation>(() => MaintenanceCompletionRules.Validate(p, p.VehicleId, new(2026, 1, 2), 9999));
        p.Mode = null;
        Assert.Throws<RuleViolation>(() => MaintenanceCompletionRules.Validate(p, p.VehicleId, new(2026, 1, 2), 10000));
    }
}
