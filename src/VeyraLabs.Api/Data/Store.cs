using System.Globalization;
using Microsoft.Data.Sqlite;

namespace VeyraLabs.Api.Data;

/// <summary>SQLite persistence. Hand-written SQL keeps it small and Native AOT friendly.</summary>
/// <remarks>This file opens the database and keeps its tables. What is saved and read is in the other Store.*.cs files, one for each part of the app.</remarks>
public sealed partial class Store
{
    private readonly string _connection, _ownConnection;

    /// <summary>Waiting for the disk after every write. Only the tests turn it off: their databases are thrown away.</summary>
    public static bool FlushEveryWrite { get; set; } = true;

    /// <param name="keepConnections">
    /// Keeps connections open between queries, which the app does. Opening, writing and closing took about 8 ms on
    /// Windows, several times in one request. The database file stays in use for as long as the program runs.
    /// </param>
    public Store(string databasePath, bool keepConnections = false)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(databasePath))!);
        _ownConnection = new SqliteConnectionStringBuilder { DataSource = databasePath, Pooling = false }.ToString();
        _connection = keepConnections ? new SqliteConnectionStringBuilder { DataSource = databasePath, Pooling = true }.ToString() : _ownConnection;
        Execute("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS attempts(
                id TEXT PRIMARY KEY, exercise_id TEXT NOT NULL, exercise_version INTEGER NOT NULL, seed INTEGER NOT NULL,
                lab_id TEXT, status TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT, hypothesis TEXT NOT NULL,
                explanation TEXT NOT NULL, hints INTEGER NOT NULL, score INTEGER, resolved INTEGER NOT NULL,
                xp INTEGER NOT NULL, result_json TEXT NOT NULL, needs_restore INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS hints(attempt_id TEXT NOT NULL, level INTEGER NOT NULL, requested_at TEXT NOT NULL,
                PRIMARY KEY(attempt_id, level));
            CREATE TABLE IF NOT EXISTS labs(
                id TEXT PRIMARY KEY, name TEXT NOT NULL, vmx_path TEXT NOT NULL, host TEXT NOT NULL, port INTEGER NOT NULL,
                user TEXT NOT NULL, key_path TEXT NOT NULL, fingerprint TEXT NOT NULL, machine_id TEXT NOT NULL,
                bios_uuid TEXT NOT NULL, registered_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS reviews(attempt_id TEXT PRIMARY KEY, json TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS tutor_messages(seq INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id TEXT NOT NULL,
                role TEXT NOT NULL, content TEXT NOT NULL, at TEXT NOT NULL);
            """);
        // Added after the first release, so existing databases gain it here.
        // Each column is looked for on its own, so an upgrade that was cut off is finished, and in the order they were added.
        var columns = Query("SELECT name FROM pragma_table_info('attempts')", r => r.GetString(0));
        foreach (var (name, type) in new[]
        {
            ("failure", "TEXT NOT NULL DEFAULT ''"), ("save_name", "TEXT NOT NULL DEFAULT ''"), ("saved_at", "TEXT"),
            ("saved_running", "INTEGER NOT NULL DEFAULT 0"), ("box", "TEXT NOT NULL DEFAULT ''"),
        })
            if (!columns.Contains(name)) Execute($"ALTER TABLE attempts ADD COLUMN {name} {type}");
        // Apart from the attempts table: earlier versions add a row by position, and a new column would stop them.
        Execute("CREATE TABLE IF NOT EXISTS writing_optional(attempt_id TEXT PRIMARY KEY)");
        Execute("CREATE TABLE IF NOT EXISTS untimed(attempt_id TEXT PRIMARY KEY)");
        Execute("CREATE TABLE IF NOT EXISTS attempt_away(attempt_id TEXT PRIMARY KEY, seconds INTEGER NOT NULL, since TEXT)");
        Execute("""
            CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, title TEXT NOT NULL, detail TEXT NOT NULL, step TEXT NOT NULL,
                started_at TEXT NOT NULL, ended_at TEXT NOT NULL, error TEXT NOT NULL)
            """);
        // Apart from the labs table, so an earlier version of the app can still save and read its labs.
        Execute("CREATE TABLE IF NOT EXISTS lab_systems(lab_id TEXT PRIMARY KEY, os TEXT NOT NULL)");
        Execute("CREATE TABLE IF NOT EXISTS change_records(attempt_id TEXT PRIMARY KEY, json TEXT NOT NULL)");
        Execute("CREATE TABLE IF NOT EXISTS sim_states(attempt_id TEXT PRIMARY KEY, json TEXT NOT NULL)");
        // Numbers are never given out twice, so a base kept in memory can not be taken for a later one.
        Execute("CREATE TABLE IF NOT EXISTS sim_bases(id INTEGER PRIMARY KEY AUTOINCREMENT, length INTEGER NOT NULL, data BLOB NOT NULL)");
        Execute("CREATE TABLE IF NOT EXISTS sim_saves(attempt_id TEXT PRIMARY KEY, base_id INTEGER NOT NULL, length INTEGER NOT NULL, data BLOB NOT NULL)");
        Execute("CREATE TABLE IF NOT EXISTS steps(seq INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id TEXT NOT NULL, json TEXT NOT NULL)");
        Execute("CREATE TABLE IF NOT EXISTS night_racks(server TEXT PRIMARY KEY, json TEXT NOT NULL)");
        Execute("""
            CREATE TABLE IF NOT EXISTS chat_sessions(id TEXT PRIMARY KEY, title TEXT NOT NULL, updated_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS chat_messages(seq INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL,
                role TEXT NOT NULL, content TEXT NOT NULL, image TEXT NOT NULL, draft_json TEXT NOT NULL, at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS custom_exercises(id TEXT PRIMARY KEY, json TEXT NOT NULL, hidden INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS removed_exercises(id TEXT PRIMARY KEY);
            """);
        Execute("""
            CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id TEXT NOT NULL,
                at TEXT NOT NULL, action TEXT NOT NULL, result TEXT NOT NULL, failed INTEGER NOT NULL)
            """);
        Execute("""
            CREATE TABLE IF NOT EXISTS question_answers(seq INTEGER PRIMARY KEY AUTOINCREMENT, question_id TEXT NOT NULL,
                skill TEXT NOT NULL, difficulty INTEGER NOT NULL, correct INTEGER NOT NULL, at TEXT NOT NULL,
                prompt TEXT NOT NULL, chosen TEXT NOT NULL, answer TEXT NOT NULL, source TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS shown_questions(question_id TEXT PRIMARY KEY, turn INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS model_questions(seq INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS lesson_runs(seq INTEGER PRIMARY KEY AUTOINCREMENT, lesson_id TEXT NOT NULL,
                correct INTEGER NOT NULL, total INTEGER NOT NULL, at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS lesson_marks(lesson_id TEXT PRIMARY KEY, at TEXT NOT NULL);
            """);
        if (!Query("SELECT name FROM pragma_table_info('question_answers')", r => r.GetString(0)).Contains("hinted"))
            Execute("ALTER TABLE question_answers ADD COLUMN hinted INTEGER NOT NULL DEFAULT 0");
    }

    private static AttemptRecord ReadAttempt(SqliteDataReader r) => new()
    {
        Id = r.GetString(0), ExerciseId = r.GetString(1), ExerciseVersion = r.GetInt32(2), Seed = r.GetInt32(3),
        LabId = r.IsDBNull(4) ? null : r.GetString(4), Status = r.GetString(5), StartedAt = Time(r.GetString(6)),
        EndedAt = r.IsDBNull(7) ? null : Time(r.GetString(7)), Hypothesis = r.GetString(8), Explanation = r.GetString(9),
        Hints = r.GetInt32(10), Score = r.IsDBNull(11) ? null : r.GetInt32(11), Resolved = r.GetBoolean(12),
        Xp = r.GetInt32(13), ResultJson = r.GetString(14), NeedsRestore = r.GetBoolean(15),
        Failure = r.GetString(16), SaveName = r.GetString(17), SavedAt = r.IsDBNull(18) ? null : Time(r.GetString(18)), SavedRunning = r.GetBoolean(19),
        Box = r.GetString(20), WritingOptional = r.GetBoolean(21),
        AwaySeconds = r.IsDBNull(22) ? 0 : r.GetInt32(22), AwaySince = r.IsDBNull(23) ? null : Time(r.GetString(23)),
        Untimed = r.GetBoolean(24),
    };

    private static string Text(DateTimeOffset time) => time.UtcDateTime.ToString("O", CultureInfo.InvariantCulture);
    private static DateTimeOffset Time(string text) => DateTimeOffset.Parse(text, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind);

    private SqliteCommand Command(SqliteConnection db, string sql, (string Name, object? Value)[] args)
    {
        var command = db.CreateCommand();
        command.CommandText = sql;
        foreach (var (name, value) in args) command.Parameters.AddWithValue(name, value ?? DBNull.Value);
        return command;
    }

    private SqliteConnection Open(string? connection = null, bool wait = true)
    {
        var db = new SqliteConnection(connection ?? _connection);
        db.Open();

        using var pragma = db.CreateCommand();
        // Said every time, as a kept connection still has what it was last told.
        pragma.CommandText = !FlushEveryWrite ? "PRAGMA synchronous=OFF" : wait ? "PRAGMA synchronous=FULL" : "PRAGMA synchronous=NORMAL";
        pragma.ExecuteNonQuery();
        return db;
    }

    // The connection that everything inside <see cref="Atomically"/> shares.
    private readonly AsyncLocal<SqliteConnection?> _shared = new();

    /// <summary>Everything written by <paramref name="work"/> is kept together, or not at all.</summary>
    public T Atomically<T>(Func<T> work)
    {
        // A connection of its own: a kept one would stay in the middle of the change if the work failed.
        using var db = Open(_ownConnection);
        Execute(db, "BEGIN IMMEDIATE");
        _shared.Value = db;
        try
        {
            var result = work();
            Execute(db, "COMMIT");
            return result;
        }
        // Closing the connection without a commit undoes it all.
        finally { _shared.Value = null; }
    }

    private void Execute(SqliteConnection db, string sql)
    {
        using var command = Command(db, sql, []);
        command.ExecuteNonQuery();
    }

    private int Execute(string sql, params (string, object?)[] args) => Execute(true, sql, args);

    private int Execute(bool wait, string sql, (string, object?)[] args)
    {
        using var own = _shared.Value is null ? Open(wait: wait) : null;
        var db = own ?? _shared.Value!;
        using var command = Command(db, sql, args);
        return command.ExecuteNonQuery();
    }

    private List<T> Query<T>(string sql, Func<SqliteDataReader, T> read, params (string, object?)[] args)
    {
        using var own = _shared.Value is null ? Open() : null;
        var db = own ?? _shared.Value!;
        using var command = Command(db, sql, args);
        using var reader = command.ExecuteReader();
        var rows = new List<T>();
        while (reader.Read()) rows.Add(read(reader));
        return rows;
    }
}
