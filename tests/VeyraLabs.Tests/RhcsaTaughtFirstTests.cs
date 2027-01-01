using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>A learner who follows the study plan meets the lesson before the task that needs it.</summary>
public class RhcsaTaughtFirstTests
{
    // What a solution contains, and the lessons that teach it. One of them must come on the task's day or earlier.
    // To cover a new tool, add a line.
    private static readonly (string Used, string[] TaughtIn)[] Tools =
    [
        ("tar -", ["rhcsa-archives"]),
        ("grep ", ["rhcsa-grep"]),
        ("info ", ["rhcsa-documentation"]),
        ("2>", ["rhcsa-redirection"]),
        ("gunzip", ["rhcsa-archives"]),
        ("useradd ", ["rhcsa-users"]),
        ("usermod -aG", ["rhcsa-groups"]),
        ("groupmod", ["rhcsa-groups"]),
        ("gpasswd", ["rhcsa-groups"]),
        ("sudo -u ", ["rhcsa-switching-users"]),
        ("/etc/sudoers.d", ["rhcsa-sudo"]),
        ("chmod ", ["rhcsa-permissions", "rhcsa-sudo"]),
        ("chmod 2", ["rhcsa-special-permissions"]),
        ("umask", ["rhcsa-default-permissions"]),
        ("#!/bin/bash", ["rhcsa-script-basics"]),
        ("\\ndone", ["rhcsa-script-loops"]),
        ("systemctl enable", ["rhcsa-services"]),
        ("pkill", ["rhcsa-processes"]),
        ("tuned-adm profile", ["rhcsa-tuned"]),
        ("journalctl", ["rhcsa-logs"]),
        ("grubby", ["rhcsa-bootloader"]),
        ("init=/bin/bash", ["rhcsa-boot-recovery"]),
        ("mkpart", ["rhcsa-partitions"]),
        ("mkfs.", ["rhcsa-filesystems"]),
        ("xfs_admin", ["rhcsa-filesystems"]),
        ("/etc/fstab", ["rocky-mounts"]),
        ("crontab", ["rhcsa-scheduling"]),
        ("atq", ["rhcsa-scheduling"]),
        ("atrm", ["rhcsa-scheduling"]),
        (".timer", ["rhcsa-timers"]),
        // The name of a volume that a task finds already made is LVM too.
        ("/dev/vg", ["rhcsa-volumes"]),
        ("/dev/mapper/", ["rhcsa-volumes"]),
        ("vgcreate", ["rhcsa-volumes"]),
        ("vgextend", ["rhcsa-volumes"]),
        ("lvremove", ["rhcsa-volumes"]),
        ("pvmove", ["rhcsa-volumes"]),
        ("vgreduce", ["rhcsa-volumes"]),
        ("lvextend", ["rocky-lvm"]),
        ("mkswap", ["rhcsa-swap"]),
        ("chrony.conf", ["rhcsa-time"]),
        ("setenforce", ["rhcsa-selinux-modes"]),
        ("semanage fcontext", ["rocky-selinux"]),
        ("semanage port", ["rocky-selinux-ports"]),
        ("setsebool", ["rocky-selinux-ports"]),
        ("nmcli", ["rhcsa-addresses"]),
        ("hostnamectl", ["rhcsa-hostnames"]),
        ("firewall-cmd", ["rocky-firewalld", "rocky-selinux-ports"]),
        ("--add-rich-rule", ["rocky-firewalld"]),
        ("--remove-service", ["rocky-firewalld"]),
        ("sshd_config", ["rhcsa-ssh"]),
        ("ssh-copy-id", ["rhcsa-ssh-keys"]),
        ("/etc/httpd/conf", ["rocky-web-server"]),
        ("dnf ", ["rocky-dnf"]),
        ("dnf config-manager", ["rhcsa-repositories"]),
        ("rpm -q", ["rocky-rpm"]),
        ("/etc/yum.repos.d", ["rhcsa-repositories"]),
        ("flatpak", ["rhcsa-flatpak"]),
        (" nfs ", ["rhcsa-nfs"]),
        ("/etc/auto.", ["rhcsa-autofs"]),
    ];

