using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Tests;

public class JudgmentTests
{
    [Fact]
    public void Every_decision_has_a_reason_and_four_different_answers()
    {
        var calls = new ExerciseLibrary().BuiltIn.Concat(new ExerciseLibrary().Projects).SelectMany(e => e.Judgment).ToArray();
        Assert.NotEmpty(calls);
        Assert.All(calls, c =>
        {
            Assert.Equal(4, c.Others.Append(c.Best).Distinct().Count());
            Assert.False(string.IsNullOrWhiteSpace(c.Question));
            Assert.False(string.IsNullOrWhiteSpace(c.Why));
        });
    }
}
