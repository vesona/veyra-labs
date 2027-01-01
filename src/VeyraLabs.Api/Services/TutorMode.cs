using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

/// <summary>
/// How much the AI may help with an attempt right now. Badge is what the page shows, Tier the step of help while a task is
/// open (1 to 3, or 0), and Why the reason when Locked.
/// </summary>
public sealed record AiMode(string Badge, int Tier, bool Locked, string Why);

// The RHCSA rules: the AI is there to learn with, not to lean on. Every place that asks a model about an attempt, or
// gives help with one, comes through here, so a lock holds whatever the page shows.
public sealed partial class AttemptService
{
    public const int CommandsBeforeAi = 2;
    private const string WithoutHelpWhy = "You chose to try this one without help. Untick that under the task to get it back.";
    // The learner's own choice for a try, kept in its log: whichever of the two was written last holds.
    private const string HelpOff = "Chose to try without help", HelpOn = "Turned help back on";

    /// <summary>A practice task of the RHCSA track. Mock exams have their own, stricter rule.</summary>
    public static bool IsRhcsaTask(ExerciseDefinition? exercise) => exercise is { Category: "RHCSA", Exam: null };

    /// <summary>Whether the app has shown this attempt its own solution: the last hint, or a walkthrough.</summary>
    private bool AnswerShown(AttemptRecord a, ExerciseDefinition exercise, Helped? helped = null) =>
        a.Hints >= exercise.Hints.Length || ByWalkthrough(a, helped);

    private bool ByWalkthrough(AttemptRecord a, Helped? helped) => helped is null ? Walked(a.Id) : helped.ByWalkthrough.Contains(a.Id);

    // The attempts that had help, read once for a page about all of them. Without it, each attempt is asked about on its own.
    private sealed record Helped(HashSet<string> ByWalkthrough, HashSet<string> ByTutor);

    // Failed, given up after trying, or answered by the app. Solving it without the answer clears the mark. A missed task
    // comes back in the study plan with all its help. A walkthrough is there to be read, so a go with one is never a miss.
    private bool Missed(AttemptRecord a, ExerciseDefinition exercise, Helped? helped = null) => a.Status switch
    {
        "completed" => !a.Resolved || AnswerShown(a, exercise, helped),
        "abandoned" => !ByWalkthrough(a, helped) && (AnswerShown(a, exercise, helped) || store.Steps(a.Id).Length >= CommandsBeforeAi),
        _ => false,
    };

    // Whether the newest go that counts was missed. A walkthrough does not count, nor does a go given up before trying.
    private bool MissedLast(string exerciseId, IEnumerable<AttemptRecord> goes, Helped? helped = null)
    {
        if (library.Find(exerciseId) is not { } exercise || !IsRhcsaTask(exercise)) return false;
        var last = goes.Where(a => a.Status == "completed" || Missed(a, exercise, helped)).MaxBy(a => a.StartedAt);
        return last is not null && Missed(last, exercise, helped);
    }

    /// <summary>Whether the learner asked to do this try with no hints, walkthrough or AI.</summary>
    private bool ChoseNoHelp(AttemptRecord attempt) =>
        store.Events(attempt.Id).LastOrDefault(e => e.Action is HelpOff or HelpOn)?.Action == HelpOff;

    /// <summary>Takes the help away for this try, or gives it back.</summary>
    public AttemptView SetWithoutHelp(string id, bool on)
    {
        var attempt = Active(id);
        if (!IsRhcsaTask(Exercise(attempt))) throw new LabException("Only an RHCSA task has this choice.", 409);
        if (ChoseNoHelp(attempt) != on)
            store.AddEvent(id, on ? HelpOff : HelpOn, on ? "No hints, walkthrough or AI until it is turned back on." : "Hints, walkthrough and AI are back.");
        return View(attempt);
    }

    // A command or two of their own, or a look at the documentation, before asking.
    private bool HasTried(string id)
    {
        var commands = store.Steps(id).Select(s => s.Did.StartsWith("sudo ", StringComparison.Ordinal) ? s.Did[5..] : s.Did)
            .Where(c => c != "clear").ToArray();
        return commands.Length >= CommandsBeforeAi || commands.Any(c => c.StartsWith("man ", StringComparison.Ordinal)
            || c.StartsWith("info ", StringComparison.Ordinal) || c.Contains("--help", StringComparison.Ordinal)
            || c.Contains("/usr/share/doc", StringComparison.Ordinal));
    }

