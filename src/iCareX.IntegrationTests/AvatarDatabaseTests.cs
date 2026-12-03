using System.Net;
using System.Net.Http.Json;
using System.Net.Http.Headers;
using iCareX.Application.Features.Identity.Contracts;
using iCareX.Infrastructure.Persistence;
using iCareX.Infrastructure.Services.Implementations;
using iCareX.Shared.Contracts.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SkiaSharp;
using Xunit;

namespace iCareX.IntegrationTests;

public sealed partial class DatabaseTests
{
    private static byte[] AvatarImage(SKColor? color = null, SKEncodedImageFormat format = SKEncodedImageFormat.Png, int width = 40, int height = 20)
    {
        using var bitmap = new SKBitmap(width, height); bitmap.Erase(color ?? SKColors.Green);
        using var image = SKImage.FromBitmap(bitmap); using var data = image.Encode(format, 90);
        return data.ToArray();
    }
    private static MultipartFormDataContent AvatarBody(byte[] data, string mime = "image/png", string filename = "../../avatar.png")
    {
        var form = new MultipartFormDataContent(); var content = new ByteArrayContent(data);
        content.Headers.ContentType = new MediaTypeHeaderValue(mime); form.Add(content, "file", filename); return form;
    }
    private static async Task<AccountResponse> AvatarLogin(HttpClient client)
    {
        var email = $"{Guid.NewGuid():N}@example.test";
        const string password = "AvatarPassword@123";
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/api/v1/auth/register", new { name = "Avatar original", email, password, phone = "" })).StatusCode);
        var response = await client.PostAsJsonAsync("/api/v1/auth/login", new { email, password });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AccountResponse>())!;
    }

    [Fact]
    public async Task AvatarUploadReplaceReloadDeleteAreOwnAtomicAndPreserveProfile()
    {
        using var host = SecurityHost(new CapturedEmail()); using var client = await SecurityClient(host);
        var account = await AvatarLogin(client); Assert.Null(account.AvatarUrl);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/v1/auth/me/avatar")).StatusCode);
        using var upload = AvatarBody(AvatarImage());
        var result = await client.PostAsync("/api/v1/auth/me/avatar", upload);
        Assert.Equal(HttpStatusCode.OK, result.StatusCode);
        var avatar = (await result.Content.ReadFromJsonAsync<AvatarResponse>())!;
        var read = await client.GetAsync(avatar.AvatarUrl);
        Assert.Equal(HttpStatusCode.OK, read.StatusCode); Assert.Equal("image/jpeg", read.Content.Headers.ContentType!.MediaType);
        Assert.True(read.Headers.CacheControl!.NoStore); Assert.Contains("nosniff", read.Headers.GetValues("X-Content-Type-Options"));
        using var decoded = SKBitmap.Decode(await read.Content.ReadAsByteArrayAsync()); Assert.Equal(512, decoded.Width); Assert.Equal(512, decoded.Height);
        var me = (await client.GetFromJsonAsync<AccountResponse>("/api/v1/auth/me"))!;
        Assert.Equal(avatar.AvatarUrl, me.AvatarUrl); Assert.Equal(account.Name, me.Name); Assert.Equal(account.Email, me.Email); Assert.Equal(account.Roles, me.Roles);
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync("/api/v1/auth/me", new { name = "Profile edited", phone = "0912345678" })).StatusCode);
        Assert.Equal(avatar.AvatarUrl, (await client.GetFromJsonAsync<AccountResponse>("/api/v1/auth/me"))!.AvatarUrl);
        using var other = await SecurityClient(host); var otherAccount = await AvatarLogin(other);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(avatar.AvatarUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/v1/auth/{account.Id}/avatar")).StatusCode);
        using var replacement = AvatarBody(AvatarImage(SKColors.Red, SKEncodedImageFormat.Webp), "image/webp");
        var changed = (await (await client.PostAsync("/api/v1/auth/me/avatar", replacement)).Content.ReadFromJsonAsync<AvatarResponse>())!;
        Assert.NotEqual(avatar.AvatarUrl, changed.AvatarUrl);
        using var jpegReplacement = AvatarBody(AvatarImage(SKColors.Blue, SKEncodedImageFormat.Jpeg), "image/jpeg");
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/v1/auth/me/avatar", jpegReplacement)).StatusCode);
        await using (var db = Context())
        {
            Assert.Single(await db.AccountAvatars.ToArrayAsync());
            Assert.Null((await db.Accounts.SingleAsync(a => a.Id == otherAccount.Id)).AvatarRevision);
            Assert.Equal("Profile edited", (await db.Accounts.SingleAsync(a => a.Id == account.Id)).Name);
        }
        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync("/api/v1/auth/me/avatar")).StatusCode);
        Assert.Null((await client.GetFromJsonAsync<AccountResponse>("/api/v1/auth/me"))!.AvatarUrl);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(changed.AvatarUrl)).StatusCode);
        await using (var db = Context()) Assert.Empty(await db.AccountAvatars.ToArrayAsync());
    }

    [Fact]
    public async Task AvatarRejectsBadImageMimeDimensionsSizeCsrfAndInjectedAccountWithoutChangingOldImage()
    {
        using var host = SecurityHost(new CapturedEmail()); using var client = await SecurityClient(host);
        await AvatarLogin(client);
        using var valid = AvatarBody(AvatarImage());
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/v1/auth/me/avatar", valid)).StatusCode);
        var before = (await client.GetFromJsonAsync<AccountResponse>("/api/v1/auth/me"))!.AvatarUrl;
        var cases = new[] { (Array.Empty<byte>(), "image/png"), ("<svg><script/></svg>"u8.ToArray(), "image/jpeg"),
            (AvatarImage(), "image/jpeg"), (AvatarImage(), "text/html"), (AvatarImage(width:8193,height:1), "image/png"),
            (AvatarImage()[..24], "image/png") };
        foreach (var (data, mime) in cases)
        {
            using var body = AvatarBody(data, mime);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/api/v1/auth/me/avatar", body)).StatusCode);
        }
        using (var oversized = AvatarBody(new byte[IAccountAvatarService.MaximumUploadBytes + 1]))
            Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await client.PostAsync("/api/v1/auth/me/avatar", oversized)).StatusCode);
        using (var injected = AvatarBody(AvatarImage()))
        {
            injected.Add(new StringContent(Guid.NewGuid().ToString()), "accountId");
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/api/v1/auth/me/avatar", injected)).StatusCode);
        }
        var csrf = client.DefaultRequestHeaders.GetValues("X-CSRF-TOKEN").Single();
        client.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
        using (var body = AvatarBody(AvatarImage())) Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/api/v1/auth/me/avatar", body)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.DeleteAsync("/api/v1/auth/me/avatar")).StatusCode);
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf);
        Assert.Equal(before, (await client.GetFromJsonAsync<AccountResponse>("/api/v1/auth/me"))!.AvatarUrl);
        using var anonymous = await SecurityClient(host);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(before)).StatusCode);
        using var anonBody = AvatarBody(AvatarImage());
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsync("/api/v1/auth/me/avatar", anonBody)).StatusCode);
    }

    [Fact]
    public async Task AvatarConcurrentReplacementsAndRollbackKeepOneImageAndRevision()
    {
        using var host = SecurityHost(new CapturedEmail()); using var client = await SecurityClient(host);
        var account = await AvatarLogin(client); Guid sid;
        await using (var db = Context()) sid = (await db.Sessions.SingleAsync(s => s.AccountId == account.Id)).Id;
        async Task<AvatarResponse?> Send(SKColor color)
        {
            await using var db = Context(); return await new AccountAvatarService(db, new CostClock()).ReplaceAsync(account.Id, sid, AvatarImage(color), "image/png", default);
        }
        var responses = await Task.WhenAll(Send(SKColors.Green), Send(SKColors.Blue));
        Assert.All(responses, Assert.NotNull);
        var before = (await client.GetFromJsonAsync<AccountResponse>("/api/v1/auth/me"))!.AvatarUrl;
        byte[] previous;
        await using (var db = Context()) previous = (await db.AccountAvatars.SingleAsync()).ImageData;
        await using (var failing = new GarageDbContext(new DbContextOptionsBuilder<GarageDbContext>().UseNpgsql(postgres.GetConnectionString()).AddInterceptors(new CostSaveFailure()).Options))
            await Assert.ThrowsAsync<InvalidOperationException>(() => new AccountAvatarService(failing, new CostClock()).ReplaceAsync(account.Id, sid, AvatarImage(SKColors.Red), "image/png", default));
        await using (var db = Context()) Assert.Equal(previous, (await db.AccountAvatars.SingleAsync()).ImageData);
        Assert.Equal(before, (await client.GetFromJsonAsync<AccountResponse>("/api/v1/auth/me"))!.AvatarUrl);
        await using (var failing = new GarageDbContext(new DbContextOptionsBuilder<GarageDbContext>().UseNpgsql(postgres.GetConnectionString()).AddInterceptors(new CostSaveFailure()).Options))
            await Assert.ThrowsAsync<InvalidOperationException>(() => new AccountAvatarService(failing, new CostClock()).ReplaceAsync(account.Id, sid, null, null, default));
        await using (var db = Context()) Assert.Equal(previous, (await db.AccountAvatars.SingleAsync()).ImageData);
        Assert.Equal(before, (await client.GetFromJsonAsync<AccountResponse>("/api/v1/auth/me"))!.AvatarUrl);
        await using (var db = Context()) await db.Sessions.Where(s => s.Id == sid).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAtUtc, DateTimeOffset.UtcNow));
        await using (var db = Context()) Assert.Null(await new AccountAvatarService(db, new CostClock()).ReplaceAsync(account.Id, sid, AvatarImage(), "image/png", default));
    }
}
