using iCareX.Domain.Common;
using Xunit;

namespace iCareX.UnitTests;

public sealed class ReminderEmailRulesTests
{
    [Theory]
    [InlineData(null, false)]
    [InlineData("not-an-email", false)]
    [InlineData("owner@demo.icarex.test", false)]
    [InlineData("OWNER@DEMO.ICAREX.TEST.", false)]
    [InlineData("owner@example.com", false)]
    [InlineData("owner@sample.invalid", false)]
    [InlineData("owner@localhost", false)]
    [InlineData("owner@machine.local", false)]
    [InlineData("owner@customer-mail.com", true)]
    [InlineData("owner@customer-mail.vn", true)]
    public void ReservedTestMailboxesNeverProduceExternalEmail(string? address, bool expected) =>
        Assert.Equal(expected, ReminderEmailRules.IsExternalMailbox(address));
}
