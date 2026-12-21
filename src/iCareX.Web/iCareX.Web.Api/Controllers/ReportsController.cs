using System.Security.Claims;
using iCareX.Application.Features.Reports;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Shared.Contracts.Reports;
using iCareX.Web.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace iCareX.Web.Api.Controllers;

[ApiController, Authorize(Policy = "VerifiedAccount")]
[ServiceFilter(typeof(VehicleCsrfFilter))]
public sealed class ReportsController(IReportService reports) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    [HttpGet("api/v1/activities")]
    public async Task<ActionResult<ActivityPageResponse>> Activities(
        [FromQuery] Guid? vehicleId = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] string? kind = null,
        [FromQuery] string? q = null,
        [FromQuery] bool includeArchived = false,
        [FromQuery] string? order = "desc",
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        try
        {
            var result = await reports.ActivitiesAsync(
                Actor,
                new ActivityQuery(vehicleId, from, to, kind, q, includeArchived, order, page, pageSize),
                ct);
            return Ok(result);
        }
        catch (VehicleNotFoundException) { return NotFound(); }
        catch (VehicleValidationException exception)
        {
            return BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]>
            {
                ["query"] = exception.Errors.ToArray()
            }));
        }
    }

    [HttpGet("api/v1/reports/summary")]
    public async Task<ActionResult<ReportSummaryResponse>> Summary(
        [FromQuery] Guid? vehicleId = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] bool includeArchived = false,
        CancellationToken ct = default)
    {
        try
        {
            var result = await reports.SummaryAsync(
                Actor,
                new ReportSummaryQuery(vehicleId, from, to, includeArchived),
                ct);
            return Ok(result);
        }
        catch (VehicleNotFoundException) { return NotFound(); }
        catch (VehicleValidationException exception)
        {
            return BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]>
            {
                ["query"] = exception.Errors.ToArray()
            }));
        }
    }
}
