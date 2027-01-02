using VeyraLabs.Api.RealTools;
using VeyraLabs.Api.Investigations;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Text.Json.Serialization;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Learning;

/// <summary>A command in a guided walk-through, what it prints and what to notice. Where names the program that takes
/// the keys, such as "In vim", when it is not typed at the prompt. Builds marks one that needs the commands above it,
/// so that the page can say so beside its "Try it".</summary>
public sealed record WalkStep(string Command, string Output, string Note, string? Where = null, string? NoTry = null, bool Builds = false)
{
    /// <summary>The line as it is typed, for the search and the lab partner.</summary>
    public string Typed() => Where is null ? $"$ {Command}" : $"{Where}: {Command}";
}
/// <summary>Something to work out alone after a part. Nothing checks it. It is one of two kinds. At the prompt:
/// <c>Command</c> is one way to reach it, shown when asked for, and <c>Output</c> what that prints. A judgment, such as
/// reading a record or putting steps in order: <c>Answer</c> is shown when asked for, with <c>Working</c>, how one gets
/// there. <c>Record</c> is the log lines or the note the task is about. <c>Note</c> says what to look for.</summary>
public sealed record Exercise(string Task, string? Command = null, string? Output = null, string? Note = null,
    string? Record = null, string? Answer = null, string[]? Working = null)
{
    /// <summary>The same goal with other names and numbers, for "Try another". Each one is a whole goal of its own.</summary>
    public Exercise[]? Others { get; init; }
    /// <summary>The goal as first shown, then the others.</summary>
    public Exercise[] Versions() => [this, .. Others ?? []];
    /// <summary>The version a page shows. It names each goal that has moved on from the first one, as "id=2".</summary>
    public Exercise OnScreen(string id, string[] moved) => Versions().Where((_, n) => moved.Contains($"{id}={n}")).FirstOrDefault() ?? this;
}
/// <summary>One idea of a lesson. <c>Demo</c> names an interactive model in the web app, <c>Figure</c> a drawing (<c>Figures.tsx</c>).</summary>
public sealed record LessonPart(string Title, string[] Text, WalkStep[]? Walk = null, string? Demo = null, string? Figure = null,
    Exercise? Exercise = null, DoStep[]? Steps = null, string[]? Then = null, Exercise[]? Goals = null, string[]? List = null, string[]? More = null)
{
    /// <summary>Everything the part says in its own words, in the order it is read.</summary>
    public IEnumerable<string> Said() => Text
        .Concat(List ?? [])
        .Concat((Steps ?? []).SelectMany(s => new[] { s.Do, s.See }.OfType<string>().Concat(s.Then ?? [])))
        .Concat(Then ?? [])
        .Concat((Goals ?? []).SelectMany(g => g.Versions()).SelectMany(g => new[] { g.Task, g.Answer }.OfType<string>().Concat(g.Working ?? [])))
        .Concat(More ?? []);
    /// <summary>The steps and the words as plain text, for the search and the lab partner. <c>results</c> adds what each
    /// goal should give.</summary>
    public string Read(bool results = false) => string.Join('\n', Text
        .Concat(List ?? [])
        .Concat((Steps ?? []).SelectMany(s => new[] { s.Type is null ? s.Do ?? s.Name : $"$ {s.Type}", s.See, s.Output }.OfType<string>().Concat(s.Then ?? [])))
        .Concat(Then ?? [])
        // The one way to reach a goal, or its answer, is left out: the learner is to work it out.
        .Concat((Goals ?? []).SelectMany(g => new[] { $"Goal for the learner: {g.Task}", g.Record, results && g.Output is { } o ? $"Expected result:\n{o}" : null }.OfType<string>()))
        .Concat(More ?? []));
}
/// <summary>One thing the learner does while following along. <c>Type</c> is a line typed at the prompt, <c>Do</c> anything
/// else, such as "Hold Ctrl and press O." <c>See</c> says what then happens, <c>Output</c> is what is printed and
/// <c>Then</c> names the parts of it, right beside it. With <c>Name</c> in place of both, such as "Security log", the
/// step is an example to read: <c>Output</c> is the record.</summary>
public sealed record DoStep(string? Type = null, string? Do = null, string? See = null, string? Output = null, string[]? Then = null, string? Name = null);
/// <summary>A mistake that is easy to make with what the lesson teaches: what goes wrong, how it shows and how to
/// avoid it. <c>Task</c> names one of the lesson's own practice tasks to try it on.</summary>
public sealed record Pitfall(string Wrong, string Notice, string Avoid, string? Task = null);
/// <summary>Something a lesson relies on: one sentence that brings it back, and the earlier lesson that teaches it.</summary>
public sealed record Prior(string Lesson, string Need);
/// <summary>The same as the page shows it, with that lesson's title.</summary>
public sealed record PriorLink(string Id, string Title, string Need);
/// <summary><c>Hint</c>, shown only when asked for, points to the idea without giving the answer.</summary>
public sealed record LessonCheck(string Id, string Prompt, string Answer, string[] Wrong, string Why, string? Hint = null);

