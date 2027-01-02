using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace VeyraLabs.Api.Ai;

/// <summary>
/// The part of the client that speaks Claude's own Messages API, used for Anthropic. It differs from the OpenAI style in
/// how a key is sent, where the instructions go, how much the model thinks, what may be cached and how it says no.
/// </summary>
public sealed partial class AiClient
{
    private const string ClaudeVersion = "2026-10-21";
    // Lets Anthropic hand a question its safety filter declines to another Claude model, instead of answering nothing.
    private const string ClaudeFallbackBeta = "server-side-fallback-2026-07-01";
    // Claude thinks within the reply limit, so a limit sized for a small local model would cut answers off.
    // Only what is written is paid for. A caller asking for under QuickJob tokens has a small job to do.
    private const int ClaudeSmallestReply = 16000, ClaudeQuickReply = 4000, QuickJob = 1000;

    private static bool IsClaude(AiSettings settings) => settings.Cloud() is { OwnApi: true };

    /// <summary>
    /// How hard Claude thinks: as the learner chose, or medium, which is Claude's own default. A short answer and a
    /// quick sorting job get the least.
    /// </summary>
    private static string Effort(AiSettings settings, bool think) =>
        settings.MaxTokens < QuickJob || !think ? "low" : settings.ThinkingChoice() is "low" or "high" ? settings.ThinkingChoice() : "medium";

    // Models from before effort existed refuse the field.
    private static bool TakesEffort(string model) =>
        !new[] { "claude-3", "claude-haiku-4", "claude-sonnet-4-2", "claude-sonnet-4-5", "claude-opus-4-1", "claude-opus-4-2" }
            .Any(old => model.StartsWith(old, StringComparison.Ordinal));

    private static bool TakesFallback(string model) =>
        new[] { "claude-fable-5", "claude-opus-5", "claude-sonnet-5" }.Any(family => model.StartsWith(family, StringComparison.Ordinal));

    /// <summary>
    /// Instructions first, then the turns. What repeats from one question to the next is marked for caching: the
    /// instructions and, in a conversation, everything before the newest question, which changes every time.
    /// </summary>
    private static HttpRequestMessage ClaudeRequest(AiSettings settings, string model, ChatMessage[] messages, bool stream, bool think,
        JsonObject? schema = null)
    {
        static JsonObject Text(string text) => new() { ["type"] = "text", ["text"] = text };
        static void Cache(JsonNode block) => block["cache_control"] = new JsonObject { ["type"] = "ephemeral" };

        var system = new JsonArray(messages.Where(m => m.Role == "system").Select(m => (JsonNode)Text(m.Content)).ToArray());
        // A conversation starts with the learner, and Claude refuses an empty piece of text.
        var turns = messages.Where(m => m.Role != "system" && m.Content.Length > 0).SkipWhile(m => m.Role == "assistant")
            .Select(m => (JsonNode)new JsonObject { ["role"] = m.Role, ["content"] = new JsonArray(Text(m.Content)) }).ToArray();
        // A single question asked for once would pay for caching and never read it back.
        if ((stream || turns.Length > 1) && system.Count > 0) Cache(system[^1]!);
        if (turns.Length > 1) Cache(turns[^2]["content"]![0]!);

        var body = new JsonObject
        {
            ["model"] = model,
            ["max_tokens"] = Math.Max(settings.MaxTokens, settings.MaxTokens < QuickJob ? ClaudeQuickReply : ClaudeSmallestReply),
            ["messages"] = new JsonArray(turns),
        };
        if (system.Count > 0) body["system"] = system;
        if (stream) body["stream"] = true;
        var output = new JsonObject();
        if (TakesEffort(model)) output["effort"] = Effort(settings, think);
        if (schema is not null) output["format"] = new JsonObject { ["type"] = "json_schema", ["schema"] = ClaudeSchema(schema) };
        if (output.Count > 0) body["output_config"] = output;
        if (TakesFallback(model)) body["fallbacks"] = "default";

        var request = Request(settings, HttpMethod.Post, "/messages", body);
        if (TakesFallback(model)) request.Headers.Add("anthropic-beta", ClaudeFallbackBeta);
        return request;
    }

