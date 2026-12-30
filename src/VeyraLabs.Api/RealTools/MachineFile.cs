namespace VeyraLabs.Api.RealTools;

/// <summary>The settings file of a new VM that installs itself from two CDs: the system's and the kit's.</summary>
public static class MachineFile
{
    /// <summary>A private network between the machines of one exercise, which VMware calls a LAN segment.</summary>
    public static string NewSegment()
    {
        var bytes = System.Security.Cryptography.RandomNumberGenerator.GetBytes(16);
        bytes[0] = 0x52;
        var hex = bytes.Select(b => b.ToString("x2")).ToArray();
        return $"{string.Join(' ', hex[..8])}-{string.Join(' ', hex[8..])}";
    }

    /// <summary>The private network that a machine made earlier is on.</summary>
    public static string? Segment(string vmx) =>
        File.ReadLines(vmx).FirstOrDefault(line => line.StartsWith("ethernet1.pvnID", StringComparison.OrdinalIgnoreCase))?.Split('"').ElementAtOrDefault(1);

    public static string Disk(int index) => $"disk{index}.vmdk";

    /// <summary>The two CD drives, which are turned off once the machine is installed.</summary>
    private static readonly string[] Drives = ["sata0:0", "sata0:1"];

    public static void Write(string vmx, string name, string guestOs, RealMachine machine, string systemDisc, string kitDisc, string segment)
    {
        var settings = new List<(string Key, string Value)>
        {
            (".encoding", "UTF-8"), ("config.version", "8"), ("virtualHW.version", "19"),
            ("displayName", name), ("guestOS", guestOs),
            ("numvcpus", machine.Cpus.ToString()), ("memsize", machine.MemoryMb.ToString()),
            ("pciBridge0.present", "TRUE"),
        };
        // The slots the disk controller and network adapters sit in.
        for (var i = 4; i <= 7; i++)
        {
            settings.Add(($"pciBridge{i}.present", "TRUE"));
            settings.Add(($"pciBridge{i}.virtualDev", "pcieRootPort"));
            settings.Add(($"pciBridge{i}.functions", "8"));
        }
        settings.Add(("scsi0.present", "TRUE"));
        settings.Add(("scsi0.virtualDev", "pvscsi"));
        for (var i = 0; i < machine.DisksGb.Length; i++)
        {
            settings.Add(($"scsi0:{i}.present", "TRUE"));
            settings.Add(($"scsi0:{i}.fileName", Disk(i)));
        }
        settings.Add(("sata0.present", "TRUE"));
        foreach (var (drive, disc) in Drives.Zip([systemDisc, kitDisc]))
        {
            settings.Add(($"{drive}.present", "TRUE"));
            settings.Add(($"{drive}.deviceType", "cdrom-image"));
            settings.Add(($"{drive}.fileName", disc));
        }
        // The first adapter reaches the internet through this computer; the second only the other machines.
        for (var i = 0; i < 2; i++)
        {
            settings.Add(($"ethernet{i}.present", "TRUE"));
            settings.Add(($"ethernet{i}.virtualDev", "vmxnet3"));
            settings.Add(($"ethernet{i}.addressType", "generated"));
            settings.Add(($"ethernet{i}.connectionType", i == 0 ? "nat" : "pvn"));
        }
        settings.Add(("ethernet1.pvnID", segment));
        settings.AddRange(
        [
            // A new disk is empty, so the first start falls through to the CD, and every later one finds the disk.
            ("bios.bootOrder", "hdd,cdrom"), ("uuid.action", "create"), ("msg.autoAnswer", "TRUE"),
            ("powerType.powerOff", "soft"), ("powerType.reset", "soft"),
            ("isolation.tools.hgfs.disable", "TRUE"), ("floppy0.present", "FALSE"),
        ]);
        File.WriteAllLines(vmx, settings.Select(s => $"{s.Key} = \"{s.Value}\""));
    }

    /// <summary>Takes the CDs out, so that the machine no longer depends on the files.</summary>
    public static void RemoveDiscs(string vmx) => File.WriteAllLines(vmx, File.ReadAllLines(vmx)
        .Where(line => !Drives.Any(d => line.StartsWith(d + ".", StringComparison.Ordinal)))
        .Concat(Drives.Select(d => $"{d}.present = \"FALSE\"")).ToArray());
}
