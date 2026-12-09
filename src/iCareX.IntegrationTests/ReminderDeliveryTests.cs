using iCareX.Application.Abstractions;
using iCareX.Application.Features.Identity.Contracts;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;
using iCareX.Infrastructure.Services.Implementations;
using iCareX.Shared.Contracts.Maintenance;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;

namespace iCareX.IntegrationTests;

public sealed partial class DatabaseTests
{
    private sealed class ReminderClock : IBusinessClock
    {
        public DateTimeOffset UtcNow { get; set; } = DateTimeOffset.Parse("2026-12-08T01:00:00Z");
        public DateOnly Today => DateOnly.FromDateTime(UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
    }
    private sealed class ReminderEmail : IAccountEmailSender
    {
        public int Sent;
        public bool Fail;
        public System.Collections.Concurrent.ConcurrentBag<string> Recipients { get; } = new();
        public void EnsureConfigured() { }
        public Task SendAsync(string recipient, string subject, string text, CancellationToken ct)
        {
            if (Fail) throw new EmailDeliveryUnavailableException("test_failure");
            Recipients.Add(recipient);
            Interlocked.Increment(ref Sent); return Task.CompletedTask;
        }
    }
    private static ReminderService Reminders(GarageDbContext db, ReminderClock clock, ReminderEmail email, MaintenanceDeliveryOptions? config = null) => new(db, clock, email,
        Options.Create(new AccountEmailOptions { PublicBaseUrl = "http://localhost:8443" }), Options.Create(config ?? new MaintenanceDeliveryOptions()), NullLogger<ReminderService>.Instance);
    private async Task<(Guid Owner, Guid Contributor, Guid Plan, Guid Reading, Guid Vehicle)> ReminderFixture(ReminderClock clock)
    {
        var (owner, contributor, car, _) = await CostFixture();
        await using var db = Context();
        var user = await db.Users.SingleAsync(u => u.Id == owner); user.Email = "owner@customer-mail.com";
        var plan = new MaintenancePlan { AccountId = owner, VehicleId = car.Id, Title = "Thay dầu", Mode = "Distance", BaselineMeaning = "TrackingStart", BaselineOdo = 10000, CycleKm = 5000, ThresholdKm = 500, DueDate = DateOnly.MinValue, DueOdo = 15000, IntervalKm = 5000, IntervalMonths = 6 };
        var reading = new OdometerReading { AccountId = owner, VehicleId = car.Id, CreatedByUserId = owner, Date = clock.Today, Odo = 14500 };
        db.Plans.Add(plan); db.OdometerReadings.Add(reading); await db.SaveChangesAsync();
        return (owner, contributor, plan.Id, reading.Id, car.Id);
    }
    [Fact]
    public async Task ReservedMailboxChangeCancelsQueuedSmtpDelivery()
    {
        var clock = new ReminderClock(); var email = new ReminderEmail { Fail = true }; var f = await ReminderFixture(clock);
        await using (var db = Context()) await Reminders(db, clock, email).SweepAsync(default);
        await using (var db = Context())
        {
            Assert.Equal(1, (await db.ReminderDeliveries.SingleAsync()).Attempts);
            (await db.Users.SingleAsync(u => u.Id == f.Owner)).Email = "owner@demo.icarex.test";
            await db.SaveChangesAsync();
        }
        clock.UtcNow = clock.UtcNow.AddMinutes(3); email.Fail = false;
        await using (var db = Context()) await Reminders(db, clock, email).SweepAsync(default);
        Assert.Equal(0, email.Sent);
        await using (var db = Context()) Assert.True((await db.ReminderDeliveries.SingleAsync()).Cancelled);
    }

