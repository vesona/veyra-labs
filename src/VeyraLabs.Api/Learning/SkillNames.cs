namespace VeyraLabs.Api.Learning;

/// <summary>
/// One topic has one name. Until 0.6.8 the same topic could be called "users", "user accounts" and "groups", and each
/// was a row of its own under Progress. Content uses the names on the left. Saved answers, results and made problems
/// may still carry an older one, so they are read through <see cref="Now(string)"/>.
/// </summary>
public static class SkillNames
{
    /// <summary>The name in use, and the narrower or older ones that belong to it.</summary>
    public static readonly IReadOnlyDictionary<string, string[]> Joined = new Dictionary<string, string[]>
    {
        ["users-groups"] = ["users", "groups", "user accounts", "password aging", "sudo", "shells", "default settings"],
        ["linux-permissions"] = ["permissions", "umask"],
        ["storage"] = ["disk-space", "filesystems", "partitions", "swap"],
        ["systemd"] = ["services", "boot-process", "systems", "time", "chrony"],
        ["processes"] = ["signals", "priority", "tuned"],
        ["scheduling"] = ["cron", "at", "timers", "systemd timers"],
        ["log-analysis"] = ["logs", "journal"],
        ["packages"] = ["dnf", "rpm", "repositories", "updates", "flatpak"],
        ["shell"] = ["files", "linux-files", "links", "find", "grep", "regular expressions", "redirection", "tar", "archives", "compression",
            "documentation", "man"],
        ["scripting"] = ["shell scripts", "scripts", "loops", "conditions", "command substitution"],
        ["ssh"] = ["sshd", "keys", "file transfer"],
        ["networking"] = ["routing", "nat", "access-lists"],
        ["vulnerability-management"] = ["patching"],
    };

    /// <summary>These said how the work is done, not what it is about. They count only where nothing else was named.</summary>
    public static readonly string[] Dropped = ["troubleshooting", "automation", "testing", "gpg"];

    /// <summary>Topics whose questions were once asked under a broader one. A model's rewording of such a question still says so.</summary>
    public static readonly IReadOnlyDictionary<string, string[]> AskedUnder = new Dictionary<string, string[]>
    {
        ["scripting"] = ["shell"],
        ["ssh"] = ["networking", "authentication"],
    };

    private static readonly Dictionary<string, string> Current =
        Joined.SelectMany(j => j.Value.Select(old => (Old: old, Now: j.Key))).ToDictionary(p => p.Old, p => p.Now);

    /// <summary>What a saved name is called now.</summary>
    public static string Now(string name) => Current.GetValueOrDefault(name, name);

    /// <summary>The same for a list: each topic once, in the order given.</summary>
    public static string[] Now(string[] names)
    {
        var now = names.Select(Now).Distinct().ToArray();
        var topics = now.Except(Dropped).ToArray();
        return topics.Length > 0 ? topics : now;
    }
}
