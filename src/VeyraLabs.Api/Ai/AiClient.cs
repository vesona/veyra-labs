using System.Net;
using System.Net.Http.Headers;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace VeyraLabs.Api.Ai;

/// <summary>The address and key last saved for one of the choices: "lmstudio", "unsloth", "basalt", "cloud" or "other".</summary>
public sealed record SavedServer(string Server, string Endpoint, string ApiKey, string Model = "")
{
    public override string ToString() => $"SavedServer {{ Server = {Server}, Endpoint = {Endpoint} }}";
}

/// <summary>Where and how to reach a model. Any OpenAI-compatible server works; LM Studio is the default.</summary>
public sealed record AiSettings(string Endpoint = "http://localhost:1234/v1", string Model = "", double Temperature = 0.2,
    int MaxTokens = 2000, int TimeoutSeconds = 180, string ApiKey = "", string Server = "", SavedServer[]? Saved = null, string Thinking = "default")
{
    /// <summary>The learner's choice: off, low, medium, high, or default to leave the model as it is.</summary>
    public string ThinkingChoice() => Thinking is "off" or "low" or "medium" or "high" ? Thinking : "default";
    public AiSettings Validated()
    {
        if (!Uri.TryCreate(Endpoint?.Trim(), UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https") || uri.UserInfo.Length > 0)
            throw new LabException("The server address must start with http or https, such as http://localhost:1234/v1.");
        if (Temperature is < 0 or > 2) throw new LabException("Temperature must be between 0 and 2.");
        if (MaxTokens is < 200 or > 32000) throw new LabException("Maximum output tokens must be between 200 and 32000.");
        if (TimeoutSeconds is < 10 or > 900) throw new LabException("The timeout must be between 10 and 900 seconds.");
        var key = (ApiKey ?? "").Trim();
        if (key.Any(c => c is < '!' or > '~')) throw new LabException("The key holds a space or another character a key cannot have. Copy it again.");
        // Every one of these servers keeps its OpenAI-style paths under /v1, so a bare address means that.
        var address = uri.AbsolutePath == "/" && uri.Query.Length == 0 ? Endpoint!.Trim().TrimEnd('/') + "/v1" : Endpoint!.Trim().TrimEnd('/');
        return this with { Endpoint = address, Model = (Model ?? "").Trim(), ApiKey = key };
    }

    /// <summary>The online service this address belongs to, or null for a server of the learner's own.</summary>
    public CloudProvider? Cloud() => CloudProviders.At(Endpoint);

    // A record prints all its parts, and the key must never reach a log that way.
    public override string ToString() => $"AiSettings {{ Endpoint = {Endpoint}, Model = {Model} }}";
}

/// <summary>Answered is the server's status code, or 0 when nothing answered.</summary>
/// <summary>The model spent its longest reply on thinking and wrote no answer.</summary>
public sealed class ThoughtTooLongException(AiSettings settings) : LabException(
    $"The model used its longest reply on thinking and wrote no answer. To give it more room, {AiClient.RaiseReply(settings)}, or pick a model that thinks less.", 502);

public sealed class AiServerException(string message, int answered, int status = 502) : LabException(message, status)
{
    public int Answered { get; } = answered;
}

/// <summary>Image is a data URL. Only send one to a model that reports it can read pictures.</summary>
public sealed record ChatMessage(string Role, string Content, string Image = "");

/// <summary>
/// What a model can do beyond plain text, as its server reports it. When the server does not say
/// (<see cref="Known"/> is false), nothing extra is offered.
/// </summary>
public sealed record ModelCapabilities(string Model, bool Known, bool Vision, bool Thinking, int ContextLength,
    string[]? Choices = null, string Note = "");

/// <summary>A minimal chat client with no tool calling: models only ever return text. It speaks the OpenAI style,
/// and Claude's own API to Anthropic (ClaudeApi.cs).</summary>
public sealed partial class AiClient(HttpMessageHandler handler)
{
    private readonly HttpClient _http = new(handler) { Timeout = System.Threading.Timeout.InfiniteTimeSpan };
    private readonly Lock _counting = new();
    private TokenTotal _total = new(0, 0, 0, 0, 0);

    /// <summary>The tokens of every request since the app started.</summary>
    public TokenTotal Total { get { lock (_counting) return _total; } }

    private void Record(TokenCount count, bool claude, Action<TokenUsage>? counted = null)
    {
        var used = count.Result(claude);
        lock (_counting)
            _total = new(_total.Requests + 1, _total.Silent + (used.Reported ? 0 : 1), _total.Sent + used.Sent,
                _total.Cached + used.Cached, _total.Received + used.Received);
        counted?.Invoke(used);
    }

    /// <summary>Why no model may be asked anything at the moment, or null. Every question to a model passes it.</summary>
    public Func<string?> Closed { get; set; } = () => null;

    private static readonly HttpRequestOptionsKey<int> ReplyWait = new("veyralabs.timeout");

    private static HttpRequestMessage Request(AiSettings settings, HttpMethod method, string path, JsonObject? body = null)
    {
        var request = new HttpRequestMessage(method, settings.Endpoint + path);
        if (IsClaude(settings))
        {
            request.Headers.Add("anthropic-version", ClaudeVersion);
            if (settings.ApiKey.Length > 0) request.Headers.Add("x-api-key", settings.ApiKey);
        }
        else if (settings.ApiKey.Length > 0) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.ApiKey);
        if (body is not null) request.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
        request.Options.Set(ReplyWait, settings.TimeoutSeconds);
        return request;
    }

    public async Task<string[]> ListModelsAsync(AiSettings settings, CancellationToken cancel)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(15));
        using var response = await SendAsync(Request(settings, HttpMethod.Get, IsClaude(settings) ? "/models?limit=100" : "/models"),
            HttpCompletionOption.ResponseContentRead, limit.Token, cancel);
        await RequireSuccessAsync(response, limit.Token);
        using var json = await ParseAsync(response, limit.Token);
        return json.RootElement.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array
            ? data.EnumerateArray().Select(m => m.TryGetProperty("id", out var id) ? id.GetString() : null)
                // Google lists "models/name" and takes "name".
                .OfType<string>().Select(id => id.StartsWith("models/", StringComparison.Ordinal) ? id[7..] : id)
                .Where(id => !id.Contains("embed", StringComparison.OrdinalIgnoreCase)).ToArray()
            : throw new LabException("That server did not send a list of models. Check the address. It usually ends in /v1.", 502);
    }

    /// <summary>
    /// The model to send a request to. LM Studio loads any model a request names, on top of what is already
    /// loaded, so only a loaded one is ever named. A server that reports no loaded state may do the same, so where it
    /// has several models one is named only when the learner chose it.
    /// </summary>
    public async Task<string> ResolveModelAsync(AiSettings settings, CancellationToken cancel)
    {
        if (settings.Cloud() is { } cloud) return CloudModel(settings, cloud);
        if (await KnownModelsAsync(settings, cancel) is { } models)
        {
            var (model, reason) = Choose(models, settings.Model);
            return model.Length > 0 ? model : throw new LabException(reason, 409);
        }
        if (settings.Model.Length > 0) return settings.Model;
        return await ListModelsAsync(settings, cancel) switch
        {
            [var only] => only,
            [] => throw new LabException("The AI server has no chat model available.", 502),
            _ => throw new LabException(CannotTellLoaded, 409),
        };
    }

    internal const string CannotTellLoaded = "This server does not say which model is loaded. Choose one in Settings, AI server.";

    /// <summary>The model that would be chosen, loaded or not. For asking about it, never for running it.</summary>
    public async Task<string> PreferredModelAsync(AiSettings settings, CancellationToken cancel)
    {
        if (settings.Cloud() is { } cloud) return CloudModel(settings, cloud);
        if (settings.Model.Length > 0) return settings.Model;
        if (await KnownModelsAsync(settings, cancel) is { } models)
        {
            var chat = models.Where(m => !m.Embedding).ToArray();
            if ((chat.FirstOrDefault(m => m.Instances.Length > 0) ?? chat.FirstOrDefault()) is { } found) return found.Key;
        }
        return (await ListModelsAsync(settings, cancel)).FirstOrDefault() ?? throw new LabException("The AI server has no chat model available.", 502);
    }

    /// <summary>Why an online service cannot be used yet, or empty. It costs money, so nothing is picked for the learner.</summary>
    public static string CloudMissing(AiSettings settings, CloudProvider cloud) =>
        settings.ApiKey.Length == 0 ? $"Add your {cloud.Name} key in Settings, AI server."
        : settings.Model.Length == 0 ? $"Choose a model for {cloud.Name} in Settings, AI server." : "";

    private static string CloudModel(AiSettings settings, CloudProvider cloud) =>
        CloudMissing(settings, cloud) is { Length: > 0 } why ? throw new LabException(why, 409) : settings.Model;

    /// <summary>The loaded model AI features use, or why there is none. An empty choice means automatic.</summary>
    public static (string Model, string Reason) Choose(ModelInfo[] models, string chosen)
    {
        var loaded = models.Where(m => !m.Embedding && m.Instances.Length > 0).ToArray();
        if (chosen.Length == 0)
            return loaded.Length > 0 ? (loaded[0].Key, "") : ("", "No AI model is loaded. Load one from the model menu.");
        if (loaded.Any(m => m.Key == chosen || m.Instances.Contains(chosen))) return (chosen, "");
        var name = models.FirstOrDefault(m => m.Key == chosen)?.Name ?? chosen;
        return ("", $"{name} is not loaded. Load it from the model menu, or choose a loaded one.");
    }

    /// <summary>
    /// Which models are loaded, from LM Studio's own list or from a server that marks them in its model list, as
    /// Unsloth and Basalt do, or lists the running ones, as Ollama does. Null when the server says neither.
    /// </summary>
    public async Task<ModelInfo[]?> KnownModelsAsync(AiSettings settings, CancellationToken cancel) =>
        settings.Cloud() is not null ? null : await ManagedModelsAsync(settings, cancel) ?? (await ReportedModelsAsync(settings, cancel))?.Models;

    /// <summary>
    /// What a server that is not LM Studio reports as loaded. Loads says it also loads and unloads on request: Unsloth,
    /// Basalt and llama.cpp's router mark each model and share those two addresses, Ollama does neither.
    /// </summary>
    public async Task<(ModelInfo[] Models, bool Loads)?> ReportedModelsAsync(AiSettings settings, CancellationToken cancel)
    {
        using var listed = await TryGetAsync(settings, "/models", cancel);
        if (listed is null || Entries(listed, "data") is not { } data) return null;
        static ModelInfo Info(string id, bool loaded) =>
            new(id, id, 0, id.Contains("embed", StringComparison.OrdinalIgnoreCase), loaded ? [id] : [], 0);
        static string Name(JsonElement e, string property) =>
            e.TryGetProperty(property, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString()! : "";

        // Unsloth says "loaded": true or false. Basalt and llama.cpp's router say "status": {"value": "loaded"}.
        static bool? Marked(JsonElement e) =>
            e.TryGetProperty("loaded", out var l) && l.ValueKind is JsonValueKind.True or JsonValueKind.False ? l.GetBoolean()
            : e.TryGetProperty("status", out var s) && s.ValueKind == JsonValueKind.Object && Name(s, "value") is { Length: > 0 } value
                ? value == "loaded" : null;

        if (data.Any(e => Marked(e) is not null))
            return (data.Where(e => Name(e, "id").Length > 0).Select(e => Info(Name(e, "id"), Marked(e) == true)).ToArray(), true);

        using var running = await TryGetAsync(Root(settings), "/api/ps", cancel);
        if (running is null || Entries(running, "models") is not { } models) return null;
        var on = models.Select(e => Name(e, "name")).ToHashSet();
        return (data.Where(e => Name(e, "id").Length > 0).Select(e => Info(Name(e, "id"), on.Contains(Name(e, "id")))).ToArray(), false);
    }

    private static JsonElement[]? Entries(JsonDocument json, string name) =>
        json.RootElement.ValueKind == JsonValueKind.Object && json.RootElement.TryGetProperty(name, out var list) && list.ValueKind == JsonValueKind.Array
            ? list.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object).ToArray() : null;

    // A question a server may not know: anything but a JSON answer means no.
    private async Task<JsonDocument?> TryGetAsync(AiSettings settings, string path, CancellationToken cancel)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(10));
        using var response = await SendAsync(Request(settings, HttpMethod.Get, path), HttpCompletionOption.ResponseContentRead, limit.Token, cancel);
        if (!response.IsSuccessStatusCode) return null;
        try { return JsonDocument.Parse(await response.Content.ReadAsStringAsync(limit.Token)); }
        catch (JsonException) { return null; }
    }

    // Checked again where the request is sent, so no caller can make the server load a model unasked.
    // True when the server is one that only reports what is loaded, not LM Studio.
    private async Task<bool> RequireLoadedAsync(AiSettings settings, string model, CancellationToken cancel)
    {
        if (Closed() is { } why) throw new LabException(why, 409);
        if (settings.Cloud() is { } cloud)
        {
            if (model.Length == 0 || settings.ApiKey.Length == 0) CloudModel(settings with { Model = model }, cloud);
            return false;
        }
        var managed = await ManagedModelsAsync(settings, cancel);
        var models = managed ?? (await ReportedModelsAsync(settings, cancel))?.Models;
        if (models is not null && Choose(models, model) is { Model.Length: 0 } missing) throw new LabException(missing.Reason, 409);
        return managed is null && models is not null;
    }

    // LM Studio is told with reasoning_effort. Servers built on llama.cpp, such as Unsloth, read these instead.
    private static void NoThinking(JsonObject body, bool other)
    {
        body["reasoning_effort"] = "none";
        if (!other) return;
        body["enable_thinking"] = false;
        body["chat_template_kwargs"] = new JsonObject { ["enable_thinking"] = false };
    }

    /// <summary>How a message names the setting that caps a reply, with its value now.</summary>
    internal static string RaiseReply(AiSettings settings) => $"raise Longest reply (now {settings.MaxTokens} tokens) in Settings, Advanced, AI generation";

    // Basalt, llama.cpp and LM Studio send thinking apart from the answer under the first name, Ollama under the second.
    private static bool Thought(JsonElement message) => new[] { "reasoning_content", "reasoning" }.Any(name =>
        message.TryGetProperty(name, out var r) && r.ValueKind == JsonValueKind.String && r.GetString()!.Length > 0);
    private static bool CutOff(JsonElement choice) =>
        choice.TryGetProperty("finish_reason", out var f) && f.ValueKind == JsonValueKind.String && f.GetString() == "length";

    private static JsonNode Message(ChatMessage m) => new JsonObject
    {
        ["role"] = m.Role,
        ["content"] = m.Image.Length == 0
            ? JsonValue.Create(m.Content)
            : new JsonArray(
                new JsonObject { ["type"] = "text", ["text"] = m.Content },
                new JsonObject { ["type"] = "image_url", ["image_url"] = new JsonObject { ["url"] = m.Image } }),
    };

    /// <summary>
    /// Asks the server what a model can do. LM Studio describes its models on its own API, next to the
    /// OpenAI-compatible one (newer versions at /api/v1/models, older at /api/v0/models).
    /// </summary>
    public async Task<ModelCapabilities> CapabilitiesAsync(AiSettings settings, string model, CancellationToken cancel)
    {
        var unknown = new ModelCapabilities(model, false, false, false, 0, [], CannotSay);
        if (settings.Cloud() is { } cloud) return CloudCapabilities(cloud, model);
        var root = settings with { Endpoint = new Uri(settings.Endpoint).GetLeftPart(UriPartial.Authority) };
        foreach (var path in new[] { "/api/v1/models", "/api/v0/models" })
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            limit.CancelAfter(TimeSpan.FromSeconds(10));
            using var response = await SendAsync(Request(root, HttpMethod.Get, path), HttpCompletionOption.ResponseContentRead, limit.Token, cancel);
            if (!response.IsSuccessStatusCode) continue;
            JsonDocument json;
            try { json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(limit.Token)); }
            catch (JsonException) { continue; }
            using (json)
                if (Describe(json.RootElement, model) is { } found) return found;
        }
        using var listLimit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        listLimit.CancelAfter(TimeSpan.FromSeconds(10));
        using var listed = await SendAsync(Request(settings, HttpMethod.Get, "/models"), HttpCompletionOption.ResponseContentRead, listLimit.Token, cancel);
        if (!listed.IsSuccessStatusCode) return unknown;
        try
        {
            using var json = JsonDocument.Parse(await listed.Content.ReadAsStringAsync(listLimit.Token));
            return FromModelList(json.RootElement, model) ?? unknown;
        }
        catch (JsonException) { return unknown; }
    }

    /// <summary>
    /// How many tokens the model can read at once, as far as its server says, or 0 where it does not. An online
    /// service reads far more than a chat here comes to.
    /// </summary>
    public async Task<int> ContextAsync(AiSettings settings, string model, CancellationToken cancel)
    {
        if (settings.Cloud() is not null) return 0;
        // LM Studio says what the model was loaded with, which is less than what the model could be loaded with.
        var loaded = (await ManagedModelsAsync(settings, cancel))?.FirstOrDefault(m => m.Key == model || m.Instances.Contains(model));
        return loaded?.LoadedContext > 0 ? loaded.LoadedContext : (await CapabilitiesAsync(settings, model, cancel)).ContextLength;
    }

    private static AiSettings Root(AiSettings settings) =>
        settings with { Endpoint = new Uri(settings.Endpoint).GetLeftPart(UriPartial.Authority) };

    /// <summary>Every model LM Studio has, loaded or not. Null when the server has no such API.</summary>
    public async Task<ModelInfo[]?> ManagedModelsAsync(AiSettings settings, CancellationToken cancel)
    {
        if (settings.Cloud() is not null) return null;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(10));
        using var response = await SendAsync(Request(Root(settings), HttpMethod.Get, "/api/v1/models"),
            HttpCompletionOption.ResponseContentRead, limit.Token, cancel);
        if (!response.IsSuccessStatusCode) return null;
        JsonDocument parsed;
        try { parsed = JsonDocument.Parse(await response.Content.ReadAsStringAsync(limit.Token)); }
        catch (JsonException) { return null; }
        using var json = parsed;
        if (json.RootElement.ValueKind != JsonValueKind.Object || !json.RootElement.TryGetProperty("models", out var list)
            || list.ValueKind != JsonValueKind.Array) return null;
        // A server that lists models without saying which are loaded has no loaded state to hold anyone to.
        if (list.GetArrayLength() > 0 && !list.EnumerateArray().Any(e => e.ValueKind == JsonValueKind.Object && e.TryGetProperty("loaded_instances", out _)))
            return null;

        static string Text(JsonElement e, string name) =>
            e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString()! : "";

        return list.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object && Text(e, "key").Length > 0).Select(e =>
        {
            var instances = e.TryGetProperty("loaded_instances", out var l) && l.ValueKind == JsonValueKind.Array
                ? l.EnumerateArray().ToArray() : [];
            var context = instances.Length > 0 && instances[0].TryGetProperty("config", out var config)
                          && config.TryGetProperty("context_length", out var c) && c.TryGetInt32(out var tokens) ? tokens : 0;
            var bytes = e.TryGetProperty("size_bytes", out var s) && s.TryGetInt64(out var size) ? size : 0;
            var name = Text(e, "display_name");
            return new ModelInfo(Text(e, "key"), name.Length > 0 ? name : Text(e, "key"), bytes >> 20, Text(e, "type") == "embedding",
                instances.Select(i => Text(i, "id")).Where(id => id.Length > 0).ToArray(), context);
        }).ToArray();
    }

    public async Task LoadModelAsync(AiSettings settings, string key)
    {
        if (await ManagedModelsAsync(settings, CancellationToken.None) is not null)
            await ManageAsync(settings, "/api/v1/models/load", new JsonObject { ["model"] = key });
        else await ControlAsync(settings, "load", key);
    }

    public async Task UnloadModelAsync(AiSettings settings, string instanceId)
    {
        if (await ManagedModelsAsync(settings, CancellationToken.None) is not null)
            await ManageAsync(settings, "/api/v1/models/unload", new JsonObject { ["instance_id"] = instanceId });
        else await ControlAsync(settings, "unload", instanceId);
    }

    // Unsloth, Basalt and llama.cpp take the same request. Older versions of Unsloth have it under another address.
    private async Task ControlAsync(AiSettings settings, string verb, string model)
    {
        try { await ManageAsync(settings, $"/models/{verb}", new JsonObject { ["model"] = model }); }
        catch (AiServerException e) when (e.Answered is 404 or 405)
        {
            await ManageAsync(settings, $"/api/inference/{verb}", new JsonObject { ["model_path"] = model });
        }
    }

    // Not tied to the page's request: leaving Settings must not abandon a model half loaded.
    private async Task ManageAsync(AiSettings settings, string path, JsonObject body)
    {
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(Math.Max(settings.TimeoutSeconds, 600)));
        using var response = await SendAsync(Request(Root(settings), HttpMethod.Post, path, body),
            HttpCompletionOption.ResponseContentRead, limit.Token, CancellationToken.None);
        // Unsloth lets a key that may only chat list the models and nothing more.
        if (response.StatusCode == HttpStatusCode.Forbidden
            && (await response.Content.ReadAsStringAsync(limit.Token)).Contains("inference only", StringComparison.OrdinalIgnoreCase))
            throw new AiServerException("This key can only chat. Make a full access key in Unsloth (its own Settings, then API), and save it in Settings, AI server.", 403);
        await RequireSuccessAsync(response, limit.Token);
        LateFailure(await response.Content.ReadAsStringAsync(limit.Token), settings.ApiKey);
    }

    // A slow load is answered 200 before it has finished, so Unsloth puts a failure in the reply itself.
    private static void LateFailure(string reply, string key)
    {
        JsonDocument json;
        try { json = JsonDocument.Parse(reply); }
        catch (JsonException) { return; }
        using (json)
        {
            if (json.RootElement.ValueKind != JsonValueKind.Object || !json.RootElement.TryGetProperty("_deferred_error", out var error)
                || error.ValueKind != JsonValueKind.Object) return;
            var said = error.TryGetProperty("detail", out var d) && d.ValueKind == JsonValueKind.String ? d.GetString()! : "";
            if (key.Length > 0) said = said.Replace(key, "(key)");
            var status = error.TryGetProperty("status_code", out var c) && c.TryGetInt32(out var code) ? code : 500;
            throw new AiServerException($"The AI server could not do that (error {status}).{LabException.Said("It", said)}", status);
        }
    }

    private static ModelCapabilities? Describe(JsonElement root, string model)
    {
        if (root.ValueKind != JsonValueKind.Object) return null;
        static string Text(JsonElement e, string name) =>
            e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString()! : "";
        static int Number(JsonElement e, string name) =>
            e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out var n) ? n : 0;

        var newer = root.TryGetProperty("models", out var list);
        if (!newer && !root.TryGetProperty("data", out list)) return null;
        if (list.ValueKind != JsonValueKind.Array) return null;

        foreach (var entry in list.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object))
        {
            if (Text(entry, newer ? "key" : "id") != model) continue;
            if (!newer)
            {
                var type = Text(entry, "type");
                return type.Length == 0 ? null
                    : new ModelCapabilities(model, true, type == "vlm", false, Number(entry, "max_context_length"), [], CannotSay);
            }
            if (!entry.TryGetProperty("capabilities", out var can) || can.ValueKind != JsonValueKind.Object) return null;
            var vision = can.TryGetProperty("vision", out var v) && v.ValueKind == JsonValueKind.True;
            string[] allowed = can.TryGetProperty("reasoning", out var r) && r.ValueKind == JsonValueKind.Object
                && r.TryGetProperty("allowed_options", out var options) && options.ValueKind == JsonValueKind.Array
                ? options.EnumerateArray().Where(o => o.ValueKind == JsonValueKind.String).Select(o => o.GetString()!).ToArray() : [];
            // Thinking is only a choice when the model lets it be switched off as well as on.
            var (choices, note) = allowed.Length > 1 ? FromLmStudio(allowed) : ([], NoSwitch);
            return new ModelCapabilities(model, true, vision, choices.Contains("off"), Number(entry, "max_context_length"), choices, note);
        }
        return null;
    }

    /// <summary>
    /// Has a model that is already loaded on this computer answer one token, so that the first real reply does not
    /// wait for it to wake. Never loads a model, never calls another computer, and says nothing when it fails.
    /// </summary>
    public async Task WarmUpAsync(AiSettings settings)
    {
        try
        {
            if (!new Uri(settings.Endpoint).IsLoopback) return;
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            if (await ManagedModelsAsync(settings, limit.Token) is not { } models || Choose(models, settings.Model) is not { Model.Length: > 0 } found) return;
            var body = Body(settings, found.Model, [new ChatMessage("user", "Hello")], stream: false);
            body["max_tokens"] = 1;
            body["reasoning_effort"] = "none";
            using var response = await SendAsync(Request(settings, HttpMethod.Post, "/chat/completions", body),
                HttpCompletionOption.ResponseContentRead, limit.Token, CancellationToken.None);
        }
        catch (Exception e) when (e is LabException or HttpRequestException or OperationCanceledException or JsonException or UriFormatException) { }
    }

    // Online models often think within the reply limit, so a very small one would leave no answer at all.
    private const int CloudSmallestReply = 2000;

    private static JsonObject Body(AiSettings settings, string model, IEnumerable<ChatMessage> messages, bool stream)
    {
        var body = new JsonObject
        {
            ["model"] = model,
            ["messages"] = new JsonArray(messages.Select(Message).ToArray()),
            ["stream"] = stream,
        };
        // Newer online models refuse max_tokens, and many refuse a temperature, so neither is sent to them.
        if (settings.Cloud() is not null) body["max_completion_tokens"] = Math.Max(settings.MaxTokens, CloudSmallestReply);
        else
        {
            body["temperature"] = settings.Temperature;
            body["max_tokens"] = settings.MaxTokens;
        }
        return body;
    }

    /// <summary>
    /// Asks for one JSON object. Uses the server's schema enforcement when it has it, and falls back
    /// to instructions alone when the model or server rejects it. The caller still validates the result.
    /// </summary>
    public async Task<JsonDocument> CompleteJsonAsync(AiSettings settings, string model, ChatMessage[] messages, string schemaName,
        JsonObject schema, CancellationToken cancel, bool think = true)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(settings.TimeoutSeconds));
        var other = await RequireLoadedAsync(settings, model, limit.Token);
        if (IsClaude(settings)) return await ClaudeJsonAsync(settings, model, messages, schema, think, limit.Token, cancel);

        var thinking = await ThinkingFieldsAsync(settings, model, think, other, limit.Token);
        foreach (var enforce in new[] { true, false })
        {
            JsonObject Asking()
            {
                var body = Body(settings, model, messages, stream: false);
                if (enforce)
                    body["response_format"] = new JsonObject
                    {
                        ["type"] = "json_schema",
                        ["json_schema"] = new JsonObject { ["name"] = schemaName, ["strict"] = true, ["schema"] = schema.DeepClone() },
                    };
                return body;
            }
            using var response = await ChatAsync(settings, Asking, thinking, HttpCompletionOption.ResponseContentRead, limit.Token, cancel);
            if (enforce && (int)response.StatusCode is 400 or 422) continue;
            await RequireSuccessAsync(response, limit.Token);
            using var json = await ParseAsync(response, limit.Token);
            var count = new TokenCount();
            count.OpenAi(json.RootElement);
            Record(count, claude: false);
            var text = json.RootElement.TryGetProperty("choices", out var choices) && choices.GetArrayLength() > 0
                       && choices[0].TryGetProperty("message", out var message) && message.TryGetProperty("content", out var content)
                ? content.GetString() ?? "" : "";
            if (ExtractObject(text) is { } result) return result;
            if (text.Length == 0 && choices.ValueKind == JsonValueKind.Array && choices.GetArrayLength() > 0 && CutOff(choices[0])
                && choices[0].TryGetProperty("message", out var spent) && (Thought(spent) || settings.Cloud() is not null))
                throw new ThoughtTooLongException(settings);
            if (!enforce) break;
        }
        throw new LabException($"The model did not return a usable answer. Try again, {RaiseReply(settings)}, or pick another model.", 502);
    }

    /// <summary>Finds the JSON object in a reply that may include reasoning or code fences around it.</summary>
    public static JsonDocument? ExtractObject(string text)
    {
        var thought = text.LastIndexOf("</think>", StringComparison.Ordinal);
        if (thought >= 0) text = text[(thought + 8)..];
        var start = text.IndexOf('{');
        var end = text.LastIndexOf('}');
        if (start < 0 || end <= start) return null;
        try { return JsonDocument.Parse(text[start..(end + 1)]); }
        catch (JsonException) { return null; }
    }

    /// <summary>Yields reply text as it is generated. Cancelling stops the request, and so the generation.</summary>
    public async IAsyncEnumerable<string> StreamAsync(AiSettings settings, string model, ChatMessage[] messages,
        [EnumeratorCancellation] CancellationToken cancel, bool think = true, Action<TokenUsage>? counted = null)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(settings.TimeoutSeconds));
        var other = await RequireLoadedAsync(settings, model, limit.Token);
        if (IsClaude(settings))
        {
            await foreach (var part in ClaudeStreamAsync(settings, model, messages, think, limit, counted, cancel)) yield return part;
            yield break;
        }
        // A streamed reply carries token numbers only when asked.
        var extra = await ThinkingFieldsAsync(settings, model, think, other, limit.Token);
        extra["stream_options"] = new JsonObject { ["include_usage"] = true };
        using var response = await ChatAsync(settings, () => Body(settings, model, messages, stream: true), extra,
            HttpCompletionOption.ResponseHeadersRead, limit.Token, cancel);
        await RequireSuccessAsync(response, limit.Token);
        using var reader = new StreamReader(await response.Content.ReadAsStreamAsync(limit.Token));
        bool said = false, thought = false, cut = false;
        var count = new TokenCount();
        try
        {
            while (await reader.ReadLineAsync(limit.Token) is { } line)
            {
                // The limit is on silence: a model that thinks before it answers is still sending.
                limit.CancelAfter(TimeSpan.FromSeconds(settings.TimeoutSeconds));
                if (!line.StartsWith("data:", StringComparison.Ordinal)) continue;
                var data = line[5..].Trim();
                if (data == "[DONE]") break;
                string? piece = null;
                using (var json = ParseLine(data))
                {
                    count.OpenAi(json.RootElement);
                    if (json.RootElement.TryGetProperty("choices", out var choices) && choices.GetArrayLength() > 0)
                    {
                        cut |= CutOff(choices[0]);
                        if (choices[0].TryGetProperty("delta", out var delta))
                        {
                            thought |= Thought(delta);
                            if (delta.TryGetProperty("content", out var content)) piece = content.GetString();
                        }
                    }
                }
            if (string.IsNullOrEmpty(piece)) continue;
                said = true;
                yield return piece;
            }
        }
        finally
        {
            // Also when the learner presses Stop: what was used up to then is still used.
            Record(count, claude: false, counted);
        }
        // Online services mostly keep their thinking to themselves: nothing said and cut off means the same.
        if (!said && cut && (thought || settings.Cloud() is not null)) throw new ThoughtTooLongException(settings);
    }

    private async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, HttpCompletionOption option,
        CancellationToken limit, CancellationToken caller)
    {
        try { return await _http.SendAsync(request, option, limit); }
        catch (HttpRequestException)
        {
            var at = request.RequestUri?.GetLeftPart(UriPartial.Authority) ?? "";
            throw new AiServerException($"Could not reach the AI server at {at}. " + (CloudProviders.At(at) is null
                ? "Start it (in LM Studio, its local server), or check the address in Settings, AI server."
                : "Check your internet connection."), 0);
        }
        catch (OperationCanceledException) when (!caller.IsCancellationRequested)
        {
            request.Options.TryGetValue(ReplyWait, out var seconds);
            throw new AiServerException(request.Method == HttpMethod.Post
                ? $"The AI server took too long to answer. You can raise Model timeout (now {seconds} seconds) in Settings, Advanced, AI generation, or pick a smaller model."
                : "The AI server did not answer. Check that it is running, and its address in Settings, AI server.", 0, 504);
        }
    }

    private static async Task RequireSuccessAsync(HttpResponseMessage response, CancellationToken cancel)
    {
        if (response.IsSuccessStatusCode) return;
        var detail = await response.Content.ReadAsStringAsync(cancel);
        var claude = response.RequestMessage?.Headers.Contains("anthropic-version") == true;
        var key = claude && response.RequestMessage!.Headers.TryGetValues("x-api-key", out var values) ? values.First()
            : response.RequestMessage?.Headers.Authorization?.Parameter;
        // Some servers quote the key back when they refuse it.
        if (key is { Length: > 0 }) detail = detail.Replace(key, "(key)");
        var status = (int)response.StatusCode;
        if (claude) throw new AiServerException(ClaudeTrouble(response, detail), status);
        throw new AiServerException(status is 401 or 403
            ? string.IsNullOrEmpty(key) ? "The AI server asks for a key. Paste it in Settings, AI server."
                : $"The AI server did not accept the key (error {status}). Check the key in Settings, AI server."
            : $"The AI server could not answer (error {status}).{LabException.Said("It", Reason(detail))} Try again or pick another model.", status);
    }

    // Servers explain a refusal as {"error":{"message":"..."}} or {"error":"..."}. Anything else is left out.
    private static string Reason(string body)
    {
        try
        {
            using var json = JsonDocument.Parse(body);
            if (json.RootElement.ValueKind != JsonValueKind.Object) return "";
            if (!json.RootElement.TryGetProperty("error", out var error) && !json.RootElement.TryGetProperty("detail", out error)) return "";
            if (error.ValueKind == JsonValueKind.Object && !error.TryGetProperty("message", out error)) return "";
            return error.ValueKind == JsonValueKind.String ? error.GetString() ?? "" : "";
        }
        catch (JsonException) { return ""; }
    }

    private static JsonDocument ParseLine(string data)
    {
        try { return JsonDocument.Parse(data); }
        catch (JsonException) { throw new LabException("The AI server sent a reply that Veyra Labs could not read. Check the address in Settings, AI server.", 502); }
    }

    private static async Task<JsonDocument> ParseAsync(HttpResponseMessage response, CancellationToken cancel)
    {
        try { return JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancel)); }
        catch (JsonException) { throw new LabException("The AI server sent a reply that Veyra Labs could not read. Check the address in Settings, AI server.", 502); }
    }
}