/// <summary>A lesson as written by hand, so what it teaches and its answer key never come from a model.</summary>
public sealed record Lesson(string Id, int Order, string Title, string Skill, int Difficulty, int Minutes, string Summary,
    string[] After, LessonPart[] Parts, LessonCheck[] Checks, string[] Practice)
{
    /// <summary>Investigations that use what the lesson teaches, by folder name.</summary>
    public string[] Investigations { get; init; } = [];
    public Pitfall[] Pitfalls { get; init; } = [];
    /// <summary>Shown as "Before you start". An empty list says the lesson needs nothing; none says nothing.</summary>
    public Prior[]? Before { get; init; }
    public string Os { get; init; } = OperatingSystems.Linux;
    /// <summary>Its practice is under Operations, so it is listed there and not with its system. It still counts under <see cref="Os"/>.</summary>
    public bool Operations { get; init; }
    /// <summary>The networking drills practice it.</summary>
    public bool Drills { get; init; }
    /// <summary>The network builder practices it.</summary>
    public bool Builder { get; init; }
    /// <summary>Links to the log search, where its queries are run.</summary>
    public bool LogSearch { get; init; }
    /// <summary>A Windows lesson whose commands change no settings, typed on the learner's own PC as there is no practice server.</summary>
    public bool OwnPc { get; init; }
    /// <summary>A Windows lesson with the simulated Windows Server beside it, where its commands also run.</summary>
    public bool PracticeServer { get; init; }
    /// <summary>The practice machine beside the lesson is a Windows PC and not the server.</summary>
    public bool PracticePc { get; init; }
    /// <summary>Jobs with a terminal in the browser that use what the lesson teaches, by their id in PlaceJobs.</summary>
    public string[] Jobs { get; init; } = [];
    /// <summary>Exercises on real machines (RealTools) that use what the lesson teaches.</summary>
    public string[] Real { get; init; } = [];
    /// <summary>What its practice machine needs. Null means the plain server is enough.</summary>
    public LessonMachine? Machine { get; init; }
}

/// <summary>One go at a lesson's knowledge check.</summary>
public sealed record LessonRun(string LessonId, int Right, int Total, DateTimeOffset At)
{
    public bool Passed => Right == Total;
}

/// <summary>A lesson the learner marked as done by hand. It is kept apart from check results: it counts as done on
/// the lesson list and in study plans, and gives no points or skill progress.</summary>
public sealed record LessonMark(string LessonId, DateTimeOffset At);

public sealed record LessonSummary(string Id, string Title, string Skill, int Difficulty, int Minutes, string Summary,
    bool Completed, bool Marked, bool Tried, string[] Practice);
