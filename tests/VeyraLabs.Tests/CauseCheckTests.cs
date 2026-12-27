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

    private const string Text = "I looked at the account and its settings.";

    private async Task<string> Start(string exercise)
    {
        var response = await _http.PostAsJsonAsync("/api/attempts", new { exerciseId = exercise, seed = 1 });
        return (await response.Content.ReadFromJsonAsync<AttemptView>())!.Id;
    }

    private async Task<AttemptView> Post(string path, object body)
    {
        var response = await _http.PostAsJsonAsync(path, body);
        return (await response.Content.ReadFromJsonAsync<AttemptView>())!;
    }

    [Fact]
    public async Task Nothing_about_the_cause_is_given_before_the_work_is_closed()
    {
        var id = await Start("account-expired");

        var early = await _http.GetAsync($"/api/attempts/{id}/cause");
        var guess = await _http.PostAsJsonAsync($"/api/attempts/{id}/cause", new { cause = "" });

        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, guess.StatusCode);
    }

    [Fact]
    public async Task The_review_waits_for_the_answer_and_the_work_cannot_be_changed()
    {
        var id = await Start("account-expired");
        var cause = Stated.Single(e => e.Id == "account-expired").Cause;

        var checkedWork = await Post($"/api/attempts/{id}/submit", new { text = Text, askCause = true });
        var question = await _http.GetFromJsonAsync<CauseQuestion>($"/api/attempts/{id}/cause");
        var again = await _http.PostAsJsonAsync($"/api/attempts/{id}/submit", new { text = Text });

        Assert.True(checkedWork.Debrief!.Asking);
        Assert.Equal("", checkedWork.Debrief.RootCause);
        Assert.Empty(checkedWork.Debrief.Solution);
        Assert.Null(checkedWork.Debrief.Held);
        Assert.Equal(4, question!.Choices.Length);
        Assert.Contains(cause, question.Choices);
        Assert.NotEqual(HttpStatusCode.OK, again.StatusCode);

        var made = await _http.PostAsJsonAsync($"/api/attempts/{id}/cause", new { cause = "Something else" });
        Assert.Equal(HttpStatusCode.BadRequest, made.StatusCode);
        var named = await Post($"/api/attempts/{id}/cause", new { cause });
        Assert.True(named.Debrief!.Cause!.Right);
        Assert.False(named.Debrief.Asking);
        Assert.NotEqual("", named.Debrief.RootCause);
        Assert.DoesNotContain(named.Debrief.Card.Breakdown, line => line.Label.Contains("cause", StringComparison.OrdinalIgnoreCase));
        var twice = await _http.PostAsJsonAsync($"/api/attempts/{id}/cause", new { cause });
        Assert.Equal(HttpStatusCode.Conflict, twice.StatusCode);
    }

    [Fact]
    public async Task Not_being_sure_costs_less_than_a_wrong_pick()
    {
        var id = await Start("account-expired");
        await Post($"/api/attempts/{id}/submit", new { text = Text, askCause = true });

        var view = await Post($"/api/attempts/{id}/cause", new { cause = "" });

        Assert.False(view.Debrief!.Cause!.Right);
        Assert.Contains(view.Debrief.Card.Breakdown, line => line.Points == -Scoring.UnsurePenalty);
        // Guessing one of four costs more on average than saying so.
        Assert.True(Scoring.CausePenalty * 3 > Scoring.UnsurePenalty * 4);
    }
}
