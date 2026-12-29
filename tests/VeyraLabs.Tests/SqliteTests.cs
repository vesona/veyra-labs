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
    public void Double_quotes_and_errors_read_as_in_sqlite3()
    {
        Assert.Equal("2\n", Run("select id from accounts where name = \"Sam Li\"").Output);
        Assert.Equal("Error: stepping, cannot commit - no transaction is active\n", Run("commit").Error);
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

    [Fact]
    public void A_query_that_would_fill_the_memory_is_stopped() =>
        Assert.Contains("too long", Run("create temp table h as with recursive n(x) as (select 1 union all select x+1 from n limit 60000) select randomblob(90000) from n").Error);

    [Theory]
    [InlineData("with recursive n(x) as (select 1 union all select x+1 from n limit 3000) insert into log select x from n")]
    [InlineData("create table s(id integer primary key autoincrement, n); insert into s(n) values(1)")]
    [InlineData("create table c(p references d(id)); create table d(id integer primary key); insert into d values(1); insert into c values(1)")]
    public void What_was_saved_can_always_be_read_again(string command)
    {
        var saved = Run(command).Saved;
        Assert.NotNull(saved);
        var again = new SandboxSqlite().Run(saved, [], ["select count(*) from accounts"], "");
        Assert.Equal(("2\n", ""), (again.Output, again.Error));
    }

    [Fact]
    public void A_table_that_cannot_be_saved_is_refused() => Assert.NotEqual(0, Run("create virtual table f using fts5(a)").Code);
}
