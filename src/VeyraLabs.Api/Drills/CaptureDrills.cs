namespace VeyraLabs.Api.Drills;

/// <summary>
/// SPOILERS: this holds the answers. Reading a packet capture: a name lookup, address resolution with a ping, and the
/// ICMP messages that come back when something cannot be delivered. All addresses are private (RFC 1918).
/// Line formats follow tcpdump 4.99 with -n (print-domain.c, print-arp.c, print-icmp.c). Meanings: RFC 1035 section
/// 4.1.1, RFC 826, RFC 792 and RFC 1812 section 5.2.7.1.
/// </summary>
static class CaptureDrills
{
    public static readonly DrillKind[] All =
    [
        new("capture-dns", "Packet capture", "What a name lookup got back", Dns),
        new("capture-ping", "Packet capture", "Where a ping stopped", Ping),
        new("capture-icmp", "Packet capture", "What the ICMP message says", Icmp),
    ];

    private static string Time(int hour, int millis) => $"{hour:00}:14:{millis / 1000:00}.{millis % 1000:000}{(millis * 37) % 1000:000}";

    private static Drill Dns(Random r)
    {
        string[] meanings =
        [
            "It got an address",
            "The name does not exist",
            "The server could not work out an answer",
            "The DNS server never replied",
        ];
        var which = r.Next(4);
        var net = r.Next(1, 250);
        var (client, server, address) = ($"10.{net}.0.{r.Next(100, 200)}", $"10.{net}.0.53", $"10.{net}.{r.Next(1, 250)}.{r.Next(2, 250)}");
        var name = $"{new[] { "intranet", "files", "payroll", "wiki", "mail" }[r.Next(5)]}.corp.internal.";
        var (port, id, hour) = (r.Next(32768, 60999), r.Next(1000, 65000), r.Next(8, 18));
        var size = 12 + name.Length + 1 + 4;
        string Query(int at) => $"{Time(hour, at)} IP {client}.{port} > {server}.53: {id}+ A? {name} ({size})";
        string Reply(string body, int length) => $"{Time(hour, 4)} IP {server}.53 > {client}.{port}: {id}{body} ({length})";
        string[] lines = which switch
        {
            0 => [Query(1), Reply($" 1/0/0 A {address}", size + 16)],
            1 => [Query(1), Reply(" NXDomain 0/1/0", size + 62)],
            2 => [Query(1), Reply(" ServFail 0/0/0", size)],
            _ => [Query(1), Query(5001), Query(10001)],
        };
        var why = which switch
        {
            0 => $"The reply comes from port 53 with the same id as the question, and 1/0/0 means one answer record: {address}.",
            1 => "NXDomain is the server saying that the name does not exist. The server itself is working.",
            2 => "ServFail means the server tried and failed. It does not say whether the name exists.",
            _ => "The same question, with the same id, is sent again and again and nothing comes back from port 53.",
        };
        return new("A program looks up a name. What happened, and which address is the DNS server?",
            $"$ sudo tcpdump -n -i eth0 port 53\n{string.Join('\n', lines)}",
            [new("What happened", meanings[which], "choice", meanings), new("DNS server address", server, "ipv4")],
            $"{why} Questions go to port 53, so {server} is the server.");
    }

