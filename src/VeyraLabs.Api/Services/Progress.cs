using System.Text.Json;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;

namespace VeyraLabs.Api.Services;


public sealed record SkillState(string Skill, double Proficiency, int Attempts, int Resolved, int Hints, DateTimeOffset? LastPracticed,
    int Questions = 0, int QuestionsRight = 0, int Solved = 0, int Work = 0, int Known = 0, int Bank = 0, double Ceiling = 0,
    int Read = 0, int Lessons = 0)
{
    /// <summary>How many of the solved ones were solved without a hint at least once.</summary>
    public int Alone { get; init; }
    /// <summary>How many were only ever solved with hints. Jobs in the places are in neither: their hints are not kept.</summary>
    public int WithHints { get; init; }
    /// <summary>Tasks of mock exams, told apart from the rest of the work: there are many, and nobody practices them one by one.</summary>
    public int ExamTasks { get; init; }
    public int ExamTasksPassed { get; init; }
}
/// <summary>How much there is to do in all.</summary>
public sealed record ContentTotals(int Problems, int Projects, int Investigations, int Questions, int Points, int Lessons);
/// <summary>How much of one area is done, from 0 to 100: a system, or the RHCSA exam practice.</summary>
public sealed record AreaScore(string Id, string Name, double Score);
public sealed record SkillChange(string Skill, double Before, double After);
public sealed record Achievement(string Id, string Title, string Description, bool Earned);
public sealed record Recommendation(string ExerciseId, string Title, string Reason);
public sealed record Dashboard(int Xp, int Level, int XpIntoLevel, int XpForLevel, int Resolved, int Completed, int StreakDays,
    int MinutesPracticed, SkillState[] Skills, Achievement[] Achievements, Recommendation? Next, ContentTotals Totals, double Overall, NextStep? Path = null)
{
    /// <summary>Days with anything practiced, however far apart.</summary>
    public int DaysPracticed { get; init; }
    public TimeChoices? Time { get; init; }
    /// <summary>One score for each area with content. Level and XP are what adds them all up.</summary>
    public AreaScore[] Areas { get; init; } = [];
    public SkillState[] RhcsaSkills { get; init; } = [];
}

/// <summary>Every number the learner sees comes from these rules, so it can be explained and tested.</summary>
public static partial class Scoring
{
    public const int FullShift = 4;

    /// <summary>
    /// The RHCSA exam practice has a score of its own. It runs on Rocky Linux, and counting it there would have lowered
    /// that score for everyone who had one before it arrived.
    /// </summary>
    public const string Rhcsa = "rhcsa";

    public static string AreaOf(ExerciseDefinition exercise) => exercise.Category == "RHCSA" ? Rhcsa : exercise.Os;
    public static string AreaOf(Lesson lesson) => IsRhcsaLesson(lesson.Id) ? Rhcsa : lesson.Os;
    public static string AreaOf(Question question) => question.Rhcsa ? Rhcsa : question.Os;
    private static bool IsRhcsaLesson(string id) => id.StartsWith("rhcsa-", StringComparison.Ordinal);
    private static readonly HashSet<string> RhcsaQuestions = QuestionBank.All.Where(q => q.Rhcsa).Select(q => q.Id).ToHashSet();

    /// <summary>
    /// What share of a shift's points and XP a shift of this size is worth. The attempt's version is 100 plus its number
    /// of companies; shifts from before they could be sized have version 1 and count in full.
    /// </summary>
    public static double ShiftShare(int version) => version < 100 ? 1 : Math.Min(1.0, (version - 100) / (double)FullShift);

    /// <summary>
    /// Every score is out of everything there is to do in the app, so 100 is all of it. A skill holds what you have done
    /// that practises it, and can only climb as far as its share of the content (its ceiling). Problems,
    /// projects and investigations are worth <see cref="PointsPerLevel"/> points per difficulty level, a lesson
    /// <see cref="LessonPoints"/> and a question one point. Deleted items, and questions a model or your own work produced that have no hand-written original, are
    /// left out of both sides.
    /// </summary>
    public static SkillState[] Skills(IEnumerable<AttemptRecord> attempts, ExerciseLibrary library, IEnumerable<QuestionAnswer>? answers = null,
        IEnumerable<LessonRun>? lessons = null, string? area = null) => Replay(attempts, library, answers, lessons, area).Skills;

