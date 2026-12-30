using System.Text.RegularExpressions;
using VeyraLabs.Api;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

/// <summary>The data centers' racks are the app's own problems, listed in web/src/cases/datacenter/jobs.ts.</summary>
public sealed partial class DataCenterJobTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("veyralabs-racks-").FullName;

    public void Dispose() => Directory.Delete(_directory, true);

    [GeneratedRegex(@"\{ id: '(?<id>[^']+)', level: (?<level>\d), server: '(?<server>[^']+)'.*?(?<simulated>simulated: true)?(, lights: '\w+')? \},")]
    private static partial Regex Line();

    private static Match[] Jobs()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "VeyraLabs.slnx"))) root = root.Parent;
        return [.. ((IEnumerable<Match>)Line().Matches(File.ReadAllText(Path.Combine(root!.FullName, "web", "src", "cases", "datacenter", "jobs.ts"))))];
    }

    /// <summary>Every job that needs no VM: all of the Ubuntu hall's, and the marked ones in the Rocky basement.</summary>
    public static TheoryData<string> Simulated() =>
        [.. Jobs().Where(j => j.Groups["simulated"].Success || !Rocky(j)).Select(j => j.Groups["id"].Value)];

    private static bool Rocky(Match job) => job.Groups["id"].Value.Split('-')[0] is "rocky" or "rhcsa";

    [Fact]
    public void Every_rack_is_a_problem_of_the_level_it_shows_and_has_its_own_name()
    {
        var library = new ExerciseLibrary();
        var jobs = Jobs();
        Assert.True(jobs.Length >= 26);
        foreach (var job in jobs)
        {
            var exercise = library.Find(job.Groups["id"].Value);
            Assert.NotNull(exercise);
            Assert.Equal(exercise.Difficulty, int.Parse(job.Groups["level"].Value));
        }
        Assert.Equal(jobs.Length, jobs.Select(j => j.Groups["id"].Value).Distinct().Count());
        Assert.Equal(jobs.Length, jobs.Select(j => (Rocky(j), j.Groups["server"].Value)).Distinct().Count());
    }

    [Theory]
    [MemberData(nameof(Simulated))]
    public async Task A_rack_reads_as_broken_until_its_server_is_put_right(string exercise)
    {
        var store = new Store(Path.Combine(_directory, "racks.sqlite"));
        var library = new ExerciseLibrary();
        var attempts = new AttemptService(store, library, new VmwareLabs(null!, null!, store, _ => false));
        var id = (await attempts.StartAsync(exercise, null, 3, false)).Id;
        Assert.False((await attempts.HealthAsync(id)).Healthy);
        // The RHCSA tasks have tests of their own that solve each one, some of them from the boot menu.
        if (exercise.StartsWith("rhcsa-", StringComparison.Ordinal)) return;

        using var terminal = await attempts.Terminal(id).OpenTerminalAsync(80, 24, _ => { }, () => { }, CancellationToken.None);
        var made = ExerciseLibrary.Instantiate(library.Find(exercise)!, 3);
        // A project is built in one of the ways its review shows.
        var answer = made.Solution.Length > 0 ? made.Solution : made.Approaches.First(a => a.Solution is not null).Solution!;
        foreach (var command in answer) terminal.Write(command + "\r");
        var health = await attempts.HealthAsync(id);
        Assert.True(health.Healthy);
        Assert.Null(health.Broke);
    }
}
