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
        var people = events.Where(e => !marked.Contains(e.Id) && e.EventId is 4624 or 4688 or 1 or 21 && (never.Contains(e.Id) || CutOff(e)))
            .Select(CaseReplay.Person).OfType<string>().Where(p => !intruders.Contains(p)).Distinct(StringComparer.OrdinalIgnoreCase).Count();
        if (alerted is not { } first) return new([], people, "");

        var after = events.Skip(first + 1).Where(e => marked.Contains(e.Id)).ToArray();
        var had = events.Take(first + 1).Where(e => marked.Contains(e.Id)).Select(Stages.Of).ToHashSet();
        var ahead = after.Where(e => Stages.Of(e) is { } stage && !had.Contains(stage)).GroupBy(e => Stages.Of(e)!).ToArray();
        var results = new List<QuestionResult>();
        foreach (var stage in ahead)
        {
            var kept = stage.All(e => never.Contains(e.Id));
            results.Add(new($"{of.Id}-kept-{stage.Key}", $"{file.Organization}: kept the intruder from this step: {Stages.Name(stage.Key).ToLowerInvariant()}", kept,
                kept ? "It never happened" : "It happened", "It could have been stopped", "", kept ? [] : [.. stage.Take(3)]));
        }
        // Stopped means an action cut something off, and nothing of the attack is left after the last one.
        var last = actions.Length == 0 ? DateTimeOffset.MaxValue : actions.Max(a => a.At);
        var stopped = after.Length == 0 || after.Any(e => never.Contains(e.Id)) && after.All(e => never.Contains(e.Id) || CaseReplay.At(e) <= last);
        results.Add(new($"{of.Id}-stopped", $"{file.Organization}: the attack is stopped", stopped, stopped ? "Stopped" : "Not stopped",
            "It could have been stopped", "", []));
        var story = ahead.Length == 0 ? "" : $"Had nobody acted at {file.Organization} after the first real alert, the intruder would also have done this: "
            + string.Join(", ", ahead.Select(s => Stages.Name(s.Key).ToLowerInvariant())) + ".";
        return new([.. results], people, story, !stopped);
    }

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
