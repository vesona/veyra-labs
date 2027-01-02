using System.Diagnostics;
using System.Text.Json.Serialization;
using VeyraLabs.Api.Labs.Provisioning;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.Data;

/// <summary>
/// One folder or large file. <c>Id</c> is what a request names it by; <c>Folder</c> is what "Open folder" opens.
/// </summary>
/// <param name="Lost">For something removable: what is lost with it, asked about before it goes.</param>
/// <param name="Ours">False for a VM the app neither made nor was given. It is listed, and left out of the totals.</param>
/// <param name="MemoryMb">For a VM: the most memory its settings let it use, or 0 when they do not say.</param>
public sealed record StorageItem(string Id, string Group, string Name, string Folder, long Bytes, string Note, string[] Tags, bool Removable = false,
    string Lost = "", bool Ours = true, int MemoryMb = 0, int Processors = 0, bool Running = false);

public sealed record StorageTotal(string Id, string Label, long Bytes);

/// <summary>What the app is using now, and what the computer has. A value that could not be read is 0.</summary>
public sealed record StorageComputer(long AppMemoryBytes, long MemoryMb, int Processors, long DiskFreeMb);

public sealed record StorageReport(string VmFolder, string ImageFolder, StorageItem[] Items, StorageTotal[] Totals, StorageComputer Computer);

/// <summary>A machine the learner set up and connected by its address, so the app knows of no files.</summary>
public sealed record ConnectedMachine(string Name, string Address);

public sealed record StorageRequest(string Id, bool Confirmed = false);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(StorageReport))]
[JsonSerializable(typeof(StorageRequest))]
public sealed partial class StorageJson : JsonSerializerContext;

/// <summary>The files this app downloaded or built outside the places only it writes to.</summary>
public static class MadeFiles
{
    private static readonly object Gate = new();

    private static string List(string dataDirectory) => System.IO.Path.Combine(dataDirectory, "made.txt");

    public static void Add(string dataDirectory, string path)
    {
        lock (Gate)
        {
            if (Contains(dataDirectory, path)) return;
            Directory.CreateDirectory(dataDirectory);
            File.AppendAllLines(List(dataDirectory), [System.IO.Path.GetFullPath(path)]);
        }
    }

    public static bool Contains(string dataDirectory, string path) =>
        File.Exists(List(dataDirectory)) && File.ReadLines(List(dataDirectory)).Contains(System.IO.Path.GetFullPath(path), StringComparer.OrdinalIgnoreCase);
}

/// <summary>
/// Shows where Veyra Labs' files and the lab VMs are. A request only ever names an entry of the list built here,
/// so nothing else can be opened or removed, and only files the app made itself can be removed.
/// Everything is measured when asked for, never at start.
/// </summary>
public sealed class StorageView(string dataDirectory, Store store, Provisioner vms, Action<string>? open = null)
{
    private const string Data = "data", Machines = "vms", Downloads = "files";

    /// <summary>The published program, or null when the app runs some other way.</summary>
    public string? Program { get; init; }
    /// <summary>True while an update is writing the files that could otherwise be removed.</summary>
    public Func<bool> Updating { get; init; } = () => false;
    public Func<bool> KeepsPrevious { get; init; } = () => true;
    public Func<IEnumerable<ConnectedMachine>> Connected { get; init; } = () => [];
    public IVmrun? Vmrun { get; init; }

    /// <summary>The report, with which VMs are on at this moment.</summary>
    public async Task<StorageReport> ReportAsync(CancellationToken cancel = default)
    {
        var report = Report();
        if (Vmrun is not { Available: true } || !report.Items.Any(i => i.Group == Machines)) return report;
        try
        {
            var running = (await Vmrun.RunAsync(cancel, "list")).Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Where(Path.IsPathFullyQualified).Select(Path.GetFullPath).ToHashSet(StringComparer.OrdinalIgnoreCase);
            return report with { Items = [.. report.Items.Select(i => i.Group == Machines && running.Contains(i.Id) ? i with { Running = true } : i)] };
        }
        // The sizes are still right when VMware does not answer.
        catch (LabException) { return report; }
    }

    public StorageReport Report()
    {
        var vmFolder = vms.Settings().Folder!;
        var imageFolder = vms.Image.Folder;
        var items = new List<StorageItem>();
        AddData(items);
        AddMachines(items, vmFolder);
        AddImages(items, vmFolder, imageFolder);
        AddLeftovers(items);
        return new(vmFolder, imageFolder, [.. items], Totals(items), Computer());
    }

