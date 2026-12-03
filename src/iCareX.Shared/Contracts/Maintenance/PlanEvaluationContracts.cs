namespace iCareX.Shared.Contracts.Maintenance;

public sealed record PlanEvaluationResponse(Guid PlanId, string Status, string? TimeStatus, string? DistanceStatus,
    string Reason, IReadOnlyList<string> ReasonCodes, DateOnly? DueDate, decimal? DueOdo, string OdometerUnit,
    int? RemainingDays, decimal? RemainingKm, DateOnly? AnchorDate, decimal? AnchorOdo, Guid? CompletionId,
    DateOnly? LastOdoDate, DateTimeOffset? LastOdoUpdatedAtUtc, bool IsOdoStale, bool IsPaused, bool IsArchived,
    DateTimeOffset EvaluatedAtUtc, DateOnly EvaluationDate, int StaleOdoDays);
