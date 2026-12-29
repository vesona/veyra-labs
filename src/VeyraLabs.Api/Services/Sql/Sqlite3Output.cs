using System.Text;
using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Services.Sql;

/// <summary>Takes what follows the file name and prints the answers as the sqlite3 program does.</summary>
public sealed partial class Sqlite3Output
{
    // Enough for any exercise; the terminal is not for reading more.
    private const int LongestOutput = 200_000;

    private static readonly Regex Named = NamedWord();

    [GeneratedRegex("""^(?:near "([^"]*)": syntax error|no such column: (\S+))""")]
    private static partial Regex NamedWord();

    private enum Mode { List, Column, Box }

    private Mode _mode = Mode.List;
    private bool _headers;

    public StringBuilder Output { get; } = new();
    public StringBuilder Error { get; } = new();

    /// <summary>An option such as -header, or the same as a dot command's words.</summary>
    public bool Set(string option)
    {
        switch (option)
        {
            case "header": _headers = true; break;
            case "noheader": _headers = false; break;
            case "list": _mode = Mode.List; break;
            case "column": _mode = Mode.Column; break;
            case "box": (_mode, _headers) = (Mode.Box, true); break;
            default: return false;
        }
        return true;
    }

    /// <summary>Each argument is SQL or a dot command. The first mistake ends the run.</summary>
    public int Arguments(SandboxDatabase database, IReadOnlyList<string> commands)
    {
        foreach (var command in commands)
        {
            if (command.StartsWith('.'))
            {
                if (Dot(database, command) is { } why) { Error.Append(why).Append('\n'); return 1; }
                continue;
            }
            if (Sql(database, command) is not { } problem) continue;
            // sqlite3 adds the number only when it says more than "an error".
            if (problem.WhileRunning) Error.Append($"Error: stepping, {problem.Message}{(problem.Code > 1 ? $" ({problem.Code})" : "")}\n");
            else Error.Append($"Error: in prepare, {problem.Message}\n{Pointed(command, problem)}");
            return problem.WhileRunning ? problem.Code : 1;
        }
        return 0;
    }

    /// <summary>Piped in: line by line, going on after a mistake.</summary>
    public int Lines(SandboxDatabase database, string input)
    {
        var code = 0;
        var waiting = new StringBuilder();
        var number = 0;
        var started = 0;
        foreach (var line in input.TrimEnd('\n').Split('\n'))
        {
            number++;
            if (waiting.Length == 0 && line.StartsWith('.'))
            {
                if (Dot(database, line) is { } why) { Error.Append(why).Append('\n'); code = 1; }
                continue;
            }
            if (waiting.Length == 0) started = number;
            waiting.Append(line).Append('\n');
            // A statement may take several lines, and is run once its ";" is there.
            if (!line.TrimEnd().EndsWith(';') && number < input.TrimEnd('\n').Split('\n').Length) continue;
            var sql = waiting.ToString().TrimEnd();
            waiting.Clear();
            if (Sql(database, sql) is not { } problem) continue;
            code = 1;
            Error.Append(problem.WhileRunning
                ? $"Runtime error near line {started}: {problem.Message} ({problem.Code})\n"
                : $"Parse error near line {started}: {problem.Message}\n{Pointed(sql, problem)}");
        }
        return code;
    }

    private SqlProblem? Sql(SandboxDatabase database, string sql)
    {
        foreach (var (prepared, _, unready) in database.Statements(sql))
        {
            if (unready is not null) return unready;
            var (table, problem) = database.Read(prepared!);
            if (problem is not null) return problem;
            Print(table!);
            if (Output.Length > LongestOutput) return new("the simulated server stops output this long", 1, true);
        }
        return null;
    }

    // The statement again, with a mark under the word the message names, where it names one.
    private static string Pointed(string sql, SqlProblem problem)
    {
        var named = Named.Match(problem.Message);
        var at = named.Success ? sql.IndexOf(named.Groups[1].Success ? named.Groups[1].Value : named.Groups[2].Value, StringComparison.Ordinal) : -1;
        if (at < 0) return "";
        var from = sql.LastIndexOf('\n', at) + 1;
        var to = sql.IndexOf('\n', at);
        return $"  {sql[from..(to < 0 ? sql.Length : to)]}\n  {new string(' ', at - from)}^--- error here\n";
    }

    private void Print(SqlTable table)
    {
        if (table.Rows.Count == 0) return;
        if (_mode == Mode.List)
        {
            if (_headers) Output.AppendJoin('|', table.Columns).Append('\n');
            foreach (var row in table.Rows) Output.AppendJoin('|', row).Append('\n');
            return;
        }
        var widths = table.Columns.Select((name, i) =>
            Math.Max(_headers ? name.Length : 0, table.Rows.Max(r => r[i].Length))).ToArray();
        if (_mode == Mode.Column) Columns(table, widths);
        else Box(table, widths);
    }

    private void Columns(SqlTable table, int[] widths)
    {
        void Line(IEnumerable<string> cells) => Output.AppendJoin("  ", cells.Select((c, i) => c.PadRight(widths[i]))).Append('\n');
        if (_headers)
        {
            Line(table.Columns);
            Line(widths.Select(w => new string('-', w)));
        }
        foreach (var row in table.Rows) Line(row);
    }

    private void Box(SqlTable table, int[] widths)
    {
        void Rule(char left, char middle, char right) =>
            Output.Append(left).AppendJoin(middle, widths.Select(w => new string('─', w + 2))).Append(right).Append('\n');
        void Line(IEnumerable<string> cells) =>
            Output.Append('│').AppendJoin('│', cells.Select((c, i) => $" {c.PadRight(widths[i])} ")).Append("│\n");
        Rule('┌', '┬', '┐');
        // Names stand in the middle of their column.
        Line(table.Columns.Select((name, i) => new string(' ', (widths[i] - name.Length) / 2) + name));
        Rule('├', '┼', '┤');
        foreach (var row in table.Rows) Line(row);
        Rule('└', '┴', '┘');
    }

    private string? Dot(SandboxDatabase database, string command)
    {
        var words = command.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        switch (words)
        {
            case [".tables"]:
                var names = Names(database, "SELECT name FROM sqlite_master WHERE type IN ('table', 'view') ORDER BY name");
                if (names.Count > 0)
                    Output.AppendJoin("  ", names.Select(n => n.PadRight(names.Max(x => x.Length)))).Append('\n');
                return null;
            case [".schema", .. var only]:
                foreach (var sql in Names(database, "SELECT sql FROM sqlite_master WHERE sql IS NOT NULL"
                    + (only.Length > 0 ? $" AND tbl_name = '{only[0].Replace("'", "''")}'" : "")))
                    Output.Append(sql).Append(";\n");
                return null;
            case [".headers" or ".header", "on" or "off"]:
                _headers = words[1] == "on";
                return null;
            case [".mode", "list" or "column" or "box"]:
                Set(words[1]);
                // Choosing column mode this way shows the names too.
                if (words[1] == "column") _headers = true;
                return null;
            default:
                return "The simulated sqlite3 has .tables, .schema, .headers on and .mode column or box.";
        }
    }

    private static List<string> Names(SandboxDatabase database, string sql)
    {
        var statement = database.Statements(sql).First();
        return database.Read(statement.Prepared!).Table?.Rows.Select(r => r[0]).ToList() ?? [];
    }
}
