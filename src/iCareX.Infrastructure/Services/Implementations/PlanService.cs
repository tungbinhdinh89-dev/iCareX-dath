using iCareX.Application.Abstractions;
using iCareX.Application.Features.Authorization.Contracts;
using iCareX.Application.Features.Maintenance;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Authorization;
using iCareX.Domain.Common;
using iCareX.Domain.Entities;
using iCareX.Domain.Exceptions;
using iCareX.Infrastructure.Persistence;
using iCareX.Shared.Contracts.Maintenance;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using iCareX.Domain.Models;

namespace iCareX.Infrastructure.Services.Implementations;

public sealed class PlanService(GarageDbContext db, IVehicleMembershipResolver memberships, IBusinessClock clock) : IPlanService
{
    public async Task<PlanEvaluationResponse> EvaluateAsync(Guid actor, Guid vehicleId, Guid id, CancellationToken ct)
    {
        // One read snapshot: do not mix a plan revision with readings/completions from another commit.
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var member = await Require(actor, vehicleId, VehiclePermissions.PlanRead, ct);
        var plan = await db.Plans.AsNoTracking().SingleOrDefaultAsync(p => p.VehicleId == vehicleId && p.Id == id, ct)
            ?? throw new VehicleNotFoundException();
        var evaluatedAt = clock.UtcNow;
        var today = MaintenanceEvaluator.VietnamDate(evaluatedAt);
        var vehicle = await db.Vehicles.AsNoTracking().SingleAsync(v => v.Id == vehicleId, ct);
        var readings = await db.OdometerReadings.AsNoTracking().Where(r => r.VehicleId == vehicleId && r.Date <= today)
            .OrderByDescending(r => r.Date).ThenByDescending(r => r.Odo).ThenBy(r => r.Id).ToListAsync(ct);
        var current = readings.Select(r => r.Odo).Append(vehicle.Odometer).Max();
        var last = readings.FirstOrDefault();
        // Vehicle baseline has no measurement date. Do not use edit/create timestamps to freshen it.
        var odo = new MaintenanceOdometer(current, last?.Date, vehicle.OdometerUnit, last?.UpdatedAtUtc);
        var records = await db.MaintenanceRecords.AsNoTracking().Include(r => r.Items).Where(r => r.VehicleId == vehicleId && r.Date <= today &&
            ((r.PlanId == id && (!r.Items.Any() || r.Items.Any(i => i.Type == "Maintenance"))) ||
             r.Items.Any(i => i.PlanId == id && i.Type == "Maintenance"))).ToListAsync(ct);
        var completions = records.SelectMany(r =>
        {
            var linked = r.Items.Where(i => i.PlanId == id && i.Type == "Maintenance").ToArray();
            // Item identity is the typed completion key. Do not count its legacy header twice.
            return linked.Length > 0
                ? linked.Select(i => new MaintenanceCompletion(i.Id, id, vehicleId, r.Date, r.Odo))
                : [new MaintenanceCompletion(r.Id, id, vehicleId, r.Date, r.Odo)];
        });
        // Persistent staleOdoDays settings are a separate feature; do not reuse reminder ThresholdDays.
        const int staleOdoDays = 30;
        var result = MaintenanceEvaluator.Evaluate(plan, completions, odo, evaluatedAt, staleOdoDays, member.IsArchived);
        await tx.CommitAsync(ct);
        return new(plan.Id, result.Status.ToString(), result.TimeStatus?.ToString(), result.DistanceStatus?.ToString(),
            result.Reason, result.ReasonCodes, result.DueDate, result.DueOdo, vehicle.OdometerUnit.ToString(),
            result.RemainingDays, result.RemainingKm, result.AnchorDate, result.AnchorOdo, result.CompletionId,
            result.LastOdoDate, result.LastOdoUpdatedAtUtc, result.IsOdoStale, result.IsPaused, result.IsArchived,
            result.EvaluatedAtUtc, result.EvaluationDate, staleOdoDays);
    }

