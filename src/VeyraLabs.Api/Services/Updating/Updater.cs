using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.Json.Serialization;
using Microsoft.Data.Sqlite;

namespace VeyraLabs.Api.Services.Updating;

/// <summary>Stage is "idle", "downloading", "checking", "restarting" or "failed".</summary>
public sealed record InstallState(string Current, bool Available, string? Why, string Stage, int Percent, string? Message,
    long ProgramBytes = 0, long PreviousBytes = 0);
public sealed record InstallRequest(string Version, bool Confirmed);

[JsonSerializable(typeof(InstallState))]
[JsonSerializable(typeof(InstallRequest))]
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
public sealed partial class InstallJson : JsonSerializerContext;

/// <summary>What an update needs to know about the copy it is replacing.</summary>
public sealed class InstallSetup
{
    /// <summary>The published one-file program, or null when the app runs some other way and there is nothing to replace.</summary>
    public string? Program { get; init; }
    public required string DataDirectory { get; init; }
    public IReadOnlyList<string> Keys { get; init; } = ReleaseCheck.Keys;
    /// <summary>The download for this computer, as its name ends.</summary>
    public string? FileEnding { get; init; } = OperatingSystem.IsWindows() ? "-win-x64.zip" : OperatingSystem.IsLinux() ? "-linux-x64.tar.gz" : null;
    /// <summary>Asks a new program for its version, which shows that it runs on this computer at all.</summary>
    public Func<string, CancellationToken, Task<string?>> VersionOf { get; init; } = Updater.AskVersionAsync;
    /// <summary>A version that was tried just now and did not start.</summary>
    public string? FailedVersion { get; init; }
}

