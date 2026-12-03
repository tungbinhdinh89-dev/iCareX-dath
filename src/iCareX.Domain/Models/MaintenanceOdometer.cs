using iCareX.Domain.Enums;

namespace iCareX.Domain.Models;

public sealed record MaintenanceOdometer(decimal? Value, DateOnly? Date, OdometerUnit Unit = OdometerUnit.Kilometres, DateTimeOffset? UpdatedAtUtc = null);
