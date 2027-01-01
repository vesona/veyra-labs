using System.Text.RegularExpressions;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;

namespace VeyraLabs.Api.Services;

/// <summary>
/// What a walkthrough says about a change with no model at hand: what the command does, what its lesson says about the
/// options used, and which condition of the task holds once it has run. Nothing here is guessed.
/// </summary>
public static partial class WalkWords
{
    /// <param name="Answer">The line answers a question on screen.</param>
    /// <param name="Met">Labels of the conditions that first hold once the line has run.</param>
    public sealed record Effect(bool Answer, string[] Met);

    /// <summary>Plays the solution on a server of its own, to see what each line brings about.</summary>
    public static Effect[] Effects(ExerciseDefinition exercise, string[] commands)
    {
        var effects = commands.Select(_ => new Effect(false, [])).ToArray();
        if (!exercise.Simulated || exercise.Exam is not null || exercise.Os is not ("linux" or "rocky")) return effects;
        var catalog = OperatingSystems.Get(exercise.Os).Catalog;
        var lab = LabChecks.FreshServer(exercise);
        var shell = new SimCommands(lab.Machine);
        var goals = exercise.Checks.Where(c => !c.Collateral).ToArray();
        var probes = goals.Select(c => catalog.Probe(c.Condition).Command).ToArray();
        // The simulated server answers at once.
        bool[] Passing() => [.. lab.RunChecksAsync(probes, CancellationToken.None).GetAwaiter().GetResult()
            .Select((output, i) => catalog.Probe(goals[i].Condition).Passes(output))];
        var held = Passing();
        for (var i = 0; i < commands.Length; i++)
        {
            // A password the ticket gives, typed where the console asks for it, is an answer too.
            var answer = shell.Waiting is not null || (!commands[i].Contains(' ') && commands[i].Any(char.IsDigit) && exercise.Ticket.Contains(commands[i]));
            if (answer) shell.Answer(commands[i]); else shell.Run(commands[i]);
            var now = Passing();
            effects[i] = new(answer, [.. goals.Where((_, g) => now[g] && !held[g]).Select(g => g.Label)]);
            for (var g = 0; g < held.Length; g++) held[g] |= now[g];
        }
        return effects;
    }

    public static string Why(ExerciseDefinition exercise, string command, Effect effect)
    {
        var said = effect.Answer ? "This line answers what the server is asking on screen." : Does(command);
        var lines = effect.Answer ? [] : FromLessons(exercise, command).Take(2).ToArray();
        if (lines.Length > 0) said += $" From the lesson: {string.Join("; ", lines)}.";
        if (effect.Met.Length > 0) said += $" After it, this part of the task holds: {string.Join("; ", effect.Met)}.";
        return said.Replace("`", "");
    }

    private static string[] Words(string command) => command.Split(' ', StringSplitOptions.RemoveEmptyEntries);

