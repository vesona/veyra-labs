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
        // The journal limit is the exception: a smaller limit than the one asked is accepted on purpose.
        if (id != "rhcsa-docs-journal-size" && !written.Solution.SequenceEqual(other.Solution))
            Assert.True((await RhcsaTests.Failing(other, written.Solution)).Count > 0, $"the first answer passes [{Said(other)}]");
    }

    private static string Said(ExerciseDefinition filled) => string.Join(" ", filled.Variables.Select(v => $"{v.Key}={v.Value[0]}"));
}
