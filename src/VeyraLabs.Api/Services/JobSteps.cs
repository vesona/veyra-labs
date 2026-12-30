using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

/// <summary>
/// One command the learner ran on a simulated server, and what it caused. Nothing here is graded: it is read back in the
/// review after the job.
/// </summary>
/// <param name="Changes">What is different on the machine afterwards. Empty for a command that only looked.</param>
/// <param name="Fixed">Checks that passed after this command and not before it.</param>
/// <param name="Broke">Checks that passed before this command and not after it.</param>
public sealed record JobStep(DateTimeOffset At, string Did, string[] Changes, string[] Fixed, string[] Broke);

/// <summary>Works out what a command caused, by comparing the machine before and after it.</summary>
public static class JobSteps
{
    public const int Most = 300;
    private const int Longest = 300, Listed = 5;

    /// <summary>What is different between two states of a machine, in words. Logs are left out: nearly everything writes one.</summary>
    public static string[] Changes(SimState before, SimState after)
    {
        var said = new List<string>();
        Service(said, LabService.Unit, (before.Active, before.Enabled, before.Failed), (after.Active, after.Enabled, after.Failed));
        if (before.Active && after.Active && before.ListeningPort != after.ListeningPort)
            said.Add($"{LabService.Unit} now listens on port {after.ListeningPort}");
        Service(said, BackupJob.Name + ".timer", (before.TimerActive, before.TimerEnabled, false), (after.TimerActive, after.TimerEnabled, false));
        foreach (var (name, unit) in after.Units ?? [])
            if (before.Units?.GetValueOrDefault(name) is { } was)
                Service(said, name, (was.Active, was.Enabled, was.Failed), (unit.Active, unit.Enabled, unit.Failed));

        var (had, has) = (Users(before), Users(after));
        said.AddRange(has.Except(had).Select(u => $"New user {u}"));
        said.AddRange(had.Except(has).Select(u => $"Removed the user {u}"));
        Members(said, before.Groups, after.Groups);
        Flags(said, before.LockedUsers, after.LockedUsers, "locked", "unlocked");
        Flags(said, before.ExpiredUsers, after.ExpiredUsers, "password expired", "password no longer expired");
        foreach (var (user, shell) in after.UserShells ?? [])
            if (before.UserShells?.GetValueOrDefault(user) != shell) said.Add($"Login shell of {user}: {shell}");
        if ((before.AccountExpiry ?? []).Count != (after.AccountExpiry ?? []).Count
            || (after.AccountExpiry ?? []).Any(a => before.AccountExpiry?.GetValueOrDefault(a.Key) != a.Value))
            said.Add("Changed when an account expires");
        Accounts(said, before, after);

        said.AddRange(Kept(before, after));
        bool New(string folder) => after.Files.TryGetValue(folder, out var f) && f.IsDirectory && !before.Files.ContainsKey(folder);
        foreach (var (path, file) in after.Files)
        {
            if (Ignored(path)) continue;
            var kind = file.IsDirectory ? "folder" : "file";
            if (!before.Files.TryGetValue(path, out var was))
            {
                // What comes with a new folder is not listed again.
                if (path.LastIndexOf('/') is var end && (end <= 0 || !New(path[..end]))) said.Add($"New {kind} {path}");
                continue;
            }
            if (was.Content != file.Content || was.Link != file.Link) said.Add($"Changed {path}");
            if (was.Mode != file.Mode) said.Add($"Permissions of {path}: {Mode(was.Mode)} to {Mode(file.Mode)}");
            if (was.Owner != file.Owner || was.Group != file.Group) said.Add($"Owner of {path}: {was.Owner}:{was.Group} to {file.Owner}:{file.Group}");
            if (was.Label != file.Label) said.Add($"SELinux label of {path} changed");
        }
        said.AddRange(before.Files.Keys.Where(p => !after.Files.ContainsKey(p) && !Ignored(p)).Select(p => $"Removed {p}"));
        foreach (var (name, peer) in after.Peers ?? [])
            if (before.Peers?.GetValueOrDefault(name) is { } was) said.AddRange(Changes(was, peer).Select(c => $"On {name}: {c}"));

        // A copy of a whole folder would otherwise fill the review.
        return said.Count <= Listed ? [.. said] : [.. said.Take(Listed), $"and {said.Count - Listed} more changes"];
    }

    /// <summary>What the lists above do not hold, such as groups and passwords of the practice server: read from the account files.</summary>
    private static void Accounts(List<string> said, SimState before, SimState after)
    {
        foreach (var (path, what) in (ReadOnlySpan<(string, string)>)[("/etc/group", "group"), ("/etc/passwd", "account"), ("/etc/shadow", "password settings of")])
        {
            // A server has no account files until its first command, and then they are not news.
            if (!before.Files.TryGetValue(path, out var old) || !after.Files.TryGetValue(path, out var file) || old.Content == file.Content) continue;
            var (had, has) = (ByName(old.Content), ByName(file.Content));
            foreach (var name in had.Keys.Union(has.Keys))
            {
                var (was, now) = (had.GetValueOrDefault(name), has.GetValueOrDefault(name));
                if (was == now || said.Any(s => s.Split(' ', ':').Contains(name))) continue;
                said.Add(what != "group" || (was is not null && now is not null) ? $"Changed the {what} {name}" : was is null ? $"New group {name}" : $"Removed the group {name}");
            }
        }
    }

