using System.Text;
using System.Text.Json;

namespace VeyraLabs.Api.RealTools;

/// <summary>
/// A program an exercise needs on its machine. One file each in RealTools/Software: how to tell it is there, the
/// commands that install it (shown to someone who does it by hand, run by the app for everyone else) and what it costs.
/// </summary>
/// <param name="Check">A command that fails when the program is missing and prints its version when it is there.</param>
/// <param name="Install">Shell commands, run as root in this order.</param>
public sealed record GuestSoftware(string Id, string Name, string Why, int DownloadMb, int DiskMb, int MemoryMb, string From,
    string Check, string[] Install)
{
    public static IReadOnlyList<GuestSoftware> All { get; } = Load();

    public static GuestSoftware Get(string id) => All.First(s => s.Id == id);

    private static GuestSoftware[] Load()
    {
        var assembly = typeof(GuestSoftware).Assembly;
        return assembly.GetManifestResourceNames().Where(n => n.EndsWith(".software.json", StringComparison.Ordinal)).Order(StringComparer.Ordinal)
            .Select(name =>
            {
                using var stream = assembly.GetManifestResourceStream(name)!;
                var software = JsonSerializer.Deserialize(stream, RealToolsJson.Default.GuestSoftware)!;
                return software.Id.Length > 0 && software.Check.Length > 0 && software.Install.Length > 0
                    ? software : throw new InvalidDataException($"{name} is not a usable program.");
            }).ToArray();
    }
}

/// <summary>One program, and whether the machine has it.</summary>
public sealed record SoftwareLine(GuestSoftware Program, bool Have, string Version);

/// <param name="Installing">The app is installing on the machine now.</param>
/// <param name="Problem">The end of the log of an installation that failed, or empty.</param>
/// <param name="SignIn">The command that signs in to the machine from this computer.</param>
/// <param name="Off">The machine is off, so nothing else is known.</param>
public sealed record SoftwareReport(SoftwareLine[] Lines, bool Installing, string Problem, string SignIn, bool Off = false);

/// <summary>
/// The scripts that look for and install a machine's programs. The installation runs as a service of its own, so
/// that a lost connection or a closed page does not stop it half way.
/// </summary>
public static class GuestSetup
{
    private const string Folder = "/var/lib/veyra";
    private const string Service = "veyra-setup";

    // A service that is still running its one command says "activating".
    private const string Running = $"case $(systemctl is-active {Service}) in active|activating) ";

    public static string StatusScript(IEnumerable<GuestSoftware> programs)
    {
        var script = new StringBuilder();
        script.Append($"{Running}echo installing;; esac\n");
        foreach (var program in programs)
            script.Append($"if found=$({{ {program.Check}; }} 2>/dev/null); then echo \"have {program.Id} $found\" | head -n1; else echo 'missing {program.Id}'; fi\n");
        script.Append($"if [ -f {Folder}/setup.failed ]; then echo failed; tail -n 8 {Folder}/setup.log; fi\n");
        return script.ToString();
    }

    public static SoftwareReport Read(IReadOnlyList<GuestSoftware> programs, string output, string signIn)
    {
        var lines = output.ReplaceLineEndings("\n").Split('\n');
        var installing = lines.Contains("installing");
        var failed = Array.IndexOf(lines, "failed");
        var found = programs.Select(p =>
        {
            var have = lines.FirstOrDefault(l => l == $"have {p.Id}" || l.StartsWith($"have {p.Id} ", StringComparison.Ordinal));
            return new SoftwareLine(p, have is not null, have is null ? "" : have[$"have {p.Id}".Length..].Trim());
        }).ToArray();
        var problem = failed >= 0 && !installing && found.Any(l => !l.Have) ? string.Join('\n', lines[(failed + 1)..]).Trim() : "";
        return new(found, installing, problem, signIn);
    }

    /// <summary>
    /// Writes the commands of what is missing to a file, and starts it as a service. The service stays until it has
    /// finished, so a command may restart the machine: it goes on after the restart, past what is already there.
    /// </summary>
    public static string InstallScript(IEnumerable<GuestSoftware> missing)
    {
        var script = new StringBuilder();
        script.Append($"set -e\n{Running}exit 0;; esac\nmkdir -p {Folder}\ncat > {Folder}/setup.sh <<'VEYRA_SETUP'\n");
        // Marked as failed unless it reaches the end, or restarts the machine on purpose.
        script.Append($"set -e\ntrap '[ -n \"$done\" ] || {{ touch {Folder}/setup.failed; systemctl disable -q {Service}; }}' EXIT\n");
        foreach (var program in missing)
        {
            script.Append($"echo '== {program.Name}'\nif ! {{ {program.Check}; }} >/dev/null 2>&1; then\n");
            foreach (var command in program.Install) script.Append(command).Append('\n');
            script.Append("fi\n");
        }
        script.Append($"done=1\nsystemctl disable -q {Service}\nVEYRA_SETUP\n");
        script.Append($"""
            cat > /etc/systemd/system/{Service}.service <<'VEYRA_UNIT'
            [Unit]
            Description=Veyra Labs: install what an exercise needs
            Wants=network-online.target
            After=network-online.target

            [Service]
            Type=oneshot
            ExecStart=/bin/bash -c 'bash {Folder}/setup.sh >> {Folder}/setup.log 2>&1'

            [Install]
            WantedBy=multi-user.target
            VEYRA_UNIT
            rm -f {Folder}/setup.failed {Folder}/setup.log
            systemctl daemon-reload
            systemctl enable -q {Service}
            systemctl start --no-block {Service}

            """.ReplaceLineEndings("\n"));
        return script.ToString();
    }
}