    private StorageTotal[] Totals(List<StorageItem> items)
    {
        var inside = Path.GetFullPath(dataDirectory) + Path.DirectorySeparatorChar;
        var vmBytes = items.Where(i => i.Group == Machines && i.Ours).Sum(i => i.Bytes);
        var downloads = items.Where(i => i.Group == Downloads && i.Ours && !IsBackup(i.Id)).ToArray();
        var backups = items.Where(i => IsBackup(i.Id)).ToArray();
        var unpacked = SizeOf(Path.Combine(dataDirectory, "bundle"));
        var program = unpacked + (Program is null ? 0 : SizeOfFile(Program));
        // The rest of the data folder: what is in it, less what is counted under another heading.
        var counted = downloads.Concat(backups).Concat(items.Where(i => i.Group == Machines && i.Ours))
            .Where(i => i.Id.StartsWith(inside, StringComparison.OrdinalIgnoreCase)).Sum(i => i.Bytes);
        var work = Math.Max(0, SizeOf(dataDirectory) - counted - unpacked);
        return
        [
            new("vms", "Virtual machines", vmBytes),
            new("downloads", "Downloads and leftovers", downloads.Sum(i => i.Bytes)),
            new("backups", "Backup copies", backups.Sum(i => i.Bytes)),
            new("work", "Your work and settings", work),
            new("program", "The program", program),
        ];
    }

    private bool IsBackup(string path) => path == BeforeUpdate || path == PreviousProgram;
    private string BeforeUpdate => Path.Combine(dataDirectory, Services.Updating.Updater.CopyName);
    private string? PreviousProgram => Program is null ? null : new Services.Updating.ProgramFiles(Program).Previous;

    private StorageComputer Computer()
    {
        long memory = 0, free = 0;
        var processors = 0;
        // Each on its own: a figure this computer will not give must not hide the sizes.
        try { memory = vms.Host.Memory().TotalMb; } catch (Exception e) when (e is LabException or IOException) { }
        try { processors = vms.Host.Processors; } catch (Exception e) when (e is LabException or IOException) { }
        try { free = vms.Host.Disk(dataDirectory).FreeMb; } catch (Exception e) when (e is LabException or IOException or ArgumentException or UnauthorizedAccessException) { }
        return new(Environment.WorkingSet, memory, processors, free);
    }

    /// <summary>What updates leave behind: the copy of the database, the program before this one, and the download folder.</summary>
    private void AddLeftovers(List<StorageItem> items)
    {
        var busy = Updating();
        void Add_(string path, string name, string note, string lost)
        {
            if (File.Exists(path))
                items.Add(new(path, Downloads, name, Path.GetDirectoryName(path)!, SizeOfFile(path), note, [], Removable: !busy, Lost: lost));
        }
        Add_(BeforeUpdate, "Your work as it was before the last update", "A copy of the database, made in case an update goes wrong.",
            "You can no longer go back to your work as it was before the last update. What you have now stays.");
        if (PreviousProgram is { } previous)
            Add_(previous, "The version before this one",
                KeepsPrevious() ? "The program you had before the last update." : "It is removed the next time Veyra Labs starts, as you chose under Updates.",
                "You can no longer go back to that version without downloading it again.");
        var update = Path.Combine(dataDirectory, "update");
        var left = SizeOf(update);
        if (left > 0)
            items.Add(new(update, Downloads, "Left over from an update", update, left, "Only used while an update is being installed.", [],
                Removable: !busy, Lost: "Nothing you need. The next update downloads its own files."));
        foreach (var log in new[] { "last-failed-vmware.log", "last-failed-console.log" })
            Add_(Path.Combine(dataDirectory, "images", log), "Log of a VM that failed to build", "Only for finding out why.",
                "You lose the record of why that VM failed to build.");
    }

    public void Open(string id)
    {
        Reveal(Find(id).Folder);
    }

    /// <summary>
    /// Opens a folder named by what it is: "vms", "images", "vmware" (VMware's own default), "key", or a registered VM's
    /// ID. A page never sends a path.
    /// </summary>
    public void OpenKnown(string what) => Reveal(what switch
    {
        "vms" => vms.Settings().Folder!,
        "images" => vms.Image.Folder,
        "vmware" => vms.Host.DefaultVmFolder,
        "key" => Path.Combine(dataDirectory, "ssh"),
        _ => Path.GetDirectoryName(store.Labs().FirstOrDefault(l => l.Id == what)?.VmxPath) ?? throw new LabException("That is not a folder Veyra Labs knows.", 404),
    });

