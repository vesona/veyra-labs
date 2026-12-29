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
            foreach (var way in (Way[])[new("solution", exercise.Solution), .. plan.Fix ?? []])
            {
                // What the shell answered is part of the message, so that a failure that does not come back can still be explained.
                var errors = new List<string>();
                var failing = await Failing(exercise, Filled(way.Run), errors);
                Assert.True(failing.Count == 0, $"{i} {way.Name}: {string.Join(", ", failing)}\n{string.Join('\n', errors)}");
            }
            foreach (var way in plan.Unsafe ?? [])
            {
                var failing = await Failing(exercise, Filled(way.Run));
                Assert.All(way.Fails!, check => Assert.Contains(check, failing));
            }
        }
    }

    [Theory]
    [MemberData(nameof(Tasks))]
    public void No_line_of_the_tested_answer_ends_in_an_error(string id)
    {
        var exercise = ExerciseLibrary.Instantiate(Library.Find(id)!, 0);
        Work(exercise, exercise.Solution, (line, result) =>
        {
            // A line that keeps the errors in a file expects some.
            var expectsErrors = line.Contains("2>", StringComparison.Ordinal);
            Assert.True(result.Code == 0 || expectsErrors, $"{line} ended with code {result.Code}: {result.Error}");
        });
    }

    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task The_order_of_the_checks_does_not_change_the_grade(string id)
    {
        var exercise = ExerciseLibrary.Instantiate(Library.Find(id)!, 0);
        var backwards = exercise with { Checks = [.. exercise.Checks.Reverse()] };
        var half = exercise.Solution[..(exercise.Solution.Length / 2)];
        foreach (var lines in (string[][])[[], half, exercise.Solution])
            Assert.Equal((await Failing(exercise, lines)).Order(), (await Failing(backwards, lines)).Order());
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

    internal static async Task<List<string>> Failing(ExerciseDefinition exercise, string[] lines, List<string>? errors = null)
    {
        var lab = Work(exercise, lines, (line, result) => { if (result.Code != 0) errors?.Add($"{line} => {result.Error}"); });
        var probes = exercise.Checks.Select(c => Veyra.Labs.Environments.RockyCatalog.Instance.Probe(c.Condition)).ToList();
        var output = await lab.RunChecksAsync([.. probes.Select(p => p.Command)], CancellationToken.None);
        return [.. exercise.Checks.Where((_, i) => !probes[i].Passes(output[i])).Select(c => c.Id)];
    }

    // Starts a task and types the lines at its server.
    private static SimulatedLab Work(ExerciseDefinition exercise, string[] lines, Action<string, SimCommands.Result>? typed = null)
    {
        var lab = new SimulatedLab();
        foreach (var step in exercise.Operations) lab.Machine.Apply(step);
        var shell = new SimCommands(lab.Machine);
        foreach (var line in lines)
        {
            // A line that follows a question answers it.
            var result = shell.Waiting is null ? shell.Run(line) : shell.Answer(line);
            typed?.Invoke(line, result);
        }
        return lab;
    }
}
