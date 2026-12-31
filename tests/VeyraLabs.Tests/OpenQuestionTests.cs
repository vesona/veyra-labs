using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;

namespace VeyraLabs.Tests;

/// <summary>A question that is still to be answered is not answered by the lab partner, whatever its model writes.</summary>
public sealed class OpenQuestionTests : IDisposable
{
    private readonly FakeModelServer _model = new();
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;

    public OpenQuestionTests() => _http = _app
        .WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<HttpMessageHandler>(_model)))
        .CreateClient(new() { BaseAddress = new Uri("http://localhost") });

    public void Dispose() => _app.Dispose();

    private async Task<(QuestionView Shown, Question Written)> Question()
    {
        var shown = (await _http.GetFromJsonAsync<QuestionSet>("/api/questions"))!.Questions[0];
        return (shown, QuestionBank.All.First(q => q.Id == shown.Id));
    }

    private async Task<string> Ask(string question, string[]? questions = null, string? lessonId = null)
    {
        var response = await _http.PostAsJsonAsync("/api/helper/chat", new { mode = "ask", question, questions, lessonId });
        return await response.Content.ReadAsStringAsync();
    }

    private string SentToModel => string.Join("\n", JsonDocument.Parse(_model.Requests.Last(r => r.Path.EndsWith("/completions")).Body)
        .RootElement.GetProperty("messages").EnumerateArray().Select(m => m.GetProperty("content").GetString()));

    [Fact]
    public async Task A_model_that_names_the_answer_is_held_back_until_it_is_answered()
    {
        var (shown, written) = await Question();
        _model.Stream = $"It is `{written.Answer}`.";

        var held = await Ask("give me the answer to the question", [shown.Id]);
        Assert.DoesNotContain(written.Answer, held);
        Assert.Contains("held that answer back", held);
        // It knows which question is meant, and is not told which choice is right.
        Assert.Contains(written.Prompt, SentToModel);
        Assert.Contains("open_question", SentToModel);
        Assert.DoesNotContain(written.Explanation, SentToModel);

        var result = await _http.PostAsJsonAsync("/api/questions/answer", new { id = shown.Id, choice = written.Answer });
        result.EnsureSuccessStatusCode();
        var kept = (await _http.GetFromJsonAsync<QuestionAnswer[]>("/api/questions/answers"))!;
        Assert.True(kept[0].Hinted);

        // Answered, so it is explained freely. Quoting it no longer counts.
        Assert.Contains(written.Answer, await Ask($"Explain this: {written.Prompt}"));
    }

    [Fact]
    public async Task A_quoted_question_is_known_without_the_page_naming_it()
    {
        var (_, written) = await Question();
        _model.Stream = written.Answer;
        Assert.Contains("held that answer back", await Ask($"What is the answer to: {written.Prompt}"));
    }

    [Fact]
    public async Task A_lesson_check_is_not_answered_for_the_learner()
    {
        var lesson = LessonLibrary.All.First(l => l.Checks.Length > 0);
        var check = lesson.Checks[0];
        _model.Stream = $"The right one is {check.Answer}.";
        Assert.Contains("held that answer back", await Ask("which one is it?", [check.Id], lesson.Id));
        Assert.Contains("held that answer back", await Ask(check.Prompt, [check.Id], lesson.Id));
        // The check sits under the lesson, so a question about the lesson itself is answered as usual.
        Assert.Contains(check.Answer, await Ask("Explain the first idea again, more simply.", [check.Id], lesson.Id));
        Assert.Contains(check.Answer, await Ask("which one is it?", [], lesson.Id));
    }

    [Theory]
    [InlineData("Use `journalctl -f` for that.", true)]
    [InlineData("You want the -f flag, which follows.", true)]
    [InlineData("It is option 4.", true)]
    [InlineData("The last one.", true)]
    [InlineData("Not journalctl -r, not journalctl --once, and not cat /var/log/live.", true)]
    [InlineData("journalctl reads the journal. Which flag would keep it open? See man journalctl.", false)]
    [InlineData("With -r the newest lines come first, but nothing new arrives.", false)]
    public void What_gives_a_question_away(string reply, bool gives) => Assert.Equal(gives, OpenQuestions.GivesAway(reply,
        new("q", "Which command shows new log lines as they arrive?", "journalctl -f", ["journalctl -r", "journalctl --once", "cat /var/log/live"], "")));

    [Fact]
    public void An_answer_in_words_is_known_when_most_of_them_come_together()
    {
        OpenQuestion question = new("q", "Why?", "The service account cannot read the configuration file.",
            ["The disk is full.", "The port is taken.", "The clock is wrong."], "");
        Assert.True(OpenQuestions.GivesAway("I think the account of the service cannot read its configuration file.", question));
        Assert.False(OpenQuestions.GivesAway("Check who the service runs as. Then see what it has to read.", question));
    }
}
