using System.Formats.Tar;
using System.IO.Compression;

namespace VeyraLabs.Api.Services.Updating;

/// <summary>
/// The program on disk and the files an update puts beside it. A running program cannot be written over on Windows, but
/// it can be renamed, so the old one is moved aside and the new one takes its name. The old one stays beside it as
/// "previous", which is what is put back if the new one does not start.
/// </summary>
public sealed class ProgramFiles(string program)
{
    private const long Largest = 400L * 1024 * 1024;

    public string Program { get; } = program;
    public string Next => Beside("new");
    public string Previous => Beside("previous");
    public string Failed => Beside("failed");

    // "VeyraLabs.Api.exe" keeps its ending: VeyraLabs.Api.new.exe.
    private string Beside(string what)
    {
        var ending = Program.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? Program[^4..] : "";
        return $"{Program[..^ending.Length]}.{what}{ending}";
    }

    /// <summary>Whether a file can be made beside the program, which an update needs.</summary>
    public bool Writable()
    {
        try
        {
            using var probe = new FileStream(Program + ".write-test", FileMode.Create, FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    /// <summary>
    /// Takes the program out of a release archive into <see cref="Next"/>, and the license texts into
    /// <paramref name="texts"/>. Only these exact names are read, so nothing in an archive can choose where it lands.
    /// </summary>
    public void Unpack(Stream archive, string fileName, string version, string texts)
    {
        var folder = $"VeyraLabs-{version}/";
        var program = folder + (fileName.EndsWith(".zip", StringComparison.Ordinal) ? "VeyraLabs.Api.exe" : "VeyraLabs.Api");
        var found = false;
        Directory.CreateDirectory(texts);
        void Take(string name, Stream content)
        {
            // A zip made on Windows may separate folders with a backslash.
            name = name.Replace('\\', '/');
            if (name == program) { Write(content, Next); found = true; }
            else if (name == folder + "LICENSE") Write(content, Path.Combine(texts, "LICENSE"));
            else if (name == folder + "THIRD-PARTY-NOTICES.md") Write(content, Path.Combine(texts, "THIRD-PARTY-NOTICES.md"));
            else if (name == folder + "THIRD-PARTY-MANUALS.txt") Write(content, Path.Combine(texts, "THIRD-PARTY-MANUALS.txt"));
        }

        if (fileName.EndsWith(".zip", StringComparison.Ordinal))
        {
            using var zip = new ZipArchive(archive, ZipArchiveMode.Read, leaveOpen: true);
            foreach (var entry in zip.Entries)
            {
                if (entry.Length > Largest) continue;
                using var content = entry.Open();
                Take(entry.FullName, content);
            }
        }
        else
        {
            using var gzip = new GZipStream(archive, CompressionMode.Decompress, leaveOpen: true);
            using var tar = new TarReader(gzip);
            while (tar.GetNextEntry() is { } entry)
                if (entry.EntryType is TarEntryType.RegularFile or TarEntryType.V7RegularFile && entry.Length <= Largest && entry.DataStream is { } content)
                    Take(entry.Name, content);
        }
        if (!found) throw new LabException("The download does not hold the program, so nothing was installed.", 502);
        if (!OperatingSystem.IsWindows())
            File.SetUnixFileMode(Next, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute
                | UnixFileMode.GroupRead | UnixFileMode.GroupExecute | UnixFileMode.OtherRead | UnixFileMode.OtherExecute);
    }

    private static void Write(Stream content, string to)
    {
        File.Delete(to);
        using var file = new FileStream(to, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        content.CopyTo(file);
        // On the disk before anything is renamed, so a power cut cannot leave a half-written program in place.
        file.Flush(flushToDisk: true);
    }

    /// <summary>Puts <see cref="Next"/> in the program's place. If it cannot, the program is as it was.</summary>
    public void Swap()
    {
        SetAside(Previous);
        File.Move(Program, Previous);
        try { File.Move(Next, Program); }
        catch
        {
            File.Move(Previous, Program);
            throw;
        }
    }

    /// <summary>Puts the previous program back, after the new one did not start.</summary>
    public void GoBack()
    {
        SetAside(Failed);
        File.Move(Program, Failed);
        File.Move(Previous, Program);
    }

    // On Windows a program that is still running can be renamed but not deleted: the one that waits for this one, for one.
    private static void SetAside(string path)
    {
        if (!File.Exists(path)) return;
        try { File.Delete(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            File.Move(path, $"{path}.{Guid.NewGuid():n}.old");
        }
    }

    /// <summary>
    /// Removes the previous program, for someone who does not want it kept. Only call this once this program is known to
    /// work, because it is what an update goes back to. One still in use stays, and goes at a later start.
    /// </summary>
    public void DropPrevious()
    {
        try { File.Delete(Previous); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>Removes what an earlier update left, as far as it can. The previous program is kept.</summary>
    public void Tidy()
    {
        try
        {
            var leftovers = Directory.GetFiles(Path.GetDirectoryName(Program)!, "*.old")
                .Where(f => f.StartsWith(Previous + ".", StringComparison.Ordinal) || f.StartsWith(Failed + ".", StringComparison.Ordinal))
                .Append(Next).Append(Failed);
            foreach (var file in leftovers)
            {
                try { File.Delete(file); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
