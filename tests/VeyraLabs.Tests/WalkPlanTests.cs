using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class WalkPlanTests
{
    /// <summary>Plays the steps on a simulated server and says what went wrong, or nothing.</summary>
    private static async Task<string?> Play(ExerciseDefinition definition, int seed)
    {
        var exercise = ExerciseLibrary.Instantiate(definition, seed);
        var steps = WalkPlan.For(exercise);
        if (steps.Length == 0) return "no steps";
        var lab = new SimulatedLab();
        foreach (var operation in exercise.Operations) lab.Machine.Apply(operation);
        var shell = new SimCommands(lab.Machine);
        foreach (var step in steps)
        {
            var result = shell.Run(step.Command);
            // A look may fail, since that can be the symptom. It must still be a command the simulator knows.
            if (result.Code == 127 || (step.Kind == "change" && result.Code != 0)) return $"'{step.Command}' gave {result.Code}: {result.Error}{result.Output}";
        }

        var probes = exercise.Checks.Select(c => CheckCatalog.Probe(c.Condition)).ToArray();
        var outputs = await lab.RunChecksAsync(probes.Select(p => p.Command).ToArray(), CancellationToken.None);
        var failed = exercise.Checks.Where((c, i) => !probes[i].Passes(outputs[i])).Select(c => c.Label).ToArray();
        return failed.Length == 0 ? null : "still failing: " + string.Join(", ", failed);
    }

    [Fact]
    public async Task Every_written_linux_problem_can_be_walked_through()
    {
        var wrong = new List<string>();
        foreach (var problem in new ExerciseLibrary().BuiltIn.Where(p => p.Os == "linux"))
        foreach (var seed in (int[])[1, 7, 4242])
            if (await Play(problem, seed) is { } why) { wrong.Add($"{problem.Id}: {why}"); break; }
        Assert.Empty(wrong);
    }

    [Fact]
    public async Task Every_composed_lab_can_be_walked_through_with_nothing_written_for_it()
    {
        var wrong = new List<string>();
        var chosen = new List<Fault[]>();
        foreach (var a in FaultCatalog.All)
        foreach (var b in FaultCatalog.All)
        foreach (var c in FaultCatalog.All)
        {
            var faults = FaultCatalog.Choose([a.Id, b.Id, c.Id]);
            if (faults.Length > 0 && !chosen.Any(x => x.SequenceEqual(faults))) chosen.Add(faults);
        }
        foreach (var faults in chosen)
        {
            var definition = FaultCatalog.Compose("walk-test", "A title", "Something is wrong.", faults);
            if (await Play(definition with { Solution = [] }, 3) is { } why) wrong.Add($"{string.Join('+', faults.Select(f => f.Id))}: {why}");
        }
        Assert.Empty(wrong.Take(8));
    }

    [Fact]
    public void Every_change_says_what_it_does_with_no_model()
    {
        var silent = new List<string>();
        foreach (var problem in new ExerciseLibrary().BuiltIn.Where(p => p.Exam is null))
        foreach (var step in WalkPlan.For(ExerciseLibrary.Instantiate(problem, 1)).Where(s => s.Kind == "change"))
            if (step.Why.StartsWith("Apply the next step", StringComparison.Ordinal) || step.Why.Contains("the next command of the tested solution"))
                silent.Add($"{problem.Id}: {step.Command}");
        Assert.True(silent.Count == 0, silent.Count + "\n" + string.Join("\n", silent));
    }

    [Fact]
    public void A_change_says_which_part_of_the_task_it_brings_about()
    {
        var exercise = ExerciseLibrary.Instantiate(new ExerciseLibrary().Find("rhcsa-files-first-folder")!, 0);
        var steps = WalkPlan.For(exercise);
        Assert.Contains(steps, s => s.Why.StartsWith("Delete scratch.tmp.", StringComparison.Ordinal) && s.Why.Contains("scratch.tmp is deleted"));
    }

    [Fact]
    public void Lines_of_shell_are_split_into_one_command_each()
    {
        Assert.Equal(["a one", "b 'x; y && z'", "c | d", "e"], WalkPlan.Split("a one && b 'x; y && z' ; c | d && e"));
        Assert.Equal(["(a; b) | c", "{ d; e; } | f", "g"], WalkPlan.Split("(a; b) | c; { d; e; } | f && g"));
        Assert.Equal(["find . -exec a {} \\;", "b"], WalkPlan.Split("find . -exec a {} \\; && b"));
    }
}
