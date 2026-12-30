using System.Text.Json;
using System.Text.Json.Nodes;

namespace VeyraLabs.Api.Ai;

/// <summary>
/// How much the model thinks before it answers. The learner picks one choice for every server, and what can be asked of
/// a model is what its server reports, or what an online service documents. Anything else is left to the model.
/// </summary>
public sealed partial class AiClient
{
    private const string CannotSay = "This server does not say whether the model’s thinking can be changed, so the model’s own default is used.";
    private const string NoSwitch = "This model offers no thinking choice, so its own default is used.";

    private static readonly string[] Levels = ["low", "medium", "high"];

    /// <summary>An online service does not describe its models, so this goes by what each one documents.</summary>
    private static ModelCapabilities CloudCapabilities(CloudProvider cloud, string model)
    {
        var name = model.StartsWith("models/", StringComparison.Ordinal) ? model[7..] : model;
        bool Starts(params string[] families) => families.Any(f => name.StartsWith(f, StringComparison.Ordinal));
        var (choices, note) = cloud switch
        {
            { OwnApi: true } => TakesEffort(name) ? (Levels, "Claude always thinks a little, so it cannot be switched off.") : ([], NoSwitch),
            { Name: "OpenAI" } when Starts("gpt-5", "gpt-6", "o1", "o3", "o4") => (Levels, "Some OpenAI models cannot switch thinking off, so Off is not offered."),
            { Name: "Google Gemini" } when Starts("gemini-2.5-flash") => (["off", .. Levels], ""),
            { Name: "Google Gemini" } when Starts("gemini-2.5", "gemini-3", "gemini-4") => (Levels, "This model cannot switch thinking off."),
            _ => ((string[])[], "It is not known whether this model’s thinking can be changed, so its own default is used."),
        };
        return new(model, false, false, false, 0, choices, note);
    }

    /// <summary>LM Studio lists what a model allows: off, on, and on some models low, medium and high.</summary>
    private static (string[] Choices, string Note) FromLmStudio(string[] options)
    {
        string[] choices = [.. new[] { "off" }.Concat(Levels).Where(options.Contains)];
        return (choices, choices.Length == 0 ? NoSwitch : choices is ["off"] ? "This model can only have thinking switched off or left as it is." : "");
    }

    /// <summary>
    /// Basalt and its forks, and others in OpenRouter’s shape, name each model’s thinking levels in the model list.
    /// </summary>
    private static ModelCapabilities? FromModelList(JsonElement root, string model)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("data", out var list) || list.ValueKind != JsonValueKind.Array) return null;
        static IEnumerable<string> Strings(JsonElement holder, string name, string inner) =>
            holder.TryGetProperty(name, out var part) && part.ValueKind == JsonValueKind.Object
                && part.TryGetProperty(inner, out var values) && values.ValueKind == JsonValueKind.Array
                ? values.EnumerateArray().Where(v => v.ValueKind == JsonValueKind.String).Select(v => v.GetString()!) : [];

        foreach (var entry in list.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object))
        {
            if (!entry.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.String || id.GetString() != model) continue;
            var efforts = Strings(entry, "reasoning", "supported_efforts").ToArray();
            if (efforts.Length == 0) return null;
            string[] choices = [.. new[] { "off" }.Where(_ => efforts.Contains("none")), .. Levels.Where(efforts.Contains)];
            // One level that cannot be changed to anything else is not a choice.
            if (choices.Length < 2) choices = [];
            var context = entry.TryGetProperty("context_length", out var c) && c.ValueKind == JsonValueKind.Number && c.TryGetInt32(out var n) ? n : 0;
            return new(model, true, Strings(entry, "architecture", "input_modalities").Contains("image"),
                choices.Contains("off"), context, choices, choices.Length == 0 ? NoSwitch : "");
        }
        return null;
    }

    /// <summary>
    /// The fields that ask for the learner’s choice, or for as little thinking as the model allows where the caller
    /// wants a short or quick answer. Nothing is added where the model’s own default should stand.
    /// </summary>
    private async Task<JsonObject> ThinkingFieldsAsync(AiSettings settings, string model, bool think, bool other, CancellationToken cancel)
    {
        var fields = new JsonObject();
        var online = settings.Cloud() is not null;
        // A server of the learner's own is asked not to think, whatever it says about itself. It may ignore that.
        if (!think && !online)
        {
            NoThinking(fields, other);
            return fields;
        }
        var wanted = settings.ThinkingChoice();
        if (think && wanted == "default") return fields;
        var choices = (await CapabilitiesAsync(settings, model, cancel)).Choices ?? [];
        if (!think) wanted = choices.Contains("off") ? "off" : "low";
        if (!choices.Contains(wanted)) return fields;

        if (wanted != "off") fields["reasoning_effort"] = wanted;
        else if (online) fields["reasoning_effort"] = "none";
        else NoThinking(fields, other);
        return fields;
    }

    /// <summary>Adds the fields to a request. A server that refuses one of them is asked again without.</summary>
    private async Task<HttpResponseMessage> ChatAsync(AiSettings settings, Func<JsonObject> body, JsonObject extra,
        HttpCompletionOption option, CancellationToken limit, CancellationToken caller)
    {
        var full = body();
        foreach (var (name, value) in extra) full[name] = value?.DeepClone();
        var response = await SendAsync(Request(settings, HttpMethod.Post, "/chat/completions", full), option, limit, caller);
        if (extra.Count == 0 || (int)response.StatusCode is not (400 or 422)) return response;
        response.Dispose();
        return await SendAsync(Request(settings, HttpMethod.Post, "/chat/completions", body()), option, limit, caller);
    }
}
