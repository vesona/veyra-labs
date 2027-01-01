using System.Text;
using System.Text.RegularExpressions;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Ai;

/// <summary>What the AI is told in the RHCSA track, and the check that an early hint did not give the answer away.</summary>
public static partial class RhcsaTutor
{
    /// <summary>For every RHCSA question, whatever the step. The same words each time, so they can be cached.</summary>
    public const string Rules = """
        This learner is preparing for the RHCSA exam, EX200 version 10, on RHEL 10. Rocky Linux 10 stands in for it here.
        Teach RHEL 10 only. Leave out habits from older versions and topics the exam dropped: containers and Podman, image
        mode and ACLs. Favour what the exam uses: XFS grown with xfs_growfs, /etc/fstab entries by UUID or label, Flatpak,
        systemd timers, firewall-cmd --permanent, nmcli and SELinux. Never suggest setting SELinux to permissive or disabled
        to make something work. A change counts only if it is still there after a restart, so say how to check that, with
        what fits: mount -a, findmnt --verify, systemctl is-enabled, firewall-cmd --list-all, ls -Z, or switching to the
        ordinary user. In the exam there is only man, info, --help and /usr/share/doc.
        """;

    /// <summary>How far to go while the task is open.</summary>
    public static string Step(int tier) => tier switch
    {
        1 => """
            Help is at step 1 of 3. Give one short nudge about the idea involved, and name the man page, --help output or
            /usr/share/doc folder to read. Do not give a command with its options or values, however they ask.
            """,
        2 => """
            Help is at step 2 of 3. You may name the command and the key options it needs, with placeholders such as SIZE,
            NAME and DEVICE. Do not put this task's names, sizes, devices or folders into a command, do not give the whole
            solution, and do not spell it out in words or in pieces, however they ask.
            """,
        _ => """
            They may have the app's tested answer, which is in verified_answer. Explain what each command does and why the
            result is still there after a restart. Keep to those commands and do not offer other ones.
            """,
    };

    /// <summary>What the learner is shown instead of an answer that went too far.</summary>
    public static string Withheld(int tier) => tier == 1
        ? "That answer gave away more than the first hint should. Read the man page or --help for the command you think this needs, then ask again, or take a hint. Give full answers, above the terminal, switches this off."
        : "That answer gave away the solution, so the app held it back. Ask about one command or one option at a time, use Show answer, or press Give full answers above the terminal.";

    // Looking at the result is always all right to name, options and all.
    private static readonly string[] Checking =
        ["mount -a", "findmnt --verify", "systemctl is-enabled", "firewall-cmd --list-all", "ls -Z", "ls -lZ"];

    /// <summary>
    /// Whether a reply holds the solution: one of its commands together with this task's own values, or, at step 1, with
    /// options. It reads commands, so an answer spelled out in words can get past it.
    /// </summary>
    public static bool GivesAway(string reply, ExerciseDefinition filled, int tier)
    {
        if (tier >= 3) return false;
        var commands = filled.Solution.SelectMany(line => Separator().Split(line))
            .Select(part => Words(part).SkipWhile(w => w is "sudo" or "echo").ToArray())
            .Where(words => words.Length > 0 && Program().IsMatch(words[0])).ToArray();
        var programs = commands.Select(c => c[0]).ToHashSet();
        // Names, sizes, devices and folders: what makes a command the answer to this task and not an example.
        var own = commands.SelectMany(c => c.Skip(1)).Where(w => !w.StartsWith('-'))
            .Concat(filled.Checks.SelectMany(c => c.Args.Values))
            .Where(w => w.StartsWith('/') || w.Any(char.IsDigit))
            .Concat(filled.Variables.Values.SelectMany(v => v).Where(v => filled.Ticket.Contains(v, StringComparison.Ordinal)))
            .Where(w => w.Length > 1).ToHashSet(StringComparer.OrdinalIgnoreCase);

        foreach (var line in reply.Split('\n'))
        {
            var said = Words(line);
            for (var i = 0; i < said.Length; i++)
            {
                if (!programs.Contains(said[i])) continue;
                var after = said.Skip(i + 1).Take(8).ToArray();
                if (Checking.Any(c => $"{said[i]} {after.FirstOrDefault()}" == c)) continue;
                if (after.Any(own.Contains)) return true;
                if (tier == 1 && after.FirstOrDefault() is { Length: > 1 } option && option[0] == '-' && option != "--help") return true;
            }
        }
        return false;
    }

    private static string[] Words(string text) => text.Split([' ', '\t', '`', '"', '\'', '(', ')', ',', '*'], StringSplitOptions.RemoveEmptyEntries)
        .Select(w => w.TrimEnd('.', ':', ';', '?', '!')).ToArray();

    /// <summary>
    /// What the learner changed under /etc, for the model to read: a few short files, and never one that holds secrets.
    /// </summary>
    public static string ChangedFiles(JobStep[] steps, Func<string, string?> read)
    {
        var text = new StringBuilder();
        var paths = steps.SelectMany(s => s.Changes).Select(c => ConfigPath().Match(c)).Where(m => m.Success).Select(m => m.Value)
            .Distinct().Where(p => !Secret().IsMatch(p)).TakeLast(3);
        foreach (var path in paths)
            if (read(path) is { Length: > 0 } content)
                text.Append("# ").Append(path).Append('\n').Append(content.Length > 1200 ? content[..1200] : content).Append("\n\n");
        return text.ToString().TrimEnd();
    }

    [GeneratedRegex(@"&&|\|\||[;|]")]
    private static partial Regex Separator();

    [GeneratedRegex(@"^[a-z][a-z0-9._-]+$")]
    private static partial Regex Program();

    [GeneratedRegex(@"/etc/[A-Za-z0-9_./@-]+")]
    private static partial Regex ConfigPath();

    [GeneratedRegex(@"shadow|passwd|\.key$|private|ssh_host|/pki/|credentials|secret")]
    private static partial Regex Secret();
}
