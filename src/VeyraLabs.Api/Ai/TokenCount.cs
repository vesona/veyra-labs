using System.Text.Json;

namespace VeyraLabs.Api.Ai;

/// <summary>
/// What one request used, as the server reported it. Cached is the part of Sent that the server read from its cache.
/// Reported is false when the server gave no numbers, which is not the same as using nothing.
/// </summary>
public sealed record TokenUsage(bool Reported, long Sent, long Cached, long Received);

/// <summary>Everything since Veyra Labs started. Silent counts the requests that came back without numbers.</summary>
public sealed record TokenTotal(int Requests, int Silent, long Sent, long Cached, long Received);

/// <summary>Gathers the numbers of one request. A streamed reply reports them in pieces, and later pieces count up.</summary>
internal sealed class TokenCount
{
    private long? _input, _cacheWrite, _cacheRead, _output;

    /// <summary>Claude's three kinds of input are apart from each other: together they are what was sent.</summary>
    public void Claude(JsonElement message)
    {
        if (!Usage(message, out var usage)) return;
        _input = Number(usage, "input_tokens") ?? _input;
        _cacheWrite = Number(usage, "cache_creation_input_tokens") ?? _cacheWrite;
        _cacheRead = Number(usage, "cache_read_input_tokens") ?? _cacheRead;
        _output = Number(usage, "output_tokens") ?? _output;
    }

    /// <summary>In the OpenAI style the prompt already includes what was cached.</summary>
    public void OpenAi(JsonElement reply)
    {
        if (!Usage(reply, out var usage)) return;
        _input = Number(usage, "prompt_tokens") ?? _input;
        _output = Number(usage, "completion_tokens") ?? _output;
        if (usage.TryGetProperty("prompt_tokens_details", out var details) && details.ValueKind == JsonValueKind.Object)
            _cacheRead = Number(details, "cached_tokens") ?? _cacheRead;
    }

    public TokenUsage Result(bool claude)
    {
        var sent = (_input ?? 0) + (claude ? (_cacheWrite ?? 0) + (_cacheRead ?? 0) : 0);
        return new(_input is not null || _output is not null, sent, _cacheRead ?? 0, _output ?? 0);
    }

    private static bool Usage(JsonElement holder, out JsonElement usage)
    {
        usage = default;
        return holder.ValueKind == JsonValueKind.Object && holder.TryGetProperty("usage", out usage) && usage.ValueKind == JsonValueKind.Object;
    }

    private static long? Number(JsonElement usage, string name) =>
        usage.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var number) ? number : null;
}
