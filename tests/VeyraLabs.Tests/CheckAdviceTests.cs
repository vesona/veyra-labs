using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public class CheckAdviceTests
{
    [Fact]
    public void EveryFailedCheckOutsideAnExamSaysWhereToLook()
    {
        foreach (var definition in new ExerciseLibrary().All)
        foreach (var check in ExerciseLibrary.Instantiate(definition, 1).Checks)
        {
            if (check.IfNotMet is not null || check.Type.StartsWith("rhcsa_", StringComparison.Ordinal) || check.Type == "script") continue;
            var advice = CheckAdvice.For(check.Type, check.Args);
            Assert.True(advice.Length > 0, $"{definition.Id}: no advice for {check.Type}");
            Assert.DoesNotMatch(@"\{[a-z]+\}", advice);
        }
    }
}
