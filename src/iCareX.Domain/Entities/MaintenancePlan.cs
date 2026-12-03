namespace iCareX.Domain.Entities;

public sealed class MaintenancePlan : AuditedEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid VehicleId { get; set; }
    public string Title { get; set; } = "";
    public string NormalizedTitle { get; set; } = "";
    public string? Mode { get; set; }
    public string? BaselineMeaning { get; set; }
    public DateOnly? BaselineDate { get; set; }
    public decimal? BaselineOdo { get; set; }
    public int? CycleMonths { get; set; }
    public decimal? CycleKm { get; set; }
    public int? ThresholdDays { get; set; }
    public decimal? ThresholdKm { get; set; }
    public bool IsPaused { get; set; }
    public DateOnly DueDate { get; set; }
    public decimal DueOdo { get; set; }
    public decimal IntervalKm { get; set; }
    public int IntervalMonths { get; set; }
}
