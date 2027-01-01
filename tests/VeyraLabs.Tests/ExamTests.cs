using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Services;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>A mock exam keeps its answers and all help back until it is handed in, then grades task by task.</summary>
public sealed class ExamTests(AppFactory factory) : IClassFixture<AppFactory>
{
    [Fact]
    public async Task Nothing_helps_while_an_exam_runs_and_the_result_is_told_by_task()
    {
        var client = factory.CreateClient();
        var chosen = await client.PutAsJsonAsync("/api/preferences", new { system = "rocky" });
        Assert.True(chosen.IsSuccessStatusCode, await chosen.Content.ReadAsStringAsync());
        var started = await Post(client, "/api/attempts", new { exerciseId = "rhcsa-exam-1" });
        var id = started.GetProperty("id").GetString();
        Assert.Equal(0, started.GetProperty("hintCount").GetInt32());
        var tasks = started.GetProperty("exam").GetProperty("tasks").EnumerateArray().ToArray();
        Assert.All(tasks, t => Assert.Equal(0, t.GetProperty("solution").GetArrayLength()));

        var walk = await client.PostAsJsonAsync($"/api/attempts/{id}/walk", new { });
        Assert.Equal(HttpStatusCode.Conflict, walk.StatusCode);
        var partner = await client.PostAsJsonAsync("/api/helper/chat", new { mode = "ask", question = "How do I do task 1?" });
        Assert.Equal(HttpStatusCode.Conflict, partner.StatusCode);

        var done = await Post(client, $"/api/attempts/{id}/submit", new { text = "" });
        var results = done.GetProperty("exam").GetProperty("tasks").EnumerateArray().ToArray();
        Assert.All(results, t => Assert.False(t.GetProperty("passed").GetBoolean()));
        Assert.Equal(0, done.GetProperty("debrief").GetProperty("card").GetProperty("score").GetInt32());
        Assert.All(results, t => Assert.NotEqual(0, t.GetProperty("solution").GetArrayLength()));
        Assert.All(results, t => Assert.NotEqual("", t.GetProperty("lessons")[0].GetProperty("title").GetString()));

        // The areas it found weak reach Today, three at a time, one practice task each.
        var track = JsonDocument.Parse(await client.GetStringAsync("/api/rhcsa")).RootElement;
        var weak = track.GetProperty("weak").EnumerateArray().Select(t => t.GetString()!.Split('-')[1]).ToArray();
        var missed = results.Select(t => t.GetProperty("area").GetString()!).Distinct().ToArray();
        Assert.Equal(missed.Take(3), weak);

        // An update may add a check to an exam that somebody has sat already. The old result can still be opened.
        var store = factory.Services.GetRequiredService<Store>();
        var kept = store.FindAttempt(id!)!;
        var saved = JsonNode.Parse(kept.ResultJson)!;
        var card = saved["Card"] ?? saved["card"]!;
        (card["Checks"] ?? card["checks"])!.AsArray().RemoveAt(0);
        store.SaveAttempt(kept with { ResultJson = saved.ToJsonString() });
        Assert.Equal(results.Length, (await Get(client, $"/api/attempts/{id}")).GetProperty("exam").GetProperty("tasks").GetArrayLength());
        await Get(client, "/api/dashboard");
    }

    [Fact]
    public void Every_task_names_lessons_to_read_again_when_it_is_missed()
    {
        var tasks = new ExerciseLibrary().BuiltIn.Where(e => e.Exam is not null).SelectMany(e => e.Exam!.Tasks.Select(t => (Name: $"{e.Id} {t.Id}", t.Lessons)));
        var without = tasks.Where(t => t.Lessons.Length == 0 || t.Lessons.Any(l => LessonLibrary.Find(l) is null)).Select(t => t.Name).ToArray();
        Assert.True(without.Length == 0, "no lesson, or one that does not exist: " + string.Join(", ", without));
    }

    [Fact]
    public void An_exam_lists_the_skills_its_tasks_count_for()
    {
        // "skills" in the exam's file. The tasks get theirs from their lessons.
        foreach (var exam in new ExerciseLibrary().BuiltIn.Where(e => e.Exam is not null))
            Assert.Equal(exam.Exam!.Tasks.SelectMany(Scoring.SkillsOf).Distinct(), exam.Skills);
    }

    private static async Task<JsonElement> Get(HttpClient client, string path) =>
        JsonDocument.Parse(await client.GetStringAsync(path)).RootElement;

    private static async Task<JsonElement> Post(HttpClient client, string path, object body)
    {
        var response = await client.PostAsJsonAsync(path, body);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, text);
        return JsonDocument.Parse(text).RootElement;
    }
}
