using System.Security.Claims;
using iCareX.Application.Features.Maintenance;
using iCareX.Infrastructure.Services.Implementations;
using iCareX.Shared.Contracts.Maintenance;
using iCareX.Web.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace iCareX.Web.Api.Controllers;

[ApiController, Authorize(Policy = "VerifiedAccount")]
[Route("api/v1/reminder-notifications")]
[ServiceFilter(typeof(VehicleCsrfFilter))]
public sealed class ReminderNotificationsController(IReminderService reminders, IOptions<MaintenanceDeliveryOptions> config) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    private Guid Session => Guid.Parse(User.FindFirstValue("sid")!);
    [HttpGet] public async Task<ActionResult<IReadOnlyList<ReminderNotificationResponse>>> Inbox(CancellationToken ct) => Ok(await reminders.InboxAsync(Actor, ct));
    [HttpPost("{id:guid}/read")] public async Task<IActionResult> Read(Guid id, CancellationToken ct) { await reminders.ReadAsync(Actor, id, ct); return NoContent(); }
    [HttpGet("plans/{planId:guid}/preference")] public async Task<ActionResult<ReminderPreferenceResponse>> Preference(Guid planId, CancellationToken ct) => Ok(await reminders.PreferenceAsync(Actor, planId, ct));
    [HttpPut("plans/{planId:guid}/preference")] public async Task<IActionResult> Preference(Guid planId, ReminderPreferenceRequest request, CancellationToken ct) { await reminders.SetPreferenceAsync(Actor, planId, request, ct); return NoContent(); }
    [HttpGet("push")] public ActionResult<PushConfigurationResponse> Push() => Ok(new PushConfigurationResponse(string.IsNullOrWhiteSpace(config.Value.PublicKey) ? null : config.Value.PublicKey));
    [HttpPut("push")] public async Task<IActionResult> Subscribe(PushSubscriptionRequest request, CancellationToken ct) { await reminders.SubscribeAsync(Actor, Session, request, ct); return NoContent(); }
    [HttpDelete("push")] public async Task<IActionResult> Unsubscribe(CancellationToken ct) { await reminders.UnsubscribeAsync(Actor, Session, ct); return NoContent(); }
}
