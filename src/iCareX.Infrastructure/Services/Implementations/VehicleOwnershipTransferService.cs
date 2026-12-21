using System.Text.Json;
using iCareX.Application.Abstractions;
using iCareX.Application.Features.Authorization.Contracts;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Authorization;
using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;
using iCareX.Shared.Contracts.Vehicles;
using Microsoft.EntityFrameworkCore;

namespace iCareX.Infrastructure.Services.Implementations;

public sealed class VehicleOwnershipTransferService(
    GarageDbContext db,
    IVehicleAccessService access,
    IBusinessClock clock) : IVehicleOwnershipTransferService
{
    public async Task<IReadOnlyCollection<VehicleOwnershipTransferResponse>> ListByVehicleAsync(
        Guid actorId, Guid vehicleId, CancellationToken ct)
    {
        await access.RequireAsync(actorId, vehicleId, VehiclePermissions.MemberRead, ct);
        return await ProjectResponses(
            db.OwnershipTransfers.AsNoTracking()
                .Where(x => x.VehicleId == vehicleId)
                .OrderByDescending(x => x.CreatedAtUtc)
                .Take(20))
            .ToArrayAsync(ct);
    }

    public async Task<IReadOnlyCollection<VehicleOwnershipTransferResponse>> InboxAsync(
        Guid actorId, CancellationToken ct)
    {
        var now = clock.UtcNow;
        return await ProjectResponses(
            db.OwnershipTransfers.AsNoTracking()
                .Where(x => x.ToUserId == actorId
                    && x.Status == VehicleOwnershipTransferStatus.Pending
                    && x.ExpiresAtUtc > now)
                .OrderByDescending(x => x.CreatedAtUtc))
            .ToArrayAsync(ct);
    }

    public async Task<VehicleOwnershipTransferResponse> InitiateAsync(
        Guid actorId, Guid vehicleId, CreateOwnershipTransferRequest request, CancellationToken ct)
    {
        await using var transaction = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        await access.RequireAsync(actorId, vehicleId, VehiclePermissions.OwnershipTransfer, ct);

        if (request.ToUserId == Guid.Empty || request.ToUserId == actorId)
            throw new VehicleValidationException(["Vui lòng chọn thành viên khác để chuyển quyền sở hữu."]);

        var targetMember = await db.VehicleMembers.AsNoTracking()
            .SingleOrDefaultAsync(x => x.VehicleId == vehicleId && x.UserId == request.ToUserId && x.RevokedAtUtc == null, ct);
        if (targetMember is null || targetMember.Role == VehicleMemberRole.Owner)
            throw new VehicleValidationException(["Người nhận phải là thành viên đang hoạt động của phương tiện này."]);

        var now = clock.UtcNow;
        var targetActive = await db.Users.AsNoTracking()
            .AnyAsync(u => u.Id == request.ToUserId && u.EmailConfirmed
                && (!u.LockoutEnabled || u.LockoutEnd == null || u.LockoutEnd <= now), ct);
        if (!targetActive)
            throw new VehicleValidationException(["Tài khoản người nhận chưa sẵn sàng để nhận quyền sở hữu."]);

        var existingPending = await db.OwnershipTransfers
            .Where(x => x.VehicleId == vehicleId && x.Status == VehicleOwnershipTransferStatus.Pending)
            .ToListAsync(ct);
        foreach (var item in existingPending)
        {
            if (item.ExpiresAtUtc <= now)
            {
                item.Status = VehicleOwnershipTransferStatus.Expired;
                item.UpdatedAtUtc = now;
                item.Version++;
            }
            else
            {
                throw new VehicleConflictException("Phương tiện đang có yêu cầu chuyển quyền sở hữu chờ xác nhận.");
            }
        }

        var transfer = new VehicleOwnershipTransfer
        {
            VehicleId = vehicleId,
            FromUserId = actorId,
            ToUserId = request.ToUserId,
            Status = VehicleOwnershipTransferStatus.Pending,
            ExpiresAtUtc = now.AddDays(7),
            CreatedAtUtc = now,
            UpdatedAtUtc = now,
            Version = 0,
        };
        db.OwnershipTransfers.Add(transfer);
        Audit(actorId, transfer, "vehicle.ownership_transfer.initiated", null,
            new { fromUserId = transfer.FromUserId, toUserId = transfer.ToUserId, expiresAtUtc = transfer.ExpiresAtUtc });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        return await ProjectResponses(
            db.OwnershipTransfers.AsNoTracking().Where(x => x.Id == transfer.Id))
            .SingleAsync(ct);
    }

    public async Task CancelAsync(
        Guid actorId, Guid vehicleId, Guid transferId, long version, CancellationToken ct)
    {
        await using var transaction = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        await access.RequireAsync(actorId, vehicleId, VehiclePermissions.OwnershipTransfer, ct);

        var transfer = await db.OwnershipTransfers
            .SingleOrDefaultAsync(x => x.Id == transferId && x.VehicleId == vehicleId, ct)
            ?? throw new VehicleNotFoundException();
        if (transfer.Status != VehicleOwnershipTransferStatus.Pending)
            throw new VehicleConflictException("Yêu cầu chuyển quyền sở hữu này đã được xử lý.");
        if (transfer.Version != version || version < 0)
            throw new VehicleConflictException("Phiên bản yêu cầu đã thay đổi. Vui lòng tải lại.");

        var now = clock.UtcNow;
        transfer.Status = VehicleOwnershipTransferStatus.Cancelled;
        transfer.RespondedAtUtc = now;
        transfer.UpdatedAtUtc = now;
        transfer.Version++;
        Audit(actorId, transfer, "vehicle.ownership_transfer.cancelled",
            new { status = "Pending" }, new { status = "Cancelled" });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    public async Task RespondAsync(
        Guid actorId, Guid transferId, bool accept, long version, CancellationToken ct)
    {
        var vehicleId = await db.OwnershipTransfers.AsNoTracking()
            .Where(x => x.Id == transferId && x.ToUserId == actorId)
            .Select(x => (Guid?)x.VehicleId)
            .SingleOrDefaultAsync(ct)
            ?? throw new VehicleNotFoundException();

        await using var transaction = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        var transfer = await db.OwnershipTransfers
            .SingleOrDefaultAsync(x => x.Id == transferId && x.VehicleId == vehicleId && x.ToUserId == actorId, ct)
            ?? throw new VehicleNotFoundException();
        if (transfer.Status != VehicleOwnershipTransferStatus.Pending)
            throw new VehicleConflictException("Yêu cầu chuyển quyền sở hữu này đã được xử lý.");
        if (transfer.Version != version || version < 0)
            throw new VehicleConflictException("Phiên bản yêu cầu đã thay đổi. Vui lòng tải lại.");

        var now = clock.UtcNow;
        if (transfer.ExpiresAtUtc <= now)
        {
            transfer.Status = VehicleOwnershipTransferStatus.Expired;
            transfer.UpdatedAtUtc = now;
            transfer.Version++;
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            throw new VehicleConflictException("Yêu cầu chuyển quyền sở hữu đã hết hạn.");
        }

        if (!accept)
        {
            transfer.Status = VehicleOwnershipTransferStatus.Rejected;
            transfer.RespondedAtUtc = now;
            transfer.UpdatedAtUtc = now;
            transfer.Version++;
            Audit(actorId, transfer, "vehicle.ownership_transfer.rejected",
                new { status = "Pending" }, new { status = "Rejected" });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return;
        }

        var vehicle = await db.Vehicles.AsNoTracking()
            .SingleOrDefaultAsync(v => v.Id == vehicleId, ct)
            ?? throw new VehicleNotFoundException();
        if (vehicle.ArchivedAtUtc != null)
            throw new VehicleConflictException("Không thể chuyển quyền sở hữu phương tiện đã lưu trữ.");

        var recipientActive = await db.Users.AsNoTracking()
            .AnyAsync(u => u.Id == actorId && u.EmailConfirmed
                && (!u.LockoutEnabled || u.LockoutEnd == null || u.LockoutEnd <= now), ct);
        if (!recipientActive)
            throw new VehicleAccessDeniedException();

        var fromMember = await db.VehicleMembers
            .SingleOrDefaultAsync(m => m.VehicleId == vehicleId && m.UserId == transfer.FromUserId
                && m.RevokedAtUtc == null && m.Role == VehicleMemberRole.Owner, ct);
        var toMember = await db.VehicleMembers
            .SingleOrDefaultAsync(m => m.VehicleId == vehicleId && m.UserId == actorId
                && m.RevokedAtUtc == null && m.Role != VehicleMemberRole.Owner, ct);
        if (fromMember is null || toMember is null)
            throw new VehicleConflictException("Trạng thái thành viên đã thay đổi; không thể hoàn tất chuyển quyền sở hữu.");

        var previousToRole = toMember.Role;

        // Step 1: Demote previous Owner to Manager first to satisfy partial unique index ux_vehicle_members_owner.
        // The deferred constraint trigger ensure_exactly_one_active_vehicle_owner validates count(Owner) == 1 at COMMIT.
        fromMember.Role = VehicleMemberRole.Manager;
        fromMember.Version++;
        await db.SaveChangesAsync(ct);

        // Step 2: Promote recipient to Owner and mark transfer Accepted atomically in the same transaction.
        toMember.Role = VehicleMemberRole.Owner;
        toMember.Version++;
        transfer.Status = VehicleOwnershipTransferStatus.Accepted;
        transfer.RespondedAtUtc = now;
        transfer.UpdatedAtUtc = now;
        transfer.Version++;

        Audit(actorId, transfer, "vehicle.ownership_transfer.accepted",
            new { ownerUserId = fromMember.UserId, recipientUserId = toMember.UserId, recipientPreviousRole = previousToRole.ToString() },
            new { ownerUserId = toMember.UserId, previousOwnerNewRole = VehicleMemberRole.Manager.ToString() });

        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    private IQueryable<VehicleOwnershipTransferResponse> ProjectResponses(
        IQueryable<VehicleOwnershipTransfer> source) =>
        from t in source
        join v in db.Vehicles.AsNoTracking() on t.VehicleId equals v.Id
        join fromAcc in db.Accounts.AsNoTracking() on t.FromUserId equals fromAcc.Id
        join toAcc in db.Accounts.AsNoTracking() on t.ToUserId equals toAcc.Id
        select new VehicleOwnershipTransferResponse(
            t.Id,
            t.VehicleId,
            v.Name ?? (v.VehicleBrand!.Name + " " + v.VehicleModel!.Name),
            v.Plate,
            t.FromUserId,
            fromAcc.Name,
            t.ToUserId,
            toAcc.Name,
            t.Status.ToString(),
            t.ExpiresAtUtc,
            t.CreatedAtUtc,
            t.RespondedAtUtc,
            t.Version);

    private void Audit(Guid actor, VehicleOwnershipTransfer transfer, string action, object? oldValues, object? newValues) =>
        db.AuditLogs.Add(new AuditLog
        {
            ActorUserId = actor,
            VehicleId = transfer.VehicleId,
            Action = action,
            EntityType = nameof(VehicleOwnershipTransfer),
            EntityId = transfer.Id,
            CreatedAtUtc = clock.UtcNow,
            OldValues = oldValues is null ? null : JsonSerializer.Serialize(oldValues),
            NewValues = newValues is null ? null : JsonSerializer.Serialize(newValues),
        });
}
