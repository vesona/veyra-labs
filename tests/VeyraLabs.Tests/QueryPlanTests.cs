using Veyra.Labs.Simulated;
using VeyraLabs.Api.Services.Sql;

namespace VeyraLabs.Tests;

/// <summary>What the simulated sqlite3 says about the work of a query. The plans are what sqlite3 3.45 printed.</summary>
public sealed class QueryPlanTests
{
    private const string Setup = SimSqlite.Header + "CREATE TABLE tickets(id INTEGER PRIMARY KEY, status TEXT);\nCREATE INDEX tickets_status ON tickets(status);\n"
        + "INSERT INTO tickets VALUES(1,'open');\nINSERT INTO tickets VALUES(2,'closed');\n";

    private static string Run(params string[] commands) => new SandboxSqlite().Run(Setup, [], commands, "").Output;

    [Fact]
    public void A_plan_is_drawn_as_a_tree() =>
        Assert.Equal("""
            QUERY PLAN
            `--MULTI-INDEX OR
               |--INDEX 1
               |  `--SEARCH tickets USING INTEGER PRIMARY KEY (rowid=?)
               `--INDEX 2
                  `--SEARCH tickets USING COVERING INDEX tickets_status (status=?)

            """.ReplaceLineEndings("\n"), Run("EXPLAIN QUERY PLAN SELECT * FROM tickets WHERE id = 5 OR status = 'z'"));

    [Fact]
    public void The_plan_can_come_with_each_query_and_changes_nothing() =>
        Assert.Equal("QUERY PLAN\n`--SCAN tickets\n1|open\n2|closed\n", Run(".eqp on", "-- all of them\nSELECT * FROM tickets"));

    [Fact]
    public void The_steps_show_what_an_index_saves()
    {
        string many = "WITH RECURSIVE n(i) AS (SELECT 3 UNION ALL SELECT i + 1 FROM n WHERE i < 900) INSERT INTO tickets SELECT i, 'closed' FROM n";
        int Steps(string query) => int.Parse(Run(many, ".stats vmstep", query).Split(SimSqlite.Steps)[^1]);

        Assert.InRange(Steps("SELECT id FROM tickets WHERE status = 'open'"), 1, 50);
        Assert.True(Steps("SELECT id FROM tickets WHERE status || '' = 'open'") > 900);
    }
}
