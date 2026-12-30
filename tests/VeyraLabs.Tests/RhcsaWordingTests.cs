using System.Text.RegularExpressions;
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

    // An account that has already expired cannot log in, so a date that has passed makes its task unsolvable.
    [Fact]
    public void Dates_in_RHCSA_tasks_lie_years_ahead()
    {
        var folder = Path.Combine(AppContext.BaseDirectory, "../../../../..", "src", "VeyraLabs.Api", "Exercises", "Content");
        var near = Directory.GetFiles(folder, "rhcsa-*.exercise.json")
            .SelectMany(file => Regex.Matches(File.ReadAllText(file), @"\b202[6-9]-\d\d-\d\d\b").Select(date => $"{Path.GetFileName(file)}: {date.Value}"));
        Assert.Empty(near);
    }
}
