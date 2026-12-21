using iCareX.Shared.Contracts.Vehicles;

namespace iCareX.Application.Features.Authorization.Contracts;

public interface IVehicleOwnershipTransferService
{
    Task<IReadOnlyCollection<VehicleOwnershipTransferResponse>> ListByVehicleAsync(Guid actorId, Guid vehicleId, CancellationToken ct);
    Task<IReadOnlyCollection<VehicleOwnershipTransferResponse>> InboxAsync(Guid actorId, CancellationToken ct);
    Task<VehicleOwnershipTransferResponse> InitiateAsync(Guid actorId, Guid vehicleId, CreateOwnershipTransferRequest request, CancellationToken ct);
    Task CancelAsync(Guid actorId, Guid vehicleId, Guid transferId, long version, CancellationToken ct);
    Task RespondAsync(Guid actorId, Guid transferId, bool accept, long version, CancellationToken ct);
}