    public const int PointsPerLevel = 5;
    /// <summary>For passing a lesson's check first time. Passing it on a later go is worth half.</summary>
    public const int LessonPoints = 2;

    private sealed record Item(string[] Skills, double Points, bool ExamTask = false);

    /// <summary>The skills an exam task counts for: those of the lessons that teach it.</summary>
    public static string[] SkillsOf(ExamTask task) =>
        [.. task.Lessons.Select(LessonLibrary.Find).OfType<Lesson>().Select(l => l.Skill).Distinct()];

    // A mock exam is not one item. Each of its tasks is, and its points are split evenly over them.
    private static string ExamItem(string exam, ExamTask task) => $"{exam}/{task.Id}";

    /// <summary>Everything of one area that counts toward a skill, keyed by exercise id or bank question id.</summary>
    private static Dictionary<string, Item> Content(ExerciseLibrary library, string area)
    {
        var items = new Dictionary<string, Item>();
        var os = area == Rhcsa ? OperatingSystems.Rocky : area;
        foreach (var e in library.Offering.Where(e => AreaOf(e) == area))
        {
            double points = e.Difficulty * PointsPerLevel;
            if (e.Exam is not { } exam) items[e.Id] = new(e.Skills, points);
            else foreach (var task in exam.Tasks) items[ExamItem(e.Id, task)] = new(SkillsOf(task), points / exam.Tasks.Length, ExamTask: true);
        }
        foreach (var q in QuestionBank.All.Where(q => AreaOf(q) == area)) items[q.Id] = new([q.Skill], 1);
        foreach (var l in LessonLibrary.For(os).Where(l => AreaOf(l) == area)) items["lesson." + l.Id] = new([l.Skill], LessonPoints);
        // Investigations, shifts and jobs in the places belong to the systems.
        if (area == Rhcsa) return items;
        foreach (var k in InvestigationKind.All.Append(InvestigationKind.Shift)) items[k.ExerciseId] = new(k.Skills, k.Difficulty * PointsPerLevel);
        foreach (var j in PlaceJobs.All.Where(j => j.Os is null || j.Os == os))
            items[PlaceJobs.Prefix + j.Id] = new(j.Skills, j.Difficulty * PointsPerLevel);
        // The networking drills are Linux output. Permissions and umask work the same on Rocky Linux.
        foreach (var d in Drills.Drills.All)
            if (os == OperatingSystems.Linux || (os == OperatingSystems.Rocky && d.Skill == "linux-permissions"))
                items["drill." + d.Id] = new([d.Skill], 1);
        return items;
    }

    public static ContentTotals Totals(ExerciseLibrary library)
    {
        var os = library.Os; // read once: it comes from the database
        return new(library.All.Count, library.Projects.Count, InvestigationKind.All.Length, QuestionBank.All.Count(q => q.Os == os),
            (int)Math.Round(Content(library, os).Values.Sum(i => i.Points)
                + (os == OperatingSystems.Rocky ? Content(library, Rhcsa).Values.Sum(i => i.Points) : 0)), LessonLibrary.For(os).Length);
    }

    /// <summary>
    /// Points as a score out of 100, rounded down, so 100 is only ever everything. Two decimals, because one easy problem
    /// solved with every hint can be less than a tenth of a point.
    /// </summary>
    private static double OutOf(double points, double total) => Math.Floor(10000 * points / total + 1e-9) / 100;

    /// <summary>The score across all skills, each item counted once.</summary>
    public static double Overall(IEnumerable<AttemptRecord> attempts, ExerciseLibrary library, IEnumerable<QuestionAnswer>? answers = null,
        IEnumerable<LessonRun>? lessons = null) => Replay(attempts, library, answers, lessons).Overall;

    /// <summary>An answer without the marks around its commands, so that adding them to a question loses nobody's progress.</summary>
    private static string Unmarked(string answer) => answer.Replace("`", "");

