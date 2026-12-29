using System.Text.Json;
using System.Text.RegularExpressions;
using VeyraLabs.Api.Exercises;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>
/// A repeated RHCSA task asks for other names, sizes and ports. Whatever a seed picks, the ticket, start state, checks
/// and solution must still agree, and the answer to one version must not pass another.
/// </summary>
public sealed partial class RhcsaVariantTests
{
    private static readonly ExerciseLibrary Library = new();

    // Changes a check does not see. The journal takes a smaller limit on purpose. These three storage tasks name a
    // disk, but their checks do not ask which disk was used. The journal task asks for a number; the program and the
    // time only say where it is. In mock exam 4 the logger's name only says where the number is, and the journal may
    // again be smaller.
    private static readonly (string, string)[] NotGraded =
    [
        ("rhcsa-docs-journal-size", "mib"), ("rhcsa-files-ext4", "disk"), ("rhcsa-storage-lvm", "disk"),
        ("rhcsa-storage-first-volume", "disk"), ("rhcsa-exam-4", "logger"), ("rhcsa-exam-4", "journal"),
        ("rhcsa-systems-journal-window", "name"), ("rhcsa-systems-journal-window", "from|to|at"),
    ];

    public static TheoryData<string> Varied() => [.. Library.BuiltIn
        .Where(e => e.Id.StartsWith("rhcsa-", StringComparison.Ordinal) && e.Variables.Count > 0).Select(e => e.Id)];

    [Theory]
    [MemberData(nameof(Varied))]
    public async Task Every_version_of_the_task_can_be_solved_and_only_by_its_own_values(string id)
    {
        var definition = Library.Find(id)!;
        var written = ExerciseLibrary.Instantiate(definition, 0);
        for (var seed = 1; seed <= 12; seed++)
        {
            var exercise = ExerciseLibrary.Instantiate(definition, seed);
            var shown = JsonSerializer.Serialize(exercise with { Variables = [] }, DefinitionJson.Default.ExerciseDefinition);
            foreach (var name in exercise.Variables.Keys) Assert.DoesNotContain("{" + name + "}", shown);

            Assert.NotEmpty(await RhcsaTests.Failing(exercise, []));
            var failing = await RhcsaTests.Failing(exercise, exercise.Solution);
            Assert.True(failing.Count == 0, $"seed {seed}: {string.Join(", ", failing)} [{Said(exercise)}]");
        }

        // The answer as first written, given to a version that asks for something else.
        var other = ExerciseLibrary.Instantiate(definition, ExerciseLibrary.NewSeed(definition, 0));
        Assert.NotEqual(Said(written), Said(other));
        // A smaller journal limit than the one asked is accepted on purpose.
        if (id != "rhcsa-docs-journal-size" && !written.Solution.SequenceEqual(other.Solution))
            Assert.True((await RhcsaTests.Failing(other, written.Solution)).Count > 0, $"the first answer passes [{Said(other)}]");
    }

    /// <summary>One value changed on its own: the answer for the old value is then wrong, so some check must see it.</summary>
    [Theory]
    [MemberData(nameof(Varied))]
    public async Task Each_value_on_its_own_is_graded(string id)
    {
        var definition = Library.Find(id)!;
        var first = definition.Variables.ToDictionary(v => v.Key, v => new[] { v.Value[0] });
        var written = ExerciseLibrary.Instantiate(definition with { Variables = first }, 0);
        var unseen = new List<string>();
        foreach (var (name, values) in definition.Variables.Where(v => v.Value.Length > 1))
        {
            var changed = ExerciseLibrary.Instantiate(definition with { Variables = new(first) { [name] = [values[1]] } }, 0);
            if (NotGraded.Contains((id, name))) continue;
            if (!written.Solution.SequenceEqual(changed.Solution) && (await RhcsaTests.Failing(changed, written.Solution)).Count == 0)
                unseen.Add(name);
        }
        Assert.True(unseen.Count == 0, "unseen: " + string.Join(", ", unseen));
    }

    private static string Said(ExerciseDefinition filled) => string.Join(" ", filled.Variables.Select(v => $"{v.Key}={v.Value[0]}"));
}
