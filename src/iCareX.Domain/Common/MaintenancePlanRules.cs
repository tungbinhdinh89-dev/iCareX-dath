using iCareX.Domain.Entities;
using iCareX.Domain.Exceptions;

namespace iCareX.Domain.Common;

public static class MaintenancePlanRules
{
    public static void Validate(MaintenancePlan plan, Vehicle vehicle, IEnumerable<OdometerReading> readings, DateOnly today)
    {
        var history = readings.ToArray();
        if (plan.Title.Trim().Length is < 2 or > 100) Fail("Tên kế hoạch từ 2 đến 100 ký tự.");
        if (plan.Mode is not ("Time" or "Distance" or "Either") ||
            plan.BaselineMeaning is not ("LastMaintenance" or "TrackingStart")) Fail("Mode hoặc ý nghĩa baseline không hợp lệ.");
        var time = plan.Mode is "Time" or "Either";
        var distance = plan.Mode is "Distance" or "Either";
        if (time)
        {
            if (plan.BaselineDate is not { } date || date == default || date > today ||
                plan.CycleMonths is not (>= 1 and <= 120) || plan.ThresholdDays is not (>= 0))
                Fail("Ngày baseline, chu kỳ tháng hoặc ngưỡng ngày không hợp lệ.");
            var baseline = plan.BaselineDate!.Value;
            DateOnly due;
            try { due = baseline.AddMonths(plan.CycleMonths!.Value); }
            catch (ArgumentOutOfRangeException) { Fail("Baseline vượt giới hạn lịch."); return; }
            if (plan.ThresholdDays > due.DayNumber - baseline.DayNumber) Fail("Ngưỡng ngày vượt chu kỳ.");
        }
        else if (plan.BaselineDate is not null || plan.CycleMonths is not null || plan.ThresholdDays is not null)
            Fail("Distance không nhận trường ngày/tháng.");
        if (distance)
        {
            if (plan.BaselineOdo is not { } odo || odo < 0 || odo > VehicleRegistrationRules.MaximumOdometer || decimal.Round(odo, 2) != odo ||
                plan.CycleKm is not (> 0 and <= 1_000_000) || decimal.Round(plan.CycleKm.Value, 2) != plan.CycleKm ||
                plan.ThresholdKm is not (>= 0) || plan.ThresholdKm > plan.CycleKm || decimal.Round(plan.ThresholdKm.Value, 2) != plan.ThresholdKm)
                Fail("Baseline ODO, chu kỳ hoặc ngưỡng km không hợp lệ.");
            var current = history.Select(r => r.Odo).Append(vehicle.Odometer).Max();
            if (plan.BaselineOdo > current) Fail("Baseline ODO vượt ODO hiện tại.");
            if (plan.BaselineOdo + plan.CycleKm > VehicleRegistrationRules.MaximumOdometer) Fail("Hạn ODO vượt giới hạn.");
            if (time)
            {
                var lower = history.Where(r => r.Date < plan.BaselineDate).Select(r => r.Odo).Append(vehicle.Odometer).Max();
                var upper = history.Where(r => r.Date > plan.BaselineDate).Select(r => (decimal?)r.Odo).Min();
                if (plan.BaselineOdo < lower || upper is not null && plan.BaselineOdo > upper)
                    Fail("Baseline không phù hợp lịch sử ODO.");
            }
        }
        else if (plan.BaselineOdo is not null || plan.CycleKm is not null || plan.ThresholdKm is not null)
            Fail("Time không nhận trường ODO/km.");
    }

    private static void Fail(string message) => throw new RuleViolation("VALIDATION", message);
}
