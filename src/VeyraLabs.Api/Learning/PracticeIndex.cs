using System.Text.Json.Serialization;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Drills;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.RealTools;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Soc;

namespace VeyraLabs.Api.Learning;

/// <summary>One thing to do, of any kind and for any system.</summary>
/// <param name="Kind">What the work is: "fix", "build", "shift", "investigate", "drill" or "read".</param>
/// <param name="From">The part of the app it comes from: "ticket", "task", "project", "job", "alerts", "investigation", "tuning", "logs", "drills", "machines" or "lesson".</param>
/// <param name="Title">Empty for a job, whose title and address the page knows by its id (web/src/lib/jobList.ts).</param>
/// <param name="Areas">The topics it belongs to (<see cref="SkillAreas"/>), the main one first.</param>
/// <param name="State">"new", "begun" or "done".</param>
/// <param name="To">The page that opens it, and <paramref name="Os"/> the system to switch to first.</param>
/// <param name="About">What it asks for, as its own page says it. Nothing for a job, which the page knows.</param>
/// <param name="Needs">"vm", "ai" or nothing. See <see cref="Exercises.Needs"/>.</param>
public sealed record PracticeItem(string Id, string Kind, string From, string Title, string[] Areas, int Difficulty, string State, string To,
    string? Os = null, string? Needs = null, string? About = null);
/// <param name="Names">The skills in it, so that a page about one skill can link to its topic.</param>
public sealed record PracticeTopic(string Id, string Name, string[] Names);
public sealed record PracticeView(PracticeTopic[] Topics, PracticeItem[] Items)
{
    /// <summary>Only one system's work, or with "operations" what belongs to none. Without a system, everything.</summary>
    public PracticeView Of(string? system) =>
        system is null ? this : this with { Items = [.. Items.Where(i => (i.Os ?? "operations") == system)] };
}

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(PracticeView))]
[JsonSerializable(typeof(ItsSystem))]
public sealed partial class PracticeJson : JsonSerializerContext;

/// <summary>The operating system a piece of work belongs to. Nothing for one that is gone, or that belongs to none.</summary>
public sealed record ItsSystem(string? Os);

/// <summary>
/// Everything that can be practiced, in one list with one set of topics, so that someone who wants "networking, a bit
/// harder" need not know which tab holds it. Built from the content itself: a new exercise is in it at once.
/// </summary>
public static class PracticeIndex
{
    public static PracticeView View(Store store, ExerciseLibrary library, TuningService tuning, Logs.LogService logs, bool scriptsHere, RealLabs real)
    {
        var attempts = store.Attempts().ToLookup(a => a.ExerciseId);
        var runs = store.LessonRuns().ToLookup(r => r.LessonId);
        var read = store.DoneLessons();
        var removed = store.RemovedExercises().ToHashSet();

        string Attempted(string id) => attempts[id].Any(a => a.Status == "completed" && a.Resolved) ? "done" : attempts[id].Any() ? "begun" : "new";
        string Open(string id, string otherwise) =>
            attempts[id].LastOrDefault(a => a.Status is "active" or "paused") is { } open ? $"/attempts/{open.Id}" : otherwise;

        var work = library.Offering.Where(d => d.Exam is null && (scriptsHere || d.Script?.OnThisComputer() != true))
            .Select(d => ExerciseLibrary.Instantiate(d, 0)).Select(d => Work(d, Attempted(d.Id), Open));

        var jobs = PlaceJobs.All.Select(j => new PracticeItem(j.Id, KindOf(j), "job", "", SkillAreas.Of(j.Skills), j.Difficulty,
            runs[PlaceJobs.Prefix + j.Id].Any(r => !j.Scored || r.Right >= PlaceJobs.PassMark) ? "done" : runs[PlaceJobs.Prefix + j.Id].Any() ? "begun" : "new",
            "", j.Os, j.Needs));

        var cases = InvestigationKind.All.Where(k => !removed.Contains(k.ExerciseId)).Select(k => new PracticeItem(k.ExerciseId, "investigate", "investigation",
            k.Title, SkillAreas.Of(["Investigation", .. k.Skills]), k.Difficulty, Attempted(k.ExerciseId),
            Open(k.ExerciseId, $"/soc?view=investigations#{k.ExerciseId}"), About: k.Teaser));
        var shift = InvestigationKind.Shift;
        var alerts = new PracticeItem(shift.ExerciseId, "shift", "alerts", shift.Title, SkillAreas.Of(["Investigation", .. shift.Skills]), shift.Difficulty,
            Attempted(shift.ExerciseId), Open(shift.ExerciseId, "/soc"));
        var rules = tuning.List().Rules.Select(r => new PracticeItem($"tuning.{r.Rule.Id}", "investigate", "tuning", r.Rule.Title, ["security", "logs"], 2,
            r.Solved.Length >= r.Rule.Goals.Length ? "done" : r.Solved.Length > 0 ? "begun" : "new", "/soc?view=tuning", About: r.Rule.About));
        var queries = logs.List().Tasks.Select(t => new PracticeItem($"logs.{t.Id}", "investigate", "logs", t.Title, ["logs", "security"], 2,
            t.Solved ? "done" : "new", "/soc?view=logs", About: t.Task));

        var drills = Drills.Drills.All.GroupBy(d => d.Topic).Select(g => new PracticeItem($"drills.{g.Key}", "drill", "drills", g.Key,
            SkillAreas.Of([g.First().Skill]), 2, "new",
            $"{(g.First().Skill == "networking" ? "/operations/drills" : "/learn/drills")}?drill={Uri.EscapeDataString($"topic:{g.Key}")}"));

        var lessons = LessonLibrary.All.OrderBy(l => l.Difficulty).ThenBy(l => l.Order).Select(l => new PracticeItem(l.Id, "read", "lesson", l.Title,
            SkillAreas.Of([l.Skill]), l.Difficulty, read.Contains(l.Id) ? "done" : runs[l.Id].Any() ? "begun" : "new",
            $"/learn/{Uri.EscapeDataString(l.Id)}", l.Operations ? null : l.Os, About: l.Summary));

        var machines = RealExercise.All.Select(e => new PracticeItem(e.Id, "build", "machines", e.Title, SkillAreas.Of(e.Skills), e.Difficulty,
            StateOf(e), $"/real/{e.Id}", e.Os, Needs.Vm, e.Summary));
        string StateOf(RealExercise e)
        {
            var state = real.State(e.Id);
            var passed = state?.Passed?.Length ?? 0;
            return passed >= real.Kit(e).Tasks.Length ? "done" : passed > 0 || state?.Ready == true ? "begun" : "new";
        }

        PracticeItem[] items = [.. work.Concat(jobs).Append(alerts).Concat(cases).Concat(rules).Concat(queries).Concat(drills).Concat(machines).OrderBy(i => i.Difficulty), .. lessons];
        var used = items.SelectMany(i => i.Areas).ToHashSet();
        return new([.. SkillAreas.All.Where(a => used.Contains(a.Id)).Select(a => new PracticeTopic(a.Id, a.Name, a.Names))], items);
    }

