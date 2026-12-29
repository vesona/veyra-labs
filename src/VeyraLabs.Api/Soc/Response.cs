using System.Globalization;
using VeyraLabs.Api.Investigations;

namespace VeyraLabs.Api.Soc;

/// <summary>Something the learner did to stop an attack, from a moment on the company's own clock.</summary>
/// <param name="Undone">When it was taken back, if it was.</param>
public sealed record ResponseAction(int Id, string CaseId, string Kind, string Target, DateTimeOffset At, DateTimeOffset? Undone = null)
{
    public const string Isolate = "isolate";
    public const string Block = "block";
    public const string Reset = "reset";
    public const string End = "end";
    /// <summary>Removes an inbox rule, so it stops sending mail on.</summary>
    public const string Rule = "rule";
}

/// <summary>
/// One company's story with the learner's actions in it. Veyra wrote everything that would happen if nobody did
/// anything, so an action only takes away what it would have stopped, and leaves a few refused attempts behind. It treats
/// an attacker's records and a colleague's the same way, so what disappears says nothing about who was who.
/// </summary>
public sealed class CaseReplay
{
    private const int MostRefused = 3;
    private static readonly string[] AddressFields = ["IpAddress", "sourceAddress", "destinationAddress", "Address", "Param3"];

    private readonly LogEvent[] _events;
    private readonly DateTimeOffset[] _time;
    private readonly string?[] _session;
    private readonly string?[] _from;
    private readonly string?[] _through;
    private readonly string?[] _step;
    private readonly Dictionary<string, CaseStep> _steps;
    private readonly Dictionary<string, string> _hostOfAddress = [];

    public static DateTimeOffset At(LogEvent e) => DateTimeOffset.Parse(e.Time, CultureInfo.InvariantCulture);

    public CaseReplay(LogEvent[] events, CaseFile file)
    {
        _events = events;
        _time = [.. events.Select(At)];
        _steps = (file.Steps ?? []).ToDictionary(s => s.Id);
        _step = [.. events.Select(e => file.RecordSteps?.GetValueOrDefault(e.Id))];
        _session = Sessions();
        (_from, _through) = Connections();
        FindAddresses();
    }

    private static string? Value(LogEvent e, string name) => DetectionRules.Value(e, name);
    private static string? Plain(string? address) => address?.Replace("::ffff:", "");

    public static IEnumerable<string> Outside(LogEvent e) =>
        AddressFields.Select(f => Plain(Value(e, f))).OfType<string>().Where(DetectionRules.IsExternal);

    private static bool SignIn(LogEvent e) => e.EventId is 4624 or 4625 or 4768 or 4771 or 4776 || e.Source == CloudCases.SignIn;

    /// <summary>A sign-in that worked, and so opened a session.</summary>
    public static bool LoggedOn(LogEvent e) => e.EventId == 4624 || e.Source == CloudCases.SignIn && Value(e, "ResultType") == "0";

    /// <summary>The person a record is about, or nothing for the machines' own accounts.</summary>
    public static string? Person(LogEvent e)
    {
        var name = DetectionRules.AccountOf(e) ?? (e.EventId == 1149 ? Value(e, "Param1") : null);
        if (name is null) return null;
        name = name[(name.LastIndexOf('\\') + 1)..].Split('@')[0];
        return name.EndsWith('$') || name.Contains("SERVICE", StringComparison.Ordinal) || name is "SYSTEM" or "Domain Admins"
            || name.StartsWith("DWM-", StringComparison.Ordinal) || name.StartsWith("UMFD-", StringComparison.Ordinal) ? null : name;
    }

    private static string? LogonId(LogEvent e)
    {
        var id = e.EventId is 4624 or 4634 or 4647 && e.Source == "windows.security" ? Value(e, "TargetLogonId") : Value(e, "LogonId") ?? Value(e, "SubjectLogonId") ?? Value(e, "SessionId");
        // The system's own sessions are not anybody's to end.
        return id is null || id.ToLowerInvariant() is "0x0" or "0x3e7" or "0x3e4" or "0x3e5" ? null : e.Host + "/" + id.ToLowerInvariant();
    }