public sealed record NextLesson(string Id, string Title, string Reason);
public sealed record LessonList(LessonSummary[] Lessons, NextLesson? Next);
public sealed record CheckQuestion(string Id, string Prompt, string[] Options, string? Hint = null);
public sealed record Practice(string Id, string Title, int Difficulty, bool Project, bool Solved, bool Investigation = false);
/// <summary>A job of the lesson. The page names it.</summary>
public sealed record LessonJob(string Id, bool Solved);
public sealed record LessonLink(string Id, string Title);
/// <summary>An exercise on a real machine that the lesson leads to.</summary>
/// <param name="Solved">One of its tasks was passed here.</param>
public sealed record RealLink(string Id, string Title, bool Solved);
public sealed record LessonView(string Id, string Title, string Skill, int Difficulty, int Minutes, string Summary,
    LessonPart[] Parts, CheckQuestion[] Checks, Practice[] Practice, LessonLink[] After, LessonLink? Following,
    bool Completed, int Points, SourcePage[] Sources, string? Drills, bool Builder, bool LogSearch, LessonJob[] Jobs, bool Operations, string Os, MachineView? Machine,
    Pitfall[] Pitfalls, PriorLink[]? Before, bool OwnPc, bool PracticeServer, bool PracticePc, bool Marked, RealLink[] Real);
/// <summary>One lesson's pitfalls on the page that gathers them, with the tasks they name.</summary>
public sealed record LessonPitfalls(string Id, string Title, Pitfall[] Pitfalls, Practice[] Practice);
public sealed record CheckRequest(string[] Choices);
public sealed record MarkRequest(bool Done);
public sealed record CheckedAnswer(bool Correct, string Answer, string Why);
public sealed record LessonResult(int Right, int Total, CheckedAnswer[] Answers, string Skill, double Before, double After);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(Lesson))]
[JsonSerializable(typeof(LessonList))]
[JsonSerializable(typeof(LessonView))]
[JsonSerializable(typeof(LessonPitfalls[]))]
[JsonSerializable(typeof(CheckRequest))]
[JsonSerializable(typeof(MarkRequest))]
[JsonSerializable(typeof(LessonResult))]
public sealed partial class LessonJson : JsonSerializerContext;

public static class LessonLibrary
{
    /// <summary>Every lesson, in teaching order. A mistake in a file stops the app, so tests read them all.</summary>
    public static readonly Lesson[] All = Load();

    public static Lesson? Find(string id)
    {
        // A lesson that was split keeps its old address, for bookmarks and links: it opens the first part.
        var now = id == "phones-and-macs" ? "macs" : id;
        return All.FirstOrDefault(l => l.Id == now);
    }

    /// <summary>The lessons that count under a system.</summary>
    public static Lesson[] For(string os) => All.Where(l => l.Os == os).ToArray();

    /// <summary>The lessons a system's pages list and suggest.</summary>
    public static Lesson[] ListedFor(string os) => All.Where(l => l.Os == os && !l.Operations).ToArray();
    public static readonly Lesson[] ForOperations = All.Where(l => l.Operations).ToArray();

    private static Lesson[] Load()
    {
        var assembly = typeof(LessonLibrary).Assembly;
        return assembly.GetManifestResourceNames().Where(n => n.EndsWith(".lesson.json", StringComparison.Ordinal))
            .Select(name =>
            {
                using var stream = assembly.GetManifestResourceStream(name)!;
                try { return JsonSerializer.Deserialize(stream, LessonJson.Default.Lesson)!; }
                catch (JsonException e)
                {
                    // "...Learning.Content.addresses.lesson.json" back to the file an author opens.
                    var file = name[..^".lesson.json".Length].Split('.')[^1] + ".lesson.json";
                    throw new InvalidDataException($"src/VeyraLabs.Api/Learning/Content/{file} line {e.LineNumber + 1}: {e.Message}", e);
                }
            })
            .Concat(Mine.MyContent.Lessons()).OrderBy(l => l.Order).ToArray();
    }
}

