using iCareX.Domain.Common;
using iCareX.Domain.Enums;
using Xunit;
namespace iCareX.UnitTests;

public sealed class ReminderScheduleTests
{
    [Theory]
    [InlineData("2026-12-08T00:59:59Z", null)]
    [InlineData("2026-12-08T01:00:00Z", "Overdue:2026-12-08")]
    [InlineData("2026-12-08T16:59:59Z", "Overdue:2026-12-08")]
    [InlineData("2026-12-08T17:00:00Z", null)]
    [InlineData("2026-12-09T01:00:00Z", "Overdue:2026-12-09")]
    public void OverdueUsesEightAmVietnamAndOneDailySlot(string instant, string? expected) => Assert.Equal(expected, ReminderSchedule.Slot(MaintenanceStatus.Overdue, DateTimeOffset.Parse(instant)));
    [Theory]
    [InlineData(MaintenanceStatus.Soon, "Soon")]
    [InlineData(MaintenanceStatus.Due, "Due")]
    [InlineData(MaintenanceStatus.Unknown, null)]
    [InlineData(MaintenanceStatus.NotDue, null)]
    public void OnlyActionableStatesHaveSlots(MaintenanceStatus status, string? expected) => Assert.Equal(expected, ReminderSchedule.Slot(status, DateTimeOffset.Parse("2026-12-08T00:00:00Z")));
}
