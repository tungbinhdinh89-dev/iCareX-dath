using iCareX.Domain.Entities;
using iCareX.Domain.Exceptions;

namespace iCareX.Domain.Common;

public static class MaintenanceCompletionRules
{
    public static void Validate(MaintenancePlan plan, Guid vehicleId, DateOnly date, decimal odo)
    {
        if (plan.VehicleId != vehicleId)
            Fail("Kế hoạch không thuộc phương tiện của dịch vụ.");
        if (plan.Mode is not ("Time" or "Distance" or "Either") ||
            plan.BaselineMeaning is not ("TrackingStart" or "LastMaintenance"))
            Fail("Cần cấu hình kế hoạch cũ trước khi liên kết completion.");
        if (plan.BaselineDate is { } baselineDate && date < baselineDate ||
            plan.BaselineOdo is { } baselineOdo && odo < baselineOdo)
            Fail("Ngày hoặc ODO completion không được trước baseline của kế hoạch.");
    }

    private static void Fail(string message) => throw new RuleViolation("VALIDATION", message);
}
