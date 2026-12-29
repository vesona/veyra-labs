using System.Globalization;
using System.Net;
using System.Net.Sockets;

namespace VeyraLabs.Api;

/// <summary>
/// Which account on this computer is calling. On Linux every account can read the command line a browser is started
/// with, so the ticket in it may be seen by others. Linux also says who owns each connection, so the ticket is taken
/// only from the account that runs the app. Windows does not show other accounts a command line, and needs no check.
/// </summary>
public static class CallerAccount
{
    private const string Established = "01", Root = "0";

    /// <summary>False when the caller is another account, or when Linux does not say who it is.</summary>
    public static bool IsMine(ConnectionInfo connection)
    {
        // Without an address there is no network connection: a test is calling inside the same process.
        if (!OperatingSystem.IsLinux() || connection is not { RemoteIpAddress: { } caller, LocalIpAddress: { } app }) return true;
        try
        {
            var owner = Owner(File.ReadLines("/proc/net/tcp").Concat(File.Exists("/proc/net/tcp6") ? File.ReadLines("/proc/net/tcp6") : []),
                new(caller, connection.RemotePort), new(app, connection.LocalPort));
            // Root can read the code itself, so refusing it would protect nothing.
            return owner is Root || (owner is not null && owner == Me(File.ReadLines("/proc/self/status")));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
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
        var address = end.Address.IsIPv4MappedToIPv6 ? end.Address.MapToIPv4() : end.Address;
        if (asIPv6 && address.AddressFamily == AddressFamily.InterNetwork) address = address.MapToIPv6();
        var bytes = address.GetAddressBytes();
        var words = Enumerable.Range(0, bytes.Length / 4).Select(i => BitConverter.ToUInt32(bytes, i * 4).ToString("X8", CultureInfo.InvariantCulture));
        return $"{string.Concat(words)}:{end.Port:X4}";
    }
}
