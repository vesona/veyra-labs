using System.Text.Json;
using VeyraLabs.Api;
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

    /// <summary>A mock exam as it is saved once handed in, with these tasks done and the rest not.</summary>
    private static AttemptRecord HandedIn(ExerciseDefinition exam, string id, Func<ExamTask, bool> done, DateTimeOffset at)
    {
        var right = exam.Exam!.Tasks.Where(done).SelectMany(t => t.Checks).ToHashSet();
        CheckOutcome[] checks = [.. exam.Checks.Select(c => new CheckOutcome(c.Id, c.Label, c.Collateral || right.Contains(c.Id), c.Collateral))];
        var card = Scoring.Score(exam.Difficulty, checks, 0, false, exam: true);
        return new()
        {
            Id = id, ExerciseId = exam.Id, ExerciseVersion = exam.Version, Seed = 0, Status = "completed", StartedAt = at, EndedAt = at,
            Resolved = card.Resolved, Score = card.Score, Xp = card.Xp,
            ResultJson = JsonSerializer.Serialize(new Debrief(card, "", [], exam.Skills), AppJson.Default.Debrief),
        };
    }

    [Fact]
    public void A_mock_exam_task_counts_for_its_own_skills_even_when_others_were_missed()
    {
        var exam = _library.All.First(e => e.Id == "rhcsa-exam-1");
        bool Accounts(ExamTask task) => Scoring.SkillsOf(task).Contains("users-groups");
        var mine = exam.Exam!.Tasks.Where(Accounts).ToArray();
        var first = HandedIn(exam, "a", Accounts, Now);
        Assert.False(first.Resolved);

        SkillState Skill(Dashboard board, string id) => board.RhcsaSkills.Single(s => s.Skill == id);
        var board = Board([first], [], []);
        Assert.Equal(mine.Length, Skill(board, "users-groups").ExamTasksPassed);
        // The bar above it is for the work that is practiced one by one.
        Assert.Equal((0, 0), (Skill(board, "users-groups").Solved, Skill(board, "users-groups").Alone));
        var others = mine.SelectMany(Scoring.SkillsOf).ToHashSet();
        Assert.All(board.RhcsaSkills.Where(s => !others.Contains(s.Skill)), s => Assert.Equal((0, 0.0), (s.ExamTasksPassed, s.Proficiency)));
        Assert.Contains(board.RhcsaSkills, s => s is { Skill: "lvm", ExamTasks: > 0, ExamTasksPassed: 0 });

        // Sitting it again and missing them halves what they were worth, as for any other task.
        var again = Board([first, HandedIn(exam, "b", _ => false, Now.AddDays(1))], [], []);
        Assert.InRange(Skill(again, "users-groups").Proficiency, 0.001, Skill(board, "users-groups").Proficiency - 0.001);
    }

    [Fact]
    public void All_of_the_rhcsa_work_is_exactly_100()
    {
        var work = _library.All.Where(e => e.Category == "RHCSA").Select((e, i) => e.Exam is not null ? HandedIn(e, "e" + i, _ => true, Now) : new AttemptRecord
        {
            Id = "e" + i, ExerciseId = e.Id, ExerciseVersion = 1, Seed = 0, Status = "completed", StartedAt = Now, EndedAt = Now, Resolved = true, Score = 100,
        }).ToList();
        var questions = QuestionBank.All.Where(q => q.Rhcsa).Select(Right).ToArray();
        var lessons = LessonLibrary.For("rocky").Where(l => Scoring.AreaOf(l) == Scoring.Rhcsa).Select(l => new LessonRun(l.Id, 4, 4, Now)).ToArray();
        Assert.Equal(100, Area(Board(work, questions, lessons), Scoring.Rhcsa));
    }

    [Fact]
    public void Rocky_is_still_out_of_what_it_was_out_of_before_the_rhcsa()
    {
        var all = QuestionBank.All.Where(q => q.Os == "rocky" && !q.Rhcsa).Count();
        Assert.Equal(75, all);
    }
}
