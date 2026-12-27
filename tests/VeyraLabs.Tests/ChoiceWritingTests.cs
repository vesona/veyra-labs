using System.Text.RegularExpressions;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;

namespace VeyraLabs.Tests;

/// <summary>
/// Picking a choice should take knowing the material. These count how often simple habits, such as going by length,
/// land on the right one across all the written questions. The app shuffles the order, so position is not counted.
/// If one fails, make wrong choices in the newest content as full and believable as the right one.
/// </summary>
public sealed partial class ChoiceWritingTests
{
    private sealed record Item(string Answer, string[] Wrong);

    private static readonly Item[] Bank = [.. QuestionBank.All.Select(q => new Item(q.Answer, q.Wrong))];
    private static readonly Item[] Checks = [.. LessonLibrary.All.SelectMany(l => l.Checks).Select(c => new Item(c.Answer, c.Wrong))];

    // "What was the cause?" for every problem, as it is asked.
    private static readonly Item[] Causes =
        [.. new ExerciseLibrary().All.Where(e => e is { Project: false, WritingOptional: false }).Select(e => QuestionBank.Recall("any", e, new Random(1)))
            .Where(q => q is not null).Select(q => new Item(q!.Answer, q.Wrong))];

    private static Item[] Set(string set) => set switch { "bank" => Bank, "lessons" => Checks, _ => Causes };

    [GeneratedRegex(@"\b(all|every|always|never|only|nothing|any|no|cannot)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Sweeping();

    [Theory]
    [InlineData("bank")]
    [InlineData("lessons")]
    [InlineData("causes")]
    public void No_habit_beats_knowing(string set)
    {
        var items = Set(set);
        // One in four is chance. The room above it is for ordinary variation.
        const double Limit = 0.36;
        var habits = new (string Name, Func<string, int> Score)[]
        {
            ("longest", c => c.Length),
            ("shortest", c => -c.Length),
            ("fewest sweeping words", c => -Sweeping().Count(c)),
            ("has a comma or 'and'", c => (c.Contains(',') ? 1 : 0) + (c.Contains(" and ") ? 1 : 0)),
        };
        Assert.All(habits, habit =>
        {
            var share = items.Average(item =>
            {
                string[] choices = [item.Answer, .. item.Wrong];
                var best = choices.Max(habit.Score);
                var tied = choices.Count(c => habit.Score(c) == best);
                return habit.Score(item.Answer) == best ? 1.0 / tied : 0;
            });
            Assert.True(share <= Limit, $"{set}, {habit.Name}: {share:P0} right without knowing");
        });
    }

    [Theory]
    [InlineData("bank")]
    [InlineData("lessons")]
    [InlineData("causes")]
    public void The_answer_has_no_usual_length(string set)
    {
        var items = Set(set);
        // Sorted by length, the answer should turn up about as often in each of the four places.
        var places = new double[4];
        foreach (var item in items)
        {
            var shorter = item.Wrong.Count(w => w.Length < item.Answer.Length);
            var equal = item.Wrong.Count(w => w.Length == item.Answer.Length);
            for (var place = shorter; place <= shorter + equal; place++) places[place] += 1.0 / (equal + 1);
        }
        Assert.All(places, count => Assert.InRange(count / items.Length, 0.16, 0.37));
    }
}