    public async Task<IReadOnlyList<PlanResponse>> ListAsync(Guid actor, Guid vehicleId, CancellationToken ct)
    {
        await Require(actor, vehicleId, VehiclePermissions.PlanRead, ct);
        return (await db.Plans.AsNoTracking().Where(p => p.VehicleId == vehicleId).OrderBy(p => p.NormalizedTitle).ThenBy(p => p.Id).ToListAsync(ct)).Select(Response).ToArray();
    }

    public async Task<PlanResponse> GetAsync(Guid actor, Guid vehicleId, Guid id, CancellationToken ct)
    {
        await Require(actor, vehicleId, VehiclePermissions.PlanRead, ct);
        return Response(await Find(vehicleId, id, ct));
    }

    public async Task<PlanResponse> WriteAsync(Guid actor, Guid vehicleId, Guid? id, PlanWriteRequest request, CancellationToken ct)
    {
        await using var tx = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        var member = await Require(actor, vehicleId, id is null ? VehiclePermissions.PlanCreate : VehiclePermissions.PlanUpdate, ct);
        var plan = id is null ? new MaintenancePlan { VehicleId = vehicleId, AccountId = member.OwnerAccountId } : await Find(vehicleId, id.Value, ct);
        if (id is null ? request.Version is not null : request.Version != plan.Version) throw new VehicleConflictException("Phiên bản kế hoạch đã thay đổi.");
        if (string.IsNullOrWhiteSpace(request.Title)) throw new VehicleValidationException(["Tên kế hoạch không được trống."]);
        plan.Title = request.Title.Trim(); plan.NormalizedTitle = VehicleRegistrationRules.NormalizeName(plan.Title);
        plan.Mode = request.Mode; plan.BaselineMeaning = request.BaselineMeaning;
        plan.BaselineDate = request.BaselineDate; plan.BaselineOdo = request.BaselineOdo;
        plan.CycleMonths = request.CycleMonths; plan.CycleKm = request.CycleKm;
        plan.ThresholdDays = request.ThresholdDays; plan.ThresholdKm = request.ThresholdKm;
        var vehicle = await db.Vehicles.AsNoTracking().SingleAsync(v => v.Id == vehicleId, ct);
        var readings = await db.OdometerReadings.AsNoTracking().Where(r => r.VehicleId == vehicleId).ToListAsync(ct);
        try { MaintenancePlanRules.Validate(plan, vehicle, readings, clock.Today); }
        catch (RuleViolation ex) { throw new VehicleValidationException([ex.Message]); }
        if (await db.Plans.AnyAsync(p => p.VehicleId == vehicleId && p.Id != plan.Id && p.NormalizedTitle == plan.NormalizedTitle, ct))
            throw new VehicleConflictException("Tên kế hoạch đã tồn tại trong xe.");
        // Existing linked history must not move before a newly selected baseline.
        var completions = db.MaintenanceRecords.Where(r => r.VehicleId == vehicleId &&
            (r.PlanId == plan.Id || r.Items.Any(i => i.Type == "Maintenance" && i.PlanId == plan.Id)));
        if (await completions.AnyAsync(r => plan.BaselineDate != null && r.Date < plan.BaselineDate ||
            plan.BaselineOdo != null && r.Odo < plan.BaselineOdo, ct))
            throw new VehicleConflictException("Baseline không được vượt lịch sử completion.");
        // Compatibility projection for older readers; never create a source record.
        plan.DueDate = plan.BaselineDate?.AddMonths(plan.CycleMonths ?? 0) ?? DateOnly.MinValue;
        plan.DueOdo = plan.BaselineOdo + plan.CycleKm ?? 1;
        plan.IntervalMonths = plan.CycleMonths ?? 1; plan.IntervalKm = plan.CycleKm ?? 1;
        plan.UpdatedAtUtc = clock.UtcNow;
        if (id is null) db.Plans.Add(plan); else plan.Version++;
        Audit(actor, plan, id is null ? "maintenance_plan.created" : "maintenance_plan.updated");
        await Save(ct); await tx.CommitAsync(ct);
        return Response(plan);
    }

