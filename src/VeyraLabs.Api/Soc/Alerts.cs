using System.Globalization;
using System.Net;
using VeyraLabs.Api.Investigations;

namespace VeyraLabs.Api.Soc;

/// <summary>A search that shows what an alert is about in the log explorer.</summary>
public sealed record AlertSearch(int? EventId, string Text);

/// <summary>
/// One alert in the queue. It says only what the rule saw, never whether it is a real threat: that is worked out from
/// the case's facts when the shift is submitted.
/// </summary>
public sealed record SocAlert(string Id, string CaseId, string Rule, string Title, string Looks, string Severity, string Host,
    string Time, string Summary, AlertSearch Search, string[] Records);

/// <summary>
/// The app's own detection rules, run over a case's records. Veyra supplies the records and the facts, not alerts. A rule
/// fires the same way on an attack and on harmless work that looks like one, which is the point of the queue.
/// </summary>
public static class DetectionRules
{
    /// <summary>
    /// Advice for each rule, the same for a real threat and a false alarm, so a hint never says which this one is.
    /// </summary>
    public static readonly Dictionary<string, string[]> Hints = new()
    {
        ["many-failed-logons"] =
        [
            "Count the account names tried, then look for any successful logon (4624) from the same address.",
            "Group the failures by IpAddress and TargetUserName. A person mistyping tries one account; a password spray tries many.",
        ],
        ["external-remote-logon"] =
        [
            "Search the same address across all records. What did it do before this logon?",
            "Compare with the account's other logons: the usual address, the hour, and what ran in the session.",
        ],
        ["repeated-lockouts"] =
        [
            "Find where the failed attempts come from: one device or many, inside the network or outside.",
            "Look at the timing and the names. A program with an old saved password keeps trying on its own, and only for its owner.",
        ],
        ["regular-lookups"] =
        [
            "Look for what changed on that computer shortly before the first lookup.",
            "Updaters also call on a timer. Who installed the program, and from where, says more than the name does.",
        ],
        ["new-service"] =
        [
            "Find who was signed in just before the service appeared, and from where.",
            "Look at what it runs. Software from a vendor usually sits under Program Files and was installed on purpose.",
        ],
        ["ticket-burst"] =
        [
            "Compare the encryption type and the services with the account's other ticket requests (4769).",
            "The request holds the address of the computer it came from. Find who was signed in there, and from where.",
        ],
        ["domain-admin-added"] =
        [
            "Find the logon with the same logon id on the domain controller. Which computer did it come from?",
            "Look at that computer for the command that made the change, and at who had signed in to it.",
        ],
        ["log-cleared"] =
        [
            "Find the logon with the same logon id. Who was it, and from where?",
            "The entries from before the clearing are still in these records. Read what happened just before it.",
        ],
        ["inbox-forwarding"] =
        [
            "Find the sign-in with the same SessionId as the new rule. Is that address and device usual for this person?",
            "Look at the mail: did the person already write to that address, and what has the rule sent there?",
        ],
        ["approval-refused"] =
        [
            "Search the address across the sign-in log. What happened after the refused requests?",
            "Compare the address, place and device with this person's sign-ins on other days.",
        ],
        ["cloud-password-spray"] =
        [
            "Read the ResultType of every attempt from that address. They are not all the same kind of failure.",
            "Then search for the account that stands out, from any address, for the rest of the week.",
        ],
        ["discovery-commands"] =
        [
            "Find the logon that started this session. Where did it come from, and when?",
            "Administrators run these commands too. Check the source computer and whether it belongs to that user.",
        ],
    };

    /// <summary>What each rule's records show by themselves and what they leave open. Told after the shift.</summary>
    public static readonly Dictionary<string, string> Limits = new()
    {
        ["many-failed-logons"] = "This alert alone shows one address failing for many names. It does not show that any password worked.",
        ["external-remote-logon"] = "This alert alone shows a sign-in from an internet address that worked. It does not show whether that person was meant to be there.",
        ["repeated-lockouts"] = "This alert alone shows one account locked more than once. It does not show who typed the wrong passwords.",
        ["regular-lookups"] = "This alert alone shows a program asking at a steady pace. It does not show that the program is unwanted.",
        ["new-service"] = "This alert alone shows that a service was added. It does not show who wanted it or what it does.",
        ["ticket-burst"] = "This alert alone shows one account asking for many weakly encrypted tickets. It does not show that any password was cracked.",
        ["domain-admin-added"] = "This alert alone shows which account changed the group. It does not show whether anyone approved it.",
        ["log-cleared"] = "This alert alone shows which account emptied the log. It does not show why.",
        ["inbox-forwarding"] = "This alert alone shows that mail will be sent on. It does not show who made the rule or whether they meant to.",
        ["approval-refused"] = "This alert alone shows that a password was right and the second step was refused. It does not show who typed the password.",
        ["cloud-password-spray"] = "This alert alone shows one address failing for many accounts. It does not show whether any password was right.",
        ["discovery-commands"] = "This alert alone shows which commands ran and as whom. It does not show why.",
    };

