using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;

namespace VeyraLabs.Api.Services;

/// <summary>What the learner wrote down about their own change after a job. Never graded.</summary>
public sealed record ChangeRecord(string Wrong, string Changed, string Checked, string Undo, DateTimeOffset SavedAt);

public sealed record ChangeRecordText(string Wrong, string Changed, string Checked, string Undo);

public sealed record ChangeRecordEntry(string AttemptId, string Title, DateTimeOffset EndedAt, ChangeRecord Record);

/// <summary>Null when nothing has been written yet.</summary>
public sealed record ChangeRecordView(ChangeRecord? Record);

public static class ChangeRecords
{
    public const int Longest = 4000;

    /// <summary>A record is written about work of your own that is finished, on a machine that could be changed.</summary>
    private static AttemptRecord Finished(Store store, string id)
    {
        var attempt = store.FindAttempt(id) ?? throw new LabException("There is no such attempt.", 404);
        if (attempt.Status != "completed" || InvestigationKind.Find(attempt.ExerciseId) is not null)
            throw new LabException("Finish the job first. Then write its change record.", 409);
        return attempt;
    }

    public static ChangeRecord Save(Store store, string id, ChangeRecordText text)
    {
        Finished(store, id);
        string[] fields = [text.Wrong?.Trim() ?? "", text.Changed?.Trim() ?? "", text.Checked?.Trim() ?? "", text.Undo?.Trim() ?? ""];
        if (fields.All(f => f.Length == 0)) throw new LabException("Write something in at least one box.");
        if (fields.Any(f => f.Length > Longest)) throw new LabException($"Keep each box under {Longest} characters.");
        var record = new ChangeRecord(fields[0], fields[1], fields[2], fields[3], DateTimeOffset.UtcNow);
        store.SaveChangeRecord(id, record);
        return record;
    }

    /// <summary>Every record, the latest job first.</summary>
    public static ChangeRecordEntry[] List(Store store, ExerciseLibrary library)
    {
        var records = store.ChangeRecords();
        return [.. store.Attempts().Where(a => records.ContainsKey(a.Id)).OrderByDescending(a => a.EndedAt)
            .Select(a => new ChangeRecordEntry(a.Id, library.Find(a.ExerciseId) is { } definition
                ? ExerciseLibrary.Instantiate(definition, a.Seed).Title : a.ExerciseId, a.EndedAt ?? a.StartedAt, records[a.Id]))];
    }

    public static void MapChangeRecords(this IEndpointRouteBuilder api)
    {
        api.MapGet("/records", (Store store, ExerciseLibrary library) => List(store, library));
        api.MapGet("/attempts/{id}/record", (string id, Store store) => new ChangeRecordView(store.FindChangeRecord(id)));
        api.MapPut("/attempts/{id}/record", (string id, ChangeRecordText text, Store store) => new ChangeRecordView(Save(store, id, text)));
    }
}
