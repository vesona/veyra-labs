using System.Text;
using System.Text.RegularExpressions;
using VeyraLabs.Api.Labs.Provisioning;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.RealTools;

/// <summary>Rocky Linux's minimal install disc.</summary>
public sealed partial class RockyImage(HttpMessageHandler handler, string folder, Func<string?>? chosen = null, Action<string>? made = null)
    : OsImage("Rocky Linux", FileName, "https://download.rockylinux.org/pub/rocky/10/isos/x86_64/", "CHECKSUM", handler, folder, chosen, made)
{
    public const string FileName = "Rocky-10-latest-x86_64-minimal.iso";

    // "SHA256 (<file>) = <checksum>"
    protected override string? ChecksumOf(string line, string file) =>
        Listed().Match(line) is { Success: true } m && m.Groups[1].Value == file ? m.Groups[2].Value : null;

    [GeneratedRegex(@"\ASHA256 \((.+)\) = ([0-9a-fA-F]{64})\z")] private static partial Regex Listed();
}

/// <summary>
/// The RHCSA practice kit (RealTools/RockyKit): two machines that install themselves, and tasks that the machine
/// itself starts and checks, with the command <c>rhcsa</c>.
/// </summary>
public sealed partial class RockyKit(RockyImage image) : IRealKit
{
    private const string Files = "rocky-kit/";
    public string Id => "rocky";
    public OsImage System => image;
    public string GuestOs => "rhel9-64";
    public string WorkOn => "servera";
    public string User => "student";
    // The accounts of these throwaway machines, as the kit's guide gives them.
    public string Password => "student";
    public string Ready => "test -f /etc/rhcsa-kit.conf";

    public RealTask[] Tasks { get; } = [.. Names().Where(n => n.StartsWith(Files + "exercises/", StringComparison.Ordinal))
        .Select(n => ReadTask(Path.GetFileNameWithoutExtension(n), Text(n))).OrderBy(t => t.Area, StringComparer.Ordinal).ThenBy(t => t.Id, StringComparer.Ordinal)];

    /// <summary>A task's name and time, from the first lines of its file.</summary>
    public static RealTask ReadTask(string id, string script)
    {
        string Value(string name) => Regex.Match(script, $"""(?:^|\s){name}=(?:"([^"]*)"|(\S+))""", RegexOptions.Multiline) is { Success: true } m
            ? m.Groups[1].Value + m.Groups[2].Value : "";
        return new(id, Value("TITLE"), Value("AREA"), int.TryParse(Value("MINUTES"), out var minutes) ? minutes : 10, Value("REBOOT") != "no");
    }

    private static IEnumerable<string> Names() =>
        typeof(RockyKit).Assembly.GetManifestResourceNames().Select(n => n.Replace('\\', '/')).Where(n => n.StartsWith(Files, StringComparison.Ordinal));

    // Line ends as Linux wants them, however the files were checked out.
    private static string Text(string name)
    {
        var assembly = typeof(RockyKit).Assembly;
        var real = assembly.GetManifestResourceNames().First(n => n.Replace('\\', '/') == name);
        using var reader = new StreamReader(assembly.GetManifestResourceStream(real)!);
        return reader.ReadToEnd().ReplaceLineEndings("\n");
    }

    public byte[] Disc(string machine, string publicKey)
    {
        RequireKey(publicKey);
        var script = Text(Files + "ks.cfg").Replace("@ROLE@", machine).Replace("@KEY@", publicKey).Replace("@KIT@", WriteKit());
        // The installer looks for a disc with this label.
        return Iso.Build("OEMDRV", "ks.cfg", Encoding.UTF8.GetBytes(script));
    }

    /// <summary>The key goes into an install script, so nothing that is not a key may pass.</summary>
    public static void RequireKey(string publicKey)
    {
        if (!PublicKey().IsMatch(publicKey)) throw new LabException("The lab key could not be read. Delete it, then make it again.");
    }