    private static Drill Ping(Random r)
    {
        string[] meanings =
        [
            "Nothing answers ARP for the address",
            "ARP is answered, but the ping is not",
            "The ping is answered",
        ];
        var which = r.Next(3);
        var net = r.Next(1, 250);
        var (client, gateway) = ($"192.168.{net}.{r.Next(100, 200)}", $"192.168.{net}.1");
        var near = r.Next(2) == 0;
        var target = near ? $"192.168.{net}.{r.Next(2, 90)}" : $"10.{net}.{r.Next(1, 250)}.{r.Next(2, 250)}";
        // Off the local network, it is the gateway that is asked for.
        var asked = near ? target : gateway;
        var mac = $"52:54:00:{r.Next(256):x2}:{r.Next(256):x2}:{r.Next(256):x2}";
        var (id, hour) = (r.Next(1000, 65000), r.Next(8, 18));
        string Ask(int at) => $"{Time(hour, at)} ARP, Request who-has {asked} tell {client}, length 28";
        string Echo(int at, int seq) => $"{Time(hour, at)} IP {client} > {target}: ICMP echo request, id {id}, seq {seq}, length 64";
        var answered = $"{Time(hour, 2)} ARP, Reply {asked} is-at {mac}, length 46";
        string[] lines = which switch
        {
            0 => [Ask(1), Ask(1025), Ask(2049)],
            1 => [Ask(1), answered, Echo(3, 1), Echo(1027, 2), Echo(2051, 3)],
            _ => [Ask(1), answered, Echo(3, 1), $"{Time(hour, 4)} IP {target} > {client}: ICMP echo reply, id {id}, seq 1, length 64"],
        };
        var why = which switch
        {
            0 => $"The host keeps asking who has {asked} and nobody replies, so it cannot send the ping at all.",
            1 => $"{asked} replied with its hardware address, so the first hop works. The echo requests leave and no reply comes back: " +
                (near ? "look at the other machine and anything that filters it." : "look beyond the gateway, at the way there and the way back."),
            _ => "An echo reply comes back with the same id and sequence number as the request.",
        };
        return new($"This host pings {target} with an empty ARP cache. How far does it get, and which address does the host ask ARP about?",
            $"$ sudo tcpdump -n -i eth0 arp or icmp\n{string.Join('\n', lines)}",
            [new("How far it gets", meanings[which], "choice", meanings), new("Address asked for by ARP", asked, "ipv4")],
            why + (near ? " The target is on the local network, so the host asks for it directly." : $" The target is on another network, so the host asks for its gateway, {gateway}."));
    }

    private static Drill Icmp(Random r)
    {
        string[] meanings =
        [
            "That UDP port is closed on the target",
            "A router has no route to that network",
            "A filter is set to refuse the packet",
            "The packet ran out of hops on the way",
        ];
        var which = r.Next(4);
        var net = r.Next(1, 250);
        var client = $"10.{net}.1.{r.Next(100, 200)}";
        var target = $"10.{net}.{r.Next(20, 90)}.{r.Next(2, 250)}";
        // A port is refused by the host itself. The other three come from a router on the way.
        var sender = which == 0 ? target : $"10.{net}.{r.Next(2, 19)}.1";
        var port = new[] { 53, 123, 161, 514 }[r.Next(4)];
        var says = which switch
        {
            0 => $"{target} udp port {port} unreachable",
            1 => $"net {target} unreachable",
            2 => $"host {target} unreachable - admin prohibited filter",
            _ => "time exceeded in-transit",
        };
        var why = which switch
        {
            0 => $"The message comes from {target} itself: the packet arrived, and no program was taking it on that port. Some firewalls send this same message when they refuse a packet, so check the firewall there too.",
            1 => "Net unreachable comes from a router that has no route to the destination's network.",
            2 => "Admin prohibited means the packet was refused on purpose by a filtering rule.",
            _ => "Each router takes one off the time to live. The router that reaches zero drops the packet and says so. Traceroute relies on this, and a routing loop causes it too.",
        };
        return new($"This host sends a UDP packet to {target}, and this comes back. What does it mean, and which address sent the message?",
            $"$ sudo tcpdump -n -i eth0 icmp\n{Time(r.Next(8, 18), r.Next(1, 40000))} IP {sender} > {client}: ICMP {says}, length {r.Next(36, 120)}",
            [new("Meaning", meanings[which], "choice", meanings), new("Address that sent it", sender, "ipv4")],
            $"{why} In a capture, the address before > is the sender: {sender}.");
    }
}
