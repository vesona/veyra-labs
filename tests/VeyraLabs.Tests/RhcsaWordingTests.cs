using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Questions;
using Xunit;

namespace VeyraLabs.Tests;

public class RhcsaWordingTests
{
    // An RHCSA task says what to set up. A mock exam once broke Today, as the app asked what had caused it.
    [Fact]
    public void An_RHCSA_task_asks_for_no_writing_and_no_cause()
    {
        var library = new ExerciseLibrary();
        foreach (var id in new[] { "rhcsa-exam-1", "rhcsa-users-new-colleague" })
        {
            var task = library.Find(id)!;
            Assert.True(task.WritingOptional);
            Assert.Null(QuestionBank.Recall("a", task, new Random(1)));
        }
    }
}
