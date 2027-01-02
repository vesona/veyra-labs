using System.Collections.Concurrent;
using System.Text.Json;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Labs;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.Services;

public sealed record ExerciseSummary(string Id, string Title, string Category, int Difficulty, int EstimatedMinutes, string Ticket,
    string[] Prerequisites, int Attempts, bool Solved, int? BestScore, bool Custom, string[] Tools, string[] Skills, bool Simulated)
{
    /// <summary>It never asks for writing, whatever the setting says, so starting it offers no choice.</summary>
    public bool WritingOptional { get; init; }
    /// <summary>Whether a real VM can run it. Scripting tasks and changes to how a server starts cannot.</summary>
    public bool OnVm { get; init; }
    /// <summary>It is about the whole machine, so on a VM it gets no container of its own.</summary>
    public bool WholeVm { get; init; }
    public bool ComingSoon { get; init; }
    /// <summary>"vm", "ai" or nothing. See <see cref="Exercises.Needs"/>.</summary>
    public string? Needs { get; init; }
    /// <summary>The newest attempt still open, so a list can lead back to it.</summary>
    public string? OpenAttemptId { get; init; }
    /// <summary>Narrower words it can be searched by. See <see cref="Families.Keywords"/>.</summary>
    public string[] Keywords { get; init; } = [];
}

public sealed record HintView(int Level, string Text, DateTimeOffset RequestedAt);

/// <summary>Shown only after submission, because objectives and checks would give the cause away.</summary>
public sealed record Debrief(ScoreCard Card, string RootCause, string[] LearningObjectives, string[] Skills,
    QuestionResult[]? Questions = null)
{
    public string[] Takeaways { get; init; } = [];
    public string[] Lessons { get; init; } = [];
    public Approach[] Approaches { get; init; } = [];
    public Pitfall[] Pitfalls { get; init; } = [];
    public Judgment[] Judgment { get; init; } = [];
    public CauseResult? Cause { get; init; }
    /// <summary>Stored while the cause question waits for its answer, and never sent to a page.</summary>
    public HeldCause? Held { get; init; }
    /// <summary>Set on what a page receives while that question waits.</summary>
    public bool Asking { get; init; }
    public TicketFeedback? Note { get; init; }
    public LayerReview? Layers { get; init; }
    /// <summary>The commands that changed a simulated server, with what each caused.</summary>
    public JobStep[] Steps { get; init; } = [];
    /// <summary>How many other commands were run, which changed nothing.</summary>
    public int Looked { get; init; }
    /// <summary>The commands the problem is tested with: one way that works.</summary>
    public string[] Solution { get; init; } = [];
}

/// <summary>What a project asks for. Requirements are the checks, so they are known from the start.</summary>
/// <param name="Script">The learner writes a script, so there is an editor beside the terminal.</param>
public sealed record ProjectBrief(string[] Deliverables, string[] Constraints, string[] Requirements, string? Script, bool Desktop);

public sealed record ProjectSummary(string Id, string Title, string Category, int Difficulty, int EstimatedMinutes, string Brief,
    string[] Prerequisites, int Requirements, string[] Skills, int Attempts, bool Completed, int? BestScore, string? OpenAttemptId, bool Custom, bool WholeVm, bool OnThisComputer)
{
    /// <summary>"vm", "ai" or nothing. See <see cref="Exercises.Needs"/>.</summary>
    public string? Needs { get; init; }
    /// <summary>Whether a real VM can run it.</summary>
    public bool OnVm { get; init; }
    /// <summary>What runs its script on this computer: "PowerShell" or "Python".</summary>
    public string? Program { get; init; }
    /// <summary>Narrower words it can be searched by. See <see cref="Families.Keywords"/>.</summary>
    public string[] Keywords { get; init; } = [];
}

