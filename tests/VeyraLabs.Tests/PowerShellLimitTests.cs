using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

/// <summary>The rule is told the times, so these do not depend on how fast or busy the computer is.</summary>
public sealed class PowerShellLimitTests
{
    [Theory]
    [InlineData(60, 2, PowerShellRunner.Limit.None)]
    [InlineData(21, 20, PowerShellRunner.Limit.Work)]
    [InlineData(120, 1, PowerShellRunner.Limit.Waiting)]
    public void A_slow_computer_does_not_stop_a_script_that_did_little(int running, int processor, PowerShellRunner.Limit limit) =>
        Assert.Equal(limit, PowerShellRunner.Reached(TimeSpan.FromSeconds(running), TimeSpan.FromSeconds(processor)));
}
