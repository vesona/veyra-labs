using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

namespace VeyraLabs.Api.Labs.Provisioning;

/// <summary>What the provisioner needs from this computer, so tests can stand in for it.</summary>
public interface IVmHost
{
    HostMemory Memory();
    int Processors { get; }
    HostDisk Disk(string folder);
    string DefaultVmFolder { get; }
    /// <summary>The VMware tool that is missing, or null when both are installed.</summary>
    string? MissingTool { get; }
    Task ImportAsync(string ova, string vmx, CancellationToken cancel);
    Task GrowDiskAsync(string vmdk, int gigabytes, CancellationToken cancel);
    /// <summary>True when VMware's disk tool is installed.</summary>
    bool CanMakeDisks { get; }
    /// <summary>Makes an empty disk that grows as it fills.</summary>
    Task CreateDiskAsync(string vmdk, int gigabytes, CancellationToken cancel);
}

public sealed partial class VmHost(IConfiguration configuration) : IVmHost
{
    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatus
    {
        public uint Length, Load;
        public ulong TotalPhysical, FreePhysical, TotalPageFile, FreePageFile, TotalVirtual, FreeVirtual, FreeExtendedVirtual;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);

    public HostMemory Memory()
    {
        var status = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
        if (!OperatingSystem.IsWindows() || !GlobalMemoryStatusEx(ref status))
            throw new LabException("This computer's free memory could not be read, so no VM will be created.");
        return new((long)(status.TotalPhysical >> 20), (long)(status.FreePhysical >> 20));
    }

    public int Processors => Environment.ProcessorCount;

    public HostDisk Disk(string folder)
    {
        try
        {
            var drive = new DriveInfo(Path.GetPathRoot(Path.GetFullPath(folder))!);
            return new(drive.TotalSize >> 20, drive.AvailableFreeSpace >> 20);
        }
        catch (Exception e) when (e is IOException or ArgumentException or UnauthorizedAccessException)
        {
            return new(0, 0); // an unreadable drive counts as full
        }
    }

    public string DefaultVmFolder => VmwareDefaultFolder(OperatingSystem.IsWindows()
        ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "VMware", "preferences.ini")
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".vmware", "preferences"));

    /// <summary>The folder VMware's own preferences name for new VMs, or empty when it is not set or cannot be read.</summary>
    public static string VmwareDefaultFolder(string preferences)
    {
        try
        {
            foreach (var line in File.ReadLines(preferences))
            {
                var at = line.IndexOf('=');
                if (at < 0 || !line[..at].Trim().Equals("prefvmx.defaultVMPath", StringComparison.OrdinalIgnoreCase)) continue;
                var value = line[(at + 1)..].Trim().Trim('"');
                return Path.IsPathFullyQualified(value) ? value : "";
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return "";
    }

    private string? Find(string relative) => new[]
    {
        configuration["VmrunPath"] is { Length: > 0 } vmrun ? Path.Combine(Path.GetDirectoryName(vmrun)!, relative) : null,
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "VMware", "VMware Workstation", relative),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "VMware", "VMware Workstation", relative),
    }.FirstOrDefault(p => p is not null && File.Exists(p));

    private const string OvfTool = @"OVFTool\ovftool.exe";
    private const string DiskManager = "vmware-vdiskmanager.exe";

    public string? MissingTool => Find(OvfTool) is null ? "ovftool.exe" : Find(DiskManager) is null ? DiskManager : null;

    public Task ImportAsync(string ova, string vmx, CancellationToken cancel) =>
        RunAsync(OvfTool, cancel, "--acceptAllEulas", "--lax", ova, vmx);

    public Task GrowDiskAsync(string vmdk, int gigabytes, CancellationToken cancel) =>
        RunAsync(DiskManager, cancel, "-x", $"{gigabytes}GB", vmdk);

    public bool CanMakeDisks => Find(DiskManager) is not null;

    public Task CreateDiskAsync(string vmdk, int gigabytes, CancellationToken cancel) =>
        RunAsync(DiskManager, cancel, "-c", "-s", $"{gigabytes}GB", "-a", "lsilogic", "-t", "0", vmdk);

    private async Task RunAsync(string tool, CancellationToken cancel, params string[] args)
    {
        var start = new ProcessStartInfo(Find(tool) ?? throw new LabException($"VMware's {Path.GetFileName(tool)} was not found."))
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
        };
        foreach (var arg in args) start.ArgumentList.Add(arg);
        using var process = Process.Start(start)!;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromMinutes(20));
        var output = process.StandardOutput.ReadToEndAsync(limit.Token);
        var error = process.StandardError.ReadToEndAsync(limit.Token);
        try { await process.WaitForExitAsync(limit.Token); }
        catch (OperationCanceledException)
        {
            process.Kill(true);
            throw new LabException($"VMware's {Path.GetFileName(tool)} took too long and was stopped. Check VMware, then try again.");
        }
        if (process.ExitCode != 0)
            throw new LabException($"VMware's {Path.GetFileName(tool)} failed.{LabException.Said("It", $"{await output}\n{await error}".Trim())} Check VMware, then try again.");
    }
}

