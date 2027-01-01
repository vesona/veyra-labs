using System.Text.Json;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;

namespace VeyraLabs.Api.Services;

// The mixed test: a few problems the learner has never opened, one from each area they practiced, on one clock.
// Each is an ordinary attempt, so it is worked and graded like any problem. Only the latest test is kept.

/// <summary>What is saved of a test. Minutes 0 is no limit. Help says it was turned on, which cannot be taken back.</summary>
public sealed record MixedTestRecord(string[] Attempts, int Minutes, DateTimeOffset StartedAt, DateTimeOffset? EndedAt, bool Help);

/// <summary>A lesson for an area that was missed. New says its check was never taken.</summary>
public sealed record MixedLesson(string Id, string Title, bool New);

/// <summary>
/// One problem of a test. Passed is null until the test is handed in, and stays null for one put away unchecked.
/// </summary>
public sealed record MixedTask(string AttemptId, string Title, string Area, string Ticket, bool? Passed, bool Helped, MixedLesson[] Lessons);

/// <summary>Areas a new test would draw from, and the latest test if there is one.</summary>
public sealed record MixedTestView(int Ready, int Needed, string[] Areas, bool Running, int Minutes, DateTimeOffset? EndsAt, bool Help, MixedTask[] Tasks);

public sealed record MixedTestStart(int Minutes, bool Help);

/// <summary>Where an attempt stands in the running test.</summary>
public sealed record TestPlace(int Number, int Count, DateTimeOffset? EndsAt, bool Help);

public sealed partial class AttemptService
{
    /// <summary>Fewer areas than this would not be a mix.</summary>
    public const int FewestTestAreas = 3;
    private const int MostTestAreas = 5;
    private const string NoTestHelp = "Help is off for your mixed test. You can turn it on from the test.";
    private readonly SemaphoreSlim _testGate = new(1, 1);

    private MixedTestRecord? LatestTest() =>
        store.MixedTest() is { } json ? JsonSerializer.Deserialize(json, AppJson.Default.MixedTestRecord) : null;

    private MixedTestRecord? RunningTest() => LatestTest() is { EndedAt: null } test ? test : null;

    private void SaveTest(MixedTestRecord test) => store.SaveMixedTest(JsonSerializer.Serialize(test, AppJson.Default.MixedTestRecord));

    private static DateTimeOffset? EndOf(MixedTestRecord test) => test.Minutes > 0 ? test.StartedAt.AddMinutes(test.Minutes) : null;

    private bool TestHidesHelp() => RunningTest() is { Help: false } test && !(DateTimeOffset.UtcNow >= EndOf(test));

    // Small problems on Ubuntu's practice server, with values of their own to change.
    private static bool CanBeTested(ExerciseDefinition e) =>
        e.Os == OperatingSystems.Linux && CanReturn(e) && Needs.Of(e) != Needs.Vm;

    /// <summary>
    /// For each area with a problem handed in before: the problems there that were never started. The area practiced
    /// longest ago comes first.
    /// </summary>
    private (string Area, ExerciseDefinition[] Unseen)[] TestAreas()
    {
        var attempts = store.Attempts();
        var seen = attempts.Select(a => a.ExerciseId).ToHashSet();
        var unseen = library.Offering.Where(e => CanBeTested(e) && !seen.Contains(e.Id)).ToLookup(e => e.Category);
        return [.. attempts.Where(a => a.Status is "completed" or "walked")
            .Select(a => (a.StartedAt, Exercise: library.Find(a.ExerciseId)))
            .Where(a => a.Exercise is { Category: not "RHCSA", Os: OperatingSystems.Linux })
            .GroupBy(a => a.Exercise!.Category)
            .OrderBy(g => g.Max(a => a.StartedAt))
            .Select(g => (g.Key, unseen[g.Key].OrderBy(e => e.Id, StringComparer.Ordinal).ToArray()))
            .Where(a => a.Item2.Length > 0)];
    }

