namespace iCareX.Domain.Entities;

public sealed class VehicleOwnershipTransfer : AuditedEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid VehicleId { get; set; }
    public Guid FromUserId { get; set; }
    public Guid ToUserId { get; set; }
    public VehicleOwnershipTransferStatus Status { get; set; } = VehicleOwnershipTransferStatus.Pending;
    public DateTimeOffset ExpiresAtUtc { get; set; }
    public DateTimeOffset? RespondedAtUtc { get; set; }
}
