namespace iCareX.Domain.Models;

public sealed record MaintenanceCompletion(Guid Id, Guid PlanId, Guid VehicleId, DateOnly Date, decimal? Odo, bool IsMaintenance = true);
