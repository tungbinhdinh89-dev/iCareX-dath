using iCareX.Domain.Entities;
using iCareX.Domain.Enums;
using iCareX.Domain.Models;

namespace iCareX.Domain.Common;

public static class MaintenanceEvaluator
{
    // Business dates are Vietnam UTC+07, independent of the host OS timezone.
    public static DateOnly VietnamDate(DateTimeOffset instant) => DateOnly.FromDateTime(instant.ToOffset(TimeSpan.FromHours(7)).DateTime);

    public static MaintenanceEvaluation Evaluate(MaintenancePlan plan, IEnumerable<MaintenanceCompletion> completions,
        MaintenanceOdometer odo, DateTimeOffset evaluatedAt, int staleOdoDays = 30, bool archived = false)
    {
        if (staleOdoDays <= 0) throw new ArgumentOutOfRangeException(nameof(staleOdoDays));
        var today = VietnamDate(evaluatedAt);
        var time = plan.Mode is "Time" or "Either";
        var distance = plan.Mode is "Distance" or "Either";
        var stale = distance && (odo.Date is null || odo.Date > today || today.DayNumber - odo.Date.Value.DayNumber > staleOdoDays);
        var codes = new List<string>();
        MaintenanceStatus? timeStatus = time ? MaintenanceStatus.Unknown : null;
        MaintenanceStatus? distanceStatus = distance ? MaintenanceStatus.Unknown : null;
        DateOnly? dueDate = null, anchorDate = plan.BaselineDate;
        decimal? dueOdo = null, anchorOdo = plan.BaselineOdo, km = null;
        int? days = null; Guid? completionId = null;
        if ((!time && !distance) || plan.BaselineMeaning is not ("LastMaintenance" or "TrackingStart"))
            codes.Add("CONFIGURATION_REQUIRED");
        else
        {
            var valid = completions.Where(c => c.PlanId == plan.Id && c.VehicleId == plan.VehicleId && c.IsMaintenance &&
                c.Date != default && c.Date <= today && c.Odo is not < 0 &&
                (!time || plan.BaselineDate is null || c.Date >= plan.BaselineDate) &&
                (!distance || plan.BaselineOdo is null || c.Odo is null || c.Odo >= plan.BaselineOdo))
                .Distinct().OrderByDescending(c => c.Date).ThenBy(c => c.Id).ToArray();
            var latest = valid.FirstOrDefault();
            if (latest is not null && valid.Count(c => c.Date == latest.Date) > 1)
                codes.Add("AMBIGUOUS_COMPLETION");
            else
            {
                if (latest is not null) { anchorDate = latest.Date; anchorOdo = latest.Odo; completionId = latest.Id; }
                if (time)
                {
                    if (anchorDate is null || anchorDate == default(DateOnly) || anchorDate > today ||
                        plan.CycleMonths is not (>= 1 and <= 120) || plan.ThresholdDays is not (>= 0))
                        codes.Add("TIME_DATA_MISSING");
                    else
                    {
                        try { dueDate = anchorDate.Value.AddMonths(plan.CycleMonths.Value); }
                        catch (ArgumentOutOfRangeException) { codes.Add("TIME_OUT_OF_RANGE"); }
                        if (dueDate is not null)
                        {
                            if (plan.ThresholdDays > dueDate.Value.DayNumber - anchorDate.Value.DayNumber)
                            { codes.Add("TIME_THRESHOLD_INVALID"); dueDate = null; }
                            else
                            {
                                days = dueDate.Value.DayNumber - today.DayNumber;
                                timeStatus = Level(days.Value, plan.ThresholdDays.Value);
                                codes.Add("TIME_" + timeStatus.Value.ToString().ToUpperInvariant());
                            }
                        }
                    }
                }
                if (distance)
                {
                    decimal? factor = odo.Unit switch { OdometerUnit.Kilometres => 1m, OdometerUnit.Miles => 1.609344m, _ => null };
                    if (factor is null) codes.Add("ODO_UNIT_UNSUPPORTED");
                    else if (anchorOdo is null or < 0 || plan.CycleKm is not (> 0 and <= 1_000_000) ||
                        plan.ThresholdKm is not (>= 0) || plan.ThresholdKm > plan.CycleKm)
                        codes.Add("DISTANCE_DATA_MISSING");
                    else
                    {
                        dueOdo = anchorOdo.Value + plan.CycleKm.Value / factor.Value;
                        if (odo.Value is null or < 0 || odo.Date > today) codes.Add("ODO_DATA_MISSING");
                        else if (odo.Value < anchorOdo) codes.Add("ODO_BEFORE_ANCHOR");
                        else
                        {
                            km = (anchorOdo.Value - odo.Value.Value) * factor.Value + plan.CycleKm.Value;
                            distanceStatus = Level(km.Value, plan.ThresholdKm.Value);
                            if (stale && distanceStatus == MaintenanceStatus.NotDue)
                            { distanceStatus = MaintenanceStatus.Unknown; codes.Add("ODO_STALE"); }
                            else codes.Add("ODO_" + distanceStatus.Value.ToString().ToUpperInvariant());
                            if (stale && distanceStatus != MaintenanceStatus.Unknown) codes.Add("ODO_STALE_WARNING");
                        }
                    }
                }
            }
        }
        var statuses = new[] { timeStatus, distanceStatus }.Where(s => s.HasValue).Select(s => s!.Value).ToArray();
        var status = statuses.Any(s => s is MaintenanceStatus.Soon or MaintenanceStatus.Due or MaintenanceStatus.Overdue)
            ? statuses.Max() : statuses.Length > 0 && statuses.All(s => s == MaintenanceStatus.NotDue)
                ? MaintenanceStatus.NotDue : MaintenanceStatus.Unknown;
        if (plan.IsPaused) codes.Add("PLAN_PAUSED");
        if (archived) codes.Add("VEHICLE_ARCHIVED");
        return new(status, timeStatus, distanceStatus, string.Join(" ", codes.Select(Describe)), codes.ToArray(),
            dueDate, dueOdo, days, km, anchorDate, anchorOdo, completionId, odo.Date, odo.UpdatedAtUtc?.ToUniversalTime(),
            stale, plan.IsPaused, archived, evaluatedAt.ToUniversalTime(), today);
    }

