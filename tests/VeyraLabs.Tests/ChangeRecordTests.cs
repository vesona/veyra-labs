using VeyraLabs.Api;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class ChangeRecordTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("veyralabs-records-").FullName;
    private readonly ExerciseLibrary _library = new();

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        Directory.Delete(_folder, recursive: true);
    }

    private Store New(string name) => new(Path.Combine(_folder, name + ".db"));

    private static void Attempt(Store store, string id, string status) => store.SaveAttempt(new AttemptRecord
    {
        Id = id, ExerciseId = "inventory-offline", ExerciseVersion = 1, Seed = 1, Status = status,
        StartedAt = DateTimeOffset.UtcNow.AddMinutes(-5), EndedAt = status == "active" ? null : DateTimeOffset.UtcNow,
    });

    private static readonly ChangeRecordText Text = new("  The service was stopped. ", "Started it.", "", "Stop it.");

    [Fact]
    public void A_record_is_kept_trimmed_and_listed_and_can_be_written_again()
    {
        var store = New("one");
        var id = new string('a', 32);
        Attempt(store, id, "completed");

        ChangeRecords.Save(store, id, Text);
        ChangeRecords.Save(store, id, Text with { Checked = "curl answered." });

        var entry = Assert.Single(ChangeRecords.List(store, _library));
        Assert.Equal(("The service was stopped.", "curl answered."), (entry.Record.Wrong, entry.Record.Checked));
        Assert.NotEqual(entry.AttemptId, entry.Title);
    }

    [Fact]
    public void Only_a_finished_job_takes_a_record_and_it_has_to_say_something()
    {
        var store = New("two");
        var id = new string('b', 32);
        Attempt(store, id, "active");
        Assert.Throws<LabException>(() => ChangeRecords.Save(store, id, Text));

        Attempt(store, id, "completed");
        Assert.Throws<LabException>(() => ChangeRecords.Save(store, id, new(" ", "", "", "")));
        Assert.Throws<LabException>(() => ChangeRecords.Save(store, id, Text with { Undo = new string('x', ChangeRecords.Longest + 1) }));
        Assert.Null(store.FindChangeRecord(id));
    }

    [Fact]
    public async Task A_record_goes_with_exported_progress_and_an_attempt_without_one_adds_nothing_to_the_file()
    {
        var store = New("from");
        var (with, without) = (new string('c', 32), new string('d', 32));
        Attempt(store, with, "completed");
        Attempt(store, without, "completed");
        foreach (var id in new[] { with, without })
        {
            var attempt = store.FindAttempt(id)!;
            store.SaveAttempt(attempt with { Score = 100, Resolved = true });
        }
        ChangeRecords.Save(store, with, Text);
        var bytes = new ProgressTransfer(store, _library).Export();
        Assert.Equal(1, System.Text.Encoding.UTF8.GetString(bytes).Split("\"change\":").Length - 1);

        var to = New("to");
        await new ProgressTransfer(to, _library).ImportAsync(new MemoryStream(bytes), CancellationToken.None);

        Assert.Equal("Started it.", to.FindChangeRecord(with)!.Changed);
        Assert.Null(to.FindChangeRecord(without));
    }
}