    // One command to a file, with what only a minimal server has: it has no tar or gzip to unpack an archive with.
    private static string WriteKit()
    {
        var script = new StringBuilder();
        foreach (var name in Names().Order(StringComparer.Ordinal).Where(n => n != Files + "ks.cfg" && !n.EndsWith(".md", StringComparison.Ordinal)))
        {
            var path = "/root/rhcsa-kit/" + name[Files.Length..];
            var content = Convert.ToBase64String(Encoding.UTF8.GetBytes(Text(name)), Base64FormattingOptions.InsertLineBreaks).ReplaceLineEndings("\n");
            script.Append($"mkdir -p {path[..path.LastIndexOf('/')]}\nbase64 -d > {path} <<'KIT'\n{content}\nKIT\n");
        }
        return script.ToString().TrimEnd('\n');
    }

    private Task<SshResult> SudoAsync(ISshConnection machine, string command, CancellationToken cancel) =>
        machine.RunAsync($"sudo -S -p '' {command}", cancel, Password + "\n");

    private string Known(string task) => Tasks.Any(t => t.Id == task) ? task : throw new LabException("Unknown task.", 404);

    private async Task<SshResult> KitAsync(ISshConnection machine, string verb, string task, CancellationToken cancel)
    {
        var id = Known(task);
        if ((await machine.RunAsync("grep -qx ROLE=servera /etc/rhcsa-kit.conf", cancel)).ExitCode != 0)
            throw new LabException("This machine is not a finished servera. Wait until its setup has ended with Done, or check the address.", 409);
        return await SudoAsync(machine, $"rhcsa {verb} {id}", cancel);
    }

    public async Task<RealResult> StartAsync(ISshConnection machine, string task, CancellationToken cancel)
    {
        var ran = await KitAsync(machine, "start", task, cancel);
        if (ran.ExitCode != 0) throw new LabException($"The task could not be prepared.{LabException.Said("The machine", $"{ran.Output}\n{ran.Error}".Trim())}", 502);
        return new(Tidy(ran.Output), [], false);
    }

    public async Task<RealResult> CheckAsync(ISshConnection machine, string task, CancellationToken cancel)
    {
        var ran = await KitAsync(machine, "check", task, cancel);
        return Read(ran.ExitCode, ran.Output, ran.Error);
    }

    /// <summary>The kit prints one line to a requirement, "ok" or "NO", then what to do next.</summary>
    public static RealResult Read(int exitCode, string output, string error)
    {
        var lines = output.ReplaceLineEndings("\n").Split('\n');
        var checks = lines.Where(l => l.StartsWith("ok  ", StringComparison.Ordinal) || l.StartsWith("NO  ", StringComparison.Ordinal))
            .Select(l => new RealCheck(l[4..], l[0] == 'o')).ToArray();
        var rest = string.Join('\n', lines.Where(l => !l.StartsWith("ok  ", StringComparison.Ordinal) && !l.StartsWith("NO  ", StringComparison.Ordinal))).Trim();
        if (checks.Length == 0 && rest.Length == 0) rest = error.Trim();
        return new(rest, checks, exitCode == 0 && checks.Length > 0 && checks.All(c => c.Passed));
    }

    /// <summary>The task as the page shows it: without the kit's heading and the commands the page's buttons replace.</summary>
    public static string Tidy(string output) => string.Join('\n', output.ReplaceLineEndings("\n").Split('\n')
        .Where(l => l != "Preparing..." && !l.StartsWith("== ", StringComparison.Ordinal) && !l.Contains("run: sudo rhcsa check", StringComparison.Ordinal))).Trim();

    public async Task PowerOffAsync(ISshConnection machine, CancellationToken cancel) => await Leaving(machine, "systemctl poweroff", cancel);

    public Task RestartAsync(ISshConnection machine, CancellationToken cancel) => Leaving(machine, "systemctl reboot", cancel);

    private async Task Leaving(ISshConnection machine, string command, CancellationToken cancel)
    {
        try { await SudoAsync(machine, command, cancel); }
        catch (LabException) { } // the connection goes with the machine
    }

    [GeneratedRegex(@"\A(ssh-ed25519|ssh-rsa|ecdsa-[a-z0-9-]+) [A-Za-z0-9+/=]+( [A-Za-z0-9._@-]+)?\z")] private static partial Regex PublicKey();
}
