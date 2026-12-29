using VeyraLabs.Api.Data;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Investigations;

/// <summary>An investigation's steps are its searches: what was asked of the logs, and what that brought on screen.</summary>
public static class SearchSteps
{
    /// <summary>Searches this close together, one typed on from the other, are one search still being typed.</summary>
    private static readonly TimeSpan Typing = TimeSpan.FromSeconds(4);
    private const string Showed = "Showed the evidence for question ";

    public static void Keep(Store store, string attemptId, CaseFile file, LogQuery query, LogPage page)
    {
        // Turning a page or jumping to a record is the same search seen further.
        if (query.Offset > 0 || !string.IsNullOrEmpty(query.Around)) return;
        var asked = Said(query);
        if (asked.Length == 0) return;
        var steps = store.Steps(attemptId);
        var last = steps.LastOrDefault();
        var typing = last is not null && DateTimeOffset.UtcNow - last.At < Typing && SameSearch(last.Did, asked);
        var seen = (typing ? steps[..^1] : steps).SelectMany(s => s.Fixed).ToHashSet();
        var shown = page.Events.Select(e => e.Id).ToHashSet();
        var found = file.Questions.Select((q, i) => (Label: Showed + (i + 1), Here: q.Evidence.Any(shown.Contains)))
            .Where(q => q.Here && !seen.Contains(q.Label)).Select(q => q.Label).ToArray();
        var step = new JobStep(DateTimeOffset.UtcNow, JobSteps.Shorten(asked), [page.Total == 1 ? "1 record" : $"{page.Total} records"], found, []);
        if (typing) store.ReplaceLastStep(attemptId, step);
        else if (last?.Did != step.Did) store.AddStep(attemptId, step);
    }

    private static string Said(LogQuery q) => string.Join(" · ", new[]
    {
        q.Source, q.Host, q.EventId is { } id ? $"event {id}" : null, string.IsNullOrWhiteSpace(q.Text) ? null : $"“{q.Text.Trim()}”",
        string.IsNullOrEmpty(q.GroupBy) ? null : $"counted by {q.GroupBy}",
    }.Where(part => !string.IsNullOrEmpty(part)));

    private static bool SameSearch(string before, string now)
    {
        var (a, b) = (before.TrimEnd('”'), now.TrimEnd('”'));
        return a.StartsWith(b, StringComparison.Ordinal) || b.StartsWith(a, StringComparison.Ordinal);
    }

    // What a record without an event ID can be searched by. Linux and network records have none.
    private static readonly string[] Searchable = ["Program", "IpAddress", "User", "DestinationAddress", "sourceAddress", "query"];

    /// <summary>
    /// A computer and an event ID, or for a record with no event ID a computer and one or two fields, where filtering
    /// to them brings the record onto the first page.
    /// </summary>
    public static string? WayTo(LogEvent[] events, LogEvent record)
    {
        if (record.EventId != 0)
            return Way(events, record, record.EventId, null, $"Filter to {record.Host} and event ID {record.EventId}.");
        var terms = Searchable.Select(name => record.Fields.FirstOrDefault(f => f.Name == name))
            .Where(f => f?.Value is { Length: > 0 } v && v != "-" && !v.Contains(' '))
            .Select(f => $"{f!.Name}={f.Value}").ToArray();
        var searches = terms.Concat(terms.SelectMany((first, i) => terms.Skip(i + 1).Select(second => $"{first} {second}")));
        // The search that leaves the fewest records to read, and of those the shortest.
        return searches.Select(text => (Text: text, Page: InvestigationService.Search(events, new(null, record.Host, null, text, null, 0))))
            .Where(s => s.Page.Events.Any(e => e.Id == record.Id))
            .OrderBy(s => s.Page.Total).ThenBy(s => s.Text.Length)
            .Select(s => Way(events, record, null, s.Text, $"Filter to {record.Host} and search for {s.Text}."))
            .FirstOrDefault();
    }

    private static string? Way(LogEvent[] events, LogEvent record, int? eventId, string? text, string how)
    {
        var page = InvestigationService.Search(events, new(null, record.Host, eventId, text, null, 0));
        return page.Events.Any(e => e.Id == record.Id)
            ? $"{how} That leaves {(page.Total == 1 ? "this one record" : $"{page.Total} records, with this one among them")}."
            : null;
    }
}
