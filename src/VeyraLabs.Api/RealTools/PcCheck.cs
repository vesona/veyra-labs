using VeyraLabs.Api.Labs.Provisioning;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.RealTools;

/// <summary>One thing the exercise needs, and whether this computer has it.</summary>
public sealed record PcLine(string Label, bool Ok, string Detail, string? Link = null);

/// <param name="Blocker">Why the app cannot make the machines here, or empty.</param>
/// <param name="Warning">A limit of the learner's that making them would go past, which they may allow. Empty when none.</param>
/// <param name="MemoryShort">Whether the warning is about memory.</param>
/// <param name="DiskShort">Whether the warning is about disk space.</param>
public sealed record PcReport(PcLine[] Lines, string Blocker, string Warning, bool MemoryShort = false, bool DiskShort = false);

/// <summary>
/// Checks the computer against what an exercise needs, before anything is downloaded or made. A new program is one
/// entry in <see cref="Tools"/>.
/// </summary>
public sealed class PcCheck(IVmrun vmrun, IVmHost host, Func<string, string?> findProgram)
{
    private sealed record Tool(string Name, string HowToGet, string? Link, Func<PcCheck, bool> Here);

    private static readonly Dictionary<string, Tool> Tools = new()
    {
        ["vmware"] = new("VMware Workstation", "Install VMware Workstation Pro. It is free.",
            "https://www.vmware.com/products/desktop-hypervisor/workstation-and-fusion", c => c.VmWare),
        ["openssh"] = new("OpenSSH client", "Windows: Settings, System, Optional features, then add OpenSSH Client.", null,
            c => c.Finds("ssh-keygen")),
    };

    private bool VmWare => vmrun.Available && host.CanMakeDisks;
    private bool Finds(string program) => findProgram(program) is not null;

    public static bool Knows(string tool) => Tools.ContainsKey(tool);

    /// <summary>Room a new machine takes on disk before any practice, roughly.</summary>
    private const int InstalledGb = 4;

    public PcReport Check(RealExercise exercise, string vmFolder, VmLimits limits, bool hasSystemDisc)
    {
        var lines = new List<PcLine>();
        var blockers = new List<string>();
        var warnings = new List<string>();

        foreach (var tool in exercise.Tools.Select(t => Tools[t]))
        {
            var here = tool.Here(this);
            lines.Add(new(tool.Name, here, here ? "Installed." : tool.HowToGet, here ? null : tool.Link));
            if (!here) blockers.Add($"{tool.Name} was not found.");
        }

        var downloadMb = hasSystemDisc ? 0 : exercise.Download?.SizeMb ?? 0;
        var many = exercise.Machines.Length > 1;
        var these = many ? "These machines" : "This machine";
        var diskShort = false;
        var memory = Memory(exercise.MemoryMb, limits, many);
        lines.AddRange(memory.Lines);
        if (memory.Blocker.Length > 0) blockers.Add(memory.Blocker);
        if (memory.Warning.Length > 0) warnings.Add(memory.Warning);

        if (vmFolder.Length == 0)
        {
            lines.Add(new("Free disk space", false, "VMware has no default folder for new VMs. Choose one under Settings, Advanced, VM folders."));
            blockers.Add("No folder for new VMs is set.");
        }
        else
        {
            var disk = host.Disk(vmFolder);
            // What is installed inside the machine later takes room on this drive too.
            var programsMb = exercise.Programs.Sum(p => p.DiskMb);
            var atLeast = exercise.Machines.Length * InstalledGb * 1024L + programsMb + downloadMb;
            var keep = limits.DiskKeepMb(disk);
            var full = exercise.DiskGb * 1024L + downloadMb;
            var within = disk.FreeMb - keep >= full;
            lines.Add(new("Free disk space", within,
                $"{Gb(disk.FreeMb)} free. {(many ? "The machines take" : "The machine takes")} about {Gb(atLeast - downloadMb)} at first and can grow to {exercise.DiskGb} GB."));
            if (disk.FreeMb < atLeast + VmPolicy.DiskFloorGb * 1024L)
                blockers.Add($"Only {Gb(disk.FreeMb)} is free on the drive for new VMs. Free some space or choose another drive.");
            else if (!within)
            {
                diskShort = true;
                warnings.Add(limits.PastDisk(disk, these, full, many));
            }
        }

        return new([.. lines], string.Join(' ', blockers), string.Join(' ', warnings), memory.MemoryShort, diskShort);
    }

    /// <summary>Whether machines that use this much memory together may be started now.</summary>
    public PcReport Memory(int neededMb, VmLimits limits, bool many)
    {
        try
        {
            var memory = host.Memory();
            var keep = limits.MemoryKeepMb(memory);
            var fits = memory.FreeMb >= neededMb + VmPolicy.HostFloorMb;
            var within = memory.FreeMb - keep >= neededMb;
            return new([new("Free memory", within, $"{Gb(memory.FreeMb)} free. {(many ? "The machines use" : "The machine uses")} {Gb(neededMb)} while running.")],
                fits ? "" : $"Only {Gb(memory.FreeMb)} of memory is free. {(many ? "The machines need" : "The machine needs")} {Gb(neededMb)} and {Gb(VmPolicy.HostFloorMb)} must be left over. Close some programs first.",
                within ? "" : limits.PastMemory(memory, many ? "These machines" : "This machine", neededMb, many), MemoryShort: !within);
        }
        catch (LabException e) { return new([new("Free memory", false, e.Message)], e.Message, ""); }
    }

    private static string Gb(long mb) => $"{mb / 1024.0:0.#} GB";
}
