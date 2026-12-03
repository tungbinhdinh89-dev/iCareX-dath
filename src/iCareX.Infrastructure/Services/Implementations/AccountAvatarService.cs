using iCareX.Application.Abstractions;
using iCareX.Application.Features.Identity.Contracts;
using iCareX.Domain.Entities;
using iCareX.Infrastructure.Persistence;
using iCareX.Shared.Contracts.Identity;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;

namespace iCareX.Infrastructure.Services.Implementations;

public sealed class AccountAvatarService(GarageDbContext db, IBusinessClock clock) : IAccountAvatarService
{
    public Task<byte[]?> ReadAsync(Guid actor, CancellationToken ct) => db.AccountAvatars.AsNoTracking()
        .Where(a => a.AccountId == actor).Select(a => a.ImageData).SingleOrDefaultAsync(ct);

    public async Task<AvatarResponse?> ReplaceAsync(Guid actor, Guid sessionId, byte[]? data, string? contentType, CancellationToken ct)
    {
        var normalized = data is null ? null : Normalize(data, contentType, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Same lock order as account-security mutations. Recheck session/status under the user lock.
        var user = await db.Users.FromSqlInterpolated($"SELECT * FROM \"AspNetUsers\" WHERE \"Id\" = {actor} FOR UPDATE").SingleOrDefaultAsync(ct);
        if (user is null || user.LockoutEnabled && user.LockoutEnd > clock.UtcNow ||
            !await db.Sessions.AnyAsync(s => s.Id == sessionId && s.AccountId == actor && s.RevokedAtUtc == null && s.ExpiresAtUtc > clock.UtcNow, ct)) return null;
        var account = await db.Accounts.FromSqlInterpolated($"SELECT * FROM accounts WHERE \"Id\" = {actor} FOR UPDATE").SingleOrDefaultAsync(ct);
        if (account is null) return null;
        var image = await db.AccountAvatars.SingleOrDefaultAsync(a => a.AccountId == actor, ct);
        if (normalized is null)
        {
            if (image is not null) db.AccountAvatars.Remove(image);
            account.AvatarRevision = null;
        }
        else
        {
            if (image is null) { image = new AccountAvatar { AccountId = actor }; db.AccountAvatars.Add(image); }
            image.ImageData = normalized;
            account.AvatarRevision = Guid.NewGuid();
        }
        account.UpdatedAtUtc = clock.UtcNow;
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return new(account.AvatarRevision is { } revision ? $"/api/v1/auth/me/avatar?v={revision:N}" : null);
    }

    private static byte[] Normalize(byte[] data, string? contentType, CancellationToken ct)
    {
        if (data.Length is 0 or > IAccountAvatarService.MaximumUploadBytes)
            throw new AuthValidationException(["Ảnh phải lớn hơn 0 và không vượt 2 MB."]);
        if (contentType is not ("image/jpeg" or "image/png" or "image/webp"))
            throw new AuthValidationException(["Chỉ nhận ảnh JPEG, PNG hoặc WebP."]);
        ct.ThrowIfCancellationRequested();
        using var encoded = SKData.CreateCopy(data);
        using var codec = SKCodec.Create(encoded);
        if (codec is null) throw new AuthValidationException(["File không phải ảnh được hỗ trợ."]);
        var expected = codec.EncodedFormat switch { SKEncodedImageFormat.Jpeg => "image/jpeg", SKEncodedImageFormat.Png => "image/png", SKEncodedImageFormat.Webp => "image/webp", _ => null };
        if (expected != contentType) throw new AuthValidationException(["Nội dung ảnh không khớp định dạng đã gửi."]);
        var info = codec.Info;
        if (info.Width <= 0 || info.Height <= 0 || info.Width > 8192 || info.Height > 8192 || (long)info.Width * info.Height > 16_000_000)
            throw new AuthValidationException(["Ảnh tối đa 16 triệu điểm ảnh, mỗi chiều không quá 8192 px."]);
        using var bitmap = new SKBitmap(new SKImageInfo(info.Width, info.Height, SKColorType.Rgba8888, SKAlphaType.Premul));
        if (codec.GetPixels(bitmap.Info, bitmap.GetPixels()) != SKCodecResult.Success)
            throw new AuthValidationException(["Ảnh bị hỏng hoặc không thể đọc."]);
        using var output = new SKBitmap(512, 512);
        using (var canvas = new SKCanvas(output))
        {
            canvas.Clear(SKColors.White); canvas.Translate(256, 256);
            switch (codec.EncodedOrigin)
            {
                case SKEncodedOrigin.TopRight: canvas.Scale(-1, 1); break;
                case SKEncodedOrigin.BottomRight: canvas.RotateDegrees(180); break;
                case SKEncodedOrigin.BottomLeft: canvas.Scale(1, -1); break;
                case SKEncodedOrigin.LeftTop: canvas.RotateDegrees(90); canvas.Scale(1, -1); break;
                case SKEncodedOrigin.RightTop: canvas.RotateDegrees(90); break;
                case SKEncodedOrigin.RightBottom: canvas.RotateDegrees(90); canvas.Scale(-1, 1); break;
                case SKEncodedOrigin.LeftBottom: canvas.RotateDegrees(270); break;
            }
            var side = Math.Min(info.Width, info.Height);
            var left = (info.Width - side) / 2f; var top = (info.Height - side) / 2f;
            using var image = SKImage.FromBitmap(bitmap);
            canvas.DrawImage(image, new SKRect(left, top, left + side, top + side), new SKRect(-256, -256, 256, 256), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        }
        using var normalized = SKImage.FromBitmap(output);
        using var jpeg = normalized.Encode(SKEncodedImageFormat.Jpeg, 85);
        ct.ThrowIfCancellationRequested();
        return jpeg.ToArray();
    }
}
