using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Data;

public sealed record LabRecord(string Id, string Name, string VmxPath, string Host, int Port, string User, string KeyPath,
    string Fingerprint, string MachineId, string BiosUuid, DateTimeOffset RegisteredAt)
{
    public string Os { get; init; } = OperatingSystems.Linux;
}

public sealed record AttemptRecord
{
    public required string Id { get; init; }
    public required string ExerciseId { get; init; }
    public required int ExerciseVersion { get; init; }
    public required int Seed { get; init; }
    /// <summary>Null means the simulated environment.</summary>
    public string? LabId { get; init; }
    /// <summary>preparing, active, paused (saved, but not on the VM), completed, abandoned or failed.</summary>
    public required string Status { get; init; }
    public required DateTimeOffset StartedAt { get; init; }
    public DateTimeOffset? EndedAt { get; init; }
    public string Hypothesis { get; init; } = "";
    public string Explanation { get; init; } = "";
    /// <summary>Chosen at the start: hints and checking work with nothing written.</summary>
    public bool WritingOptional { get; init; }
    public int Hints { get; init; }
    public int? Score { get; init; }
    public bool Resolved { get; init; }
    public int Xp { get; init; }
    public string ResultJson { get; init; } = "";
    public bool NeedsRestore { get; init; }
    /// <summary>Why the environment could not be set up, for failed attempts.</summary>
    public string Failure { get; init; } = "";
    /// <summary>The VMware snapshot holding a saved problem on a real VM. Empty when there is none.</summary>
    public string SaveName { get; init; } = "";
    public DateTimeOffset? SavedAt { get; init; }
    /// <summary>Whether the practice service was running when saved, because a saved VM starts up again from powered off.</summary>
    public bool SavedRunning { get; init; }
    /// <summary>The container inside the lab VM that holds this problem. Empty when it uses the whole VM or is simulated.</summary>
    public string Box { get; init; } = "";
    /// <summary>Chosen at the start: no clock, and no time recorded for it.</summary>
    public bool Untimed { get; init; }
    /// <summary>How long its page was out of sight, which is not time worked on it.</summary>
    public int AwaySeconds { get; init; }
    /// <summary>Set while its page is out of sight.</summary>
    public DateTimeOffset? AwaySince { get; init; }

    /// <summary>The time worked on a finished attempt.</summary>
    public TimeSpan Worked()
    {
        if (Untimed || EndedAt is not { } ended) return TimeSpan.Zero;
        // It can end while still away, when it is given up from another page.
        var stillAway = AwaySince is { } since && ended > since ? ended - since : TimeSpan.Zero;
        var worked = ended - StartedAt - TimeSpan.FromSeconds(AwaySeconds) - stillAway;
        return worked > TimeSpan.Zero ? worked : TimeSpan.Zero;
    }
}

/// <summary>Something done on an attempt and what came of it, for the History page.</summary>
public sealed record AttemptEvent(DateTimeOffset At, string Action, string Result, bool Failed);

public sealed record HintRecord(string AttemptId, int Level, DateTimeOffset RequestedAt);

public sealed record ChatSession(string Id, string Title, DateTimeOffset UpdatedAt);

public sealed record StoredMessage(long Seq, string Role, string Content, string Image, string DraftJson, DateTimeOffset At);
