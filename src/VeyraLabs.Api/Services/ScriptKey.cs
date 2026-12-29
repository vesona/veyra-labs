using System.Runtime.Versioning;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;

namespace VeyraLabs.Api.Services;

/// <summary>
/// The code that lets a PowerShell script run. The app's local address has no sign-in, so another account on the
/// computer can reach it. Only the account that runs the app can read this file, so only it knows the code.
/// </summary>
public sealed class ScriptKey(string path)
{
    private readonly Lock _gate = new();

    public string Path { get; } = System.IO.Path.GetFullPath(path);

    public bool Matches(string? typed) =>
        typed is not null && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(typed.Trim()), Encoding.UTF8.GetBytes(Read()));

    /// <summary>
    /// Forgets the code, so a new one is made. A browser may have given the old one to whatever used the app's address
    /// while it was closed.
    /// </summary>
    public ScriptKey Renewed()
    {
        lock (_gate)
        {
            try { File.Delete(Path); }
            // Another program has the file open. The app must still start, and the old code still keeps others out.
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
        return this;
    }

    /// <summary>The code in the file, which is made the first time it is needed. It is never sent to a page.</summary>
    public string Read()
    {
        lock (_gate)
        {
            if (File.Exists(Path) && File.ReadAllText(Path).Trim() is { Length: >= 20 } kept) return kept;
            var code = RandomNumberGenerator.GetString("abcdefghjkmnpqrstuvwxyz23456789", 24);
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(Path)!);
            // Made empty and closed to others first, so the code is never in a file they can read.
            File.Delete(Path);
            using (new FileStream(Path, FileMode.CreateNew)) { }
            if (OperatingSystem.IsWindows()) OnlyMe(Path);
            else File.SetUnixFileMode(Path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
            File.WriteAllText(Path, code + Environment.NewLine);
            return code;
        }
    }

    // Nothing is inherited from the folder, so a data folder that others can read does not give the code away.
    [SupportedOSPlatform("windows")]
    private static void OnlyMe(string path)
    {
        var security = new FileSecurity();
        security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        security.AddAccessRule(new FileSystemAccessRule(WindowsIdentity.GetCurrent().User!, FileSystemRights.FullControl, AccessControlType.Allow));
        new FileInfo(path).SetAccessControl(security);
    }
}
