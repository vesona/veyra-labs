using Veyra.Labs.Simulated;

namespace VeyraLabs.Tests;

/// <summary>The commands the desktop's programs run, on the simulated server they run them on.</summary>
public sealed class SimDesktopTests
{
    private static SimCommands Server() => new(new SimulatedLab().Machine) { Interactive = false };

    [Theory]
    [InlineData("sudo useradd -m -s /bin/bash amy")]
    [InlineData("sudo groupadd web")]
    [InlineData("getent group")]
    [InlineData("sudo nft -a list ruleset")]
    [InlineData("df -i")]
    [InlineData("sudo du -x -h --max-depth=1 '/'")]
    [InlineData("sudo ls -lAh '/etc'")]
    [InlineData("sudo find / -type f -size +10M 2>/dev/null | xargs -r sudo ls -lh")]
    [InlineData("sudo lsof +L1")]
    [InlineData("sudo ss -tulnp")]
    [InlineData("dig localhost")]
    [InlineData("nc -zv localhost 22")]
    [InlineData("echo \"192.168.10.9 printer\" | sudo tee -a /etc/hosts")]
    [InlineData("sudo sed -i 1d /etc/hosts")]
    public void A_programs_command_runs(string command)
    {
        var result = Server().Run(command);
        Assert.True(result.Code == 0, result.Error);
    }

    [Fact]
    public void Listing_the_firewall_again_changes_nothing()
    {
        var server = Server();
        server.Run("echo 'table inet t {\n chain input {\n  type filter hook input priority 0; policy accept;\n  tcp dport 23 drop\n }\n}' | sudo tee /tmp/rules >/dev/null; sudo nft -f /tmp/rules");
        var first = server.Run("sudo nft -a list ruleset").Output;
        Assert.Contains("# handle", first);
        var stamp = server.Desk().FileStamp;
        Assert.Equal(first, server.Run("sudo nft -a list ruleset").Output);
        Assert.Equal(stamp, server.Desk().FileStamp);
    }
}