/// <summary>Lessons, their knowledge checks and what to read next. Nothing here needs a model.</summary>
public sealed partial class LessonService(Store store, ExerciseLibrary library, AttemptService attempts, RealLabs real)
{
    private static Lesson Get(string id) => LessonLibrary.Find(id) ?? throw new LabException("There is no lesson of that name.", 404);

    public LessonList List(bool operations = false)
    {
        var runs = store.LessonRuns().ToLookup(r => r.LessonId);
        var marked = store.MarkedLessons();
        var lessons = (operations ? LessonLibrary.ForOperations : LessonLibrary.ListedFor(library.Os)).Select(l =>
        {
            var passed = runs[l.Id].Any(r => r.Passed);
            var byHand = !passed && marked.Contains(l.Id);
            return new LessonSummary(l.Id, l.Title, l.Skill, l.Difficulty, l.Minutes, l.Summary, passed || byHand, byHand, runs[l.Id].Any(), l.Practice);
        }).ToArray();
        return new(lessons, (operations ? null : OnThePath(lessons)) ?? Next(lessons));
    }

    /// <summary>The lesson Today puts forward, so that both pages name the same one. Nothing when Today asks for something else.</summary>
    private NextLesson? OnThePath(LessonSummary[] lessons)
    {
        var plan = library.Os == OperatingSystems.Rocky ? attempts.Track(DateTimeOffset.Now).Days : null;
        return LearningPath.Next(store.Attempts(), library, store.LessonRuns(), plan, store.MarkedLessons())?.Step is { Kind: "lesson" } step
            && lessons.Any(l => l.Id == step.Id && !l.Completed) ? new(step.Id, step.Title, step.Why) : null;
    }

    /// <summary>What the learner's own results call for comes first, then the teaching order.</summary>
    private NextLesson? Next(LessonSummary[] lessons)
    {
        var open = lessons.Where(l => !l.Completed).ToArray();
        if (open.Length == 0) return null;
        NextLesson Pick(LessonSummary l, string reason) => new(l.Id, l.Title, reason);

        var done = lessons.Where(l => l.Completed).Select(l => l.Id).ToHashSet();
        bool Ready(LessonSummary l) => Get(l.Id).After.All(done.Contains);

        if (open.FirstOrDefault(l => l.Tried) is { } again) return Pick(again, "You started its check and have not passed it yet.");

        // The newest problem still unresolved points at what to read before trying again.
        var attempts = store.Attempts().Where(a => a.Status == "completed").ToList();
        var solved = attempts.Where(a => a.Resolved).Select(a => a.ExerciseId).ToHashSet();
        if (attempts.LastOrDefault(a => !a.Resolved && !solved.Contains(a.ExerciseId)) is { } failed
            && open.Where(l => l.Practice.Contains(failed.ExerciseId)).OrderByDescending(Ready).FirstOrDefault() is { } before
            && library.Offered(failed.ExerciseId) is { } exercise)
            return Pick(before, $"It covers ground behind \"{exercise.Title}\", which you have not resolved yet.");

        var missed = store.QuestionAnswers().GroupBy(a => a.QuestionId).Select(g => g.Last()).Where(a => !a.Correct)
            .GroupBy(a => a.Skill).OrderByDescending(g => g.Count()).Select(g => g.Key).ToArray();
        foreach (var skill in missed)
            if (open.Where(l => l.Skill == skill).OrderByDescending(Ready).FirstOrDefault() is { } weak)
                return Pick(weak, "You have missed questions on this topic.");

        var first = open.FirstOrDefault(Ready) ?? open[0];
        return Pick(first, done.Count == 0 ? "A good place to start." : "The next one in order.");
    }

