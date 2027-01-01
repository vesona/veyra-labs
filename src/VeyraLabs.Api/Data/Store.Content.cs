using System.Text.Json;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Data;

// Questions, lessons and the problems a learner made or removed.
public sealed partial class Store
{
    /// <summary>Oldest first.</summary>
    public List<QuestionAnswer> QuestionAnswers() => Query(
        "SELECT question_id, skill, difficulty, correct, at, prompt, chosen, answer, source, hinted FROM question_answers ORDER BY seq",
        r => new QuestionAnswer(QuestionBank.Current(r.GetString(0)), QuestionBank.SkillNow(r.GetString(0), r.GetString(1)), r.GetInt32(2), r.GetBoolean(3), Time(r.GetString(4)),
            r.GetString(5), r.GetString(6), r.GetString(7), r.GetString(8), r.GetBoolean(9)));

    public void AddQuestionAnswer(QuestionAnswer a) => Execute(
        "INSERT INTO question_answers(question_id, skill, difficulty, correct, at, prompt, chosen, answer, source, hinted) VALUES($q,$s,$d,$c,$t,$p,$h,$a,$o,$i)",
        ("$q", a.QuestionId), ("$s", a.Skill), ("$d", a.Difficulty), ("$c", a.Correct), ("$t", Text(a.At)), ("$p", a.Prompt),
        ("$h", a.Chosen), ("$a", a.Answer), ("$o", a.Source), ("$i", a.Hinted));

    /// <summary>Every go at a lesson's check, oldest first.</summary>
    public List<LessonRun> LessonRuns() => Query("SELECT lesson_id, correct, total, at FROM lesson_runs ORDER BY seq",
        r => new LessonRun(r.GetString(0), r.GetInt32(1), r.GetInt32(2), Time(r.GetString(3))));

    public void AddLessonRun(LessonRun run) => Execute("INSERT INTO lesson_runs(lesson_id, correct, total, at) VALUES($l,$r,$n,$t)",
        ("$l", run.LessonId), ("$r", run.Right), ("$n", run.Total), ("$t", Text(run.At)));

    /// <summary>Lessons marked as done by hand.</summary>
    public List<LessonMark> LessonMarks() => Query("SELECT lesson_id, at FROM lesson_marks ORDER BY at",
        r => new LessonMark(r.GetString(0), Time(r.GetString(1))));

    public HashSet<string> MarkedLessons() => LessonMarks().Select(m => m.LessonId).ToHashSet();

    /// <summary>Every lesson that counts as done: its check passed, or marked by hand.</summary>
    public HashSet<string> DoneLessons() => [.. LessonRuns().Where(r => r.Passed).Select(r => r.LessonId), .. MarkedLessons()];

    public void MarkLesson(LessonMark mark) => Execute("INSERT OR IGNORE INTO lesson_marks VALUES($l,$t)",
        ("$l", mark.LessonId), ("$t", Text(mark.At)));

    public void UnmarkLesson(string id) => Execute("DELETE FROM lesson_marks WHERE lesson_id=$l", ("$l", id));

    public ChangeRecord? FindChangeRecord(string attemptId) => Query("SELECT json FROM change_records WHERE attempt_id=$a",
        r => JsonSerializer.Deserialize(r.GetString(0), AppJson.Default.ChangeRecord), ("$a", attemptId)).FirstOrDefault();

    public Dictionary<string, ChangeRecord> ChangeRecords() => Query("SELECT attempt_id, json FROM change_records",
        r => (Id: r.GetString(0), Record: JsonSerializer.Deserialize(r.GetString(1), AppJson.Default.ChangeRecord)!)).ToDictionary(x => x.Id, x => x.Record);

    public void SaveChangeRecord(string attemptId, ChangeRecord record) => Execute(
        "INSERT INTO change_records VALUES($a,$j) ON CONFLICT(attempt_id) DO UPDATE SET json=$j",
        ("$a", attemptId), ("$j", JsonSerializer.Serialize(record, AppJson.Default.ChangeRecord)));

    /// <summary>The set in which each question was last shown, counting up from 1.</summary>
    public Dictionary<string, long> ShownQuestions() =>
        Query("SELECT question_id, turn FROM shown_questions", r => (Id: r.GetString(0), Turn: r.GetInt64(1))).ToDictionary(x => x.Id, x => x.Turn);

    public void MarkShown(IEnumerable<string> ids, long turn)
    {
        foreach (var id in ids)
            Execute("INSERT INTO shown_questions VALUES($q,$t) ON CONFLICT(question_id) DO UPDATE SET turn=$t", ("$q", id), ("$t", turn));
    }

    /// <summary>Questions the learner's model wrote, so they can be asked again after a restart.</summary>
    public List<Question> ModelQuestions() => Query("SELECT json FROM model_questions ORDER BY seq",
        r => JsonSerializer.Deserialize(r.GetString(0), QuestionJson.Default.Question)!)
        .ConvertAll(q => q with { Skill = SkillNames.Now(q.Skill) });

    public void SaveModelQuestion(Question question, int keep)
    {
        Execute("INSERT INTO model_questions(json) VALUES($j)", ("$j", JsonSerializer.Serialize(question, QuestionJson.Default.Question)));
        Execute("DELETE FROM model_questions WHERE seq NOT IN (SELECT seq FROM model_questions ORDER BY seq DESC LIMIT $n)", ("$n", keep));
    }

    /// <summary>Deleted problems that ship with the app. Made ones carry their own flag.</summary>
    public List<string> RemovedExercises() => Query("SELECT id FROM removed_exercises", r => r.GetString(0));

    public void SetRemovedExercise(string id, bool removed) => Execute(
        removed ? "INSERT OR IGNORE INTO removed_exercises VALUES($id)" : "DELETE FROM removed_exercises WHERE id=$id", ("$id", id));

    public List<(string Json, bool Hidden)> CustomExercises() => Query("SELECT json, hidden FROM custom_exercises",
        r => (r.GetString(0), r.GetBoolean(1)));

    public void SaveCustomExercise(string id, string json) => Execute(
        "INSERT INTO custom_exercises VALUES($id,$j,0) ON CONFLICT(id) DO UPDATE SET json=$j, hidden=0", ("$id", id), ("$j", json));

    public void HideCustomExercise(string id, bool hidden) => Execute("UPDATE custom_exercises SET hidden=$h WHERE id=$id", ("$h", hidden), ("$id", id));
}