public sealed record AttemptView(string Id, string ExerciseId, string Title, int Difficulty, string Ticket, int Seed,
    string Environment, string? LabId, string Status, DateTimeOffset StartedAt, DateTimeOffset? EndedAt, string Hypothesis,
    string Explanation, HintView[] Hints, int HintCount, bool EnvironmentAvailable, bool NeedsRestore, Debrief? Debrief, Review? Review, TutorMessage[] Tutor, string Failure, DateTimeOffset? SavedAt,
    AttemptEvent[] Events, SkillChange[] SkillChanges, bool Boxed, bool Investigation = false)
{
    public ProjectBrief? Project { get; init; }
    /// <summary>The operating system its problem belongs to. Nothing for an investigation or a shift, which are under Operations.</summary>
    public string? Os { get; init; }
    /// <summary>The write-up is a note on the ticket.</summary>
    public bool TicketNote { get; init; }
    public bool WritingOptional { get; init; }
    /// <summary>A job to do with nothing to diagnose, so the page does not ask what was wrong.</summary>
    public bool Job { get; init; }
    /// <summary>The system this problem's skills count under, when it is not the one chosen.</summary>
    public string? CountedUnder { get; init; }
    /// <summary>Set for a timed mock exam: its clock and tasks.</summary>
    public ExamView? Exam { get; init; }
    /// <summary>Open on a simulated server where nothing the learner did has changed anything yet. Only set when one attempt is asked for.</summary>
    public bool Untouched { get; init; }
    /// <summary>The learner chose to do this try with no hints, walkthrough or AI.</summary>
    public bool WithoutHelp { get; init; }
    /// <summary>Set while it is a problem of the running mixed test.</summary>
    public TestPlace? Test { get; init; }
    /// <summary>Time its page was out of sight, left out of its clock.</summary>
    public int AwaySeconds { get; init; }
    /// <summary>It has no clock.</summary>
    public bool Untimed { get; init; }
}

/// <summary>Whether a simulated server does what its ticket asks right now. No labels, which would give the cause away.</summary>
public sealed record ServerHealth(string Status, bool Healthy, string Ticket = "", bool Off = false, string[]? Broke = null);
public sealed record PowerRequest(bool On);
/// <summary>Off takes the help away for a try; false gives it back.</summary>
public sealed record HelpChoice(bool Off);
public sealed record ScreenText(string Command, string Output);

/// <summary>The lifecycle of one exercise attempt: prepare, investigate, hint, submit, restore.</summary>
public sealed partial class AttemptService(Store store, ExerciseLibrary library, VmwareLabs vmware, CaseStore? cases = null)
{
    public const int MinimumHypothesis = 20;
    public const int MinimumExplanation = 20;

    private readonly ConcurrentDictionary<string, SimulatedLab> _simulated = new();
    // One state change at a time: preparation and restore must never overlap on a VM.
    // One change at a time: one queue for work on real VMs, which can take minutes, and one for simulated servers, so
    // that they never wait for it.
    private readonly SemaphoreSlim _gate = new(1, 1), _simulatedGate = new(1, 1);
    /// <summary>Held while an investigation or a SOC shift is written, and while one is stopped.</summary>
    public SemaphoreSlim Records { get; } = new(1, 1);
    private SemaphoreSlim Gate(string? labId) => labId is null ? _simulatedGate : _gate;
    private SemaphoreSlim GateOf(string attemptId) => Gate(store.FindAttempt(attemptId)?.LabId);

    /// <summary>Simulated machines live in memory, so their open attempts cannot survive a restart.</summary>
    public void CloseOrphans()
    {
        // Writing once for every finished attempt made a long history slow to start.
        var saved = store.SimIds();
        foreach (var attempt in store.Attempts())
        {
            // A simulated problem with a saved machine carries on; finished machines are dropped.
            // Investigations are files on disk, so they survive a restart.
            if (InvestigationKind.Find(attempt.ExerciseId) is not null) continue;
            if (attempt.LabId is null && attempt.Status == "active" && saved.Contains(attempt.Id))
            {
                // One with a damaged server stays too, and says so when it is opened.
                try { BringUpToDate(attempt); }
                catch (LabException) { }
                continue;
            }
            if (attempt.LabId is null && saved.Contains(attempt.Id)) store.DeleteSim(attempt.Id);

            if (attempt.LabId is null && attempt.Status is "active" or "preparing")
                {
                store.SaveAttempt(attempt with { Status = "abandoned", EndedAt = DateTimeOffset.UtcNow });
                store.AddEvent(attempt.Id, "Closed", "Veyra Labs restarted and this simulated server could not be kept.");
            }
            else if (attempt.Status == "preparing")
                store.SaveAttempt(attempt with { Status = "failed", EndedAt = DateTimeOffset.UtcNow,
                    NeedsRestore = attempt.Box.Length == 0,
                    Failure = attempt.Box.Length == 0 ? "Veyra Labs closed while it was setting up the problem. Restore the VM before using it."
                        : "Veyra Labs closed while it was setting up the problem. The VM itself was not changed." });
        }
        // After the finished ones are gone, so that none of them is packed for nothing.
        store.PackEarlierSims();
    }

