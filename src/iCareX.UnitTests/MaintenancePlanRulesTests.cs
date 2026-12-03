using iCareX.Domain.Common;
using iCareX.Domain.Entities;
using iCareX.Domain.Exceptions;
using Xunit;

namespace iCareX.UnitTests;

public sealed class MaintenancePlanRulesTests
{
    private static readonly DateOnly Today = new(2026, 11, 5);
    private static MaintenancePlan Plan(string mode = "Either") => new()
    {
        Title = "Thay dầu", Mode = mode, BaselineMeaning = "TrackingStart",
        BaselineDate = mode == "Distance" ? null : new(2026, 10, 31),
        CycleMonths = mode == "Distance" ? null : 1, ThresholdDays = mode == "Distance" ? null : 30,
        BaselineOdo = mode == "Time" ? null : 10000, CycleKm = mode == "Time" ? null : 5000,
        ThresholdKm = mode == "Time" ? null : 500
    };
    private static void Validate(MaintenancePlan p) => MaintenancePlanRules.Validate(p, new Vehicle { Odometer = 10000 }, [], Today);
    [Theory]
    [InlineData("Time")]
    [InlineData("Distance")]
    [InlineData("Either")]
    public void ValidModesAndMonthEnd(string mode) => Validate(Plan(mode));
    [Fact]
    public void RejectsHiddenFieldsAndUnknownValues()
    {
        var time = Plan("Time"); time.ThresholdKm = 0; Assert.Throws<RuleViolation>(() => Validate(time));
        var distance = Plan("Distance"); distance.BaselineDate = Today; Assert.Throws<RuleViolation>(() => Validate(distance));
        Assert.Throws<RuleViolation>(() => Validate(Plan("other")));
        var meaning = Plan(); meaning.BaselineMeaning = "made-up"; Assert.Throws<RuleViolation>(() => Validate(meaning));
    }
    [Fact]
    public void RejectsInvalidBaselineCyclesAndThresholds()
    {
        var p = Plan(); p.BaselineDate = Today.AddDays(1); Assert.Throws<RuleViolation>(() => Validate(p));
        p = Plan(); p.BaselineOdo = 10001; Assert.Throws<RuleViolation>(() => Validate(p));
        p = Plan(); p.ThresholdDays = 31; Assert.Throws<RuleViolation>(() => Validate(p));
        p = Plan(); p.ThresholdKm = 5001; Assert.Throws<RuleViolation>(() => Validate(p));
        p = Plan(); p.CycleMonths = 0; Assert.Throws<RuleViolation>(() => Validate(p));
        p = Plan(); p.CycleKm = 0; Assert.Throws<RuleViolation>(() => Validate(p));
        p = Plan(); p.BaselineOdo = 9999.999m; Assert.Throws<RuleViolation>(() => Validate(p));
        p = Plan(); p.ThresholdDays = null; Assert.Throws<RuleViolation>(() => Validate(p));
    }
    [Fact]
    public void BaselineMustFitChronology()
    {
        var p = Plan(); p.BaselineOdo = 11000;
        OdometerReading[] history = [new() { Date = new(2026, 10, 30), Odo = 12000 }, new() { Date = new(2026, 11, 1), Odo = 13000 }];
        Assert.Throws<RuleViolation>(() => MaintenancePlanRules.Validate(p, new Vehicle { Odometer = 10000 }, history, Today));
        p.BaselineOdo = 12500;
        MaintenancePlanRules.Validate(p, new Vehicle { Odometer = 10000 }, history, Today);
    }
}
