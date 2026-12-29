using Microsoft.AspNetCore.Connections;
using Microsoft.Data.Sqlite;

namespace VeyraLabs.Api;

/// <summary>What to say when the app cannot start because of its data folder (a full disk, a folder that cannot be
/// written to, or a damaged database) or because its address is taken. A few plain lines, where the program would otherwise end in a page of code.</summary>
public static class StartupTrouble
{
    // The numbers SQLite gives for a database it may not write, read, open or understand, and for a full disk.
    private const int ReadOnly = 8, InputOutput = 10, Corrupt = 11, Full = 13, CannotOpen = 14, NotADatabase = 26;

    public static void Explain(string dataDirectory) => AppDomain.CurrentDomain.UnhandledException += (_, unhandled) =>
    {
        if (unhandled.ExceptionObject is not Exception problem || Message(problem, dataDirectory) is not { } message) return;
        Console.Error.WriteLine(message);
        Environment.Exit(1);
    };

    /// <summary>What to answer when something could not be saved because the disk is full, or nothing for any other
    /// failure. The app is running by then, and carries on once there is room.</summary>
    public static string? WhileRunning(Exception problem) => problem is SqliteException { SqliteErrorCode: Full }
        ? "The disk is full, so that was not saved. Free some space, then try again." : null;

    /// <summary>The message for a failure to do with the data or with the app's address, or nothing for any other.</summary>
    public static string? Message(Exception problem, string dataDirectory)
    {
        // This is an IOException too, and has nothing to do with the folder.
        if (problem is IOException { InnerException: AddressInUseException })
            return $"""
                Veyra Labs could not start, because another program is using its address.
                Close that program, or start Veyra Labs on another port: add --urls=http://localhost:5181
                The system said: {problem.Message}
                """;
        var advice = problem switch
        {
            SqliteException { SqliteErrorCode: Corrupt or NotADatabase } =>
                "The saved data there is damaged. Keep a copy of the folder before you change anything in it.",
            SqliteException { SqliteErrorCode: ReadOnly or InputOutput or Full or CannotOpen } or IOException or UnauthorizedAccessException =>
                "Check that the disk is not full and that you may write to the folder, then start it again.",
            _ => null,
        };
        return advice is null ? null : $"""
            Veyra Labs could not start, because of a problem with its data folder:
            {dataDirectory}
            {advice}
            Nothing was deleted. The system said: {problem.Message}
            """;
    }
}
