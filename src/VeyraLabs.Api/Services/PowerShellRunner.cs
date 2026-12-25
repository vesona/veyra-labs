using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Services;

/// <summary>
/// Runs the real PowerShell on a script in a folder made for it. This is not a sandbox: the script can do anything the
/// person running the app can do. The folder, the short environment and the limits guard against accidents and runaway
/// scripts only.
/// </summary>
public static partial class PowerShellRunner
{
    private const int OutputLimit = 100_000;
    private static readonly TimeSpan TimeLimit = TimeSpan.FromSeconds(30);

    /// <summary>PowerShell 7 if it is installed, else the one Windows has. Null when there is neither.</summary>
    public static string? Find()
    {
        var name = OperatingSystem.IsWindows() ? "pwsh.exe" : "pwsh";
        // Only full paths are taken, so nothing in the folder a script runs in can stand in for PowerShell.
        var found = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .Where(Path.IsPathFullyQualified).Select(folder => Path.Combine(folder, name)).FirstOrDefault(File.Exists);
        if (found is not null || !OperatingSystem.IsWindows()) return found;
        var builtIn = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");
        return File.Exists(builtIn) ? builtIn : null;
    }

    public static async Task<(string Output, string Error, int Code)> RunAsync(string folder, string script, IEnumerable<string> arguments)
    {
        var program = Find() ?? throw new LabException("PowerShell was not found on this computer. Install PowerShell 7 and try again.", 409);
        var start = new ProcessStartInfo(program)
        {
            WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
        };
        foreach (var word in new[] { "-NoProfile", "-NonInteractive" }) start.ArgumentList.Add(word);
        // Windows refuses unsigned script files by default. This is for this one process.
        if (OperatingSystem.IsWindows()) foreach (var word in new[] { "-ExecutionPolicy", "Bypass" }) start.ArgumentList.Add(word);
        foreach (var word in new[] { "-File", Path.Combine(folder, script) }.Concat(arguments)) start.ArgumentList.Add(word);
        Trim(start, folder);

        using var process = Process.Start(start) ?? throw new LabException("PowerShell could not be started.", 500);
        using var limits = OperatingSystem.IsWindows() ? JobLimits.Hold(process) : null;
        using var time = new CancellationTokenSource(TimeLimit);
        process.StandardInput.Close();
        var tooMuch = false;
        async Task<string> Read(StreamReader from)
        {
            var text = new StringBuilder();
            var part = new char[4096];
            int read;
            while ((read = await from.ReadAsync(part.AsMemory(), time.Token)) > 0)
            {
                text.Append(part, 0, read);
                if (text.Length <= OutputLimit) continue;
                tooMuch = true;
                await time.CancelAsync();
                break;
            }
            return Colours().Replace(text.ToString(), "").Replace("\r\n", "\n");
        }
        try
        {
            var output = Read(process.StandardOutput);
            var error = Read(process.StandardError);
            await Task.WhenAll(output, error, process.WaitForExitAsync(time.Token));
            return (await output, await error, process.ExitCode);
        }
        catch (OperationCanceledException)
        {
            return ("", tooMuch ? "Stopped: the script printed too much." : $"Stopped: the script ran for more than {TimeLimit.TotalSeconds:0} seconds.", 124);
        }
        finally
        {
            try { process.Kill(entireProcessTree: true); }
            catch (InvalidOperationException) { }
        }
    }

    // The script gets what PowerShell needs to start, and none of the app's own variables.
    private static void Trim(ProcessStartInfo start, string folder)
    {
        string[] kept = ["SystemRoot", "SystemDrive", "windir", "ComSpec", "PATHEXT", "ProgramData", "ProgramFiles", "ProgramFiles(x86)",
            "CommonProgramFiles", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE"];
        var values = kept.ToDictionary(n => n, Environment.GetEnvironmentVariable);
        start.Environment.Clear();
        foreach (var (name, value) in values)
            if (value is not null) start.Environment[name] = value;
        start.Environment["PATH"] = OperatingSystem.IsWindows()
            ? $"{Environment.SystemDirectory};{Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0")}"
            : "/usr/bin:/bin";
        foreach (var name in new[] { "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA" }) start.Environment[name] = folder;
        start.Environment["NO_COLOR"] = "1";
        start.Environment["POWERSHELL_TELEMETRY_OPTOUT"] = "1";
        start.Environment["POWERSHELL_UPDATECHECK"] = "Off";
    }

    [GeneratedRegex("\u001b\\[[0-9;?]*[A-Za-z]")] private static partial Regex Colours();
}
