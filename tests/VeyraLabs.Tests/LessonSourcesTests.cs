using System.Text.Json;
using VeyraLabs.Api.Learning;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>The "Sources" list at the end of each lesson, from lesson-sources.json.</summary>
public class LessonSourcesTests
{
    [Fact]
    public void Every_entry_names_a_lesson_and_each_page_is_a_web_address_with_a_title()
    {
        using var stream = typeof(LessonSources).Assembly.GetManifestResourceStream("lesson-sources.json")!;
        using var file = JsonDocument.Parse(stream);
        var unknown = file.RootElement.GetProperty("lessons").EnumerateObject().Select(l => l.Name).Where(id => LessonLibrary.Find(id) is null);
        Assert.Empty(unknown);

        var pages = LessonLibrary.All.SelectMany(l => LessonSources.For(l.Id)).ToArray();
        Assert.NotEmpty(pages);
        Assert.All(pages, p => Assert.StartsWith("https://", p.Url));
        Assert.All(pages, p => Assert.NotEqual("", p.Title));
        // A few, not everything that was read.
        Assert.All(LessonLibrary.All, l => Assert.InRange(LessonSources.For(l.Id).Length, 0, 3));
        // The same manual from two sites reads as a mistake.
        Assert.All(LessonLibrary.All, l => Assert.Distinct(LessonSources.For(l.Id).Select(p => p.Title)));
    }
}
