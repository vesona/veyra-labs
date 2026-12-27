using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public class NetworkLayersTests
{
    private static JobStep Look(string did) => new(DateTimeOffset.UnixEpoch, did, [], [], []);
    private static JobStep Change(string did) => new(DateTimeOffset.UnixEpoch, did, ["something changed"], [], []);

    [Fact]
    public void A_layer_counts_only_if_it_was_looked_at_before_the_first_change()
    {
        var review = NetworkLayers.Of(
        [
            Look("getent hosts db.veyra.internal"), Look("sudo ss -ltnp"), Look("less /etc/veyralab/inventory.conf"),
            Change("sudo systemctl restart veyra-inventory"), Look("curl -i http://127.0.0.1:8081/health"),
        ])!;
        Assert.Equal(["before", "never", "before", "never", "after"], review.Layers.Select(l => l.When));
        Assert.Equal(2, review.Before);
    }

    [Theory]
    [InlineData("ip route get 10.0.0.1", 1)]
    [InlineData("ip -br address", 1)]
    [InlineData("cat /etc/hosts", 0)]
    [InlineData("sudo nft list ruleset", 3)]
    [InlineData("systemctl status veyra-inventory", 2)]
    public void A_command_is_read_as_its_layer(string command, int layer)
    {
        var looked = NetworkLayers.Of([Look(command)])!.Layers.Select(l => l.When == "before").ToArray();
        Assert.Equal(layer, Array.IndexOf(looked, true));
        Assert.Single(looked, true);
    }

    [Fact]
    public void Nothing_is_said_when_no_command_was_recorded() => Assert.Null(NetworkLayers.Of([]));
}
