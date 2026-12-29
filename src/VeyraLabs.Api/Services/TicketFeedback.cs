using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

public sealed record NoteResult(string Label, bool Found, string Tip);
/// <summary><c>Missed</c> holds the questions worth asking that were not asked, with what each would have told.</summary>
public sealed record TicketFeedback(NoteResult[] Points, string Example, ScriptedQuestion[] Missed);

public static class TicketNotes
{
    public static TicketFeedback? Of(ExerciseDefinition exercise, string note, IEnumerable<string> answersHeard)
    {
        if (exercise.TicketNote is not { } wanted) return null;
        var heard = answersHeard.ToHashSet();
        bool Mentions(NotePoint point) => point.Words.Any(word => note.Contains(word, StringComparison.OrdinalIgnoreCase));
        var points = wanted.Points.Select(p => new NoteResult(p.Label, Mentions(p), p.Tip)).ToArray();
        var questions = exercise.Interview?.AllQuestions() ?? [];
        var missed = questions.Where(q => q.Key && !heard.Contains(q.Answer)
            // Asked before the job was done, they said something else. It was still asked.
            && !q.NotYet.Any(n => heard.Contains(n.Answer))).ToArray();
        return new(points, wanted.Example, missed);
    }
}