    // Projects that grew in a later version and ask for files that an attempt started before it does not have. Their
    // new setup steps only add files, so they can be run on the learner's server without undoing any of the work.
    private static readonly (string Exercise, int Version, string Operation)[] Grown =
    [
        ("project-team-folder", 2, "install_team_files"),
        ("project-offboard-leaver", 2, "install_leaver_leftovers"),
    ];

    // Tasks that call something on the server by another name since a later version. The command renames it on a server
    // already in use, or the ticket and the checks would ask for a name that is not there.
    private static readonly (string Exercise, int Version, string Command)[] Renamed =
    [
        ("rhcsa-files-first-edit", 2, "sudo sed -i 's/^colour/color/' /srv/practice/*.conf"),
    ];

    private void BringUpToDate(AttemptRecord attempt)
    {
        bool Before(string exercise, int version) => attempt.ExerciseId == exercise && attempt.ExerciseVersion < version;
        string[] added = [.. Grown.Where(g => Before(g.Exercise, g.Version)).Select(g => g.Operation)];
        string[] renames = [.. Renamed.Where(r => Before(r.Exercise, r.Version)).Select(r => r.Command)];
        if (added.Length + renames.Length == 0) return;
        if (library.Find(attempt.ExerciseId) is not { } definition || Simulated(attempt.Id) is not { } sim) return;

        foreach (var step in ExerciseLibrary.Instantiate(definition, attempt.Seed).Operations)
            if (added.Contains(step.Op)) sim.Machine.Apply(step);
        foreach (var command in renames) new SimCommands(sim.Machine) { Interactive = false }.Run(command);
        store.SaveSim(attempt.Id, sim.Machine.Export());
        store.SetExerciseVersion(attempt.Id, definition.Version);
        store.AddEvent(attempt.Id, "Updated", added.Length > 0
            ? "This project grew in the new version. What it now asks for is on the server."
            : "A name on the server was changed to match the ticket of the new version.");
    }

    /// <summary>Drops the simulated machines of attempts whose stored data is being deleted.</summary>
    public void Forget(IEnumerable<string> ids)
    {
        foreach (var id in ids) _simulated.TryRemove(id, out _);
    }

    /// <summary>The problems of the chosen system, or of the one a place always works on.</summary>
    public ExerciseSummary[] Exercises(string? system = null)
    {
        var every = store.Attempts();
        var attempts = every.Where(a => a.Status == "completed").ToLookup(a => a.ExerciseId);
        var open = every.Where(a => a.Status is "active" or "paused").ToLookup(a => a.ExerciseId);
        // The ticket is previewed with the first variable values; each attempt gets its own.
        return (system is null ? library.All.Concat(library.ComingSoon) : library.On(system)).Select(d => ExerciseLibrary.Instantiate(d, 0)).Select(d => new ExerciseSummary(d.Id, d.Title, d.Category,
            d.Difficulty, d.EstimatedMinutes, d.Ticket, d.Prerequisites, attempts[d.Id].Count(), attempts[d.Id].Any(a => a.Resolved),
            attempts[d.Id].Max(a => a.Score), library.IsCustom(d.Id), Families.Tools(d), Families.Skills(d), d.Simulated) { OnVm = RunsOnVm(d), WholeVm = d.WholeVm, WritingOptional = d.WritingOptional, ComingSoon = d.ComingSoon, Needs = Needs.Of(d), Keywords = Families.Keywords(d), OpenAttemptId = open[d.Id].MaxBy(a => a.StartedAt)?.Id }).ToArray();
    }

    // Some set-up steps exist only on the simulated server, and so does the script editor.
    private static bool RunsOnVm(ExerciseDefinition d) => d.Script is null && !d.Operations.Any(o => OperationCatalog.SimulatedOnly(o.Op));