    /// <summary>Which signed-in session each record belongs to, where that can be told.</summary>
    private string?[] Sessions()
    {
        var sessions = new string?[_events.Length];
        var processes = new Dictionary<string, string>();
        var latest = new Dictionary<string, string>();
        for (var i = 0; i < _events.Length; i++)
        {
            var e = _events[i];
            var session = LogonId(e);
            var process = Value(e, "ProcessGuid");
            if (process is not null)
            {
                if (session is not null) processes[process] = session;
                else processes.TryGetValue(process, out session);
            }
            var person = Person(e);
            // Remote desktop records carry no logon id: the same person's last session on that computer.
            if (session is null && person is not null && e.Source.Contains("terminal", StringComparison.Ordinal)) latest.TryGetValue(e.Host + "/" + person, out session);
            if (session is not null && e.EventId == 4624 && person is not null) latest[e.Host + "/" + person] = session;
            sessions[i] = session;
        }
        // The first records of a connection come just before its logon.
        for (var i = 0; i < _events.Length; i++)
        {
            var e = _events[i];
            if (sessions[i] is not null || (e.EventId is not (1149 or 4776 or 261) && !e.Source.StartsWith("firewall", StringComparison.Ordinal))) continue;
            for (var j = i + 1; j < _events.Length && (_time[j] - _time[i]).TotalSeconds <= 10; j++)
                if (_events[j].EventId == 4624 && sessions[j] is not null
                    && (Person(_events[j]) is { } person && person == Person(e) || Plain(Value(_events[j], "IpAddress")) is { } from && from == Value(e, "sourceAddress")))
                {
                    sessions[i] = sessions[j];
                    break;
                }
        }
        return sessions;
    }

    /// <summary>
    /// The outside address behind each record that does not name one: what a computer writes about a connection while
    /// it is being made, or while a password is checked, belongs to the logon or connection nearest to it in time. So
    /// does the computer that was asked: cut it off and the domain controller is never asked to check anything.
    /// </summary>
    private (string?[] From, string?[] Through) Connections()
    {
        var from = new string?[_events.Length];
        var through = new string?[_events.Length];
        for (var i = 0; i < _events.Length; i++)
        {
            var e = _events[i];
            if (e.EventId is not (261 or 1149 or 4740 or 4776)) continue;
            var person = Person(e);
            var nearest = TimeSpan.FromSeconds(10);
            // Outwards from the record, both ways, until too long before or after.
            foreach (var step in (ReadOnlySpan<int>)[-1, 1])
                for (var j = i + step; j >= 0 && j < _events.Length && (_time[j] - _time[i]).Duration() <= nearest; j += step)
                {
                    var other = _events[j];
                    if (other.EventId is not (4624 or 4625) || Value(other, "IpAddress") is null) continue;
                    if (person is not null && Person(other) is { } named && !string.Equals(named, person, StringComparison.OrdinalIgnoreCase)) continue;
                    nearest = (_time[j] - _time[i]).Duration();
                    from[i] = Outside(other).FirstOrDefault();
                    through[i] = from[i] is null ? null : other.Host;
                    break;
                }
        }
        return (from, through);
    }

    /// <summary>Which computer has which address inside: the same name lookup seen on the wire and on the computer.</summary>
    private void FindAddresses()
    {
        var asked = Enumerable.Range(0, _events.Length).Where(i => _events[i].EventId == 22 && Value(_events[i], "QueryName") is not null)
            .ToLookup(i => Value(_events[i], "QueryName")!);
        var votes = new Dictionary<(string Address, string Host), int>();
        for (var i = 0; i < _events.Length; i++)
        {
            if (_events[i].Source != "dns.zeek" || Value(_events[i], "query") is not { } name || Value(_events[i], "id.orig_h") is not { } from) continue;
            foreach (var j in asked[name].Where(j => Math.Abs((_time[j] - _time[i]).TotalSeconds) < 30))
                votes[(from, _events[j].Host)] = votes.GetValueOrDefault((from, _events[j].Host)) + 1;
        }
        foreach (var address in votes.GroupBy(v => v.Key.Address)) _hostOfAddress[address.Key] = address.MaxBy(v => v.Value).Key.Host;
    }

