namespace VeyraLabs.Tests;

/// <summary>The temporary folder a test kept its data in.</summary>
internal static class TestFolder
{
    /// <summary>
    /// Deletes it at the end of a test. Windows refuses to delete a file that anything still holds, and the app can close
    /// before its last handle is let go: a kept database connection, or a scanner reading a file that was just written. So
    /// the kept ones are closed here, and it is tried again for up to five seconds.
    /// </summary>
    public static void Remove(string folder)
    {
        for (var tries = 1; Directory.Exists(folder); tries++)
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            try { Directory.Delete(folder, recursive: true); }
            catch (Exception held) when (held is IOException or UnauthorizedAccessException && tries < 50) { Thread.Sleep(100); }
        }
    }
}
