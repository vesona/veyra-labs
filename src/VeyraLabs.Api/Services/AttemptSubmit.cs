using System.Collections.Concurrent;
using System.Text.Json;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Labs;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.Services;

// Ending an attempt: check, score and abandon.
public sealed partial class AttemptService
{
    public async Task<AttemptView> SubmitAsync(string id, string explanation, string? code = null, bool askCause = false)
    {
        var text = (explanation ?? "").Trim();
        if (text.Length > 8000 || (text.Length < MinimumExplanation && !Walked(id) && !Find(id).WritingOptional && !store.WritingOptional()))
            throw new LabException($"Explain the cause and your fix in at least {MinimumExplanation} characters.");
        if (PlaceInTest(id) is not null) throw new LabException("This one is checked when you hand in the mixed test.", 409);
        var gate = GateOf(id);
        await gate.WaitAsync();
        try
        {
            var attempt = Active(id);
            var exercise = ExerciseLibrary.Instantiate(Exercise(attempt), attempt.Seed);
            RequirePower(attempt);
            RequireAllowed(id, exercise, code);
            if (exercise.Script is not null) RequireSeen(id, exercise, (SimulatedLab)Environment(attempt));
            // Another server being down is never graded.
            if (attempt.LabId is null && Environment(attempt) is SimulatedLab own) own.Machine.CutOffFrom = null;
            var outcomes = await Recording(id, "Checking the work failed", () => RunChecksAsync(Environment(attempt), exercise, codeGiven: true));
            if (attempt.LabId is null && exercise.Script is null)
                outcomes = await LabChecks.MarkMetAtStartAsync(OperatingSystems.Get(exercise.Os).Catalog, exercise, outcomes);
            // After a restart the work shown before it still counts for the score, never for whether the server works now.
            string[] kept = Consequences.ServerOf(exercise.Id) is { } rackName && Rack(rackName, id) is { Returned: true } returned
                ? returned.Kept : [];
            var before = outcomes.Select(o => o with { Passed = o.Passed || kept.Contains(o.Id) }).ToArray();
            outcomes = [.. outcomes.Zip(before, (now, then) => now.Collateral ? then : now)];
            // A hint or hypothesis can be saved while the VM is busy, so the row is read again before it is written.
            attempt = Find(id);
            var solvedBefore = store.Attempts().Any(a => a.ExerciseId == attempt.ExerciseId && a.Resolved);
            ScoreCard Card(int causeCost) =>
                Scoring.KeepShownWork(Scoring.Score(exercise.Difficulty, outcomes, attempt.Hints, solvedBefore, exercise.Project, causeCost, exercise.Exam is not null),
                    Scoring.Score(exercise.Difficulty, before, attempt.Hints, solvedBefore, exercise.Project, causeCost, exercise.Exam is not null));
            // Asked only by a page that has room for it. Until it is answered, it counts as "not sure".
            var held = askCause && CauseOf(attempt, exercise) is not null ? new HeldCause(Card(0), Card(Scoring.CausePenalty)) : null;
            var card = Card(held is null ? 0 : Scoring.UnsurePenalty);
            // Work the app played is practice: the machine is still checked, but nothing is earned or lost.
            var walked = Walked(id);
            if (walked) card = card with { Xp = 0 };
            var debrief = DebriefFor(id, exercise, card, text, walked) with { Held = held };
            store.SaveAttempt(attempt = attempt with
            {
                Status = walked ? "walked" : "completed", EndedAt = DateTimeOffset.UtcNow, Explanation = text,
                Score = walked ? null : card.Score, Resolved = !walked && card.Resolved, Xp = card.Xp, NeedsRestore = attempt.LabId is not null && attempt.Box.Length == 0,
                ResultJson = JsonSerializer.Serialize(debrief, AppJson.Default.Debrief),
            });
            store.DeleteSteps(id);
            var goals = card.Checks.Where(c => c.Earns).ToArray();
            store.AddEvent(id, "Submitted for checking", $"{goals.Count(c => c.Passed)} of {goals.Length} conditions met. " +
                (walked ? "Walked through, so it counts as practice." : $"Score {card.Score}, {card.Xp} XP."));
            if (attempt.Box.Length > 0) await DiscardBoxAsync(attempt);
            await ForgetSaveAsync(attempt);
            // Closed with the cause still there: what only looked fixed comes back.
            if (!card.Resolved && !walked)
            {
                await ReadRackAsync(attempt);
                await ReturnAsync(attempt);
            }
            return Get(id);
        }
        finally { gate.Release(); }
    }

