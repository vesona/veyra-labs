using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;

namespace VeyraLabs.Api.Services;

/// <summary>One thing to do, and why it is the one. <c>Kind</c> is "lesson", "problem", "exam" or "review" (the due questions).</summary>
public sealed record PathStep(string Kind, string Id, string Title, string Why, int Minutes = 0)
{
    /// <summary>For a problem: "vm", "ai" or nothing. See <see cref="Exercises.Needs"/>.</summary>
    public string? Needs { get; init; }
}

/// <summary>Something for a short sit-down and something for a long one. Either may be missing.
/// The minutes in content are a rough size that tells short work from long. They are never shown.</summary>
public sealed record TimeChoices(PathStep? Short, PathStep? Long);

/// <summary><c>Instead</c> is offered beside a lesson, for someone who would rather try first.</summary>
public sealed record NextStep(PathStep Step, PathStep? Instead);

/// <summary>
/// The beginner's path for the chosen system: read a lesson, solve one of its problems, go on to the next lesson,
/// then work through whatever is left. Built from the lessons and their practice lists, so new content joins it by itself.
/// </summary>
public static class LearningPath
{
    private const int ShortMinutes = 15, LongMinutes = 30;

    /// <summary>
    /// What fits the time there is. Questions that are due come first in the short one, as they are what is being
    /// forgotten. Nothing open or already offered as the next step is offered twice.
    /// </summary>
    public static TimeChoices ForTime(IReadOnlyList<AttemptRecord> attempts, ExerciseLibrary library, IEnumerable<LessonRun> runs, int due, PlanDay[]? plan = null,
        IReadOnlySet<string>? marked = null)
    {
        var solved = attempts.Where(a => a.Status == "completed" && a.Resolved).Select(a => a.ExerciseId).ToHashSet();
        var taken = attempts.Where(a => a.Status is "active" or "paused" or "preparing").Select(a => a.ExerciseId).ToHashSet();
        // With something open, the page leads with that and the next step is not shown.
        if (taken.Count == 0 && Next(attempts, library, runs, plan, marked)?.Step is { } main) taken.Add(main.Id);
        bool Free(ExerciseDefinition e) => !solved.Contains(e.Id) && !taken.Contains(e.Id);

        PathStep? quick = null;
        if (due > 0)
            quick = new("review", "", "Go over your review questions",
                due == 1 ? "1 question is due, before it slips." : $"{due} questions are due, including any you got wrong. One short set is enough.", 5);
        if (quick is null)
        {
            var passed = Done(runs, marked);
            if (LessonLibrary.ListedFor(library.Os).OrderBy(l => l.Difficulty).FirstOrDefault(l => !passed.Contains(l.Id) && !taken.Contains(l.Id)
                    && l.Minutes <= ShortMinutes && l.After.All(passed.Contains)) is { } lesson)
                quick = new("lesson", lesson.Id, lesson.Title, "A short lesson with a check at the end.", lesson.Minutes);
        }
        if (quick is null && library.All.Where(e => Free(e) && e.EstimatedMinutes <= ShortMinutes).OrderBy(e => e.Difficulty).FirstOrDefault() is { } small)
            quick = new("problem", small.Id, small.Title, "A problem small enough to finish in one go.", small.EstimatedMinutes);

        var project = library.Projects.Where(Free).Where(e => e.Script?.OnThisComputer() != true).OrderBy(e => e.EstimatedMinutes < LongMinutes).ThenBy(e => e.Difficulty).FirstOrDefault();
        var large = project ?? library.All.Where(Free).OrderByDescending(e => e.EstimatedMinutes).ThenBy(e => e.Difficulty).FirstOrDefault();
        return new(quick, large is null ? null : new("problem", large.Id, large.Title,
            project is null ? "The longest problem you have not solved." : "A project: build something from a blank server.", large.EstimatedMinutes));
    }

    /// <summary>Lessons whose check was passed, and those marked as done by hand.</summary>
    private static HashSet<string> Done(IEnumerable<LessonRun> runs, IReadOnlySet<string>? marked) =>
        [.. runs.Where(r => r.Passed).Select(r => r.LessonId), .. marked ?? Enumerable.Empty<string>()];

