using iCareX.Application.Features.Authorization.Contracts;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using iCareX.Application.Abstractions;
using iCareX.Application.Features.Maintenance;
using iCareX.Application.Features.Identity.Contracts;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Common;
using iCareX.Domain.Entities;
using iCareX.Domain.Enums;
using iCareX.Domain.Models;
using iCareX.Infrastructure.Persistence;
using iCareX.Shared.Contracts.Maintenance;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using WebPush;

namespace iCareX.Infrastructure.Services.Implementations;

public sealed class MaintenanceDeliveryOptions
{
    public bool Enabled { get; set; }
    public int PollSeconds { get; set; } = 60;
    public string PublicKey { get; set; } = "";
    public string PrivateKey { get; set; } = "";
    public string Subject { get; set; } = "";
}

public sealed class ReminderService(GarageDbContext db, IBusinessClock clock, IAccountEmailSender email,
    IOptions<AccountEmailOptions> emailOptions, IOptions<MaintenanceDeliveryOptions> options,
    ILogger<ReminderService> logger) : IReminderService
{
    private sealed record Snapshot(Guid PlanId, string Title, string Status, string Cycle, string Slot);
    private async Task<MaintenanceEvaluation> Evaluate(MaintenancePlan plan, Vehicle vehicle, CancellationToken ct)
    {
        var readings = await db.OdometerReadings.AsNoTracking().Where(r => r.VehicleId == vehicle.Id && r.Date <= clock.Today)
            .OrderByDescending(r => r.Date).ThenByDescending(r => r.Odo).ToListAsync(ct);
        var last = readings.FirstOrDefault();
        return MaintenanceEvaluator.Evaluate(plan, await MaintenanceHistory.LoadAsync(db, vehicle.Id, plan.Id, clock.Today, ct),
            new MaintenanceOdometer(readings.Select(r => r.Odo).Append(vehicle.Odometer).Max(), last?.Date, vehicle.OdometerUnit, last?.UpdatedAtUtc), clock.UtcNow, archived: vehicle.ArchivedAtUtc != null);
    }
    private static string Cycle(MaintenancePlan p, MaintenanceEvaluation e) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
        JsonSerializer.Serialize(new { p.Id, p.Mode, p.BaselineMeaning, p.BaselineDate, p.BaselineOdo, p.CycleMonths, p.CycleKm, p.ThresholdDays, p.ThresholdKm, e.CompletionId }))));
    private async Task<bool> Eligible(Guid actor, Guid vehicle, CancellationToken ct) =>
        await db.VehicleMembers.AnyAsync(m => m.VehicleId == vehicle && m.UserId == actor && m.RevokedAtUtc == null && (m.Role == VehicleMemberRole.Owner || m.Role == VehicleMemberRole.Manager), ct)
        && await db.Users.AnyAsync(u => u.Id == actor && u.EmailConfirmed && (!u.LockoutEnabled || u.LockoutEnd == null || u.LockoutEnd <= clock.UtcNow), ct);
    private async Task<bool> Enabled(Guid actor, CancellationToken ct) => !await db.Settings.AnyAsync(s => s.AccountId == actor && !s.Reminders, ct);
    private async Task<bool> HasExternalMailbox(Guid actor, CancellationToken ct) =>
        ReminderEmailRules.IsExternalMailbox(await db.Users.Where(u => u.Id == actor).Select(u => u.Email).SingleOrDefaultAsync(ct));
    private async Task<ReminderPreference?> Preference(Guid actor, Guid plan, CancellationToken ct) =>
        await db.ReminderPreferences.SingleOrDefaultAsync(p => p.UserId == actor && p.PlanId == plan, ct);

    public async Task SweepAsync(CancellationToken ct)
    {
        var plans = await db.Plans.AsNoTracking().Where(p => !p.IsPaused).Select(p => new { p.Id, p.VehicleId }).ToListAsync(ct);
        foreach (var target in plans)
        {
            ct.ThrowIfCancellationRequested(); db.ChangeTracker.Clear();
            try
            {
                await using var tx = await VehicleWriteLock.BeginAsync(db, target.VehicleId, ct);
                var plan = await db.Plans.AsNoTracking().SingleOrDefaultAsync(p => p.Id == target.Id, ct);
                var vehicle = await db.Vehicles.AsNoTracking().SingleAsync(v => v.Id == target.VehicleId, ct);
                if (plan is null || plan.IsPaused || vehicle.ArchivedAtUtc != null) continue;
                var evaluation = await Evaluate(plan, vehicle, ct);
                var slot = ReminderSchedule.Slot(evaluation.Status, clock.UtcNow);
                if (slot is null) continue;
                var cycle = Cycle(plan, evaluation);
                var users = await db.VehicleMembers.Where(m => m.VehicleId == vehicle.Id && m.RevokedAtUtc == null && (m.Role == VehicleMemberRole.Owner || m.Role == VehicleMemberRole.Manager)).Select(m => m.UserId).Distinct().ToListAsync(ct);
                foreach (var user in users)
                {
                    if (!await Eligible(user, vehicle.Id, ct) || !await Enabled(user, ct)) continue;
                    var preference = await Preference(user, plan.Id, ct);
                    if (preference?.SnoozedUntilUtc > clock.UtcNow) continue;
                    var recipientSlot = slot;
                    var baseKey = $"maintenance:{plan.Id}:{cycle}:{slot}";
                    if (evaluation.Status is MaintenanceStatus.Soon or MaintenanceStatus.Due &&
                        preference?.SnoozedUntilUtc is {} until && until <= clock.UtcNow &&
                        preference.SnoozeScope == $"{cycle}:{evaluation.Status}")
                    {
                        var original = await db.Notifications.Where(n => n.RecipientUserId == user && n.DeduplicationKey == baseKey).Select(n => (Guid?)n.Id).SingleOrDefaultAsync(ct);
                        // Pending first delivery is deferred, not duplicated. Explicit snooze may repeat an already delivered/inbox-only alert once.
                        if (original != null && !await db.ReminderDeliveries.AnyAsync(d => d.NotificationId == original && !d.Cancelled && d.SentAtUtc == null, ct))
                            recipientSlot = $"{slot}:snooze:{until.UtcTicks}";
                    }
                    var key = $"maintenance:{plan.Id}:{cycle}:{recipientSlot}";
                    if (await db.Notifications.AnyAsync(n => n.RecipientUserId == user && n.DeduplicationKey == key, ct)) continue;
                    var notification = new Notification { RecipientUserId = user, VehicleId = vehicle.Id, ReferenceType = "MaintenancePlan", ReferenceId = plan.Id,
                        DeduplicationKey = key, Snapshot = JsonSerializer.Serialize(new Snapshot(plan.Id, plan.Title, evaluation.Status.ToString(), cycle, recipientSlot)), CreatedAtUtc = clock.UtcNow, UpdatedAtUtc = clock.UtcNow };
                    db.Notifications.Add(notification);
                    if (preference?.EmailEnabled != false && await HasExternalMailbox(user, ct)) db.ReminderDeliveries.Add(new ReminderDelivery { NotificationId = notification.Id, NextAttemptAtUtc = clock.UtcNow });
                    var subscriptions = await db.PushSubscriptions.Where(s => s.UserId == user).ToListAsync(ct);
                    foreach (var subscription in subscriptions)
                        if (await ActiveSession(subscription, ct)) db.ReminderDeliveries.Add(new ReminderDelivery { NotificationId = notification.Id, Channel = "Push", SubscriptionId = subscription.Id, NextAttemptAtUtc = clock.UtcNow });
                }
                await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
            catch { logger.LogWarning("Reminder evaluation failed for plan {PlanId}; next sweep will retry", target.Id); }
        }
        var pending = await db.ReminderDeliveries.AsNoTracking().Where(d => !d.Cancelled && d.SentAtUtc == null && d.NextAttemptAtUtc <= clock.UtcNow).OrderBy(d => d.NextAttemptAtUtc).Select(d => d.Id).Take(100).ToListAsync(ct);
        foreach (var id in pending) { db.ChangeTracker.Clear(); await Dispatch(id, ct); }
    }
    private Task<bool> ActiveSession(WebPushSubscription s, CancellationToken ct) => db.Sessions.AnyAsync(x => x.Id == s.SessionId && x.AccountId == s.UserId && x.RevokedAtUtc == null && x.ExpiresAtUtc > clock.UtcNow, ct);
    private async Task Dispatch(Guid id, CancellationToken ct)
    {
        var target = await db.ReminderDeliveries.AsNoTracking().Where(d => d.Id == id).Join(db.Notifications, d => d.NotificationId, n => n.Id, (d,n) => n.VehicleId).SingleOrDefaultAsync(ct);
        if (target is null) return;
        try
        {
            await using var tx = await VehicleWriteLock.BeginAsync(db, target.Value, ct);
            var delivery = await db.ReminderDeliveries.SingleAsync(d => d.Id == id, ct);
            if (delivery.Cancelled || delivery.SentAtUtc != null || delivery.NextAttemptAtUtc > clock.UtcNow) return;
            var notification = await db.Notifications.SingleAsync(n => n.Id == delivery.NotificationId, ct);
            var snapshot = JsonSerializer.Deserialize<Snapshot>(notification.Snapshot)!;
            var plan = await db.Plans.AsNoTracking().SingleOrDefaultAsync(p => p.Id == snapshot.PlanId, ct);
            var vehicle = await db.Vehicles.AsNoTracking().SingleAsync(v => v.Id == target, ct);
            var preference = await Preference(notification.RecipientUserId, snapshot.PlanId, ct);
            var allowed = plan != null && !plan.IsPaused && vehicle.ArchivedAtUtc == null && await Eligible(notification.RecipientUserId, vehicle.Id, ct) && await Enabled(notification.RecipientUserId, ct);
            if (allowed)
            {
                var evaluation = await Evaluate(plan!, vehicle, ct);
                allowed = snapshot.Cycle == Cycle(plan!, evaluation) && snapshot.Status == evaluation.Status.ToString();
                if (allowed && evaluation.Status == MaintenanceStatus.Overdue)
                    allowed = snapshot.Slot == ReminderSchedule.Slot(evaluation.Status, clock.UtcNow);
            }
            if (!allowed || (delivery.Channel == "Email" && (preference?.EmailEnabled == false || !await HasExternalMailbox(notification.RecipientUserId, ct)))) delivery.Cancelled = true;
            else if (preference?.SnoozedUntilUtc > clock.UtcNow) delivery.NextAttemptAtUtc = preference.SnoozedUntilUtc.Value;
            else
            {
                try
                {
                    if (delivery.Channel == "Email")
                    {
                        var user = await db.Users.SingleAsync(u => u.Id == notification.RecipientUserId, ct);
                        var link = emailOptions.Value.Link("reminders", "");
                        var statusLabel = snapshot.Status == "Overdue" ? "Quá hạn" : snapshot.Status == "Due" ? "Đến hạn" : "Sắp đến hạn";
                        await email.SendAsync(user.Email!, "iCareX - Nhắc bảo dưỡng", $"{plan!.Title}: {statusLabel}. Mở ứng dụng để xem hạn và thông tin mới nhất: {link}", ct);
                    }
                    else
                    {
                        var sub = await db.PushSubscriptions.SingleOrDefaultAsync(s => s.Id == delivery.SubscriptionId, ct);
                        if (sub == null || !await ActiveSession(sub, ct)) delivery.Cancelled = true;
                        else
                        {
                            var config = options.Value;
                            using var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(10) };
                            using var client = new WebPushClient(http);
                            await client.SendNotificationAsync(new PushSubscription(sub.Endpoint, sub.P256dh, sub.Auth),
                                JsonSerializer.Serialize(new { title = "iCareX - Nhắc bảo dưỡng", body = "Có kế hoạch bảo dưỡng cần chú ý. Mở iCareX để xem.", url = "/reminders", tag = notification.Id.ToString() }),
                                new Dictionary<string, object> { ["vapidDetails"] = new VapidDetails(config.Subject, config.PublicKey, config.PrivateKey), ["TTL"] = 60 }, ct);
                        }
                    }
                    if (!delivery.Cancelled) delivery.SentAtUtc = clock.UtcNow;
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
                catch (WebPushException e) when (e.StatusCode is HttpStatusCode.Gone or HttpStatusCode.NotFound)
                {
                    delivery.Cancelled = true;
                    await db.PushSubscriptions.Where(s => s.Id == delivery.SubscriptionId).ExecuteDeleteAsync(ct);
                }
                catch
                {
                    delivery.Attempts++;
                    delivery.NextAttemptAtUtc = clock.UtcNow.AddMinutes(Math.Min(360, Math.Pow(2, Math.Min(9, delivery.Attempts))));
                    logger.LogWarning("Reminder delivery {DeliveryId} deferred (attempt {Attempt}); no transport secrets logged", id, delivery.Attempts);
                }
            }
            await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch { logger.LogWarning("Reminder delivery {DeliveryId} deferred; next sweep will retry", id); }
    }

    public async Task<IReadOnlyList<ReminderNotificationResponse>> InboxAsync(Guid actor, CancellationToken ct)
    {
        var vehicleIds = await db.VehicleMembers.Where(m => m.UserId == actor && m.RevokedAtUtc == null && (m.Role == VehicleMemberRole.Owner || m.Role == VehicleMemberRole.Manager)).Select(m => m.VehicleId).ToListAsync(ct);
        var rows = await db.Notifications.AsNoTracking().Where(n => n.RecipientUserId == actor && n.ReferenceType == "MaintenancePlan" && n.VehicleId != null && vehicleIds.Contains(n.VehicleId.Value))
            .OrderByDescending(n => n.CreatedAtUtc).ThenByDescending(n => n.Id).Take(100).ToListAsync(ct);
        return rows.Select(n => { var s = JsonSerializer.Deserialize<Snapshot>(n.Snapshot)!; return new ReminderNotificationResponse(n.Id, n.VehicleId!.Value, s.PlanId, s.Title, s.Status, n.CreatedAtUtc, n.ReadAtUtc); }).ToArray();
    }
    public async Task ReadAsync(Guid actor, Guid id, CancellationToken ct)
    {
        var n = await db.Notifications.SingleOrDefaultAsync(n => n.Id == id && n.RecipientUserId == actor && n.ReferenceType == "MaintenancePlan", ct) ?? throw new VehicleNotFoundException();
        if (n.VehicleId is null || !await Eligible(actor, n.VehicleId.Value, ct)) throw new VehicleNotFoundException();
        n.ReadAtUtc ??= clock.UtcNow; await db.SaveChangesAsync(ct);
    }
    private async Task<MaintenancePlan> RequirePlan(Guid actor, Guid id, CancellationToken ct)
    {
        var plan = await db.Plans.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, ct) ?? throw new VehicleNotFoundException();
        if (!await Eligible(actor, plan.VehicleId, ct)) throw new VehicleNotFoundException();
        return plan;
    }
    public async Task<ReminderPreferenceResponse> PreferenceAsync(Guid actor, Guid planId, CancellationToken ct)
    {
        await RequirePlan(actor, planId, ct); var p = await Preference(actor, planId, ct); return new(p?.SnoozedUntilUtc > clock.UtcNow ? p.SnoozedUntilUtc : null, p?.EmailEnabled ?? true);
    }
    public async Task SetPreferenceAsync(Guid actor, Guid planId, ReminderPreferenceRequest request, CancellationToken ct)
    {
        var target = await RequirePlan(actor, planId, ct);
        await using var tx = await VehicleWriteLock.BeginAsync(db, target.VehicleId, ct);
        await RequirePlan(actor, planId, ct);
        if (request.SnoozedUntilUtc is {} until && (until <= clock.UtcNow || until > clock.UtcNow.AddDays(90))) throw new VehicleValidationException(["Thời điểm nhắc lại phải trong tương lai, tối đa 90 ngày."]);
        var p = await Preference(actor, planId, ct);
        if (p == null) { p = new ReminderPreference { UserId = actor, PlanId = planId }; db.ReminderPreferences.Add(p); }
        var snoozeChanged = p.SnoozedUntilUtc != request.SnoozedUntilUtc;
        p.SnoozedUntilUtc = request.SnoozedUntilUtc; p.EmailEnabled = request.EmailEnabled;
        var vehicle = await db.Vehicles.AsNoTracking().SingleAsync(v => v.Id == target.VehicleId, ct);
        var evaluation = await Evaluate(target, vehicle, ct);
        p.SnoozeScope = request.SnoozedUntilUtc == null ? null : $"{Cycle(target, evaluation)}:{evaluation.Status}";
        if (snoozeChanged && request.SnoozedUntilUtc != null)
        {
            var oldSnoozes = db.Notifications.Where(n => n.RecipientUserId == actor && n.ReferenceId == planId && n.DeduplicationKey.Contains(":snooze:")).Select(n => n.Id);
            await db.ReminderDeliveries.Where(d => oldSnoozes.Contains(d.NotificationId) && d.SentAtUtc == null && !d.Cancelled)
                .ExecuteUpdateAsync(s => s.SetProperty(d => d.Cancelled, true), ct);
        }
        var notificationIds = db.Notifications.Where(n => n.RecipientUserId == actor && n.ReferenceId == planId && n.ReferenceType == "MaintenancePlan").Select(n => n.Id);
        await db.ReminderDeliveries.Where(d => notificationIds.Contains(d.NotificationId) && !d.Cancelled && d.SentAtUtc == null)
            .ExecuteUpdateAsync(s => s.SetProperty(d => d.NextAttemptAtUtc, request.SnoozedUntilUtc ?? clock.UtcNow), ct);
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
    }
    public async Task SubscribeAsync(Guid actor, Guid sessionId, PushSubscriptionRequest request, CancellationToken ct)
    {
        if (!Uri.TryCreate(request.Endpoint, UriKind.Absolute, out var uri) || uri.Scheme != "https" || uri.Port != 443 || uri.UserInfo.Length != 0 || uri.Fragment.Length != 0 || request.Endpoint.Length > 2048 ||
            !(uri.Host == "fcm.googleapis.com" || uri.Host == "updates.push.services.mozilla.com" || uri.Host.EndsWith(".notify.windows.com", StringComparison.OrdinalIgnoreCase) || uri.Host == "web.push.apple.com") || !Key(request.P256dh, 65) || !Key(request.Auth, 16))
            throw new VehicleValidationException(["Đăng ký Web Push không hợp lệ hoặc nhà cung cấp chưa được hỗ trợ."]);
        // Never reassign an endpoint to another account. Renew the binding when the same account signs in again.
        var existing = await db.PushSubscriptions.SingleOrDefaultAsync(s => s.Endpoint == request.Endpoint, ct);
        if (existing != null && existing.UserId != actor) throw new VehicleConflictException("Hãy tắt thông báo trình duyệt và bật lại cho phiên này.");
        var sub = existing ?? new WebPushSubscription { UserId = actor, SessionId = sessionId, Endpoint = request.Endpoint };
        sub.SessionId = sessionId;
        if (!await ActiveSession(sub, ct)) throw new VehicleAccessDeniedException();
        sub.P256dh = request.P256dh; sub.Auth = request.Auth;
        if (existing == null) db.PushSubscriptions.Add(sub);
        await db.SaveChangesAsync(ct);
    }
    private static bool Key(string value, int size)
    {
        try { return value.Length <= 128 && Convert.FromBase64String(value.Replace('-', '+').Replace('_', '/').PadRight((value.Length + 3) / 4 * 4, '=')).Length == size; } catch { return false; }
    }
    public Task UnsubscribeAsync(Guid actor, Guid sessionId, CancellationToken ct) => db.PushSubscriptions.Where(s => s.UserId == actor && s.SessionId == sessionId).ExecuteDeleteAsync(ct);

    public async Task<ReminderDeliveryStatusResponse> DeliveryStatusAsync(Guid actor, Guid sessionId, CancellationToken ct)
    {
        var config = options.Value;
        var smtpConfigured = false;
        try { email.EnsureConfigured(); smtpConfigured = true; } catch { smtpConfigured = false; }
        var webPushConfigured = !string.IsNullOrWhiteSpace(config.PublicKey)
            && !string.IsNullOrWhiteSpace(config.PrivateKey)
            && !string.IsNullOrWhiteSpace(config.Subject);
        var hasExternalEmail = await HasExternalMailbox(actor, ct);
        var remindersEnabled = await Enabled(actor, ct);
        var hasSub = await db.PushSubscriptions.AsNoTracking()
            .AnyAsync(s => s.UserId == actor && s.SessionId == sessionId, ct);
        var userNotificationIds = db.Notifications.AsNoTracking()
            .Where(n => n.RecipientUserId == actor && n.ReferenceType == "MaintenancePlan")
            .Select(n => n.Id);
        var pending = await db.ReminderDeliveries.AsNoTracking()
            .CountAsync(d => userNotificationIds.Contains(d.NotificationId) && !d.Cancelled && d.SentAtUtc == null, ct);
        var sent = await db.ReminderDeliveries.AsNoTracking()
            .CountAsync(d => userNotificationIds.Contains(d.NotificationId) && d.SentAtUtc != null, ct);
        return new ReminderDeliveryStatusResponse(
            config.Enabled,
            config.PollSeconds,
            smtpConfigured,
            webPushConfigured,
            hasExternalEmail,
            remindersEnabled,
            hasSub,
            pending,
            sent);
    }

    public async Task<ReminderTestDeliveryResponse> SendTestEmailAsync(Guid actor, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == actor && u.EmailConfirmed && (!u.LockoutEnabled || u.LockoutEnd == null || u.LockoutEnd <= clock.UtcNow))
            .Select(u => new { u.Email })
            .SingleOrDefaultAsync(ct) ?? throw new VehicleAccessDeniedException();
        if (!ReminderEmailRules.IsExternalMailbox(user.Email))
            throw new VehicleValidationException(["Email tài khoản thuộc tên miền demo/nội bộ nên hệ thống không gửi SMTP ra ngoài. Hãy dùng tài khoản có email thật."]);
        try { email.EnsureConfigured(); }
        catch (EmailDeliveryUnavailableException)
        {
            throw new VehicleValidationException(["Máy chủ chưa cấu hình SMTP. Hãy chạy scripts/configure-gmail.ps1 và khởi động lại API."]);
        }
        var link = emailOptions.Value.Link("reminders", "");
        await email.SendAsync(
            user.Email!,
            "iCareX - Kiểm tra gửi email nhắc bảo dưỡng",
            $"Đây là email kiểm tra từ iCareX. Kênh SMTP đã sẵn sàng gửi nhắc lịch bảo dưỡng. Mở danh sách nhắc bảo dưỡng: {link}",
            ct);
        return new("Email", true, "SMTP đã chấp nhận email kiểm tra. Hãy kiểm tra hộp thư của bạn.");
    }

    public async Task<ReminderTestDeliveryResponse> SendTestPushAsync(Guid actor, Guid sessionId, CancellationToken ct)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.PublicKey) || string.IsNullOrWhiteSpace(config.PrivateKey) || string.IsNullOrWhiteSpace(config.Subject))
            throw new VehicleValidationException(["Máy chủ chưa cấu hình khóa VAPID cho Web Push. Hãy chạy scripts/configure-delivery.ps1."]);
        var sub = await db.PushSubscriptions.SingleOrDefaultAsync(s => s.UserId == actor && s.SessionId == sessionId, ct);
        if (sub is null || !await ActiveSession(sub, ct))
            throw new VehicleValidationException(["Phiên trình duyệt hiện tại chưa bật thông báo Web Push. Hãy bật thông báo trong biểu tượng chuông trước."]);
        try
        {
            using var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(10) };
            using var client = new WebPushClient(http);
            await client.SendNotificationAsync(
                new PushSubscription(sub.Endpoint, sub.P256dh, sub.Auth),
                JsonSerializer.Serialize(new
                {
                    title = "iCareX - Kiểm tra Web Push",
                    body = "Thông báo đẩy trên trình duyệt đã hoạt động. Bấm để mở danh sách nhắc bảo dưỡng.",
                    url = "/reminders",
                    tag = $"icarex-test-{clock.UtcNow.ToUnixTimeSeconds()}",
                }),
                new Dictionary<string, object>
                {
                    ["vapidDetails"] = new VapidDetails(config.Subject, config.PublicKey, config.PrivateKey),
                    ["TTL"] = 60,
                },
                ct);
            return new("Push", true, "Nhà cung cấp Web Push đã chấp nhận thông báo kiểm tra.");
        }
        catch (WebPushException e) when (e.StatusCode is HttpStatusCode.Gone or HttpStatusCode.NotFound)
        {
            await db.PushSubscriptions.Where(s => s.Id == sub.Id).ExecuteDeleteAsync(ct);
            throw new VehicleValidationException(["Đăng ký Web Push của trình duyệt đã hết hạn và vừa được xóa. Hãy bật lại thông báo trình duyệt."]);
        }
        catch (WebPushException)
        {
            throw new VehicleValidationException(["Không thể gửi Web Push tới nhà cung cấp trình duyệt. Vui lòng thử lại sau."]);
        }
    }
}