    // A model's rewording of a bank question keeps its skill and answer, so it earns what the original would, once.
    private static readonly Dictionary<(string, string), string> Originals = ByAnswer();

    // Today's wording first, then the earlier ones that saved answers may still carry.
    private static Dictionary<(string, string), string> ByAnswer()
    {
        var skills = QuestionBank.All.DistinctBy(q => q.Id).ToDictionary(q => q.Id, q => q.Skill);
        return QuestionBank.All.Select(q => (q.Skill, Answer: Unmarked(q.Answer), q.Id))
            .Concat(FormerAnswers.All.Where(f => skills.ContainsKey(f.Id)).Select(f => (Skill: skills[f.Id], Answer: Unmarked(f.Answer), f.Id)))
            .SelectMany(q => SkillNames.AskedUnder.GetValueOrDefault(q.Skill, []).Prepend(q.Skill).Select((skill, late) => (Skill: skill, q.Answer, q.Id, Late: late)))
            .OrderBy(q => q.Late) // a question's own topic goes before one it was asked under once
            .DistinctBy(q => (q.Skill, q.Answer)).ToDictionary(q => (q.Skill, q.Answer), q => q.Id);
    }

    /// <summary>
    /// What each submitted attempt did to the skill estimates, keyed by attempt id. A problem only counts among its own
    /// system's content, so name that system for a problem of another one than is chosen.
    /// </summary>
    public static Dictionary<string, SkillChange[]> SkillChanges(IEnumerable<AttemptRecord> attempts, ExerciseLibrary library,
        IEnumerable<QuestionAnswer>? answers = null, IEnumerable<LessonRun>? lessons = null, string? os = null) => Replay(attempts, library, answers, lessons, os).Changes;

