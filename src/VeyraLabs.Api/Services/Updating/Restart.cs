using System.Diagnostics;
using System.Runtime.InteropServices;

namespace VeyraLabs.Api.Services.Updating;

/// <summary>
/// Runs after the old program has stopped serving. It starts the new one and watches that it answers. If it does not,
/// the previous program is put back and started. The old process then only waits, so the window it was started in stays
/// the app's window and closing it still closes the app.
/// </summary>
public static class Restart
{
    public const string FailedOption = "update-failed";
    /// <summary>Given to the new program while this one watches whether it starts, so it keeps what is needed to go back.</summary>
    public const string CheckOption = "update-check";
    private static readonly TimeSpan StartsWithin = TimeSpan.FromSeconds(90);

    public static async Task<int> RunAsync(ProgramFiles files, string version, string address, string[] args,
        Func<string, int, string>? prove, Action<string> say)
    {
        // The window's own Ctrl+C reaches the new program too, and this one leaves when that one has.
        Console.CancelKeyPress += (_, e) => e.Cancel = true;
        // Asking this one to stop, at any point from here, stops the program it has started.
        Process? started = null;
        using var stop = PosixSignalRegistration.Create(PosixSignal.SIGTERM, signal =>
        {
            signal.Cancel = true;
            if (started is { HasExited: false }) started.SafeHandle.Signal(PosixSignal.SIGTERM);
        });
        say($"Starting Veyra Labs {version}.");
        started = Start(files.Program, args, null);
        if (started is not null && await AnswersAsync(started, address, version, prove))
        {
            say($"Veyra Labs was updated to {version}. Keep this window open.");
            await started.WaitForExitAsync();
            return started.ExitCode;
        }

        say($"Version {version} did not start. Putting the previous version back.");
        if (started is { HasExited: false })
        {
            started.Kill(entireProcessTree: true);
            await started.WaitForExitAsync();
        }
        try { files.GoBack(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            say($"It could not be put back ({e.Message}). The version you had is {files.Previous}.");
            return 1;
        }
        started = Start(files.Program, args, version);
        if (started is null) return 1;
        await started.WaitForExitAsync();
        return started.ExitCode;
    }

    private static Process? Start(string program, string[] args, string? failed)
    {
        // The page that asked is still open, so no new tab. The last of two options of one name wins.
        var start = new ProcessStartInfo(program) { UseShellExecute = false };
        foreach (var arg in args.Where(a => !a.StartsWith($"--{FailedOption}=", StringComparison.Ordinal)
            && !a.StartsWith($"--{CheckOption}=", StringComparison.Ordinal) && a != "--OpenBrowser=false"))
            start.ArgumentList.Add(arg);
        start.ArgumentList.Add("--OpenBrowser=false");
        start.ArgumentList.Add(failed is null ? $"--{CheckOption}=true" : $"--{FailedOption}={failed}");
        try { return Process.Start(start); }
        catch (System.ComponentModel.Win32Exception) { return null; }
    }

    private static async Task<bool> AnswersAsync(Process process, string address, string version, Func<string, int, string>? prove)
    {
        var clock = Stopwatch.StartNew();
        while (clock.Elapsed < StartsWithin && !process.HasExited)
        {
            if (await SecondCopy.RunningVersionAsync(address, prove) is ({ } running, true) && running == version) return true;
            await Task.Delay(500);
        }
        return false;
    }
}
