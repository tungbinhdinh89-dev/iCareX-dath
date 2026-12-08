using System.Text.Json.Serialization;

namespace iCareX.Shared.Contracts.Maintenance;

public sealed record ReminderNotificationResponse(Guid Id, Guid VehicleId, Guid PlanId, string Title, string Status, DateTimeOffset CreatedAtUtc, DateTimeOffset? ReadAtUtc);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ReminderPreferenceRequest(DateTimeOffset? SnoozedUntilUtc, bool EmailEnabled);
public sealed record ReminderPreferenceResponse(DateTimeOffset? SnoozedUntilUtc, bool EmailEnabled);
public sealed record PushConfigurationResponse(string? PublicKey);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PushSubscriptionRequest(string Endpoint, string P256dh, string Auth);
