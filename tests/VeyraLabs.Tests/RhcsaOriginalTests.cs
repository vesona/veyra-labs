using System.Text.RegularExpressions;
using VeyraLabs.Api.Exercises;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>
/// A mock exam says how a learner does with something new, so its tasks must not be ones they have already practised:
/// neither the same words, nor the same result asked for in other words.
/// </summary>
public sealed partial class RhcsaOriginalTests
{
    // Tasks that merely share a subject stay below this. A copy with other names and numbers is far above it.
    private const double TooAlike = 0.5;

    private static readonly ExerciseLibrary Library = new();

    private static readonly ExerciseDefinition[] Practice =
        [.. Library.BuiltIn.Where(e => e.Id.StartsWith("rhcsa-", StringComparison.Ordinal) && e.Exam is null)];

    // Also the ones that show "Coming soon": a copy is easier to replace before anyone has seen it.
    private static readonly ExerciseDefinition[] MockExams =
        [.. Library.BuiltIn.Where(e => e.Id.StartsWith("rhcsa-", StringComparison.Ordinal) && e.Exam is not null)];

    public static TheoryData<string> Exams() => [.. MockExams.Select(e => e.Id)];

    [Theory]
    [MemberData(nameof(Exams))]
    public void No_exam_task_is_worded_like_another_task(string id)
    {
        var others = Practice.Select(p => (p.Id, Words: Words(p.Ticket)))
            .Concat(MockExams.Where(e => e.Id != id).SelectMany(e => e.Exam!.Tasks.Select(t => (Id: $"{e.Id} {t.Id}", Words: Words(t.Text))))).ToArray();
        var copies = Library.Find(id)!.Exam!.Tasks
            .Select(task => (task.Id, Near: others.Select(o => (o.Id, Share: Alike(Words(task.Text), o.Words))).MaxBy(o => o.Share)))
            .Where(t => t.Near.Share >= TooAlike).Select(t => $"{t.Id} is {t.Near.Share:P0} like {t.Near.Id}").ToArray();
        Assert.True(copies.Length == 0, string.Join(", ", copies));
    }

    /// <summary>When one practice task already asks for everything an exam task is graded by, the exam task is that task again.</summary>
    [Theory]
    [MemberData(nameof(Exams))]
    public void No_exam_task_asks_for_what_one_practice_task_asks_for(string id)
    {
        var definition = Library.Find(id)!;
        var repeats = new HashSet<string>();
        for (var seed = 0; seed < 6; seed++)
        {
            var exam = ExerciseLibrary.Instantiate(definition, seed);
            var checks = exam.Checks.ToDictionary(c => c.Id);
            foreach (var task in exam.Exam!.Tasks)
                foreach (var practice in Practice)
                    if (task.Checks.All(c => practice.Checks.Any(p => Asks(p, practice, checks[c])))) repeats.Add($"{task.Id} repeats {practice.Id}");
        }
        Assert.True(repeats.Count == 0, string.Join(", ", repeats));
    }

    [Fact]
    public void A_copy_with_other_names_is_noticed()
    {
        var practice = Practice.First(p => p.Id == "rhcsa-storage-lvm");
        Assert.True(Alike(Words(practice.Ticket.Replace("{", "{other", StringComparison.Ordinal)), Words(practice.Ticket)) > 0.95);
    }

    // Whether a practice task, with any of its values, has this very check.
    private static bool Asks(CheckSpec practice, ExerciseDefinition task, CheckSpec exam)
    {
        if (practice.Type != exam.Type || practice.Args.Count != exam.Args.Count) return false;
        return practice.Args.All(arg => exam.Args.TryGetValue(arg.Key, out var value) && Regex.IsMatch(value, @"\A" + Name().Replace(Regex.Escape(arg.Value).Replace("}", "\\}", StringComparison.Ordinal),
            m => $"(?:{string.Join('|', Values(task, m.Groups[1].Value).Select(Regex.Escape))})") + @"\z"));
    }

    private static IEnumerable<string> Values(ExerciseDefinition task, string name)
    {
        foreach (var (names, options) in task.Variables)
            if (Array.IndexOf(names.Split('|'), name) is >= 0 and var at) return options.Select(o => names.Contains('|') ? o.Split('|')[at] : o);
        return ["{" + name + "}"];
    }

    private static string[] Words(string text) => [.. Word().Matches(Value().Replace(text, "#").ToLowerInvariant()).Select(m => m.Value)];

    // How much of two texts is the same words in the same order: the longest run they share, then the same on either side of it.
    private static double Alike(string[] one, string[] other) => 2.0 * Shared(one, other) / (one.Length + other.Length);

    private static int Shared(ReadOnlySpan<string> one, ReadOnlySpan<string> other)
    {
        var (from, at, length) = (0, 0, 0);
        for (var i = 0; i < one.Length; i++)
            for (var j = 0; j < other.Length; j++)
            {
                var run = 0;
                while (i + run < one.Length && j + run < other.Length && one[i + run] == other[j + run]) run++;
                if (run > length) (from, at, length) = (i, j, run);
            }
        return length == 0 ? 0 : length + Shared(one[..from], other[..at]) + Shared(one[(from + length)..], other[(at + length)..]);
    }

    [GeneratedRegex(@"[a-z0-9_./#-]+")]
    private static partial Regex Word();

    [GeneratedRegex(@"\{\w+\}")]
    private static partial Regex Value();

    [GeneratedRegex(@"\\\{(\w+)\\\}")]
    private static partial Regex Name();
}