    private static MaintenanceStatus Level(decimal remaining, decimal threshold) => remaining < 0 ? MaintenanceStatus.Overdue
        : remaining == 0 ? MaintenanceStatus.Due : remaining <= threshold ? MaintenanceStatus.Soon : MaintenanceStatus.NotDue;
    private static string Describe(string code) => code switch
    {
        "TIME_NOTDUE" => "Chưa đến ngưỡng nhắc theo ngày.", "TIME_SOON" => "Sắp đến hạn theo ngày.",
        "TIME_DUE" => "Đến hạn theo ngày.", "TIME_OVERDUE" => "Đã quá hạn theo ngày.",
        "ODO_NOTDUE" => "ODO còn ngoài ngưỡng nhắc.", "ODO_SOON" => "ODO đã trong ngưỡng sắp đến hạn.",
        "ODO_DUE" => "ODO bằng hạn bảo dưỡng.", "ODO_OVERDUE" => "ODO đã vượt hạn bảo dưỡng.",
        "ODO_STALE" => "ODO thiếu ngày đo hoặc đã cũ; không đủ chứng cứ để kết luận chưa đến hạn.",
        "ODO_DATA_MISSING" => "Chưa có ODO hợp lệ tại ngày đánh giá.",
        "ODO_BEFORE_ANCHOR" => "ODO hiện tại thấp hơn mốc kỳ; cần đối soát lịch sử.",
        "ODO_STALE_WARNING" => "ODO đã biết đủ để cảnh báo, nhưng ngày đo còn thiếu hoặc đã cũ.",
        "TIME_DATA_MISSING" => "Thiếu mốc ngày, chu kỳ hoặc ngưỡng ngày hợp lệ.",
        "DISTANCE_DATA_MISSING" => "Thiếu mốc ODO, chu kỳ hoặc ngưỡng km hợp lệ.",
        "ODO_UNIT_UNSUPPORTED" => "Đơn vị ODO không biểu diễn quãng đường theo km.",
        "TIME_THRESHOLD_INVALID" => "Ngưỡng ngày vượt độ dài kỳ hiện tại.",
        "TIME_OUT_OF_RANGE" => "Hạn nằm ngoài giới hạn lịch hỗ trợ.",
        "AMBIGUOUS_COMPLETION" => "Có nhiều completion trong cùng ngày; cần đối soát lịch sử.",
        "PLAN_PAUSED" => "Kế hoạch đang tạm dừng.", "VEHICLE_ARCHIVED" => "Xe đang lưu trữ.",
        _ => "Kế hoạch cần được cấu hình baseline và mode rõ ràng."
    };
}