    [Fact]
    public async Task DueVehiclesNotifyTheirOwnAccountsWithoutGlobalRecipientSelection()
    {
        var clock = new ReminderClock(); var email = new ReminderEmail();
        var a = await ReminderFixture(clock); var b = await ReminderFixture(clock); var demo = await ReminderFixture(clock);
        await using (var db = Context())
        {
            (await db.Users.SingleAsync(u => u.Id == a.Owner)).Email = "owner-a@customer-mail.com";
            (await db.Users.SingleAsync(u => u.Id == b.Owner)).Email = "owner-b@customer-mail.com";
            (await db.Users.SingleAsync(u => u.Id == a.Contributor)).Email = "manager-b@customer-mail.com";
            (await db.Users.SingleAsync(u => u.Id == demo.Owner)).Email = "owner@demo.icarex.test";
            db.VehicleMembers.Add(new VehicleMember { VehicleId = b.Vehicle, UserId = a.Contributor, Role = VehicleMemberRole.Manager });
            (await db.Plans.SingleAsync(p => p.Id == b.Plan)).CycleKm = 10000;
            await db.SaveChangesAsync();
            await Reminders(db, clock, email).SweepAsync(default);
            Assert.Single(email.Recipients); Assert.Contains("owner-a@customer-mail.com", email.Recipients);
            Assert.Single(await Reminders(db, clock, email).InboxAsync(a.Owner, default));
            Assert.Empty(await Reminders(db, clock, email).InboxAsync(b.Owner, default));
            Assert.Single(await Reminders(db, clock, email).InboxAsync(demo.Owner, default));
            Assert.False(await db.ReminderDeliveries.Join(db.Notifications, d => d.NotificationId, n => n.Id, (d,n) => new {d.Channel,n.RecipientUserId}).AnyAsync(x => x.Channel == "Email" && x.RecipientUserId == demo.Owner));
        }
        await using (var db = Context()) { (await db.OdometerReadings.SingleAsync(r => r.Id == b.Reading)).Odo = 19500; await db.SaveChangesAsync(); await Reminders(db, clock, email).SweepAsync(default); }
        Assert.Equal(3, email.Sent);
        Assert.Contains("owner-b@customer-mail.com", email.Recipients); Assert.Contains("manager-b@customer-mail.com", email.Recipients);
        await using (var db = Context())
        {
            Assert.False(await db.Notifications.AnyAsync(n => n.ReferenceId == a.Plan && (n.RecipientUserId == b.Owner || n.RecipientUserId == a.Contributor)));
            Assert.False(await db.Notifications.AnyAsync(n => n.ReferenceId == b.Plan && n.RecipientUserId == a.Owner));
            (await db.VehicleMembers.SingleAsync(m => m.VehicleId == b.Vehicle && m.UserId == a.Contributor)).RevokedAtUtc = clock.UtcNow;
            (await db.OdometerReadings.SingleAsync(r => r.Id == b.Reading)).Odo = 20000; await db.SaveChangesAsync(); await Reminders(db, clock, email).SweepAsync(default);
        }
        Assert.Equal(4, email.Sent);
        Assert.Equal(2, email.Recipients.Count(r => r == "owner-b@customer-mail.com"));
        Assert.Equal(1, email.Recipients.Count(r => r == "manager-b@customer-mail.com"));
    }

    [Fact]
    public async Task ExplicitSnoozeRepeatsAlreadySentSoonOnceWithoutRepeatingNewStatus()
    {
        var clock = new ReminderClock(); var email = new ReminderEmail(); var f = await ReminderFixture(clock);
        async Task Sweep() { await using var db = Context(); await Reminders(db, clock, email).SweepAsync(default); }
        await Sweep(); Assert.Equal(1, email.Sent);
        await using (var db = Context()) await Reminders(db, clock, email).SetPreferenceAsync(f.Owner, f.Plan, new(clock.UtcNow.AddHours(1), true), default);
        await Sweep(); Assert.Equal(1, email.Sent);
        clock.UtcNow = clock.UtcNow.AddHours(1); await Sweep(); await Sweep(); Assert.Equal(2, email.Sent);
        await using (var db = Context())
        {
            var pref = await Reminders(db, clock, email).PreferenceAsync(f.Owner, f.Plan, default);
            Assert.Null(pref.SnoozedUntilUtc);
            await Reminders(db, clock, email).SetPreferenceAsync(f.Owner, f.Plan, new(pref.SnoozedUntilUtc, pref.EmailEnabled), default);
        }
        await using (var db = Context()) { var r = await db.OdometerReadings.SingleAsync(r => r.Id == f.Reading); r.Odo = 15000; await db.SaveChangesAsync(); }
        await Sweep(); await Sweep(); Assert.Equal(3, email.Sent);
    }

