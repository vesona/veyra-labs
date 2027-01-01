using System.Text.Json.Serialization;
using Veyra.Labs.Environments;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

// Checking and scoring a problem, kept apart from the app's storage so that the browser demo (demo/) runs the same code.

/// <param name="Detail">What differed, when the check can say.</param>
public sealed record CheckOutcome(string Id, string Label, bool Passed, bool Collateral, string Detail = "")
{
    /// <summary>A success condition that was already met before the learner did anything. It must still hold, but earns no points.</summary>
    public bool MetAtStart { get; init; }

    /// <summary>Whether meeting it takes work, so that it earns points.</summary>
    [JsonIgnore] public bool Earns => !Collateral && !MetAtStart;
}
public sealed record ScoreLine(string Label, int Points);
public sealed record ScoreCard(bool Resolved, int Score, int Xp, CheckOutcome[] Checks, ScoreLine[] Breakdown)
{
    /// <summary>
    /// What XP and skill leave out of the score for hints. The score itself says how well the task was done. Cards saved
    /// before this took the hints off the score, and have none.
    /// </summary>
    public int HintsNotCounted { get; init; }
}

public static partial class Scoring
{
    /// <summary>What a hint leaves out of XP and skill, in points of the score. The score shown does not change.</summary>
    public const int HintWorth = 10;
    public const int CollateralPenalty = 15;
    public const int CausePenalty = 10;
    /// <summary>Less than a wrong pick, so that saying so beats guessing one of four.</summary>
    public const int UnsurePenalty = 5;
    public const int UnresolvedCap = 40;

    public static ScoreCard Score(int difficulty, CheckOutcome[] checks, int hints, bool solvedBefore, bool project = false, int causeCost = 0, bool exam = false)
    {
        var goals = checks.Where(c => c.Earns).ToArray();
        var passed = goals.Count(c => c.Passed);
        var broken = checks.Count(c => !c.Earns && !c.Passed);
        // Something the ticket asks for that was already there is still asked for.
        var resolved = checks.All(c => c.Passed || c.Collateral);

        var breakdown = new List<ScoreLine> { new($"Success conditions met: {passed} of {goals.Length}", (int)Math.Round(100.0 * passed / goals.Length)) };
        // While something asked for is still open, a step that waits for a later one looks the same as damage, so nothing
        // is taken for it. Once the task is done it counts. A mock exam is handed in once, so it always counts there.
        if (broken > 0)
            breakdown.Add(resolved || exam ? new($"New problems introduced: {broken}", -CollateralPenalty * broken)
                : new($"Not as it should be yet: {broken}, no points off", 0));
        if (hints > 0) breakdown.Add(new(HintLine(hints), 0));
        if (causeCost > 0) breakdown.Add(new("Cause not named", -causeCost));
        var score = Math.Clamp(breakdown.Sum(b => b.Points), 0, 100);
        if (!resolved && score > UnresolvedCap)
        {
            breakdown.Add(new($"{(project ? "Requirements not all met" : "Problem not resolved")}: capped at {UnresolvedCap}", UnresolvedCap - score));
            score = UnresolvedCap;
        }

        var xp = 0;
        var helped = Math.Min(score, HintWorth * hints);
        if (resolved)
        {
            xp = difficulty * (score - helped) / 2;
            if (hints == 0 && broken == 0 && causeCost == 0) xp += difficulty * 25;
            if (solvedBefore) xp /= 4; // replays teach less, so they pay less
        }
        return new ScoreCard(resolved, score, xp, checks, [.. breakdown]) { HintsNotCounted = helped };
    }

    /// <summary>The record of the help used, on a card.</summary>
    public static string HintLine(int hints) => $"Hints used: {hints}, no points off";

    /// <summary>An unsolved card never scores lower than the work already shown, and never higher than unsolved work can.</summary>
    public static ScoreCard KeepShownWork(ScoreCard now, ScoreCard shown)
    {
        var score = Math.Min(shown.Score, UnresolvedCap);
        return now.Resolved || score <= now.Score ? now
            : now with { Score = score, Breakdown = [.. now.Breakdown, new("Work shown before the restart", score - now.Score)] };
    }
}

public static class LabChecks
{
    public static async Task<CheckOutcome[]> RunAsync(ILab lab, ILabCatalog catalog, ExerciseDefinition exercise)
    {
        var probes = exercise.Checks.Select(c => catalog.Probe(c.Condition)).ToArray();
        var outputs = await lab.RunChecksAsync(probes.Select(p => p.Command).ToArray(), CancellationToken.None);
        return exercise.Checks.Select((check, i) =>
        {
            var passed = probes[i].Passes(outputs[i]);
            return new CheckOutcome(check.Id, check.Label, passed, check.Collateral, passed ? "" : check.IfNotMet ?? CheckAdvice.For(check.Type, check.Args));
        }).ToArray();
    }

    /// <summary>A simulated server as the learner first finds it.</summary>
    public static SimulatedLab FreshServer(ExerciseDefinition exercise)
    {
        var fresh = new SimulatedLab();
        foreach (var step in exercise.Operations) fresh.Machine.Apply(step);
        return fresh;
    }

    /// <summary>Marks the success conditions that an untouched server already meets, so that only work earns points.</summary>
    public static async Task<CheckOutcome[]> MarkMetAtStartAsync(ILabCatalog catalog, ExerciseDefinition exercise, CheckOutcome[] outcomes)
    {
        var untouched = await RunAsync(FreshServer(exercise), catalog, exercise);
        // A server that needs no work at all is graded by every condition.
        if (untouched.All(c => c.Passed || c.Collateral)) return outcomes;
        var met = untouched.Where(c => c.Passed && !c.Collateral).Select(c => c.Id).ToHashSet();
        return [.. outcomes.Select(c => c with { MetAtStart = met.Contains(c.Id) })];
    }
}
