namespace iCareX.Domain.Entities;

public sealed class RecordReceipt
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid VehicleId { get; set; }
    public Guid? FuelEntryId { get; set; }
    public Guid? MaintenanceRecordId { get; set; }
    public byte[] ImageData { get; set; } = [];
    public Guid UploadedByUserId { get; set; }
    public DateTimeOffset UploadedAtUtc { get; set; }
}
