using System.Buffers.Binary;
using System.Text;

namespace VeyraLabs.Api.RealTools;

/// <summary>
/// A CD image holding one file, which is all an automatic install needs. It is plain ISO 9660, with the Joliet
/// names beside it so that the file keeps its own name everywhere.
/// </summary>
public static class Iso
{
    private const int Sector = 2048;
    // Sectors 0 to 15 are unused by the standard. Then: two volume descriptors and their end, the path tables, the
    // two root folders, and the file.
    private const int Primary = 16, Joliet = 17, End = 18, PathL = 19, PathM = 20, JolietPathL = 21, JolietPathM = 22,
        Root = 23, JolietRoot = 24, File = 25;

    public static byte[] Build(string label, string fileName, byte[] content)
    {
        var sectors = File + (content.Length + Sector - 1) / Sector;
        var image = new byte[sectors * Sector];

        Descriptor(At(Primary), 1, label, sectors, PathL, PathM, Root, joliet: false);
        Descriptor(At(Joliet), 2, label, sectors, JolietPathL, JolietPathM, JolietRoot, joliet: true);
        At(End)[0] = 255;
        "CD001"u8.CopyTo(At(End)[1..]);
        At(End)[6] = 1;

        PathTable(At(PathL), Root, big: false);
        PathTable(At(PathM), Root, big: true);
        PathTable(At(JolietPathL), JolietRoot, big: false);
        PathTable(At(JolietPathM), JolietRoot, big: true);

        Folder(At(Root), Root, Encoding.ASCII.GetBytes(fileName.ToUpperInvariant() + ";1"), content.Length);
        Folder(At(JolietRoot), JolietRoot, Encoding.BigEndianUnicode.GetBytes(fileName), content.Length);
        content.CopyTo(image, File * Sector);
        return image;

        Span<byte> At(int sector) => image.AsSpan(sector * Sector, Sector);
    }

    private static void Descriptor(Span<byte> to, byte type, string label, int sectors, int pathL, int pathM, int root, bool joliet)
    {
        to[0] = type;
        "CD001"u8.CopyTo(to[1..]);
        to[6] = 1;
        Text(to[8..40], "", joliet);
        Text(to[40..72], label, joliet);
        Both(to[80..88], sectors);
        if (joliet) "%/E"u8.CopyTo(to[88..]); // says the names are UCS-2
        Both16(to[120..124], 1); // one disc
        Both16(to[124..128], 1);
        Both16(to[128..132], Sector);
        Both(to[132..140], 10); // the path table: the root folder only
        BinaryPrimitives.WriteInt32LittleEndian(to[140..], pathL);
        BinaryPrimitives.WriteInt32BigEndian(to[148..], pathM);
        Record(to[156..190], root, Sector, folder: true, [0]);
        foreach (var (from, length) in ((int, int)[])[(190, 128), (318, 128), (446, 128), (574, 128), (702, 37), (739, 37), (776, 37)])
            Text(to.Slice(from, length), "", joliet);
        foreach (var date in (int[])[813, 830, 847, 864]) to.Slice(date, 16).Fill((byte)'0');
        to[881] = 1;
    }

    private static void PathTable(Span<byte> to, int root, bool big)
    {
        to[0] = 1; // length of the name
        if (big)
        {
            BinaryPrimitives.WriteInt32BigEndian(to[2..], root);
            BinaryPrimitives.WriteInt16BigEndian(to[6..], 1);
        }
        else
        {
            BinaryPrimitives.WriteInt32LittleEndian(to[2..], root);
            BinaryPrimitives.WriteInt16LittleEndian(to[6..], 1);
        }
    }

    // A folder lists itself, its parent (the root is its own) and what is in it.
    private static void Folder(Span<byte> to, int self, byte[] name, int length)
    {
        var at = Record(to, self, Sector, folder: true, [0]);
        at += Record(to[at..], self, Sector, folder: true, [1]);
        Record(to[at..], File, length, folder: false, name);
    }

    private static int Record(Span<byte> to, int sector, int length, bool folder, byte[] name)
    {
        var size = 33 + name.Length + (name.Length + 1) % 2;
        to[0] = (byte)size;
        Both(to[2..10], sector);
        Both(to[10..18], length);
        ReadOnlySpan<byte> date = [126, 1, 1, 0, 0, 0, 0]; // 2026-01-01
        date.CopyTo(to[18..]);
        to[25] = (byte)(folder ? 2 : 0);
        Both16(to[28..32], 1);
        to[32] = (byte)name.Length;
        name.CopyTo(to[33..]);
        return size;
    }

    private static void Text(Span<byte> to, string text, bool wide)
    {
        if (!wide)
        {
            to.Fill((byte)' ');
            Encoding.ASCII.GetBytes(text, to);
            return;
        }
        for (var i = 0; i + 1 < to.Length; i += 2) BinaryPrimitives.WriteUInt16BigEndian(to[i..], i / 2 < text.Length ? text[i / 2] : ' ');
    }

    // The standard stores most numbers twice, once in each byte order.
    private static void Both(Span<byte> to, int value)
    {
        BinaryPrimitives.WriteInt32LittleEndian(to, value);
        BinaryPrimitives.WriteInt32BigEndian(to[4..], value);
    }

    private static void Both16(Span<byte> to, int value)
    {
        BinaryPrimitives.WriteInt16LittleEndian(to, (short)value);
        BinaryPrimitives.WriteInt16BigEndian(to[2..], (short)value);
    }
}