    /// <summary>
    /// A ticket is listed by its category and by skills that are safe to show before it is solved. A task or project says
    /// what to do, so all its own skills count.
    /// </summary>
    private static PracticeItem Work(ExerciseDefinition d, string state, Func<string, string, string> open)
    {
        // The skills of a kind of fault are broad, so they place a ticket only when its category does not.
        var byCategory = SkillAreas.Of([d.Category]);
        var areas = d.Project || d.WritingOptional ? SkillAreas.Of([d.Category, .. d.Skills])
            : byCategory.Length > 0 ? byCategory : SkillAreas.Of(Families.Skills(d));
        var page = d.Project ? "projects" : "problems";
        return new(d.Id, d.Project || d.WritingOptional ? "build" : "fix", d.Project ? "project" : d.WritingOptional ? "task" : "ticket", d.Title,
            areas.Length > 0 ? areas : ["servers"], d.Difficulty, state, open(d.Id, $"/{page}?start={Uri.EscapeDataString(d.Id)}"), d.Os, Needs.Of(d), d.Ticket);
    }

    // Jobs name themselves after the part of the app they are in.
    private static string KindOf(PlaceJob job) =>
        job.Id == "noc-shift" ? "shift"
        : job.Id.StartsWith("noc-", StringComparison.Ordinal) || job.Id == "cloud-repair"
            || job.Id.StartsWith("security-", StringComparison.Ordinal) ? "fix"
        : job.Id.StartsWith("network-", StringComparison.Ordinal) || job.Id.StartsWith("winserver-", StringComparison.Ordinal)
            || job.Id.StartsWith("networks-", StringComparison.Ordinal) || job.Id.StartsWith("cloud-", StringComparison.Ordinal) ? "build"
        : "shift";

    public static void MapPractice(this IEndpointRouteBuilder api)
    {
        api.MapGet("/practice",
            (Store store, ExerciseLibrary library, TuningService tuning, Logs.LogService logs, AttemptService attempts, RealLabs real, string? system) =>
                View(store, library, tuning, logs, attempts.Key is not null, real).Of(system));
        // For an address that was typed or saved: the lists hold only the work of the chosen system.
        api.MapGet("/practice/system", (string id, ExerciseLibrary library) =>
            new ItsSystem(library.Find(id)?.Os ?? QuestionBank.All.FirstOrDefault(q => q.Id == id)?.Os));
    }
}
