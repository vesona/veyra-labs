using System.Text;
using System.Security.Cryptography;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;

namespace VeyraLabs.Api;

/// <summary>
/// Opening the program while it is already running is an easy thing to do. It is noticed before anything is read or
/// written, said in a sentence, and the running one is opened, where the server would otherwise fail with a page of
/// stack trace.
/// </summary>
public static class SecondCopy
{
    public const string ProofHeader = "X-Proof-Port";

    /// <summary>True when the address is taken, after saying by what. Only addresses on this computer are looked at.</summary>
    /// <param name="prove">
    /// What the running copy must answer to a random question, for this port, before it is opened in the browser. Another
    /// account can put its own program on the port, and a browser would give it what it keeps for this address.
    /// </param>
    public static async Task<bool> StopsHereAsync(string urls, Action<string> say, Action<string>? open, Func<string, int, string>? prove = null)
    {
        if (!Uri.TryCreate(urls.Split(';')[0], UriKind.Absolute, out var url) || url.Host is not ("localhost" or "127.0.0.1") || Free(url.Port))
            return false;
        var address = url.GetLeftPart(UriPartial.Authority);
        if (await RunningVersionAsync(address, prove) is not ({ } version, var proved))
        {
            say($"Another program is using port {url.Port}, so Veyra Labs cannot start there.");
            say($"Close that program, or start Veyra Labs on another port: add --urls=http://localhost:{(url.Port < 65535 ? url.Port + 1 : 5181)}");
            return true;
        }
        say($"Veyra Labs {version} is already running at {address}.");
        say("To start this one instead, close the other one's window first.");
        if (proved) open?.Invoke(address);
        else say("It could not show that it is yours, so it was not opened.");
        return true;
    }

    private static bool Free(int port)
    {
        foreach (var address in new[] { IPAddress.Loopback, IPAddress.IPv6Loopback })
        {
            try
            {
                // Without IPv6 even making the listener fails.
                using var listener = new TcpListener(address, port);
                listener.Start();
            }
            catch (SocketException e) when (e.SocketErrorCode is SocketError.AddressAlreadyInUse or SocketError.AccessDenied)
            {
                return false;
            }
            catch (SocketException)
            {
                // No IPv6 here, for one.
            }
        }
        return true;
    }

    /// <summary>The version of the Veyra Labs that answers there, or null when something else does, or nothing.</summary>
    internal static async Task<(string Version, bool Proved)?> RunningVersionAsync(string address, Func<string, int, string>? prove)
    {
        using var client = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(3) };
        var nonce = Guid.NewGuid().ToString("n");
        client.DefaultRequestHeaders.Add("X-Nonce", nonce);
        // Copies from before /api/running only have the second, which may first ask GitHub.
        foreach (var path in new[] { "/api/running", "/api/updates" })
        {
            try
            {
                using var response = await client.GetAsync(address + path);
                response.EnsureSuccessStatusCode();
                using var answer = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                if (answer.RootElement.ValueKind == JsonValueKind.Object && answer.RootElement.TryGetProperty("current", out var current))
                    return current.GetString() is { } version
                        ? (version, prove is null || response.Headers.TryGetValues(ProofHeader, out var proof) && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(proof.First()), Encoding.UTF8.GetBytes(prove(nonce, new Uri(address).Port))))
                        : null;
            }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException or JsonException or InvalidOperationException)
            {
                // Try the other, or say that something else is there.
            }
        }
        return null;
    }
}
