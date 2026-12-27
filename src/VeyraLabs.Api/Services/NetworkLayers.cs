using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Services;

/// <summary>When a layer was first looked at: before anything was changed, only after, or never.</summary>
public sealed record LayerLook(string Layer, string Question, string When);
public sealed record LayerReview(LayerLook[] Layers, int Before);

/// <summary>
/// Reads back how a network fault was narrowed down, from the commands run on the simulated server: the five steps of
/// the lesson "Finding where a request stops". It sees which commands were run, not what the learner made of them,
/// and nothing here is scored.
/// </summary>
public static partial class NetworkLayers
{
    public const string First = "before", Later = "after", Never = "never";

    private static readonly (string Layer, string Question, Regex Looks)[] All =
    [
        ("Name", "Does the name turn into the right address?", NameLooks()),
        ("Way", "Is there a way to that address?", WayLooks()),
        ("Listening", "Is something listening there?", ListeningLooks()),
        ("Let through", "Does a firewall stop it?", FirewallLooks()),
        ("Answer", "Does the service answer properly?", AnswerLooks()),
    ];

    /// <summary>Null when no commands were recorded, as on a real VM.</summary>
    public static LayerReview? Of(IReadOnlyList<JobStep> steps)
    {
        if (steps.Count == 0) return null;
        // Everything up to the first command that changed the machine was done to find the fault.
        var looking = steps.TakeWhile(s => s.Changes.Length == 0).ToArray();
        var layers = All.Select(layer => new LayerLook(layer.Layer, layer.Question,
            looking.Any(s => layer.Looks.IsMatch(s.Did)) ? First
            : steps.Any(s => s.Changes.Length == 0 && layer.Looks.IsMatch(s.Did)) ? Later
            : Never)).ToArray();
        return new(layers, layers.Count(l => l.When == First));
    }

    [GeneratedRegex(@"\b(getent|nslookup|dig|resolvectl)\b|/etc/(hosts|nsswitch\.conf)")]
    private static partial Regex NameLooks();
    [GeneratedRegex(@"\bip\s+(-\S+\s+)*(r|ro|route|a|ad|addr|address)\b|\bping\b")]
    private static partial Regex WayLooks();
    [GeneratedRegex(@"\b(ss|netstat)\b|\bsystemctl\s+(status|is-active)\b")]
    private static partial Regex ListeningLooks();
    [GeneratedRegex(@"\b(nft|ufw|iptables|firewall-cmd)\b")]
    private static partial Regex FirewallLooks();
    [GeneratedRegex(@"\b(curl|journalctl)\b")]
    private static partial Regex AnswerLooks();
}