    public async Task<PlanResponse> PauseAsync(Guid actor, Guid vehicleId, Guid id, bool paused, long version, CancellationToken ct)
    {
        await using var tx = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        await Require(actor, vehicleId, VehiclePermissions.PlanUpdate, ct);
        var plan = await Find(vehicleId, id, ct); Version(plan, version);
        if (!paused && plan.Mode is null) throw new VehicleConflictException("Cần cấu hình baseline cho kế hoạch cũ trước khi resume.");
        plan.IsPaused = paused; plan.Version++; plan.UpdatedAtUtc = clock.UtcNow;
        Audit(actor, plan, paused ? "maintenance_plan.paused" : "maintenance_plan.resumed");
        await Save(ct); await tx.CommitAsync(ct); return Response(plan);
    }

    public async Task DeleteAsync(Guid actor, Guid vehicleId, Guid id, long version, CancellationToken ct)
    {
        await using var tx = await VehicleWriteLock.BeginAsync(db, vehicleId, ct);
        await Require(actor, vehicleId, VehiclePermissions.PlanDelete, ct);
        var plan = await Find(vehicleId, id, ct); Version(plan, version);
        if (await db.MaintenanceRecords.AnyAsync(r => r.PlanId == id, ct) || await db.ServiceItems.AnyAsync(i => i.PlanId == id, ct))
            throw new VehicleConflictException("Không thể xóa kế hoạch đã có completion hoặc lịch sử liên kết.");
        db.Plans.Remove(plan); Audit(actor, plan, "maintenance_plan.deleted");
        await Save(ct); await tx.CommitAsync(ct);
    }

    private async Task<VehicleMembership> Require(Guid actor, Guid vehicleId, string permission, CancellationToken ct)
    {
        var member = await memberships.ResolveAsync(actor, vehicleId, ct) ?? throw new VehicleNotFoundException();
        if (!VehiclePermissionRules.Allows(member.Role, permission, actor, archived: member.IsArchived)) throw new VehicleAccessDeniedException();
        return member;
    }
    private async Task Save(CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new VehicleConflictException("Phiên bản kế hoạch đã thay đổi."); }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: "23505", ConstraintName: "IX_maintenance_plans_VehicleId_NormalizedTitle" })
        { throw new VehicleConflictException("Tên kế hoạch đã tồn tại trong xe."); }
    }
    private async Task<MaintenancePlan> Find(Guid vehicleId, Guid id, CancellationToken ct) =>
        await db.Plans.SingleOrDefaultAsync(p => p.VehicleId == vehicleId && p.Id == id, ct) ?? throw new VehicleNotFoundException();
    private static void Version(MaintenancePlan plan, long version)
    { if (version < 0 || plan.Version != version) throw new VehicleConflictException("Phiên bản kế hoạch đã thay đổi."); }
    private void Audit(Guid actor, MaintenancePlan plan, string action) => db.AuditLogs.Add(new AuditLog
    { ActorUserId = actor, VehicleId = plan.VehicleId, EntityType = "MaintenancePlan", EntityId = plan.Id, Action = action, CreatedAtUtc = clock.UtcNow });
    private static PlanResponse Response(MaintenancePlan p) => new(p.Id, p.VehicleId, p.Title, p.Mode, p.BaselineMeaning,
        p.BaselineDate, p.BaselineOdo, p.CycleMonths, p.CycleKm, p.ThresholdDays, p.ThresholdKm, p.IsPaused,
        p.Mode is null, p.Mode is null ? p.DueDate : null, p.Mode is null ? p.DueOdo : null, p.Version);
}
