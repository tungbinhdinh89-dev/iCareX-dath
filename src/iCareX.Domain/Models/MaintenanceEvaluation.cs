using iCareX.Domain.Enums;

namespace iCareX.Domain.Models;

public sealed record MaintenanceEvaluation(
    MaintenanceStatus Status, MaintenanceStatus? TimeStatus, MaintenanceStatus? DistanceStatus,
    string Reason, IReadOnlyList<string> ReasonCodes, DateOnly? DueDate, decimal? DueOdo,
    int? RemainingDays, decimal? RemainingKm, DateOnly? AnchorDate, decimal? AnchorOdo,
    Guid? CompletionId, DateOnly? LastOdoDate, DateTimeOffset? LastOdoUpdatedAtUtc,
    bool IsOdoStale, bool IsPaused, bool IsArchived, DateTimeOffset EvaluatedAtUtc, DateOnly EvaluationDate);
