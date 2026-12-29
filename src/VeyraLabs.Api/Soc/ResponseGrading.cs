using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Soc;

/// <param name="PeopleStopped">People who had no part in an attack and could not do something because of an action.</param>
public sealed record ResponseOutcome(QuestionResult[] Results, int PeopleStopped, string Story, bool Running = false);

/// <summary>Grades a response by what it changed: never by which buttons were pressed.</summary>
public static class ResponseGrading
{
    /// <param name="never">The records of the untouched story that did not happen.</param>
    /// <param name="alerted">The record at which the first real alert was raised, for a company under attack.</param>
    public static ResponseOutcome Case(ShiftCase of, CaseFile file, LogEvent[] events, CaseFacts facts, HashSet<string> never,
        ResponseAction[] actions, int? alerted)
    {
        var marked = file.MaliciousRecords?.ToHashSet() ?? [];
        var intruders = events.Where(e => marked.Contains(e.Id)).Select(CaseReplay.Person).OfType<string>()
            .Concat(facts.Accounts).ToHashSet(StringComparer.OrdinalIgnoreCase);
        // Kept from working: something of theirs never happened, or it was on a computer while that was cut off.
        bool CutOff(LogEvent e) => actions.Any(a => a.Kind == ResponseAction.Isolate && a.Target == e.Host
            && CaseReplay.At(e) is var at && at > a.At && at <= (a.Undone ?? DateTimeOffset.MaxValue));
        var lost = events.Where(e => !marked.Contains(e.Id) && (CaseReplay.LoggedOn(e) || e.EventId is 4688 or 1 or 21 || e.Source == CloudCases.Mail && DetectionRules.Value(e, "Direction") == "Forwarded") && (never.Contains(e.Id) || CutOff(e)))
            .Where(e => CaseReplay.Person(e) is { } p && !intruders.Contains(p))
            .GroupBy(e => CaseReplay.Person(e)!, StringComparer.OrdinalIgnoreCase).ToArray();
        var people = lost.Length;
        var costs = lost.Select(p => $"At {file.Organization}, {p.Key} had no part in an attack and was kept from working: {Cause(p.First(), p.Key, actions)}.")
            .Concat(Needless(file, events, marked, never, facts, actions)).ToList();
        if (alerted is not { } first) return new([], people, string.Join("\n", costs));

        var after = events.Skip(first + 1).Where(e => marked.Contains(e.Id)).ToArray();
        var had = events.Take(first + 1).Where(e => marked.Contains(e.Id)).Select(Stages.Of).ToHashSet();
        var ahead = after.Where(e => Stages.Of(e) is { } stage && !had.Contains(stage)).GroupBy(e => Stages.Of(e)!).ToArray();
        var results = new List<QuestionResult>();
        foreach (var stage in ahead)
        {
            var kept = stage.All(e => never.Contains(e.Id));
            results.Add(new($"{of.Id}-kept-{stage.Key}", $"{file.Organization}: did you prevent the step “{Stages.Name(stage.Key)}”?", kept,
                kept ? "Yes" : "No, it happened", "Yes", kept ? "" : "It came after the first real alert, so there was time to cut the intruder off before it.",
                kept ? [] : [.. stage.Take(3)]));
        }
        // Stopped means the attack never reached its end, and nothing of it is left after the last action.
        var last = actions.Length == 0 ? DateTimeOffset.MaxValue : actions.Max(a => a.At);
        var stopped = after.Length == 0 || never.Contains(after[^1].Id) && after.All(e => never.Contains(e.Id) || CaseReplay.At(e) <= last);
        results.Add(new($"{of.Id}-stopped", $"{file.Organization}: was the attack stopped?", stopped, stopped ? "Yes" : "No", "Yes",
            stopped ? "" : "Isolating a computer, blocking an address, resetting a password, ending a session and removing a mail rule each cut off something different. "
                + "Pick what the intruder is using, and check whether colleagues need it too. A block here also closes the open connections of that address; on a real firewall that can be a separate step.", []));
        var story = ahead.Length == 0 ? "" : $"Had nobody acted at {file.Organization} after the first real alert, the intruder would also have done this: "
            + string.Join(", ", ahead.Select(s => Stages.Name(s.Key).ToLowerInvariant())) + ".";
        return new([.. results], people, string.Join("\n", costs.Prepend(story).Where(line => line.Length > 0)), !stopped);
    }

    /// <summary>Which of the learner's actions took this record away.</summary>
    private static string Cause(LogEvent e, string person, ResponseAction[] actions)
    {
        if (e.Source == CloudCases.Mail && actions.Any(a => a.Kind == ResponseAction.Rule && a.Target == DetectionRules.Value(e, "RuleId")))
            return "you removed a rule they use for their work";
        if (actions.Any(a => a.Kind == ResponseAction.Reset && a.Target.Equals(person, StringComparison.OrdinalIgnoreCase)))
            return "their password was reset";
        if (actions.FirstOrDefault(a => a.Kind == ResponseAction.Block && CaseReplay.Outside(e).Contains(a.Target)) is { } block)
            return $"you blocked {block.Target}, the address they work from";
        if (actions.FirstOrDefault(a => a.Kind == ResponseAction.Isolate && a.Target == e.Host) is { } isolate)
            return $"you cut {isolate.Target} off the network";
        return "one of your actions cut off what they needed";
    }

    /// <summary>Blocks on addresses no attack used, where ordinary traffic was lost. They cost no points by themselves.</summary>
    private static IEnumerable<string> Needless(CaseFile file, LogEvent[] events, HashSet<string> marked, HashSet<string> never,
        CaseFacts facts, ResponseAction[] actions) =>
        from action in actions
        where action.Kind == ResponseAction.Block
            && !facts.Addresses.Any(a => CaseFacts.Matches("ipAddress", a, action.Target))
            && !events.Any(e => marked.Contains(e.Id) && CaseReplay.Outside(e).Contains(action.Target))
        let cut = events.Count(e => never.Contains(e.Id) && CaseReplay.Outside(e).Contains(action.Target))
        where cut > 0
        select $"At {file.Organization} you blocked {action.Target}, which no attack used. That also stopped ordinary traffic: {cut} {(cut == 1 ? "record" : "records")}.";

    /// <summary>A shift that left an attack running is not solved, however well it was read.</summary>
    public static ScoreCard Running(ScoreCard card, bool running)
    {
        if (!running) return card;
        var score = Math.Min(card.Score, Scoring.UnresolvedCap);
        ScoreLine[] breakdown = score == card.Score ? card.Breakdown
            : [.. card.Breakdown, new ScoreLine($"An attack was not stopped: capped at {Scoring.UnresolvedCap}", score - card.Score)];
        return card with { Resolved = false, Score = score, Xp = 0, Breakdown = breakdown };
    }

    /// <summary>Takes points for work stopped that had no part in an attack.</summary>
    public static ScoreCard WorkLost(ScoreCard card, int people)
    {
        if (people == 0) return card;
        var score = Math.Max(0, card.Score - Scoring.CollateralPenalty * people);
        var line = new ScoreLine($"People kept from working who had no part in it: {people}", score - card.Score);
        return card with
        {
            Resolved = card.Resolved && score > Scoring.UnresolvedCap, Score = score,
            Xp = card.Score == 0 ? 0 : card.Xp * score / card.Score, Breakdown = [.. card.Breakdown, line],
        };
    }
}
