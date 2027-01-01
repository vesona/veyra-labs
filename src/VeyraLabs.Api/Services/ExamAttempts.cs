using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;

namespace VeyraLabs.Api.Services;

/// <summary>One task as the page receives it. Its solution and result come only after the exam is handed in.</summary>
public sealed record ExamTaskView(string Id, string Area, string Text, bool? Passed, string[] Failed, string[] Solution, string AnswerNote, ExamLesson[] Lessons);

/// <summary>A lesson to read again, with its title, because the page only knows the lessons of the chosen track.</summary>
public sealed record ExamLesson(string Id, string Title);

/// <summary>An exam as the page receives it.</summary>
public sealed record ExamView(int Minutes, DateTimeOffset EndsAt, ExamTaskView[] Tasks);

// Timed mock exams: the clock, and keeping help away while one runs.
public sealed partial class AttemptService
{
    private const string NoHelp = "There is no help during a mock exam. Hand it in first.";

    /// <summary>When a running exam's time is up. Null for anything that is not an exam.</summary>
    public DateTimeOffset? ExamEnds(string id) => store.FindAttempt(id) is { } attempt ? ExamEnds(attempt) : null;

    private DateTimeOffset? ExamEnds(AttemptRecord attempt) =>
        library.Find(attempt.ExerciseId)?.Exam is { } exam ? attempt.StartedAt.AddMinutes(exam.Minutes)
        : RunningTest() is { } test && test.Attempts.Contains(attempt.Id) ? EndOf(test) : null;

    /// <summary>Whether any mock exam is running, so that nothing else in the app gives help meanwhile.</summary>
    public bool ExamRunning() => store.OpenAttempts().Any(a => a.Status == "active" && library.Find(a.ExerciseId)?.Exam is not null
        && DateTimeOffset.UtcNow < ExamEnds(a));

    /// <summary>Why no help of any kind may be given just now: a mock exam, or a mixed test without help. Null otherwise.</summary>
    private string? NoHelpNow() => ExamRunning() ? NoHelp : TestHidesHelp() ? NoTestHelp : null;

    /// <summary>Refuses help while a mock exam runs.</summary>
    public void RefuseDuringExam()
    {
        if (NoHelpNow() is { } why) throw new LabException(why, 409);
    }

    private static ExamView? ExamOf(AttemptRecord attempt, ExerciseDefinition? exercise, Debrief? debrief)
    {
        if (exercise?.Exam is not { } exam) return null;
        var results = debrief?.Card.Checks.ToDictionary(c => c.Id);
        return new(exam.Minutes, attempt.StartedAt.AddMinutes(exam.Minutes), [.. exam.Tasks.Select(task =>
        {
            if (results is null) return new ExamTaskView(task.Id, task.Area, task.Text, null, [], [], "", []);
            // An update may have added checks since this exam was handed in. Only those that were graded then count.
            var graded = task.Checks.Where(results.ContainsKey).Select(c => results[c]).ToArray();
            var failed = graded.Where(c => !c.Passed).Select(c => c.Label).ToArray();
            return new ExamTaskView(task.Id, task.Area, task.Text, graded.Length > 0 && failed.Length == 0, failed, task.Solution, task.AnswerNote,
                [.. task.Lessons.Select(LessonLibrary.Find).OfType<Lesson>().Select(l => new ExamLesson(l.Id, l.Title))]);
        })]);
    }
}
