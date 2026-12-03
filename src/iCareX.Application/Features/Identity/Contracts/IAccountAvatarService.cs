using iCareX.Shared.Contracts.Identity;

namespace iCareX.Application.Features.Identity.Contracts;

public interface IAccountAvatarService
{
    const int MaximumUploadBytes = 2 * 1024 * 1024;
    Task<byte[]?> ReadAsync(Guid actor, CancellationToken ct);
    Task<AvatarResponse?> ReplaceAsync(Guid actor, Guid sessionId, byte[]? data, string? contentType, CancellationToken ct);
}
