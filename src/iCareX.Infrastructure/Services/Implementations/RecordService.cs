using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using iCareX.Application.Abstractions;
using iCareX.Application.Features.Authorization.Contracts;
using iCareX.Application.Features.Records;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Authorization;
using iCareX.Domain.Common;
using iCareX.Domain.Entities;
using iCareX.Domain.Exceptions;
using iCareX.Infrastructure.Persistence;
using iCareX.Shared.Contracts.Records;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;

namespace iCareX.Infrastructure.Services.Implementations;

public sealed class RecordService(GarageDbContext db, IVehicleMembershipResolver memberships, IBusinessClock clock) : IRecordService
{
    public async Task<IReadOnlyList<FuelResponse>> FuelAsync(Guid actor, Guid vehicleId, CancellationToken ct)
    {
        await Require(actor, vehicleId, VehiclePermissions.FuelRead, null, ct);
        return (await db.FuelEntries.AsNoTracking().Where(x => x.VehicleId == vehicleId)
            .OrderByDescending(x => x.Date).ThenBy(x => x.Id).ToListAsync(ct)).Select(Fuel).ToArray();
    }

    public async Task<IReadOnlyList<ServiceResponse>> ServicesAsync(Guid actor, Guid vehicleId, CancellationToken ct)
    {
        await Require(actor, vehicleId, VehiclePermissions.MaintenanceRead, null, ct);
        return (await db.MaintenanceRecords.AsNoTracking().Include(x => x.Items).Where(x => x.VehicleId == vehicleId)
            .OrderByDescending(x => x.Date).ThenBy(x => x.Id).ToListAsync(ct)).Select(Service).ToArray();
    }

    public async Task<FuelResponse> WriteFuelAsync(Guid actor, Guid vehicleId, Guid? id, FuelWriteRequest request, CancellationToken ct)
    {
        await using var tx = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        var record = id is null ? null : await db.FuelEntries.SingleOrDefaultAsync(x => x.Id == id && x.VehicleId == vehicleId, ct)
            ?? throw new VehicleNotFoundException();
        var member = await Require(actor, vehicleId, id is null ? VehiclePermissions.FuelCreate : VehiclePermissions.FuelUpdate, record?.CreatedByUserId, ct);
        await LockKey(actor, request.RequestId, ct);
        var hash = Hash(new { vehicleId, id, operation = "fuel", request });
        var replay = await Replay<FuelResponse>(actor, request.RequestId, hash, ct);
        if (replay is not null) return replay;
        Version(record, request.Version);
        try { CostRecordRules.Fuel(request.Cost, request.Liters); }
        catch (RuleViolation e) { Invalid(e.Message); }
        record ??= new FuelEntry { AccountId = member.OwnerAccountId, VehicleId = vehicleId, CreatedByUserId = actor };
        var reading = await SourceReading(record.Id, true, ct);
        await ValidateReading(vehicleId, member.OwnerAccountId, reading?.Id, request.Date, request.Odo, request.Note, ct);
        record.Date = request.Date; record.Odo = request.Odo; record.Cost = request.Cost;
        record.Liters = request.Liters; record.Note = request.Note.Trim();
        if (id is null) db.FuelEntries.Add(record); else record.Version++;
        record.UpdatedAtUtc = clock.UtcNow;
        SyncReading(reading, record.Id, true, member.OwnerAccountId, vehicleId, actor, request.Date, request.Odo, record.Note);
        var result = Fuel(record);
        AddReplay(actor, request.RequestId, hash, result, id is null);
        Audit(actor, vehicleId, record.Id, id is null ? "fuel.created" : "fuel.updated");
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return result;
    }

