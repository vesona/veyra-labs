using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Exercises;

/// <summary>
/// A timed mock exam. It is an exercise like any other, with its checks grouped into tasks, a clock, and no help of any
/// kind while it runs. A task counts only when every one of its checks passes after the server is restarted.
/// </summary>
/// <param name="Minutes">How long there is. The terminal stops taking input when it has passed.</param>
public sealed record ExamSpec(int Minutes, ExamTask[] Tasks)
{
    internal static void Validate(ExerciseDefinition def, ExamSpec exam, Action<bool, string> require)
    {
        require(!def.Project && def.Simulated && def.WritingOptional, "an exam runs on the simulated server, and asks for no writing.");
        require(exam.Minutes is >= 30 and <= 240, "an exam lasts 30 to 240 minutes.");
        require(exam.Tasks.Select(t => t.Id).Distinct().Count() == exam.Tasks.Length, "two tasks share an id.");
        var graded = def.Checks.Where(c => !c.Collateral).Select(c => c.Id).Order().ToArray();
        require(graded.SequenceEqual(exam.Tasks.SelectMany(t => t.Checks).Order()), "every check that counts belongs to exactly one task.");
        require(exam.Tasks.All(t => t.Checks.Length > 0 && t.Text.Length > 0 && t.Solution.Length > 0), "a task needs words, checks and a solution.");
    }
}

/// <summary>One numbered task of an exam.</summary>
/// <param name="Area">Which of the exam's ten objective areas it belongs to, such as "storage". The page names it.</param>
/// <param name="Text">What to do, in the exam's plain style. Never how.</param>
/// <param name="Checks">The ids of the checks that grade it.</param>
/// <param name="Solution">Commands that do it, shown after the exam and run by the tests.</param>
public sealed record ExamTask(string Id, string Area, string Text, string[] Checks, string[] Solution)
{
    /// <summary>Lessons to read again if it was missed.</summary>
    public string[] Lessons { get; init; } = [];

    /// <summary>A sentence or two below the commands, where they alone explain too little, such as at the boot menu.</summary>
    public string AnswerNote { get; init; } = "";

    /// <summary>Its checks in a result. An update may have added some since the exam was handed in. Only those graded then count.</summary>
    public CheckOutcome[] Graded(CheckOutcome[] results) => [.. results.Where(r => Checks.Contains(r.Id))];

    /// <summary>A task counts only when all of it is right.</summary>
    public bool Passed(CheckOutcome[] results) => Graded(results) is { Length: > 0 } graded && graded.All(c => c.Passed);
}
