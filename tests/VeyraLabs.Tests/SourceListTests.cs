using System.Text.Json;
using VeyraLabs.Api.Drills;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>The lists in sources/ share one format, described in docs/agents/testing.md.</summary>
public class SourceListTests
{
    private static readonly string[] Ways = ["read", "run", "worked out", "advice", "not checked"];

    public static TheoryData<string> Lists => [.. Directory.EnumerateFiles(Path.Combine(Repository(), "sources"), "*.json").Select(f => Path.GetFileName(f)!)];

    [Theory]
    [MemberData(nameof(Lists))]
    public void A_list_of_sources_names_content_that_exists_and_says_how_each_claim_was_checked(string name)
    {
        using var file = JsonDocument.Parse(File.ReadAllText(Path.Combine(Repository(), "sources", name)));
        var list = file.RootElement;
        Assert.True(DateOnly.TryParse(list.GetProperty("checked").GetString(), out _));
        Assert.NotEqual(0, list.GetProperty("claims").GetArrayLength());

        var wrong = new List<string>();
        foreach (var claim in list.GetProperty("claims").EnumerateArray())
        {
            var text = Text(claim, "claim");
            if (text is null) wrong.Add($"No claim: {claim}");
            if (!Exists(Text(claim, "for"))) wrong.Add($"{Text(claim, "for")} does not exist: {text}");
            if (!Ways.Contains(Text(claim, "how"))) wrong.Add($"{Text(claim, "how")} is not a way of checking: {text}");
            if (Text(claim, "how") == "read" && Text(claim, "source") is null && Text(claim, "note") is null) wrong.Add($"Read, but not where: {text}");
            string?[] pages = [Text(claim, "source"), .. claim.TryGetProperty("also", out var also) ? also.EnumerateArray().Select(a => a.GetString()) : []];
            wrong.AddRange(pages.Where(p => p?.StartsWith("https://", StringComparison.Ordinal) == false).Select(p => $"Not a web address: {p}"));
        }
        foreach (var part in new[] { "changes", "unchecked" })
            if (list.TryGetProperty(part, out var entries))
                wrong.AddRange(entries.EnumerateArray().Select(e => Text(e, "for")).Where(f => f is not null && !Exists(f)).Select(f => $"{f} does not exist, in {part}"));
        Assert.Empty(wrong);
    }

    private static string AlertRules => string.Concat(new[] { "Alerts.cs", "Tuning.cs" }.Select(f => File.ReadAllText(Path.Combine(Repository(), "src/VeyraLabs.Api/Soc", f))));

    private static string? Text(JsonElement entry, string name) =>
        entry.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && value.GetString() is { Length: > 0 } text ? text : null;

    /// <summary>Whether a name such as lesson/cron or job/noc-dark is something in the app.</summary>
    private static bool Exists(string? named)
    {
        if (named?.Split('/', 2) is not [var kind, var id]) return false;
        return kind switch
        {
            "lesson" => File.Exists(Path.Combine(Repository(), "src/VeyraLabs.Api/Learning/Content", $"{id}.lesson.json")),
            "problem" or "project" => File.Exists(Path.Combine(Repository(), "src/VeyraLabs.Api/Exercises/Content", $"{id}.exercise.json")),
            "question" => QuestionBank.All.Any(q => q.Id == id || q.Id == "bank." + id),
            "job" => PlaceJobs.All.Any(j => j.Id == id),
            "drill" => Drills.All.Any(d => d.Id == id),
            "investigation" => InvestigationKind.All.Any(k => k.Id == id),
            // A rule that raises alerts in a shift, or one the learner tunes.
            "alert" => AlertRules.Contains($"\"{id}\"", StringComparison.Ordinal),
            // What can be done about an attack in a shift, and the lines its grading has.
            "response" => id is "isolate" or "block" or "reset" or "end" or "kept" or "stopped" or "collateral",
            _ => false,
        };
    }

    private static string Repository() => SavedDataTests.Repository();
}
