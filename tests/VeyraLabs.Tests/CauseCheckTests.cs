using System.Net;
using System.Net.Http.Json;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class CauseCheckTests : IDisposable
{
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;

    public CauseCheckTests() => _http = _app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });

    public void Dispose() => _app.Dispose();

    private static readonly ExerciseDefinition[] Stated =
        [.. new ExerciseLibrary().All.Where(e => e is { Project: false, WritingOptional: false } && e.Cause.Length > 0)];

    [Fact]
    public void Every_stated_cause_has_three_others_of_its_own()
    {
        Assert.All(Stated, e =>
        {
            Assert.Equal(3, e.CauseOthers.Length);
            Assert.Equal(4, e.CauseOthers.Append(e.Cause).Distinct().Count());
        });
    }

    [Fact]
    public void The_true_cause_has_no_usual_length()
    {
        var places = new double[4];
        foreach (var e in Stated) places[e.CauseOthers.Count(other => other.Length < e.Cause.Length)]++;
        Assert.All(places, count => Assert.InRange(count / Stated.Length, 0.15, 0.37));
    }

    [Fact]
    public void A_missed_cause_costs_points_but_does_not_unsolve_the_problem()
    {
        CheckOutcome[] passed = [new("a", "a", true, false)];

        var named = Scoring.Score(2, passed, 0, false);
        var missed = Scoring.Score(2, passed, 0, false, causeCost: Scoring.CausePenalty);

        Assert.True(missed.Resolved);
        Assert.Equal(named.Score - Scoring.CausePenalty, missed.Score);
        Assert.True(missed.Xp < named.Xp);
    }

    [Fact]
    public async Task The_choice_is_marked_when_the_work_is_checked()
    {
        var response = await _http.PostAsJsonAsync("/api/attempts", new { exerciseId = "account-expired", seed = 1 });
        var started = await response.Content.ReadFromJsonAsync<AttemptView>();
        var question = await _http.GetFromJsonAsync<CauseQuestion>($"/api/attempts/{started!.Id}/cause");
        Assert.Equal(4, question!.Choices.Length);
        var cause = Stated.Single(e => e.Id == "account-expired").Cause;
        Assert.Contains(cause, question.Choices);
        var text = "I looked at the account and its settings.";

        var made = await _http.PostAsJsonAsync($"/api/attempts/{started.Id}/submit", new { text, cause = "Something else" });
        Assert.Equal(HttpStatusCode.BadRequest, made.StatusCode);
        var done = await _http.PostAsJsonAsync($"/api/attempts/{started.Id}/submit", new { text, cause = "" });
        var view = await done.Content.ReadFromJsonAsync<AttemptView>();

        Assert.False(view!.Debrief!.Cause!.Right);
        Assert.Equal(cause, view.Debrief.Cause.Answer);
        Assert.Contains(view.Debrief.Card.Breakdown, line => line.Points == -Scoring.UnsurePenalty);
        // Guessing one of four costs more on average than saying so.
        Assert.True(Scoring.CausePenalty * 3 > Scoring.UnsurePenalty * 4);
    }
}
