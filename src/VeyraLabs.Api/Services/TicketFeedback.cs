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
        var questions = exercise.Interview is { } talk ? talk.User.Questions.Concat(talk.Manager.Questions) : [];
        return new(
            wanted.Points.Select(p => new NoteResult(p.Label,
                p.Words.Any(word => note.Contains(word, StringComparison.OrdinalIgnoreCase)), p.Tip)).ToArray(),
            wanted.Example,
            questions.Where(q => q.Key && !heard.Contains(q.Answer)).ToArray());
    }
}
