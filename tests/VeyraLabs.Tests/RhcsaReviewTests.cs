using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Labs.Vmware;
using Xunit;

namespace VeyraLabs.Tests;

public sealed class RhcsaReviewTests : IDisposable
{
    private const string Task = "rhcsa-users-new-colleague";
    private readonly string _data = Directory.CreateTempSubdirectory("veyra-review").FullName;

    public void Dispose() => Directory.Delete(_data, true);

    // What a solve gives: it comes back days later, and a second solve alone on a later day is marked as that.
    [Fact]
    public void A_solved_task_comes_back_later_and_says_how_it_was_solved()
    {
        var store = new Store(Path.Combine(_data, "r.sqlite"));
        var attempts = new AttemptService(store, new ExerciseLibrary(), new VmwareLabs(null!, null!, store, _ => false));
        var monday = new DateTimeOffset(2030, 3, 4, 12, 0, 0, TimeSpan.Zero);
        void Solve(DateTimeOffset at, int hints = 0) => store.SaveAttempt(new AttemptRecord
        {
            Id = Guid.NewGuid().ToString("N"), ExerciseId = Task, ExerciseVersion = 1, Seed = 1, Status = "completed",
            Resolved = true, Hints = hints, StartedAt = at, EndedAt = at,
        });

        Solve(monday, hints: 1);
        var same = attempts.Track(monday);
        Assert.Equal("help", Assert.Single(same.Marks).Mark);
        Assert.Empty(same.Due);
        Assert.Equal([Task], attempts.Track(monday.AddDays(20)).Due);

        Solve(monday.AddDays(20));
        var later = attempts.Track(monday.AddDays(20));
        Assert.Equal("later", Assert.Single(later.Marks).Mark);
        Assert.Empty(later.Due);
    }
}
