using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using Xunit;

namespace VeyraLabs.Tests;

public class RhcsaPlanTests
{
    // A misspelled id would drop off the day's list without a word, so every one has to exist.
    [Fact]
    public void Every_id_in_the_plan_exists()
    {
        var library = new ExerciseLibrary();
        foreach (var day in RhcsaStudy.Plan.Days)
        {
            foreach (var id in day.Lessons ?? []) Assert.NotNull(LessonLibrary.Find(id));
            foreach (var id in day.Tasks ?? []) Assert.True(library.Find(id) is { Category: "RHCSA", Exam: null }, $"No RHCSA task {id}");
            Assert.Subset((day.Tasks ?? []).ToHashSet(), (day.Extra ?? []).ToHashSet());
            if (day.Exam is { } exam) Assert.True(library.Find(exam)?.Exam is not null, $"No mock exam {exam}");
        }
    }
}
