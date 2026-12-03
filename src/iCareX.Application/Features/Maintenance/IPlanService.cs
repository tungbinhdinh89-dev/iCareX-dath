using iCareX.Shared.Contracts.Maintenance;

namespace iCareX.Application.Features.Maintenance;

public interface IPlanService
{
    Task<IReadOnlyList<PlanResponse>> ListAsync(Guid actor, Guid vehicleId, CancellationToken ct);
    Task<PlanResponse> GetAsync(Guid actor, Guid vehicleId, Guid id, CancellationToken ct);
    Task<PlanResponse> WriteAsync(Guid actor, Guid vehicleId, Guid? id, PlanWriteRequest request, CancellationToken ct);
    Task<PlanResponse> PauseAsync(Guid actor, Guid vehicleId, Guid id, bool paused, long version, CancellationToken ct);
    Task DeleteAsync(Guid actor, Guid vehicleId, Guid id, long version, CancellationToken ct);
    Task<PlanEvaluationResponse> EvaluateAsync(Guid actor, Guid vehicleId, Guid id, CancellationToken ct);
}
