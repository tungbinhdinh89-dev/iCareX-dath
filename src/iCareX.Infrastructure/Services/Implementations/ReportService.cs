using iCareX.Application.Features.Reports;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Enums;
using iCareX.Infrastructure.Persistence;
using iCareX.Shared.Contracts.Reports;
using Microsoft.EntityFrameworkCore;

namespace iCareX.Infrastructure.Services.Implementations;

public sealed class ReportService(GarageDbContext db) : IReportService
{
    private const decimal MilesToKm = 1.609344m;

    private sealed record AccessibleVehicle(
        Guid Id,
        string Name,
        string Plate,
        OdometerUnit OdometerUnit,
        bool IsArchived);

    private sealed record ActivityProjection(
        Guid Id,
        Guid VehicleId,
        string Kind,
        string Title,
        DateOnly Date,
        decimal Odo,
        decimal Cost,
        decimal Liters,
        string Note,
        long Version,
        Guid CreatedByUserId,
        string? ReceiptUrl);

    public async Task<ActivityPageResponse> ActivitiesAsync(Guid actor, ActivityQuery query, CancellationToken ct)
    {
        var errors = new List<string>();
        if (query.From.HasValue && query.To.HasValue && query.From > query.To)
            errors.Add("Ngày bắt đầu không được sau ngày kết thúc.");
        var kind = string.IsNullOrWhiteSpace(query.Kind) ? "all" : query.Kind.Trim().ToLowerInvariant();
        if (kind is not ("all" or "fuel" or "service" or "odo"))
            errors.Add("Loại hoạt động không hợp lệ (chỉ chấp nhận all, fuel, service, odo).");
        var order = string.IsNullOrWhiteSpace(query.Order) ? "desc" : query.Order.Trim().ToLowerInvariant();
        if (order is not ("desc" or "asc"))
            errors.Add("Thứ tự sắp xếp không hợp lệ (chỉ chấp nhận desc hoặc asc).");
        if (query.Page < 1)
            errors.Add("Số trang phải lớn hơn hoặc bằng 1.");
        if (query.PageSize is < 1 or > 100)
            errors.Add("Kích thước trang phải từ 1 đến 100 bản ghi.");
        if (errors.Count > 0) throw new VehicleValidationException(errors);

        var vehicles = await ResolveVehiclesAsync(actor, query.VehicleId, query.IncludeArchived, ct);
        if (vehicles.Count == 0)
            return new([], query.Page, query.PageSize, 0, 0, 0, 0);

        var vehicleMap = vehicles.ToDictionary(v => v.Id);
        var vehicleIds = vehicleMap.Keys.ToArray();
        var search = query.Query?.Trim().ToLowerInvariant();
        var allRows = new List<ActivityProjection>();

        if (kind is "all" or "fuel")
        {
            var fuelQuery = db.FuelEntries.AsNoTracking().Where(f => vehicleIds.Contains(f.VehicleId));
            if (query.From.HasValue) fuelQuery = fuelQuery.Where(f => f.Date >= query.From.Value);
            if (query.To.HasValue) fuelQuery = fuelQuery.Where(f => f.Date <= query.To.Value);
            var fuels = await fuelQuery
                .Select(f => new ActivityProjection(
                    f.Id, f.VehicleId, "fuel", "Nhiên liệu", f.Date, f.Odo, f.Cost, f.Liters, f.Note, f.Version, f.CreatedByUserId,
                    f.ReceiptRevision != null ? $"/api/v1/vehicles/{f.VehicleId}/fuel-records/{f.Id}/receipt?v={f.ReceiptRevision}" : null))
                .ToListAsync(ct);
            allRows.AddRange(fuels);
        }

        if (kind is "all" or "service")
        {
            var serviceQuery = db.MaintenanceRecords.AsNoTracking().Where(m => vehicleIds.Contains(m.VehicleId));
            if (query.From.HasValue) serviceQuery = serviceQuery.Where(m => m.Date >= query.From.Value);
            if (query.To.HasValue) serviceQuery = serviceQuery.Where(m => m.Date <= query.To.Value);
            var services = await serviceQuery
                .Select(m => new ActivityProjection(
                    m.Id,
                    m.VehicleId,
                    "service",
                    m.Title,
                    m.Date,
                    m.Odo,
                    m.Items.Sum(i => i.Cost),
                    0m,
                    m.Note,
                    m.Version,
                    m.CreatedByUserId,
                    m.ReceiptRevision != null ? $"/api/v1/vehicles/{m.VehicleId}/service-records/{m.Id}/receipt?v={m.ReceiptRevision}" : null))
                .ToListAsync(ct);
            allRows.AddRange(services);
        }

        if (kind is "all" or "odo")
        {
            var odoQuery = db.OdometerReadings.AsNoTracking()
                .Where(o => vehicleIds.Contains(o.VehicleId) && o.FuelEntryId == null && o.MaintenanceRecordId == null);
            if (query.From.HasValue) odoQuery = odoQuery.Where(o => o.Date >= query.From.Value);
            if (query.To.HasValue) odoQuery = odoQuery.Where(o => o.Date <= query.To.Value);
            var odos = await odoQuery
                .Select(o => new ActivityProjection(
                    o.Id, o.VehicleId, "odo", "Cập nhật ODO", o.Date, o.Odo, 0m, 0m, o.Note, o.Version, o.CreatedByUserId, null))
                .ToListAsync(ct);
            allRows.AddRange(odos);
        }

        IEnumerable<ActivityProjection> filtered = allRows;
        if (!string.IsNullOrEmpty(search))
        {
            filtered = filtered.Where(row =>
            {
                var v = vehicleMap[row.VehicleId];
                return row.Title.ToLowerInvariant().Contains(search)
                    || row.Note.ToLowerInvariant().Contains(search)
                    || v.Name.ToLowerInvariant().Contains(search)
                    || v.Plate.ToLowerInvariant().Contains(search);
            });
        }

        var ordered = order == "asc"
            ? filtered.OrderBy(r => r.Date).ThenBy(r => r.Odo).ThenBy(r => r.Id).ToList()
            : filtered.OrderByDescending(r => r.Date).ThenByDescending(r => r.Odo).ThenByDescending(r => r.Id).ToList();

        var totalCount = ordered.Count;
        var totalCost = ordered.Sum(r => r.Cost);
        var totalLiters = ordered.Sum(r => r.Liters);
        var totalPages = totalCount == 0 ? 0 : (int)Math.Ceiling(totalCount / (double)query.PageSize);

        var pageRows = ordered.Skip((query.Page - 1) * query.PageSize).Take(query.PageSize).ToList();
        var serviceIds = pageRows.Where(r => r.Kind == "service").Select(r => r.Id).ToArray();
        var itemsByService = serviceIds.Length == 0
            ? new Dictionary<Guid, List<ActivityServiceItemResponse>>()
            : (await db.ServiceItems.AsNoTracking()
                .Where(i => serviceIds.Contains(i.MaintenanceRecordId))
                .OrderBy(i => i.Id)
                .Select(i => new { i.MaintenanceRecordId, Item = new ActivityServiceItemResponse(i.Id, i.Type, i.Title, i.Cost, i.PlanId) })
                .ToListAsync(ct))
                .GroupBy(x => x.MaintenanceRecordId)
                .ToDictionary(g => g.Key, g => g.Select(x => x.Item).ToList());

        var resultItems = pageRows.Select(r =>
        {
            var v = vehicleMap[r.VehicleId];
            itemsByService.TryGetValue(r.Id, out var svcItems);
            return new ActivityItemResponse(
                r.Id,
                r.VehicleId,
                v.Name,
                v.Plate,
                v.OdometerUnit.ToString(),
                v.IsArchived,
                r.Kind,
                r.Title,
                r.Date,
                r.Odo,
                r.Cost,
                r.Liters,
                r.Note,
                r.Version,
                r.CreatedByUserId,
                svcItems,
                r.ReceiptUrl);
        }).ToArray();

        return new ActivityPageResponse(resultItems, query.Page, query.PageSize, totalCount, totalPages, totalCost, totalLiters);
    }

