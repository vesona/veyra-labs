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

    // Two tasks a day come back. Doing them does not bring two more the same day.
    [Fact]
    public void Due_tasks_do_not_pile_up_within_a_day()
    {
        var store = new Store(Path.Combine(_data, "d.sqlite"));
        var library = new ExerciseLibrary();
        var attempts = new AttemptService(store, library, new VmwareLabs(null!, null!, store, _ => false));
        var first = new DateTimeOffset(2030, 3, 4, 12, 0, 0, TimeSpan.Zero);
        var tasks = library.Offering.Where(e => e is { Category: "RHCSA", Exam: null }).Take(5).Select(e => e.Id).ToArray();
        for (var i = 0; i < tasks.Length; i++) Solve(store, tasks[i], first.AddMinutes(i));

        var later = first.AddDays(30);
        Assert.Equal(tasks[..2], attempts.Track(later).Due);
        Solve(store, tasks[0], later);
        Assert.Equal([tasks[1]], attempts.Track(later).Due);
        Solve(store, tasks[1], later);
        Assert.Empty(attempts.Track(later).Due);
        Assert.Equal(tasks[2..4], attempts.Track(later.AddDays(1)).Due);
    }

    // A review day asks for solved tasks before they are due, more than on other days, and not one done that day.
    [Fact]
    public void A_review_day_asks_for_solved_tasks_again()
    {
        var store = new Store(Path.Combine(_data, "v.sqlite"));
        var library = new ExerciseLibrary();
        var attempts = new AttemptService(store, library, new VmwareLabs(null!, null!, store, _ => false));
        var now = new DateTimeOffset(DateTime.Today.AddHours(12));
        var tasks = library.Offering.Where(e => e is { Category: "RHCSA", Exam: null }).Take(8).Select(e => e.Id).ToArray();
        for (var i = 0; i < tasks.Length; i++) Solve(store, tasks[i], now.AddDays(-1).AddMinutes(i));
        store.SavePreferences($$"""{"examDate":"{{now.AddDays(1):yyyy-MM-dd}}"}""");
        Assert.Empty(attempts.Track(now).Due);

        store.SavePreferences($$"""{"examDate":"{{now.AddDays(1):yyyy-MM-dd}}","studyReview":true}""");
        var review = attempts.Track(now);
        Assert.Equal(("review", 2), (review.Pace.State, review.Pace.ReviewDay));
        Assert.Equal(tasks[..6], review.Due);
        Solve(store, tasks[0], now);
        Assert.Equal(tasks[1..6], attempts.Track(now).Due);
    }

    // Around midnight the date changes, but it is still the same sitting.
    [Fact]
    public void Two_solves_either_side_of_midnight_are_not_a_later_day()
    {
        var store = new Store(Path.Combine(_data, "m.sqlite"));
        var attempts = new AttemptService(store, new ExerciseLibrary(), new VmwareLabs(null!, null!, store, _ => false));
        var night = new DateTime(2030, 3, 4, 23, 50, 0, DateTimeKind.Local);
        Solve(store, Task, night);
        Solve(store, Task, night.AddMinutes(20));
        Assert.Equal("alone", Assert.Single(attempts.Track(night.AddMinutes(20)).Marks).Mark);
        Solve(store, Task, night.AddHours(20));
        Assert.Equal("later", Assert.Single(attempts.Track(night.AddHours(20)).Marks).Mark);
    }

    private static void Solve(Store store, string task, DateTimeOffset at) => store.SaveAttempt(new AttemptRecord
    {
        Id = Guid.NewGuid().ToString("N"), ExerciseId = task, ExerciseVersion = 1, Seed = 1, Status = "completed",
        Resolved = true, StartedAt = at, EndedAt = at,
    });
}
