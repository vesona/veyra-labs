using System.Text.Json;
using VeyraLabs.Api.Exercises;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>
/// The other right ways and the wrong ways written down for the tasks of a mock exam, in "ways" of its .play.json file.
/// Each one takes the place of the solution of one task, or of several with "tasks", in an otherwise solved exam.
/// </summary>
public sealed class RhcsaExamWaysTests
{
    private static readonly ExerciseLibrary Library = new();

    private sealed record Way(string Name, string? Task = null, string[]? Run = null, Dictionary<string, string[]>? Tasks = null, string[]? Fails = null);

    private sealed record Plan(Way[]? Ways = null);

    /// <summary>Every exam with written ways, once for each set of values its variables can take.</summary>
    public static TheoryData<string, int> Exams()
    {
        var data = new TheoryData<string, int>();
        foreach (var exam in Library.BuiltIn.Where(e => e.Exam is not null && Ways(e.Id).Length > 0))
            for (var i = 0; i < exam.Variables.Values.Select(v => v.Length).DefaultIfEmpty(1).Max(); i++) data.Add(exam.Id, i);
        return data;
    }

    [Theory]
    [MemberData(nameof(Exams))]
    public async Task No_task_is_done_before_the_exam_starts(string id, int values)
    {
        var exercise = Filled(id, values);
        var failing = await RhcsaTests.Failing(exercise, []);
        Assert.All(exercise.Exam!.Tasks, task => Assert.Contains(task.Checks, failing.Contains));
    }

    [Theory]
    [MemberData(nameof(Exams))]
    public async Task Every_way_is_graded_by_its_result(string id, int values)
    {
        var exercise = Filled(id, values);
        var wrong = new System.Collections.Concurrent.ConcurrentBag<string>();
        await Parallel.ForEachAsync(Ways(id), async (way, _) =>
        {
            var lines = exercise.Exam!.Tasks.SelectMany(task =>
                way.Task == task.Id ? way.Run! : way.Tasks?.GetValueOrDefault(task.Id) ?? task.Solution);
            var failing = await RhcsaTests.Failing(exercise, RhcsaTests.Fill(exercise, [.. lines]));
            var right = way.Fails is { Length: > 0 } expected ? expected.All(failing.Contains) : failing.Count == 0;
            if (!right) wrong.Add($"{way.Task ?? string.Join('+', way.Tasks!.Keys)}, {way.Name}: {string.Join(' ', failing)}");
        });
        Assert.Empty(wrong);
    }

    private static ExerciseDefinition Filled(string id, int values)
    {
        var exam = Library.Find(id)!;
        return ExerciseLibrary.Instantiate(exam with { Variables = exam.Variables.ToDictionary(v => v.Key, v => new[] { v.Value[values % v.Value.Length] }) }, 0);
    }

    private static Way[] Ways(string id)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "../../../../..", "src", "VeyraLabs.Api", "Exercises", "Content", id + ".play.json");
        return File.Exists(path) ? JsonSerializer.Deserialize<Plan>(File.ReadAllText(path), JsonSerializerOptions.Web)!.Ways ?? [] : [];
    }
}
