namespace iCareX.Domain.Entities;

public sealed class ReminderDelivery
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid NotificationId { get; set; }
    public string Channel { get; set; } = "Email";
    public Guid? SubscriptionId { get; set; }
    public int Attempts { get; set; }
    public DateTimeOffset NextAttemptAtUtc { get; set; }
    public DateTimeOffset? SentAtUtc { get; set; }
    public bool Cancelled { get; set; }
}