    // The same for words in a ticket: an idea the learner has never met cannot be looked up either.
    private static readonly (string Word, string[] TaughtIn)[] Ideas =
    [
        ("useradd", ["rhcsa-users"]),
        ("expiry date", ["rhcsa-users"]),
        ("nologin", ["rhcsa-users"]),
        ("soft link", ["rhcsa-links"]),
        ("archive", ["rhcsa-archives"]),
        ("umask", ["rhcsa-default-permissions"]),
        ("niceness", ["rhcsa-processes"]),
        ("crontab", ["rhcsa-scheduling", "rhcsa-processes"]),
        ("systemd timer", ["rhcsa-timers"]),
        ("logical volume", ["rhcsa-volumes"]),
        (" swap", ["rhcsa-swap", "rhcsa-partitions"]),
        ("SELinux", ["rhcsa-selinux-modes", "rhcsa-boot-recovery"]),
        ("SSH configuration", ["rhcsa-ssh"]),
        ("SSH key", ["rhcsa-ssh-keys", "rhcsa-users"]),
        ("firewall", ["rocky-firewalld"]),
        ("repositor", ["rhcsa-repositories"]),
        ("Flatpak", ["rhcsa-flatpak"]),
    ];

    [Fact]
    public void Each_day_with_lessons_starts_with_a_short_guided_task()
    {
        var library = new ExerciseLibrary();
        var read = new HashSet<string>();
        var day = 0;
        foreach (var each in RhcsaStudy.Plan.Days)
        {
            day++;
            // A day that only goes over lessons again has nothing new to start gently.
            var anyNew = false;
            foreach (var lesson in each.Lessons ?? []) anyNew |= read.Add(lesson);
            if (!anyNew || each.Exam is not null || each.Tasks is not [var first, ..]) continue;
            Assert.True(library.Find(first)!.Difficulty == 1, $"day {day} starts with {first}, which is not a first task");
        }
    }

    [Fact]
    public void Every_task_comes_after_the_lessons_it_needs()
    {
        var library = new ExerciseLibrary();
        var read = new HashSet<string>();
        var early = new List<string>();
        var day = 0;
        foreach (var each in RhcsaStudy.Plan.Days)
        {
            day++;
            read.UnionWith(each.Lessons ?? []);
            foreach (var id in each.Tasks ?? [])
            {
                var task = library.Find(id)!;
                var solution = string.Join('\n', task.Solution ?? []);
                early.AddRange(Tools.Where(t => solution.Contains(t.Used) && !t.TaughtIn.Any(read.Contains))
                    .Select(t => $"day {day}, {id}: \"{t.Used.Trim()}\" is taught later, in {t.TaughtIn[0]}"));
                early.AddRange(Ideas.Where(i => task.Ticket.Contains(i.Word, StringComparison.OrdinalIgnoreCase) && !i.TaughtIn.Any(read.Contains))
                    .Select(i => $"day {day}, {id}: the ticket says \"{i.Word.Trim()}\", taught later in {i.TaughtIn[0]}"));
            }
        }
        Assert.True(early.Count == 0, string.Join('\n', early));
    }

    // A word of a solution that no lesson has to name: the day 1 tasks that an editor does by hand are run by a
    // script with tools of day 2, and the others are a password and an account name, not commands.
    private static readonly (string Task, string Word)[] NotTaught =
    [
        ("rhcsa-files-first-edit", "sed"), ("rhcsa-files-first-edit", "tee"),
        ("rhcsa-tools-edit-config", "sed"), ("rhcsa-tools-edit-config", "tee"),
        ("rhcsa-tools-docs", "sed"), ("rhcsa-tools-docs", "tee"),
        ("rhcsa-network-ssh-broken", "redhat-lab"), ("rhcsa-deploy-collect-report", "redhat-lab"), ("rhcsa-deploy-collect-report", "collector"),
    ];

    // Words of the shell's own grammar, which stand where a command would.
    private static readonly string[] Grammar = ["if", "then", "fi", "for", "do", "done", "else", "elif", "while", "case", "esac", "true", "in", "echo"];

    /// <summary>Every command in a task's solution is named in a lesson read by its day. A goal does not count: it names no command.</summary>
    [Fact]
    public void Every_command_of_a_solution_has_been_read_about()
    {
        var library = new ExerciseLibrary();
        var read = new StringBuilder();
        var early = new List<string>();
        var day = 0;
        foreach (var each in RhcsaStudy.Plan.Days)
        {
            day++;
            foreach (var lesson in each.Lessons ?? []) Collect(lesson, read);
            var known = read.ToString();
            foreach (var id in each.Tasks ?? [])
                foreach (var word in CommandsOf(library.Find(id)!.Solution ?? []))
                    if (!NotTaught.Contains((id, word)) && !Regex.IsMatch(known, $"(?<![A-Za-z0-9_-]){Regex.Escape(word)}(?![A-Za-z0-9_])"))
                        early.Add($"day {day}, {id}: no lesson so far names \"{word}\"");
        }
        Assert.True(early.Count == 0, string.Join('\n', early.Distinct()));
    }

