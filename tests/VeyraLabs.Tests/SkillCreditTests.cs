using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class SkillCreditTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("veyralabs-credit-").FullName;

    public void Dispose() => Directory.Delete(_directory, true);

    [Fact]
    public async Task A_job_of_another_system_than_the_chosen_one_still_adds_to_its_skills()
    {
        var store = new Store(Path.Combine(_directory, "db.sqlite"));
        var library = new ExerciseLibrary(); // Linux is chosen
        var attempts = new AttemptService(store, library, new VmwareLabs(null!, null!, store, _ => false));
        var id = (await attempts.StartAsync("rocky-zone", null, 3, false)).Id;
        attempts.SetHypothesis(id, "The port is open in a zone the card is not in.");
        using var terminal = await attempts.Terminal(id).OpenTerminalAsync(80, 24, _ => { }, () => { }, CancellationToken.None);
        terminal.Write("sudo firewall-cmd --permanent --zone=internal --change-interface=ens160\r");
        await attempts.Terminal(id).RunChecksAsync(["true"], CancellationToken.None);

        var marked = await attempts.SubmitAsync(id, "Moved the network card into the zone with the port.");

        Assert.True(marked.Debrief!.Card.Resolved);
        var view = attempts.Get(id);
        Assert.NotEmpty(view.SkillChanges);
        Assert.All(view.SkillChanges, change => Assert.True(change.After > change.Before, change.Skill));
        Assert.Equal("Rocky Linux", view.CountedUnder);
        Assert.All(Assert.Single(attempts.History()).SkillChanges, change => Assert.True(change.After > 0, change.Skill));
    }

    [Fact]
    public void Solving_a_problem_again_without_a_hint_moves_it_to_on_your_own()
    {
        var library = new ExerciseLibrary();
        var exercise = library.All.First();
        AttemptRecord Solved(int hints, int day) => new()
        {
            Id = $"{day}", ExerciseId = exercise.Id, ExerciseVersion = 1, Seed = 1, Status = "completed", Resolved = true, Score = 80, Hints = hints,
            StartedAt = new(2026, 1, day, 0, 0, 0, TimeSpan.Zero), EndedAt = new(2026, 1, day, 1, 0, 0, TimeSpan.Zero),
        };
        (int, int, int) Counts(params AttemptRecord[] attempts)
        {
            var skill = Scoring.Skills(attempts, library).First(s => s.Skill == exercise.Skills[0]);
            return (skill.Solved, skill.Alone, skill.WithHints);
        }

        Assert.Equal((1, 0, 1), Counts(Solved(2, 1)));
        Assert.Equal((1, 1, 0), Counts(Solved(2, 1), Solved(0, 2)));
        // Asking for a hint later does not take it back.
        Assert.Equal((1, 1, 0), Counts(Solved(0, 1), Solved(2, 2)));
        // A job in a place keeps no hints, so it is in neither count.
        var job = Scoring.Skills([], library, lessons: [new("job.network-first", 1, 1, DateTimeOffset.UtcNow)]);
        Assert.Equal((1, 0, 0), job.Select(s => (s.Solved, s.Alone, s.WithHints)).Single());
    }

    // The smallest step there is: a problem solved with every hint.
    [Fact]
    public void Every_solved_problem_shows_a_step_in_each_of_its_skills()
    {
        var library = new ExerciseLibrary();
        var silent = new List<string>();
        foreach (var problem in library.Offering)
        {
            var attempt = new AttemptRecord
            {
                Id = "a", ExerciseId = problem.Id, ExerciseVersion = problem.Version, Seed = 1, Status = "completed", Resolved = true,
                Score = 100 - 10 * problem.Hints.Length, StartedAt = DateTimeOffset.UnixEpoch, EndedAt = DateTimeOffset.UnixEpoch,
            };
            var changes = Scoring.SkillChanges([attempt], library, os: Scoring.AreaOf(problem))["a"];
            silent.AddRange(changes.Where(c => c.After <= c.Before).Select(c => problem.Id + " " + c.Skill));
        }
        Assert.Empty(silent);
    }
}