    /// <summary>A copy of a schema without the limits Claude refuses. Every caller checks what comes back anyway.</summary>
    private static JsonNode ClaudeSchema(JsonObject schema)
    {
        static void Trim(JsonNode? node)
        {
            if (node is JsonArray list) foreach (var item in list) Trim(item);
            if (node is not JsonObject part) return;
            foreach (var limit in new[] { "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "maxItems", "uniqueItems" })
                if (part[limit] is JsonValue) part.Remove(limit);
            if (part["minItems"] is JsonValue least && least.TryGetValue<int>(out var n) && n > 1) part.Remove("minItems");
            if (part["properties"] is not null) part["additionalProperties"] = false;
            foreach (var (_, child) in part.ToArray()) Trim(child);
        }
        var copy = schema.DeepClone();
        Trim(copy);
        return copy;
    }

    private async Task<JsonDocument> ClaudeJsonAsync(AiSettings settings, string model, ChatMessage[] messages, JsonObject schema,
        bool think, CancellationToken limit, CancellationToken caller)
    {
        foreach (var enforce in new[] { true, false })
        {
            using var response = await SendAsync(ClaudeRequest(settings, model, messages, stream: false, think, enforce ? schema : null),
                HttpCompletionOption.ResponseContentRead, limit, caller);
            if (enforce && (int)response.StatusCode == 400) continue;
            await RequireSuccessAsync(response, limit);
            using var json = await ParseAsync(response, limit);
            var count = new TokenCount();
            count.Claude(json.RootElement);
            Record(count, claude: true);
            var stop = Named(json.RootElement, "stop_reason");
            if (stop == "refusal") throw Declined();
            // After a hand-over to another model, only the last piece of text is its whole answer.
            var text = json.RootElement.TryGetProperty("content", out var content) && content.ValueKind == JsonValueKind.Array
                ? content.EnumerateArray().Where(b => Named(b, "type") == "text").Select(b => Named(b, "text")).LastOrDefault() ?? "" : "";
            if (stop != "schema_enforcement_failed" && ExtractObject(text) is { } result) return result;
            if (stop == "max_tokens") throw new ThoughtTooLongException(settings);
        }
        throw new LabException("Claude did not return a usable answer. Try again, or pick another model.", 502);
    }

    private async IAsyncEnumerable<string> ClaudeStreamAsync(AiSettings settings, string model, ChatMessage[] messages, bool think,
        CancellationTokenSource limit, Action<TokenUsage>? counted, [EnumeratorCancellation] CancellationToken caller)
    {
        using var response = await SendAsync(ClaudeRequest(settings, model, messages, stream: true, think),
            HttpCompletionOption.ResponseHeadersRead, limit.Token, caller);
        await RequireSuccessAsync(response, limit.Token);
        using var reader = new StreamReader(await response.Content.ReadAsStreamAsync(limit.Token));
        bool said = false, finished = false;
        var stop = "";
        var count = new TokenCount();
        try
        {
            while (!finished && await reader.ReadLineAsync(limit.Token) is { } line)
            {
                // The limit is on silence: while Claude thinks it keeps sending signs of life.
                limit.CancelAfter(TimeSpan.FromSeconds(settings.TimeoutSeconds));
                if (!line.StartsWith("data:", StringComparison.Ordinal)) continue;
                var piece = "";
                using (var json = ParseLine(line[5..].Trim()))
                {
                    var root = json.RootElement;
                    var type = Named(root, "type");
                    if (type == "error")
                        throw new AiServerException(ClaudeTrouble(0, root.TryGetProperty("error", out var error) ? error : default, ""), 502);
                    finished = type == "message_stop";
                // The numbers come with the first event, and again, counted up, with the last.
                count.Claude(type == "message_start" && root.TryGetProperty("message", out var opening) ? opening : root);
                    if (root.TryGetProperty("delta", out var delta))
                    {
                        if (type == "content_block_delta" && Named(delta, "type") == "text_delta") piece = Named(delta, "text");
                        if (type == "message_delta") stop = Named(delta, "stop_reason");
                    }
                }
                if (piece.Length == 0) continue;
                said = true;
                yield return piece;
            }
        }
        finally
        {
            Record(count, claude: true, counted);
        }
        if (stop == "refusal") throw Declined();
        if (!said && stop == "max_tokens") throw new ThoughtTooLongException(settings);
        if (!finished) throw new LabException("The answer from Claude was cut off before the end. Ask again.", 502);
    }

    private static LabException Declined() =>
        new("Claude declined to answer this. Its safety filter can stop honest security questions too. Try asking in other words.", 502);

    private static string Named(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString()! : "";

    /// <summary>What went wrong, in words the learner can act on. A status of 0 means the answer had already started.</summary>
    private static string ClaudeTrouble(int status, JsonElement error, string retryAfter)
    {
        var type = Named(error, "type");
        var said = LabException.Said("It", Named(error, "message"));
        var spent = error.ValueKind == JsonValueKind.Object && error.TryGetProperty("details", out var details)
                    && Named(details, "error_code") == "enforced_spend_limit_reached";
        var wait = int.TryParse(retryAfter, CultureInfo.InvariantCulture, out var seconds) && seconds > 0
            ? $"Wait {seconds} second{(seconds == 1 ? "" : "s")}" : "Wait a minute";
        return (status, type) switch
        {
            (401, _) or (_, "authentication_error") => "Anthropic did not accept the key. Check it in Settings, AI server.",
            (402, _) or (_, "billing_error") => "Anthropic reports a billing problem. Add credit or check your payment in the Claude Console.",
            (403, _) or (_, "permission_error") => $"This key is not allowed to do that.{said}",
            (404, _) => "Anthropic does not offer that model to your account. Choose another in Settings, AI server.",
            (429, _) when spent => "You have reached your spending limit at Anthropic. Check the limits in the Claude Console.",
            (429, _) or (_, "rate_limit_error") => $"Anthropic is limiting how fast you can ask. {wait}, then try again.",
            (>= 500, _) or (_, "overloaded_error") or (_, "api_error") => "Claude is busy or having trouble. Try again in a minute.",
            // Too little credit and a reached spend limit also arrive here, and their words say which.
            _ => $"Claude could not answer.{said}",
        };
    }

    private static string ClaudeTrouble(HttpResponseMessage response, string body)
    {
        var after = response.Headers.TryGetValues("retry-after", out var values) ? values.First() : "";
        try
        {
            using var json = JsonDocument.Parse(body);
            var error = json.RootElement.ValueKind == JsonValueKind.Object && json.RootElement.TryGetProperty("error", out var found) ? found : default;
            return ClaudeTrouble((int)response.StatusCode, error, after);
        }
        catch (JsonException) { return ClaudeTrouble((int)response.StatusCode, default, after); }
    }
}
