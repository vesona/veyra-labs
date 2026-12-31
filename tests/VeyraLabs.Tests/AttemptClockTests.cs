using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api.Data;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>The clock of an attempt stops while its page is out of sight.</summary>
public sealed class AttemptClockTests(AppFactory factory) : IClassFixture<AppFactory>, IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("veyralabs-clock-").FullName;

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        Directory.Delete(_folder, recursive: true);
    }

    private static AttemptRecord Open(DateTimeOffset started) => new()
    {
        Id = new string('b', 32), ExerciseId = "backup-not-running", ExerciseVersion = 1, Seed = 1, Status = "active", StartedAt = started,
    };

    [Fact]
    public void Time_out_of_sight_is_added_up_and_left_out_of_the_time_worked()
    {
        var store = new Store(Path.Combine(_folder, "clock.db"));
        var start = new DateTimeOffset(2026, 1, 1, 9, 0, 0, TimeSpan.Zero);
        var attempt = Open(start);
        store.SaveAttempt(attempt);
        AttemptRecord Now() => store.FindAttempt(attempt.Id)!;

        store.BackInSight(attempt.Id, start);
        Assert.Equal(0, Now().AwaySeconds);

        store.LeftSight(attempt.Id, start.AddMinutes(5));
        store.LeftSight(attempt.Id, start.AddMinutes(8));
        store.BackInSight(attempt.Id, start.AddMinutes(15));
        store.BackInSight(attempt.Id, start.AddMinutes(16));
        Assert.Equal((600, null), (Now().AwaySeconds, Now().AwaySince));

        // Given up from another page while still away: that time does not count either.
        store.LeftSight(attempt.Id, start.AddMinutes(20));
        store.SaveAttempt(Now() with { Status = "abandoned", EndedAt = start.AddMinutes(60) });
        Assert.Equal(TimeSpan.FromMinutes(10), Now().Worked());
    }

    [Theory]
    [InlineData("backup-not-running", "linux", true)]
    [InlineData("rhcsa-exam-1", "rocky", false)]
    public async Task A_ticket_stops_and_a_mock_exam_runs_on(string exercise, string system, bool stops)
    {
        var client = factory.CreateClient();
        Assert.True((await client.PutAsJsonAsync("/api/preferences", new { system })).IsSuccessStatusCode);
        var started = await Post(client, "/api/attempts", new { exerciseId = exercise });
        var id = started.GetProperty("id").GetString()!;

        await Post(client, $"/api/attempts/{id}/away", new { away = true });
        await Task.Delay(1100);
        var total = (await Post(client, $"/api/attempts/{id}/away", new { away = false })).GetProperty("seconds").GetInt32();

        Assert.Equal(stops, total >= 1);
        var seen = JsonDocument.Parse(await client.GetStringAsync($"/api/attempts/{id}")).RootElement;
        Assert.Equal(total, seen.GetProperty("awaySeconds").GetInt32());
    }

    [Fact]
    public async Task Started_with_the_timer_off_no_time_is_recorded()
    {
        var client = factory.CreateClient();
        Assert.True((await client.PutAsJsonAsync("/api/preferences", new { system = "linux", timeProblems = false })).IsSuccessStatusCode);
        var started = await Post(client, "/api/attempts", new { exerciseId = "backup-not-running" });
        var id = started.GetProperty("id").GetString()!;
        Assert.True(started.GetProperty("untimed").GetBoolean());

        // Turning it on again changes what starts next, not this one.
        Assert.True((await client.PutAsJsonAsync("/api/preferences", new { system = "linux" })).IsSuccessStatusCode);
        await Post(client, $"/api/attempts/{id}/abandon", new { });
        var store = factory.Services.GetRequiredService<Store>();
        Assert.Equal((true, TimeSpan.Zero), (store.FindAttempt(id)!.Untimed, store.FindAttempt(id)!.Worked()));
    }

    private static async Task<JsonElement> Post(HttpClient client, string path, object body)
    {
        var response = await client.PostAsJsonAsync(path, body);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, text);
        return JsonDocument.Parse(text).RootElement;
    }
}
