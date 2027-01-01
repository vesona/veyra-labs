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

    private static bool Flag(string[] words, char letter) => words.Any(w => w.Length > 1 && w[0] == '-' && w[1] != '-' && w.Contains(letter));

    /// <summary>The word after the option that ends in this letter, such as the file after "-czf".</summary>
    private static string After(string[] words, char letter) =>
        words.SkipWhile(w => w.Length < 2 || w[0] != '-' || w[1] == '-' || w[^1] != letter).ElementAtOrDefault(1) ?? "named here";

    /// <summary>What one command does, in a sentence.</summary>
    public static string Does(string command)
    {
        var words = Words(command);
        var as_ = "";
        if (words is ["sudo", "-i"] or ["sudo", "su", "-"]) return "Open a shell as root, so that the commands after it need no sudo.";
        if (words is ["sudo", "-u", var who, ..]) { as_ = $" It runs as the user {who}."; words = words[3..]; }
        else if (words is ["sudo", "-iu", var login]) return $"Open a shell as the user {login}.";
        else if (words is ["sudo", "-iu", var other, ..]) { as_ = $" It runs as the user {other}."; words = words[3..]; }
        else if (words is ["sudo", ..]) words = words[1..];
        if (words.Length == 0) return "Run the command with root's rights.";
        // What is written into a file matters more than the command that makes the text.
        var written = Written().Match(command);
        if (written.Success && words[0] is "echo" or "printf" or "cat" or "(echo" or "(sudo" or "{")
        {
            var file = written.Groups["file"].Value;
            return (written.Groups["add"].Success ? $"Add this to {file}, after what is there." : $"Write {file} with exactly this content.") + as_;
        }
        // A line that hands text to another program is about that program.
        var group = words[0][0] is '(' or '{';
        if ((group || words[0] is "echo" or "printf") && command.LastIndexOf(" | ", StringComparison.Ordinal) is > 0 and var pipe)
            return $"{Does(command[(pipe + 3)..])} The text before the | is its input.";
        if (group) return "Run the commands in the brackets together." + as_;
        var first = words[0];
        var second = words.Length > 1 ? words[1] : "";
        var last = words[^1].Trim('\'', '"');
        var from = words.Length > 2 && !words[^2].StartsWith('-') ? words[^2].Trim('\'', '"') : "it";
        var said = first switch
        {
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
                "default" => "Go on to what the server normally starts into.",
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
            "echo" or "printf" => "Print a line of text.",
            "tee" => $"Write what comes in to {last}.",
            "cat" => $"Show the content of {last}.",
            "chmod" => $"Change the permissions of {last}: who may read, write and run it.",
            "chown" => $"Set who owns {last}.",
            "chgrp" => $"Set the group of {last}.",
            "mkdir" => $"Make the folder {last}.",
            "touch" when last == "/.autorelabel" => "Make this empty file. At the next start SELinux sees it and labels every file again.",
            "touch" => $"Make the empty file {last}.",
            "cd" => $"Move into the folder {last}.",
            "cp" => $"Copy {from} to {last}. The original stays.",
            "mv" => $"Move {from} to {last}. Nothing is left under the old name.",
            "rm" => $"Delete {last}. There is no bin to get it back from.",
            "ln" => command.Contains(" -s") ? $"Make {last}, a soft link that points at another name." : $"Make {last}, a second name for the same file.",
            "ls" => "List files, to see what is there.",
            "find" when words.Contains("-delete") => "Find the files that fit, and delete them.",
            "find" when words.Contains("-exec") => "Find the files that fit, and run a command on them.",
            "find" => "Find the files that fit in a folder and everything under it.",
            "grep" => "Pick out the lines that match.",
            "tar" when Flag(words, 'x') => $"Unpack the archive {After(words, 'f')}.",
            "tar" when Flag(words, 't') => $"List what is in the archive {After(words, 'f')}.",
            "tar" => $"Pack files into the archive {After(words, 'f')}.",
            "gzip" or "bzip2" or "xz" => $"Compress {last}.",
            "gunzip" or "bunzip2" => $"Unpack the compressed file {last}.",
            "useradd" => $"Create the account {last}.",
            "usermod" when second == "-aG" && words.Length == 4 => $"Add {last} to the group {After(words, 'G')}, and keep the groups it has.",
            "usermod" when words.Contains("-L") => $"Lock the password of {last}" + (words.Contains("-e") ? ", and end the account, so that no key works either." : "."),
            "usermod" when words.Contains("-U") => $"Unlock the password of {last}.",
            "usermod" when second == "-s" => $"Change the shell of {last}, the program that runs at sign-in.",
            "usermod" => $"Change the account {last}.",
            "userdel" => $"Remove the account {last}.",
            "groupadd" => $"Create the group {last}.",
            "groupmod" => $"Change the group {last}.",
            "groupdel" => $"Remove the group {last}.",
            "gpasswd" when second == "-d" => $"Take {words[^2]} out of the group {last}.",
            "gpasswd" when second == "-a" => $"Add {words[^2]} to the group {last}.",
            "gpasswd" => "Change who is a member of a group.",
            "passwd" when words.Contains("-u") => $"Unlock the password of {last}.",
            "passwd" when words.Contains("-l") => $"Lock the password of {last}.",
            "passwd" => "Set the password of an account.",
            "chpasswd" => "Set a password from a line of text.",
            "chage" when second == "-E" && words[2] == "-1" => $"Take away the date on which the account of {last} ends.",
            "chage" when second == "-d" && words[2] == "0" => $"Have {last} choose a new password at the next sign-in.",
            "chage" when second == "-M" => $"Set how many days a password of {last} lasts.",
            "chage" => "Set when a password or an account runs out.",
            "su" => "Switch to another user.",
            "visudo" => "Check the sudo rules for mistakes.",
            "crontab" when words.Contains("-l") && last == "-" => "Take a user's table of scheduled jobs, change it on the way, and install it again.",
            "crontab" when words.Contains("-l") => "Show a user's table of scheduled jobs.",
            "crontab" when words.Contains("-r") => "Remove a user's table of scheduled jobs.",
            "crontab" => "Install a user's table of scheduled jobs, in place of the one before.",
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
            "netplan" when second == "apply" => "Put the settings in /etc/netplan into use.",
            "netplan" => "Check the network settings files.",
            "ip" => "Show the network cards, addresses or routes.",
            "hostnamectl" => $"Set the server's name to {last}.",
            "ssh" when words.Length == 2 => "Sign in to the other machine and open a shell there.",
            "ssh" => "Run one command on the other machine, without staying there.",
            "sshd" when second == "-T" => "Show the settings the SSH server really uses.",
            "sshd" => "Check the SSH server's settings before they are used.",
            "ssh-keygen" => "Make a pair of SSH keys.",
            "ssh-copy-id" => "Put your public key on the other machine, so that the key can sign you in.",
            "scp" => "Copy files between machines over SSH.",
            "curl" => "Ask a web server for a page.",
            "dnf" when command.Contains(" remove ") => "Remove installed software.",
            "dnf" when command.Contains(" install ") && command.Contains(".rpm") => "Install software from package files, with what they need.",
            "dnf" when command.Contains(" install ") => "Install software from the repositories.",
            "dnf" when command.Contains(" update ") || command.Contains(" upgrade ") => "Bring installed software up to date.",
            "dnf" when second == "provides" => "Ask which package holds a file.",
            "dnf" when second == "config-manager" => "Change the settings of a repository.",
            "dnf" => "Ask the package manager about software and repositories.",
            "rpm" when second == "-qf" => "Ask which package a file came from.",
            "rpm" when second == "-qc" => "List the settings files of a package.",
            "rpm" => "Ask the package database.",
            "flatpak" when command.Contains("remote-add") => "Add a source that Flatpak apps come from.",
            "flatpak" when command.Contains("remote-delete") => "Remove a source of Flatpak apps.",
            "flatpak" when command.Contains(" install ") => "Install a Flatpak app.",
            "flatpak" when command.Contains(" uninstall ") => "Remove a Flatpak app.",
            "flatpak" when command.Contains(" update") => "Bring Flatpak apps up to date.",
            "flatpak" when second == "remote-ls" => "List the apps a source has.",
            "flatpak" => "List Flatpak apps or their sources.",
            "semanage" when second == "port" && words.Contains("-d") => "Take a port away from those SELinux allows for a kind of service.",
            "semanage" when second == "port" => "Save one more port that SELinux allows for a kind of service.",
            "semanage" when second == "fcontext" => "Save the SELinux label that files at a path are to have.",
            "semanage" => "Change a saved SELinux setting.",
            "restorecon" => $"Give {last} the SELinux label that is saved for it.",
            "setsebool" => $"Turn the SELinux switch {words[^2]} {last}, " + (words.Contains("-P") ? "now and after a restart." : "until the next restart."),
            "setenforce" => "Change the SELinux mode until the next restart.",
            "parted" when command.Contains(" mklabel ") => "Write a new partition table, which empties the disk, and create the partitions named.",
            "parted" when command.Contains(" rm ") => $"Delete partition {last}.",
            "parted" => "Change the partitions on a disk.",
            "fdisk" => "Open a disk to change its partitions.",
            "udevadm" => "Wait until the system has noticed the new devices.",
            "mkfs.xfs" or "mkfs.ext4" or "mkfs.vfat" or "mkfs.{fs}" => $"Put a new, empty file system on {last}.",
            "xfs_admin" => "Change the label of an XFS file system.",
            "mkswap" => $"Prepare {last} to be used as swap.",
            "swapon" => "Start using swap space.",
            "mount" when words.Contains("-a") => "Mount everything in /etc/fstab that is not mounted yet.",
            "mount" when command.Contains("remount,rw") => $"Mount {last} again, this time so that it can be written to.",
            "mount" => "Attach file systems, so that their files appear in a folder.",
            "umount" => $"Detach the file system at {last}.",
            "findmnt" when words.Contains("--verify") => "Check /etc/fstab for mistakes, before a restart finds them.",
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
            "kill" or "pkill" when words.Contains("-9") => "Send signal 9 (KILL), which ends a process at once.",
            "pkill" when second == "-u" => $"End every process of the user {last}.",
            "kill" or "pkill" => "Send a signal to a process, usually to make it end.",
            "ps" => "List running processes.",
            "renice" => "Change the priority of a running process.",
            "sleep" or "Start-Sleep" => "Wait a moment.",
            "journalctl" when second == "--flush" => "Move the log kept in memory to the disk.",
            "journalctl" => "Read the system's log.",
            "tuned-adm" when second == "profile" => $"Choose the tuning profile {last}.",
            "tuned-adm" when second == "recommend" => "Ask which tuning profile suits this server.",
            "tuned-adm" => "Show which tuning profile is in use.",
            "shutdown" when second == "-c" => "Cancel the restart or shutdown that is planned.",
            "shutdown" when second == "--show" => "Show the restart or shutdown that is planned.",
            "shutdown" when second == "-r" => $"Plan a restart at {words.ElementAtOrDefault(2) ?? "the time given"}.",
            "shutdown" => "Plan a shutdown.",
            "reboot" => "Restart the server.",
            "exec" => "Hand over to another program, here to carry on starting the system.",
            "exit" => "Leave the shell you are in, back to the one before.",
            "e" => "Open the chosen boot entry to change it for this one start.",
            "boot" => "Start the system with the changed entry.",
            "grubby" => "Change the options that kernels start with.",
            "grub2-mkconfig" => "Write the boot menu again from its settings.",
            "timedatectl" when second == "set-timezone" => $"Set the time zone to {last}.",
            "timedatectl" => "Set or show the clock and time zone.",
            "chronyc" => "Ask the time service how it is doing.",
            "sqlite3" => "Run a statement against the database file.",
            "info" or "apropos" or "man" => "Look something up in the system's own documentation.",
            "install" when words.Contains("-d") => $"Make the folder {last} and set its owner and permissions in one go.",
            "install" => $"Copy a file to {last} and set its owner and permissions in one go.",
            "sh" when words.Contains("-c") => "Run the whole quoted line in one shell, so that the same user also writes the file.",
            "sh" => "Run the lines of a script.",
            "sc.exe" => "Change how Windows runs a service.",
            "icacls" => "Change the permissions of a file or folder in Windows.",
            "auditpol" => "Set what Windows records in its security log.",
            "wevtutil" => "Change the settings of a Windows event log.",
            _ when first.StartsWith("init=", StringComparison.Ordinal) => "Add this to the kernel's line in the boot entry. The server then starts into a root shell, and nothing else.",
            _ when first.StartsWith("systemd.unit=", StringComparison.Ordinal) => $"Add this to the kernel's line in the boot entry. The server then starts into {first[13..]}, this once.",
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
