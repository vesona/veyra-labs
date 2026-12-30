using VeyraLabs.Api;

namespace VeyraLabs.Tests;

public class ConsoleLinesTests
{
    [Fact]
    public void Redirected_output_has_no_color() => Assert.False(ConsoleLines.Colors(redirected: true));
}
