using System.Text.Json;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Data;

// Problems that were started: the attempt, its hints, what was done, its review and its steps.
public sealed partial class Store
{
    public void SaveAttempt(AttemptRecord a) => Execute("""
        INSERT INTO attempts VALUES($id,$ex,$ver,$seed,$lab,$status,$start,$end,$hyp,$exp,$hints,$score,$resolved,$xp,$result,$restore,$failure,$save,$savedAt,$running,$box)
        ON CONFLICT(id) DO UPDATE SET status=$status, ended_at=$end, hypothesis=$hyp, explanation=$exp, hints=$hints,
            score=$score, resolved=$resolved, xp=$xp, result_json=$result, needs_restore=$restore, failure=$failure, save_name=$save, saved_at=$savedAt, saved_running=$running, box=$box;
        INSERT OR IGNORE INTO writing_optional SELECT $id WHERE $optional;
        INSERT OR IGNORE INTO untimed SELECT $id WHERE $untimed
        """,
        ("$id", a.Id), ("$ex", a.ExerciseId), ("$ver", a.ExerciseVersion), ("$seed", a.Seed), ("$lab", a.LabId), ("$status", a.Status),
        ("$start", Text(a.StartedAt)), ("$end", a.EndedAt is { } end ? Text(end) : null), ("$hyp", a.Hypothesis), ("$exp", a.Explanation),
        ("$hints", a.Hints), ("$score", a.Score), ("$resolved", a.Resolved), ("$xp", a.Xp), ("$result", a.ResultJson), ("$restore", a.NeedsRestore),
        ("$failure", a.Failure),
        ("$save", a.SaveName), ("$savedAt", a.SavedAt is { } saved ? Text(saved) : null), ("$running", a.SavedRunning), ("$box", a.Box), ("$optional", a.WritingOptional), ("$untimed", a.Untimed));

    public void SetExerciseVersion(string id, int version) =>
        Execute("UPDATE attempts SET exercise_version=$ver WHERE id=$id", ("$id", id), ("$ver", version));

    // One column each, and only while the attempt is open: writing the whole row from an earlier read could reopen one that
    // has just been finished.
    public bool SaveHypothesis(string id, string hypothesis) =>
        Execute("UPDATE attempts SET hypothesis=$h WHERE id=$id AND status='active'", ("$id", id), ("$h", hypothesis)) > 0;

    public bool CountHints(string id) => Execute(
        "UPDATE attempts SET hints=(SELECT COUNT(*) FROM hints WHERE attempt_id=$id) WHERE id=$id AND status='active'", ("$id", id)) > 0;

    private const string SelectAttempts = """
        SELECT *, EXISTS(SELECT 1 FROM writing_optional w WHERE w.attempt_id = attempts.id),
            (SELECT seconds FROM attempt_away a WHERE a.attempt_id = attempts.id),
            (SELECT since FROM attempt_away a WHERE a.attempt_id = attempts.id),
            EXISTS(SELECT 1 FROM untimed u WHERE u.attempt_id = attempts.id)
        FROM attempts
        """;

    /// <summary>The page of an attempt went out of sight. Told twice, the first time counts.</summary>
    public void LeftSight(string id, DateTimeOffset at) => Execute(
        "INSERT INTO attempt_away VALUES($id,0,$at) ON CONFLICT(attempt_id) DO UPDATE SET since=COALESCE(since,$at)",
        ("$id", id), ("$at", Text(at)));

    /// <summary>It is in sight again: the time between is added up.</summary>
    public void BackInSight(string id, DateTimeOffset at) => Execute("""
        UPDATE attempt_away SET seconds = seconds + MAX(0, CAST(ROUND((julianday($at) - julianday(since)) * 86400) AS INTEGER)), since = NULL
        WHERE attempt_id=$id AND since IS NOT NULL
        """, ("$id", id), ("$at", Text(at)));

    /// <summary>Time away that came with an imported attempt.</summary>
    public void SetAwaySeconds(string id, int seconds) => Execute(
        "INSERT OR REPLACE INTO attempt_away VALUES($id,$s,NULL)", ("$id", id), ("$s", seconds));

    public AttemptRecord? FindAttempt(string id) => Query($"{SelectAttempts} WHERE id=$id", ReadAttempt, ("$id", id)).FirstOrDefault();

    /// <summary>Oldest first, which is the order proficiency is computed in.</summary>
    public List<AttemptRecord> Attempts() => Query($"{SelectAttempts} ORDER BY started_at", ReadAttempt);

    // Finished attempts carry long results, so a question about a few of them is answered without reading all.

    /// <summary>The attempts not finished yet, oldest first.</summary>
    public List<AttemptRecord> OpenAttempts() => Query($"{SelectAttempts} WHERE status IN ('preparing','active','paused') ORDER BY started_at", ReadAttempt);

    /// <summary>Every go at one exercise, oldest first.</summary>
    public List<AttemptRecord> AttemptsAt(string exerciseId) => Query($"{SelectAttempts} WHERE exercise_id=$ex ORDER BY started_at", ReadAttempt, ("$ex", exerciseId));

