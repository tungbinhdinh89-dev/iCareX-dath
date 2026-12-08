using iCareX.Domain.Enums;
namespace iCareX.Domain.Common;

public static class ReminderSchedule
{
    public static string? Slot(MaintenanceStatus status, DateTimeOffset now)
    {
        var local = now.ToOffset(TimeSpan.FromHours(7));
        return status switch
        {
            MaintenanceStatus.Soon => "Soon",
            MaintenanceStatus.Due => "Due",
            MaintenanceStatus.Overdue when local.Hour >= 8 => $"Overdue:{local:yyyy-MM-dd}",
            _ => null
        };
    }
}
