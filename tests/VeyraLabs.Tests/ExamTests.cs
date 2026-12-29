using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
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

        // The areas it found weak reach Today, three at a time, one practice task each.
        var track = JsonDocument.Parse(await client.GetStringAsync("/api/rhcsa")).RootElement;
        var weak = track.GetProperty("weak").EnumerateArray().Select(t => t.GetString()!.Split('-')[1]).ToArray();
        var missed = results.Select(t => t.GetProperty("area").GetString()!).Distinct().ToArray();
        Assert.Equal(missed.Take(3), weak);
    }

    private static async Task<JsonElement> Post(HttpClient client, string path, object body)
    {
        var response = await client.PostAsJsonAsync(path, body);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, text);
        return JsonDocument.Parse(text).RootElement;
    }
}