    /// <summary>
    /// A problem that is over has no use for its saved copy, which only takes room. One that cannot be removed now stays
    /// listed with the VM, where it can be removed later.
    /// </summary>
    private async Task<AttemptRecord> ForgetSaveAsync(AttemptRecord attempt)
    {
        if (attempt.LabId is null || attempt.SaveName.Length == 0) return attempt;
        try { await vmware.DeleteSaveAsync(FindLab(attempt.LabId), attempt.SaveName, confirmed: true, CancellationToken.None); }
        catch (LabException e)
        {
            store.AddEvent(attempt.Id, "Saved copy kept", $"It could not be removed: {e.Message}", failed: true);
            return attempt;
        }
        var over = Find(attempt.Id) with { SaveName = "", SavedAt = null };
        store.SaveAttempt(over);
        store.AddEvent(attempt.Id, "Removed the saved copy", "The problem is over, so its snapshot was removed.");
        return over;
    }

    /// <summary>Everything that would have given the answer away until now.</summary>
    private Debrief DebriefFor(string id, ExerciseDefinition exercise, ScoreCard card, string writeUp, bool walked)
    {
        var steps = store.Steps(id);
        return new Debrief(card, exercise.RootCause, exercise.LearningObjectives, exercise.Skills)
        {
            Takeaways = exercise.Takeaways,
            Lessons = exercise.Lessons,
            Judgment = exercise.Judgment,
            Approaches = exercise.Approaches,
            Pitfalls = exercise.Pitfalls,
            // A script has no list of commands to show.
            // An exam's solution is shown task by task.
            Solution = exercise.Script is null && exercise.Exam is null ? exercise.Solution : [],
            // A walkthrough's note would only repeat what the app just did.
            Note = walked ? null : TicketNotes.Of(exercise, writeUp, People.Heard(store.Events(id))),
            Layers = walked || !exercise.Layers ? null : NetworkLayers.Of(steps),
            Steps = [.. steps.Where(s => s.Changes.Length > 0)],
            Looked = steps.Count(s => s.Changes.Length == 0),
        };
    }

    public async Task<AttemptView> AbandonAsync(string id)
    {
        var gate = GateOf(id);
        await gate.WaitAsync();
        await Records.WaitAsync();
        try
        {
            var attempt = Find(id);
            if (attempt.Status is not ("active" or "paused")) throw new LabException("This attempt is no longer active.", 409);
            _simulated.TryRemove(id, out _);
            cases?.Delete(id);
            store.DeleteSim(id);
            store.DeleteSteps(id);
            if (Consequences.ServerOf(attempt.ExerciseId) is { } left && store.FindRack(left)?.Attempt == id) store.DeleteRack(left);
            // A paused problem is not on the VM, so there is nothing to restore for it.
            store.SaveAttempt(attempt = attempt with { Status = "abandoned", EndedAt = DateTimeOffset.UtcNow, NeedsRestore = attempt.LabId is not null && attempt.Box.Length == 0 && attempt.Status == "active" });
            store.AddEvent(id, "Gave up", "The attempt ended. It does not change your skills or XP.");
            if (attempt.Box.Length > 0) await DiscardBoxAsync(attempt);
            attempt = await ForgetSaveAsync(attempt);
            return View(attempt);
        }
        finally
        {
            Records.Release();
            gate.Release();
        }
    }
}