    private void Reveal(string folder)
    {
        if (!Directory.Exists(folder)) throw new LabException("That folder is not there.", 404);
        (open ?? Show)(folder);
    }

    public StorageReport Remove(string id, bool confirmed)
    {
        if (!confirmed) throw new LabException("Removing a file needs your explicit approval.");
        var item = Find(id);
        if (!item.Removable) throw new LabException("Veyra Labs does not remove that. Open its folder and decide there.", 403);
        try
        {
            // The one folder in the list that can be removed is the update's own.
            if (item.Id == Path.Combine(dataDirectory, "update")) Directory.Delete(item.Id, recursive: true);
            else File.Delete(item.Id);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            throw new LabException("The file could not be removed. Close any program that is using it, then try again.", 409);
        }
        return Report();
    }

    private StorageItem Find(string id) =>
        Report().Items.FirstOrDefault(i => i.Id == id) ?? throw new LabException("That is not in the list.", 404);

    private static void Show(string folder)
    {
        const string failed = "The folder could not be opened. Open it from your file manager instead.";
        var start = OperatingSystem.IsWindows()
            ? new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), $"\"{folder}\"")
            : new ProcessStartInfo(Programs.Find("xdg-open") ?? throw new LabException(failed), [folder]);
        try { using var process = Process.Start(start); }
        catch (System.ComponentModel.Win32Exception) { throw new LabException(failed); }
    }

    // Only the folder and the program: what is inside the folder is listed part by part under "Delete data".
    private void AddData(List<StorageItem> items)
    {
        items.Add(new(dataDirectory, Data, "Data folder", dataDirectory, SizeOf(dataDirectory),
            "Your work, settings, keys and downloads. Without it the app starts as new.", []));
        if (Program is not null && File.Exists(Program))
            items.Add(new(Program, Data, "The program", Path.GetDirectoryName(Program)!, SizeOfFile(Program),
                "To uninstall, close Veyra Labs and delete it.", []));
    }

    private void AddMachines(List<StorageItem> items, string vmFolder)
    {
        var labs = store.Labs().ToList();
        var halfBuilt = vms.HalfBuilt().Select(Path.GetFullPath).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var found = Below(vmFolder, ".vmx")
            .Concat(labs.Select(l => l.VmxPath).Where(File.Exists))
            // Also without a .vmx: a build can stop while the disk is still being copied.
            .Concat(halfBuilt)
            .Select(Path.GetFullPath).Distinct(StringComparer.OrdinalIgnoreCase);
        foreach (var vmx in found)
        {
            var folder = Path.GetDirectoryName(vmx)!;
            var lab = labs.FirstOrDefault(l => string.Equals(Path.GetFullPath(l.VmxPath), vmx, StringComparison.OrdinalIgnoreCase));
            var tags = new List<string>();
            if (MadeFiles.Contains(dataDirectory, vmx)) tags.Add("Made by Veyra Labs");
            if (lab is not null) tags.Add("Registered lab");
            if (File.Exists(Path.Combine(folder, "veyra-setup.iso"))) tags.Add("Set up for Veyra Labs");
            if (halfBuilt.Contains(vmx)) tags.Add("Half built");
            var snapshots = VmFiles.Snapshots(vmx).Length;
            var (bytes, kept) = VmFiles.Measure(vmx, vmFolder ?? "");
            var use = halfBuilt.Contains(vmx) ? "Veyra Labs did not finish building this VM. It may still be running."
                : lab is not null ? "Its exercises need it." : tags.Count > 0 ? "Needed only if you use it for exercises." : "Veyra Labs does not use it.";
            var count = snapshots == 0 ? "" : $" Includes {snapshots} snapshot{(snapshots == 1 ? "" : "s")}, which take {Size(kept)} of this.";
            if (lab is not null)
            {
                var open = store.Attempts().Where(x => x.Status is "active" or "paused").Select(x => x.SaveName).ToHashSet();
                var over = VmFiles.Snapshots(vmx).Count(s => s.Name.StartsWith(VmwareLabs.SavePrefix, StringComparison.Ordinal) && !open.Contains(s.Name));
                if (over > 0) count += $" {over} of them {(over == 1 ? "is a saved problem that is" : "are saved problems that are")} over. Remove under Settings, Real lab VMs.";
            }
            var (memory, processors) = Given(vmx);
            items.Add(new(vmx, Machines, Path.GetFileNameWithoutExtension(vmx), folder, bytes,
                $"{use}{count}", [.. tags],
                Ours: tags.Count > 0, MemoryMb: memory, Processors: processors));
        }
        foreach (var machine in Connected())
            items.Add(new($"connected:{machine.Name}", Machines, machine.Name, "", 0,
                $"You connected it at {machine.Address}. Veyra Labs does not know where its files are, so they are not counted.", ["Connected by you"]));
    }

    // What the VM's settings file gives it. VMware leaves the processor line out when there is one.
    private static (int MemoryMb, int Processors) Given(string vmx)
    {
        try
        {
            if (!File.Exists(vmx)) return default;
            int memory = 0, processors = 1;
            foreach (var line in File.ReadLines(vmx))
            {
                var at = line.IndexOf('=');
                if (at < 0 || !int.TryParse(line[(at + 1)..].Trim().Trim('"'), out var value)) continue;
                var key = line[..at].Trim();
                if (key.Equals("memsize", StringComparison.OrdinalIgnoreCase)) memory = value;
                else if (key.Equals("numvcpus", StringComparison.OrdinalIgnoreCase)) processors = value;
            }
            return (memory, processors);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return default; }
    }

    private void AddImages(List<StorageItem> items, string vmFolder, string imageFolder)
    {
        var own = Path.Combine(dataDirectory, "images");
        var found = Below(vmFolder, ".iso", ".ova", ".part")
            .Concat(Files(imageFolder, ".iso", ".ova", ".part")).Concat(Files(own, ".iso", ".ova", ".part"))
            .Select(Path.GetFullPath).Distinct(StringComparer.OrdinalIgnoreCase);
        foreach (var path in found)
        {
            var name = Path.GetFileName(path);
            var folder = Path.GetDirectoryName(path)!;
            var downloaded = name.StartsWith(UbuntuImage.FileName, StringComparison.OrdinalIgnoreCase)
                || name.StartsWith(RealTools.RockyImage.FileName, StringComparison.OrdinalIgnoreCase);
            // The data folder can be any folder, so even there only the file the app downloads counts.
            var made = downloaded && (string.Equals(folder, Path.GetFullPath(own), StringComparison.OrdinalIgnoreCase) || MadeFiles.Contains(dataDirectory, path));
            var part = name.EndsWith(".part", StringComparison.OrdinalIgnoreCase);
            if (part && !made) continue;
            var note = part ? "A download that has not finished."
                : made ? "An install image. New VMs are made from it."
                : name.Equals("veyra-setup.iso", StringComparison.OrdinalIgnoreCase)
                    ? "The setup disc for this VM. Not needed once the VM is set up and the disc is disconnected."
                    : "Veyra Labs did not download this. An installer image is only needed to install another VM from it.";
            items.Add(new(path, Downloads, name, folder, SizeOfFile(path), note, made ? ["Downloaded by Veyra Labs"] : [], Removable: made,
                Lost: !made ? "" : part ? "That download starts again next time." : "It is downloaded again when you next make a VM.", Ours: made));
        }
    }


    // Links are not followed, so a size never counts, and a list never reaches, what is somewhere else.
    private static readonly EnumerationOptions Plain = new() { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };

    private static IEnumerable<string> Files(string folder, params string[] extensions) => Matching(folder, 0, extensions);

    // Two folders down reaches VMs that were unpacked into a folder of their own inside another.
    private static IEnumerable<string> Below(string folder, params string[] extensions) => Matching(folder, 2, extensions);

    private static IEnumerable<string> Matching(string folder, int depth, string[] extensions) =>
        Path.IsPathFullyQualified(folder) && Directory.Exists(folder)
            ? Directory.EnumerateFiles(folder, "*", new EnumerationOptions
              {
                  RecurseSubdirectories = depth > 0, MaxRecursionDepth = depth, IgnoreInaccessible = true, AttributesToSkip = Plain.AttributesToSkip,
              }).Where(f => extensions.Length == 0 || extensions.Contains(Path.GetExtension(f), StringComparer.OrdinalIgnoreCase))
            : [];

    private static string Size(long bytes) => bytes >= 1L << 30 ? $"{bytes / (double)(1L << 30):0.#} GB" : $"{bytes / (1L << 20)} MB";

    private static long SizeOfFile(string path) => new FileInfo(path) is { Exists: true } file ? file.Length : 0;

    private static long SizeOf(string folder) => Directory.Exists(folder)
        ? new DirectoryInfo(folder).EnumerateFiles("*", Plain).Sum(f => f.Length)
        : 0;
}
