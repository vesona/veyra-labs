namespace VeyraLabs.Api.Labs.Provisioning;

/// <summary>A ready choice of VM, for someone who does not know what to ask for. It needs no AI model.</summary>
public sealed record VmPreset(string Id, string Title, string About, VmRequest Request);

/// <summary>
/// The ready choices. Each goes through <see cref="VmPolicy"/> like a model's plan, so a computer with less to spare
/// gets a smaller VM. The first is the recommended one.
/// </summary>
public static class VmPresets
{
    public static readonly IReadOnlyList<VmPreset> All =
    [
        // The app's Linux problems and projects run in containers that copy this VM. Beyond what every lab gets, they
        // use nftables, cron and logrotate. No web server: it would hold port 80 in every one of those containers.
        Preset("practice", "General practice server", "For the app's Linux problems and projects.",
            2048, 2, 20, "cron", "logrotate", "nftables"),
        Preset("web", "Web server", "nginx, to serve pages and stand in front of other programs.",
            1024, 1, 12, "nginx"),
        Preset("database", "Database server", "PostgreSQL and SQLite, to practice queries, users and backups.",
            2048, 2, 20, "postgresql", "sqlite3"),
        Preset("containers", "Container host", "Docker, to build and run containers of your own.",
            2048, 2, 20, "docker.io"),
    ];

    public static VmPreset Get(string id) => All.FirstOrDefault(p => p.Id == id) ?? throw new LabException("Unknown VM choice.", 404);

    private static VmPreset Preset(string id, string title, string about, int memoryMb, int cpus, int diskGb, params string[] packages) =>
        new(id, title, about, new VmRequest(id, about, memoryMb, cpus, diskGb, 0, packages, [], []));
}