    public async Task<ReportSummaryResponse> SummaryAsync(Guid actor, ReportSummaryQuery query, CancellationToken ct)
    {
        if (query.From.HasValue && query.To.HasValue && query.From > query.To)
            throw new VehicleValidationException(["Ngày bắt đầu không được sau ngày kết thúc."]);

        var vehicles = await ResolveVehiclesAsync(actor, query.VehicleId, query.IncludeArchived, ct);
        if (vehicles.Count == 0)
            return new(0, 0, 0, 0, 0, 0, 0, 0, 0, [], []);

        var vehicleMap = vehicles.ToDictionary(v => v.Id);
        var vehicleIds = vehicleMap.Keys.ToArray();

        var fuelQuery = db.FuelEntries.AsNoTracking().Where(f => vehicleIds.Contains(f.VehicleId));
        var serviceQuery = db.MaintenanceRecords.AsNoTracking().Where(m => vehicleIds.Contains(m.VehicleId));
        var odoQuery = db.OdometerReadings.AsNoTracking().Where(o => vehicleIds.Contains(o.VehicleId));

        if (query.From.HasValue)
        {
            fuelQuery = fuelQuery.Where(f => f.Date >= query.From.Value);
            serviceQuery = serviceQuery.Where(m => m.Date >= query.From.Value);
            odoQuery = odoQuery.Where(o => o.Date >= query.From.Value);
        }
        if (query.To.HasValue)
        {
            fuelQuery = fuelQuery.Where(f => f.Date <= query.To.Value);
            serviceQuery = serviceQuery.Where(m => m.Date <= query.To.Value);
            odoQuery = odoQuery.Where(o => o.Date <= query.To.Value);
        }

        var fuelGroups = await fuelQuery
            .GroupBy(f => new { f.VehicleId, f.Date.Year, f.Date.Month })
            .Select(g => new
            {
                g.Key.VehicleId,
                g.Key.Year,
                g.Key.Month,
                Cost = g.Sum(x => x.Cost),
                Liters = g.Sum(x => x.Liters),
                Count = g.Count(),
            })
            .ToListAsync(ct);

        var serviceGroups = await serviceQuery
            .GroupBy(m => new { m.VehicleId, m.Date.Year, m.Date.Month })
            .Select(g => new
            {
                g.Key.VehicleId,
                g.Key.Year,
                g.Key.Month,
                Cost = g.Sum(m => m.Items.Sum(i => i.Cost)),
                Count = g.Count(),
            })
            .ToListAsync(ct);

        var odoStats = await odoQuery
            .GroupBy(o => o.VehicleId)
            .Select(g => new
            {
                VehicleId = g.Key,
                MinOdo = g.Min(x => x.Odo),
                MaxOdo = g.Max(x => x.Odo),
                ManualCount = g.Count(x => x.FuelEntryId == null && x.MaintenanceRecordId == null),
            })
            .ToListAsync(ct);

        var monthlyOdoStats = await odoQuery
            .GroupBy(o => new { o.VehicleId, o.Date.Year, o.Date.Month })
            .Select(g => new
            {
                g.Key.VehicleId,
                g.Key.Year,
                g.Key.Month,
                MinOdo = g.Min(x => x.Odo),
                MaxOdo = g.Max(x => x.Odo),
            })
            .ToListAsync(ct);

        var fuelCost = fuelGroups.Sum(x => x.Cost);
        var serviceCost = serviceGroups.Sum(x => x.Cost);
        var totalCost = fuelCost + serviceCost;
        var totalLiters = fuelGroups.Sum(x => x.Liters);
        var fuelCount = fuelGroups.Sum(x => x.Count);
        var serviceCount = serviceGroups.Sum(x => x.Count);
        var odoCount = odoStats.Sum(x => x.ManualCount);

        var distanceKm = Math.Round(odoStats.Sum(x => ToKm(x.MaxOdo - x.MinOdo, vehicleMap[x.VehicleId].OdometerUnit)), 2);

        var byVehicle = vehicles.Select(v =>
        {
            var vf = fuelGroups.Where(x => x.VehicleId == v.Id).Sum(x => x.Cost);
            var vs = serviceGroups.Where(x => x.VehicleId == v.Id).Sum(x => x.Cost);
            var vl = fuelGroups.Where(x => x.VehicleId == v.Id).Sum(x => x.Liters);
            var vc = fuelGroups.Where(x => x.VehicleId == v.Id).Sum(x => x.Count)
                   + serviceGroups.Where(x => x.VehicleId == v.Id).Sum(x => x.Count);
            return new VehicleCostBreakdownResponse(v.Id, v.Name, v.Plate, v.IsArchived, vf, vs, vf + vs, vl, vc);
        })
        .OrderByDescending(x => x.TotalCost)
        .ThenBy(x => x.VehicleName)
        .ToArray();

        var monthKeys = fuelGroups.Select(x => (x.Year, x.Month))
            .Concat(serviceGroups.Select(x => (x.Year, x.Month)))
            .Concat(monthlyOdoStats.Select(x => (x.Year, x.Month)))
            .Distinct()
            .OrderBy(x => x.Year)
            .ThenBy(x => x.Month)
            .ToList();

        var byMonth = monthKeys.Select(k =>
        {
            var mf = fuelGroups.Where(x => x.Year == k.Year && x.Month == k.Month).Sum(x => x.Cost);
            var ms = serviceGroups.Where(x => x.Year == k.Year && x.Month == k.Month).Sum(x => x.Cost);
            var ml = fuelGroups.Where(x => x.Year == k.Year && x.Month == k.Month).Sum(x => x.Liters);
            var md = Math.Round(
                monthlyOdoStats
                    .Where(x => x.Year == k.Year && x.Month == k.Month)
                    .Sum(x => ToKm(x.MaxOdo - x.MinOdo, vehicleMap[x.VehicleId].OdometerUnit)),
                2);
            return new MonthlyCostPointResponse($"{k.Year:D4}-{k.Month:D2}", mf, ms, mf + ms, ml, md);
        }).ToArray();

        return new ReportSummaryResponse(
            totalCost,
            fuelCost,
            serviceCost,
            totalLiters,
            distanceKm,
            fuelCount,
            serviceCount,
            fuelCount + serviceCount,
            odoCount,
            byVehicle,
            byMonth);
    }

