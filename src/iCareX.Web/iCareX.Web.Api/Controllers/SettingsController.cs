using System.Security.Claims;
using iCareX.Application.Features.Identity.Contracts;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Shared.Contracts.Identity;
using iCareX.Web.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace iCareX.Web.Api.Controllers;

[ApiController, Authorize(Policy = "VerifiedAccount")]
[Route("api/v1/settings")]
[ServiceFilter(typeof(VehicleCsrfFilter))]
public sealed class SettingsController(IUserSettingsService settings) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    [HttpGet]
    public async Task<ActionResult<UserSettingsResponse>> Get(CancellationToken ct) =>
        Ok(await settings.GetAsync(Actor, ct));

    [HttpPut]
    public async Task<ActionResult<UserSettingsResponse>> Update(UpdateUserSettingsRequest request, CancellationToken ct)
    {
        try
        {
            return Ok(await settings.UpdateAsync(Actor, request, ct));
        }
        catch (VehicleValidationException exception)
        {
            return BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]>
            {
                ["settings"] = exception.Errors.ToArray()
            }));
        }
        catch (VehicleConflictException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Settings conflict.",
                Detail = exception.Message
            });
        }
    }
}
