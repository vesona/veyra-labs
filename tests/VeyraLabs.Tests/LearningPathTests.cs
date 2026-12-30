using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public class LearningPathTests
{
    private static AttemptRecord Attempt(string exerciseId, bool resolved) => new()
    {
        Id = Guid.NewGuid().ToString("n"), ExerciseId = exerciseId, ExerciseVersion = 1, Seed = 1, Status = "completed",
        StartedAt = DateTimeOffset.UtcNow, EndedAt = DateTimeOffset.UtcNow, Resolved = resolved,
    };

    private static LessonRun Passed(string lesson) => new(lesson, 4, 4, DateTimeOffset.UtcNow);

    [Theory]
    [InlineData("linux")]
    [InlineData("windows")]
    public void A_beginner_is_walked_through_every_lesson_and_problem_of_a_system(string os)
    {
        var library = new ExerciseLibrary { Chosen = () => os };
        List<AttemptRecord> attempts = [];
        List<LessonRun> runs = [];

        Assert.Equal("lesson", LearningPath.Next(attempts, library, runs)!.Step.Kind);

        // Following the advice every time must reach the end, and never offer something already done.
        var seen = new HashSet<(string, string)>();
        while (LearningPath.Next(attempts, library, runs) is { } next)
        {
            Assert.True(seen.Add((next.Step.Kind, next.Step.Id)), $"{next.Step.Id} was offered twice");
            Assert.NotEmpty(next.Step.Why);
            if (next.Step.Kind == "lesson") runs.Add(Passed(next.Step.Id));
            else attempts.Add(Attempt(next.Step.Id, resolved: true));
        }

        Assert.All(LessonLibrary.ListedFor(os), l => Assert.Contains(("lesson", l.Id), seen));
        Assert.All(library.All, e => Assert.Contains(("problem", e.Id), seen));
    }

    [Fact]
    public void On_Rocky_Linux_the_study_plan_is_followed_to_its_end_in_order()
    {
        var library = new ExerciseLibrary { Chosen = () => "rocky" };
        List<AttemptRecord> attempts = [];
        List<LessonRun> runs = [];
        List<string> offered = [];
        var plan = RhcsaStudy.Plan.Days;
        var wanted = plan.SelectMany(d => (d.Lessons ?? []).Concat(library.Find(d.Exam ?? "") is { ComingSoon: false } ? [d.Exam!] : []).Concat(d.Tasks ?? [])).Distinct().ToArray();

        while (offered.Count < wanted.Length)
        {
            var step = LearningPath.Next(attempts, library, runs)!.Step;
            Assert.StartsWith("Next in your study plan, day ", step.Why);
            offered.Add(step.Id);
            if (step.Kind == "lesson") runs.Add(Passed(step.Id));
            else attempts.Add(Attempt(step.Id, resolved: step.Kind == "problem"));
        }

        Assert.Equal(wanted, offered);
    }

    [Fact]
    public void What_is_coming_soon_is_never_suggested_or_counted()
    {
        var library = new ExerciseLibrary { Chosen = () => "rocky" };
        const string id = "rhcsa-exam-1";
        library.AddCustom(library.Find(id)! with { ComingSoon = true });
        Assert.Contains(library.ComingSoon, e => e.Id == id);
        Assert.Null(library.Offered(id));

        // With all the rest solved, the longest thing left would be the exam.
        List<AttemptRecord> solved = [.. library.All.Concat(library.Projects).Select(e => Attempt(e.Id, resolved: true))];
        Assert.Null(LearningPath.ForTime(solved, library, [], due: 0).Long);
        var board = Scoring.Dashboard(solved, library, DateTimeOffset.UtcNow, [], []);
        Assert.NotEqual(id, board.Next?.ExerciseId);
        Assert.Equal(library.All.Count, board.Totals.Problems);
        Assert.DoesNotContain(library.Offering, e => e.Id == id);
    }

    [Fact]
    public void A_failed_problem_comes_back_behind_its_unread_lesson()
    {
        var library = new ExerciseLibrary();
        var lesson = LessonLibrary.For("linux").First(l => l.Practice.Any(id => library.Find(id) is { Project: false }));
        var problem = lesson.Practice.First(id => library.Find(id) is { Project: false });

        var unread = LearningPath.Next([Attempt(problem, resolved: false)], library, [])!;
        Assert.Equal("lesson", unread.Step.Kind);
        Assert.Equal(problem, unread.Instead!.Id);

        var passed = LessonLibrary.For("linux").Where(l => l.Practice.Contains(problem)).Select(l => Passed(l.Id));
        Assert.Equal(problem, LearningPath.Next([Attempt(problem, resolved: false)], library, passed)!.Step.Id);
    }

    [Fact]
    public void Every_listed_problem_says_which_skills_it_uses()
    {
        var library = new ExerciseLibrary();
        Assert.All(library.All, e => Assert.NotEmpty(Families.Skills(e)));
        Assert.All(new ExerciseLibrary { Chosen = () => "windows" }.All, e => Assert.NotEmpty(Families.Skills(e)));
    }
}