    private async Task<List<AccessibleVehicle>> ResolveVehiclesAsync(
        Guid actor, Guid? vehicleId, bool includeArchived, CancellationToken ct)
    {
        var accessible = await (
            from m in db.VehicleMembers.AsNoTracking()
            join v in db.Vehicles.AsNoTracking() on m.VehicleId equals v.Id
            where m.UserId == actor && m.RevokedAtUtc == null
            select new AccessibleVehicle(
                v.Id,
                v.Name ?? (v.VehicleBrand!.Name + " " + v.VehicleModel!.Name),
                v.Plate ?? "",
                v.OdometerUnit,
                v.ArchivedAtUtc != null)
        ).ToListAsync(ct);

        if (vehicleId.HasValue)
        {
            var match = accessible.SingleOrDefault(v => v.Id == vehicleId.Value)
                ?? throw new VehicleNotFoundException();
            return (!includeArchived && match.IsArchived) ? [] : [match];
        }

        return includeArchived ? accessible : accessible.Where(v => !v.IsArchived).ToList();
    }

    private static decimal ToKm(decimal delta, OdometerUnit unit) => unit switch
    {
        OdometerUnit.Kilometres => delta > 0 ? delta : 0m,
        OdometerUnit.Miles => delta > 0 ? delta * MilesToKm : 0m,
        _ => 0m,
    };
}
