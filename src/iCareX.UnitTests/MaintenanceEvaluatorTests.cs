using System.Globalization;
using System.Text.Json;
using iCareX.Domain.Common;
using iCareX.Domain.Entities;
using iCareX.Domain.Enums;
using iCareX.Domain.Models;
using Xunit;

namespace iCareX.UnitTests;

public sealed class MaintenanceEvaluatorTests
{
    private static DateOnly? Date(string s) => s.Length == 0 ? null : DateOnly.ParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static decimal? Number(string s) => s.Length == 0 ? null : decimal.Parse(s, CultureInfo.InvariantCulture);
    private static int? Integer(string s) => s.Length == 0 ? null : int.Parse(s, CultureInfo.InvariantCulture);
    public static IEnumerable<object[]> Vectors() => File.ReadLines(Path.Combine(AppContext.BaseDirectory, "TestData", "maintenance-evaluation.csv"))
        .Skip(1).Where(s => s.Length > 0).Select(s => new object[] { s.Split(';')[0], s });
    [Theory]
    [MemberData(nameof(Vectors))]
    public void MatchesHandCalculatedVectors(string name, string line)
    {
        Assert.NotEmpty(name); var v = line.Split(';'); Assert.Equal(17, v.Length);
        var p = new MaintenancePlan { Mode = v[1], BaselineMeaning = "TrackingStart", BaselineDate = Date(v[2]), BaselineOdo = Number(v[3]),
            CycleMonths = Integer(v[4]), CycleKm = Number(v[5]), ThresholdDays = Integer(v[6]), ThresholdKm = Number(v[7]) };
        var result = MaintenanceEvaluator.Evaluate(p, [], new(Number(v[8]), Date(v[9])), DateTimeOffset.Parse(v[10], CultureInfo.InvariantCulture));
        Assert.Equal(v[11], result.Status.ToString()); Assert.Equal(Date(v[12]), result.DueDate); Assert.Equal(Number(v[13]), result.DueOdo);
        Assert.Equal(Integer(v[14]), result.RemainingDays); Assert.Equal(Number(v[15]), result.RemainingKm); Assert.Equal(bool.Parse(v[16]), result.IsOdoStale);
        Assert.NotEmpty(result.Reason);
    }
    private static MaintenancePlan Plan() => new() { Id = Guid.NewGuid(), VehicleId = Guid.NewGuid(), Mode = "Either", BaselineMeaning = "LastMaintenance",
        BaselineDate = new(2026, 1, 1), BaselineOdo = 10000, CycleMonths = 1, CycleKm = 1000, ThresholdDays = 5, ThresholdKm = 100 };
    private static readonly DateTimeOffset At = new(2026, 4, 29, 17, 0, 0, TimeSpan.Zero);
    [Theory]
    [InlineData("Overdue", "Due", "Overdue")]
    [InlineData("Due", "Overdue", "Overdue")]
    [InlineData("Soon", "Due", "Due")]
    [InlineData("Due", "Soon", "Due")]
    [InlineData("NotDue", "Soon", "Soon")]
    [InlineData("Soon", "NotDue", "Soon")]
    [InlineData("NotDue", "Unknown", "Unknown")]
    [InlineData("Unknown", "NotDue", "Unknown")]
    [InlineData("Unknown", "Soon", "Soon")]
    [InlineData("Unknown", "Overdue", "Overdue")]
    public void EitherSeverityTruthTable(string time, string distance, string expected)
    {
        var p = Plan();
        var today = time switch { "Overdue" => new DateOnly(2026, 2, 2), "Due" => new(2026, 2, 1), "Soon" => new(2026, 1, 31), _ => new(2026, 1, 10) };
        if (time == "Unknown") p.BaselineDate = null;
        decimal? value = distance switch { "Overdue" => 11001, "Due" => 11000, "Soon" => 10950, "NotDue" => 10000, _ => null };
        var at = new DateTimeOffset(today.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7));
        var result = MaintenanceEvaluator.Evaluate(p, [], new(value, today), at);
        Assert.Equal(time, result.TimeStatus.ToString()); Assert.Equal(distance, result.DistanceStatus.ToString());
        Assert.Equal(expected, result.Status.ToString());
    }
    [Fact]
    public void LatestValidCompletionIsByDateAndRecomputedAfterHistoryChanges()
    {
        var p = Plan(); var a = new MaintenanceCompletion(Guid.NewGuid(), p.Id, p.VehicleId, new(2026, 2, 1), 10500);
        var b = a with { Id = Guid.NewGuid(), Date = new(2026, 3, 31), Odo = 11000 };
        var marks = new[] { a, b, b with { Id = Guid.NewGuid(), Date = new(2026, 4, 1), IsMaintenance = false },
            b with { Id = Guid.NewGuid(), Date = new(2026, 4, 2), VehicleId = Guid.NewGuid() },
            b with { Id = Guid.NewGuid(), Date = new(2026, 4, 3), PlanId = Guid.NewGuid() },
            b with { Id = Guid.NewGuid(), Date = new(2026, 5, 1) }, b with { Id = Guid.NewGuid(), Date = new(2025, 12, 1) } };
        var odo = new MaintenanceOdometer(12000, new(2026, 4, 30));
        var result = MaintenanceEvaluator.Evaluate(p, marks.Reverse(), odo, At);
        Assert.Equal(b.Id, result.CompletionId); Assert.Equal(new DateOnly(2026, 4, 30), result.DueDate);
        Assert.Equal(12000, result.DueOdo); Assert.Equal(MaintenanceStatus.Due, result.Status);
        var removed = MaintenanceEvaluator.Evaluate(p, [a], odo, At);
        Assert.Equal(a.Id, removed.CompletionId); Assert.Equal(new DateOnly(2026, 3, 1), removed.DueDate);
        var baseline = MaintenanceEvaluator.Evaluate(p, [], odo, At); Assert.Null(baseline.CompletionId); Assert.Equal(new DateOnly(2026, 2, 1), baseline.DueDate);
    }
    [Fact]
    public void AmbiguousCompletionIsUnknownAndMissingCompletionOdoDoesNotFallBack()
    {
        var p = Plan(); var a = new MaintenanceCompletion(Guid.NewGuid(), p.Id, p.VehicleId, new(2026, 3, 30), null);
        var odo = new MaintenanceOdometer(10000, new(2026, 4, 30));
        var missing = MaintenanceEvaluator.Evaluate(p, [a], odo, At);
        Assert.Null(missing.AnchorOdo); Assert.Equal(MaintenanceStatus.Unknown, missing.DistanceStatus);
        Assert.Equal(MaintenanceStatus.Due, missing.Status);
        var duplicate = MaintenanceEvaluator.Evaluate(p, [a, a with { Id = Guid.NewGuid() }], odo, At);
        Assert.Equal(MaintenanceStatus.Unknown, duplicate.Status); Assert.Contains("AMBIGUOUS_COMPLETION", duplicate.ReasonCodes);
    }
    [Fact]
    public void EvaluationIsPureOffsetIndependentAndPauseArchiveAreSeparateFlags()
    {
        var p = Plan(); p.IsPaused = true;
        var odo = new MaintenanceOdometer(12000, new(2026, 4, 30)); var before = JsonSerializer.Serialize(p);
        var a = MaintenanceEvaluator.Evaluate(p, [], odo, At, archived: true);
        var b = MaintenanceEvaluator.Evaluate(p, [], odo, At.ToOffset(TimeSpan.FromHours(-10)), archived: true);
        Assert.Equal(JsonSerializer.Serialize(a), JsonSerializer.Serialize(b)); Assert.Equal(before, JsonSerializer.Serialize(p));
        Assert.Equal(MaintenanceStatus.Overdue, a.Status); Assert.True(a.IsPaused); Assert.True(a.IsArchived);
        Assert.Equal(new DateOnly(2026, 4, 30), a.EvaluationDate);
        Assert.Equal(new DateOnly(2026, 4, 29), MaintenanceEvaluator.VietnamDate(At.AddTicks(-1)));
    }
    [Fact]
    public void EditingOldReadingDoesNotFreshenItAndMilesAreConvertedToKm()
    {
        var p = Plan(); p.Mode = "Distance"; p.BaselineOdo = 100; p.CycleKm = 160.93m;
        var result = MaintenanceEvaluator.Evaluate(p, [], new(200, new(2026, 4, 30), OdometerUnit.Miles), At);
        Assert.Equal(-0.0044m, result.RemainingKm); Assert.Equal(MaintenanceStatus.Overdue, result.Status);
        p.BaselineOdo = 10000; p.CycleKm = 5000;
        result = MaintenanceEvaluator.Evaluate(p, [], new(10000, new(2026, 1, 1), UpdatedAtUtc: At), At);
        Assert.True(result.IsOdoStale); Assert.Equal(MaintenanceStatus.Unknown, result.Status);
        var hours = MaintenanceEvaluator.Evaluate(p, [], new(10000, new(2026, 4, 30), OdometerUnit.Hours), At);
        Assert.Equal(MaintenanceStatus.Unknown, hours.Status); Assert.Contains("ODO_UNIT_UNSUPPORTED", hours.ReasonCodes);
    }
    [Fact]
    public void StaleThresholdIsExplicitAndIndependentOfReminderThreshold()
    {
        var p = Plan(); p.Mode = "Distance"; p.CycleKm = 5000; p.ThresholdKm = 0;
        var odo = new MaintenanceOdometer(10000, new(2026, 4, 24));
        Assert.Equal(MaintenanceStatus.NotDue, MaintenanceEvaluator.Evaluate(p, [], odo, At, 30).Status);
        Assert.Equal(MaintenanceStatus.Unknown, MaintenanceEvaluator.Evaluate(p, [], odo, At, 5).Status);
    }
    [Fact]
    public void LegacyAndInvalidThresholdAreSafe()
    {
        var p = Plan(); p.Mode = null;
        var result = MaintenanceEvaluator.Evaluate(p, [], new(null, null), At);
        Assert.Equal(MaintenanceStatus.Unknown, result.Status); Assert.Contains("CONFIGURATION_REQUIRED", result.ReasonCodes);
        Assert.Throws<ArgumentOutOfRangeException>(() => MaintenanceEvaluator.Evaluate(p, [], new(null, null), At, 0));
        p = Plan(); p.Mode = "Time"; p.ThresholdDays = 32;
        result = MaintenanceEvaluator.Evaluate(p, [], new(null, null), At); Assert.Equal(MaintenanceStatus.Unknown, result.Status);
        Assert.Contains("TIME_THRESHOLD_INVALID", result.ReasonCodes);
    }
}
