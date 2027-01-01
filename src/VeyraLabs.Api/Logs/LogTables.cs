using System.Globalization;
using VeyraLabs.Api.Investigations;

namespace VeyraLabs.Api.Logs;

/// <summary>
/// The tables a query runs on. Columns are named and typed as in the SecurityEvent table that Microsoft Sentinel and
/// Azure Monitor keep Windows security events in, so that a query written here means the same there.
/// </summary>
public static class LogTables
{
    public const string SecurityEvent = "SecurityEvent";

    public static readonly (string Name, string Type)[] Columns =
    [
        ("TimeGenerated", "datetime"), ("Computer", "string"), ("EventID", "int"), ("Activity", "string"), ("Account", "string"),
        ("TargetUserName", "string"), ("TargetDomainName", "string"), ("IpAddress", "string"), ("LogonType", "int"),
        ("WorkstationName", "string"), ("AuthenticationPackageName", "string"), ("Status", "string"), ("SubStatus", "string"),
    ];

    private static string Activity(int eventId) => eventId switch
    {
        4624 => "4624 - An account was successfully logged on.",
        4625 => "4625 - An account failed to log on.",
        _ => eventId.ToString(CultureInfo.InvariantCulture),
    };

    /// <summary>The logon records of generated days, as rows. Row numbers match the order of the records.</summary>
    public static LogTable From(IReadOnlyList<LogEvent> events) => new(SecurityEvent, [.. Columns.Select(c => c.Name)], [.. events.Select(e =>
    {
        string? Field(string name) => e.Fields.FirstOrDefault(f => f.Name == name)?.Value;
        var user = Field("TargetUserName") ?? "";
        var domain = Field("TargetDomainName") ?? "";
        return Row(DateTime.Parse(e.Time, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal), e.Host, e.EventId,
            domain, user, Field("IpAddress") ?? "", long.TryParse(Field("LogonType"), CultureInfo.InvariantCulture, out var type) ? type : null,
            Field("WorkstationName") ?? "", Field("AuthenticationPackageName") ?? "", Field("Status") ?? "", Field("SubStatus") ?? "");
    })]);

    private static object?[] Row(DateTime time, string computer, int eventId, string domain, string user, string address, long? logonType,
        string workstation, string package, string status, string subStatus) =>
        [time, computer, (long)eventId, Activity(eventId), $"{domain}\\{user}", user, domain, address, logonType, workstation, package, status, subStatus];

    /// <summary>A few records written by hand: the lesson's table, small enough to check a result by eye.</summary>
    public static readonly LogTable Lesson = new(SecurityEvent, [.. Columns.Select(c => c.Name)],
    [
        Lesson4624("08:02:11", "amira", "10.1.0.21", "WS21", 3),
        Lesson4625("08:15:40", "tom", "10.1.0.22", "WS22"),
        Lesson4624("08:15:58", "tom", "10.1.0.22", "WS22", 3),
        Lesson4624("08:40:03", "lena", "10.1.0.23", "WS23", 10),
        Lesson4625("09:05:12", "svc-print", "10.1.0.50", "PRINT01"),
        Lesson4625("09:10:12", "svc-print", "10.1.0.50", "PRINT01"),
        Lesson4625("09:15:13", "svc-print", "10.1.0.50", "PRINT01"),
        Lesson4625("09:20:13", "svc-print", "10.1.0.50", "PRINT01"),
        Lesson4625("11:31:02", "amira", "192.0.2.44", "KALI"),
        Lesson4625("11:31:09", "tom", "192.0.2.44", "KALI"),
        Lesson4625("11:31:15", "lena", "192.0.2.44", "KALI"),
        Lesson4625("11:31:22", "omar", "192.0.2.44", "KALI"),
        Lesson4625("11:31:30", "wei", "192.0.2.44", "KALI"),
        Lesson4624("11:31:37", "wei", "192.0.2.44", "KALI", 3),
        Lesson4624("12:04:45", "omar", "10.1.0.24", "WS24", 3),
        Lesson4625("13:22:18", "lena", "10.1.0.23", "WS23"),
    ]);

    private static DateTime On(string time) => DateTime.Parse("2027-03-08T" + time + "Z", CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal);

    private static object?[] Lesson4624(string time, string user, string address, string station, long type) =>
        Row(On(time), "FS01.pine.example", 4624, "PINE", user, address, type, station, "NTLM", "", "");

    private static object?[] Lesson4625(string time, string user, string address, string station) =>
        Row(On(time), "FS01.pine.example", 4625, "PINE", user, address, 3, station, "NTLM", "0xc000006d", "0xc000006a");
}
