#:project ../src/VeyraLabs.Api/VeyraLabs.Api.csproj
#:property PublishAot=false
// The signing key that "Update now" trusts, and signing a release with it (docs/agents/release.md).
// The private key is a file on the maker's own computer, locked with a passphrase. It never goes in the repository.
using System.Security.Cryptography;
using System.Text;
using VeyraLabs.Api.Services.Updating;

const string Passphrase = "VEYRALABS_KEY_PASSPHRASE";
switch (args)
{
    case ["make", var path]: Make(Path.GetFullPath(path)); return 0;
    case ["sign", var key, .. var downloads] when downloads.Length > 0: return Sign(key, downloads);
    default:
        Console.WriteLine("""
            dotnet run tools/release-key.cs -- make <new key file, outside the repository>
            dotnet run tools/release-key.cs -- sign <key file> <download> [<download> ...]
            """);
        return 1;
}

static void Make(string path)
{
    for (var folder = Path.GetDirectoryName(path); folder is not null; folder = Path.GetDirectoryName(folder))
        if (Path.Exists(Path.Combine(folder, ".git"))) throw new InvalidOperationException($"{folder} is a repository. Keep the key somewhere else.");
    if (File.Exists(path)) throw new InvalidOperationException($"{path} is already there. A key is never written over.");
    var passphrase = Ask("Choose a passphrase (12 characters or more): ");
    if (passphrase.Length < 12) throw new InvalidOperationException("That is too short.");
    if (Environment.GetEnvironmentVariable(Passphrase) is null && Ask("Type it again: ") != passphrase)
        throw new InvalidOperationException("The two did not match.");
    using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    var locked = key.ExportEncryptedPkcs8PrivateKeyPem(passphrase,
        new PbeParameters(PbeEncryptionAlgorithm.Aes256Cbc, HashAlgorithmName.SHA256, 600_000));
    Directory.CreateDirectory(Path.GetDirectoryName(path)!);
    File.WriteAllText(path, locked);
    if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
    Console.WriteLine($"The private key is in {path}. Keep a copy somewhere safe: without it, no release can be offered as an update.");
    Console.WriteLine("The public key, which goes in ReleaseCheck.Keys (it is not a secret):");
    Console.WriteLine(Convert.ToBase64String(key.ExportSubjectPublicKeyInfo()));
}

static int Sign(string keyPath, string[] downloads)
{
    using var key = ECDsa.Create();
    key.ImportFromEncryptedPem(File.ReadAllText(keyPath), Ask("Passphrase: "));
    var lines = new StringBuilder();
    foreach (var download in downloads.Order(StringComparer.Ordinal))
    {
        using var content = File.OpenRead(download);
        lines.Append(Convert.ToHexStringLower(SHA256.HashData(content))).Append("  ").Append(Path.GetFileName(download)).Append('\n');
    }
    var folder = Path.GetDirectoryName(Path.GetFullPath(downloads[0]))!;
    var sums = Encoding.UTF8.GetBytes(lines.ToString());
    File.WriteAllBytes(Path.Combine(folder, ReleaseCheck.Sums), sums);
    File.WriteAllText(Path.Combine(folder, ReleaseCheck.Signature), Convert.ToBase64String(key.SignData(sums, HashAlgorithmName.SHA256)) + "\n");
    Console.WriteLine($"{ReleaseCheck.Sums} and {ReleaseCheck.Signature} are in {folder}. Attach both to the release.");
    var mine = Convert.ToBase64String(key.ExportSubjectPublicKeyInfo());
    if (ReleaseCheck.Keys.Contains(mine)) return 0;
    Console.WriteLine("Warning: the app does not trust this key (ReleaseCheck.Keys), so it would refuse this release.");
    return 2;
}

static string Ask(string question)
{
    if (Environment.GetEnvironmentVariable(Passphrase) is { } given) return given;
    Console.Write(question);
    var typed = new StringBuilder();
    while (Console.ReadKey(intercept: true) is var key && key.Key != ConsoleKey.Enter)
    {
        if (key.Key == ConsoleKey.Backspace) { if (typed.Length > 0) typed.Length--; }
        else if (!char.IsControl(key.KeyChar)) typed.Append(key.KeyChar);
    }
    Console.WriteLine();
    return typed.ToString();
}