    private static bool Open(AttemptRecord a) => a.Status is "preparing" or "active" or "paused";

    public AiMode ModeOf(string? attemptId)
    {
        if (ExamRunning()) return new("AI: Locked (Exam Mode)", 0, true, NoHelp);
        if (TestHidesHelp()) return new("AI: Off (mixed test)", 0, true, NoTestHelp);
        if (string.IsNullOrEmpty(attemptId) || store.FindAttempt(attemptId) is not { } attempt
            || library.Find(attempt.ExerciseId) is not { } exercise || !IsRhcsaTask(exercise))
            return new("AI: Concept", 0, false, "");

        // The answer of a finished attempt is also the answer of one that is open again.
        var open = Open(attempt) ? attempt : store.OpenAttempts().FirstOrDefault(a => a.ExerciseId == attempt.ExerciseId);
        if (open is null) return new("AI: Debrief", 0, false, "");
        if (ChoseNoHelp(open)) return new("AI: Off (your choice)", 0, true, WithoutHelpWhy);
        if (!store.PartnerHolds()) return new("AI: Full help", 3, false, "");
        if (open.Id != attempt.Id) return new("AI: Locked (task open again)", 0, true, "This task is open again, so its review waits until you finish it.");
        var shown = AnswerShown(attempt, exercise);
        if (!shown && !HasTried(attempt.Id))
            return new("AI: Locked (try first)", 0, true,
                $"Try it first: run {CommandsBeforeAi} commands in the terminal, or open a man page or --help.");
        var tier = shown ? 3 : attempt.Hints > 0 ? 2 : 1;
        return new($"AI: Hints (Tier {tier} of 3)", tier, false, "");
    }

    /// <summary>Why no model may be asked anything at all: a mock exam is running, or a mixed test without help. Null otherwise.</summary>
    public string? AiClosedBecause() => NoHelpNow();

    /// <summary>Refuses the AI where the rules say so.</summary>
    public void RefuseAi(string? attemptId)
    {
        if (ModeOf(attemptId) is { Locked: true } mode) throw new LabException(mode.Why, 409);
    }

    /// <summary>Hints and walkthroughs stay away too from a try the learner chose to do without help.</summary>
    private void RefuseWithoutHelp(AttemptRecord attempt)
    {
        if (ChoseNoHelp(attempt)) throw new LabException(WithoutHelpWhy, 409);
        if (PlaceInTest(attempt.Id) is { Help: false }) throw new LabException(NoTestHelp, 409);
    }

    public void RefuseWithoutHelp(string id) => RefuseWithoutHelp(Find(id));

    /// <summary>The task behind an attempt, filled with its values, when it is an RHCSA practice task.</summary>
    public ExerciseDefinition? RhcsaTask(string? attemptId) =>
        attemptId is { Length: > 0 } && store.FindAttempt(attemptId) is { } a && library.Find(a.ExerciseId) is { } found && IsRhcsaTask(found)
            ? ExerciseLibrary.Instantiate(found, a.Seed) : null;

    /// <summary>The configuration files the learner changed on the simulated server, as they are now.</summary>
    public string ChangedFiles(string id)
    {
        if (store.FindAttempt(id) is not { LabId: null } attempt || !Available(attempt)) return "";
        var files = ((Veyra.Labs.Simulated.SimulatedLab)Environment(attempt)).Machine.Export().Files;
        return Ai.RhcsaTutor.ChangedFiles(store.Steps(id), path => files.TryGetValue(path, out var file) && !file.IsDirectory ? file.Content : null);
    }

    /// <summary>The newest commands typed at the server, without their output.</summary>
    public string RecentCommands(string id, int most) => string.Join('\n', store.Steps(id).TakeLast(most).Select(s => s.Did));

    /// <summary>The app's own tested answer, which the last hint of an RHCSA task shows: the commands, a note if they need one, and the proof.</summary>
    public static string VerifiedAnswer(ExerciseDefinition filled)
    {
        var proof = filled.Takeaways.LastOrDefault(t => t.StartsWith("Prove it", StringComparison.Ordinal)) ?? "";
        return string.Join("\n\n", new[] { string.Join('\n', filled.Solution), filled.AnswerNote, proof }.Where(part => part.Length > 0));
    }
}