    private static (SkillState[] Skills, Dictionary<string, SkillChange[]> Changes, double Overall) Replay(IEnumerable<AttemptRecord> attempts, ExerciseLibrary library,
        IEnumerable<QuestionAnswer>? answers, IEnumerable<LessonRun>? lessons, string? os = null)
    {
        var area = os ?? library.Os;
        var rhcsa = area == Rhcsa;
        var content = Content(library, area);
        var everything = content.Values.Sum(i => i.Points);
        var earned = new Dictionary<string, double>(); // by item, so nothing counts twice
        var changes = new Dictionary<string, SkillChange[]>();
        var values = new Dictionary<string, (int Attempts, int Resolved, int Hints, DateTimeOffset? Last)>();
        // Each skill's points are kept as a running total: adding them up for every attempt grew with the history twice over.
        var points = new Dictionary<string, double>();
        double Score(string skill) => OutOf(points.GetValueOrDefault(skill), everything);
        void Count(string id, double change)
        {
            foreach (var skill in content[id].Skills.Distinct()) points[skill] = points.GetValueOrDefault(skill) + change;
        }
        void Earn(string id, double value)
        {
            Count(id, value - earned.GetValueOrDefault(id));
            earned[id] = value;
        }
        void Lose(string id)
        {
            if (earned.Remove(id, out var had)) Count(id, -had);
        }

        // Questions and problems are replayed in the order they happened.
        var asked = new Queue<QuestionAnswer>((answers ?? []).OrderBy(a => a.At));
        var tally = new Dictionary<string, (int Asked, int Right)>();
        var checks = new Queue<LessonRun>((lessons ?? []).OrderBy(r => r.At));
        var tried = new HashSet<string>();
        var alone = new HashSet<string>(); // solved at least once without a hint
        var hinted = new HashSet<string>();
        void Checked(DateTimeOffset until)
        {
            while (checks.TryPeek(out var run) && run.At <= until)
            {
                checks.Dequeue();
                if (IsRhcsaLesson(run.LessonId) != rhcsa) continue;
                // A solved place job is kept with the lesson results.
                var job = run.LessonId.StartsWith(PlaceJobs.Prefix, StringComparison.Ordinal);
                var id = job ? PlaceJobs.Counts(run.LessonId[PlaceJobs.Prefix.Length..]) : "lesson." + run.LessonId;
                if (id is null || !content.TryGetValue(id, out var lesson)) continue;
                // Only the first go can earn everything, as the check shows its answers afterwards.
                var first = tried.Add(id);
                var passed = run.Passed;
                if (PlaceJobs.IsScored(id))
                {
                    // As for a SOC shift: the best score stands, and a failed go halves it until it is passed again.
                    passed = run.Right >= PlaceJobs.PassMark;
                    var had = earned.GetValueOrDefault(id);
                    if (passed) Earn(id, Math.Max(had, lesson.Points * run.Right / 100.0));
                    else if (had > 0) Earn(id, had / 2);
                }
                else if (passed) Earn(id, Math.Max(earned.GetValueOrDefault(id), first ? lesson.Points : lesson.Points / 2.0));
                foreach (var skill in lesson.Skills)
                {
                    var v = values.GetValueOrDefault(skill);
                    v.Last = v.Last > run.At ? v.Last : run.At;
                    if (job) (v.Attempts, v.Resolved) = (v.Attempts + 1, v.Resolved + (passed ? 1 : 0));
                    values[skill] = v;
                }
            }
        }
        void Answered(DateTimeOffset until)
        {
            while (asked.TryPeek(out var answer) && answer.At <= until)
            {
                asked.Dequeue();
                if (RhcsaQuestions.Contains(Originals.GetValueOrDefault((answer.Skill, Unmarked(answer.Answer))) ?? answer.QuestionId) != rhcsa
                    && RhcsaQuestions.Contains(answer.QuestionId) != rhcsa) continue;
                var skill = answer.Skill;
                // Another system's question is in the history but not in the score of the one being shown.
                if (answer.Source == "drill")
                {
                    var parts = answer.QuestionId.Split('.');
                    var drillId = parts.Length >= 2 ? parts[0] + "." + parts[1] : "";
                    if (content.ContainsKey(drillId))
                    {
                        if (!answer.Correct) Lose(drillId);
                        else Earn(drillId, Math.Max(earned.GetValueOrDefault(drillId), answer.Hinted ? 0.5 : 1));
                    }
                }
                // A question that counts in its own right earns under its own id, even if another has the same answer.
                else if ((content.ContainsKey(answer.QuestionId) ? answer.QuestionId : Originals.GetValueOrDefault((answer.Skill, Unmarked(answer.Answer)))) is { } id
                    && content.TryGetValue(id, out var question))
                {
                    skill = question.Skills[0]; // a rewording may have been saved under the topic its question had then
                    // The latest answer counts: getting it wrong takes the point back. With a hint it is worth half.
                    if (!answer.Correct) Lose(id);
                    else Earn(id, Math.Max(earned.GetValueOrDefault(id), answer.Hinted ? 0.5 : 1));
                }
                var v = values.GetValueOrDefault(skill);
                v.Last = v.Last > answer.At ? v.Last : answer.At;
                values[skill] = v;
                var t = tally.GetValueOrDefault(skill);
                tally[skill] = (t.Asked + 1, t.Right + (answer.Correct ? 1 : 0));
            }
        }
        foreach (var attempt in attempts.Where(a => a.Status == "completed").OrderBy(a => a.EndedAt))
        {
            Answered(attempt.EndedAt ?? DateTimeOffset.MinValue);
            Checked(attempt.EndedAt ?? DateTimeOffset.MinValue);
            if ((library.Find(attempt.ExerciseId) is { } done && AreaOf(done) == Rhcsa) != rhcsa) continue;
            // Server problems and investigations feed the same skills.
            var skills = InvestigationKind.Find(attempt.ExerciseId)?.Skills ?? library.Find(attempt.ExerciseId)?.Skills ?? [];
            var before = skills.Select(Score).ToArray();
            foreach (var (id, solved, share) in Graded(attempt, library.Find(attempt.ExerciseId)?.Exam))
            {
                if (!content.TryGetValue(id, out var item)) continue;
                var had = earned.GetValueOrDefault(id);
                // The best score stands; failing it later halves what it is worth until it is solved again.
                if (solved && !item.ExamTask) (attempt.Hints == 0 ? alone : hinted).Add(id);
                if (solved) Earn(id, Math.Max(had, item.Points * share));
                else if (had > 0) Earn(id, had / 2);
            }
            var changed = new List<SkillChange>();
            foreach (var (skill, was) in skills.Zip(before))
            {
                var v = values.GetValueOrDefault(skill);
                changed.Add(new(skill, was, Score(skill)));
                values[skill] = (v.Attempts + 1, v.Resolved + (attempt.Resolved ? 1 : 0), v.Hints + attempt.Hints, attempt.EndedAt);
            }
            changes[attempt.Id] = [.. changed];
        }
        Answered(DateTimeOffset.MaxValue);
        Checked(DateTimeOffset.MaxValue);

        return (values.Where(v => content.Values.Any(i => i.Skills.Contains(v.Key))).Select(v =>
            {
                var mine = content.Where(i => i.Value.Skills.Contains(v.Key)).Select(i => i.Key).ToArray();
                bool IsQuestion(string id) => id.StartsWith("bank.", StringComparison.Ordinal) || id.StartsWith("drill.", StringComparison.Ordinal);
                var questions = mine.Count(IsQuestion);
                var known = mine.Count(id => IsQuestion(id) && earned.ContainsKey(id));
                var read = mine.Count(id => id.StartsWith("lesson.", StringComparison.Ordinal));
                var passed = mine.Count(id => id.StartsWith("lesson.", StringComparison.Ordinal) && earned.ContainsKey(id));
                var examTasks = mine.Count(id => content[id].ExamTask);
                var examPassed = mine.Count(id => content[id].ExamTask && earned.ContainsKey(id));
                var solved = mine.Count(earned.ContainsKey) - known - passed - examPassed;
                return new SkillState(v.Key, Score(v.Key), v.Value.Attempts, v.Value.Resolved, v.Value.Hints, v.Value.Last,
                    tally.GetValueOrDefault(v.Key).Asked, tally.GetValueOrDefault(v.Key).Right,
                    solved, mine.Length - questions - read - examTasks, known, questions, OutOf(mine.Sum(id => content[id].Points), everything),
                    passed, read)
                    {
                        Alone = mine.Count(alone.Contains),
                        WithHints = mine.Count(id => hinted.Contains(id) && !alone.Contains(id)),
                        ExamTasks = examTasks,
                        ExamTasksPassed = examPassed,
                    };
            })
            .OrderByDescending(s => s.Proficiency).ThenBy(s => s.Skill).ToArray(), changes, OutOf(earned.Values.Sum(), everything));
    }

