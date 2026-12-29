using System.Collections.Concurrent;
using System.Globalization;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Soc;

/// <summary>What the learner asks to do to one company.</summary>
/// <param name="AlertId">The alert being worked. Without a clock, the action counts from when it was raised.</param>
public sealed record Respond(string CaseId, string Kind, string Target, string? AlertId = null);
public sealed record OpenSession(string Id, string Label);
public sealed record ActionTaken(int Id, string Kind, string Target, string Time, bool Undone);
/// <summary>What one company has that can be acted on, taken only from the records the learner can already see.</summary>
public sealed record ResponseCase(string CaseId, string Now, string[] Computers, string[] Addresses, string[] Accounts,
    OpenSession[] Sessions, ActionTaken[] Done, OpenSession[] Rules);
public sealed record ResponseView(bool Clock, int Minutes, bool MoreComing, ResponseCase[] Cases);

/// <summary>
/// The part of a shift where the learner responds. Each company has its own clock, which starts early on its second day
/// and moves a minute for every alert decided. Reading never moves it. With the clock off, every record is there from the
/// start and an action counts from the alert it was taken on.
/// </summary>
public sealed partial class SocService
{
    private const int MostActions = 40;
    private readonly ConcurrentDictionary<string, (string Actions, CaseReplay Replay, LogEvent[] Happens, HashSet<string> Never)> _replays = new();

    private (CaseReplay Replay, LogEvent[] Happens, HashSet<string> Never) Replayed(Shift shift, string caseId)
    {
        var actions = (shift.Actions ?? []).Where(a => a.CaseId == caseId).ToArray();
        var key = string.Join(';', actions.Select(a => a.ToString()));
        if (_replays.TryGetValue(caseId, out var known) && known.Actions == key) return (known.Replay, known.Happens, known.Never);
        var replay = known.Replay ?? new CaseReplay(cases.Events(caseId), File(caseId));
        var (happens, never) = replay.Apply(actions);
        // A shift holds a few companies, so this never grows past a few shifts' worth.
        if (_replays.Count > 12) _replays.Clear();
        _replays[caseId] = (key, replay, happens, never);
        return (replay, happens, never);
    }

    private static DateTimeOffset Now(Shift shift, ShiftCase of) => of.Start!.Value.AddMinutes(shift.Minutes);

    private LogEvent[] Seen(Shift shift, string caseId) => Seen(shift, shift.Cases.First(c => c.Id == caseId));

    private LogEvent[] Seen(Shift shift, ShiftCase of)
    {
        if (!shift.Options.Timed) return cases.Events(of.Id);
        var now = Now(shift, of);
        return [.. Replayed(shift, of.Id).Happens.TakeWhile(e => CaseReplay.At(e) <= now)];
    }

    /// <summary>The first record at which the rules raise an alert that is wanted, or nothing.</summary>
    private static int? FirstRaise(string caseId, LogEvent[] events, Func<SocAlert, bool> wanted)
    {
        if (!DetectionRules.Run(caseId, events).Any(wanted)) return null;
        int low = 1, high = events.Length;
        while (low < high)
        {
            var middle = (low + high) / 2;
            if (DetectionRules.Run(caseId, events[..middle]).Any(wanted)) high = middle;
            else low = middle + 1;
        }
        return low - 1;
    }

    /// <summary>
    /// Where a company's clock begins: at the first alert raised after a day of logs, so there is history to compare
    /// with and something in the queue. A night that only raised alerts on its first day begins early on its second.
    /// </summary>
    private static DateTimeOffset StartOf(string caseId, GeneratedCase made, Random random)
    {
        var events = made.Events;
        var day = DateTimeOffset.Parse(made.File.WindowStart, CultureInfo.InvariantCulture).AddDays(1);
        var quiet = day.AddMinutes(random.Next(60, 240));
        var before = DetectionRules.Run(caseId, [.. events.TakeWhile(e => CaseReplay.At(e) <= day)]).Select(Key).ToHashSet();
        return FirstRaise(caseId, events, a => !before.Contains(Key(a))) is { } index ? CaseReplay.At(events[index]) : quiet;
    }

    private static string Key(SocAlert a) => $"{a.CaseId}|{a.Rule}|{a.Host}|{a.Search.Text}";

    /// <summary>Adds the alerts that have been raised by now, and brings the older ones up to date.</summary>
    private Shift Refresh(Shift shift)
    {
        var alerts = shift.Alerts.ToList();
        foreach (var one in shift.Cases)
            foreach (var raised in DetectionRules.Run(one.Id, Seen(shift, one)))
            {
                var at = alerts.FindIndex(a => Key(a) == Key(raised));
                if (at < 0) alerts.Add(raised with { Id = (alerts.Count + 1).ToString(CultureInfo.InvariantCulture) });
                else alerts[at] = raised with { Id = alerts[at].Id };
            }
        return shift with { Alerts = [.. alerts] };
    }

