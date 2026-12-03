using System.Text.Json.Serialization;

namespace iCareX.Shared.Contracts.Maintenance;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PlanWriteRequest(string Title, string Mode, string BaselineMeaning,
    DateOnly? BaselineDate, decimal? BaselineOdo, int? CycleMonths, decimal? CycleKm,
    int? ThresholdDays, decimal? ThresholdKm, long? Version);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PlanVersionRequest(long? Version);
public sealed record PlanResponse(Guid Id, Guid VehicleId, string Title, string? Mode,
    string? BaselineMeaning, DateOnly? BaselineDate, decimal? BaselineOdo, int? CycleMonths,
    decimal? CycleKm, int? ThresholdDays, decimal? ThresholdKm, bool IsPaused,
    bool LegacyNeedsConfiguration, DateOnly? LegacyDueDate, decimal? LegacyDueOdo, long Version);
