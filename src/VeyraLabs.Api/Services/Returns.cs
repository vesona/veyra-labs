using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;

namespace VeyraLabs.Api.Services;

/// <summary>
/// The solved problems that may be offered again today, the one waiting longest first, and how each solved problem stands.
/// A page offers only one of them, and never says how many there are.
/// </summary>
public sealed record Returns(string[] Due, TaskMark[] Marks);

public sealed partial class AttemptService
{
    /// <summary>A problem longer than this is an evening's work, so it is not asked for again.</summary>
    private const int LongestReturn = 30;
    /// <summary>The soonest a problem is offered again after its last go, however the spacing comes out.</summary>
    private static readonly TimeSpan SoonestReturn = TimeSpan.FromDays(7);

    /// <summary>
    /// Nothing is saved for this: it is worked out from the attempts, so problems solved before there were returns
    /// count like any other. At most one is done in a day.
    /// </summary>
    public Returns Returns(DateTimeOffset now)
    {
        var attempts = store.Attempts().OrderBy(a => a.StartedAt).ToArray();
        var helped = new Helped(store.AttemptsWithEvent(Walkthroughs.Ran), store.AttemptsWithTutor());
        var offered = library.All.ToDictionary(e => e.Id);
        var marks = new List<TaskMark>();
        var due = new List<(string Id, DateTimeOffset Since)>();
        var returning = new HashSet<string>();
        foreach (var goes in attempts.GroupBy(a => a.ExerciseId))
        {
            if (library.Find(goes.Key) is not { } exercise || MarkOf(exercise, [.. goes], helped) is not { } mark) continue;
            marks.Add(new(goes.Key, mark));
            if (!offered.ContainsKey(goes.Key) || !CanReturn(exercise)) continue;
            returning.Add(goes.Key);
            if (goes.Any(Open) || Remembered(exercise, goes, helped) is not { } memory) continue;
            var from = memory.LastSeen + SoonestReturn;
            if (memory.Due > from) from = memory.Due;
            if (from <= now) due.Add((goes.Key, from));
        }
        var done = BroughtBack([.. attempts.Where(a => returning.Contains(a.ExerciseId))], now) > 0;
        return new(done ? [] : [.. due.OrderBy(d => d.Since).Select(d => d.Id)], [.. marks]);
    }

    // Small, and with values of its own to change, so that the next go is not the last one again. The RHCSA tasks
    // come back through their study plan.
    private static bool CanReturn(ExerciseDefinition e) =>
        e is { Category: not "RHCSA", Exam: null, Project: false, ComingSoon: false, EstimatedMinutes: <= LongestReturn }
        && e.Variables.Count > 0;
}