    /// <summary>
    /// How many minutes from now until the next alert that is not in the queue, or nothing when none is coming. Exact,
    /// so waiting lands on the moment it is raised and there is still time to act on it.
    /// </summary>
    private double? NextAlert(Shift shift)
    {
        if (!shift.Options.Timed) return null;
        var known = shift.Alerts.Select(Key).ToHashSet();
        double? soonest = null;
        foreach (var one in shift.Cases)
        {
            var happens = Replayed(shift, one.Id).Happens;
            if (FirstRaise(one.Id, happens, a => !known.Contains(Key(a))) is not { } index) continue;
            // A millisecond over, so rounding can never leave the clock just short of it.
            var minutes = Math.Max(0, (CaseReplay.At(happens[index]) - Now(shift, one)).TotalMinutes) + 1.0 / 60_000;
            soonest = Math.Min(soonest ?? minutes, minutes);
        }
        return soonest;
    }

    private Shift Decided(Shift shift)
    {
        var before = shift.Decided ?? [];
        var first = shift.Decisions.Where(d => d.Value.Verdict.Length > 0 && !before.Contains(d.Key)).Select(d => d.Key).ToArray();
        return first.Length == 0 ? shift : Refresh(shift with { Minutes = shift.Minutes + first.Length, Decided = [.. before, .. first] });
    }

    public Task<ShiftView> WaitAsync(string attemptId) => ChangeAsync(attemptId, (attempt, shift) =>
    {
        if (!shift.Options.Timed) throw new LabException("This shift has no clock.", 409);
        var open = shift.Alerts.Any(a => shift.Decisions.GetValueOrDefault(a.Id)?.Verdict is not (ShiftGrading.Escalate or ShiftGrading.Close));
        // With nothing open there is nothing to do but wait for the next alert.
        var minutes = open ? 1 : NextAlert(shift) ?? throw new LabException("No more alerts are coming. Hand over the shift.", 409);
        return Refresh(shift with { Minutes = shift.Minutes + minutes });
    });

    public Task<ShiftView> RespondAsync(string attemptId, Respond request) => ChangeAsync(attemptId, (attempt, shift) =>
    {
        var one = shift.Cases.FirstOrDefault(c => c.Id == request.CaseId) ?? throw new LabException("That company is not in this shift.", 404);
        var panel = PanelOf(shift, one);
        var there = request.Kind switch
        {
            ResponseAction.Isolate => panel.Computers.Contains(request.Target),
            ResponseAction.Block => panel.Addresses.Contains(request.Target),
            ResponseAction.Reset => panel.Accounts.Contains(request.Target),
            ResponseAction.End => panel.Sessions.Any(s => s.Id == request.Target),
            ResponseAction.Rule => panel.Rules.Any(r => r.Id == request.Target),
            _ => false,
        };
        if (!there) throw new LabException("There is nothing by that name to act on.", 409);
        var actions = shift.Actions ?? [];
        if (actions.Length >= MostActions) throw new LabException("That is as many actions as one shift takes.", 409);
        if (actions.Any(a => a.CaseId == one.Id && a.Kind == request.Kind && a.Target == request.Target && a.Undone is null && a.Kind != ResponseAction.Reset))
            throw new LabException("That is already done.", 409);
        var alert = shift.Options.Timed ? null : shift.Alerts.FirstOrDefault(a => a.Id == request.AlertId && a.CaseId == one.Id)
            ?? throw new LabException("Open one of this company's alerts first.", 409);
        var at = alert is null ? Now(shift, one) : DateTimeOffset.Parse(alert.Time, CultureInfo.InvariantCulture);
        var action = new ResponseAction(actions.Length + 1, one.Id, request.Kind, request.Target, at);
        store.AddEvent(attempt.Id, "Responded", $"{request.Kind} {request.Target} at {File(one.Id).Organization}");
        return shift with { Actions = [.. actions, action] };
    });

    public Task<ShiftView> UndoAsync(string attemptId, int actionId) => ChangeAsync(attemptId, (attempt, shift) =>
    {
        var action = (shift.Actions ?? []).FirstOrDefault(a => a.Id == actionId) ?? throw new LabException("Unknown action.", 404);
        if (action.Kind is not (ResponseAction.Isolate or ResponseAction.Block) || action.Undone is not null)
            throw new LabException("That cannot be taken back.", 409);
        // Without a clock, taking it back means it was never done.
        var now = shift.Options.Timed ? Now(shift, shift.Cases.First(c => c.Id == action.CaseId)) : action.At;
        store.AddEvent(attempt.Id, "Took back a response", $"{action.Kind} {action.Target}");
        return shift with { Actions = [.. shift.Actions!.Select(a => a.Id == actionId ? a with { Undone = now } : a)] };
    });