    [Fact]
    public async Task PushSubscriptionsRejectPrivateEndpointsAndStopAfterSessionRevocation()
    {
        var clock = new ReminderClock(); var email = new ReminderEmail(); var f = await ReminderFixture(clock);
        var session = new AuthSession { AccountId = f.Owner, ExpiresAtUtc = clock.UtcNow.AddDays(1) };
        var otherSession = new AuthSession { AccountId = f.Contributor, ExpiresAtUtc = clock.UtcNow.AddDays(1) };
        string Key(int length) => Convert.ToBase64String(new byte[length]).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var request = new PushSubscriptionRequest("https://fcm.googleapis.com/example", Key(65), Key(16));
        await using (var db = Context())
        {
            db.Sessions.AddRange(session, otherSession); await db.SaveChangesAsync();
            var service = Reminders(db, clock, email);
            await Assert.ThrowsAsync<VehicleValidationException>(() => service.SubscribeAsync(f.Owner, session.Id, request with { Endpoint = "https://127.0.0.1/internal" }, default));
            // Generate the inbox before push registration, so no transport is invoked by this test.
            await service.SweepAsync(default);
            await service.SubscribeAsync(f.Owner, session.Id, request, default);
            await Assert.ThrowsAsync<VehicleConflictException>(() => service.SubscribeAsync(f.Contributor, otherSession.Id, request, default));
            var subscription = await db.PushSubscriptions.SingleAsync();
            db.ReminderDeliveries.Add(new ReminderDelivery { Channel = "Push", NotificationId = (await db.Notifications.SingleAsync()).Id, SubscriptionId = subscription.Id, NextAttemptAtUtc = clock.UtcNow });
            (await db.Sessions.SingleAsync(s => s.Id == session.Id)).RevokedAtUtc = clock.UtcNow;
            await db.SaveChangesAsync();
        }
        await using (var db = Context()) await Reminders(db, clock, email).SweepAsync(default);
        await using (var db = Context()) Assert.True((await db.ReminderDeliveries.SingleAsync(d => d.Channel == "Push")).Cancelled);
        Assert.Equal(1, email.Sent);
    }

    [Fact]
    public async Task CompletionCancelsPriorCycleAndRevocationStopsManagerDelivery()
    {
        var clock = new ReminderClock(); var email = new ReminderEmail { Fail = true };
        var f = await ReminderFixture(clock);
        await using (var db = Context())
        {
            var member = await db.VehicleMembers.SingleAsync(m => m.VehicleId == f.Vehicle && m.UserId == f.Contributor);
            member.Role = VehicleMemberRole.Manager;
            (await db.Users.SingleAsync(u => u.Id == f.Contributor)).Email = "manager@customer-mail.com";
            await db.SaveChangesAsync();
            await Reminders(db, clock, email).SweepAsync(default);
        }
        await using (var db = Context())
        {
            Assert.Equal(2, await db.ReminderDeliveries.CountAsync());
            var member = await db.VehicleMembers.SingleAsync(m => m.VehicleId == f.Vehicle && m.UserId == f.Contributor);
            member.RevokedAtUtc = clock.UtcNow;
            var record = new MaintenanceRecord { AccountId = f.Owner, VehicleId = f.Vehicle, CreatedByUserId = f.Owner, Date = clock.Today, Odo = 14500, Title = "Thay dầu", Cost = 100000 };
            record.Items.Add(new ServiceItem { MaintenanceRecordId = record.Id, Type = "Maintenance", Title = "Thay dầu", Cost = 100000, PlanId = f.Plan });
            db.MaintenanceRecords.Add(record); await db.SaveChangesAsync();
        }
        clock.UtcNow = clock.UtcNow.AddMinutes(3); email.Fail = false;
        await using (var db = Context()) await Reminders(db, clock, email).SweepAsync(default);
        Assert.Equal(0, email.Sent);
        await using (var db = Context()) Assert.Equal(2, await db.ReminderDeliveries.CountAsync(d => d.Cancelled));
    }

