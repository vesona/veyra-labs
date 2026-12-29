using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class AreaScoreTests
{
    private readonly ExerciseLibrary _library = new() { Chosen = () => "rocky" };
    private static readonly DateTimeOffset Now = DateTimeOffset.UtcNow;

    private static QuestionAnswer Right(Question q) => new(q.Id, q.Skill, q.Difficulty, true, Now, q.Prompt, q.Answer, q.Answer, "Built in", false);

    private Dashboard Board(List<AttemptRecord> attempts, QuestionAnswer[] answers, LessonRun[] lessons) =>
        Scoring.Dashboard(attempts, _library, Now, answers, lessons);

    private static double Area(Dashboard board, string id) => board.Areas.Single(a => a.Id == id).Score;

    [Fact]
    public void Rhcsa_work_counts_in_its_own_score_and_leaves_Rocky_as_it_was()
    {
        var rocky = QuestionBank.All.Where(q => q.Os == "rocky" && !q.Rhcsa).Take(20).Select(Right).ToArray();
        var before = Board([], rocky, []);
        Assert.Equal(0, Area(before, Scoring.Rhcsa));
        Assert.True(Area(before, "rocky") > 0);

        var exam = QuestionBank.All.Where(q => q.Rhcsa).Take(40).Select(Right).ToArray();
        var lesson = LessonLibrary.For("rocky").First(l => Scoring.AreaOf(l) == Scoring.Rhcsa);
        var after = Board([], [.. rocky, .. exam], [new(lesson.Id, 4, 4, Now)]);
        Assert.True(Area(after, Scoring.Rhcsa) > 0);
        Assert.Equal(Area(before, "rocky"), Area(after, "rocky"));
        Assert.Equal(before.Overall, after.Overall);
        Assert.Equal(before.Skills, after.Skills);
        Assert.NotEmpty(after.RhcsaSkills);
    }

    [Fact]
    public void A_solved_rhcsa_task_raises_the_level_and_only_the_rhcsa_score()
    {
        var task = _library.All.First(e => e.Category == "RHCSA" && e.Exam is null);
        AttemptRecord solved = new()
        {
            Id = "a", ExerciseId = task.Id, ExerciseVersion = 1, Seed = 0, Status = "completed", StartedAt = Now, EndedAt = Now,
            Resolved = true, Score = 100, Xp = 150,
        };
        var board = Board([solved], [], []);
        Assert.True(Area(board, Scoring.Rhcsa) > 0);
        Assert.Equal(0, Area(board, "rocky"));
        Assert.Equal(2, board.Level);
    }

    [Fact]
    public void Rocky_is_still_out_of_what_it_was_out_of_before_the_rhcsa()
    {
        var all = QuestionBank.All.Where(q => q.Os == "rocky" && !q.Rhcsa).Count();
        Assert.Equal(75, all);
    }
}
