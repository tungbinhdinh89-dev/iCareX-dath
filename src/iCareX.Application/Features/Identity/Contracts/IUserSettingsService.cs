using iCareX.Shared.Contracts.Identity;

namespace iCareX.Application.Features.Identity.Contracts;

public interface IUserSettingsService
{
    Task<UserSettingsResponse> GetAsync(Guid accountId, CancellationToken ct);
    Task<UserSettingsResponse> UpdateAsync(Guid accountId, UpdateUserSettingsRequest request, CancellationToken ct);
}
