using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Common;
using iCareX.Domain.Entities;
using iCareX.Domain.Models;
using iCareX.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace iCareX.Infrastructure.Services.Implementations;

// One source selection for reads and transactional compatibility projections.
internal static class MaintenanceHistory
{
    public static async Task<MaintenanceCompletion[]> LoadAsync(GarageDbContext db, Guid vehicleId, Guid planId,
        DateOnly today, CancellationToken ct)
    {
        var records = await db.MaintenanceRecords.AsNoTracking().Include(r => r.Items)
            .Where(r => r.VehicleId == vehicleId && r.Date <= today &&
                ((r.PlanId == planId && (!r.Items.Any() || r.Items.Any(i => i.Type == "Maintenance"))) ||
                 r.Items.Any(i => i.PlanId == planId && i.Type == "Maintenance"))).ToListAsync(ct);
        return records.SelectMany(r =>
        {
            var linked = r.Items.Where(i => i.PlanId == planId && i.Type == "Maintenance").ToArray();
            // Legacy header is a fallback, never a second completion for the same typed link.
            return linked.Length > 0
                ? linked.Select(i => new MaintenanceCompletion(i.Id, planId, vehicleId, r.Date, r.Odo))
                : [new MaintenanceCompletion(r.Id, planId, vehicleId, r.Date, r.Odo)];
        }).ToArray();
    }

    // Caller owns the vehicle write lock and transaction. Source SQL must already be saved.
    public static async Task RecalculateAsync(GarageDbContext db, Guid vehicleId, IEnumerable<Guid> planIds,
        DateTimeOffset now, CancellationToken ct)
    {
        var ids = planIds.Distinct().ToArray();
        if (ids.Length == 0) return;
        var plans = await db.Plans.Where(p => p.VehicleId == vehicleId && ids.Contains(p.Id)).ToListAsync(ct);
        foreach (var plan in plans)
        {
            await ProjectAsync(db, plan, now, ct);
            plan.Version++;
            plan.UpdatedAtUtc = now;
        }
    }

    public static async Task ProjectAsync(GarageDbContext db, MaintenancePlan plan, DateTimeOffset now, CancellationToken ct)
    {
        // Legacy plans need explicit baseline configuration; preserve their legacy due fields.
        if (plan.Mode is null) return;
        var vehicle = await db.Vehicles.AsNoTracking().SingleAsync(v => v.Id == plan.VehicleId, ct);
        var history = await LoadAsync(db, plan.VehicleId, plan.Id, MaintenanceEvaluator.VietnamDate(now), ct);
        var evaluation = MaintenanceEvaluator.Evaluate(plan, history,
            new MaintenanceOdometer(null, null, vehicle.OdometerUnit, null), now);
        if (evaluation.DueOdo > VehicleRegistrationRules.MaximumOdometer)
            throw new VehicleValidationException(["Hạn ODO sau completion vượt giới hạn hỗ trợ."]);
        // These legacy fields are compatibility projections. The typed evaluator is authoritative.
        plan.DueDate = evaluation.DueDate ?? DateOnly.MinValue;
        plan.DueOdo = evaluation.DueOdo ?? 1;
    }
}
