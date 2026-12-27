namespace VeyraLabs.Api;

/// <summary>
/// Where another program is. Started by name alone, Windows also looks in the folder the app happens to have been
/// started from, such as Downloads, where anything may have been put under that name.
/// </summary>
public static class Programs
{
    /// <summary>The full path from the folders in PATH, or null. Entries that are relative to somewhere are skipped.</summary>
    public static string? Find(string name, string? path = null)
    {
        var file = OperatingSystem.IsWindows() ? name + ".exe" : name;
        return (path ?? Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .Select(folder => folder.Trim('"'))
            .Where(Path.IsPathFullyQualified)
            .Select(folder => Path.Combine(folder, file))
            .FirstOrDefault(File.Exists);
    }
}
