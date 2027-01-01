using VeyraLabs.Api;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Labs;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Services;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>A mixed test draws unseen problems from practiced areas, keeps help off unless asked and checks at the end.</summary>
public sealed class MixedTestTests : IDisposable
{
    private readonly string _data = Directory.CreateTempSubdirectory("veyra-mixed").FullName;
    private readonly Store _store;
    private readonly ExerciseLibrary _library = new();
    private readonly AttemptService _attempts;

    public MixedTestTests()
    {
        _store = new Store(Path.Combine(_data, "m.sqlite"));
        _attempts = new AttemptService(_store, _library, new VmwareLabs(null!, null!, _store, _ => false));
    }

    public void Dispose() => Directory.Delete(_data, true);

    /// <summary>One solved problem in each of these areas, and the ids solved.</summary>
    private string[] Practiced(params string[] areas) => [.. areas.Select(area =>
    {
        var id = _library.All.Where(e => e.Category == area && e.Os == "linux" && !e.Project).Select(e => e.Id).Order(StringComparer.Ordinal).First();
        _store.SaveAttempt(new AttemptRecord
        {
            Id = Guid.NewGuid().ToString("N"), ExerciseId = id, ExerciseVersion = 1, Seed = 0, Status = "completed",
            Resolved = true, StartedAt = DateTimeOffset.UtcNow.AddDays(-9), EndedAt = DateTimeOffset.UtcNow.AddDays(-9),
        });
        return id;
    })];

    [Fact]
    public async Task Two_areas_are_not_a_mix()
    {
        Practiced("Permissions", "Services");
        Assert.Equal(2, _attempts.MixedTest().Ready);
        await Assert.ThrowsAsync<LabException>(() => _attempts.StartTestAsync(new(30, false)));
    }

    [Fact]
    public async Task Unseen_problems_without_help_are_checked_when_handed_in()
    {
        var solved = Practiced("Permissions", "Services", "Networking", "User accounts");
        var test = await _attempts.StartTestAsync(new(30, false));

        Assert.True(test.Running);
        Assert.Equal(4, test.Tasks.Select(t => t.Area).Distinct().Count());
        var records = test.Tasks.Select(t => _store.FindAttempt(t.AttemptId)!).ToArray();
        Assert.All(records, a => Assert.DoesNotContain(a.ExerciseId, solved));
        Assert.All(records, a => Assert.NotEqual(0, a.Seed));
        Assert.All(test.Tasks, t => Assert.Null(t.Passed));

        var first = _attempts.Get(records[0].Id);
        Assert.True(first.WithoutHelp);
        Assert.Equal(4, first.Test!.Count);
        Assert.Equal(test.EndsAt, _attempts.ExamEnds(first.Id));
        Assert.Throws<LabException>(() => _attempts.RequestHint(first.Id));
        Assert.NotNull(_attempts.AiClosedBecause());
        await Assert.ThrowsAsync<LabException>(() => _attempts.SubmitAsync(first.Id, ""));
        await Assert.ThrowsAsync<LabException>(() => _attempts.StartTestAsync(new(30, false)));

        // One is solved, one is changed and left broken, and the others are not touched.
        using (var terminal = await _attempts.Terminal(first.Id).OpenTerminalAsync(80, 24, _ => { }, () => { }, CancellationToken.None))
            foreach (var command in ExerciseLibrary.Instantiate(_library.Find(first.ExerciseId)!, first.Seed).Solution) terminal.Write(command + "\r");
        using (var terminal = await _attempts.Terminal(records[1].Id).OpenTerminalAsync(80, 24, _ => { }, () => { }, CancellationToken.None))
            terminal.Write("touch notes\r");

        var done = await _attempts.HandInTestAsync();

        Assert.False(done.Running);
        Assert.Equal([true, false, false, false], done.Tasks.Select(t => t.Passed!.Value));
        Assert.Equal(["completed", "completed", "abandoned", "abandoned"], records.Select(a => _store.FindAttempt(a.Id)!.Status));
        Assert.All(done.Tasks, t => Assert.False(t.Helped));
        Assert.All(done.Tasks, t => Assert.NotEmpty(t.Lessons));
        Assert.Null(_attempts.AiClosedBecause());
    }

    [Fact]
    public async Task Help_can_be_turned_on_and_the_result_says_so()
    {
        Practiced("Permissions", "Services", "Networking");
        var test = await _attempts.StartTestAsync(new(0, false));
        var id = test.Tasks[0].AttemptId;
        Assert.Null(test.EndsAt);

        Assert.True(_attempts.AllowTestHelp().Help);
        _attempts.RequestHint(id);
        var done = await _attempts.HandInTestAsync();

        Assert.True(done.Help);
        Assert.True(done.Tasks[0].Helped);
        Assert.False(done.Tasks[1].Helped);
    }

    // Every area a test can draw from has lessons to point to after a miss.
    [Fact]
    public void Every_problem_a_test_can_pick_names_a_lesson()
    {
        var without = _library.All.Where(e => e is { Os: "linux", Category: not "RHCSA", Exam: null, Project: false, ComingSoon: false, EstimatedMinutes: <= 30 }
                && e.Variables.Count > 0 && e.Lessons.Length == 0 && !Api.Learning.LessonLibrary.All.Any(l => l.Practice.Contains(e.Id)))
            .Select(e => e.Id).ToArray();
        Assert.True(without.Length == 0, string.Join(", ", without));
    }
}