    private async Task<ShiftView> ChangeAsync(string attemptId, Func<AttemptRecord, Shift, Shift> change)
    {
        await attempts.Records.WaitAsync();
        try
        {
            var (attempt, shift) = Active(attemptId);
            if (!shift.Options.Respond) throw new LabException("This shift was started without responses.", 409);
            cases.SaveShift(attempt.Id, change(attempt, shift));
            return View(attemptId);
        }
        finally { attempts.Records.Release(); }
    }

    private ResponseCase PanelOf(Shift shift, ShiftCase of)
    {
        var seen = Seen(shift, of);
        // Without a clock the whole night is there, so a session that was closed later can still be chosen.
        var closed = seen.Where(e => shift.Options.Timed && e.EventId is 4634 or 4647).Select(e => (e.Host, DetectionRules.Value(e, "TargetLogonId"))).ToHashSet();
        var sessions = seen.Where(e => e.EventId == 4624 && DetectionRules.Value(e, "LogonType") == "10" && !closed.Contains((e.Host, DetectionRules.Value(e, "TargetLogonId"))))
            .Select(e => new OpenSession($"{e.Host}/{DetectionRules.Value(e, "TargetLogonId")?.ToLowerInvariant()}",
                $"{DetectionRules.Value(e, "TargetUserName")} on {e.Host}, from {DetectionRules.Value(e, "IpAddress")}, since {CaseReplay.At(e).UtcDateTime:d MMM HH:mm}"));
        // A cloud session is one person on one device. Those are ended the same way.
        var cloud = seen.Where(e => e.Source == CloudCases.SignIn && DetectionRules.Value(e, "ResultType") == "0")
            .DistinctBy(e => DetectionRules.Value(e, "SessionId"))
            .Select(e => new OpenSession($"{e.Host}/{DetectionRules.Value(e, "SessionId")?.ToLowerInvariant()}",
                $"{CaseReplay.Person(e)} on {e.Host}, from {DetectionRules.Value(e, "IpAddress")}, since {CaseReplay.At(e).UtcDateTime:d MMM HH:mm}"));
        var rules = seen.Where(e => e.Source == CloudCases.Audit && DetectionRules.Value(e, "RuleId") is not null)
            .Select(e => new OpenSession(DetectionRules.Value(e, "RuleId")!,
                $"\"{DetectionRules.Value(e, "Name")}\" on {CaseReplay.Person(e)}, forwards to {DetectionRules.Value(e, "ForwardTo")}"));
        static string[] Sorted(IEnumerable<string?> values) => [.. values.OfType<string>().Distinct(StringComparer.OrdinalIgnoreCase).Order(StringComparer.OrdinalIgnoreCase)];
        return new ResponseCase(of.Id, shift.Options.Timed ? Now(shift, of).UtcDateTime.ToString("O", CultureInfo.InvariantCulture) : "",
            Sorted(seen.Where(e => e.Source.StartsWith("windows", StringComparison.Ordinal)).Select(e => e.Host)),
            // Addresses that came to the company, not every site its people visited.
            Sorted(seen.Where(e => e.EventId is 4624 or 4625 || e.Source == CloudCases.SignIn || DetectionRules.Value(e, "direction") == "in")
                .Select(e => DetectionRules.Value(e, "IpAddress") ?? DetectionRules.Value(e, "sourceAddress")).Where(DetectionRules.IsExternal)),
            Sorted(seen.Where(e => e.EventId is 4624 or 4625 or 4740 or 4768 || e.Source == CloudCases.SignIn).Select(CaseReplay.Person)),
            [.. sessions, .. cloud],
            [.. (shift.Actions ?? []).Where(a => a.CaseId == of.Id)
                .Select(a => new ActionTaken(a.Id, a.Kind, a.Target, a.At.UtcDateTime.ToString("O", CultureInfo.InvariantCulture), a.Undone is not null))], [.. rules]);
    }

    private ResponseView ResponseViewOf(Shift shift) =>
        new(shift.Options.Timed, (int)shift.Minutes, NextAlert(shift) is not null, [.. shift.Cases.Select(c => PanelOf(shift, c))]);

    private ResponseOutcome ResponseOf(Shift shift, ShiftCase of, CaseFile file, LogEvent[] events, CaseFacts facts)
    {
        var (_, _, never) = Replayed(shift, of.Id);
        var marked = file.MaliciousRecords?.ToHashSet() ?? [];
        var alerted = marked.Count == 0 ? null : FirstRaise(of.Id, events, a => a.Records.Any(marked.Contains));
        return ResponseGrading.Case(of, file, events, facts, never, (shift.Actions ?? []).Where(a => a.CaseId == of.Id).ToArray(), alerted);
    }
}
