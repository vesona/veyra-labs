using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>
/// The Privacy and data page lists every address the app goes to (web/src/lib/online.json). A new address in the code
/// fails here until it is listed there, or named below as one that is never contacted.
/// </summary>
public sealed partial class OnlineAddressTests
{
    // Written into the practice worlds or into a file format. Nothing is ever sent to these.
    private static readonly string[] NeverContacted = ["www.microsoft.com", "www.w3.org"];

    // Lessons, questions and tasks cite their sources as text.
    private static readonly string[] Skipped = ["Content", "bin", "obj", "wwwroot", "Learning", "Questions", "Mine", "mine"];

    [Fact]
    public void Every_address_in_the_code_is_on_the_privacy_page()
    {
        var root = Repository();
        using var list = JsonDocument.Parse(File.ReadAllText(Path.Combine(root, "web/src/lib/online.json")));
        var listed = list.RootElement.EnumerateArray().Select(e => e.GetProperty("host").GetString()!).ToHashSet();

        var files = new[] { "src/VeyraLabs.Api", "web/src" }
            .SelectMany(folder => Directory.EnumerateFiles(Path.Combine(root, folder), "*", SearchOption.AllDirectories))
            .Where(f => Path.GetExtension(f) is ".cs" or ".ts" or ".tsx" or ".css" || IsExercise(f))
            .Where(f => !Path.GetRelativePath(root, f).Split('\\', '/').SkipLast(1).Any(part => Skipped.Contains(part) && !IsExercise(f)));

        // Software an exercise needs names where it comes from without a scheme, as container images do.
        var sources = Directory.EnumerateFiles(Path.Combine(root, "src/VeyraLabs.Api/RealTools/Software"), "*.software.json")
            .Select(f => (File: f, Host: JsonNode.Parse(File.ReadAllText(f))!["from"]!.GetValue<string>().Split('/')[0]))
            .Where(s => !listed.Contains(s.Host)).Select(s => $"{s.Host} in {Path.GetFileName(s.File)}");

        var unlisted = files.SelectMany(f => Address().Matches(File.ReadAllText(f))
                .Select(m => m.Groups[1].Value.TrimEnd('.').ToLowerInvariant())
                .Where(host => !listed.Contains(host) && !NeverContacted.Contains(host) && !Pretend(host))
                .Select(host => $"{host} in {Path.GetRelativePath(root, f)}"))
            .Concat(sources).Distinct().ToArray();

        Assert.True(unlisted.Length == 0, "Add these to web/src/lib/online.json, so the Privacy and data page lists them:\n" + string.Join('\n', unlisted));
    }

    // What the exercises on real machines download.
    private static bool IsExercise(string file) =>
        file.EndsWith(".real.json", StringComparison.Ordinal) || file.EndsWith(".software.json", StringComparison.Ordinal);

    // This computer, names that can never be on the internet (web-1, shop.example) and the ranges kept for examples.
    private static bool Pretend(string host) =>
        !host.Contains('.') || host.EndsWith(".example", StringComparison.Ordinal) || host.StartsWith("127.", StringComparison.Ordinal)
        || host.StartsWith("192.0.2.", StringComparison.Ordinal) || host.StartsWith("198.51.100.", StringComparison.Ordinal);

    // A host written out in full. One that is filled in while the app runs, such as https://${name}, cannot be listed.
    [GeneratedRegex(@"https?://([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.?)(?=[/:""'` )\\,?#<\r\n]|$)")]
    private static partial Regex Address();

    private static string Repository()
    {
        for (var folder = new DirectoryInfo(AppContext.BaseDirectory); folder is not null; folder = folder.Parent)
            if (File.Exists(Path.Combine(folder.FullName, "VeyraLabs.slnx"))) return folder.FullName;
        throw new InvalidOperationException("The repository folder was not found.");
    }
}
