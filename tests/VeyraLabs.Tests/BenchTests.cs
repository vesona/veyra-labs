using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace VeyraLabs.Tests;

public sealed class BenchTests : IDisposable
{
    private readonly string _data = Path.Combine(Path.GetTempPath(), "veyralabs-bench-" + Guid.NewGuid().ToString("n"));

    private WebApplicationFactory<Program> App() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.UseSetting("VEYRALABS_DATA", _data));

    private static HttpClient Client(WebApplicationFactory<Program> app) => app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });

    private static async Task<JsonElement> Post(HttpClient http, string path, object body)
    {
        var response = await http.PostAsJsonAsync("/api/bench/" + path, body);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static string[] Names(JsonElement view) => [.. view.GetProperty("nodes").EnumerateArray().Select(n => n.GetProperty("id").GetString()!)];

    [Fact]
    public async Task The_rack_is_cabled_marked_saved_and_there_after_a_restart()
    {
        using (var app = App())
        {
            var http = Client(app);
            await Post(http, "add", new { kind = "switch" });
            await Post(http, "add", new { kind = "ubuntu" });
            var cabled = await Post(http, "plug", new { a = new { node = "web01", port = 1 }, b = new { node = "switch1", port = 1 } });
            Assert.Single(cabled.GetProperty("cables").EnumerateArray());

            var taken = await http.PostAsJsonAsync("/api/bench/plug", new { a = new { node = "web01", port = 1 }, b = new { node = "switch1", port = 2 } });
            Assert.Equal(HttpStatusCode.Conflict, taken.StatusCode);

            var marked = await Post(http, "mark", new { name = "cabled" });
            var mark = marked.GetProperty("marks")[0].GetProperty("id").GetString();
            await Post(http, "save", new { name = "one server" });
            var cleared = await Post(http, "clear", new { });
            Assert.Empty(Names(cleared));

            var back = await Post(http, "rewind", new { id = mark });
            Assert.Equal(["switch1", "web01"], Names(back));
            Assert.True(back.GetProperty("epoch").GetInt32() > cleared.GetProperty("epoch").GetInt32());

            var inside = await http.GetFromJsonAsync<JsonElement>("/api/bench/machines/web01");
            Assert.Equal("cabled", inside.GetProperty("since").GetString());
            Assert.Empty(inside.GetProperty("changed").EnumerateArray());

            // Clearing forgot the name of the setup. Saving again gives it back.
            await Post(http, "save", new { name = "one server" });

            Assert.Equal(HttpStatusCode.BadRequest, (await http.PostAsJsonAsync("/api/bench/save", new { name = "../out" })).StatusCode);
        }
        // Closing the app keeps what is in the rack.
        using var again = App();
        var reopened = Client(again);
        var view = await reopened.GetFromJsonAsync<JsonElement>("/api/bench");
        Assert.Equal(["switch1", "web01"], Names(view));
        Assert.Equal("one server", view.GetProperty("setups")[0].GetProperty("name").GetString());
        Assert.Equal("one server", view.GetProperty("name").GetString());

        // Taking a machine out can be undone.
        var without = await Post(reopened, "remove", new { id = "web01" });
        Assert.Equal(["switch1"], Names(without));
        var marks = without.GetProperty("marks");
        var before = marks[marks.GetArrayLength() - 1];
        Assert.Equal("Before taking out web01", before.GetProperty("label").GetString());
        Assert.Equal(["switch1", "web01"], Names(await Post(reopened, "rewind", new { id = before.GetProperty("id").GetString() })));

        // The marks are there too, and still lead back.
        var kept = view.GetProperty("marks")[0];
        Assert.Equal("cabled", kept.GetProperty("label").GetString());
        await Post(reopened, "clear", new { });
        Assert.Equal(["switch1", "web01"], Names(await Post(reopened, "rewind", new { id = kept.GetProperty("id").GetString() })));
        await Post(reopened, "clear", new { });
        Assert.Equal(["switch1", "web01"], Names(await Post(reopened, "open", new { name = "one server" })));
    }

    [Fact]
    public async Task Deleting_the_bench_data_empties_the_rack_and_the_saved_setups()
    {
        using var app = App();
        var http = Client(app);
        await Post(http, "add", new { kind = "router" });
        await Post(http, "save", new { name = "router only" });

        (await http.PostAsJsonAsync("/api/data/clear", new { phrase = "delete my data", parts = new[] { "bench" } })).EnsureSuccessStatusCode();

        var view = await http.GetFromJsonAsync<JsonElement>("/api/bench");
        Assert.Empty(Names(view));
        Assert.Empty(view.GetProperty("setups").EnumerateArray());
    }

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        if (Directory.Exists(_data)) Directory.Delete(_data, true);
    }
}
