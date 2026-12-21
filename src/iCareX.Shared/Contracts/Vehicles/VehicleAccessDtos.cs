using System.Text.Json.Serialization;

namespace iCareX.Shared.Contracts.Vehicles;

public sealed record VehiclePermissionGrant(string Code, string Scope);

public sealed record VehiclePermissionsResponse(
    Guid VehicleId, string Role, string AccessType, bool IsArchived,
    IReadOnlyCollection<VehiclePermissionGrant> Permissions);

public sealed record CurrentUserPermissionsResponse(
    Guid UserId, IReadOnlyCollection<string> GlobalRoles,
    IReadOnlyCollection<VehiclePermissionsResponse> Vehicles);

public sealed record VehicleMemberResponse(
    Guid UserId, string Name, string Role, DateTimeOffset JoinedAtUtc, long Version);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdateVehicleMemberRequest(string Role, long Version);

public sealed record VehicleInvitationResponse(Guid Id, Guid VehicleId, string VehicleName,
    string Role, string Status, DateTimeOffset ExpiresAtUtc, long Version,
    string InvitedEmail, string InvitedByName, string? VehiclePlate, DateTimeOffset? ResendAvailableAtUtc);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ResendVehicleInvitationRequest(long Version);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateVehicleInvitationRequest(string Email, string Role);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record InvitationTokenRequest(string Token);

public sealed record VehicleOwnershipTransferResponse(
    Guid Id,
    Guid VehicleId,
    string VehicleName,
    string? VehiclePlate,
    Guid FromUserId,
    string FromUserName,
    Guid ToUserId,
    string ToUserName,
    string Status,
    DateTimeOffset ExpiresAtUtc,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset? RespondedAtUtc,
    long Version);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateOwnershipTransferRequest(Guid ToUserId);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record RespondOwnershipTransferRequest(long Version);
