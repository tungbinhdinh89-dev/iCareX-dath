using iCareX.Shared.Contracts.Records;

namespace iCareX.Application.Features.Records;

public interface IRecordService
{
    public const int MaximumReceiptUploadBytes = 5 * 1024 * 1024;
    Task<IReadOnlyList<FuelResponse>> FuelAsync(Guid actor, Guid vehicleId, CancellationToken ct);
    Task<IReadOnlyList<ServiceResponse>> ServicesAsync(Guid actor, Guid vehicleId, CancellationToken ct);
    Task<FuelResponse> WriteFuelAsync(Guid actor, Guid vehicleId, Guid? id, FuelWriteRequest request, CancellationToken ct);
    Task<ServiceResponse> WriteServiceAsync(Guid actor, Guid vehicleId, Guid? id, ServiceWriteRequest request, CancellationToken ct);
    Task DeleteAsync(Guid actor, Guid vehicleId, Guid id, bool fuel, long version, CancellationToken ct);
    Task<byte[]?> ReadReceiptAsync(Guid actor, Guid vehicleId, Guid id, bool fuel, CancellationToken ct);
    Task<ReceiptResponse> ReplaceReceiptAsync(Guid actor, Guid vehicleId, Guid id, bool fuel, long version, byte[]? data, string? contentType, CancellationToken ct);
}