/// <summary>
/// "Update now": downloads the newer release, checks that it is genuine, puts it in the program's place and asks for a
/// restart. Nothing is replaced until every check has passed. Progress is in the data folder, which is not touched
/// apart from a copy of the database made first.
/// </summary>
public sealed class Updater(InstallSetup setup, Updates updates, HttpMessageHandler handler, JobLog jobs,
    IHostApplicationLifetime lifetime, ILogger<Updater> log)
{
    public const string VersionCheck = "--version-check";
    private const long LargestDownload = 200L * 1024 * 1024;
    private static readonly TimeSpan Longest = TimeSpan.FromMinutes(20);
    private readonly Lock _gate = new();
    private string _stage = setup.FailedVersion is null ? "idle" : "failed";
    private int _percent;
    private string? _message = setup.FailedVersion is null ? null
        : $"Version {setup.FailedVersion} did not start, so the version you had is back. Your progress is as it was.";

    /// <summary>Set once the new program is in place, so it is started when this one has closed.</summary>
    public ProgramFiles? Swapped { get; private set; }
    public string Installing { get; private set; } = "";
    /// <summary>The install in progress, for tests to wait on.</summary>
    public Task Work { get; private set; } = Task.CompletedTask;

    /// <summary>True while an update is downloading, checking or putting the new program in place.</summary>
    public bool Busy { get { lock (_gate) return _stage is not ("idle" or "failed"); } }

    public InstallState State()
    {
        var why = WhyNot();
        var program = setup.Program;
        var (size, previous) = program is null ? (0L, 0L) : (Size(program), Size(new ProgramFiles(program).Previous));
        lock (_gate) return new(Updates.Here().Current, why is null, why, _stage, _percent, _message, size, previous);
    }

    private static long Size(string path) => new FileInfo(path) is { Exists: true } file ? file.Length : 0;

    private string? WhyNot()
    {
        if (setup.Program is null || setup.FileEnding is null) return "This copy was not started from a download, so update it the way you got it.";
        if (setup.Keys.Count == 0) return "This version cannot check a download's signature yet.";
        return new ProgramFiles(setup.Program).Writable() ? null
            : "Veyra Labs may not write to its own folder. Download the new version instead.";
    }

    public InstallState Start(InstallRequest request)
    {
        if (!request.Confirmed) throw new LabException("Confirm the update first.", 400);
        if (WhyNot() is { } why) throw new LabException(why, 409);
        if (jobs.List().Any(j => j.EndedAt is null)) throw new LabException("Something is still being worked on. Wait for it to finish, then update.", 409);
        lock (_gate)
        {
            if (_stage is not ("idle" or "failed")) throw new LabException("An update is already in progress.", 409);
            (_stage, _percent, _message) = ("downloading", 0, null);
        }
        // Not tied to the request: closing the page does not stop an update half way.
        Work = Task.Run(() => InstallAsync(request.Version));
        return State();
    }

    private async Task InstallAsync(string version)
    {
        var files = new ProgramFiles(setup.Program!);
        var folder = Path.Combine(setup.DataDirectory, "update");
        try
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(lifetime.ApplicationStopping);
            limit.CancelAfter(Longest);
            var cancel = limit.Token;
            // Asked again now, so what is installed is what GitHub offers today.
            var release = (await updates.CheckAsync(cancel)).Newer;
            if (release is null || release.Version != version)
                throw new LabException("What GitHub offers has changed. Check for updates again.", 409);
            var name = $"VeyraLabs-{version}{setup.FileEnding}";
            if (release.File != name || release.Download is null)
                throw new LabException("This release has no download for this computer.", 409);

            if (Directory.Exists(folder)) Directory.Delete(folder, true);
            Directory.CreateDirectory(folder);
            var from = new Uri(release.Download);
            using var client = new HttpClient(handler, disposeHandler: false) { Timeout = Longest };
            // The signature is checked first: nothing large is fetched for a release that is not signed.
            var checksum = ReleaseCheck.SignedChecksum(
                await Download.BytesAsync(client, new Uri(from, ReleaseCheck.Sums), 64 * 1024, cancel),
                await Download.BytesAsync(client, new Uri(from, ReleaseCheck.Signature), 4 * 1024, cancel), name, setup.Keys);

            var path = Path.Combine(folder, name);
            await using (var to = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                await Download.ToAsync(client, from, to, LargestDownload, p => { lock (_gate) _percent = p; }, cancel);

            Stage("checking");
            // Held open from the checksum to the last byte unpacked, so what was checked is what is installed.
            await using (var archive = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (Convert.ToHexStringLower(await SHA256.HashDataAsync(archive, cancel)) != checksum)
                    throw new LabException("The download does not match its signed checksum, so nothing was installed. Try again.", 502);
                archive.Position = 0;
                files.Unpack(archive, name, version, folder);
            }
            File.Delete(path);
            if (await setup.VersionOf(files.Next, cancel) != version)
                throw new LabException($"The new program would not run on this computer, so you still have {Updates.Here().Current}. An antivirus program can cause this.", 502);

            KeepCopyOfProgress();
            files.Swap();
            CopyTexts(folder, Path.GetDirectoryName(files.Program)!);
            (Swapped, Installing) = (files, version);
            Stage("restarting");
            lifetime.StopApplication();
        }
        catch (Exception e)
        {
            log.LogError(e, "The update to {Version} did not finish", version);
            try { File.Delete(files.Next); }
            catch (Exception left) when (left is IOException or UnauthorizedAccessException) { }
            lock (_gate)
            {
                _stage = "failed";
                _message = e switch
                {
                    LabException => e.Message,
                    HttpRequestException or OperationCanceledException => "The download did not finish, so nothing was installed. Check your connection and try again.",
                    IOException or UnauthorizedAccessException => "A file could not be written, so nothing was installed. Check that the disk has room.",
                    _ => "The update did not finish, so nothing was installed. The Veyra Labs window has the details.",
                };
            }
        }
    }

    private void Stage(string stage)
    {
        lock (_gate) _stage = stage;
    }

    public const string CopyName = "before-update.db";

    /// <summary>The database as it was before the new version first opened it, without the AI settings and their keys.</summary>
    private void KeepCopyOfProgress()
    {
        var database = Path.Combine(setup.DataDirectory, "veyralabs.db");
        if (!File.Exists(database)) return;
        var copy = Path.Combine(setup.DataDirectory, CopyName);
        File.Delete(copy);
        using var source = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = database, Mode = SqliteOpenMode.ReadOnly, Pooling = false }.ToString());
        using var target = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = copy, Pooling = false }.ToString());
        source.Open();
        target.Open();
        source.BackupDatabase(target);
        // A key removed in Settings later must not live on here. VACUUM writes the file anew, so nothing is left in it.
        using var forget = target.CreateCommand();
        forget.CommandText = "DELETE FROM settings WHERE key='ai'; VACUUM;";
        forget.ExecuteNonQuery();
    }

    // The license texts beside the program are those of the new one. Not worth stopping an update over.
    private void CopyTexts(string from, string to)
    {
        foreach (var file in new[] { "LICENSE", "THIRD-PARTY-NOTICES.md", "THIRD-PARTY-MANUALS.txt" })
        {
            try
            {
                if (File.Exists(Path.Combine(from, file))) File.Copy(Path.Combine(from, file), Path.Combine(to, file), overwrite: true);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log.LogWarning(e, "{File} was not replaced", file); }
        }
    }

    public static async Task<string?> AskVersionAsync(string program, CancellationToken cancel)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        // Long, because an antivirus program may read a new file all through before it lets it start.
        limit.CancelAfter(TimeSpan.FromMinutes(2));
        try
        {
            using var process = Process.Start(new ProcessStartInfo(program, [VersionCheck]) { UseShellExecute = false, RedirectStandardOutput = true })!;
            try
            {
                var said = await process.StandardOutput.ReadToEndAsync(limit.Token);
                await process.WaitForExitAsync(limit.Token);
                return process.ExitCode == 0 ? said.Trim() : null;
            }
            finally
            {
                if (!process.HasExited) process.Kill(entireProcessTree: true);
            }
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException || e is OperationCanceledException && !cancel.IsCancellationRequested)
        {
            return null;
        }
    }
}