    public ProjectSummary[] Projects()
    {
        var attempts = store.Attempts().ToLookup(a => a.ExerciseId);
        // A task that runs on this computer is not offered while that is switched off.
        return library.Projects.Where(d => Key is not null || d.Script?.OnThisComputer() != true).Select(d => ExerciseLibrary.Instantiate(d, 0)).Select(d =>
        {
            var done = attempts[d.Id].Where(a => a.Status == "completed").ToArray();
            return new ProjectSummary(d.Id, d.Title, d.Category, d.Difficulty, d.EstimatedMinutes, d.Ticket, d.Prerequisites,
                d.Checks.Length, d.Skills, done.Length, done.Any(a => a.Resolved), done.Max(a => a.Score),
                attempts[d.Id].LastOrDefault(a => a.Status == "active")?.Id, library.IsCustom(d.Id), d.WholeVm,
                d.Script?.OnThisComputer() == true) { OnVm = RunsOnVm(d), Needs = Needs.Of(d), Keywords = Families.Keywords(d), Program = d.Script is { } script && script.OnThisComputer() ? ScriptProgram.Of(script).Name : null };
        }).ToArray();
    }

    /// <summary>Runs a project's checks without submitting, so the learner can see what is left to build.</summary>
    public async Task<CheckOutcome[]> CheckProgressAsync(string id, string? code = null)
    {
        var gate = GateOf(id);
        await gate.WaitAsync();
        try
        {
            var attempt = Active(id);
            var exercise = ExerciseLibrary.Instantiate(Exercise(attempt), attempt.Seed);
            if (!exercise.Project) throw new LabException("A problem is checked when you submit it.", 409);
            RequirePower(attempt);
            RequireAllowed(id, exercise, code);
            if (exercise.Script is not null) RequireSeen(id, exercise, (SimulatedLab)Environment(attempt));
            var outcomes = await Recording(id, "Checking the work failed", () => RunChecksAsync(Environment(attempt), exercise, codeGiven: true));
            store.AddEvent(id, "Checked progress", $"{outcomes.Count(c => c.Passed)} of {outcomes.Length} requirements met.");
            // A script is written, not typed at the server, so its runs are its steps.
            if (exercise.Script is not null) store.AddStep(id, JobSteps.Run(store.Steps(id), outcomes));
            return outcomes;
        }
        finally { gate.Release(); }
    }

    /// <summary>Which of the named checks fail now, for somebody on a ticket who is asked to try again. Nothing is scored.</summary>
    public async Task<HashSet<string>> FailingAsync(string id, string[] checks)
    {
        var gate = GateOf(id);
        await gate.WaitAsync();
        try
        {
            var attempt = Active(id);
            var exercise = ExerciseLibrary.Instantiate(Exercise(attempt), attempt.Seed);
            RequirePower(attempt);
            var asked = exercise with { Checks = exercise.Checks.Where(c => checks.Contains(c.Id)).ToArray() };
            var outcomes = await Recording(id, "Trying it failed", () => RunChecksAsync(Environment(attempt), asked));
            return outcomes.Where(o => !o.Passed).Select(o => o.Id).ToHashSet();
        }
        finally { gate.Release(); }
    }

    /// <summary>
    /// Whether the app ran any of the solution on this attempt's server. Only reading a walkthrough's first step is not that.
    /// </summary>
    public bool Walked(string id) => store.Events(id).Any(e => e.Action == Walkthroughs.Ran);

    /// <summary>Scripting tasks keep no steps, and neither does a real VM, so nothing is said about those.</summary>
    private bool Untouched(AttemptView view) =>
        view is { Status: "active", LabId: null, EnvironmentAvailable: true, Investigation: false } && view.Project?.Script is null
        && store.Steps(view.Id) is { Length: < JobSteps.Most } steps && steps.All(s => s.Changes.Length == 0);

    public AttemptView Get(string id)
    {
        var view = View(Find(id));
        if (view.Debrief is null) return view with { Untouched = Untouched(view) };
        var os = SystemOf(view.ExerciseId);
        return view with
        {
            SkillChanges = Scoring.SkillChanges(store.Attempts(), library, store.QuestionAnswers(), store.LessonRuns(), os).GetValueOrDefault(id) ?? [],
            CountedUnder = os == library.Os ? null : os == Scoring.Rhcsa ? "RHCSA" : OperatingSystems.Get(os).Name,
        };
    }

