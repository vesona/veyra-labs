using System.IO.Compression;

namespace VeyraLabs.Api.Data;

/// <summary>
/// Makes a saved simulated server small. Most of its files are the same on every server, so one server is kept whole as a
/// base and the others are compressed against it: only what differs from the base takes room. Nothing is left out, and
/// unpacking gives back the same bytes.
/// </summary>
public static class SavedMachine
{
    // Higher levels save little more and take several times as long, and a terminal saves after every command.
    private const int Level = 3;

    // Zstandard only finds what repeats inside its window, which therefore has to hold the base and the server: 4 MB.
    private const int WindowLog = 22;

    /// <param name="basis">The base to compare with, or nothing to compress the server by itself.</param>
    public static byte[] Pack(byte[] machine, byte[]? basis = null)
    {
        // The checksum lets a damaged file be noticed when it is read.
        using var encoder = new ZstandardEncoder(new ZstandardCompressionOptions { Quality = Level, WindowLog2 = WindowLog, AppendChecksum = true });
        // Zstandard finds nothing in a base that is the very same memory as the server, so that one gets a copy.
        if (basis is not null) encoder.SetPrefix(ReferenceEquals(basis, machine) ? machine.ToArray() : basis);
        var packed = new byte[ZstandardEncoder.GetMaxCompressedLength(machine.Length)];
        var status = encoder.Compress(machine, packed, out var read, out var written, isFinalBlock: true);
        if (status != System.Buffers.OperationStatus.Done || read != machine.Length)
            throw new InvalidDataException($"The simulated server could not be packed: {status}.");
        return packed[..written];
    }

    /// <param name="length">How long the server was before it was packed.</param>
    public static byte[] Unpack(byte[] packed, int length, byte[]? basis = null)
    {
        using var decoder = new ZstandardDecoder();
        if (basis is not null) decoder.SetPrefix(basis);
        var machine = new byte[length];
        var status = decoder.Decompress(packed, machine, out _, out var written);
        if (status != System.Buffers.OperationStatus.Done || written != length)
            throw new InvalidDataException($"The saved simulated server is damaged: {status}.");
        return machine;
    }
}