    /// <summary>The first thing not done yet in a study plan, as Today shows it. Null once the plan is finished.</summary>
    private static NextStep? NextInPlan(PlanDay[] plan, IReadOnlyList<AttemptRecord> attempts, ExerciseLibrary library, HashSet<string> passed)
    {
        var sat = attempts.Where(a => a.Status == "completed").ToArray();
        var solved = sat.Where(a => a.Resolved).Select(a => a.ExerciseId).ToHashSet();
        // The RHCSA plan counts in days. The plan from zero has steps, taken at any pace.
        var unit = library.Os == "rocky" ? "day" : "step";
        for (var i = 0; i < plan.Length; i++)
        {
            var why = $"Next in your study plan, {unit} {i + 1}.";
            var task = (plan[i].Tasks ?? []).Where(id => !solved.Contains(id)).Select(library.Find).OfType<ExerciseDefinition>().FirstOrDefault();
            var problem = task is null ? null : new PathStep("problem", task.Id, task.Title, why);
            var lesson = LessonLibrary.ListedFor(library.Os).Where(l => !passed.Contains(l.Id)).ToDictionary(l => l.Id);
            if ((plan[i].Lessons ?? []).FirstOrDefault(lesson.ContainsKey) is { } id)
                return new(new("lesson", id, lesson[id].Title, why), problem is null ? null : problem with { Why = $"The next task of your study plan, {unit} {i + 1}. Read its lessons first." });
            // A mock exam comes before the day's tasks, while the learner is fresh.
            if (plan[i].Exam is { } exam && sat.All(a => a.ExerciseId != exam) && library.Offered(exam) is { } paper)
                return new(new("exam", paper.Id, paper.Title, why), null);
            if (problem is not null) return new(problem, null);
        }
        return null;
    }

    /// <param name="plan">The study plan to lead the way: on Rocky Linux the RHCSA plan as fitted to the learner, which
    /// leads even when none is given, and on Linux the plan from zero while it is followed.</param>
    public static NextStep? Next(IReadOnlyList<AttemptRecord> attempts, ExerciseLibrary library, IEnumerable<LessonRun> runs, PlanDay[]? plan = null,
        IReadOnlySet<string>? marked = null)
    {
        var checks = runs.ToArray();
        var passed = Done(checks, marked);
        var steps = plan ?? (library.Os == "rocky" ? RhcsaStudy.Plan.Days : null);
        if (steps is not null && NextInPlan(steps, attempts, library, passed) is { } planned) return planned;
        var completed = attempts.Where(a => a.Status == "completed").ToArray();
        var solved = completed.Where(a => a.Resolved).Select(a => a.ExerciseId).ToHashSet();
        var problems = library.All.OrderBy(e => e.Difficulty).ToArray(); // a stable sort: the teaching order within a level
        var lessons = LessonLibrary.ListedFor(library.Os).OrderBy(l => l.Difficulty).ToArray();
        var tried = checks.Select(r => r.LessonId).ToHashSet();

        PathStep Read(Lesson l, string why) => new("lesson", l.Id, l.Title, why);
        PathStep Solve(ExerciseDefinition e, string why) => new("problem", e.Id, e.Title, why) { Needs = Needs.Of(e) };
        ExerciseDefinition[] Practice(Lesson l) => [.. problems.Where(e => l.Practice.Contains(e.Id))];

        // Something tried and not solved comes first, with the lesson behind it if that is still unread.
        var stuck = completed.LastOrDefault(a => !a.Resolved && !solved.Contains(a.ExerciseId));
        if (stuck is not null && problems.FirstOrDefault(e => e.Id == stuck.ExerciseId) is { } again)
        {
            var retry = Solve(again, "You have not resolved this one yet. A new attempt gets different details.");
            return lessons.FirstOrDefault(l => !passed.Contains(l.Id) && l.Practice.Contains(again.Id)) is { } behind
                ? new(Read(behind, $"It covers the ground behind \"{again.Title}\", which you have not resolved yet."), retry)
                : new(retry, null);
        }

        // Prerequisites are honoured by taking the first lesson that is ready.
        // A lesson stays open until it is passed and one of its problems is solved.
        var open = lessons.Where(l => !passed.Contains(l.Id)
            || (Practice(l) is { Length: > 0 } practise && !practise.Any(e => solved.Contains(e.Id)))).ToArray();
        if ((open.FirstOrDefault(l => l.After.All(passed.Contains)) ?? open.FirstOrDefault()) is { } lesson)
        {
            var practice = Practice(lesson).FirstOrDefault(e => !solved.Contains(e.Id));
            if (passed.Contains(lesson.Id))
                return new(Solve(practice!, $"{(checks.Any(r => r.LessonId == lesson.Id && r.Passed) ? "You passed" : "You marked as done")} \"{lesson.Title}\". Now use it on a broken server."), null);
            var why = tried.Contains(lesson.Id) ? "You started its check and have not passed it yet."
                : passed.Count == 0 && solved.Count == 0 ? "Start here. It explains what the first problems ask of you."
                : practice is null ? "The next lesson on the path. Answer its questions at the end to finish it."
                : "The next lesson on the path. Answer its questions, then try its problem.";
            // A lesson on the very basics has no problem of its own. The next one that has is offered to someone who would
            // rather do something than read.
            var other = practice ?? open.SelectMany(Practice).FirstOrDefault(e => !solved.Contains(e.Id));
            return new(Read(lesson, why), other is null ? null
                : Solve(other, practice is null ? "The next problem on the path. There is a lesson to read first if you like."
                    : $"It practices \"{lesson.Title}\". Read the lesson first if that is new to you."));
        }

        return problems.FirstOrDefault(e => !solved.Contains(e.Id)) is { } left
            ? new(Solve(left, "You have been through every lesson. This problem is the next one you have not solved."), null)
            : null;
    }
}
