using System.Text.RegularExpressions;
using Xunit;

namespace VeyraLabs.Tests;

public class SpellingTests
{
    // Common British spellings. `{colour}` and `"colour"` alone are names, not text. parted itself writes "unrecognised".
    private static readonly Regex British = new(
        @"(?<!\{)(?<!""(?=\w+""))(colour|neighbour|grey|licence|practis|labelled|defence|(?<!un)recognis|organis(?!m)|authoris|prioritis|synchronis|capitalis|realise|travelled)",
        RegexOptions.IgnoreCase);

    [Theory]
    [InlineData("Learning/Content")]
    [InlineData("Questions")]
    [InlineData("Exercises/Content")]
    public void Text_a_learner_reads_uses_American_spelling(string folder)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "../../../../..", "src", "VeyraLabs.Api", folder);
        var found = Directory.GetFiles(path).Where(file => Path.GetExtension(file) is ".json" or ".txt")
            .SelectMany(file => British.Matches(File.ReadAllText(file)).Select(word => $"{Path.GetFileName(file)}: {word.Value}"));
        Assert.Empty(found);
    }
}