    /// <summary>All the words of a lesson, apart from its goals.</summary>
    internal static void Collect(string lesson, StringBuilder into)
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (folder is not null && !Directory.Exists(Path.Combine(folder.FullName, "src", "VeyraLabs.Api", "Learning", "Content"))) folder = folder.Parent;
        Collect(JsonNode.Parse(File.ReadAllText(Path.Combine(folder!.FullName, "src", "VeyraLabs.Api", "Learning", "Content", lesson + ".lesson.json"))), into);
    }

    private static void Collect(JsonNode? node, StringBuilder into)
    {
        if (node is JsonObject map)
        {
            foreach (var (key, value) in map)
                if (key != "goals") Collect(value, into);
        }
        else if (node is JsonArray list)
        {
            foreach (var value in list) Collect(value, into);
        }
        else if (node is JsonValue text && text.TryGetValue<string>(out var words))
        {
            into.AppendLine(words);
        }
    }

    // The first word of each command in the lines, past "sudo" and settings such as LANG=C.
    internal static IEnumerable<string> CommandsOf(IEnumerable<string> lines)
    {
        foreach (var part in lines.SelectMany(line => Regex.Split(line, @"\|\||&&|\||;|\$\(|\n")))
        {
            var word = part.Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .SkipWhile(w => w is "sudo" or "then" or "do" or "else" or "!" || w.StartsWith('-') || w.Contains('='))
                .FirstOrDefault()?.Trim('"', '\'', '`', '(', ')');
            if (word is not null && Regex.IsMatch(word, "^[a-z][a-z0-9_.+-]*$") && !Grammar.Contains(word)) yield return word;
        }
    }

    /// <summary>The lessons a task's screen names (web/src/lib/rhcsaHelp.ts) are all read by the task's day.</summary>
    [Fact]
    public void Every_lesson_named_beside_a_task_has_been_read()
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (folder is not null && !File.Exists(Path.Combine(folder.FullName, "web", "src", "lib", "rhcsaHelp.ts"))) folder = folder.Parent;
        var help = File.ReadAllText(Path.Combine(folder!.FullName, "web", "src", "lib", "rhcsaHelp.ts"));
        // A row is: [/which tasks/, ['lesson', 'lesson'], ['manual pages']],
        var rows = Regex.Matches(help, @"^\s*\[/(.*)/, \[(.*?)\], \[", RegexOptions.Multiline)
            .Select(row => (Fits: new Regex(row.Groups[1].Value), Lessons: Regex.Matches(row.Groups[2].Value, "'([^']+)'").Select(l => Id(l.Groups[1].Value)).ToArray()))
            .ToArray();
        // And what one task needs besides: 'task': 'lesson lesson',
        var also = Regex.Matches(help, @"^\s*'([\w-]+)': '([\w -]+)',", RegexOptions.Multiline)
            .ToDictionary(row => row.Groups[1].Value, row => row.Groups[2].Value.Split(' ').Select(Id).ToArray());
        Assert.NotEmpty(rows);
        Assert.NotEmpty(also);
        static string Id(string lesson) => lesson.StartsWith("rocky-", StringComparison.Ordinal) ? lesson : "rhcsa-" + lesson;

        var read = new HashSet<string>();
        var early = new List<string>();
        var day = 0;
        foreach (var each in RhcsaStudy.Plan.Days)
        {
            day++;
            read.UnionWith(each.Lessons ?? []);
            foreach (var id in each.Tasks ?? [])
            {
                var task = id["rhcsa-".Length..];
                var named = (rows.FirstOrDefault(r => r.Fits.IsMatch(task)).Lessons ?? []).Concat(also.GetValueOrDefault(task) ?? []);
                early.AddRange(named.Where(l => !read.Contains(l)).Select(l => $"day {day}, {id}: names {l}, which comes later"));
            }
        }
        Assert.True(early.Count == 0, string.Join('\n', early));
    }
}
