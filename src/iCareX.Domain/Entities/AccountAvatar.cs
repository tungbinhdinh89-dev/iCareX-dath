namespace iCareX.Domain.Entities;

public sealed class AccountAvatar
{
    public Guid AccountId { get; set; }
    public byte[] ImageData { get; set; } = [];
}
