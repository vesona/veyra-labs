using System.Diagnostics;
using System.Text;
using SQLitePCL;

namespace VeyraLabs.Api.Services.Sql;

/// <summary>What one statement gave: column names and rows, or what went wrong.</summary>
public sealed record SqlTable(IReadOnlyList<string> Columns, IReadOnlyList<IReadOnlyList<string>> Rows);

public sealed record SqlProblem(string Message, int Code, bool WhileRunning);

/// <summary>One database in memory, fenced in.</summary>
public sealed class SandboxDatabase : IDisposable
{
    // Far more than any exercise needs, and little enough that no query can stall or fill the computer.
    private const int MostSteps = 3_000_000;
    private const int StepsBetweenCounts = 1_000;
    private const int MostRows = 2_000;
    private const int LongestValue = 100_000;
    private const int MostPages = 1_000;
    // Steps say little about big values: one command could take gigabytes, or half a minute, within them.
    private const long MostMemory = 64_000_000;
    private static readonly TimeSpan LongestRun = TimeSpan.FromSeconds(5);

    private readonly sqlite3 _db;
    private int _steps;
    private long _started;
    private long _memoryBefore;
    private bool _readingBack;

    public SandboxDatabase()
    {
        Batteries_V2.Init();
        Check(raw.sqlite3_open(":memory:", out _db));
        raw.sqlite3_limit(_db, raw.SQLITE_LIMIT_LENGTH, LongestValue);
        raw.sqlite3_limit(_db, raw.SQLITE_LIMIT_SQL_LENGTH, LongestValue);
        raw.sqlite3_limit(_db, raw.SQLITE_LIMIT_ATTACHED, 0);
        // Ubuntu's sqlite3 reads "text" in double quotes as a text when no column has that name. So does this one.
        // SQLITE_DBCONFIG_DQS_DML and _DDL.
        raw.sqlite3_db_config(_db, 1013, 1, out _);
        raw.sqlite3_db_config(_db, 1014, 1, out _);
        Check(raw.sqlite3_exec(_db, $"PRAGMA temp_store=MEMORY; PRAGMA max_page_count={MostPages}; PRAGMA foreign_keys=ON;"));
        raw.sqlite3_set_authorizer(_db, Allow, null);
        raw.sqlite3_progress_handler(_db, StepsBetweenCounts, _ => TooMuch() ? 1 : 0, null);
        Restart();
    }

    private bool TooMuch() => !_readingBack && ((_steps += StepsBetweenCounts) > MostSteps
        || Stopwatch.GetElapsedTime(_started) > LongestRun || raw.sqlite3_memory_used() - _memoryBefore > MostMemory);

    private void Restart()
    {
        _steps = 0;
        _started = Stopwatch.GetTimestamp();
        _memoryBefore = raw.sqlite3_memory_used();
    }

    public void Dispose() => _db.Dispose();

    private static void Check(int result)
    {
        if (result != raw.SQLITE_OK) throw new InvalidOperationException($"SQLite refused to start ({result}).");
    }

    private static int Allow(object user, int action, utf8z first, utf8z second, utf8z database, utf8z trigger) => action switch
    {
        raw.SQLITE_ATTACH or raw.SQLITE_DETACH => raw.SQLITE_DENY,
        // A virtual table could not be written back into the file.
        raw.SQLITE_CREATE_VTABLE => raw.SQLITE_DENY,
        // Reading what a table looks like is allowed. Changing how SQLite behaves is not.
        raw.SQLITE_PRAGMA => first.utf8_to_string() is "table_info" or "table_xinfo" or "index_list" or "index_info" or "foreign_key_list"
            ? raw.SQLITE_OK : raw.SQLITE_DENY,
        raw.SQLITE_FUNCTION => second.utf8_to_string() is "load_extension" ? raw.SQLITE_DENY : raw.SQLITE_OK,
        _ => raw.SQLITE_OK,
    };

    /// <summary>Runs the script that builds a stored database. Returns what was wrong with it, or null.</summary>
    public SqlProblem? Load(string script)
    {
        SqlProblem? problem = null;
        // A stored table may come before the one it points to, so the links are checked from after loading.
        raw.sqlite3_db_config(_db, raw.SQLITE_DBCONFIG_ENABLE_FKEY, 0, out _);
        // All at once: taken one by one, each statement would copy the rest of a long text again.
        if (raw.sqlite3_exec(_db, script) is not raw.SQLITE_OK and var result) problem = Problem(result, whileRunning: true);
        raw.sqlite3_db_config(_db, raw.SQLITE_DBCONFIG_ENABLE_FKEY, 1, out _);
        Restart();
        return problem;
    }

