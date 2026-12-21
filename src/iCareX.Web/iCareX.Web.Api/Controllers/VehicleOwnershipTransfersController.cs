using System.Security.Claims;
using iCareX.Application.Features.Authorization.Contracts;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Domain.Authorization;
using iCareX.Shared.Contracts.Vehicles;
using iCareX.Web.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace iCareX.Web.Api.Controllers;

[ApiController, Authorize(Policy = "VerifiedAccount")]
[ServiceFilter(typeof(VehicleCsrfFilter))]
[EnableRateLimiting("auth-actions")]
public sealed class VehicleOwnershipTransfersController(IVehicleOwnershipTransferService transfers) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    [HttpGet("api/v1/vehicles/{vehicleId:guid}/ownership-transfers")]
    [Authorize(Policy = VehiclePermissions.MemberRead)]
    public async Task<ActionResult<IReadOnlyCollection<VehicleOwnershipTransferResponse>>> ListByVehicle(
        Guid vehicleId, CancellationToken ct) =>
        Ok(await transfers.ListByVehicleAsync(Actor, vehicleId, ct));

    [HttpPost("api/v1/vehicles/{vehicleId:guid}/ownership-transfers")]
    [Authorize(Policy = VehiclePermissions.OwnershipTransfer)]
    public async Task<ActionResult<VehicleOwnershipTransferResponse>> Initiate(
        Guid vehicleId, CreateOwnershipTransferRequest request, CancellationToken ct)
    {
        try
        {
            var result = await transfers.InitiateAsync(Actor, vehicleId, request, ct);
            return Created($"/api/v1/vehicles/{vehicleId}/ownership-transfers/{result.Id}", result);
        }
        catch (VehicleValidationException ex) { return BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]> { ["transfer"] = ex.Errors.ToArray() })); }
        catch (VehicleConflictException ex) { return Conflict(new ProblemDetails { Title = "Ownership transfer conflict.", Detail = ex.Message }); }
    }

    [HttpDelete("api/v1/vehicles/{vehicleId:guid}/ownership-transfers/{transferId:guid}")]
    [Authorize(Policy = VehiclePermissions.OwnershipTransfer)]
    public async Task<IActionResult> Cancel(
        Guid vehicleId, Guid transferId, [FromQuery] long version, CancellationToken ct)
    {
        try
        {
            await transfers.CancelAsync(Actor, vehicleId, transferId, version, ct);
            return NoContent();
        }
        catch (VehicleNotFoundException) { return NotFound(); }
        catch (VehicleConflictException ex) { return Conflict(new ProblemDetails { Title = "Ownership transfer conflict.", Detail = ex.Message }); }
    }

    [HttpGet("api/v1/ownership-transfers/inbox")]
    public async Task<ActionResult<IReadOnlyCollection<VehicleOwnershipTransferResponse>>> Inbox(CancellationToken ct) =>
        Ok(await transfers.InboxAsync(Actor, ct));

    [HttpPost("api/v1/ownership-transfers/{transferId:guid}/accept")]
    public Task<IActionResult> Accept(Guid transferId, RespondOwnershipTransferRequest request, CancellationToken ct) =>
        Respond(transferId, true, request.Version, ct);

    [HttpPost("api/v1/ownership-transfers/{transferId:guid}/reject")]
    public Task<IActionResult> Reject(Guid transferId, RespondOwnershipTransferRequest request, CancellationToken ct) =>
        Respond(transferId, false, request.Version, ct);

    private async Task<IActionResult> Respond(Guid transferId, bool accept, long version, CancellationToken ct)
    {
        try
        {
            await transfers.RespondAsync(Actor, transferId, accept, version, ct);
            return NoContent();
        }
        catch (VehicleNotFoundException) { return NotFound(); }
        catch (VehicleAccessDeniedException) { return Forbid(); }
        catch (VehicleConflictException ex) { return Conflict(new ProblemDetails { Title = "Ownership transfer conflict.", Detail = ex.Message }); }
    }
}