    [Fact]
    public async Task ReminderTransitionsSnoozeReadDailySlotsAndConcurrentWorkersAreDeduplicated()
    {
        var clock = new ReminderClock(); var email = new ReminderEmail();
        var f = await ReminderFixture(clock);
        async Task Sweep() { await using var db = Context(); await Reminders(db, clock, email).SweepAsync(default); }
        await Task.WhenAll(Sweep(), Sweep()); Assert.Equal(1, email.Sent);
        Guid notification;
        await using (var db = Context())
        {
            notification = (await Reminders(db, clock, email).InboxAsync(f.Owner, default)).Single().Id;
            Assert.Empty(await Reminders(db, clock, email).InboxAsync(f.Contributor, default));
            await Assert.ThrowsAsync<VehicleNotFoundException>(() => Reminders(db, clock, email).ReadAsync(f.Contributor, notification, default));
            await Reminders(db, clock, email).ReadAsync(f.Owner, notification, default);
            Assert.Empty(await db.MaintenanceRecords.ToListAsync());
            var r = await db.OdometerReadings.SingleAsync(r => r.Id == f.Reading); r.Odo = 15000; await db.SaveChangesAsync();
            await Reminders(db, clock, email).SetPreferenceAsync(f.Owner, f.Plan, new(clock.UtcNow.AddHours(2), true), default);
        }
        await Sweep(); Assert.Equal(1, email.Sent);
        clock.UtcNow = clock.UtcNow.AddHours(2); await Sweep(); Assert.Equal(2, email.Sent);
        await using (var db = Context()) { var r = await db.OdometerReadings.SingleAsync(r => r.Id == f.Reading); r.Odo = 15001; await db.SaveChangesAsync(); }
        await Sweep(); await Sweep(); Assert.Equal(3, email.Sent);
        clock.UtcNow = DateTimeOffset.Parse("2026-12-09T00:59:59Z"); await Sweep(); Assert.Equal(3, email.Sent);
        clock.UtcNow = clock.UtcNow.AddSeconds(1); await Sweep(); Assert.Equal(4, email.Sent);
        await using (var db = Context())
        {
            var p = await db.Plans.SingleAsync(p => p.Id == f.Plan); p.IsPaused = true; await db.SaveChangesAsync();
        }
        clock.UtcNow = clock.UtcNow.AddDays(1); await Sweep(); Assert.Equal(4, email.Sent);
    }
    [Fact]
    public async Task ReminderRetryRechecksPauseAndCompletionCycleBeforeSending()
    {
        var clock = new ReminderClock(); var email = new ReminderEmail { Fail = true };
        var f = await ReminderFixture(clock);
        await using (var db = Context()) await Reminders(db, clock, email).SweepAsync(default);
        await using (var db = Context())
        {
            Assert.Equal(1, (await db.ReminderDeliveries.SingleAsync()).Attempts);
            var p = await db.Plans.SingleAsync(p => p.Id == f.Plan); p.IsPaused = true; await db.SaveChangesAsync();
        }
        clock.UtcNow = clock.UtcNow.AddMinutes(3); email.Fail = false;
        await using (var db = Context()) await Reminders(db, clock, email).SweepAsync(default);
        Assert.Equal(0, email.Sent);
        await using (var db = Context()) Assert.True((await db.ReminderDeliveries.SingleAsync()).Cancelled);
    }
}
