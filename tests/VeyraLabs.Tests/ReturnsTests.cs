using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Labs.Vmware;
using Xunit;

namespace VeyraLabs.Tests;

public sealed class ReturnsTests : IDisposable
{
    private readonly string _data = Directory.CreateTempSubdirectory("veyra-returns").FullName;

    public void Dispose() => Directory.Delete(_data, true);

    // Solved long ago or not, the same rule: a week at the soonest, one a day, and the one waiting longest first.
    [Fact]
    public void A_solved_ticket_comes_back_after_a_week_one_a_day()
    {
        var store = new Store(Path.Combine(_data, "r.sqlite"));
        var library = new ExerciseLibrary();
        var attempts = new AttemptService(store, library, new VmwareLabs(null!, null!, store, _ => false));
        var tickets = library.All.Where(e => e is { Category: not "RHCSA", Exam: null, EstimatedMinutes: <= 30 } && e.Variables.Count > 0)
            .OrderBy(e => e.Id, StringComparer.Ordinal).Take(2).Select(e => e.Id).ToArray();
        var monday = new DateTimeOffset(2030, 3, 4, 12, 0, 0, TimeSpan.Zero);
        void Solve(string id, DateTimeOffset at, int hints = 0) => store.SaveAttempt(new AttemptRecord
        {
            Id = Guid.NewGuid().ToString("N"), ExerciseId = id, ExerciseVersion = 1, Seed = 1, Status = "completed",
            Resolved = true, Hints = hints, StartedAt = at, EndedAt = at,
        });

        Solve(tickets[0], monday);
        Solve(tickets[1], monday.AddMinutes(1), hints: 1);
        Assert.Empty(attempts.Returns(monday.AddDays(6)).Due);
        Assert.Equal(["alone", "help"], attempts.Returns(monday).Marks.OrderBy(m => m.Id, StringComparer.Ordinal).Select(m => m.Mark));

        var later = monday.AddDays(40);
        Assert.Equal(tickets, attempts.Returns(later).Due);
        Solve(tickets[0], later);
        Assert.Empty(attempts.Returns(later).Due);
        Assert.Equal("later", attempts.Returns(later).Marks.Single(m => m.Id == tickets[0]).Mark);
        Assert.Equal([tickets[1]], attempts.Returns(later.AddDays(1)).Due);
    }

    // RHCSA tasks come back through their plan, and a ticket that would be the same again does not come back.
    [Fact]
    public void Only_tickets_that_can_differ_come_back()
    {
        var store = new Store(Path.Combine(_data, "o.sqlite"));
        // Rocky Linux has both kinds.
        var library = new ExerciseLibrary { Chosen = () => "rocky" };
        var attempts = new AttemptService(store, library, new VmwareLabs(null!, null!, store, _ => false));
        var monday = new DateTimeOffset(2030, 3, 4, 12, 0, 0, TimeSpan.Zero);
        var others = library.All.Where(e => e.Category == "RHCSA" || e.Variables.Count == 0 || e.EstimatedMinutes > 30).Select(e => e.Id).ToArray();
        foreach (var id in others)
            store.SaveAttempt(new AttemptRecord
            {
                Id = Guid.NewGuid().ToString("N"), ExerciseId = id, ExerciseVersion = 1, Seed = 1, Status = "completed",
                Resolved = true, StartedAt = monday, EndedAt = monday,
            });

        Assert.NotEmpty(others);
        Assert.Empty(attempts.Returns(monday.AddDays(40)).Due);
    }
}