    /// <summary>What one command does, in a sentence.</summary>
    public static string Does(string command)
    {
        var words = Words(command);
        var as_ = "";
        if (words is ["sudo", "-i"] or ["sudo", "su", "-"]) return "Open a shell as root, so that the commands after it need no sudo.";
        if (words is ["sudo", "-u", var who, ..]) { as_ = $" It runs as the user {who}."; words = words[3..]; }
        else if (words is ["sudo", "-iu", var login, ..]) { as_ = $" It runs as the user {login}."; words = words[2..]; }
        else if (words is ["sudo", ..]) words = words[1..];
        if (words.Length == 0) return "Run the command with root's rights.";
        // What is written into a file matters more than the command that makes the text.
        var written = Written().Match(command);
        if (written.Success && words[0] is "echo" or "printf" or "cat" or "(echo" or "(sudo" or "{")
        {
            var file = written.Groups["file"].Value;
            return (written.Groups["add"].Success ? $"Add a line to {file}, keeping what is there." : $"Write {file} with exactly this content.") + as_;
        }
        // The split cuts a bracketed group in two. Its first half says what the brackets are for.
        if (words[0].StartsWith('(') || words[0] == "{")
            return "The start of a group of commands, whose output is passed on together." + as_;
        var first = words[0].TrimStart('(', '{');
        var second = words.Length > 1 ? words[1] : "";
        var last = words[^1].Trim('\'', '"');
        var said = first switch
        {
            "then" or "do" or "else" or "elif" or "fi" or "fi'" or "done" or "if" or "for" or "while" or "continue" or "}" =>
                "Part of a loop or a test: the shell runs it once the whole block is typed.",
            "systemctl" => second switch
            {
                "daemon-reload" => "Tell systemd to read its unit files again, so that it sees what changed.",
                "enable" when command.Contains("--now") => $"Start {last} now, and have it start at every boot.",
                "enable" => $"Have {last} start at every boot.",
                "disable" when command.Contains("--now") => $"Stop {last} now, and keep it from starting at boot.",
                "disable" => $"Keep {last} from starting at boot.",
                "start" => $"Start {last} now. This alone does not bring it back after a restart.",
                "stop" => $"Stop {last} now.",
                "restart" => $"Restart {last}, so that it reads its settings again.",
                "reload" => $"Have {last} read its settings again without stopping.",
                "mask" => $"Block {last}, so that nothing can start it.",
                "unmask" => $"Lift the block on {last}.",
                "set-default" => $"Choose {last} as what the server starts into from the next boot on.",
                "reboot" => "Restart the server.",
                "status" => $"Show how {last} is doing.",
                "list-timers" => "List the timers, with when each next runs.",
                "list-units" or "list-unit-files" => "List what systemd knows about and its state.",
                "get-default" => "Show what the server starts into.",
                "is-enabled" => $"Show whether {last} starts at boot.",
                "is-active" => $"Show whether {last} is running.",
                "cat" => $"Show the unit file of {last}.",
                _ => $"Use systemctl {second} on {last}.",
            },
            "sed" => command.Contains(" -i") ? $"Change {last} in place: sed edits the lines that match. Editing it in nano works as well."
                : "Pick or change lines of text as they pass through sed.",
            "echo" or "printf" => "Print a line of text, which the rest of the line may pass on.",
            "tee" => $"Write what comes in to {last}.",
            "cat" => $"Show the content of {last}.",
            "chmod" => $"Change the permissions of {last}: who may read, write and run it.",
            "chown" => $"Set who owns {last}.",
            "chgrp" => $"Set the group of {last}.",
            "mkdir" => $"Make the folder {last}.",
            "touch" => $"Make the empty file {last}.",
            "cd" => $"Move into the folder {last}.",
            "cp" => $"Copy to {last}. The original stays.",
            "mv" => $"Move or rename to {last}. Nothing is left under the old name.",
            "rm" => $"Delete {last}. There is no bin to get it back from.",
            "ln" => command.Contains(" -s") ? $"Make {last}, a soft link that points at another name." : $"Make {last}, a second name for the same file.",
            "ls" => "List files, to see what is there.",
            "find" => "Search a folder tree for files that fit, and act on them if asked to.",
            "grep" => "Pick out the lines that match.",
            "tar" => "Pack files into one archive, or unpack one.",
            "gzip" or "bzip2" or "xz" => $"Compress {last}.",
            "gunzip" or "bunzip2" => $"Unpack the compressed file {last}.",
            "useradd" => $"Create the account {last}.",
            "usermod" => $"Change the account {last}.",
            "userdel" => $"Remove the account {last}.",
            "groupadd" => $"Create the group {last}.",
            "groupmod" => $"Change the group {last}.",
            "groupdel" => $"Remove the group {last}.",
            "gpasswd" => "Change who is a member of a group.",
            "passwd" => "Set or lock a password.",
            "chpasswd" => "Set a password from a line of text.",
            "chage" => "Set when a password or an account runs out.",
            "su" => "Switch to another user.",
            "visudo" => "Check the sudo rules for mistakes.",
            "crontab" => command.Contains(" -l") ? "Show the scheduled jobs of a user, or feed them to the next command." : "Install or remove a user's table of scheduled jobs.",
            "at" => "Schedule a command to run once at the given time.",
            "atrm" => "Remove a job that was waiting to run once.",
            "atq" => "List the jobs waiting to run once.",
            "firewall-cmd" when command.Contains("--reload") => "Load the saved firewall rules, so that they are the ones in force.",
            "firewall-cmd" when command.Contains("--remove") => "Take a rule out of the firewall's saved settings.",
            "firewall-cmd" => "Add a firewall rule. With --permanent it is saved, and takes effect after a reload.",
            "nmcli" when command.Contains(" up ") => $"Bring the connection {last} up, so that its saved settings are used now.",
            "nmcli" when command.Contains(" add ") => "Create a saved network connection with these settings.",
            "nmcli" when command.Contains(" show") => "Show a network connection's settings.",
            "nmcli" => "Change a saved network connection. It is used once the connection is brought up.",
            "netplan" => "Apply or check the network settings files.",
            "ip" => "Show the network cards, addresses or routes.",
            "hostnamectl" => $"Set the server's name to {last}.",
            "ssh" => "Open a shell, or run one command, on the other machine.",
            "sshd" => "Check the SSH server's settings before they are used.",
            "ssh-keygen" => "Make a pair of SSH keys.",
            "ssh-copy-id" => "Put your public key on the other machine, so that the key can sign you in.",
            "scp" => "Copy files between machines over SSH.",
            "curl" => "Ask a web server for a page.",
            "dnf" when command.Contains(" remove ") => "Remove installed software.",
            "dnf" when command.Contains(" install ") => "Install software from the repositories.",
            "dnf" when command.Contains(" update ") || command.Contains(" upgrade ") => "Bring installed software up to date.",
            "dnf" => "Ask or change the package manager about software and repositories.",
            "rpm" => "Ask the package database.",
            "flatpak" when command.Contains("remote-add") => "Add a source that Flatpak apps come from.",
            "flatpak" when command.Contains("remote-delete") => "Remove a source of Flatpak apps.",
            "flatpak" when command.Contains(" install ") => "Install a Flatpak app.",
            "flatpak" => "List, update or remove Flatpak apps.",
            "semanage" when second == "port" => "Change which ports SELinux allows for a kind of service.",
            "semanage" when second == "fcontext" => "Save the SELinux label that files at a path are to have.",
            "semanage" => "Change a saved SELinux setting.",
            "restorecon" => $"Give {last} the SELinux label that is saved for it.",
            "setsebool" => command.Contains(" -P") ? "Turn an SELinux switch on or off, and keep it after a restart." : "Turn an SELinux switch on or off until the next restart.",
            "setenforce" => "Change the SELinux mode until the next restart.",
            "parted" => "Change the partitions on a disk.",
            "fdisk" => "Open a disk to change its partitions.",
            "udevadm" => "Wait until the system has noticed the new devices.",
            "mkfs.xfs" or "mkfs.ext4" or "mkfs.vfat" or "mkfs.{fs}" => $"Put a new, empty file system on {last}.",
            "xfs_admin" => "Change the label of an XFS file system.",
            "mkswap" => $"Prepare {last} to be used as swap.",
            "swapon" => "Start using swap space.",
            "mount" => "Attach file systems, so that their files appear in a folder.",
            "umount" => $"Detach the file system at {last}.",
            "findmnt" => "Show or check what is mounted.",
            "showmount" => "List what another server shares.",
            "blkid" => "Show the UUID and label of a file system.",
            "dd" => "Copy data block by block, here to make a file of a set size.",
            "pvcreate" => $"Prepare {last} for LVM.",
            "vgcreate" => "Create a volume group, a pool of disk space.",
            "vgextend" => "Add a disk or partition to a volume group.",
            "vgreduce" => "Take a disk or partition out of a volume group.",
            "vgremove" => "Remove a volume group.",
            "pvmove" => "Move data off one disk to the others of its group.",
            "pvremove" => "Remove LVM's mark from a disk or partition.",
            "lvcreate" => "Create a logical volume in a volume group.",
            "lvextend" => "Make a logical volume larger. With -r its file system grows with it.",
            "lvremove" => "Remove a logical volume and what is on it.",
            "kill" or "pkill" => "Send a signal to a process, usually to make it end.",
            "ps" => "List running processes.",
            "renice" => "Change the priority of a running process.",
            "sleep" or "Start-Sleep" => "Wait a moment.",
            "journalctl" => "Read the system's log.",
            "tuned-adm" => "Choose or check the tuning profile.",
            "shutdown" => "Plan, cancel or show a shutdown or restart.",
            "reboot" => "Restart the server.",
            "exec" => "Hand over to another program, here to carry on starting the system.",
            "exit" => "Leave the shell you are in, back to the one before.",
            "e" => "Open the chosen boot entry to change it for this one start.",
            "boot" => "Start the system with the changed entry.",
            "grubby" => "Change the options that kernels start with.",
            "grub2-mkconfig" => "Write the boot menu again from its settings.",
            "timedatectl" => "Set or show the clock and time zone.",
            "chronyc" => "Ask the time service how it is doing.",
            "sqlite3" => "Run a statement against the database file.",
            "info" or "apropos" or "man" => "Look something up in the system's own documentation.",
            "install" => $"Copy a file to {last} and set its owner and permissions in one go.",
            "sh" => "Run the lines of a script.",
            "sc.exe" => "Change how Windows runs a service.",
            "icacls" => "Change the permissions of a file or folder in Windows.",
            "auditpol" => "Set what Windows records in its security log.",
            "wevtutil" => "Change the settings of a Windows event log.",
            _ when first.StartsWith('/') => $"Run {first}, to see that it works.",
            _ when Cmdlet().Match(first) is { Success: true } c =>
                $"{c.Groups[1].Value} the {Spaced().Replace(c.Groups[2].Value, " $1").Trim().ToLowerInvariant()} named here, with PowerShell.",
            _ when first.Contains('=') || first.StartsWith('$') || first.StartsWith('(') => "Keep a value for the lines that follow.",
            _ => "",
        };
        // A file that takes the output is part of what the line does.
        if (written.Success && first is not "tee") said = $"{said} Its output goes to {written.Groups["file"].Value}.".TrimStart();
        return (said.Length > 0 ? said : $"Run {first}, the next command of the tested solution.") + as_;
    }

