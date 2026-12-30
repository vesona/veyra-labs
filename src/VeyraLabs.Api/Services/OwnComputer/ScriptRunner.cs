using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Services;

/// <summary>
/// Runs a script with the real PowerShell or Python in a folder made for it. This is not a sandbox: the script can do anything the
/// person running the app can do. The folder, the short environment and the limits guard against accidents and runaway
/// scripts only.
/// </summary>
public static partial class ScriptRunner
{
    private const int OutputLimit = 100_000;
    // Clock time says little on a busy computer, so a script is stopped for the processor time it used itself. The long
    // clock limit is for one that only waits.
    private static readonly TimeSpan MostWork = TimeSpan.FromSeconds(20), Longest = TimeSpan.FromMinutes(2);

    public enum Limit { None, Work, Waiting }

    /// <summary>Which limit a script has reached that has run this long and had this much of the processor.</summary>
    public static Limit Reached(TimeSpan running, TimeSpan processor) =>
        processor >= MostWork ? Limit.Work : running >= Longest ? Limit.Waiting : Limit.None;

    /// <param name="extra">Variables of this one run, such as the address of the practice API.</param>
    public static async Task<(string Output, string Error, int Code)> RunAsync(ScriptProgram program, string folder, string script,
        IEnumerable<string> arguments, IReadOnlyDictionary<string, string>? extra = null, CancellationToken stop = default)
    {
        var path = program.Find() ?? throw new LabException(program.Missing, 409);
        var start = new ProcessStartInfo(path)
        {
            WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
        };
        foreach (var word in program.Before(Path.Combine(folder, script)).Concat(arguments)) start.ArgumentList.Add(word);
        Trim(start, folder, program.Settings.Concat(extra ?? new Dictionary<string, string>()));

        using var process = Process.Start(start) ?? throw new LabException($"{program.Name} could not be started.", 500);
        using var limits = OperatingSystem.IsWindows() ? JobLimits.Hold(process) : null;
        using var time = CancellationTokenSource.CreateLinkedTokenSource(stop);
        var reached = Limit.None;
        var since = Stopwatch.GetTimestamp();
        using var watch = new Timer(_ =>
        {
            try
            {
                var now = Reached(Stopwatch.GetElapsedTime(since), process.HasExited ? TimeSpan.Zero : process.TotalProcessorTime);
                if (now == Limit.None) return;
                reached = now;
                time.Cancel();
            }
            // The script ended while it was being looked at.
            catch (Exception fault) when (fault is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        }, null, 250, 250);
        process.StandardInput.Close();
        var tooMuch = false;
        var (output, error) = (new StringBuilder(), new StringBuilder());
        async Task Read(StreamReader from, StringBuilder text)
        {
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
        }
        try
        {
            await Task.WhenAll(Read(process.StandardOutput, output), Read(process.StandardError, error), process.WaitForExitAsync(time.Token));
            return (Plain(output), Plain(error), process.ExitCode);
        }
        catch (OperationCanceledException)
        {
            // Asked for: a service runs until its questions are answered.
            if (stop.IsCancellationRequested && !tooMuch && reached == Limit.None) return (Plain(output), Plain(error), 0);
            // Said instead of an answer, so a check is never failed for it.
            if (!tooMuch && reached == Limit.Waiting)
                throw new LabException($"The script took more than {Longest.TotalMinutes:0} minutes, so it was stopped. Try again. If it happens again, look for a wait that never ends.", 409);
            return ("", tooMuch ? "Stopped: the script printed too much." : "Stopped: the script did too much work. Look for a loop that never ends.", 124);
        }
        finally
        {
            try
            {
                process.Kill(entireProcessTree: true);
                // Until it is gone, Windows keeps its folder from being deleted.
                process.WaitForExit(2000);
            }
            catch (InvalidOperationException) { }
        }
    }

    // The script gets what its program needs to start, and none of the app's own variables.
    private static void Trim(ProcessStartInfo start, string folder, IEnumerable<KeyValuePair<string, string>> settings)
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
        foreach (var (name, value) in settings) start.Environment[name] = value;
    }

    private static string Plain(StringBuilder text) => Colours().Replace(text.ToString(), "").Replace("\r\n", "\n");

    [GeneratedRegex("\u001b\\[[0-9;?]*[A-Za-z]")] private static partial Regex Colours();
}
