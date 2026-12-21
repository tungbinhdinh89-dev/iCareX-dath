using iCareX.Shared.Contracts.Maintenance;
namespace iCareX.Application.Features.Maintenance;

public interface IReminderService
{
    Task SweepAsync(CancellationToken ct);
    Task<IReadOnlyList<ReminderNotificationResponse>> InboxAsync(Guid actor, CancellationToken ct);
    Task ReadAsync(Guid actor, Guid id, CancellationToken ct);
    Task<ReminderPreferenceResponse> PreferenceAsync(Guid actor, Guid planId, CancellationToken ct);
    Task SetPreferenceAsync(Guid actor, Guid planId, ReminderPreferenceRequest request, CancellationToken ct);
    Task SubscribeAsync(Guid actor, Guid sessionId, PushSubscriptionRequest request, CancellationToken ct);
    Task UnsubscribeAsync(Guid actor, Guid sessionId, CancellationToken ct);
    Task<ReminderDeliveryStatusResponse> DeliveryStatusAsync(Guid actor, Guid sessionId, CancellationToken ct);
    Task<ReminderTestDeliveryResponse> SendTestEmailAsync(Guid actor, CancellationToken ct);
    Task<ReminderTestDeliveryResponse> SendTestPushAsync(Guid actor, Guid sessionId, CancellationToken ct);
}
