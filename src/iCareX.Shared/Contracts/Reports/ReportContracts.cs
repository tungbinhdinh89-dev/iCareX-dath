namespace iCareX.Shared.Contracts.Reports;

public sealed record ActivityServiceItemResponse(
    Guid Id,
    string Type,
    string Title,
    decimal Cost,
    Guid? PlanId);

public sealed record ActivityItemResponse(
    Guid Id,
    Guid VehicleId,
    string VehicleName,
    string VehiclePlate,
    string OdometerUnit,
    bool VehicleIsArchived,
    string Kind,
    string Title,
    DateOnly Date,
    decimal Odo,
    decimal Cost,
    decimal Liters,
    string Note,
    long Version,
    Guid CreatedByUserId,
    IReadOnlyList<ActivityServiceItemResponse>? Items = null,
    string? ReceiptUrl = null);

public sealed record ActivityPageResponse(
    IReadOnlyList<ActivityItemResponse> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int TotalPages,
    decimal TotalCost,
    decimal TotalLiters);

public sealed record VehicleCostBreakdownResponse(
    Guid VehicleId,
    string VehicleName,
    string VehiclePlate,
    bool IsArchived,
    decimal FuelCost,
    decimal ServiceCost,
    decimal TotalCost,
    decimal Liters,
    int TransactionCount);

public sealed record MonthlyCostPointResponse(
    string Month,
    decimal FuelCost,
    decimal ServiceCost,
    decimal TotalCost,
    decimal Liters,
    decimal DistanceKm);

public sealed record ReportSummaryResponse(
    decimal TotalCost,
    decimal FuelCost,
    decimal ServiceCost,
    decimal TotalLiters,
    decimal DistanceKm,
    int FuelCount,
    int ServiceCount,
    int TransactionCount,
    int OdoCount,
    IReadOnlyList<VehicleCostBreakdownResponse> ByVehicle,
    IReadOnlyList<MonthlyCostPointResponse> ByMonth);