    private const int SprayAccounts = 10;
    private const int DiscoveryTools = 3;
    private const int RegularLookups = 6;
    private const int TicketServices = 4;
    // Windows and the browser ask for these all day.
    private static readonly string[] Everyday = [".microsoft.com", ".windows.com", ".windowsupdate.com", ".office.com", ".office365.com", ".google.com", ".gstatic.com", ".googleapis.com"];

    private static bool IsEveryday(string name) => Everyday.Any(end => name.EndsWith(end, StringComparison.OrdinalIgnoreCase));

    private static string Pace(double seconds) => seconds < 5400 ? $"{Math.Round(seconds / 60)} minutes" : $"{Math.Round(seconds / 3600)} hours";
    private static readonly string[] Discovery = ["whoami", "net", "net1", "nltest", "nltestrk", "quser", "ipconfig", "systeminfo", "sysinfo"];

    public static List<SocAlert> Run(string caseId, IReadOnlyList<LogEvent> events)
    {
        var alerts = new List<SocAlert>();
        void Raise(string rule, string title, string looks, string severity, LogEvent at, string summary, AlertSearch search,
            IEnumerable<LogEvent> matched) =>
            alerts.Add(new SocAlert("", caseId, rule, title, looks, severity, at.Host, at.Time, summary, search, [.. matched.Select(e => e.Id)]));

        // Failed network logons for many different accounts from one address.
        foreach (var from in events.Where(e => e.EventId == 4625 && Value(e, "IpAddress") is not null).GroupBy(e => Value(e, "IpAddress")!))
        {
            var accounts = from.Select(e => Value(e, "TargetUserName")).Where(v => v is not null).Distinct(StringComparer.OrdinalIgnoreCase).Count();
            if (accounts < SprayAccounts) continue;
            Raise("many-failed-logons", "Failed logons for many accounts",
                $"One address failing to sign in as {SprayAccounts} or more different accounts.", "High", from.First(),
                $"{from.Count()} failed logons for {accounts} account names from {from.Key}.",
                new(4625, "IpAddress=" + from.Key), from);
        }

        // A remote desktop logon from outside the network.
        foreach (var from in events.Where(e => e.EventId == 4624 && Value(e, "LogonType") == "10" && IsExternal(Value(e, "IpAddress")))
                     .GroupBy(e => Value(e, "IpAddress")!))
        {
            var first = from.First();
            Raise("external-remote-logon", "Remote desktop logon from the internet",
                "A successful remote interactive logon whose source address is not a private one.", "High", first,
                $"{Value(first, "TargetUserName")} signed in from {from.Key}.", new(4624, "IpAddress=" + from.Key), from);
        }

        // The same account locked out again and again.
        foreach (var account in events.Where(e => e.EventId == 4740 && Value(e, "TargetUserName") is not null)
                     .GroupBy(e => Value(e, "TargetUserName")!, StringComparer.OrdinalIgnoreCase))
        {
            if (account.Count() < 2) continue;
            Raise("repeated-lockouts", "Account locked out repeatedly", "The same account locked out two or more times.", "Medium",
                account.ElementAt(1), $"{account.Key} was locked out twice.", new(4740, "TargetUserName=" + account.Key), account);
        }

        // One name asked for again and again at an even pace: a program on a timer, which may be harmless.
        foreach (var asked in events.Where(e => e.Source == "dns.zeek" && Value(e, "qtype_name") == "A" && !IsExternal(Value(e, "id.resp_h")) && Value(e, "query") is { } name && !IsEveryday(name))
                     .GroupBy(e => (From: Value(e, "id.orig_h"), Name: Value(e, "query")!)))
        {
            var times = asked.Select(At).Order().ToList();
            if (times.Count < RegularLookups) continue;
            var gaps = times.Zip(times.Skip(1), (a, b) => (b - a).TotalSeconds).Order().ToList();
            var usual = gaps[gaps.Count / 2];
            if (usual < 60 || gaps.Count(g => Math.Abs(g - usual) <= usual / 4) * 10 < gaps.Count * 9) continue;
            var first = asked.First();
            Raise("regular-lookups", "One name looked up at a steady pace", "One computer asking for the same outside name at even intervals.",
                "Low", first, $"{asked.Key.From} asked for {asked.Key.Name} {times.Count} times, about every {Pace(usual)}.",
                new(null, asked.Key.Name), asked);
        }

        // A new service: intruders leave one to get back in, and administrators install them every week.
        foreach (var installed in events.Where(e => e.EventId == 7045 && e.Source == "windows.system"))
            Raise("new-service", "New service installed", "A new service was registered on the computer.", "Medium", installed,
                $"{Value(installed, "ServiceName")} was installed, running {Value(installed, "ImagePath")}.",
                new(7045, "ServiceName=" + Value(installed, "ServiceName")), [installed]);

        foreach (var cleared in events.Where(e => e.EventId == 1102 && e.Source == "windows.security"))
            Raise("log-cleared", "Security log cleared", "Someone emptied a Security log. It can hide a visit, or be planned maintenance.", "High", cleared,
                $"{Value(cleared, "SubjectUserName")} cleared the Security log on {cleared.Host}.",
                new(1102, "SubjectUserName=" + Value(cleared, "SubjectUserName")), [cleared]);

        // RC4 service tickets for several different services within ten minutes, from one account.
        foreach (var who in events.Where(e => e.EventId == 4769 && Value(e, "TicketEncryptionType") == "0x17")
                     .GroupBy(e => Value(e, "TargetUserName") ?? ""))
        {
            var asked = who.OrderBy(At).ToList();
            var burst = asked.Where(e => At(e) - At(asked[0]) <= TimeSpan.FromMinutes(10)).ToList();
            var services = burst.Select(e => Value(e, "ServiceName")).Distinct(StringComparer.OrdinalIgnoreCase).Count();
            if (services < TicketServices) continue;
            Raise("ticket-burst", "Many weakly encrypted service tickets",
                $"One account asking for RC4 tickets to {TicketServices} or more services within ten minutes.", "High", burst[0],
                $"{who.Key} asked for tickets to {services} services.", new(4769, "TargetUserName=" + who.Key), burst);
        }

        foreach (var added in events.Where(e => e.EventId == 4728 && Value(e, "TargetUserName") == "Domain Admins"))
            Raise("domain-admin-added", "Member added to Domain Admins", "The group that controls the whole domain gained a member.", "High", added,
                $"{Value(added, "SubjectUserName")} added {Value(added, "MemberName")} to Domain Admins.",
                new(4728, "SubjectUserName=" + Value(added, "SubjectUserName")), [added]);

        // Several discovery commands from one user within ten minutes. Sysmon where it is deployed, else the Security log.
        var sysmon = events.Where(e => e.Source.Contains("sysmon", StringComparison.Ordinal) && e.EventId == 1).ToList();
        var started = sysmon.Count > 0 ? sysmon : events.Where(e => e.EventId == 4688).ToList();
        foreach (var who in started.Where(e => IsDiscovery(e) && !IsSecondHalf(e) && !Adds(e)).GroupBy(e => (e.Host, User: AccountOf(e) ?? "")))
        {
            var burst = new List<LogEvent>();
            var reported = false;
            foreach (var process in who)
            {
                if (burst.Count > 0 && At(process) - At(burst[^1]) > TimeSpan.FromMinutes(10))
                {
                    Burst(burst);
                    burst = [];
                }
                burst.Add(process);
            }
            Burst(burst);

            void Burst(List<LogEvent> run)
            {
                if (reported || run.Count < DiscoveryTools) return;
                reported = true;
                Raise("discovery-commands", "Several discovery commands in one session",
                    $"{DiscoveryTools} or more commands that list users, groups or the network, run by one user within ten minutes.",
                    "Medium", run[DiscoveryTools - 1], $"{DiscoveryTools} commands run by {who.Key.User}, starting with {Program(run[0])}.",
                    new(run[0].EventId, $"{(Value(run[0], "User") is null ? "SubjectUserName" : "User")}={who.Key.User}"), run);
            }
        }

        Cloud(events, Raise);
        return alerts;
    }