    /// <summary>The statements of a text one at a time, each prepared when its turn comes.</summary>
    public IEnumerable<(sqlite3_stmt? Prepared, string Text, SqlProblem? Problem)> Statements(string sql)
    {
        while (sql.Trim().Length > 0)
        {
            var result = raw.sqlite3_prepare_v2(_db, sql, out var statement, out var tail);
            if (result != raw.SQLITE_OK)
            {
                yield return (null, sql, Problem(result, whileRunning: false));
                yield break;
            }
            var text = sql[..^tail.Length];
            sql = tail;
            // A comment or a lone ";" prepares to nothing.
            if (statement.IsInvalid) { statement.Dispose(); continue; }
            yield return (statement, text, null);
        }
    }

    /// <summary>The work of the statement that was read last, in steps of SQLite's virtual machine. It is the same on every computer.</summary>
    public int LastSteps { get; private set; }

    public (SqlTable? Table, SqlProblem? Problem) Read(sqlite3_stmt statement)
    {
        using (statement)
        {
            var columns = Enumerable.Range(0, raw.sqlite3_column_count(statement))
                .Select(i => raw.sqlite3_column_name(statement, i).utf8_to_string()).ToList();
            var rows = new List<IReadOnlyList<string>>();
            int result;
            while ((result = raw.sqlite3_step(statement)) == raw.SQLITE_ROW)
            {
                if (rows.Count == MostRows && !_readingBack) return (null, new("the simulated server shows at most 2000 rows; add LIMIT", 1, true));
                rows.Add([.. columns.Select((_, i) => raw.sqlite3_column_text(statement, i).utf8_to_string() ?? "")]);
            }
            LastSteps = raw.sqlite3_stmt_status(statement, raw.SQLITE_STMTSTATUS_VM_STEP, 0);
            return result == raw.SQLITE_DONE ? (new(columns, rows), null) : (null, Problem(result, whileRunning: true));
        }
    }

    private SqlProblem Problem(int code, bool whileRunning)
    {
        var message = code == raw.SQLITE_INTERRUPT
            ? "the simulated server stopped a query that ran too long or grew too big"
            : raw.sqlite3_errmsg(_db).utf8_to_string();
        return new(message, code, whileRunning);
    }

    public void Rollback()
    {
        Restart();
        if (raw.sqlite3_get_autocommit(_db) == 0) raw.sqlite3_exec(_db, "ROLLBACK");
    }

    private IReadOnlyList<IReadOnlyList<string>> Rows(string sql)
    {
        // The app's own reading of the whole database, which the page limit already keeps small.
        _readingBack = true;
        var statement = Statements(sql).First();
        var rows = Read(statement.Prepared!).Table?.Rows;
        _readingBack = false;
        return rows ?? throw new InvalidOperationException("The database could not be read back.");
    }

    /// <summary>The SQL that builds this database again: tables with their rows, then what hangs on them.</summary>
    public string Script()
    {
        var script = new StringBuilder();
        var things = Rows("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type <> 'table', rowid");
        // Tables named sqlite_ are SQLite's own and it makes them again itself.
        foreach (var thing in things.Where(t => t[0] == "table" && !t[1].StartsWith("sqlite_", StringComparison.Ordinal)))
        {
            var table = Quoted(thing[1]);
            script.Append(thing[2]).Append(";\n");
            var columns = Rows($"PRAGMA table_info({table})").Select(c => Quoted(c[1])).ToList();
            // quote() writes each value as SQL would read it, so numbers, texts and NULL come back as they were.
            var values = string.Join(" || ',' || ", columns.Select(c => $"quote({c})"));
            foreach (var row in Rows($"SELECT {values} FROM {table}"))
                script.Append($"INSERT INTO {table} VALUES({row[0]});\n");
        }
        // The last numbers given out by AUTOINCREMENT, so that none is given twice.
        if (things.Any(t => t[1] == "sqlite_sequence"))
        {
            script.Append("DELETE FROM sqlite_sequence;\n");
            foreach (var row in Rows("SELECT quote(name) || ',' || quote(seq) FROM sqlite_sequence"))
                script.Append($"INSERT INTO sqlite_sequence VALUES({row[0]});\n");
        }
        foreach (var thing in things.Where(t => t[0] != "table")) script.Append(thing[2]).Append(";\n");
        return script.ToString();
    }

    private static string Quoted(string name) => "\"" + name.Replace("\"", "\"\"") + "\"";
}
