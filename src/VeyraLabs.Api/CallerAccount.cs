using System.Globalization;
using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Connections.Features;

namespace VeyraLabs.Api;

/// <summary>
/// Which account on this computer is calling, as the system lists the owner of each open connection. What a browser
/// sends can be collected by another account: a cookie goes to every port of localhost, and on Linux anyone can read the
/// address a browser is started with. Neither is worth anything when it is taken only from the account it belongs to.
/// </summary>
public static class CallerAccount
{
    /// <summary>The account that runs the app.</summary>
    public const string Mine = "";
    private const string Unknown = "unknown", Root = "0", Established = "01";

    /// <summary>
    /// <see cref="Mine"/>, or a name for another account: its number on Linux, and "unknown" where the system does not
    /// say, which is Windows' answer about another account's programs. Looked up once for each connection.
    /// </summary>
    public static string Of(HttpContext context)
    {
        var kept = context.Features.Get<IConnectionItemsFeature>()?.Items;
        if (kept?.TryGetValue(typeof(CallerAccount), out var known) == true) return (string)known!;
        var account = LookUp(context.Connection);
        if (kept is not null) kept[typeof(CallerAccount)] = account;
        return account;
    }

    /// <summary>
    /// Whether the caller may use a ticket. Windows shows nobody else the address a browser is started with. On Linux it
    /// must be the app's own account, or root, which can read the code itself.
    /// </summary>
    public static bool MayUseTicket(HttpContext context) => !OperatingSystem.IsLinux() || Of(context) is Mine or Root;

    private static string LookUp(ConnectionInfo connection)
    {
        // Without an address there is no network connection: a test is calling inside the same process.
        if (connection is not { RemoteIpAddress: { } from, LocalIpAddress: { } to }) return Mine;
        IPEndPoint caller = new(from, connection.RemotePort), app = new(to, connection.LocalPort);
        try
        {
            if (OperatingSystem.IsWindows()) return WindowsConnections.IsMine(caller, app) ? Mine : Unknown;
            if (!OperatingSystem.IsLinux()) return Mine;
            var owner = Owner(File.ReadLines("/proc/net/tcp").Concat(File.Exists("/proc/net/tcp6") ? File.ReadLines("/proc/net/tcp6") : []), caller, app);
            return owner is null ? Unknown : owner == Me(File.ReadLines("/proc/self/status")) ? Mine : owner;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return Unknown;
        }
    }

    /// <summary>The user number that owns the caller's end of an open connection, from the lines of /proc/net/tcp and tcp6.</summary>
    public static string? Owner(IEnumerable<string> connections, IPEndPoint caller, IPEndPoint app)
    {
        // A program may use an IPv6 socket to reach an IPv4 address. It is then listed in the longer form.
        var wanted = new[] { (Written(caller, false), Written(app, false)), (Written(caller, true), Written(app, true)) };
        foreach (var line in connections)
        {
            // Columns: number, local address, remote address, state, queues, timer, retries, user.
            // A closed connection is listed under root whoever had it, so only an open one counts.
            if (line.Split(' ', StringSplitOptions.RemoveEmptyEntries) is [_, var local, var remote, Established, _, _, _, var user, ..]
                && wanted.Contains((local, remote)))
                return user;
        }
        return null;
    }

    /// <summary>The user number this program acts as, from the lines of /proc/self/status: "Uid: real effective saved files".</summary>
    public static string? Me(IEnumerable<string> status) => status.FirstOrDefault(l => l.StartsWith("Uid:", StringComparison.Ordinal))
        ?.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries) is [_, _, var effective, ..] ? effective : null;

    // Linux writes an address as whole 32-bit numbers in the computer's own byte order: 127.0.0.1 is 0100007F on a PC.
    private static string Written(IPEndPoint end, bool asIPv6)
    {
        var bytes = Bytes(end.Address, asIPv6);
        var words = Enumerable.Range(0, bytes.Length / 4).Select(i => BitConverter.ToUInt32(bytes, i * 4).ToString("X8", CultureInfo.InvariantCulture));
        return $"{string.Concat(words)}:{end.Port:X4}";
    }

    /// <summary>An address as its bytes. An IPv4 one is short, unless its longer IPv6 form is asked for.</summary>
    internal static byte[] Bytes(IPAddress address, bool asIPv6)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        return (asIPv6 && address.AddressFamily == AddressFamily.InterNetwork ? address.MapToIPv6() : address).GetAddressBytes();
    }
}
