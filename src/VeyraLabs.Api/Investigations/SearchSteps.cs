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

    /// <summary>A computer and an event ID, where filtering to both brings the record onto the first page.</summary>
    public static string? WayTo(LogEvent[] events, LogEvent record)
    {
        var page = InvestigationService.Search(events, new(null, record.Host, record.EventId, null, null, 0));
        return page.Events.Any(e => e.Id == record.Id)
            ? $"Filter to {record.Host} and event ID {record.EventId}. That leaves {(page.Total == 1 ? "this one record" : $"{page.Total} records, with this one among them")}."
            : null;
    }
}
