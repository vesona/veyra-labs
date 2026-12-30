namespace VeyraLabs.Api.Learning;

/// <summary>A broad topic a learner would ask for, and the skills and categories that content names in it.</summary>
/// <param name="Names">Values of "skills" and "category" in content files.</param>
public sealed record SkillArea(string Id, string Name, string[] Names);

/// <summary>
/// The topics of "Find practice". A new skill or category goes into one of these lists, and a test names any that is
/// missing. A topic is shown only once something belongs to it, so one may be listed before its exercises exist.
/// How a skill is written on screen is in web/src/lib/api.ts (skillNames), needed only when its id does not read well.
/// </summary>
public static class SkillAreas
{
    /// <summary>In the order they are listed.</summary>
    public static readonly SkillArea[] All =
    [
        new("networking", "Networking",
            ["Networking", "networking", "name-resolution", "firewalld", "windows-dns", "windows-firewall", "vpn", "wireless", "access-lists", "nat", "routing"]),
        new("servers", "Servers and services",
            ["Services", "Service troubleshooting", "Processes", "Processes and ports", "Boot", "Linux administration", "Windows administration",
             "Remote management", "systemd", "processes", "services", "boot-process", "systems", "troubleshooting", "tuned", "signals", "priority",
             "ssh", "sshd", "keys", "file transfer", "time", "chrony", "windows-services", "windows-remoting", "virtualization"]),
        new("storage", "Storage and backups",
            ["Storage", "Backups", "storage", "filesystems", "lvm", "disk-space", "partitions", "swap", "windows-storage", "windows-shares", "backups"]),
        new("access", "Accounts and permissions",
            ["Permissions", "Users and groups", "User accounts", "Accounts", "linux-permissions", "permissions", "users-groups", "users", "groups",
             "user accounts", "password aging", "umask", "default settings", "sudo", "shells", "windows-accounts", "windows-permissions",
             "active-directory"]),
        new("security", "Security",
            ["Investigation", "Security", "Security hardening", "SELinux", "incident-response", "authentication", "selinux", "gpg", "hardening", "email-security"]),
        new("vulnerabilities", "Vulnerabilities and patching",
            ["Vulnerabilities", "vulnerabilities", "vulnerability-management", "patching"]),
        new("automation", "Scripting, Git and automation",
            ["Scripting", "Scheduled jobs", "Scheduled tasks", "Automation", "scheduling", "cron", "at", "timers", "systemd timers", "shell scripts", "scripts",
             "loops", "conditions", "command substitution", "windows-powershell", "windows-scheduling", "scripting", "automation", "git", "pipelines", "Git and pipelines", "apis", "debugging", "testing"]),
        new("commands", "Files and the command line",
            ["Files", "shell", "files", "linux-files", "links", "find", "grep", "regular expressions", "redirection", "tar", "archives",
             "compression", "documentation", "man"]),
        new("web", "Web servers and certificates",
            ["Web services", "Web server", "Certificates", "web-server", "windows-web", "certificates"]),
        new("logs", "Logs and monitoring",
            ["Logging", "Logs and monitoring", "log-analysis", "logs", "journal", "windows-logging", "monitoring"]),
        new("software", "Packages and updates",
            ["Packages", "packages", "dnf", "rpm", "repositories", "updates", "flatpak"]),
        new("containers", "Containers", ["Containers", "containers", "docker", "podman", "kubernetes"]),
        new("cloud", "Cloud", ["Cloud", "cloud", "cloud-networking", "cloud-storage", "cloud-identity", "infrastructure-as-code"]),
        new("databases", "Databases", ["Databases", "Database", "databases", "sql"]),
        new("support", "IT support and hardware",
            ["Support", "Change management", "support", "hardware", "change-management", "email"]),
    ];

    private static readonly Dictionary<string, string> ByName =
        All.SelectMany(a => a.Names.Select(name => (name, a.Id))).ToDictionary(p => p.name, p => p.Id, StringComparer.Ordinal);

    public static bool Knows(string name) => ByName.ContainsKey(name);

    /// <summary>The topics behind these names, each once, in the order given. Unknown names are left out.</summary>
    public static string[] Of(IEnumerable<string> names) =>
        [.. names.Select(n => ByName.GetValueOrDefault(n)).OfType<string>().Distinct()];
}