    public async Task<ServiceResponse> WriteServiceAsync(Guid actor, Guid vehicleId, Guid? id, ServiceWriteRequest request, CancellationToken ct)
    {
        await using var tx = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        var record = id is null ? null : await db.MaintenanceRecords.Include(x => x.Items)
            .SingleOrDefaultAsync(x => x.Id == id && x.VehicleId == vehicleId, ct) ?? throw new VehicleNotFoundException();
        var member = await Require(actor, vehicleId, id is null ? VehiclePermissions.MaintenanceCreate : VehiclePermissions.MaintenanceUpdate, record?.CreatedByUserId, ct);
        await LockKey(actor, request.RequestId, ct);
        var hash = Hash(new { vehicleId, id, operation = "service", request });
        var replay = await Replay<ServiceResponse>(actor, request.RequestId, hash, ct);
        if (replay is not null) return replay;
        Version(record, request.Version);
        ValidateItems(request.Items);
        var affected = LinkedPlans(record).Concat(request.Items.Where(i => i.PlanId != null).Select(i => i.PlanId!.Value)).Distinct().ToArray();
        await ValidateLinks(vehicleId, id, request, ct);
        record ??= new MaintenanceRecord { AccountId = member.OwnerAccountId, VehicleId = vehicleId, CreatedByUserId = actor };
        var reading = await SourceReading(record.Id, false, ct);
        await ValidateReading(vehicleId, member.OwnerAccountId, reading?.Id, request.Date, request.Odo, request.Note, ct);
        if (id is not null) db.ServiceItems.RemoveRange(record.Items);
        record.Items = request.Items.Select(x => new ServiceItem
        {
            MaintenanceRecordId = record.Id, Type = x.Type, Title = x.Title.Trim(), Cost = x.Cost, PlanId = x.PlanId
        }).ToList();
        // Explicitly add replacements: their server-generated GUIDs must not be treated as existing rows.
        db.ServiceItems.AddRange(record.Items);
        record.PlanId = null;
        record.Title = record.Items[0].Title;
        record.Date = request.Date; record.Odo = request.Odo; record.Cost = record.Items.Sum(x => x.Cost);
        record.Note = request.Note.Trim(); record.UpdatedAtUtc = clock.UtcNow;
        if (id is null) db.MaintenanceRecords.Add(record); else record.Version++;
        SyncReading(reading, record.Id, false, member.OwnerAccountId, vehicleId, actor, request.Date, request.Odo, record.Note);
        var result = Service(record);
        AddReplay(actor, request.RequestId, hash, result, id is null);
        Audit(actor, vehicleId, record.Id, id is null ? "service.created" : "service.updated");
        await db.SaveChangesAsync(ct);
        if (affected.Length > 0)
        {
            await MaintenanceHistory.RecalculateAsync(db, vehicleId, affected, clock.UtcNow, ct);
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return result;
    }

    public async Task DeleteAsync(Guid actor, Guid vehicleId, Guid id, bool fuel, long version, CancellationToken ct)
    {
        await using var tx = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        // Resolve membership before exposing resource existence.
        await Require(actor, vehicleId, fuel ? VehiclePermissions.FuelRead : VehiclePermissions.MaintenanceRead, null, ct);
        AuditedEntity record;
        Guid[] affected = [];
        Guid creator;
        if (fuel)
        {
            var value = await db.FuelEntries.SingleOrDefaultAsync(x => x.Id == id && x.VehicleId == vehicleId, ct) ?? throw new VehicleNotFoundException();
            record = value; creator = value.CreatedByUserId;
        }
        else
        {
            var value = await db.MaintenanceRecords.Include(x => x.Items).SingleOrDefaultAsync(x => x.Id == id && x.VehicleId == vehicleId, ct) ?? throw new VehicleNotFoundException();
            record = value; creator = value.CreatedByUserId;
            affected = LinkedPlans(value).ToArray();
        }
        await Require(actor, vehicleId, fuel ? VehiclePermissions.FuelDelete : VehiclePermissions.MaintenanceDelete, creator, ct);
        Version(record, version);
        db.Remove(record); // FK cascade removes its source reading/items in the same transaction.
        Audit(actor, vehicleId, id, fuel ? "fuel.deleted" : "service.deleted");
        await db.SaveChangesAsync(ct);
        if (affected.Length > 0)
        {
            await MaintenanceHistory.RecalculateAsync(db, vehicleId, affected, clock.UtcNow, ct);
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
    }

    public async Task<byte[]?> ReadReceiptAsync(Guid actor, Guid vehicleId, Guid id, bool fuel, CancellationToken ct)
    {
        await Require(actor, vehicleId, fuel ? VehiclePermissions.FuelRead : VehiclePermissions.MaintenanceRead, null, ct);
        return await db.RecordReceipts.AsNoTracking()
            .Where(r => r.VehicleId == vehicleId && (fuel ? r.FuelEntryId == id : r.MaintenanceRecordId == id))
            .Select(r => r.ImageData)
            .SingleOrDefaultAsync(ct);
    }

    public async Task<ReceiptResponse> ReplaceReceiptAsync(Guid actor, Guid vehicleId, Guid id, bool fuel, long version, byte[]? data, string? contentType, CancellationToken ct)
    {
        var normalized = data is null ? null : NormalizeReceipt(data, contentType, ct);
        await using var tx = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        await Require(actor, vehicleId, fuel ? VehiclePermissions.FuelRead : VehiclePermissions.MaintenanceRead, null, ct);
        AuditedEntity record;
        Guid creator;
        FuelEntry? fuelRecord = null;
        MaintenanceRecord? serviceRecord = null;
        if (fuel)
        {
            fuelRecord = await db.FuelEntries.SingleOrDefaultAsync(x => x.Id == id && x.VehicleId == vehicleId, ct) ?? throw new VehicleNotFoundException();
            record = fuelRecord; creator = fuelRecord.CreatedByUserId;
        }
        else
        {
            serviceRecord = await db.MaintenanceRecords.SingleOrDefaultAsync(x => x.Id == id && x.VehicleId == vehicleId, ct) ?? throw new VehicleNotFoundException();
            record = serviceRecord; creator = serviceRecord.CreatedByUserId;
        }
        await Require(actor, vehicleId, fuel ? VehiclePermissions.FuelUpdate : VehiclePermissions.MaintenanceUpdate, creator, ct);
        Version(record, version);
        var existing = await db.RecordReceipts.SingleOrDefaultAsync(r => r.VehicleId == vehicleId && (fuel ? r.FuelEntryId == id : r.MaintenanceRecordId == id), ct);
        Guid? nextRevision = null;
        if (normalized is null)
        {
            if (existing is not null) db.RecordReceipts.Remove(existing);
        }
        else
        {
            if (existing is null)
            {
                existing = new RecordReceipt
                {
                    VehicleId = vehicleId,
                    FuelEntryId = fuel ? id : null,
                    MaintenanceRecordId = fuel ? null : id,
                };
                db.RecordReceipts.Add(existing);
            }
            existing.ImageData = normalized;
            existing.UploadedByUserId = actor;
            existing.UploadedAtUtc = clock.UtcNow;
            nextRevision = Guid.NewGuid();
        }
        if (fuelRecord is not null) fuelRecord.ReceiptRevision = nextRevision;
        if (serviceRecord is not null) serviceRecord.ReceiptRevision = nextRevision;
        record.Version++;
        record.UpdatedAtUtc = clock.UtcNow;
        Audit(actor, vehicleId, id, normalized is null
            ? (fuel ? "fuel.receipt.deleted" : "service.receipt.deleted")
            : (fuel ? "fuel.receipt.updated" : "service.receipt.updated"));
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(ReceiptUrl(vehicleId, id, fuel, nextRevision), record.Version);
    }

    private static byte[] NormalizeReceipt(byte[] data, string? contentType, CancellationToken ct)
    {
        if (data.Length is 0 or > IRecordService.MaximumReceiptUploadBytes)
            Invalid("Ảnh hóa đơn phải lớn hơn 0 và không vượt 5 MB.");
        if (contentType is not ("image/jpeg" or "image/png" or "image/webp"))
            Invalid("Chỉ nhận ảnh hóa đơn JPEG, PNG hoặc WebP.");
        ct.ThrowIfCancellationRequested();
        using var encoded = SKData.CreateCopy(data);
        using var codec = SKCodec.Create(encoded);
        if (codec is null) Invalid("File không phải ảnh được hỗ trợ.");
        var expected = codec!.EncodedFormat switch { SKEncodedImageFormat.Jpeg => "image/jpeg", SKEncodedImageFormat.Png => "image/png", SKEncodedImageFormat.Webp => "image/webp", _ => null };
        if (expected != contentType) Invalid("Nội dung ảnh không khớp định dạng đã gửi.");
        var info = codec.Info;
        if (info.Width <= 0 || info.Height <= 0 || info.Width > 8192 || info.Height > 8192 || (long)info.Width * info.Height > 16_000_000)
            Invalid("Ảnh tối đa 16 triệu điểm ảnh, mỗi chiều không quá 8192 px.");
        using var bitmap = new SKBitmap(new SKImageInfo(info.Width, info.Height, SKColorType.Rgba8888, SKAlphaType.Premul));
        if (codec.GetPixels(bitmap.Info, bitmap.GetPixels()) != SKCodecResult.Success)
            Invalid("Ảnh bị hỏng hoặc không thể đọc.");
        var swapped = codec.EncodedOrigin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;
        var orientedW = swapped ? info.Height : info.Width;
        var orientedH = swapped ? info.Width : info.Height;
        const int maxSide = 1600;
        var scale = Math.Min(1f, (float)maxSide / Math.Max(orientedW, orientedH));
        var outW = Math.Max(1, (int)Math.Round(orientedW * scale));
        var outH = Math.Max(1, (int)Math.Round(orientedH * scale));
        using var output = new SKBitmap(outW, outH);
        using (var canvas = new SKCanvas(output))
        {
            canvas.Clear(SKColors.White);
            canvas.Translate(outW / 2f, outH / 2f);
            switch (codec.EncodedOrigin)
            {
                case SKEncodedOrigin.TopRight: canvas.Scale(-1, 1); break;
                case SKEncodedOrigin.BottomRight: canvas.RotateDegrees(180); break;
                case SKEncodedOrigin.BottomLeft: canvas.Scale(1, -1); break;
                case SKEncodedOrigin.LeftTop: canvas.RotateDegrees(90); canvas.Scale(-1, 1); break;
                case SKEncodedOrigin.RightTop: canvas.RotateDegrees(90); break;
                case SKEncodedOrigin.RightBottom: canvas.RotateDegrees(90); canvas.Scale(1, -1); break;
                case SKEncodedOrigin.LeftBottom: canvas.RotateDegrees(270); break;
            }
            var drawW = swapped ? outH : outW;
            var drawH = swapped ? outW : outH;
            using var image = SKImage.FromBitmap(bitmap);
            canvas.DrawImage(image, new SKRect(0, 0, info.Width, info.Height), new SKRect(-drawW / 2f, -drawH / 2f, drawW / 2f, drawH / 2f), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        }
        using var normalized = SKImage.FromBitmap(output);
        using var jpeg = normalized.Encode(SKEncodedImageFormat.Jpeg, 85);
        ct.ThrowIfCancellationRequested();
        var bytes = jpeg.ToArray();
        if (bytes.Length is 0 or > 2_097_152) Invalid("Ảnh hóa đơn sau nén vượt quá giới hạn 2 MB.");
        return bytes;
    }

    private async Task<VehicleMembership> Require(Guid actor, Guid vehicleId, string permission, Guid? creator, CancellationToken ct)
    {
        var member = await memberships.ResolveAsync(actor, vehicleId, ct) ?? throw new VehicleNotFoundException();
        if (!VehiclePermissionRules.Allows(member.Role, permission, actor, creator, archived: member.IsArchived))
            throw new VehicleAccessDeniedException();
        return member;
    }

    private async Task ValidateReading(Guid vehicleId, Guid owner, Guid? readingId, DateOnly date, decimal odo, string? note, CancellationToken ct)
    {
        if (note is null || note.Length > 500 || decimal.Round(odo, 2) != odo) Invalid("ODO tối đa 2 số lẻ; ghi chú tối đa 500 ký tự.");
        var vehicle = await db.Vehicles.SingleAsync(x => x.Id == vehicleId, ct);
        var history = await db.OdometerReadings.AsNoTracking().Where(x => x.VehicleId == vehicleId).ToListAsync(ct);
        try
        {
            GarageRules.ValidateEntry(vehicle, new Entry { Id = readingId ?? Guid.NewGuid(), AccountId = owner, VehicleId = vehicleId,
                Kind = EntryKind.Odo, Title = "ODO nguồn", Date = date, Odo = odo, Note = note! },
                history.Select(x => new Entry { Id = x.Id, VehicleId = vehicleId, Date = x.Date, Odo = x.Odo }), clock.Today);
        }
        catch (RuleViolation e) { Invalid(e.Message); }
    }

    private Task<OdometerReading?> SourceReading(Guid id, bool fuel, CancellationToken ct) => db.OdometerReadings
        .SingleOrDefaultAsync(x => fuel ? x.FuelEntryId == id : x.MaintenanceRecordId == id, ct);

    private void SyncReading(OdometerReading? reading, Guid id, bool fuel, Guid owner, Guid vehicleId, Guid actor, DateOnly date, decimal odo, string note)
    {
        if (reading is null)
        {
            reading = new OdometerReading { AccountId = owner, VehicleId = vehicleId, CreatedByUserId = actor,
                FuelEntryId = fuel ? id : null, MaintenanceRecordId = fuel ? null : id };
            db.OdometerReadings.Add(reading);
        }
        else reading.Version++;
        reading.Date = date; reading.Odo = odo; reading.Note = note; reading.UpdatedAtUtc = clock.UtcNow;
    }

    // A transaction advisory lock serializes the same actor/key across different vehicles/resources.
    // Actor scope intentionally differs from the vehicle's legacy owner AccountId.
    private Task<int> LockKey(Guid actor, Guid key, CancellationToken ct)
    {
        if (key == Guid.Empty) Invalid("RequestId phải là UUID khác rỗng.");
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes($"{actor}:{key}"));
        var lockId = System.Buffers.Binary.BinaryPrimitives.ReadInt64BigEndian(bytes);
        return db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({lockId})", ct);
    }

    private async Task<T?> Replay<T>(Guid actor, Guid key, string hash, CancellationToken ct) where T : class
    {
        var existing = await db.IdempotencyRecords.AsNoTracking().SingleOrDefaultAsync(x => x.AccountId == actor && x.Key == key.ToString(), ct);
        if (existing is null) return null;
        if (existing.RequestHash != hash) throw new VehicleConflictException("RequestId đã được dùng cho nội dung khác.");
        return JsonSerializer.Deserialize<T>(existing.ResponseBody)!;
    }

    private void AddReplay<T>(Guid actor, Guid key, string hash, T response, bool create) => db.IdempotencyRecords.Add(new()
    {
        AccountId = actor, Key = key.ToString(), RequestHash = hash, ResponseStatus = create ? 201 : 200,
        ResponseBody = JsonSerializer.Serialize(response), CreatedAtUtc = clock.UtcNow, ExpiresAtUtc = clock.UtcNow.AddDays(7)
    });
    private void Audit(Guid actor, Guid vehicleId, Guid id, string action) => db.AuditLogs.Add(new()
    {
        ActorUserId = actor, VehicleId = vehicleId, EntityId = id, EntityType = "Record", Action = action, CreatedAtUtc = clock.UtcNow
    });
    private static string Hash<T>(T value) => Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(value)));
    private static void Version(AuditedEntity? record, long? version)
    {
        if (record is null ? version is not null : version is null || version < 0 || record.Version != version)
            throw new VehicleConflictException("Phiên bản đã thay đổi. Tải lại bản ghi trước khi sửa.");
    }
    private static void ValidateItems(IReadOnlyList<ServiceItemRequest>? items)
    {
        if (items is null || items.Count is < 1 or > 50) Invalid("Dịch vụ cần từ 1 đến 50 hạng mục.");
        foreach (var item in items!)
        {
            if (item is null) Invalid("Hạng mục không hợp lệ.");
        }
        try { CostRecordRules.Service(items!.Select(x => new ServiceItem { Type = x.Type, Title = x.Title, Cost = x.Cost, PlanId = x.PlanId }).ToArray()); }
        catch (RuleViolation e) { Invalid(e.Message); }
    }

