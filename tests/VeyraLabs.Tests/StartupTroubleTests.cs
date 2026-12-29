using Microsoft.Data.Sqlite;
using VeyraLabs.Api;

namespace VeyraLabs.Tests;

public sealed class StartupTroubleTests
{
    [Theory]
    [InlineData(8)]
    [InlineData(10)]
    [InlineData(13)]
    [InlineData(14)]
    public void A_database_that_cannot_be_written_is_explained(int code)
    {
        var message = StartupTrouble.Message(new SqliteException("no room", code), "/data");
        Assert.Contains("/data", message);
        Assert.Contains("disk is not full", message);
        Assert.Contains("Nothing was deleted", message);
    }

    [Fact]
    public void A_damaged_database_is_said_to_be_damaged()
    {
        Assert.Contains("damaged", StartupTrouble.Message(new SqliteException("file is not a database", 26), "/data"));
        Assert.Contains("damaged", StartupTrouble.Message(new SqliteException("malformed", 11), "/data"));
    }

    [Fact]
    public void A_folder_that_cannot_be_written_is_explained()
    {
        Assert.NotNull(StartupTrouble.Message(new IOException("Read-only file system"), "/data"));
        Assert.NotNull(StartupTrouble.Message(new UnauthorizedAccessException("denied"), "/data"));
    }

    [Fact]
    public void A_taken_address_is_not_blamed_on_the_folder()
    {
        var message = StartupTrouble.Message(new IOException("Failed to bind", new Microsoft.AspNetCore.Connections.AddressInUseException("in use")), "/data");
        Assert.Contains("another program is using its address", message);
        Assert.DoesNotContain("/data", message);
    }

    [Fact]
    public void Any_other_failure_is_left_to_be_reported_in_full()
    {
        Assert.Null(StartupTrouble.Message(new InvalidOperationException("a fault in the app"), "/data"));
        Assert.Null(StartupTrouble.Message(new SqliteException("a mistake in a query", 1), "/data"));
    }

    [Fact]
    public void A_full_disk_while_running_is_named_and_nothing_else_is()
    {
        Assert.Contains("disk is full", StartupTrouble.WhileRunning(new SqliteException("database or disk is full", 13)));
        Assert.Null(StartupTrouble.WhileRunning(new SqliteException("database is locked", 5)));
        Assert.Null(StartupTrouble.WhileRunning(new InvalidOperationException()));
    }
}