    /// <summary>What happens with these actions taken, and which records of the untouched story never do.</summary>
    public (LogEvent[] Happens, HashSet<string> Never) Apply(IEnumerable<ResponseAction> actions)
    {
        var gone = new bool[_events.Length];
        var refused = new Dictionary<int, LogEvent>();
        var added = new List<LogEvent>();
        var never = new HashSet<string>();
        var cut = new HashSet<string>();
        var dead = new HashSet<string>();
        var steps = Enumerable.Range(0, _events.Length).Where(i => _step[i] is not null).GroupBy(i => _step[i]!)
            .Select(g => (Name: g.Key, Records: g.ToArray())).OrderBy(s => s.Records[0]).ToArray();

        foreach (var action in actions.OrderBy(a => a.At).ThenBy(a => a.Id))
        {
            var until = action.Undone ?? DateTimeOffset.MaxValue;
            var addresses = _hostOfAddress.Where(x => action.Kind == ResponseAction.Isolate && x.Value == action.Target).Select(x => x.Key).ToHashSet();
            bool Later(int i) => !gone[i] && _time[i] > action.At;

            // Sessions that cannot go on: the one ended, or those that came over what is now shut.
            if (action.Kind == ResponseAction.End) dead.Add(action.Target);
            for (var i = 0; i < _events.Length; i++)
            {
                if (!LoggedOn(_events[i]) || _session[i] is not { } session || gone[i] || _time[i] > until || Plain(Value(_events[i], "IpAddress")) is not { } from) continue;
                if (action.Kind == ResponseAction.Block && from == action.Target
                    || action.Kind == ResponseAction.Isolate && (_events[i].Host == action.Target || addresses.Contains(from)))
                    dead.Add(session);
            }

            bool Touches(int i)
            {
                if (_time[i] > until) return false;
                var e = _events[i];
                if (action.Kind == ResponseAction.Rule) return e.Source == CloudCases.Mail && Value(e, "RuleId") == action.Target;
                if (action.Kind == ResponseAction.Block) return _from[i] == action.Target || Outside(e).Contains(action.Target);
                if (action.Kind == ResponseAction.Reset) return SignIn(e) && string.Equals(Person(e), action.Target, StringComparison.OrdinalIgnoreCase);
                if (action.Kind != ResponseAction.Isolate) return false;
                var from = Plain(Value(e, "IpAddress") ?? Value(e, "id.orig_h") ?? Value(e, "sourceAddress"));
                var network = e.Source.StartsWith("firewall", StringComparison.Ordinal) || e.Source.StartsWith("dns", StringComparison.Ordinal)
                    || SignIn(e) && from is not null || e.EventId is 4769 or 22;
                return from is not null && addresses.Contains(from) || Plain(Value(e, "destinationAddress")) is { } to && addresses.Contains(to)
                    || network && e.Host == action.Target || _through[i] == action.Target;
            }

            // A step that can no longer begin takes with it everything that needed it.
            for (var changed = true; changed;)
            {
                changed = false;
                foreach (var (name, records) in steps)
                {
                    var later = records.Where(Later).ToArray();
                    if (later.Length == 0) continue;
                    var about = _steps.GetValueOrDefault(name);
                    var begins = _time[records[0]] > action.At;
                    var signIns = records.Where(i => LoggedOn(_events[i])).ToArray();
                    // A step cannot begin if its sign-in is turned away, if nothing of it is left, or if what it needs never was.
                    bool Stopped(int i) => gone[i] || Later(i) && (Touches(i) || _session[i] is { } s && dead.Contains(s));
                    if (signIns.Length > 0 && signIns.All(Stopped) || records.All(Stopped)
                        || begins && (about?.After is { } after && never.Contains(after)
                            || about?.Within is { } outer && (never.Contains(outer) || cut.Contains(outer))))
                        changed |= never.Add(name);
                    if (records.Any(i => _session[i] is { } s && dead.Contains(s)) || about?.Within is { } inside && cut.Contains(inside))
                        changed |= cut.Add(name);
                }
            }

            var shown = 0;
            for (var i = 0; i < _events.Length; i++)
            {
                if (!Later(i)) continue;
                var stepGone = _step[i] is { } step && (never.Contains(step) || cut.Contains(step));
                var touched = Touches(i);
                if (!stepGone && !touched && !(_session[i] is { } own && dead.Contains(own))) continue;
                gone[i] = true;
                if (LoggedOn(_events[i]) && _session[i] is { } never4624) dead.Add(never4624);
                // What was turned away at the door still leaves a line in the log.
                if (touched && shown < MostRefused && Refusal(action, _events[i]) is { } line)
                {
                    refused[i] = line;
                    shown++;
                }
            }
            if (action.Kind == ResponseAction.End && SignedOff(action) is { } signOff) added.Add(signOff);
        }

        var happens = new List<LogEvent>(_events.Length);
        var lost = new HashSet<string>();
        for (var i = 0; i < _events.Length; i++)
        {
            if (!gone[i]) happens.Add(_events[i]);
            else
            {
                lost.Add(_events[i].Id);
                if (refused.TryGetValue(i, out var line)) happens.Add(line);
            }
        }
        if (added.Count > 0) happens = [.. happens.Concat(added).OrderBy(At)];
        return ([.. happens], lost);
    }

