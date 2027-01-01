using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Tests;

public sealed class LessonMarkTests : IDisposable
{
    private readonly string _data = Path.Combine(Path.GetTempPath(), "veyralabs-marks-" + Guid.NewGuid().ToString("n"));

    private WebApplicationFactory<Program> App(string folder) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.UseSetting("VEYRALABS_DATA", folder));

    private static HttpClient Client(WebApplicationFactory<Program> app) => app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });

    private static async Task<(bool Completed, bool Marked)> Listed(HttpClient http, string id)
    {
        var lesson = JsonNode.Parse(await http.GetStringAsync("/api/lessons"))!["lessons"]!.AsArray().Single(l => (string)l!["id"]! == id)!;
        return ((bool)lesson["completed"]!, (bool)lesson["marked"]!);
    }

    private static async Task Mark(HttpClient http, string id, bool done) =>
        (await http.PostAsJsonAsync($"/api/lessons/{id}/done", new { done })).EnsureSuccessStatusCode();

    [Fact]
    public async Task A_marked_lesson_is_done_without_counting_as_skill_and_can_be_unmarked()
    {
        using var app = App(_data);
        var http = Client(app);
        var skills = async () => JsonNode.Parse(await http.GetStringAsync("/api/dashboard"))!["skills"]!.ToJsonString();
        var before = await skills();

        await Mark(http, "first-commands", true);
        await Mark(http, "first-commands", true);

        Assert.Equal((true, true), await Listed(http, "first-commands"));
        var view = JsonNode.Parse(await http.GetStringAsync("/api/lessons/first-commands"))!;
        Assert.True((bool)view["completed"]! && (bool)view["marked"]!);
        Assert.Equal(before, await skills());
        var everything = JsonNode.Parse(await http.GetStringAsync("/api/practice"))!["items"]!.AsArray();
        Assert.Equal("done", (string)everything.Single(i => (string)i!["id"]! == "first-commands")!["state"]!);

        await Mark(http, "first-commands", false);
        Assert.Equal((false, false), await Listed(http, "first-commands"));
    }

    [Fact]
    public async Task A_mark_moves_through_export_and_import()
    {
        byte[] file;
        using (var from = App(Path.Combine(_data, "from")))
        {
            var http = Client(from);
            await Mark(http, "first-commands", true);
            file = await (await http.PostAsync("/api/progress/export", JsonContent.Create(new { }))).Content.ReadAsByteArrayAsync();
        }
        var store = new Store(Path.Combine(Directory.CreateDirectory(Path.Combine(_data, "to")).FullName, "to.db"));
        var transfer = new ProgressTransfer(store, new ExerciseLibrary());

        Assert.Equal(1, (await transfer.ImportAsync(new MemoryStream(file), CancellationToken.None)).Marked);
        Assert.Equal(0, (await transfer.ImportAsync(new MemoryStream(file), CancellationToken.None)).Marked);
        Assert.Equal("first-commands", Assert.Single(store.LessonMarks()).LessonId);
        Assert.Empty(store.LessonRuns());
    }

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        if (Directory.Exists(_data)) Directory.Delete(_data, true);
    }
}