    private static Dictionary<string, string> ByName(string accounts)
    {
        var lines = new Dictionary<string, string>();
        foreach (var line in accounts.Split('\n', StringSplitOptions.RemoveEmptyEntries)) lines[line.Split(':')[0]] = line;
        return lines;
    }

    // Said in words by Accounts and the lists above, so that they are not told twice.
    private static bool Ignored(string path) => path.StartsWith("/var/log/", StringComparison.Ordinal)
        || path is "/run/selinux" or "/run/sysctl" || path.StartsWith("/run/selinux/", StringComparison.Ordinal) || path.StartsWith("/run/sysctl/", StringComparison.Ordinal)
        || path.StartsWith("/run/veyra/", StringComparison.Ordinal) || path.StartsWith("/var/lib/veyralab/", StringComparison.Ordinal)
        || path is "/etc/passwd" or "/etc/group" or "/etc/shadow" or "/etc/gshadow" or "/etc/subuid" or "/etc/subgid";

    private const string ActiveUnits = "/run/veyra/active/";

    // The practice server notes its running state in files of its own. These are the ones worth telling, in words.
    private static readonly (string Path, string Says)[] Notes =
    [
        ("/run/veyra/mounts", "What is mounted changed"), ("/run/veyra/nfs/", "What is mounted changed"), ("/run/veyra/swaps", "The swap in use changed"),
        ("/run/veyra/firewalld", "The running firewall changed"), ("/run/veyra/net/", "The running network settings changed"),
        ("/run/selinux/", "The running SELinux settings changed"), ("/run/sysctl/", "The running kernel settings changed"),
        ("/run/veyra/tuned", "The tuning profile changed"), ("/run/veyra/proc/", "The running programs changed"), ("/var/lib/veyralab/disks", "The disks changed"),
        ("/var/lib/veyralab/boots", "The server was restarted"),
    ];

    private static IEnumerable<string> Kept(SimState before, SimState after)
    {
        var changed = after.Files.Keys.Union(before.Files.Keys)
            .Where(p => before.Files.GetValueOrDefault(p)?.Content != after.Files.GetValueOrDefault(p)?.Content).ToArray();
        foreach (var path in changed.Where(p => p.StartsWith(ActiveUnits, StringComparison.Ordinal)))
            if (before.Files.ContainsKey(path) != after.Files.ContainsKey(path))
                yield return $"{path[ActiveUnits.Length..]} {(after.Files.ContainsKey(path) ? "started" : "stopped")}";
        foreach (var says in Notes.Where(n => changed.Any(p => p.StartsWith(n.Path, StringComparison.Ordinal))).Select(n => n.Says).Distinct()) yield return says;
    }

    private static string[] Users(SimState state) => state.Files.TryGetValue("/etc/passwd", out var file)
        ? [.. file.Content.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => l.Split(':')[0])] : [];

    private static string Mode(int mode) => Convert.ToString(mode, 8);

    private static void Service(List<string> said, string name, (bool Active, bool Enabled, bool Failed) was, (bool Active, bool Enabled, bool Failed) now)
    {
        if (was.Active != now.Active) said.Add(now.Active ? $"{name} started" : now.Failed ? $"{name} failed" : $"{name} stopped");
        else if (!was.Failed && now.Failed) said.Add($"{name} failed");
        if (was.Enabled != now.Enabled) said.Add(now.Enabled ? $"{name} now starts at boot" : $"{name} no longer starts at boot");
    }

    private static void Members(List<string> said, Dictionary<string, string[]>? before, Dictionary<string, string[]>? after)
    {
        foreach (var user in (before?.Keys ?? Enumerable.Empty<string>()).Union(after?.Keys ?? Enumerable.Empty<string>()))
        {
            var was = before?.GetValueOrDefault(user) ?? [];
            var now = after?.GetValueOrDefault(user) ?? [];
            said.AddRange(now.Except(was).Select(g => $"Added {user} to the group {g}"));
            said.AddRange(was.Except(now).Select(g => $"Removed {user} from the group {g}"));
        }
    }

    private static void Flags(List<string> said, Dictionary<string, bool>? before, Dictionary<string, bool>? after, string on, string off)
    {
        foreach (var (user, value) in after ?? [])
            if (value != (before?.GetValueOrDefault(user) ?? false)) said.Add($"{user}: {(value ? on : off)}");
    }

    /// <summary>A run of a script's checks, told against the runs before it.</summary>
    public static JobStep Run(JobStep[] earlier, CheckOutcome[] outcomes)
    {
        var passing = new HashSet<string>();
        foreach (var step in earlier)
        {
            passing.UnionWith(step.Fixed);
            passing.ExceptWith(step.Broke);
        }
        return new(DateTimeOffset.UtcNow, "Ran the checks", [$"{outcomes.Count(o => o.Passed)} of {outcomes.Length} pass"],
            [.. outcomes.Where(o => o.Passed && !passing.Contains(o.Label)).Select(o => o.Label)],
            [.. outcomes.Where(o => !o.Passed && passing.Contains(o.Label)).Select(o => o.Label)]);
    }

    public static string Shorten(string did) => did.Length <= Longest ? did : did[..Longest] + "…";

    public static (string[] Fixed, string[] Broke) Moved(CheckOutcome[] before, CheckOutcome[] after)
    {
        var pairs = before.Zip(after).ToArray();
        return ([.. pairs.Where(p => !p.First.Passed && p.Second.Passed).Select(p => p.Second.Label)],
            [.. pairs.Where(p => p.First.Passed && !p.Second.Passed).Select(p => p.Second.Label)]);
    }
}