    public MixedTestView MixedTest()
    {
        var areas = TestAreas().Select(a => a.Area).ToArray();
        var test = LatestTest();
        var records = test?.Attempts.Select(store.FindAttempt).OfType<Data.AttemptRecord>().ToArray() ?? [];
        // History cleared since: there is no test to show.
        if (test is null || records.Length != test.Attempts.Length)
            return new(areas.Length, FewestTestAreas, areas, false, 0, null, false, []);
        var running = test.EndedAt is null;
        var taken = store.LessonRuns().Select(r => r.LessonId).Concat(store.MarkedLessons()).ToHashSet();
        var tasks = records.Select(a =>
        {
            var definition = library.Find(a.ExerciseId);
            var exercise = definition is null ? null : ExerciseLibrary.Instantiate(definition, a.Seed);
            var helped = a.Hints > 0 || store.TutorMessages(a.Id).Length > 0 || Walked(a.Id);
            return new MixedTask(a.Id, exercise?.Title ?? a.ExerciseId, exercise?.Category ?? "", exercise?.Ticket ?? "",
                running || a.Status == "abandoned" ? null : a.Status == "completed" && a.Resolved, helped,
                running || exercise is null ? [] : LessonsFor(exercise, taken));
        }).ToArray();
        return new(areas.Length, FewestTestAreas, areas, running, test.Minutes, EndOf(test), test.Help, tasks);
    }

    // The Linux plan's lessons come first, as they are the ones most likely known.
    private static MixedLesson[] LessonsFor(ExerciseDefinition exercise, HashSet<string> taken)
    {
        var planned = LinuxStudy.Plan.Days.SelectMany(d => d.Lessons ?? []).ToHashSet();
        return [.. exercise.Lessons.Select(LessonLibrary.Find).OfType<Lesson>()
            .Concat(LessonLibrary.All.Where(l => l.Practice.Contains(exercise.Id)))
            .DistinctBy(l => l.Id).OrderBy(l => planned.Contains(l.Id) ? 0 : 1)
            .Select(l => new MixedLesson(l.Id, l.Title, !taken.Contains(l.Id)))];
    }

    public async Task<MixedTestView> StartTestAsync(MixedTestStart start)
    {
        if (start.Minutes is not (0 or 30 or 60 or 90)) throw new LabException("Choose 30, 60 or 90 minutes, or no limit.");
        await _testGate.WaitAsync();
        try
        {
            if (RunningTest() is not null && MixedTest().Running) throw new LabException("A mixed test is already running.", 409);
            if (ExamRunning()) throw new LabException("Hand in your mock exam first.", 409);
            var areas = TestAreas();
            if (areas.Length < FewestTestAreas)
                throw new LabException($"A mixed test needs {FewestTestAreas} practiced areas that still have a problem you have not opened.", 409);
            var ids = new List<string>();
            foreach (var (_, unseen) in areas.Take(MostTestAreas))
            {
                var definition = unseen[Random.Shared.Next(unseen.Length)];
                // Seed 0 is what the problem list showed, so the test draws another.
                var started = await StartAsync(definition.Id, null, ExerciseLibrary.NewSeed(definition, 0), false, inTest: true);
                ids.Add(started.Id);
            }
            Random.Shared.Shuffle(System.Runtime.InteropServices.CollectionsMarshal.AsSpan(ids));
            SaveTest(new([.. ids], start.Minutes, DateTimeOffset.UtcNow, null, start.Help));
            return MixedTest();
        }
        finally { _testGate.Release(); }
    }

    /// <summary>Turns help on for the rest of the running test. The result says so.</summary>
    public MixedTestView AllowTestHelp()
    {
        if (RunningTest() is not { } test) throw new LabException("No mixed test is running.", 409);
        SaveTest(test with { Help = true });
        return MixedTest();
    }

    /// <summary>Ends the test and checks every problem that was worked on. One left as it started is put away unscored.</summary>
    public async Task<MixedTestView> HandInTestAsync()
    {
        await _testGate.WaitAsync();
        try
        {
            if (RunningTest() is not { } test) return MixedTest();
            // Ended first, so that the problems may be checked.
            SaveTest(test with { EndedAt = DateTimeOffset.UtcNow });
            foreach (var id in test.Attempts)
            {
                if (store.FindAttempt(id) is not { Status: "active" }) continue;
                if (Get(id).Untouched) await AbandonAsync(id);
                // A server left switched off cannot be checked, so it is not passed.
                else try { await SubmitAsync(id, ""); }
                catch (LabException) { await AbandonAsync(id); }
            }
            return MixedTest();
        }
        finally { _testGate.Release(); }
    }

    private TestPlace? PlaceInTest(string id)
    {
        if (RunningTest() is not { } test) return null;
        var at = Array.IndexOf(test.Attempts, id);
        return at < 0 ? null : new(at + 1, test.Attempts.Length, EndOf(test), test.Help);
    }
}
