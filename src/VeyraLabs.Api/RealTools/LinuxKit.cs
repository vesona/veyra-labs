using System.Text;
using VeyraLabs.Api.Labs.Provisioning;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.RealTools;

/// <summary>
/// A kit that is only content: a plain Rocky Linux machine, and a folder under RealTools/LinuxKit with the tasks and
/// the files they need. The folder's name is the kit's. Its files are sent to the machine each time a task is started
/// or checked, so a new version of the app brings its own. The programs the tasks need are GuestSoftware.
/// </summary>
public sealed class LinuxKit : IRealKit
{
    private const string Files = "linux-kit/";
    private readonly RockyImage _image;

    public LinuxKit(string id, RockyImage image)
    {
        (Id, _image) = (id, image);
        Tasks = [.. Names().Where(n => n.StartsWith($"{Files}{id}/exercises/", StringComparison.Ordinal))
            .Select(n => RockyKit.ReadTask(Path.GetFileNameWithoutExtension(n), Text(n))).OrderBy(t => t.Area, StringComparer.Ordinal).ThenBy(t => t.Id, StringComparer.Ordinal)];
    }

    public static IEnumerable<string> Folders() => Names().Select(n => n[Files.Length..].Split('/')).Where(p => p.Length > 1).Select(p => p[0]).Distinct();

    public string Id { get; }
    public OsImage System => _image;
    public string GuestOs => "rhel9-64";
    /// <summary>The machine the kit's exercise names.</summary>
    public string WorkOn => RealExercise.All.First(e => e.Kit == Id).Machines[^1].Name;
    public string User => "student";
    public string Password => "student";
    public string Ready => "test -f /etc/veyra-lab.conf";
    public RealTask[] Tasks { get; }

    private static IEnumerable<string> Names() =>
        typeof(LinuxKit).Assembly.GetManifestResourceNames().Select(n => n.Replace('\\', '/')).Where(n => n.StartsWith(Files, StringComparison.Ordinal));

    // Line ends as Linux wants them, however the files were checked out.
    private static string Text(string name)
    {
        var assembly = typeof(LinuxKit).Assembly;
        var real = assembly.GetManifestResourceNames().First(n => n.Replace('\\', '/') == name);
        using var reader = new StreamReader(assembly.GetManifestResourceStream(real)!);
        return reader.ReadToEnd().ReplaceLineEndings("\n");
    }

    public byte[] Disc(string machine, string publicKey)
    {
        RockyKit.RequireKey(publicKey);
        var script = Text(Files + "ks.cfg").Replace("@NAME@", machine).Replace("@KEY@", publicKey);
        // The installer looks for a disc with this label.
        return Iso.Build("OEMDRV", "ks.cfg", Encoding.UTF8.GetBytes(script));
    }

    /// <summary>Puts the kit's files on the machine, then runs its script.</summary>
    public string Script(string verb, string task)
    {
        var folder = $"/opt/veyra/{Id}";
        var script = new StringBuilder($"set -e\nrm -rf {folder}/kit\n");
        var own = Names().Where(n => n.StartsWith($"{Files}{Id}/", StringComparison.Ordinal)).Select(n => (Name: n, To: n[(Files.Length + Id.Length + 1)..]));
        foreach (var (name, to) in own.Append((Name: Files + "run.sh", To: "run.sh")).OrderBy(f => f.To, StringComparer.Ordinal))
        {
            var path = $"{folder}/kit/{to}";
            var content = Convert.ToBase64String(Encoding.UTF8.GetBytes(Text(name)), Base64FormattingOptions.InsertLineBreaks).ReplaceLineEndings("\n");
            script.Append($"mkdir -p {path[..path.LastIndexOf('/')]}\nbase64 -d > {path} <<'KIT'\n{content}\nKIT\n");
        }
        script.Append($"exec bash {folder}/kit/run.sh {verb} {task}\n");
        return script.ToString();
    }

    private Task<SshResult> KitAsync(ISshConnection machine, string verb, string task, CancellationToken cancel) =>
        Tasks.Any(t => t.Id == task)
            ? this.RootAsync(machine, Script(verb, task), cancel)
            : throw new LabException("Unknown task.", 404);

    public async Task<RealResult> StartAsync(ISshConnection machine, string task, CancellationToken cancel)
    {
        var ran = await KitAsync(machine, "start", task, cancel);
        if (ran.ExitCode != 0) throw new LabException($"The task could not be prepared.{LabException.Said("The machine", $"{ran.Output}\n{ran.Error}".Trim())}", 502);
        return new(ran.Output.Trim(), [], false);
    }

    public async Task<RealResult> CheckAsync(ISshConnection machine, string task, CancellationToken cancel)
    {
        var ran = await KitAsync(machine, "check", task, cancel);
        return RockyKit.Read(ran.ExitCode, ran.Output, ran.Error);
    }

    public Task PowerOffAsync(ISshConnection machine, CancellationToken cancel) => Leaving(machine, "systemctl poweroff", cancel);

    public Task RestartAsync(ISshConnection machine, CancellationToken cancel) => Leaving(machine, "systemctl reboot", cancel);

    private async Task Leaving(ISshConnection machine, string command, CancellationToken cancel)
    {
        try { await this.RootAsync(machine, command + "\n", cancel); }
        catch (LabException) { } // the connection goes with the machine
    }
}