    private const int RefusedApprovals = 3;

    /// <summary>The rules over a company's cloud email records.</summary>
    private static void Cloud(IReadOnlyList<LogEvent> events, Action<string, string, string, string, LogEvent, string, AlertSearch, IEnumerable<LogEvent>> raise)
    {
        foreach (var made in events.Where(e => e.Source == CloudCases.Audit && Value(e, "ForwardTo") is not null))
        {
            var user = Value(made, "UserPrincipalName")!;
            var to = Value(made, "ForwardTo")!;
            if (to.EndsWith(user[user.IndexOf('@')..], StringComparison.OrdinalIgnoreCase)) continue;
            raise("inbox-forwarding", "Inbox rule sends mail outside", "A new inbox rule that forwards mail to an address outside the company.", "Medium",
                made, $"{user} now forwards to {to}.", new(null, "ForwardTo=" + to), [made]);
        }

        foreach (var who in events.Where(e => e.Source == CloudCases.SignIn && Value(e, "ResultType") is "500121" or "50074")
                     .GroupBy(e => Value(e, "UserPrincipalName")!, StringComparer.OrdinalIgnoreCase))
        {
            if (who.Count() < RefusedApprovals) continue;
            raise("approval-refused", "Sign-in approval refused again and again",
                $"One account where the password was right and the second step was not passed, {RefusedApprovals} or more times.", "High",
                who.First(), $"{who.Key}: {who.Count()} times, first from {Value(who.First(), "IpAddress")}.",
                new(null, "UserPrincipalName=" + who.Key),
                [.. who, .. events.Where(e => e.Source == CloudCases.SignIn && Value(e, "ResultType") == "0"
                    && Value(e, "UserPrincipalName") == who.Key && Value(e, "IpAddress") == Value(who.First(), "IpAddress") && At(e) > At(who.First()))]);
        }

        foreach (var from in events.Where(e => e.Source == CloudCases.SignIn && Value(e, "ResultType") is not "0").GroupBy(e => Value(e, "IpAddress")!))
        {
            var accounts = from.Select(e => Value(e, "UserPrincipalName")).Distinct(StringComparer.OrdinalIgnoreCase).Count();
            // The office address fails now and then for many people, over days. A spray does it within the hour.
            if (accounts < SprayAccounts || At(from.ElementAt(SprayAccounts - 1)) - At(from.First()) > TimeSpan.FromHours(1)) continue;
            raise("cloud-password-spray", "Cloud sign-ins failing for many accounts",
                $"One address failing to sign in as {SprayAccounts} or more accounts within an hour.", "High", from.First(),
                $"{from.Count()} failed sign-ins for {accounts} accounts from {from.Key}.", new(null, "IpAddress=" + from.Key), from);
        }
    }

