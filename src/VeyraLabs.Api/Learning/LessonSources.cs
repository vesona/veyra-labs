using System.Text.Json;

namespace VeyraLabs.Api.Learning;

/// <summary>A page a lesson's facts were checked against, under the page's own title.</summary>
public sealed record SourcePage(string Url, string Title);

/// <summary>
/// The "Sources" list at the end of each lesson, read from lesson-sources.json: the addresses for each lesson, best
/// first, and the title of each address. tools/lesson-sources.mjs opens them all and writes the titles.
/// Only pages that a lesson was checked against belong there. A lesson with none shows no list.
/// </summary>
public static class LessonSources
{
    private static readonly Dictionary<string, SourcePage[]> Lessons = Load();

    public static SourcePage[] For(string lessonId) => Lessons.GetValueOrDefault(lessonId, []);

    private static Dictionary<string, SourcePage[]> Load()
    {
        using var stream = typeof(LessonSources).Assembly.GetManifestResourceStream("lesson-sources.json")!;
        using var file = JsonDocument.Parse(stream);
        var titles = file.RootElement.GetProperty("titles");
        return file.RootElement.GetProperty("lessons").EnumerateObject().ToDictionary(
            lesson => lesson.Name,
            lesson => lesson.Value.EnumerateArray().Select(url => url.GetString()!)
                .Select(url => new SourcePage(url, titles.GetProperty(url).GetString()!)).ToArray());
    }
}
