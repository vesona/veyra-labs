using Veyra.Labs.Simulated;
using VeyraLabs.Api.Services.Sql;

namespace VeyraLabs.Tests;

/// <summary>The simulated sqlite3. The output is what sqlite3 3.46 printed for the same commands.</summary>
public sealed class SqliteTests
{
    private const string Setup = SimSqlite.Header
        + "CREATE TABLE accounts(id integer primary key, name text, active integer, cost real);\n"
        + "INSERT INTO accounts VALUES(1,'Nadia Rossi',0,1.5);\nINSERT INTO accounts VALUES(2,'Sam Li',1,NULL);\n"
        + "CREATE TABLE log(at text);\n";

    private static SqliteRun Run(string command, string[]? options = null) => new SandboxSqlite().Run(Setup, options ?? [], [command], "");

    [Fact]
    public void Prints_rows_as_sqlite3_does()
    {
        Assert.Equal("1|Nadia Rossi|0|1.5\n2|Sam Li|1|\n", Run("select * from accounts").Output);
        Assert.Equal("id  name         active  cost\n--  -----------  ------  ----\n1   Nadia Rossi  0       1.5 \n2   Sam Li       1           \n",
            Run("select * from accounts", ["-header", "-column"]).Output);
        Assert.Equal("accounts  log     \n", Run(".tables").Output);
        Assert.Equal("Error: in prepare, no such column: nme\n  select nme from accounts\n         ^--- error here\n", Run("select nme from accounts").Error);
    }

    [Fact]
    public void A_change_is_saved_and_an_uncommitted_one_is_not()
    {
        var changed = Run("update accounts set active=1 where id=1");
        Assert.Contains("VALUES(1,'Nadia Rossi',1,1.5)", changed.Saved);
        Assert.Null(Run("select * from accounts").Saved);
        Assert.Null(Run("begin; update accounts set active=1").Saved);
        Assert.NotNull(Run("begin; update accounts set active=1; commit").Saved);
        // What was saved can be read again.
        var again = new SandboxSqlite().Run(changed.Saved!, [], ["select active from accounts where id=1"], "");
        Assert.Equal("1\n", again.Output);
    }

    [Theory]
    [InlineData("attach database '/tmp/other.db' as other")]
    [InlineData("vacuum into '/tmp/copy.db'")]
    [InlineData("pragma writable_schema=on")]
    [InlineData("select load_extension('x')")]
    public void Nothing_reaches_this_computer(string command)
    {
        var run = Run(command);
        Assert.NotEqual(0, run.Code);
        Assert.False(File.Exists("/tmp/other.db") || File.Exists("/tmp/copy.db"));
    }

    [Theory]
    [InlineData("with recursive n(x) as (select 1 union all select x+1 from n) select count(*) from n")]
    [InlineData("select length(zeroblob(1000000000))")]
    public void A_runaway_query_is_stopped(string command) => Assert.NotEqual(0, Run(command).Code);
}
