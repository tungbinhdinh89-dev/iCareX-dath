using System.Security.Claims;
using iCareX.Application.Features.Maintenance;
using iCareX.Shared.Contracts.Maintenance;
using iCareX.Web.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using iCareX.Application.Features.Vehicles.Contracts;

namespace iCareX.Web.Api.Controllers;

[ApiController, Authorize(Policy = "VerifiedAccount")]
[Route("api/v1/vehicles/{vehicleId:guid}/maintenance-plans")]
[ServiceFilter(typeof(VehicleCsrfFilter))]
public sealed class MaintenancePlansController(IPlanService plans) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<PlanResponse>>> List(Guid vehicleId, CancellationToken ct) => Ok(await plans.ListAsync(Actor, vehicleId, ct));
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<PlanResponse>> Get(Guid vehicleId, Guid id, CancellationToken ct) => Ok(await plans.GetAsync(Actor, vehicleId, id, ct));
    [HttpGet("{id:guid}/evaluation")]
    public async Task<ActionResult<PlanEvaluationResponse>> Evaluation(Guid vehicleId, Guid id, CancellationToken ct) => Ok(await plans.EvaluateAsync(Actor, vehicleId, id, ct));
    [HttpPost]
    public async Task<ActionResult<PlanResponse>> Create(Guid vehicleId, PlanWriteRequest request, CancellationToken ct)
    {
        var plan = await plans.WriteAsync(Actor, vehicleId, null, request, ct);
        return Created($"/api/v1/vehicles/{vehicleId}/maintenance-plans/{plan.Id}", plan);
    }
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<PlanResponse>> Update(Guid vehicleId, Guid id, PlanWriteRequest request, CancellationToken ct) => Ok(await plans.WriteAsync(Actor, vehicleId, id, request, ct));
    [HttpPost("{id:guid}/pause")]
    public async Task<ActionResult<PlanResponse>> Pause(Guid vehicleId, Guid id, PlanVersionRequest request, CancellationToken ct) => Ok(await plans.PauseAsync(Actor, vehicleId, id, true, RequiredVersion(request), ct));
    [HttpPost("{id:guid}/resume")]
    public async Task<ActionResult<PlanResponse>> Resume(Guid vehicleId, Guid id, PlanVersionRequest request, CancellationToken ct) => Ok(await plans.PauseAsync(Actor, vehicleId, id, false, RequiredVersion(request), ct));
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid vehicleId, Guid id, [FromQuery, BindRequired] long version, CancellationToken ct)
    { await plans.DeleteAsync(Actor, vehicleId, id, version, ct); return NoContent(); }
    private static long RequiredVersion(PlanVersionRequest request) => request.Version ?? throw new VehicleValidationException(["Version bắt buộc."]);
}
