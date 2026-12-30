using System.Collections.Concurrent;
using System.Text.Json;
using VeyraLabs.Api.Exercises;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>
/// Mock exams from number 4 on: other right ways of doing each task pass, likely wrong ones do not, and an exam nobody
/// touched scores nothing. The ways are in ID.play.json, beside the exam. RhcsaTests solves each exam from start to finish.
/// </summary>
public sealed class RhcsaExamWaysTests
{
    private static readonly ExerciseLibrary Library = new();

    private static readonly string Folder = Path.Combine(AppContext.BaseDirectory, "../../../../..", "src", "VeyraLabs.Api", "Exercises", "Content");

    /// <summary>
    /// One way of doing a task, in an exam where every other task has its own solution. "{solution}" stands for the task's
    /// own solution. Tasks holds the lines of several tasks, for a way that does them together.
    /// </summary>
    private sealed record Way(string Name, bool Passes, string Task = "", string[]? Run = null, Dictionary<string, string[]>? Tasks = null);

    private sealed record Plan(Way[]? Ways = null);

    public static TheoryData<string> Exams() => [.. Library.BuiltIn.Where(e => e.Exam is not null && WaysOf(e.Id).Length > 0).Select(e => e.Id)];

    private static Way[] WaysOf(string id) => Path.Combine(Folder, id + ".play.json") is var path && File.Exists(path)
        ? JsonSerializer.Deserialize<Plan>(File.ReadAllText(path), JsonSerializerOptions.Web)!.Ways ?? [] : [];

    [Theory]
    [MemberData(nameof(Exams))]
    public async Task An_untouched_exam_scores_nothing(string id)
    {
        for (var set = 0; set < 3; set++)
        {
            var exam = Filled(id, set);
            var failing = await RhcsaTests.Failing(exam, []);
            Assert.All(exam.Exam!.Tasks, task => Assert.True(task.Checks.Any(failing.Contains), $"{set} {task.Id} passes"));
        }
    }

    /// <summary>The app draws each value on its own, so an exam has to be solvable with any mix of them.</summary>
    [Theory]
    [MemberData(nameof(Exams))]
    public async Task An_exam_is_solved_with_mixed_values(string id)
    {
        for (var seed = 11; seed < 15; seed++)
        {
            var exam = ExerciseLibrary.Instantiate(Library.Find(id)!, seed);
            Assert.Equal("", string.Join(' ', await RhcsaTests.Failing(exam, exam.Solution)));
        }
    }

    [Theory]
    [MemberData(nameof(Exams))]
    public void Every_task_has_another_right_way_and_a_wrong_one(string id)
    {
        var ways = WaysOf(id);
        Assert.All(Library.Find(id)!.Exam!.Tasks, task =>
        {
            Assert.Contains(ways, way => way.Passes && (way.Task == task.Id || way.Tasks?.ContainsKey(task.Id) == true));
            Assert.Contains(ways, way => !way.Passes && way.Task == task.Id);
        });
    }

    [Theory]
    [MemberData(nameof(Exams))]
    public async Task Every_way_is_graded_by_its_result(string id)
    {
        var misjudged = new ConcurrentBag<string>();
        // Neighbouring ways take different values, so that all of them are used.
        await Parallel.ForEachAsync(WaysOf(id).Index(), async (each, _) =>
        {
            var way = each.Item;
            var exam = Filled(id, each.Index);
            var lines = exam.Exam!.Tasks.SelectMany(task => way.Tasks?.GetValueOrDefault(task.Id)
                ?? (way.Task == task.Id ? way.Run!.SelectMany(line => line == "{solution}" ? task.Solution : [line]) : task.Solution));
            var failing = await RhcsaTests.Failing(exam, RhcsaTests.Fill(exam, [.. lines]));
            // What must fail is a check of the task itself, or one that says that something else was damaged.
            var own = exam.Checks.Where(check => check.Collateral || exam.Exam.Tasks.Any(task => task.Id == way.Task && task.Checks.Contains(check.Id)));
            if (way.Passes ? failing.Count > 0 : !own.Any(check => failing.Contains(check.Id)))
                misjudged.Add($"{way.Task} \"{way.Name}\" {(way.Passes ? "is refused by " + string.Join(' ', failing) : "passes")}");
        });
        Assert.Equal("", string.Join("\n", misjudged));
    }

    // Variables with several values are lists that go together, so one place in all of them.
    private static ExerciseDefinition Filled(string id, int set)
    {
        var exam = Library.Find(id)!;
        return ExerciseLibrary.Instantiate(exam with { Variables = exam.Variables.ToDictionary(v => v.Key, v => new[] { v.Value[set % v.Value.Length] }) }, 0);
    }
}
