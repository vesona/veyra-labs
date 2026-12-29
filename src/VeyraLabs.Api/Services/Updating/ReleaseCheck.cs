using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Services.Updating;

/// <summary>
/// What makes a download genuine. A release carries SHA256SUMS.txt, the checksum of each download, and
/// SHA256SUMS.txt.sig, a signature over that list made with a key that only the maker holds. The key is not on GitHub,
/// so someone who takes over the account can publish a release but cannot make this program install it.
/// The list names each file with its version, so an older signed list cannot be passed off as a newer release.
/// </summary>
public static partial class ReleaseCheck
{
    public const string Sums = "SHA256SUMS.txt";
    public const string Signature = "SHA256SUMS.txt.sig";

    /// <summary>
    /// The public halves of the signing keys: base64 of the SubjectPublicKeyInfo that "tools/release-key.cs make" prints.
    /// A second one can be a spare, kept somewhere else. With none here there is no "Update now" button.
    /// </summary>
    public static readonly IReadOnlyList<string> Keys =
    [
        "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAELRtNMFN+Juu3NCUxADqdb5XUKMrBNGIM1N9vBwIJCxmPgnwVXyElsORF0tS1N13qpIhNzOLZT6qYvyFiGATbXg==",
    ];

    /// <summary>The signed checksum of <paramref name="file"/>. Throws unless the list is signed and names the file once.</summary>
    public static string SignedChecksum(byte[] sums, byte[] signature, string file, IReadOnlyList<string> keys)
    {
        if (!Signed(sums, signature, keys))
            throw new LabException("The list of checksums is not signed by Veyra Labs' maker, so nothing was installed.", 502);
        var lines = Line().Matches(Encoding.UTF8.GetString(sums)).Where(m => m.Groups["file"].Value == file).ToList();
        return lines.Count == 1 ? lines[0].Groups["sum"].Value
            : throw new LabException("The signed list does not name this download, so nothing was installed.", 502);
    }

    private static bool Signed(byte[] sums, byte[] signature, IReadOnlyList<string> keys)
    {
        var bytes = new byte[signature.Length];
        if (!Convert.TryFromBase64String(Encoding.ASCII.GetString(signature).Trim(), bytes, out var length)) return false;
        foreach (var key in keys)
        {
            using var check = ECDsa.Create();
            check.ImportSubjectPublicKeyInfo(Convert.FromBase64String(key), out _);
            if (check.VerifyData(sums, bytes.AsSpan(0, length), HashAlgorithmName.SHA256)) return true;
        }
        return false;
    }

    [GeneratedRegex(@"^(?<sum>[0-9a-f]{64})  (?<file>[^\r\n]+)\r?$", RegexOptions.Multiline)]
    private static partial Regex Line();
}
