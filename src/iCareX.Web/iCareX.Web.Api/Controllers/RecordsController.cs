using System.Security.Claims;
using iCareX.Application.Features.Records;
using iCareX.Shared.Contracts.Records;
using iCareX.Web.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace iCareX.Web.Api.Controllers;

[ApiController, Authorize(Policy = "VerifiedAccount")]
[Route("api/v1/vehicles/{vehicleId:guid}")]
[ServiceFilter(typeof(VehicleCsrfFilter))]
public sealed class RecordsController(IRecordService records) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    [HttpGet("fuel-records")]
    public async Task<ActionResult<IReadOnlyList<FuelResponse>>> Fuel(Guid vehicleId, CancellationToken ct) => Ok(await records.FuelAsync(Actor, vehicleId, ct));
    [HttpGet("service-records")]
    public async Task<ActionResult<IReadOnlyList<ServiceResponse>>> Services(Guid vehicleId, CancellationToken ct) => Ok(await records.ServicesAsync(Actor, vehicleId, ct));
    [HttpPost("fuel-records")]
    public async Task<ActionResult<FuelResponse>> CreateFuel(Guid vehicleId, FuelWriteRequest request, CancellationToken ct)
    {
        var result = await records.WriteFuelAsync(Actor, vehicleId, null, request, ct);
        return Created($"/api/v1/vehicles/{vehicleId}/fuel-records", result);
    }
    [HttpPut("fuel-records/{id:guid}")]
    public async Task<ActionResult<FuelResponse>> UpdateFuel(Guid vehicleId, Guid id, FuelWriteRequest request, CancellationToken ct) => Ok(await records.WriteFuelAsync(Actor, vehicleId, id, request, ct));
    [HttpPost("service-records")]
    public async Task<ActionResult<ServiceResponse>> CreateService(Guid vehicleId, ServiceWriteRequest request, CancellationToken ct)
    {
        var result = await records.WriteServiceAsync(Actor, vehicleId, null, request, ct);
        return Created($"/api/v1/vehicles/{vehicleId}/service-records", result);
    }
    [HttpPut("service-records/{id:guid}")]
    public async Task<ActionResult<ServiceResponse>> UpdateService(Guid vehicleId, Guid id, ServiceWriteRequest request, CancellationToken ct) => Ok(await records.WriteServiceAsync(Actor, vehicleId, id, request, ct));
    [HttpDelete("fuel-records/{id:guid}")]
    public async Task<IActionResult> DeleteFuel(Guid vehicleId, Guid id, [FromQuery] long version, CancellationToken ct)
    {
        await records.DeleteAsync(Actor, vehicleId, id, true, version, ct); return NoContent();
    }
    [HttpDelete("service-records/{id:guid}")]
    public async Task<IActionResult> DeleteService(Guid vehicleId, Guid id, [FromQuery] long version, CancellationToken ct)
    {
        await records.DeleteAsync(Actor, vehicleId, id, false, version, ct); return NoContent();
    }
    [HttpGet("fuel-records/{id:guid}/receipt")]
    public Task<IActionResult> FuelReceipt(Guid vehicleId, Guid id, CancellationToken ct) => ReadReceipt(vehicleId, id, true, ct);
    [HttpGet("service-records/{id:guid}/receipt")]
    public Task<IActionResult> ServiceReceipt(Guid vehicleId, Guid id, CancellationToken ct) => ReadReceipt(vehicleId, id, false, ct);
    [HttpPost("fuel-records/{id:guid}/receipt")]
    [RequestSizeLimit(IRecordService.MaximumReceiptUploadBytes + 65536)]
    [RequestFormLimits(MultipartBodyLengthLimit = IRecordService.MaximumReceiptUploadBytes + 65536)]
    public Task<IActionResult> UploadFuelReceipt(Guid vehicleId, Guid id, [FromForm] IFormFile file, [FromForm] long version, CancellationToken ct) => UploadReceipt(vehicleId, id, true, file, version, ct);
    [HttpPost("service-records/{id:guid}/receipt")]
    [RequestSizeLimit(IRecordService.MaximumReceiptUploadBytes + 65536)]
    [RequestFormLimits(MultipartBodyLengthLimit = IRecordService.MaximumReceiptUploadBytes + 65536)]
    public Task<IActionResult> UploadServiceReceipt(Guid vehicleId, Guid id, [FromForm] IFormFile file, [FromForm] long version, CancellationToken ct) => UploadReceipt(vehicleId, id, false, file, version, ct);
    [HttpDelete("fuel-records/{id:guid}/receipt")]
    public async Task<ActionResult<ReceiptResponse>> DeleteFuelReceipt(Guid vehicleId, Guid id, [FromQuery] long version, CancellationToken ct) =>
        Ok(await records.ReplaceReceiptAsync(Actor, vehicleId, id, true, version, null, null, ct));
    [HttpDelete("service-records/{id:guid}/receipt")]
    public async Task<ActionResult<ReceiptResponse>> DeleteServiceReceipt(Guid vehicleId, Guid id, [FromQuery] long version, CancellationToken ct) =>
        Ok(await records.ReplaceReceiptAsync(Actor, vehicleId, id, false, version, null, null, ct));

    private async Task<IActionResult> ReadReceipt(Guid vehicleId, Guid id, bool fuel, CancellationToken ct)
    {
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers.XContentTypeOptions = "nosniff";
        var data = await records.ReadReceiptAsync(Actor, vehicleId, id, fuel, ct);
        return data is null ? NotFound() : File(data, "image/jpeg");
    }

    private async Task<IActionResult> UploadReceipt(Guid vehicleId, Guid id, bool fuel, IFormFile? file, long version, CancellationToken ct)
    {
        if (file is null || Request.Form.Files.Count != 1)
            return BadRequest(new ProblemDetails { Title = "Chỉ gửi một ảnh hóa đơn trong trường file." });
        if (file.Length > IRecordService.MaximumReceiptUploadBytes)
            return StatusCode(413, new ProblemDetails { Title = "Ảnh hóa đơn không được vượt 5 MB.", Status = 413 });
        using var stream = new MemoryStream();
        await file.CopyToAsync(stream, ct);
        var result = await records.ReplaceReceiptAsync(Actor, vehicleId, id, fuel, version, stream.ToArray(), file.ContentType, ct);
        return Ok(result);
    }
}
