using System.Buffers.Binary;
using System.Net;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Security.Principal;
using Microsoft.Win32.SafeHandles;

namespace VeyraLabs.Api;

/// <summary>Whose program holds the other end of a connection inside this computer, for <see cref="CallerAccount"/>.</summary>
[SupportedOSPlatform("windows")]
internal static class WindowsConnections
{
    private const int IPv4 = 2, IPv6 = 23, OpenWithProgram = 4, TooSmall = 122, Established = 5;
    private const uint LimitedInformation = 0x1000, ReadAndCopy = 0x8 | 0x2;

    /// <summary>False as well when Windows will not say, which is its answer about another account's programs.</summary>
    public static bool IsMine(IPEndPoint caller, IPEndPoint app)
    {
        if ((Find(caller, app, false) ?? Find(caller, app, true)) is not { } id) return false;
        using var program = OpenProcess(LimitedInformation, false, id);
        if (program.IsInvalid || !OpenProcessToken(program, ReadAndCopy, out var token)) return false;
        using (token)
        using (var account = new WindowsIdentity(token.DangerousGetHandle()))
        using (var me = WindowsIdentity.GetCurrent())
            return account.User is { } user && user == me.User;
    }

    /// <summary>The id of the program at the caller's end, from Windows' list of open connections.</summary>
    private static uint? Find(IPEndPoint caller, IPEndPoint app, bool asIPv6)
    {
        var (from, to) = (CallerAccount.Bytes(caller.Address, asIPv6), CallerAccount.Bytes(app.Address, asIPv6));
        var longer = from.Length == 16;
        byte[] list;
        var size = 0;
        int answer;
        do
        {
            // Room to spare, as the list may grow between asking its size and reading it.
            list = new byte[size + 4096];
            size = list.Length;
            answer = GetExtendedTcpTable(list, ref size, false, longer ? IPv6 : IPv4, OpenWithProgram, 0);
        } while (answer == TooSmall);
        if (answer != 0) return null;

        // The number of rows, then for each: state, address and port here, address and port there, program. An IPv6 row
        // has the state near its end, and a zone after each address.
        var (row, state, here, herePort, there, therePort, program) = longer ? (56, 48, 0, 20, 24, 44, 52) : (24, 0, 4, 8, 12, 16, 20);
        var count = BinaryPrimitives.ReadInt32LittleEndian(list);
        for (var i = 0; i < count; i++)
        {
            var one = list.AsSpan(4 + i * row, row);
            if (BinaryPrimitives.ReadInt32LittleEndian(one[state..]) == Established
                && BinaryPrimitives.ReadUInt16BigEndian(one[herePort..]) == caller.Port && BinaryPrimitives.ReadUInt16BigEndian(one[therePort..]) == app.Port
                && one.Slice(here, from.Length).SequenceEqual(from) && one.Slice(there, to.Length).SequenceEqual(to))
                return BinaryPrimitives.ReadUInt32LittleEndian(one[program..]);
        }
        return null;
    }

    [DllImport("iphlpapi.dll")]
    private static extern int GetExtendedTcpTable([Out] byte[] table, ref int size, [MarshalAs(UnmanagedType.Bool)] bool sorted, int family, int kind, int reserved);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern SafeProcessHandle OpenProcess(uint access, [MarshalAs(UnmanagedType.Bool)] bool inherit, uint id);

    [DllImport("advapi32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool OpenProcessToken(SafeProcessHandle process, uint access, out SafeAccessTokenHandle token);
}