/// <summary>
/// One system image from its maker, downloaded once and checked against the checksum they publish.
/// <paramref name="checksums"/> is the file in <paramref name="release"/> that lists them, one image to a line.
/// </summary>
public abstract class OsImage(string system, string fileName, string release, string checksums,
    HttpMessageHandler handler, string folder, Func<string?>? chosen, Action<string>? made)
{
    /// <summary>The checksum on this line when it is about the file, or null.</summary>
    protected abstract string? ChecksumOf(string line, string file);

    private readonly HttpClient _http = new(handler) { Timeout = System.Threading.Timeout.InfiniteTimeSpan };

    /// <summary>Where the next download goes: the learner's choice, or the data folder.</summary>
    public string Folder => chosen?.Invoke() is { Length: > 0 } other ? other : folder;

    // An image downloaded before the folder was changed is still used where it is.
    public string FilePath => new[] { Path.Combine(Folder, fileName), Path.Combine(folder, fileName) }.FirstOrDefault(File.Exists)
        ?? Path.Combine(Folder, fileName);
    public bool Ready => File.Exists(FilePath);

    // A second request (a reload, another tab) waits: it would otherwise delete the first one's partial file.
    private readonly SemaphoreSlim _download = new(1, 1);

    public async Task DownloadAsync(Action<int> percent, CancellationToken cancel)
    {
        await _download.WaitAsync(cancel);
        try { await FetchAsync(percent, cancel); }
        finally { _download.Release(); }
    }

    // Kept in the data folder, not beside the image, which may be in a folder that others can write to.
    private string Kept => Path.Combine(folder, fileName + ".sha256");

    private void Keep(string checksum)
    {
        Directory.CreateDirectory(folder);
        File.WriteAllText(Kept, checksum);
    }

    private async Task<string> PublishedAsync(CancellationToken cancel)
    {
        var sums = await _http.GetStringAsync(release + checksums, cancel);
        return sums.Split('\n').Select(l => ChecksumOf(l.Trim(), fileName)).FirstOrDefault(c => c is not null)
            ?? throw new LabException($"{system}'s checksum list does not include the image.", 502);
    }

    /// <summary>
    /// Refuses an image that is not the one its maker published, before a VM is made from it. An image that was checked
    /// when it was downloaded needs no internet again; any other is compared with their current list.
    /// </summary>
    public async Task VerifyAsync(CancellationToken cancel)
    {
        string found;
        await using (var file = File.OpenRead(FilePath))
            found = Convert.ToHexString(await SHA256.HashDataAsync(file, cancel));
        if (File.Exists(Kept) && found.Equals(File.ReadAllText(Kept).Trim(), StringComparison.OrdinalIgnoreCase)) return;
        string published;
        try { published = await PublishedAsync(cancel); }
        catch (HttpRequestException) { throw new LabException($"The {system} image could not be checked. Connect to the internet, then try again.", 502); }
        if (!found.Equals(published, StringComparison.OrdinalIgnoreCase))
            throw new LabException($"{FilePath} is not the image {system} publishes now. Delete it, then download it again.", 409);
        Keep(published);
    }

    private async Task FetchAsync(Action<int> percent, CancellationToken cancel)
    {
        if (Ready) return;
        var target = Path.Combine(Folder, fileName);
        var partial = target + ".part";
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            var expected = await PublishedAsync(cancel);

            using var response = await _http.GetAsync(release + fileName, HttpCompletionOption.ResponseHeadersRead, cancel);
            response.EnsureSuccessStatusCode();
            var length = response.Content.Headers.ContentLength ?? 0;
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            // Recorded first: if the app is closed part way, the storage page and "clear data" still know the file is ours.
            made?.Invoke(partial);
            await using (var from = await response.Content.ReadAsStreamAsync(cancel))
            await using (var to = File.Create(partial))
            {
                var buffer = new byte[1 << 20];
                long done = 0;
                int read, shown = -1;
                while ((read = await from.ReadAsync(buffer, cancel)) > 0)
                {
                    hash.AppendData(buffer, 0, read);
                    await to.WriteAsync(buffer.AsMemory(0, read), cancel);
                    done += read;
                    var now = length > 0 ? (int)(done * 100 / length) : 0;
                    if (now != shown) percent(shown = now);
                }
            }
            if (!Convert.ToHexString(hash.GetHashAndReset()).Equals(expected, StringComparison.OrdinalIgnoreCase))
                throw new LabException($"The downloaded image does not match {system}'s checksum. It was deleted; try again.", 502);
            File.Move(partial, target);
            made?.Invoke(target);
            Keep(expected);
        }
        catch (Exception e) when (e is HttpRequestException or IOException or UnauthorizedAccessException)
        {
            throw new LabException(e is HttpRequestException
                ? $"The {system} image could not be downloaded. Check your internet connection, then try again."
                : $"The {system} image could not be saved. Check the free space on the drive, then try again.", 502);
        }
        finally
        {
            if (File.Exists(partial)) File.Delete(partial);
        }
    }
}

/// <summary>Ubuntu's official cloud image.</summary>
public sealed class UbuntuImage(HttpMessageHandler handler, string folder, Func<string?>? chosen = null, Action<string>? made = null)
    : OsImage("Ubuntu", FileName, "https://cloud-images.ubuntu.com/releases/26.04/release/", "SHA256SUMS", handler, folder, chosen, made)
{
    public const string FileName = "ubuntu-26.04-server-cloudimg-amd64.ova";
    public const int ApproximateMb = 775;

    // "<checksum> *<file>"
    protected override string? ChecksumOf(string line, string file) =>
        line.Split([' ', '*'], StringSplitOptions.RemoveEmptyEntries) is [var sum, var name] && name == file ? sum : null;
}
