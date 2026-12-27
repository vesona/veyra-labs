using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Questions;

namespace VeyraLabs.Api.Services;

/// <summary>"What was the cause?", asked before the review gives it away. No choices where there is nothing to ask.</summary>
public sealed record CauseQuestion(string Prompt, string[] Choices);

/// <param name="Chosen">What the learner picked, or nothing when they said they were not sure.</param>
public sealed record CauseResult(string Chosen, string Answer, bool Right);

// Marked here by comparing the choice, so no model is needed and wording cannot count against anyone.
public sealed partial class AttemptService
{
    public CauseQuestion CauseQuestionFor(string id)
    {
        var attempt = Active(id);
        var exercise = ExerciseLibrary.Instantiate(Exercise(attempt), attempt.Seed);
        if (CauseOf(attempt, exercise) is not { } question) return new("", []);
        // Seeded, so that asking again shows the same list in the same order.
        var order = new Random(attempt.Seed);
        return new(question.Prompt.Contains("one of the causes") ? "Which of these was one of the causes?" : "Which of these was the cause?",
            [.. question.Wrong.Append(question.Answer).OrderBy(_ => order.Next())]);
    }

    /// <summary>A project or a plain job has nothing broken, and work the app played is only practice.</summary>
    private Question? CauseOf(AttemptRecord attempt, ExerciseDefinition exercise) =>
        exercise.Project || exercise.WritingOptional || Walked(attempt.Id) ? null : QuestionBank.Recall(attempt.Id, exercise, new Random(attempt.Seed));

    /// <summary>Nothing was sent means the question was not asked, as from a place that has no room for it.</summary>
    private CauseResult? Named(AttemptRecord attempt, ExerciseDefinition exercise, string? chosen)
    {
        if (chosen is null || CauseOf(attempt, exercise) is not { } question) return null;
        if (chosen.Length > 0 && chosen != question.Answer && !question.Wrong.Contains(chosen))
            throw new LabException("Choose one of the causes on the list.");
        return new(chosen, question.Answer, chosen == question.Answer);
    }
}
