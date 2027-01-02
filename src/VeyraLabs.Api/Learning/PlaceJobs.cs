using VeyraLabs.Api.Data;

namespace VeyraLabs.Api.Learning;

/// <summary>
/// A job in a 3D place that is done by hand, so it has no attempt of its own. It counts toward skills like a problem of
/// the same difficulty. Its id is the one in the web's places list. A null system counts under every system.
/// </summary>
public sealed record PlaceJob(string Id, int Difficulty, string[] Skills, string? Os = null)
{
    /// <summary>Played again and again and scored out of 100, like a SOC shift, not just solved once.</summary>
    public bool Scored { get; init; }
    /// <summary>"vm", "ai" or nothing. See <see cref="Exercises.Needs"/>.</summary>
    public string? Needs { get; init; }
}

public static class PlaceJobs
{
    public static readonly PlaceJob[] All =
    [
        new("noc-shift", 3, ["networking"]) { Scored = true },
        new("noc-flapping", 1, ["networking"]) { Scored = true },
        new("noc-blackhole", 1, ["networking"]) { Scored = true },
        new("noc-newname", 1, ["networking"]) { Scored = true },
        new("noc-dark", 1, ["networking", "incident-response"]) { Scored = true },
        new("network-first", 1, ["networking"]),
        new("network-visitors", 2, ["networking"]),
        new("network-offices", 2, ["networking"]),
        new("network-repair", 3, ["networking"]),
        new("warehouse-outage", 2, ["networking"]),
        new("warehouse-bench", 2, ["networking"]),
        new("warehouse-ups", 2, ["networking"]),
        new("warehouse-switch", 3, ["networking"]),
        new("warehouse-router", 4, ["networking"]),
        new("secops-access", 2, ["authentication", "incident-response"]),
        new("secops-bay-box", 2, ["log-analysis", "incident-response"]),
        new("secops-scan", 4, ["vulnerability-management", "firewalld", "windows-shares"]),
        new("new-starter", 2, ["windows-accounts", "windows-permissions"], OperatingSystems.Windows),
        new("clinic-network", 3, ["networking", "windows-firewall"], OperatingSystems.Windows),
        new("clinic-backup", 3, ["windows-storage", "windows-scheduling"], OperatingSystems.Windows),
        // The practice Windows Server (web/src/winserver), one entry for each of its jobs.
        new("winserver-starters", 1, ["windows-accounts"], OperatingSystems.Windows),
        new("winserver-leaver", 2, ["windows-accounts"], OperatingSystems.Windows),
        new("winserver-hr-share", 2, ["windows-shares", "windows-permissions"], OperatingSystems.Windows),
        new("winserver-dhcp", 2, ["networking"], OperatingSystems.Windows),
        new("winserver-dns", 2, ["windows-dns", "networking"], OperatingSystems.Windows),
        new("winserver-policy", 2, ["windows-accounts", "windows-permissions"], OperatingSystems.Windows),
        new("winserver-backup", 2, ["windows-storage", "windows-scheduling"], OperatingSystems.Windows),
        new("winserver-sign-in", 1, ["windows-accounts"], OperatingSystems.Windows),
        new("winserver-cannot-save", 2, ["windows-shares", "windows-permissions"], OperatingSystems.Windows),
        new("winserver-time", 1, ["windows-services"], OperatingSystems.Windows),
        new("winserver-firewall", 2, ["windows-firewall"], OperatingSystems.Windows),
        // The practice AWS account (web/src/cloud), one entry for each of its jobs. It belongs to no operating system.
        new("cloud-role", 3, ["cloud-identity"]),
        new("cloud-brochures", 3, ["cloud-storage", "cloud-identity"]),
        new("cloud-network", 4, ["cloud-networking", "networking"]),
        new("cloud-repair", 4, ["cloud-networking", "networking"]),
        new("cloud-audit", 4, ["cloud-identity", "monitoring"]),
        new("cloud-secrets", 4, ["cloud-identity", "hardening"]),
        // Networks across several sites (web/src/networks).
        new("networks-floors", 3, ["networking"]),
        new("networks-spare", 3, ["networking"]),
        new("networks-edge", 4, ["networking"]),
        new("networks-rules", 3, ["networking"]),
        new("networks-publish", 3, ["networking"]),
        new("networks-tunnel", 4, ["vpn", "networking"]),
        new("networks-ring", 4, ["networking"]),
        new("networks-providers", 4, ["networking"]),
        // Security engineering on simulated Ubuntu servers (web/src/security).
        new("security-patch", 3, ["vulnerability-management"]),
        new("security-mail", 4, ["email-security"]),
        new("security-unpatched", 4, ["vulnerability-management", "incident-response"]),
        new("security-bounces", 4, ["email-security"]),
        new("security-guessing", 4, ["log-analysis", "hardening"]),
        new("security-leaver", 4, ["log-analysis", "hardening"]),
        new("hall-drive", 2, ["hardware"], OperatingSystems.Linux),
        new("hall-power", 2, ["hardware"], OperatingSystems.Linux),
        new("hall-shift", 3, ["hardware", "incident-response"], OperatingSystems.Linux),
    ];

    // A room job that is also a problem or an investigation earns that one's points, so the two never add up twice.
    private static readonly Dictionary<string, string> SameWork = new()
    {
        ["win-share-cannot-save"] = "win-share-cannot-save",
        ["win-account-blocked"] = "win-account-blocked",
        ["secops-beacon"] = "veyra.the-whole-break-in",
    };

    /// <summary>A solved job is kept with the lesson results, under this prefix.</summary>
    public const string Prefix = "job.";

    /// <summary>The score from which a scored job counts as done.</summary>
    public const int PassMark = 70;

    /// <summary>What a solved job earns points under, or null for one that is scored some other way.</summary>
    public static string? Counts(string job) => SameWork.GetValueOrDefault(job) ?? (All.Any(j => j.Id == job) ? Prefix + job : null);

    public static bool IsScored(string id) => All.Any(j => j.Scored && Prefix + j.Id == id);

    public static void MapPlaceJobs(this IEndpointRouteBuilder api) => api.MapPost("/places/jobs/{job}", (string job, int? score, Store store) =>
    {
        Solved(store, job, score);
        return Results.NoContent();
    });

    /// <summary>Records a solved job once, or each go at a scored one with its score. Other ids are ignored.</summary>
    public static void Solved(Store store, string job, int? score = null)
    {
        if (Counts(job) is null) return;
        if (IsScored(Prefix + job))
        {
            if (score is >= 0 and <= 100) store.AddLessonRun(new(Prefix + job, score.Value, 100, DateTimeOffset.UtcNow));
        }
        else if (!store.LessonRuns().Any(r => r.LessonId == Prefix + job))
            store.AddLessonRun(new(Prefix + job, 1, 1, DateTimeOffset.UtcNow));
    }
}
