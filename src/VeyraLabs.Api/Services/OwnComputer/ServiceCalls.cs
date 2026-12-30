using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

/// <summary>
/// Asks a learner's own web service questions, and says what was wrong with the answers. Requests are written by hand,
/// because the .NET client tidies a path up before it sends it.
/// </summary>
public static class ServiceCalls
{
    private static readonly TimeSpan LongestAnswer = TimeSpan.FromSeconds(5), LongestStart = TimeSpan.FromSeconds(15);
    private const int LargestAnswer = 200_000;

    /// <summary>A port nobody uses right now.</summary>
    public static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    /// <summary>Waits until the service takes connections. False when it ended first, or never did.</summary>
    public static async Task<bool> StartedAsync(int port, Task running)
    {
        for (var until = DateTime.UtcNow + LongestStart; DateTime.UtcNow < until && !running.IsCompleted; await Task.Delay(50))
        {
            try
            {
                using var client = new TcpClient();
                await client.ConnectAsync(IPAddress.Loopback, port);
                return true;
            }
            catch (SocketException) { }
        }
        return false;
    }

    /// <summary>Sends one call as often as it says. Returns what was wrong, or nothing, and the first answer.</summary>
    public static async Task<(string Wrong, string Answer)> AskAsync(int port, ServiceCall call)
    {
        using var silent = new TcpClient();
        if (call.BesideSilentCaller)
        {
            await silent.ConnectAsync(IPAddress.Loopback, port);
            // Long enough for the service to have taken that caller first.
            await Task.Delay(200);
        }
        var answers = await Task.WhenAll(Enumerable.Range(0, call.Times).Select(_ => SendAsync(port, call)));
        var wrong = answers.Select(a => Wrong(call, a)).FirstOrDefault(w => w.Length > 0) ?? "";
        var first = answers[0];
        return (wrong.Length == 0 ? "" : $"{Asked(call)}\n{wrong}\n", first is null ? "no answer" : $"{first.Value.Status} {first.Value.Body}");
    }

    public static string Asked(ServiceCall call) => $"Asked: {call.Method} {call.Path}{(call.Body is { } body ? $" with {body}" : "")}{(call.Times > 1 ? $", {call.Times} times at once" : "")}";

    private static string Wrong(ServiceCall call, (int Status, string Body)? answer)
    {
        if (answer is not { } got) return call.BesideSilentCaller ? "No answer within 5 seconds, while another caller was connected and said nothing." : "No answer.";
        var said = got.Body.Length > 300 ? got.Body[..300] + " …" : got.Body;
        if (got.Status != call.Status) return $"It answered {got.Status} {said}\nExpected {call.Status}.";
        if (call.Without is { } secret && got.Body.Contains(secret, StringComparison.Ordinal)) return "The answer holds something it must never show.";
        if (call.Json is null) return "";
        JsonNode? found;
        try { found = JsonNode.Parse(got.Body); }
        catch (JsonException) { return $"It answered {said}\nExpected JSON."; }
        return Holds(found, call.Json) ? "" : $"It answered {said}\nExpected {call.Json.ToJsonString()}";
    }

    /// <summary>Whether everything in the wanted JSON is in what was found. Extra fields are fine, and so is another order of fields.</summary>
    public static bool Holds(JsonNode? found, JsonNode? wanted) => wanted switch
    {
        JsonObject fields => found is JsonObject got && fields.All(f => got.ContainsKey(f.Key) && Holds(got[f.Key], f.Value)),
        JsonArray list => found is JsonArray got && got.Count == list.Count && list.Zip(got).All(p => Holds(p.Second, p.First)),
        _ => JsonNode.DeepEquals(found, wanted),
    };

    private static async Task<(int Status, string Body)?> SendAsync(int port, ServiceCall call)
    {
        using var time = new CancellationTokenSource(LongestAnswer);
        try
        {
            using var client = new TcpClient();
            await client.ConnectAsync(IPAddress.Loopback, port, time.Token);
            var stream = client.GetStream();
            var body = Encoding.UTF8.GetBytes(call.Body ?? "");
            var length = call.Body is null ? "" : $"Content-Type: application/json\r\nContent-Length: {body.Length}\r\n";
            await stream.WriteAsync(Encoding.UTF8.GetBytes($"{call.Method} {call.Path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n{length}Connection: close\r\n\r\n"), time.Token);
            await stream.WriteAsync(body, time.Token);

            var got = new MemoryStream();
            var part = new byte[8192];
            int read;
            while ((read = await stream.ReadAsync(part, time.Token)) > 0 && got.Length < LargestAnswer)
            {
                got.Write(part, 0, read);
                if (Complete(got.GetBuffer().AsSpan(0, (int)got.Length))) break;
            }
            var text = Encoding.UTF8.GetString(got.GetBuffer(), 0, (int)got.Length);
            var end = text.IndexOf("\r\n\r\n", StringComparison.Ordinal);
            var words = text.Split(' ', 3);
            return end < 0 || words.Length < 2 || !int.TryParse(words[1], CultureInfo.InvariantCulture, out var status) ? null : (status, text[(end + 4)..].Trim());
        }
        catch (Exception fault) when (fault is SocketException or IOException or OperationCanceledException) { return null; }
    }

    // A service may keep the connection open, so the length it gave says when the answer is whole.
    private static bool Complete(ReadOnlySpan<byte> bytes)
    {
        var end = bytes.IndexOf("\r\n\r\n"u8);
        if (end < 0) return false;
        foreach (var line in Encoding.ASCII.GetString(bytes[..end]).Split("\r\n"))
            if (line.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase) && int.TryParse(line[15..].Trim(), CultureInfo.InvariantCulture, out var length))
                return bytes.Length >= end + 4 + length;
        return false;
    }
}