    // An investigation or a shift counts under every system, so it is read under the chosen one.
    private string SystemOf(string exerciseId) => library.Find(exerciseId) is { } found ? Scoring.AreaOf(found) : library.Os;

    public AttemptView[] History()
    {
        var attempts = store.Attempts();
        var (answers, lessons) = (store.QuestionAnswers(), store.LessonRuns());
        var changes = attempts.Select(a => SystemOf(a.ExerciseId)).Distinct()
            .ToDictionary(os => os, os => Scoring.SkillChanges(attempts, library, answers, lessons, os));
        var rows = AllRows();
        return attempts.AsEnumerable().Reverse().Select(a => View(a, rows) with { SkillChanges = changes[SystemOf(a.ExerciseId)].GetValueOrDefault(a.Id) ?? [] }).ToArray();
    }

    /// <summary>What a view of an attempt reads besides the attempt itself: for one attempt, or loaded once for all of them.</summary>
    private sealed record Rows(Func<string, IEnumerable<HintRecord>> Hints, Func<string, Review?> Review,
        Func<string, TutorMessage[]> Tutor, Func<string, AttemptEvent[]> Events, Func<string, bool> HasSim, Func<IReadOnlyList<LabRecord>> Labs);

    private Rows OneRow() => new(store.Hints, store.FindReview, store.TutorMessages, store.Events, store.HasSim, () => store.Labs());

    private Rows AllRows()
    {
        var (hints, events, tutor, reviews, sims) = (store.AllHints(), store.AllEvents(), store.AllTutorMessages(), store.AllReviews(), store.SimIds());
        var labs = store.Labs().ToArray();
        return new(id => hints[id], id => reviews.GetValueOrDefault(id), id => [.. tutor[id]], id => [.. events[id]], sims.Contains, () => labs);
    }

    public AttemptView SetHypothesis(string id, string text)
    {
        var attempt = Active(id);
        var hypothesis = (text ?? "").Trim();
        if (hypothesis.Length is < MinimumHypothesis or > 4000)
            throw new LabException($"Describe what you suspect and why, in at least {MinimumHypothesis} characters.");
        if (!store.SaveHypothesis(id, hypothesis)) throw Ended();
        store.AddEvent(id, "Wrote a hypothesis", hypothesis);
        return View(Find(id));
    }

    public AttemptView RequestHint(string id)
    {
        var attempt = Active(id);
        RefuseDuringExam();
        RefuseWithoutHelp(attempt);
        if (GuessFirst(attempt)) throw new LabException("Write down your hypothesis before asking for a hint.", 409);
        var ladder = Exercise(attempt).Hints.Length;
        if (attempt.Hints >= ladder) throw new LabException("There are no more hints for this problem.", 409);
        store.SaveHint(new HintRecord(id, attempt.Hints + 1, DateTimeOffset.UtcNow));
        if (!store.CountHints(id)) throw Ended();
        attempt = Find(id);
        store.AddEvent(id, $"Asked for hint {attempt.Hints}", "No points off. The record says it was used.");
        return View(attempt);
    }

    /// <summary>
    /// Whether help waits for a written guess. Not on a first-level problem: a beginner has nothing to guess from yet.
    /// </summary>
    public bool GuessFirst(string id) => GuessFirst(Find(id));

    private bool GuessFirst(AttemptRecord attempt) => attempt.Hypothesis.Length == 0 && !attempt.WritingOptional && !store.WritingOptional() && Exercise(attempt).Difficulty > 1;

    /// <summary>The environment a terminal or check may use. The client supplies only an attempt id, never a host.</summary>
    public ILab Environment(AttemptRecord attempt)
    {
        if (attempt.LabId is null)
            return Simulated(attempt.Id) ?? throw new LabException("This simulated server has ended. Start a new attempt.", 410);
        var lab = FindLab(attempt.LabId);
        return attempt.Box.Length > 0 ? new BoxLab(vmware, lab, attempt.Box) : new VmwareLab(vmware, lab);
    }