    /// <summary>
    /// What an attempt was graded on: the exercise itself, or each task of a mock exam. Share is how much of the item's
    /// points a solved one earns. A task that passed counts even if the exam as a whole did not.
    /// </summary>
    internal static IEnumerable<(string Id, bool Solved, double Share)> Graded(AttemptRecord attempt, ExamSpec? exam)
    {
        if (exam is null)
        {
            var size = attempt.ExerciseId == InvestigationKind.Shift.ExerciseId ? ShiftShare(attempt.ExerciseVersion) : 1;
            return [(attempt.ExerciseId, attempt.Resolved, attempt.Resolved ? size * Counted(attempt) / 100.0 : 0)];
        }
        var checks = attempt.ResultJson.Length == 0 ? null
            : JsonSerializer.Deserialize(attempt.ResultJson, AppJson.Default.Debrief)?.Card.Checks;
        return exam.Tasks.Select(task => (ExamItem(attempt.ExerciseId, task), checks is null ? attempt.Resolved : task.Passed(checks), 1.0));
    }

    // The score as skill counts it: less what the hints did.
    private static int Counted(AttemptRecord attempt)
    {
        var score = attempt.Score ?? 0;
        if (attempt.Hints == 0 || attempt.ResultJson.Length == 0) return score;
        return score - (JsonSerializer.Deserialize(attempt.ResultJson, AppJson.Default.Debrief)?.Card.HintsNotCounted ?? 0);
    }

