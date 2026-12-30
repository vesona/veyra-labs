using System.Diagnostics;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

/// <summary>
/// A language whose scripts run on this computer: how its program is found and how it is started. To add another one,
/// add it to <see cref="Of"/> and to <see cref="ScriptTask.OnThisComputer"/>.
/// </summary>
public abstract class ScriptProgram
{
    /// <summary>The name a learner reads.</summary>
    public abstract string Name { get; }

    /// <summary>What to say when it is not here: what is missing and what to install.</summary>
    public abstract string Missing { get; }

    /// <summary>The full path of the program, or null when it is not on this computer.</summary>
    public abstract string? Find();

    /// <summary>What stands before the script's own arguments.</summary>
    public abstract IEnumerable<string> Before(string scriptPath);

    /// <summary>Settings of its own that the program gets.</summary>
    public abstract IReadOnlyDictionary<string, string> Settings { get; }

    /// <summary>The words a typed command may start with, before the script's name.</summary>
    public virtual string[] TypedAs => [];

    public static readonly ScriptProgram PowerShell = new PowerShellProgram(), Python = new PythonProgram();

    public static ScriptProgram Of(ScriptTask task) => task.Language == ScriptTask.Python ? Python : PowerShell;

    // Only full paths are taken, so nothing in the folder a script runs in can stand in for the program.
    protected static IEnumerable<string> OnPath(string name) =>
        (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .Where(Path.IsPathFullyQualified).Select(folder => Path.Combine(folder, name)).Where(File.Exists);
}

public sealed class PowerShellProgram : ScriptProgram
{
    public override string Name => "PowerShell";
    public override string Missing => "PowerShell was not found on this computer. Install PowerShell 7 and try again.";

    /// <summary>PowerShell 7 if it is installed, else the one Windows has.</summary>
    public override string? Find()
    {
        if (OnPath(OperatingSystem.IsWindows() ? "pwsh.exe" : "pwsh").FirstOrDefault() is { } found) return found;
        if (!OperatingSystem.IsWindows()) return null;
        var builtIn = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");
        return File.Exists(builtIn) ? builtIn : null;
    }

    public override IEnumerable<string> Before(string scriptPath)
    {
        yield return "-NoProfile";
        yield return "-NonInteractive";
        // Windows refuses unsigned script files by default. This is for this one process.
        if (OperatingSystem.IsWindows())
        {
            yield return "-ExecutionPolicy";
            yield return "Bypass";
        }
        yield return "-File";
        yield return scriptPath;
    }

    public override IReadOnlyDictionary<string, string> Settings { get; } = new Dictionary<string, string>
    {
        ["POWERSHELL_TELEMETRY_OPTOUT"] = "1",
        ["POWERSHELL_UPDATECHECK"] = "Off",
    };
}

public sealed class PythonProgram : ScriptProgram
{
    private const int OldestMinor = 10;
    private static readonly TimeSpan LongestAnswer = TimeSpan.FromSeconds(15);
    private string? _found;

    public override string Name => "Python";
    public override string Missing => $"Python 3.{OldestMinor} or newer was not found on this computer. Install it from python.org. "
        + "If it was installed while Veyra Labs was open, start Veyra Labs again.";
    public override string[] TypedAs => ["python", "python3", "py"];

    /// <summary>
    /// Each candidate is asked for its version, because a file named python.exe proves nothing: Windows puts one there
    /// that only points to the Store. The answer also names the real program behind a launcher.
    /// </summary>
    public override string? Find()
    {
        if (_found is not null && File.Exists(_found)) return _found;
        return _found = Candidates().Distinct().Select(Ask).FirstOrDefault(p => p is not null);
    }

    private static IEnumerable<string> Candidates()
    {
        if (!OperatingSystem.IsWindows()) return OnPath("python3").Concat(OnPath("python"));
        // Where the installers put it, for a copy of the app that started before Python was installed.
        var own = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        string[] usual = [Path.Combine(own, "Programs", "Python"), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles)];
        return OnPath("python.exe").Concat(OnPath("py.exe")).Concat(usual.Where(Directory.Exists)
            .SelectMany(f => Directory.EnumerateDirectories(f, "Python3*")).OrderDescending()
            .Select(f => Path.Combine(f, "python.exe")).Where(File.Exists));
    }

    /// <summary>The real program behind this one, if it is a Python that is new enough.</summary>
    private static string? Ask(string candidate)
    {
        try
        {
            var start = new ProcessStartInfo(candidate)
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true,
                RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = Path.GetTempPath(),
            };
            foreach (var word in new[] { "-I", "-X", "utf8", "-c", $"import sys; print(sys.executable if sys.version_info >= (3, {OldestMinor}) else '')" })
                start.ArgumentList.Add(word);
            // Python's install manager would download a Python when it has none. Looking must not install anything.
            start.Environment["PYTHON_MANAGER_AUTOMATIC_INSTALL"] = "false";
            using var process = Process.Start(start);
            if (process is null) return null;
            process.StandardInput.Close();
            process.ErrorDataReceived += (_, _) => { };
            process.BeginErrorReadLine();
            var answer = process.StandardOutput.ReadToEndAsync();
            if (!process.WaitForExit(LongestAnswer))
            {
                process.Kill(entireProcessTree: true);
                return null;
            }
            var path = answer.GetAwaiter().GetResult().Trim();
            return process.ExitCode == 0 && Path.IsPathFullyQualified(path) && File.Exists(path) ? path : null;
        }
        catch (Exception fault) when (fault is System.ComponentModel.Win32Exception or IOException or InvalidOperationException) { return null; }
    }

    // -E and -s leave out Python settings and packages of the learner's own, so a script finds the same things on every
    // computer. -B leaves no __pycache__ behind to be mistaken for a result, and -u keeps what was printed when a script is stopped.
    public override IEnumerable<string> Before(string scriptPath) => ["-E", "-s", "-B", "-u", "-X", "utf8", scriptPath];

    public override IReadOnlyDictionary<string, string> Settings { get; } = new Dictionary<string, string>
    {
        // Without this, urllib would send a request for this computer to the proxy that Windows is set to.
        ["no_proxy"] = "127.0.0.1,localhost",
    };
}
