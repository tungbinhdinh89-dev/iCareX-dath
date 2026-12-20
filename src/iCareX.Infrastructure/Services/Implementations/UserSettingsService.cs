using iCareX.Application.Features.Identity.Contracts;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;
using iCareX.Shared.Contracts.Identity;
using Microsoft.EntityFrameworkCore;

namespace iCareX.Infrastructure.Services.Implementations;

public sealed class UserSettingsService(GarageDbContext db, TimeProvider? time = null) : IUserSettingsService
{
    private readonly TimeProvider clock = time ?? TimeProvider.System;

    public async Task<UserSettingsResponse> GetAsync(Guid accountId, CancellationToken ct)
    {
        var settings = await db.Settings.AsNoTracking()
            .SingleOrDefaultAsync(x => x.AccountId == accountId, ct);
        if (settings is not null) return ToResponse(settings);

        settings = new UserSettings
        {
            AccountId = accountId,
            Reminders = true,
            StaleOdoDays = 30,
            ThresholdDays = 30,
            ThresholdKm = 500,
            CreatedAtUtc = clock.GetUtcNow(),
            UpdatedAtUtc = clock.GetUtcNow(),
            Version = 0,
        };
        db.Settings.Add(settings);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            db.Entry(settings).State = EntityState.Detached;
            var existing = await db.Settings.AsNoTracking()
                .SingleOrDefaultAsync(x => x.AccountId == accountId, ct);
            if (existing is not null) return ToResponse(existing);
            throw;
        }
        return ToResponse(settings);
    }

    public async Task<UserSettingsResponse> UpdateAsync(Guid accountId, UpdateUserSettingsRequest request, CancellationToken ct)
    {
        var errors = new List<string>();
        if (request.StaleOdoDays is < 1 or > 365)
            errors.Add("Ngưỡng ODO cũ phải từ 1 đến 365 ngày.");
        if (request.ThresholdDays is < 1 or > 365)
            errors.Add("Số ngày nhắc trước phải từ 1 đến 365 ngày.");
        if (request.ThresholdKm is < 1 or > 100000)
            errors.Add("Số km nhắc trước phải từ 1 đến 100.000 km.");
        if (errors.Count > 0)
            throw new VehicleValidationException(errors);

        var settings = await db.Settings.SingleOrDefaultAsync(x => x.AccountId == accountId, ct);
        var now = clock.GetUtcNow();
        if (settings is null)
        {
            if (request.Version != 0)
                throw new VehicleConflictException("Phiên bản cài đặt đã thay đổi. Vui lòng tải lại.");
            settings = new UserSettings
            {
                AccountId = accountId,
                Reminders = request.RemindersEnabled,
                StaleOdoDays = request.StaleOdoDays,
                ThresholdDays = request.ThresholdDays,
                ThresholdKm = request.ThresholdKm,
                CreatedAtUtc = now,
                UpdatedAtUtc = now,
                Version = 1,
            };
            db.Settings.Add(settings);
        }
        else
        {
            if (settings.Version != request.Version)
                throw new VehicleConflictException("Phiên bản cài đặt đã thay đổi. Vui lòng tải lại.");
            settings.Reminders = request.RemindersEnabled;
            settings.StaleOdoDays = request.StaleOdoDays;
            settings.ThresholdDays = request.ThresholdDays;
            settings.ThresholdKm = request.ThresholdKm;
            settings.UpdatedAtUtc = now;
            settings.Version++;
        }

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new VehicleConflictException("Phiên bản cài đặt đã thay đổi. Vui lòng tải lại.");
        }

        return ToResponse(settings);
    }

    private static UserSettingsResponse ToResponse(UserSettings s) =>
        new(s.Reminders, s.StaleOdoDays, s.ThresholdDays, s.ThresholdKm, s.Version);
}