    private static LogEvent? Refusal(ResponseAction action, LogEvent e)
    {
        LogEvent With(string summary, int eventId, params (string Name, string Value)[] changed) => e with
        {
            EventId = eventId, Summary = summary,
            Fields = [.. e.Fields.Where(f => changed.All(c => c.Name != f.Name)), .. changed.Select(c => new LogField(c.Name, c.Value))],
        };
        if (action.Kind == ResponseAction.Block && e.Source.StartsWith("firewall", StringComparison.Ordinal) && Value(e, "sourceAddress") == action.Target)
            return With($"block {Value(e, "direction")} {Value(e, "protocol")} {action.Target}:{Value(e, "sourcePort")} to {Value(e, "destinationAddress")}:{Value(e, "destinationPort")}",
                0, ("action", "block"));
        if (e.Source == CloudCases.SignIn && action.Kind is ResponseAction.Block or ResponseAction.Reset)
        {
            var (code, text) = action.Kind == ResponseAction.Block ? ("53003", "Blocked by a sign-in policy") : ("50126", "Wrong user name or password");
            return With($"{text}: {Value(e, "UserPrincipalName")}, from {Value(e, "IpAddress")}", 0,
                ("ResultType", code), ("ResultDescription", text), ("SessionId", ""));
        }
        if (action.Kind == ResponseAction.Reset && e.EventId is 4624 or 4625 && Value(e, "IpAddress") is { } from)
            return With($"Logon failed: {Value(e, "TargetUserName")}, from {from}, logon type {Value(e, "LogonType")}", 4625,
                ("Status", "0xc000006d"), ("SubStatus", "0xc000006a"), ("TargetLogonId", "0x0"), ("TargetUserSid", "S-1-0-0"));
        return null;
    }

    private LogEvent? SignedOff(ResponseAction action)
    {
        var opened = Enumerable.Range(0, _events.Length).FirstOrDefault(i => LoggedOn(_events[i]) && _session[i] == action.Target, -1);
        if (opened < 0) return null;
        var e = _events[opened];
        var time = action.At.UtcDateTime.ToString("O", CultureInfo.InvariantCulture);
        if (e.Source == CloudCases.SignIn)
            return new LogEvent($"response-{action.Id}", time, CloudCases.Audit, e.Host, 0, $"Sign-in session ended: {Value(e, "UserPrincipalName")}",
                [new("Operation", "Revoke sign-in session"), new("UserPrincipalName", Value(e, "UserPrincipalName") ?? "")]);
        var user = Value(e, "TargetUserName") ?? "";
        return new LogEvent($"response-{action.Id}", action.At.UtcDateTime.ToString("O", CultureInfo.InvariantCulture), "windows.security", e.Host, 4647,
            $"Logoff: {user}", [new("TargetUserName", user), new("TargetLogonId", Value(e, "TargetLogonId") ?? "")]);
    }
}
