namespace iCareX.Domain.Entities;

public sealed class ReminderPreference
{
    public Guid UserId { get; set; }
    public Guid PlanId { get; set; }
    public DateTimeOffset? SnoozedUntilUtc { get; set; }
    public string? SnoozeScope { get; set; }
    public bool EmailEnabled { get; set; } = true;
}
