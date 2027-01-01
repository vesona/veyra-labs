using System.Text.Json;
using System.Text.RegularExpressions;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>Rules for every lesson, question and problem file as it is written.</summary>
public class ContentFileTests
{
    // Common British spellings. `{colour}`, `"colour"` alone and `|licences` are names, not text. parted itself writes "unrecognised".
    private static readonly Regex British = new(
        @"(?<![{|])(?<!""(?=\w+""))(colour|neighbour|grey|licence|practis|labelled|defence|(?<!un)recognis|organis(?!m)|authoris|prioritis|synchronis|capitalis|realise|travelled)",
        RegexOptions.IgnoreCase);

    [Theory]
    [InlineData("Learning/Content")]
    [InlineData("Questions")]
    [InlineData("Exercises/Content")]
    public void Text_a_learner_reads_uses_American_spelling(string folder)
    {
        var found = Files(folder)
            .SelectMany(file => British.Matches(File.ReadAllText(file)).Select(word => $"{Path.GetFileName(file)}: {word.Value}"));
        Assert.Empty(found);
    }

    // Of a name written twice only the last counts, so the first would be lost without a word.
    [Theory]
    [InlineData("Learning/Content")]
    [InlineData("Exercises/Content")]
    public void A_file_gives_each_name_once(string folder)
    {
        var options = new JsonDocumentOptions { AllowDuplicateProperties = false, CommentHandling = JsonCommentHandling.Skip };
        var twice = Files(folder).Where(file => Path.GetExtension(file) == ".json").Where(file =>
        {
            try { JsonDocument.Parse(File.ReadAllText(file), options).Dispose(); return false; }
            catch (JsonException) { return true; }
        });
        Assert.Empty(twice.Select(Path.GetFileName));
    }

    private static IEnumerable<string> Files(string folder) =>
        Directory.GetFiles(Path.Combine(AppContext.BaseDirectory, "../../../../..", "src", "VeyraLabs.Api", folder))
            .Where(file => Path.GetExtension(file) is ".json" or ".txt");
}
