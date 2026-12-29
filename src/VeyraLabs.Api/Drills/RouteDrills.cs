namespace VeyraLabs.Api.Drills;

/// <summary>
/// Where a host sends a packet: which route covers the address, which of two routes is preferred, and whose hardware
/// address it asks for. All addresses are private (RFC 1918).
/// Sources: RFC 1812 section 5.2.4.3 (the longest matching prefix), RFC 1122 section 3.3.1.1 (on the local network or
/// by a gateway), RFC 826 (ARP), ip-route(8) (a lower metric is preferred).
/// </summary>
static class RouteDrills
{
    public static readonly DrillKind[] All =
    [
        new("route-longest", "Routing", "Which route an address takes", Longest),
        new("route-metric", "Routing", "Two ways to the same place", Metric),
        new("route-arp", "Routing", "Whose hardware address is needed", Arp),
    ];

    private static Drill Longest(Random r)
    {
        var (lan, site, block) = (r.Next(1, 250), r.Next(1, 250), r.Next(1, 200));
        var me = r.Next(100, 200);
        string Gate(int n) => $"192.168.{lan}.{n}";
        // Three routes, each inside the one before, and a default.
        string[] names = ["default", $"10.{site}.0.0/16", $"10.{site}.{block}.0/24", $"10.{site}.{block}.64/26"];
        string[] via = [Gate(1), Gate(2), Gate(3), Gate(4)];
        var best = r.Next(4);
        var target = best switch
        {
            0 => $"172.{r.Next(16, 32)}.{r.Next(256)}.{r.Next(1, 255)}",
            1 => $"10.{site}.{block + r.Next(1, 40)}.{r.Next(1, 255)}",
            // In the /24 but either side of the /26.
            2 => $"10.{site}.{block}.{(r.Next(2) == 0 ? r.Next(1, 63) : r.Next(128, 255))}",
            _ => $"10.{site}.{block}.{r.Next(65, 127)}",
        };
        var lines = names.Select((name, i) => $"{name} via {via[i]} dev eth0").ToList();
        // The order of the lines does not decide anything, so it must not give the answer away.
        for (var i = lines.Count - 1; i > 0; i--)
        {
            var j = r.Next(i + 1);
            (lines[i], lines[j]) = (lines[j], lines[i]);
        }
        var output = "$ ip route\n" + string.Join('\n', lines) + $"\n192.168.{lan}.0/24 dev eth0 proto kernel scope link src {Gate(me)}";
        var why = best == 0
            ? $"None of the 10.x routes covers {target}, so only the default route is left. It goes by {via[0]}."
            : $"Of the routes that cover {target}, {names[best]} has the longest prefix, so it is used, by way of {via[best]}. " +
              "The order of the lines makes no difference.";
        return new($"This host sends a packet to {target}. Which gateway does it go to?", output,
            [new("Gateway address", via[best], "ipv4")], why);
    }

    private static Drill Metric(Random r)
    {
        var lan = r.Next(1, 120);
        var (wired, wireless) = ($"192.168.{lan}.1", $"192.168.{lan + 100}.1");
        var low = r.Next(5, 20) * 10;
        var high = low + r.Next(1, 40) * 10;
        var wiredWins = r.Next(2) == 0;
        var (a, b) = wiredWins ? (low, high) : (high, low);
        string[] lines =
        [
            $"default via {wired} dev eth0 proto static metric {a}",
            $"default via {wireless} dev wlan0 proto dhcp metric {b}",
        ];
        if (r.Next(2) == 0) Array.Reverse(lines);
        var best = wiredWins ? wired : wireless;
        return new("This host has two default routes. Which gateway gets its traffic to the internet?",
            "$ ip route show default\n" + string.Join('\n', lines),
            [new("Gateway address", best, "ipv4")],
            $"Both routes cover the same addresses, so the metric decides, and the lower one is preferred: {low} beats {high}. That is {best}.");
    }

    private static Drill Arp(Random r)
    {
        var prefix = r.Next(25, 28);
        var size = 1 << (32 - prefix);
        var (second, third) = (r.Next(256), r.Next(256));
        // A block with a neighbour after it inside the same last number.
        var start = r.Next(256 / size - 1) * size;
        var host = start + r.Next(2, size / 2);
        var gateway = start + 1;
        var near = r.Next(2) == 0;
        var target = near ? start + r.Next(size / 2, size - 1) : start + size + r.Next(1, size - 1);
        string Ip(int last) => $"10.{second}.{third}.{last}";
        var answer = near ? Ip(target) : Ip(gateway);
        var why = $"With /{prefix} this host's subnet runs from {Ip(start)} to {Ip(start + size - 1)}. " +
            (near
                ? $"{Ip(target)} is inside it, so the host asks for that machine's own hardware address and sends to it directly."
                : $"{Ip(target)} is outside it, even though the first three numbers match. The host asks for the gateway's hardware address and hands the packet to it.");
        return new($"This host is about to send a packet to {Ip(target)} and knows no hardware addresses yet. Which IP address does its ARP request ask about?",
            $"$ ip -br address show eth0\neth0             UP             {Ip(host)}/{prefix}\n$ ip route show default\ndefault via {Ip(gateway)} dev eth0",
            [new("Address asked about", answer, "ipv4")], why);
    }
}
