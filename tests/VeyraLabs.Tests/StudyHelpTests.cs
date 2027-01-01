using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Learning;

namespace VeyraLabs.Tests;

public sealed class StudyHelpTests : IDisposable
{
    private readonly FakeModelServer _model = new();
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;
    private readonly Lesson _lesson = LessonLibrary.Find("rhcsa-first-commands")!;

    public StudyHelpTests() => _http = _app
        .WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<HttpMessageHandler>(_model)))
        .CreateClient(new() { BaseAddress = new Uri("http://localhost") });

    public void Dispose() => _app.Dispose();

    private async Task<(string Reply, string Sent)> Ask(string kind, bool revealed, params (string Id, string Choice)[] picks)
    {
        var open = _lesson.Checks.Select(c => c.Id).ToArray();
        // As the page sends it: every check still hidden is named as open.
        var response = await _http.PostAsJsonAsync("/api/helper/chat", new
        {
            mode = "ask", question = "Why is my answer wrong?", lessonId = _lesson.Id, questions = open,
            study = new { kind, revealed, picks = picks.Select(p => new { id = p.Id, choice = p.Choice }) },
        });
        var reply = await response.Content.ReadAsStringAsync();
        var body = _model.Requests.LastOrDefault(r => r.Path.EndsWith("/completions")).Body;
        var sent = body is null ? "" : string.Join("\n", JsonDocument.Parse(body).RootElement.GetProperty("messages").EnumerateArray()
            .Select(m => m.GetProperty("content").GetString()));
        return (reply, sent);
    }

    [Fact]
    public async Task A_shown_answer_goes_with_the_app_own_explanation()
    {
        var check = _lesson.Checks[0];
        var (_, sent) = await Ask("explain", revealed: true, (check.Id, check.Wrong[0]));
        Assert.Contains($"Right choice: {check.Answer}", sent);
        Assert.Contains(check.Why, sent);
        Assert.DoesNotContain(OpenQuestions.Rules, sent);
    }

    [Fact]
    public async Task A_hidden_answer_is_not_marked_and_a_reply_that_names_it_is_held_back()
    {
        var check = _lesson.Checks[0];
        _model.Stream = $"You should have picked {check.Answer}.";
        var (reply, sent) = await Ask("explain", revealed: false, (check.Id, check.Wrong[0]));
        Assert.DoesNotContain("Right choice:", sent);
        Assert.StartsWith("The app held that answer back", reply);
        Assert.Contains(check.Prompt, reply);
    }

    [Fact]
    public async Task A_summary_counts_every_answer_and_names_the_parts_to_read()
    {
        var picks = _lesson.Checks.Select((c, i) => (c.Id, i == 0 ? c.Answer : c.Wrong[0])).ToArray();
        var (_, sent) = await Ask("summary", revealed: false, picks);
        Assert.Contains("(right)", sent);
        Assert.Contains("(wrong, hidden)", sent);
        Assert.Contains("Lesson part: ", sent);
    }

    [Fact]
    public async Task A_recap_is_made_from_the_lesson()
    {
        var (_, sent) = await Ask("recap", revealed: false);
        Assert.Contains(_lesson.Parts[0].Title, sent);
        Assert.DoesNotContain(OpenQuestions.Rules, sent);
    }

    [Fact]
    public async Task A_question_from_the_bank_is_found_by_its_id()
    {
        var question = _app.Services.GetRequiredService<VeyraLabs.Api.Questions.QuestionService>().Next("").Questions[0];
        var (_, sent) = await Ask("explain", revealed: false, (question.Id, question.Options[0]));
        Assert.Contains(question.Prompt, sent);
        Assert.Contains("Explanation: ", sent);
    }

    [Fact]
    public async Task A_choice_that_was_not_offered_is_refused()
    {
        var (reply, _) = await Ask("explain", revealed: true, (_lesson.Checks[0].Id, "made up"));
        Assert.Contains("Pick one of the answers shown.", reply);
    }
}