    public static Dashboard Dashboard(List<AttemptRecord> attempts, ExerciseLibrary library, DateTimeOffset now,
        IEnumerable<QuestionAnswer>? answers = null, IEnumerable<LessonRun>? lessons = null, int due = 0, PlanDay[]? plan = null,
        IReadOnlySet<string>? marked = null)
    {
        var completed = attempts.Where(a => a.Status == "completed").ToList();
        var resolved = completed.Where(a => a.Resolved).ToList();
        var xp = completed.Sum(a => a.Xp);
        // Level n starts at 100 * (n-1)^2 XP.
        var level = (int)Math.Sqrt(xp / 100.0) + 1;
        var floor = 100 * (level - 1) * (level - 1);

        var days = completed.Select(a => a.EndedAt!.Value.ToLocalTime().Date).ToHashSet();
        var day = now.ToLocalTime().Date;
        if (!days.Contains(day)) day = day.AddDays(-1);
        var streak = 0;
        while (days.Contains(day)) { streak++; day = day.AddDays(-1); }

        // Time on an attempt is capped so an exercise left open overnight does not count as study.
        var minutes = (int)attempts.Where(a => a.EndedAt is not null && a.Status != "failed").Sum(a => Math.Min(120, a.Worked().TotalMinutes));

        var solvedIds = resolved.Select(a => a.ExerciseId).ToHashSet();
        bool IsProject(AttemptRecord a) => library.Find(a.ExerciseId)?.Project == true;
        Achievement[] achievements =
        [
            new("first-fix", "First fix", "Resolve your first problem.", resolved.Count > 0),
            new("independent", "On your own", "Resolve a problem without any hints.", resolved.Any(a => a.Hints == 0)),
            new("clean", "Clean hands", "Score 100: fixed, nothing else broken, no hints.", resolved.Any(a => a.Score == 100 && a.Hints == 0)),
            new("comeback", "Comeback", "Resolve a problem you failed earlier.",
                resolved.Any(r => completed.Any(f => !f.Resolved && f.ExerciseId == r.ExerciseId && f.EndedAt < r.EndedAt))),
            new("builder", "Builder", "Complete a project.", resolved.Any(IsProject)),
            new("breadth", "Breadth", "Resolve two different problems.", solvedIds.Count >= 2),
        ];

        var failed = completed.LastOrDefault(a => !a.Resolved && !solvedIds.Contains(a.ExerciseId));
        Recommendation? next = null;
        if (failed is not null && library.Offered(failed.ExerciseId) is { Project: false } retry)
            next = new(retry.Id, retry.Title, "You have not resolved this one yet. A new attempt gets different details.");
        else if (library.All.FirstOrDefault(e => !solvedIds.Contains(e.Id)) is { } fresh)
            next = new(fresh.Id, fresh.Title, solvedIds.Count == 0 ? "A good place to start." : "You have not tried to solve this one yet.");
        else if (resolved.OrderBy(a => a.EndedAt).FirstOrDefault(a => library.Offered(a.ExerciseId) is { Project: false }) is { } oldest && library.Offered(oldest.ExerciseId) is { } review)
            next = new(review.Id, review.Title, "Everything is solved. This is the one you practiced longest ago.");

        var replay = Replay(attempts, library, answers, lessons);
        var exam = Replay(attempts, library, answers, lessons, Rhcsa);
        var areas = OperatingSystems.Ids.Where(library.HasContent)
            .Select(id => new AreaScore(id, OperatingSystems.Get(id).Name,
                id == library.Os ? replay.Overall : Replay(attempts, library, answers, lessons, id).Overall))
            .ToList();
        if (Content(library, Rhcsa).Count > 0) areas.Add(new(Rhcsa, "RHCSA", exam.Overall));
        return new Dashboard(xp, level, xp - floor, 100 * level * level - floor, solvedIds.Count, completed.Count, streak, minutes,
            replay.Skills, achievements, next, Totals(library),
            replay.Overall, LearningPath.Next(attempts, library, lessons ?? [], plan, marked))
        {
            Areas = [.. areas],
            RhcsaSkills = exam.Skills,
            DaysPracticed = days.Concat((answers ?? []).Select(a => a.At.ToLocalTime().Date))
                .Concat((lessons ?? []).Select(l => l.At.ToLocalTime().Date)).Distinct().Count(),
            Time = LearningPath.ForTime(attempts, library, lessons ?? [], due, plan, marked),
        };
    }
}