    /// <summary>A field's value, or nothing when it is absent or a dash.</summary>
    public static string? Value(LogEvent e, string name) =>
        e.Fields.FirstOrDefault(f => f.Name == name)?.Value is { Length: > 0 } v && v != "-" ? v : null;

    /// <summary>The account a record is about: who ran a process, or whose logon it was.</summary>
    public static string? AccountOf(LogEvent e) =>
        Value(e, "User") ?? Value(e, "TargetUserName") ?? Value(e, "SubjectUserName") ?? Value(e, "UserPrincipalName");

    public static bool IsExternal(string? address)
    {
        if (!IPAddress.TryParse(address, out var ip)) return false;
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip) || ip.IsIPv6LinkLocal) return false;
        var b = ip.GetAddressBytes();
        if (b.Length != 4) return (b[0] & 0xfe) != 0xfc;
        return !(b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and < 32) || (b[0] == 192 && b[1] == 168) || (b[0] == 169 && b[1] == 254) || b[0] == 0);
    }

    private static string Program(LogEvent e)
    {
        var path = Value(e, "Image") ?? Value(e, "NewProcessName") ?? "";
        return path[(path.LastIndexOf('\\') + 1)..];
    }

    private static bool IsDiscovery(LogEvent e)
    {
        var name = Program(e);
        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name[..^4];
        return Discovery.Contains(name, StringComparer.OrdinalIgnoreCase);
    }

    // net.exe hands its work to net1.exe: one command, two processes.
    private static bool IsSecondHalf(LogEvent e) =>
        Program(e).Equals("net1.exe", StringComparison.OrdinalIgnoreCase)
        && (Value(e, "ParentImage") ?? Value(e, "ParentProcessName"))?.EndsWith(@"\net.exe", StringComparison.OrdinalIgnoreCase) == true;

    // Putting someone into Domain Admins lists nothing, and raises an alert of its own.
    private static bool Adds(LogEvent e) => Value(e, "CommandLine") is { } line && line.Contains("Domain Admins", StringComparison.OrdinalIgnoreCase)
        && line.Contains(" /add", StringComparison.OrdinalIgnoreCase);

    private static DateTimeOffset At(LogEvent e) => DateTimeOffset.Parse(e.Time, CultureInfo.InvariantCulture);
}
