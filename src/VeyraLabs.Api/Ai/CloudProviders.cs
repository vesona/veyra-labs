namespace VeyraLabs.Api.Ai;

/// <summary>An online service the learner may turn on. Note is what to know before doing so. OwnApi marks the one
/// spoken to in its own way rather than the OpenAI style.</summary>
public sealed record CloudProvider(string Name, string Endpoint, string Note = "", bool OwnApi = false, string Product = "")
{
    /// <summary>What the consent box calls it: the name people know the model by.</summary>
    public string Uses => Product.Length > 0 ? Product : Name;
}

/// <summary>
/// The online services the settings offer. An address on one of these hosts is treated
/// as cloud: it takes slightly different requests, has no loaded models, and needs the learner's yes and a key.
/// </summary>
public static class CloudProviders
{
    public static readonly CloudProvider[] All =
    [
        new("OpenAI", "https://api.openai.com/v1"),
        new("Anthropic", "https://api.anthropic.com/v1",
            "Claude Opus models answer best, and Claude Sonnet costs about half as much. The API is paid for separately from a Claude.ai plan.", OwnApi: true, Product: "Claude"),
        new("Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai",
            "On Google’s free tier, what you send may be used to improve its products and read by people. Google requires users to be 18 or older.", Product: "Gemini"),
    ];

    public static CloudProvider? At(string endpoint) =>
        Uri.TryCreate(endpoint, UriKind.Absolute, out var uri)
            ? All.FirstOrDefault(p => new Uri(p.Endpoint).Host.Equals(uri.Host, StringComparison.OrdinalIgnoreCase))
            : null;
}
