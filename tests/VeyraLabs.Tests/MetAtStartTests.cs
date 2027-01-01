using System.Text.Json;
using VeyraLabs.Api;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>A condition that is already met before the learner starts earns no points, and must still hold at the end.</summary>
public sealed class MetAtStartTests
{
    private static readonly ExerciseLibrary Library = new();

    public static TheoryData<string> Tasks() => [.. Library.BuiltIn.Where(e => e.Id.StartsWith("rhcsa-", StringComparison.Ordinal)).Select(e => e.Id)];

    private static ScoreCard Score(CheckOutcome[] checks) => Scoring.Score(3, checks, hints: 0, solvedBefore: false);

    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task An_untouched_task_or_exam_scores_nothing(string id)
    {
        var definition = Library.Find(id)!;
        var width = definition.Variables.Count == 0 ? 1 : definition.Variables.Values.Max(v => v.Length);
        for (var i = 0; i < width; i++)
        {
            var picked = definition with { Variables = definition.Variables.ToDictionary(v => v.Key, v => new[] { v.Value[i % v.Value.Length] }) };
            var exercise = ExerciseLibrary.Instantiate(picked, 0);
            var catalog = OperatingSystems.Get(exercise.Os).Catalog;
            var outcomes = await LabChecks.RunAsync(LabChecks.FreshServer(exercise), catalog, exercise);

            var card = Score(await LabChecks.MarkMetAtStartAsync(catalog, exercise, outcomes));

            Assert.Equal((0, 0, false), (card.Score, card.Xp, card.Resolved));
            // A task of an exam that nobody touched must not be shown as done.
            Assert.All(exercise.Exam?.Tasks ?? [], task => Assert.Contains(task.Checks, c => !outcomes.Single(o => o.Id == c).Passed));
        }
    }

    [Fact]
    public void A_condition_met_at_the_start_only_matters_when_it_is_broken()
    {
        CheckOutcome Check(string id, bool passed, bool metAtStart) => new(id, id, passed, Collateral: false) { MetAtStart = metAtStart };

        var half = Score([Check("a", true, false), Check("b", false, false), Check("c", false, false), Check("there", true, true)]);
        Assert.Equal((33, false), (half.Score, half.Resolved));

        var all = Score([Check("a", true, false), Check("b", true, false), Check("there", true, true)]);
        Assert.Equal((100, true), (all.Score, all.Resolved));

        // The ticket asked for it, so without it the task is not done.
        var broken = Score([Check("a", true, false), Check("b", false, false), Check("c", false, false), Check("there", false, true)]);
        Assert.Equal((33 - Scoring.CollateralPenalty, false), (broken.Score, broken.Resolved));
        Assert.False(Score([Check("a", true, false), Check("there", false, true)]).Resolved);
    }

    [Fact]
    public void A_result_saved_before_this_rule_reads_the_same()
    {
        const string Saved = """[{"id":"a","label":"A","passed":true,"collateral":false,"detail":""},{"id":"b","label":"B","passed":true,"collateral":true,"detail":""}]""";
        var checks = JsonSerializer.Deserialize(Saved, AppJson.Default.CheckOutcomeArray)!;
        Assert.All(checks, c => Assert.False(c.MetAtStart));
        Assert.DoesNotContain("earns", JsonSerializer.Serialize(checks, AppJson.Default.CheckOutcomeArray), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void A_hint_takes_nothing_off_the_score_and_adds_nothing_to_xp()
    {
        CheckOutcome[] solved = [new("goal", "Goal", true, false)];
        var alone = Scoring.Score(2, solved, hints: 0, solvedBefore: false);
        var hinted = Scoring.Score(2, solved, hints: 2, solvedBefore: false);
        Assert.Equal((100, 100), (alone.Score, hinted.Score));
        Assert.Contains(hinted.Breakdown, line => line is { Points: 0 } && line.Label == Scoring.HintLine(2));
        // XP is what it was when hints came off the score.
        Assert.Equal((150, 80), (alone.Xp, hinted.Xp));
    }
}