    public void AddEvent(string attemptId, string action, string result, bool failed = false, DateTimeOffset? at = null) => Execute(
        "INSERT INTO events(attempt_id, at, action, result, failed) VALUES($a,$t,$n,$r,$f)",
        ("$a", attemptId), ("$t", Text(at ?? DateTimeOffset.UtcNow)), ("$n", action), ("$r", result), ("$f", failed));

    public void ForgetEventText(string attemptId, string action)
    {
        // SQLite leaves what it replaced in the file, and in the log beside it. The words must be gone from both.
        Execute("PRAGMA secure_delete=ON; UPDATE events SET result='' WHERE attempt_id=$a AND action=$n",
            ("$a", attemptId), ("$n", action));
        Execute("PRAGMA wal_checkpoint(TRUNCATE)");
    }

    public AttemptEvent[] Events(string attemptId) => Query("SELECT at, action, result, failed FROM events WHERE attempt_id=$a ORDER BY seq",
        r => new AttemptEvent(Time(r.GetString(0)), r.GetString(1), r.GetString(2), r.GetBoolean(3)), ("$a", attemptId)).ToArray();

    /// <summary>The attempts in which something with this name happened.</summary>
    public HashSet<string> AttemptsWithEvent(string action) =>
        [.. Query("SELECT DISTINCT attempt_id FROM events WHERE action=$n", r => r.GetString(0), ("$n", action))];

    public void SaveHint(HintRecord hint) => Execute("INSERT OR IGNORE INTO hints VALUES($a,$l,$t)",
        ("$a", hint.AttemptId), ("$l", hint.Level), ("$t", Text(hint.RequestedAt)));

    public List<HintRecord> Hints(string attemptId) => Query("SELECT * FROM hints WHERE attempt_id=$a ORDER BY level",
        r => new HintRecord(r.GetString(0), r.GetInt32(1), Time(r.GetString(2))), ("$a", attemptId));

    // For a list of attempts: each table read once, not once per row.
    public ILookup<string, HintRecord> AllHints() => Query("SELECT * FROM hints ORDER BY level",
        r => new HintRecord(r.GetString(0), r.GetInt32(1), Time(r.GetString(2)))).ToLookup(h => h.AttemptId);

    public ILookup<string, AttemptEvent> AllEvents() => Query("SELECT attempt_id, at, action, result, failed FROM events ORDER BY seq",
        r => (Id: r.GetString(0), Event: new AttemptEvent(Time(r.GetString(1)), r.GetString(2), r.GetString(3), r.GetBoolean(4))))
        .ToLookup(e => e.Id, e => e.Event);

    public Dictionary<string, Review?> AllReviews() => Query("SELECT attempt_id, json FROM reviews",
        r => (Id: r.GetString(0), Review: JsonSerializer.Deserialize(r.GetString(1), AppJson.Default.Review))).ToDictionary(r => r.Id, r => r.Review);

    public HashSet<string> SimIds() => [.. Query("SELECT attempt_id FROM sim_states", r => r.GetString(0))];

    public Review? FindReview(string attemptId) => Query("SELECT json FROM reviews WHERE attempt_id=$a",
        r => JsonSerializer.Deserialize(r.GetString(0), AppJson.Default.Review), ("$a", attemptId)).FirstOrDefault();

    public void SaveReview(string attemptId, Review review) => Execute(
        "INSERT INTO reviews VALUES($a,$j) ON CONFLICT(attempt_id) DO UPDATE SET json=$j",
        ("$a", attemptId), ("$j", JsonSerializer.Serialize(review, AppJson.Default.Review)));

    // With wait false, for what a practice server's terminal saves on every command, nothing waits for the disk. Closing
    // or killing the app loses nothing. A power cut or a Windows crash can lose what Windows had not written yet.
    /// <summary>The commands of an open attempt on a simulated server, oldest first. Submitting moves them into its result.</summary>
    public void AddStep(string attemptId, JobStep step, bool wait = true) => Execute(wait,
        "INSERT INTO steps(attempt_id, json) SELECT $a, $j WHERE (SELECT COUNT(*) FROM steps WHERE attempt_id=$a) < $most",
        [("$a", attemptId), ("$j", JsonSerializer.Serialize(step, AppJson.Default.JobStep)), ("$most", JobSteps.Most)]);

    public JobStep[] Steps(string attemptId) => [.. Query("SELECT json FROM steps WHERE attempt_id=$a ORDER BY seq",
        r => JsonSerializer.Deserialize(r.GetString(0), AppJson.Default.JobStep)!, ("$a", attemptId))];

    public void ReplaceLastStep(string attemptId, JobStep step) => Execute(
        "UPDATE steps SET json=$j WHERE seq=(SELECT MAX(seq) FROM steps WHERE attempt_id=$a)",
        ("$a", attemptId), ("$j", JsonSerializer.Serialize(step, AppJson.Default.JobStep)));

    public void DeleteSteps(string attemptId) => Execute("DELETE FROM steps WHERE attempt_id=$a", ("$a", attemptId));
}
