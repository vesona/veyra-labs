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

    // A learner who missed a task is pointed at what to read, and only at lessons of an earlier or the same day.
    [Fact]
    public void Every_task_of_the_plan_names_lessons_already_met()
    {
        var library = new ExerciseLibrary();
        var met = new HashSet<string>();
        var listed = LessonLibrary.For("rocky").SelectMany(l => l.Practice.Select(id => (Task: id, Lesson: l.Id))).ToLookup(p => p.Task, p => p.Lesson);
        foreach (var day in RhcsaStudy.Plan.Days)
        {
            met.UnionWith(day.Lessons ?? []);
            foreach (var id in day.Tasks ?? [])
            {
                var lessons = listed[id].Concat(library.Find(id)!.Lessons).ToArray();
                Assert.True(lessons.Length > 0, $"{id} names no lesson");
                Assert.True(lessons.All(met.Contains), $"{id} names a lesson that comes later: {string.Join(", ", lessons.Except(met))}");
            }
        }
    }
}