    /// <summary>The lines of the task's lessons that explain the options this command uses.</summary>
    private static IEnumerable<string> FromLessons(ExerciseDefinition exercise, string command)
    {
        var words = Words(command).SkipWhile(w => w == "sudo").ToArray();
        if (words.Length < 2) return [];
        return LessonLibrary.All.Where(l => exercise.Lessons.Contains(l.Id) || l.Practice.Contains(exercise.Id))
            .SelectMany(l => l.Parts).SelectMany(p => p.List ?? [])
            .SelectMany(block => block.Split('\n'))
            .Select(line => Listed().Match(line))
            .Where(m => m.Success)
            .Select(m => (Code: Words(m.Groups["code"].Value), Text: m.Groups["text"].Value.Trim().TrimEnd('.')))
            .Where(l => l.Code.Length > 1 && l.Code[0] == words[0] && l.Code.Any(w => w.StartsWith('-'))
                && l.Code.Where(w => w.StartsWith('-')).All(words.Contains))
            .Select(l => $"{string.Join(' ', l.Code)}: {l.Text}")
            .Distinct();
    }

    [GeneratedRegex(@"^- `(?<code>[^`]+)`(?: \([^)]*\))?: (?<text>.+)$")]
    private static partial Regex Listed();

    [GeneratedRegex(@"(?:\|\s*(?:sudo\s+)?tee\s+(?<add>-a\s+)?|(?<![0-9&=<-])(?<add>>)?>\s*)(?<file>[~/][^\s;|&'""]+)\s*(?:\d?>\s*/dev/null)?\s*$")]
    private static partial Regex Written();

    [GeneratedRegex(@"^([A-Z][a-z]+)-([A-Za-z]+)$")]
    private static partial Regex Cmdlet();

    [GeneratedRegex(@"(?<=[a-z])([A-Z])")]
    private static partial Regex Spaced();
}
