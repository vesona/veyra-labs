using Microsoft.Data.Sqlite;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class WritingTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("veyralabs-writing-").FullName;

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    [Theory]
    [InlineData("optional", true)]
    [InlineData("required", false)]
    [InlineData(null, false)]
    public async Task The_choice_made_at_the_start_decides_whether_writing_is_needed(string? choice, bool optional)
    {
        var store = new Store(Path.Combine(_directory, $"{choice ?? "none"}.sqlite"));
        if (choice is not null) store.SavePreferences($$"""{"writing":"{{choice}}"}""");
        var attempts = new AttemptService(store, new ExerciseLibrary(), new VmwareLabs(null!, null!, store, _ => false));
        var started = await attempts.StartAsync("backup-not-running", null, 1, confirmed: false);
        Assert.Equal(optional, started.WritingOptional);

        if (!optional)
        {
            // A first-level problem gives a hint without a written guess; finishing still asks for the writing.
            Assert.Single(attempts.RequestHint(started.Id).Hints);
            await Assert.ThrowsAsync<LabException>(() => attempts.SubmitAsync(started.Id, ""));
            return;
        }
        // A hint still costs points, and the machine is still what is checked.
        Assert.Single(attempts.RequestHint(started.Id).Hints);
        var done = await attempts.SubmitAsync(started.Id, "");
        Assert.Equal("completed", done.Status);
        Assert.False(done.Debrief!.Card.Resolved);
    }

    [Fact]
    public async Task Above_the_first_level_a_hint_waits_for_a_written_guess()
    {
        var store = new Store(Path.Combine(_directory, "guess.sqlite"));
        var library = new ExerciseLibrary();
        var attempts = new AttemptService(store, library, new VmwareLabs(null!, null!, store, _ => false));
        var harder = library.All.First(e => e.Difficulty > 1 && !e.WritingOptional);
        var started = await attempts.StartAsync(harder.Id, null, 1, confirmed: false);
        Assert.Throws<LabException>(() => attempts.RequestHint(started.Id));
    }

    // 0.4.0 adds a row by position, so a new column would stop it saving after this version has run.
    [Fact]
    public void The_attempts_table_keeps_the_columns_an_earlier_version_writes()
    {
        var path = Path.Combine(_directory, "old.sqlite");
        _ = new Store(path);
        using var db = new SqliteConnection($"Data Source={path};Pooling=False");
        db.Open();
        using var command = db.CreateCommand();
        command.CommandText = "SELECT COUNT(*) FROM pragma_table_info('attempts')";
        Assert.Equal(21L, command.ExecuteScalar());
    }
}
