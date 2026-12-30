using System.Text.Json;
using Veyra.Labs.Environments;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services.Sql;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>
/// The written fixes beside each Ubuntu problem and project, run on the simulated server: every "fix" passes all the checks, and every
/// "unsafe" shortcut fails the checks it names.
/// </summary>
public sealed class PlayFileTests
{
    private static readonly ExerciseLibrary Library = new();

    private static string PathOf(string id) =>
        Path.Combine(AppContext.BaseDirectory, "../../../../..", "src", "VeyraLabs.Api", "Exercises", "Content", id + ".play.json");

    public static TheoryData<string> Problems() => [.. Library.BuiltIn.Concat(Library.Projects.Where(p => p.Script is null)).Select(e => e.Id).Where(id =>
        !id.StartsWith("rhcsa-", StringComparison.Ordinal) && !id.StartsWith("rocky-", StringComparison.Ordinal)
        && !id.Contains("win", StringComparison.Ordinal) && !id.Contains("rocky", StringComparison.Ordinal) && File.Exists(PathOf(id)))];

    [Theory]
    [MemberData(nameof(Problems))]
    public async Task Written_fixes_pass_and_shortcuts_do_not(string id)
    {
        SimSqlite.Engine ??= new SandboxSqlite();
        var definition = Library.Find(id)!;
        // Variables with the same number of values are lists that go together, so the first of each.
        var picked = definition with { Variables = definition.Variables.ToDictionary(v => v.Key, v => new[] { v.Value[0] }) };
        var exercise = ExerciseLibrary.Instantiate(picked, 0);
        using var plan = JsonDocument.Parse(await File.ReadAllTextAsync(PathOf(id)));
        string Filled(string text) => exercise.Variables.Aggregate(text, (t, v) => t.Replace("{" + v.Key + "}", v.Value[0]));

        foreach (var (kind, shouldPass) in new[] { ("fix", true), ("unsafe", false) })
        {
            if (!plan.RootElement.TryGetProperty(kind, out var ways)) continue;
            foreach (var way in ways.EnumerateArray())
            {
                if (!way.TryGetProperty("run", out var run)) continue;
                var lab = new SimulatedLab();
                foreach (var step in exercise.Operations) lab.Machine.Apply(step);
                var shell = new SimCommands(lab.Machine) { Interactive = false };
                foreach (var line in run.EnumerateArray())
                    shell.Run(Filled(line.ValueKind == JsonValueKind.String ? line.GetString()!
                        : $"sudo tee {line.GetProperty("write").GetString()} <<'PLAY_END'\n{line.GetProperty("text").GetString()}PLAY_END"));
                var probes = exercise.Checks.Select(c => CheckCatalog.Probe(c.Condition)).ToArray();
                var output = await lab.RunChecksAsync([.. probes.Select(p => p.Command)], CancellationToken.None);
                var failing = exercise.Checks.Where((_, i) => !probes[i].Passes(output[i])).Select(c => c.Id).ToList();
                var name = way.TryGetProperty("name", out var n) ? n.GetString() : kind;
                if (shouldPass) Assert.True(failing.Count == 0, $"{name}: fails {string.Join(", ", failing)}");
                else if (way.TryGetProperty("fails", out var fails))
                    Assert.All(fails.EnumerateArray(), check => Assert.True(failing.Contains(check.GetString()!), $"{name}: {check} passed"));
            }
        }
    }
}
