using System.Text;
using Veyra.Labs.Simulated;

namespace VeyraLabs.Api.Services.Sql;

/// <summary>
/// sqlite3 for the simulated server. Each command builds the database in memory from the file's text, runs, and hands
/// back the new text if anything changed. It never opens a file on this computer, and the app's own database is not
/// reachable from it: attaching, pragmas that change things and extensions are refused, and work and size are limited.
/// </summary>
public sealed class SandboxSqlite : ISimSqlite
{
    public SqliteRun Run(string stored, IReadOnlyList<string> options, IReadOnlyList<string> commands, string input)
    {
        var shell = new Sqlite3Output();
        foreach (var option in options)
            if (!shell.Set(option.TrimStart('-')))
                return new("", $"sqlite3: Error: unknown option: {option}\nUse -help for a list of options.\n", 1, null);

        using var database = new SandboxDatabase();
        if (stored.Length > 0)
        {
            if (!stored.StartsWith(SimSqlite.Header, StringComparison.Ordinal) || database.Load(stored[SimSqlite.Header.Length..]) is not null)
                return new("", "Error: in prepare, file is not a database (26)\n", 26, null);
        }
        var before = database.Script();
        var code = commands.Count > 0 ? shell.Arguments(database, commands) : shell.Lines(database, input);
        // As sqlite3 does at its end, a transaction nobody committed is undone.
        database.Rollback();
        var after = database.Script();
        return new(shell.Output.ToString(), shell.Error.ToString(), code, after == before ? null : SimSqlite.Header + after);
    }
}
