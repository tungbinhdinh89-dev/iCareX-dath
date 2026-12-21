using iCareX.Shared.Contracts.Reports;

namespace iCareX.Application.Features.Reports;

public sealed record ActivityQuery(
    Guid? VehicleId,
    DateOnly? From,
    DateOnly? To,
    string? Kind,
    string? Query,
    bool IncludeArchived,
    string? Order,
    int Page,
    int PageSize);

public sealed record ReportSummaryQuery(
    Guid? VehicleId,
    DateOnly? From,
    DateOnly? To,
    bool IncludeArchived);

public interface IReportService
{
    Task<ActivityPageResponse> ActivitiesAsync(Guid actor, ActivityQuery query, CancellationToken ct);
    Task<ReportSummaryResponse> SummaryAsync(Guid actor, ReportSummaryQuery query, CancellationToken ct);
}
