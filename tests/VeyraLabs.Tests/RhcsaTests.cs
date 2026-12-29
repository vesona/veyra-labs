using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>Every RHCSA task starts unmet, its solution and written fixes pass after a restart, and its shortcuts do not.</summary>
public sealed class RhcsaTests
{
    private static readonly ExerciseLibrary Library = new();

    public static TheoryData<string> Tasks() => [.. Library.BuiltIn.Where(e => e.Id.StartsWith("rhcsa-", StringComparison.Ordinal)).Select(e => e.Id)];

    private sealed record Way(string Name, string[] Run, string[]? Fails = null);

    private sealed record Plan(Way[]? Unsafe = null, Way[]? Fix = null);

    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task The_task_is_graded_by_what_is_left_after_a_restart(string id)
    {
        var definition = Library.Find(id)!;
        var path = Path.Combine(AppContext.BaseDirectory, "../../../../..", "src", "VeyraLabs.Api", "Exercises", "Content", id + ".play.json");
        var plan = File.Exists(path)
            ? System.Text.Json.JsonSerializer.Deserialize<Plan>(await File.ReadAllTextAsync(path), System.Text.Json.JsonSerializerOptions.Web)!
            : new Plan();
        var width = definition.Variables.Count == 0 ? 1 : definition.Variables.Values.Max(v => v.Length);
        for (var i = 0; i < width; i++)
        {
            // Variables with the same number of values are lists that go together, so one place in all of them.
            var picked = definition with { Variables = definition.Variables.ToDictionary(v => v.Key, v => new[] { v.Value[i % v.Value.Length] }) };
            var exercise = ExerciseLibrary.Instantiate(picked, 0);
            string[] Filled(string[] lines) => Fill(exercise, lines);

            Assert.Contains(await Failing(exercise, []), c => !exercise.Checks.Single(x => x.Id == c).Collateral);
            Assert.Equal("", i + " solution: " + string.Join(", ", await Failing(exercise, exercise.Solution)) is var said && said.EndsWith(": ", StringComparison.Ordinal) ? "" : said);
            foreach (var way in plan.Fix ?? []) Assert.True((await Failing(exercise, Filled(way.Run))) is { Count: 0 }, $"{i} {way.Name}: {string.Join(", ", await Failing(exercise, Filled(way.Run)))}");
            foreach (var way in plan.Unsafe ?? [])
            {
                var failing = await Failing(exercise, Filled(way.Run));
                Assert.All(way.Fails!, check => Assert.Contains(check, failing));
            }
        }
    }

    // Ordinary words that happen to be a value as well: "your own set" beside a remote named own, and the fixed backup-web.service.
    private static readonly HashSet<(string Id, string Name)> OrdinaryWords = [("rhcsa-software-flatpak-user", "remote"), ("rhcsa-tools-nightly-backup", "store")];

    [Theory]
    [MemberData(nameof(Tasks))]
    public void An_explanation_never_spells_out_a_value_that_changes_from_try_to_try(string id)
    {
        var definition = Library.Find(id)!;
        foreach (var (names, options) in definition.Variables)
        {
            var split = names.Split('|');
            for (var i = 0; i < split.Length; i++)
            {
                var values = options.Select(o => split.Length == 1 ? o : o.Split('|')[i]).Distinct().ToArray();
                if (values.Length < 2 || OrdinaryWords.Contains((id, split[i]))) continue;
                foreach (var value in values.Where(v => v.Length > 1))
                    Assert.All(definition.Checks, c => Assert.DoesNotMatch($@"(?<![\w{{]){System.Text.RegularExpressions.Regex.Escape(value)}(?![\w}}])", c.IfNotMet ?? ""));
            }
        }
    }

    internal static string[] Fill(ExerciseDefinition filled, string[] lines) =>
        [.. lines.Select(l => filled.Variables.Aggregate(l, (text, v) => text.Replace("{" + v.Key + "}", v.Value[0])))];

    internal static async Task<List<string>> Failing(ExerciseDefinition exercise, string[] lines)
    {
        var lab = new SimulatedLab();
        foreach (var step in exercise.Operations) lab.Machine.Apply(step);
        var shell = new SimCommands(lab.Machine);
        // A line that follows a question answers it.
        foreach (var line in lines) _ = shell.Waiting is null ? shell.Run(line) : shell.Answer(line);
        var probes = exercise.Checks.Select(c => Veyra.Labs.Environments.RockyCatalog.Instance.Probe(c.Condition)).ToList();
        var output = await lab.RunChecksAsync([.. probes.Select(p => p.Command)], CancellationToken.None);
        return [.. exercise.Checks.Where((_, i) => !probes[i].Passes(output[i])).Select(c => c.Id)];
    }
}