    private SimulatedLab? Simulated(string id)
    {
        if (_simulated.TryGetValue(id, out var running)) return running;
        SimState? state;
        try { state = store.FindSim(id); }
        catch (Exception e) when (e is InvalidDataException or JsonException)
        {
            throw new LabException("The saved server of this problem is damaged and can't be opened. Choose Start over to set it up again.", 410);
        }
        if (state is null) return null;
        var sim = new SimulatedLab();
        sim.Machine.Import(state);
        return Track(id, sim);
    }

    private SimulatedLab Track(string id, SimulatedLab sim)
    {
        var tracked = _simulated.GetOrAdd(id, sim);
        tracked.Changed = () => store.SaveSim(id, tracked.Machine.Export(), wait: false);
        tracked.Observe = (did, work) => Record(id, tracked, did, work);
        return tracked;
    }

    /// <summary>Runs one command of the learner's and keeps what it caused, for the review after the job.</summary>
    private void Record(string id, SimulatedLab lab, string did, Action work)
    {
        var attempt = store.FindAttempt(id);
        var definition = attempt is { Status: "active" } ? library.Find(attempt.ExerciseId) : null;
        // A scripting task is checked by running the script, not by reading the server.
        if (definition is null || definition.Script is not null) { work(); return; }
        // The account files are only written when a command starts, so an empty one runs before and after. Otherwise the
        // first command would seem to make them, and a new user would be listed one command late.
        var shell = new SimCommands(lab.Machine) { Interactive = false };
        // Never at the boot menu or in a recovery shell: there the empty command would be read as what the learner typed.
        void Sync() { if (!lab.Machine.Recovering) shell.Run("true"); }
        Sync();
        var before = lab.Machine.Export();
        work();
        Sync();
        var changes = JobSteps.Changes(before, lab.Machine.Export());
        string[] repaired = [], broke = [];
        if (changes.Length > 0)
        {
            var exercise = ExerciseLibrary.Instantiate(definition, attempt!.Seed);
            var earlier = new SimulatedLab(lab.Machine.Clock);
            earlier.Machine.Import(before);
            earlier.Machine.Rename(lab.Machine.Name);
            earlier.Machine.CutOffFrom = lab.Machine.CutOffFrom;
            // A simulated server answers its checks at once.
            (repaired, broke) = JobSteps.Moved(RunChecksAsync(earlier, exercise).GetAwaiter().GetResult(),
                RunChecksAsync(lab, exercise).GetAwaiter().GetResult());
        }
        // An answer to a question comes without words, as it may be a password. What it caused belongs to the command that asked.
        if (did.Length == 0)
        {
            if (changes.Length == 0) return;
            did = store.Steps(id).LastOrDefault()?.Did ?? "Answered a question";
        }
        store.AddStep(id, new(DateTimeOffset.UtcNow, JobSteps.Shorten(did), changes, repaired, broke), wait: false);
    }

    public ILab Terminal(string attemptId)
    {
        var attempt = Find(attemptId);
        RequirePower(attempt);
        return Available(attempt) ? Environment(attempt) : throw new LabException("This attempt has no open environment.", 409);
    }

    private bool Available(AttemptRecord a, Rows? rows = null) => a.LabId is null
        ? a.Status is "active" or "completed" or "walked" && (_simulated.ContainsKey(a.Id) || (rows?.HasSim(a.Id) ?? store.HasSim(a.Id)))
        : a.Status == "active" || (a.Status == "completed" && a.NeedsRestore);

    public AttemptRecord Find(string id) => store.FindAttempt(id) ?? throw new LabException("That attempt is not on this computer.", 404);

    private AttemptRecord Active(string id)
    {
        var attempt = Find(id);
        return attempt.Status == "active" ? attempt : throw Ended();
    }

    private static LabException Ended() => new("This attempt is no longer active.", 409);

    public ExerciseDefinition Exercise(AttemptRecord a) => library.Find(a.ExerciseId)
        ?? throw new LabException("This attempt has no server to work on.", 409);

    private LabRecord FindLab(string id) => store.Labs().FirstOrDefault(l => l.Id == id) ?? throw new LabException("That lab VM is no longer registered.", 404);
}