    public LessonView View(string id)
    {
        var lesson = Get(id);
        var solved = Solved();
        var practice = Tasks(lesson.Practice, solved)
            .Concat(lesson.Investigations.Select(i => InvestigationKind.Find(InvestigationKind.Prefix + i)).OfType<InvestigationKind>()
                .Select(k => new Practice(k.ExerciseId, k.Title, k.Difficulty, false, solved.Contains(k.ExerciseId), Investigation: true)))
            .ToArray();
        var checks = lesson.Checks.Select(c => new CheckQuestion(c.Id, c.Prompt,
            c.Wrong.Append(c.Answer).OrderBy(_ => Random.Shared.Next()).ToArray(), c.Hint)).ToArray();
        // A lesson of the RHCSA plan leads to the next one of its day. After the last one come the day's tasks.
        var course = RhcsaStudy.Plan.Days.FirstOrDefault(d => d.Lessons?.Contains(id) == true)?.Lessons!.Select(Get).ToArray()
            ?? (lesson.Operations ? LessonLibrary.ForOperations : LessonLibrary.ListedFor(lesson.Os));
        var index = Array.IndexOf(course, lesson);
        var runs = store.LessonRuns();
        var passed = runs.Any(r => r.LessonId == lesson.Id && r.Passed);
        var marked = !passed && store.MarkedLessons().Contains(lesson.Id);
        return new(lesson.Id, lesson.Title, lesson.Skill, lesson.Difficulty, lesson.Minutes, lesson.Summary, lesson.Parts, checks, practice,
            lesson.After.Select(a => new LessonLink(a, Get(a).Title)).ToArray(),
            index + 1 < course.Length ? new(course[index + 1].Id, course[index + 1].Title) : null,
            passed || marked, Scoring.LessonPoints, LessonSources.For(lesson.Id), DrillsFor(lesson), lesson.Builder, lesson.LogSearch,
            lesson.Jobs.Select(j => new LessonJob(j, runs.Any(r => r.LessonId == PlaceJobs.Prefix + j))).ToArray(), lesson.Operations, lesson.Os, LessonMachines.View(lesson), lesson.Pitfalls,
            lesson.Before?.Select(b => new PriorLink(b.Lesson, Get(b.Lesson).Title, b.Need)).ToArray(), lesson.OwnPc, lesson.PracticeServer, lesson.PracticePc, marked,
            [.. lesson.Real.Select(r => new RealLink(r, RealExercise.Get(r).Title, real.State(r)?.Passed is { Length: > 0 }))]);
    }

    /// <summary>Marks a lesson as done by hand, or takes the mark back. Passed checks are never touched.</summary>
    public void Mark(string id, bool done)
    {
        var lesson = Get(id);
        if (done) store.MarkLesson(new(lesson.Id, DateTimeOffset.UtcNow));
        else store.UnmarkLesson(lesson.Id);
    }

    /// <summary>The skill whose drills practice the lesson, or null when none do.</summary>
    private static string? DrillsFor(Lesson lesson) =>
        lesson.Drills ? "networking" : Drills.Drills.All.Any(d => d.Skill == lesson.Skill) ? lesson.Skill : null;

    /// <summary>Every pitfall of the system's lessons, in the order the lessons are studied.</summary>
    public LessonPitfalls[] Pitfalls()
    {
        var solved = Solved();
        var studied = RhcsaStudy.Plan.Days.SelectMany(d => d.Lessons ?? []).ToList();
        int Place(Lesson l) => studied.IndexOf(l.Id) is var at and >= 0 ? at : studied.Count + l.Order;
        return LessonLibrary.ListedFor(library.Os).Where(l => l.Pitfalls.Length > 0).OrderBy(Place)
            .Select(l => new LessonPitfalls(l.Id, l.Title, l.Pitfalls, Tasks(l.Pitfalls.Select(p => p.Task).OfType<string>(), solved)))
            .ToArray();
    }

    private HashSet<string> Solved() => store.Attempts().Where(a => a.Resolved).Select(a => a.ExerciseId).ToHashSet();

