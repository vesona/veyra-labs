namespace VeyraLabs.Api.Labs.Vmware;

/// <summary>One snapshot as VMware's snapshot file lists it. <c>Made</c> is null when the file does not say.</summary>
public sealed record VmSnapshot(string Name, DateTimeOffset? Made);

/// <summary>
/// What a VM takes on disk, measured from its folder, and the snapshots it has. Settings, Storage and the list of lab
/// VMs both use this, so they show the same numbers.
/// </summary>
public static partial class VmFiles
{
    private static readonly EnumerationOptions All = new() { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };

    /// <summary>
    /// Every file of the VM, and the part that is there because of snapshots: the disks VMware writes changes to after
    /// one, and what it saved of each. VMware keeps no size for each snapshot alone.
    /// </summary>
    public static (long Total, long Snapshots) Measure(string vmx, string vmRoot)
    {
        var folder = Path.GetDirectoryName(Path.GetFullPath(vmx))!;
        if (!Directory.Exists(folder)) return (0, 0);
        // A .vmx that sits directly in the VM folder shares it with others, so only the folder's own files count.
        var alone = vmRoot.Length == 0 || !string.Equals(folder, Path.GetFullPath(vmRoot), StringComparison.OrdinalIgnoreCase);
        long total = 0, snapshots = 0;
        var any = Snapshots(vmx).Length > 0;
        try
        {
            foreach (var file in new DirectoryInfo(folder).EnumerateFiles("*", alone ? All : new EnumerationOptions()))
            {
                total += file.Length;
                if (any && SnapshotFile().IsMatch(file.Name)) snapshots += file.Length;
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return (total, snapshots);
    }

    /// <summary>
    /// The network each adapter is set to in the VM's file as it is now: "hostonly", "nat", "bridged", "custom", "off"
    /// for one that does not start connected. Null when the file cannot be read.
    /// </summary>
    public static string[]? Networks(string vmx)
    {
        if (Settings(vmx) is not { } values) return null;
        string Get(string key) => values.GetValueOrDefault(key, "");
        bool Is(string key, string value) => Get(key).Equals(value, StringComparison.OrdinalIgnoreCase);
        return [.. Enumerable.Range(0, 10).Select(i => $"ethernet{i}").Where(e => Is($"{e}.present", "TRUE")).Select(e =>
            Is($"{e}.startConnected", "FALSE") ? "off"
            : Is($"{e}.connectionType", "hostonly") || (Is($"{e}.connectionType", "custom") && Is($"{e}.vnet", "VMnet1")) ? "hostonly"
            : Is($"{e}.connectionType", "custom") ? (Is($"{e}.vnet", "VMnet8") ? "nat" : Is($"{e}.vnet", "VMnet0") ? "bridged" : "custom")
            : Is($"{e}.connectionType", "nat") ? "nat"
            : "bridged")]; // VMware's meaning when nothing is said
    }

    // VMware's files are lines of name = "value". Null when there is no such file or it cannot be read.
    private static Dictionary<string, string>? Settings(string path)
    {
        var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        try
        {
            if (!File.Exists(path)) return null;
            foreach (var line in File.ReadLines(path))
                if (line.IndexOf('=') is var at and > 0) values[line[..at].Trim()] = line[(at + 1)..].Trim().Trim('"');
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        return values;
    }

    /// <summary>The snapshots VMware lists for a VM, oldest first.</summary>
    public static VmSnapshot[] Snapshots(string vmx)
    {
        if (Settings(Path.ChangeExtension(vmx, ".vmsd")) is not { } values) return [];

        return [.. values.Keys.Where(k => SnapshotName().IsMatch(k))
            .Select(k => new VmSnapshot(values[k], Made(values, k[..k.IndexOf('.')])))
            .OrderBy(s => s.Made)];
    }

    // VMware writes the time as two halves of a count of microseconds since 1970.
    private static DateTimeOffset? Made(Dictionary<string, string> values, string snapshot) =>
        long.TryParse(values.GetValueOrDefault($"{snapshot}.createTimeHigh"), out var high) &&
        long.TryParse(values.GetValueOrDefault($"{snapshot}.createTimeLow"), out var low) && high is > 0 and < 1_000_000
            ? DateTimeOffset.UnixEpoch.AddTicks(((high << 32) | (uint)low) * 10)
            : null;

    [System.Text.RegularExpressions.GeneratedRegex(@"^snapshot\d+\.displayName$", System.Text.RegularExpressions.RegexOptions.IgnoreCase)]
    private static partial System.Text.RegularExpressions.Regex SnapshotName();

    // Disks of changes (name-000001.vmdk, also in parts), saved state (.vmsn) and saved memory (name-Snapshot1.vmem).
    [System.Text.RegularExpressions.GeneratedRegex(@"(-\d{6}(-s\d+)?\.vmdk|\.vmsn|-Snapshot\d+\.vmem)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase)]
    private static partial System.Text.RegularExpressions.Regex SnapshotFile();
}
