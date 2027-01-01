using System.Text.Json;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;

namespace VeyraLabs.Api.Services;

/// <summary>"What was the cause?", asked once the work is checked and closed, before the review gives it away.</summary>
public sealed record CauseQuestion(string Prompt, string[] Choices);

/// <param name="Chosen">What the learner picked, or nothing when they said they were not sure.</param>
public sealed record CauseResult(string Chosen, string Answer, bool Right);

/// <summary>Waiting for the answer. The stored card is the one for "not sure"; these are for the other two.</summary>
public sealed record HeldCause(ScoreCard Right, ScoreCard Wrong);

// Marked here by comparing the choice, so no model is needed and wording cannot count against anyone.
// Nothing about the cause is sent while the work can still be changed, so the choices are no hint.
public sealed partial class AttemptService
{
    public CauseQuestion CauseQuestionFor(string id)
    {
        var (attempt, _, question) = Waiting(id);
        // Seeded, so that asking again shows the same list in the same order.
        var order = new Random(attempt.Seed);
        return new(question.Prompt.Contains("one of the causes") ? "Which of these was one of the causes?" : "Which of these was the cause?",
            [.. question.Wrong.Append(question.Answer).OrderBy(_ => order.Next())]);
    }

    public async Task<AttemptView> NameCauseAsync(string id, string? chosen)
    {
        var gate = GateOf(id);
        await gate.WaitAsync();
        try
        {
            var (attempt, debrief, question) = Waiting(id);
            chosen ??= "";
            if (chosen.Length > 0 && chosen != question.Answer && !question.Wrong.Contains(chosen))
                throw new LabException("Choose one of the causes on the list.");
            var named = new CauseResult(chosen, question.Answer, chosen == question.Answer);
            var card = named.Right ? debrief.Held!.Right : chosen.Length == 0 ? debrief.Card : debrief.Held!.Wrong;
            var marked = debrief with { Card = card, Cause = named, Held = null };
            store.SaveAttempt(attempt with { Score = card.Score, Xp = card.Xp, ResultJson = JsonSerializer.Serialize(marked, AppJson.Default.Debrief) });
            store.AddEvent(id, "Answered what the cause was", $"Score {card.Score}, {card.Xp} XP.");
            return Get(id);
        }
        finally { gate.Release(); }
    }

    private (AttemptRecord, Debrief, Question) Waiting(string id)
    {
        var attempt = Find(id);
        var debrief = attempt.ResultJson.Length == 0 ? null : JsonSerializer.Deserialize(attempt.ResultJson, AppJson.Default.Debrief);
        if (debrief?.Held is null || CauseOf(attempt, ExerciseLibrary.Instantiate(Exercise(attempt), attempt.Seed)) is not { } question)
            throw new LabException("There is no question about the cause to answer here.", 409);
        return (attempt, debrief, question);
    }

    /// <summary>A project or a plain job has nothing broken, and work the app played is only practice.</summary>
    private Question? CauseOf(AttemptRecord attempt, ExerciseDefinition exercise) =>
        exercise.Project || exercise.WritingOptional || Walked(attempt.Id) ? null : QuestionBank.Recall(attempt.Id, exercise, new Random(attempt.Seed));

    /// <summary>What a page receives: while the question waits, the score and the checks and nothing that answers it.</summary>
    private static Debrief? Shown(string resultJson)
    {
        if (resultJson.Length == 0) return null;
        var debrief = JsonSerializer.Deserialize(resultJson, AppJson.Default.Debrief);
        if (debrief is { Skills: { } skills }) debrief = debrief with { Skills = SkillNames.Now(skills) };
        return debrief?.Held is null ? debrief : new Debrief(debrief.Card, "", [], []) { Asking = true };
    }
}
