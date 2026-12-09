using System.Net.Mail;

namespace iCareX.Domain.Common;

public static class ReminderEmailRules
{
    // Keep seeded/test mailboxes in the in-app inbox without attempting external SMTP delivery.
    public static bool IsExternalMailbox(string? address)
    {
        if (string.IsNullOrWhiteSpace(address) || !MailAddress.TryCreate(address.Trim(), out var mail)
            || !string.Equals(mail.Address, address.Trim(), StringComparison.OrdinalIgnoreCase)) return false;
        var host = mail.Host.TrimEnd('.').ToLowerInvariant();
        if (!host.Contains('.')) return false;
        string[] reserved = ["test", "invalid", "localhost", "example", "local", "example.com", "example.net", "example.org"];
        return !reserved.Any(domain => host == domain || host.EndsWith("." + domain, StringComparison.Ordinal));
    }
}