    /// <summary>The tasks among these names that this computer offers.</summary>
    private Practice[] Tasks(IEnumerable<string> ids, HashSet<string> solved) => ids.Select(library.Offered).OfType<ExerciseDefinition>()
        .Select(e => new Practice(e.Id, e.Title, e.Difficulty, e.Project, solved.Contains(e.Id))).ToArray();

    public LessonResult Check(string id, CheckRequest request)
    {
        var lesson = Get(id);
        if (request.Choices is null || request.Choices.Length != lesson.Checks.Length
            || lesson.Checks.Zip(request.Choices).Any(p => p.Second != p.First.Answer && !p.First.Wrong.Contains(p.Second)))
            throw new LabException("Answer every question with one of the choices shown.");
        var answers = lesson.Checks.Zip(request.Choices).Select(p => new CheckedAnswer(p.Second == p.First.Answer, p.First.Answer, p.First.Why)).ToArray();

        double Proficiency() => Scoring.Skills(store.Attempts(), library, store.QuestionAnswers(), store.LessonRuns(), Scoring.AreaOf(lesson))
            .FirstOrDefault(s => s.Skill == lesson.Skill)?.Proficiency ?? 0;
        var before = Proficiency();
        var right = answers.Count(a => a.Correct);
        store.AddLessonRun(new(id, right, answers.Length, DateTimeOffset.UtcNow));
        return new(right, answers.Length, answers, lesson.Skill, before, Proficiency());
    }

    /// <summary>A text with only the words of its links: "the [SSH lesson](/learn/rhcsa-ssh)" is "the SSH lesson".</summary>
    public static string Plain(string text) => LessonLink().Replace(text, "$1");

    /// <summary>A lesson named in a text: the words at 1, the lesson's id at 2. <c>LessonLink.tsx</c> draws it.</summary>
    [GeneratedRegex(@"\[([^\]]+)\]\(/learn/([\w-]+)\)")]
    public static partial Regex LessonLink();

    /// <summary>The lesson as plain text, for the lab partner to teach from. The check's answers are left out. Goals read
    /// as the page shows them: <c>moved</c> names the ones "Try another" has moved on.</summary>
    public static string Text(Lesson lesson, string[] moved) => Plain(string.Join("\n\n", lesson.Parts
        .Select((p, i) => p with { Goals = p.Goals?.Select((g, j) => g.OnScreen($"{lesson.Id}.{i}.{j}", moved)).ToArray() })
        .Select(p => $"{p.Title}\n{p.Read(results: true)}" +
        string.Concat((p.Walk ?? []).Select(w => $"\n{w.Typed()}\n{w.Output}")) +
        (p.Exercise is { } own ? $"\nExercise for the learner: {own.Task}" : "")).Prepend($"{lesson.Title}: {lesson.Summary}")
        .Concat(lesson.Pitfalls.Select(p => $"Pitfall: {p.Wrong}. {p.Notice} {p.Avoid}"))));
}

public static class LessonApi
{
    public static void MapLessons(this IEndpointRouteBuilder api)
    {
        api.MapGet("/lessons", (LessonService lessons, bool? operations) => lessons.List(operations == true));
        api.MapGet("/lessons/pitfalls", (LessonService lessons) => lessons.Pitfalls());
        api.MapGet("/lessons/{id}", (string id, LessonService lessons) => lessons.View(id));
        api.MapPost("/lessons/{id}/check", (string id, CheckRequest r, LessonService lessons) => lessons.Check(id, r));
        api.MapPost("/lessons/{id}/done", (string id, MarkRequest r, LessonService lessons) =>
        {
            lessons.Mark(id, r.Done);
            return Results.NoContent();
        });
        api.MapPost("/lessons/{id}/machine/fresh", (string id) =>
        {
            LessonMachines.Forget(id);
            return Results.NoContent();
        });
        api.MapRhcsaStudy();
        api.MapLinuxStudy();
    }
}