    private static IEnumerable<Guid> LinkedPlans(MaintenanceRecord? record) => record is null ? [] :
        record.Items.Where(i => i.PlanId != null).Select(i => i.PlanId!.Value)
            .Concat(record.PlanId is { } legacy ? [legacy] : []).Distinct();

    private async Task ValidateLinks(Guid vehicleId, Guid? recordId, ServiceWriteRequest request, CancellationToken ct)
    {
        var links = request.Items.Where(i => i.PlanId != null).Select(i => i.PlanId!.Value).ToArray();
        if (links.Distinct().Count() != links.Length)
            Invalid("Mỗi kế hoạch chỉ được liên kết một hạng mục completion trong dịch vụ cùng ngày.");
        foreach (var planId in links)
        {
            // Generic validation avoids leaking a different vehicle's plan existence/configuration.
            var plan = await db.Plans.AsNoTracking().SingleOrDefaultAsync(p => p.Id == planId && p.VehicleId == vehicleId, ct);
            if (plan is null) Invalid("Kế hoạch liên kết không hợp lệ trong phương tiện này.");
            try { MaintenanceCompletionRules.Validate(plan, vehicleId, request.Date, request.Odo); }
            catch (RuleViolation ex) { Invalid(ex.Message); }
            if (await db.MaintenanceRecords.AnyAsync(r => r.VehicleId == vehicleId && r.Id != recordId && r.Date == request.Date &&
                ((r.PlanId == planId && (!r.Items.Any() || r.Items.Any(i => i.Type == "Maintenance"))) ||
                 r.Items.Any(i => i.Type == "Maintenance" && i.PlanId == planId)), ct))
                throw new VehicleConflictException("Kế hoạch đã có completion trong ngày này. Hãy sửa bản ghi hiện có.");
        }
    }
    [System.Diagnostics.CodeAnalysis.DoesNotReturn]
    private static void Invalid(string message) => throw new VehicleValidationException([message]);
    private static string? ReceiptUrl(Guid vehicleId, Guid id, bool fuel, Guid? revision) =>
        revision is { } rev ? $"/api/v1/vehicles/{vehicleId}/{(fuel ? "fuel-records" : "service-records")}/{id}/receipt?v={rev:N}" : null;
    private static FuelResponse Fuel(FuelEntry x) => new(x.Id, x.VehicleId, x.CreatedByUserId, x.Date, x.Odo, x.Cost, x.Liters, x.Note, x.Version, ReceiptUrl(x.VehicleId, x.Id, true, x.ReceiptRevision));
    private static ServiceResponse Service(MaintenanceRecord x) => new(x.Id, x.VehicleId, x.CreatedByUserId, x.Date, x.Odo, x.Cost, x.Note,
        x.Items.OrderBy(i => i.Id).Select(i => new ServiceItemRequest(i.Type, i.Title, i.Cost, i.PlanId)).ToArray(), x.Version, ReceiptUrl(x.VehicleId, x.Id, false, x.ReceiptRevision));
}
