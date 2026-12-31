using VeyraLabs.Api.Data;

namespace VeyraLabs.Api.Services;

public sealed record AwayRequest(bool Away);
/// <summary>All the time away from an attempt so far.</summary>
public sealed record AwayTotal(int Seconds);

// The clock of an attempt stops while its page is out of sight.
public sealed partial class AttemptService
{
    public AwayTotal SetAway(string id, bool away)
    {
        var attempt = store.FindAttempt(id) ?? throw new LabException("Attempt not found.", 404);
        if (ClockCanStop(attempt))
        {
            if (away) store.LeftSight(id, DateTimeOffset.UtcNow);
            else store.BackInSight(id, DateTimeOffset.UtcNow);
        }
        return new(store.FindAttempt(id)!.AwaySeconds);
    }

    // A mock exam runs on as the real one does. A real VM is worked in its own window, which covers this one.
    private bool ClockCanStop(AttemptRecord attempt) =>
        attempt is { Status: "active", LabId: null, Untimed: false } && library.Find(attempt.ExerciseId)?.Exam is null;
}
