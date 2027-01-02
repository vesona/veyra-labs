using System.Net;
using System.Text;
using VeyraLabs.Api;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Data;

namespace VeyraLabs.Tests;

public sealed class ServerTests
{
    /// <summary>Answers by path. A path it does not know is a 404, and no entry at all means nothing is listening.</summary>
    private sealed class Server(Func<HttpRequestMessage, (int Status, string Body)?> answer) : HttpMessageHandler
    {
        public List<(string Url, string Body, string? Auth)> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            var body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancel);
            lock (Requests) Requests.Add((request.RequestUri!.ToString(), body, request.Headers.Authorization?.ToString()));
            var (status, text) = answer(request) ?? throw new HttpRequestException("refused");
            return new((HttpStatusCode)status) { RequestMessage = request, Content = new StringContent(text, Encoding.UTF8) };
        }
    }

    private static string Piece(string delta, string finish = "null") =>
        "data: {\"choices\":[{\"delta\":" + delta + ",\"finish_reason\":" + finish + "}]}\n\n";

    // As Unsloth answers: no list of LM Studio's kind, and each model marked loaded or not.
    private static Server Unsloth(bool loaded, string chat = "") => new(request => request.RequestUri!.AbsolutePath switch
    {
        "/v1/models" => (200, """{"data":[{"id":"on-disk","loaded":false},{"id":"in-memory","loaded":""" + (loaded ? "true" : "false") + "}]}"),
        "/v1/chat/completions" => (200, chat),
        "/api/v1/models" => (200, "<!doctype html><title>Unsloth</title>"),
        _ => (404, ""),
    });

    private static readonly AiSettings Settings = new("http://localhost:8888/v1", ApiKey: "sk-unsloth-abc");

    [Fact]
    public async Task Only_a_model_marked_loaded_is_used()
    {
        var server = Unsloth(loaded: true);
        var ai = new AiClient(server);
        Assert.Equal("in-memory", await ai.ResolveModelAsync(Settings, default));
        await Assert.ThrowsAsync<VeyraLabs.Api.LabException>(() => ai.ResolveModelAsync(Settings with { Model = "on-disk" }, default));
        await Assert.ThrowsAsync<VeyraLabs.Api.LabException>(async () =>
        {
            await foreach (var _ in ai.StreamAsync(Settings, "on-disk", [new("user", "hi")], default)) { }
        });
        Assert.DoesNotContain(server.Requests, r => r.Url.EndsWith("/completions"));

        var none = await ServerCheck.RunAsync(new AiClient(Unsloth(loaded: false)), Settings, default);
        Assert.Equal((false, "no-model"), (none.Ok, none.Problem));
    }

    [Fact]
    public async Task Thinking_is_left_out_of_the_answer_and_switched_off_where_asked()
    {
        var server = Unsloth(true, Piece("""{"content":"","reasoning_content":"secret plan"}""") + Piece("""{"content":"Use stat."}""") + "data: [DONE]\n\n");
        var words = "";
        await foreach (var piece in new AiClient(server).StreamAsync(Settings, "in-memory", [new("user", "hi")], default, think: false)) words += piece;
        Assert.Equal("Use stat.", words);
        Assert.Contains("\"enable_thinking\":false", server.Requests[^1].Body);

        var spent = Unsloth(true, Piece("""{"content":"","reasoning_content":"on and on"}""", "\"length\"") + "data: [DONE]\n\n");
        var error = await Assert.ThrowsAsync<VeyraLabs.Api.Ai.ThoughtTooLongException>(async () =>
        {
            await foreach (var _ in new AiClient(spent).StreamAsync(Settings, "in-memory", [new("user", "hi")], default)) { }
        });
        Assert.Contains("thinking", error.Message);
    }

    [Fact]
    public async Task A_failed_test_says_what_is_wrong_without_quoting_the_key()
    {
        static async Task<ServerReport> Check(int? status, string body) =>
            await ServerCheck.RunAsync(new AiClient(new Server(_ => status is { } s ? (s, body) : null)), Settings, default);

        Assert.Equal("unreachable", (await Check(null, "")).Problem);
        Assert.Equal("key", (await Check(401, "Invalid key sk-unsloth-abc")).Problem);
        Assert.Equal("not-ai", (await Check(200, "<html>")).Problem);
        var other = await Check(500, "bad sk-unsloth-abc here");
        Assert.Equal("not-ai", other.Problem);
        Assert.DoesNotContain("sk-unsloth-abc", other.Message);
    }

    // As Basalt and its forks answer: each model carries its state, and there is no other list.
    private static Server Basalt(string state) => new(request => request.RequestUri!.AbsolutePath switch
    {
        "/v1/models" => (200, """{"data":[{"id":"waiting","status":{"value":"unloaded"}},{"id":"qwen4","status":{"value":" """.TrimEnd() + state + "\"}}]}"),
        "/v1/chat/completions" => (200, Piece("""{"content":"Use stat."}""") + "data: [DONE]\n\n"),
        _ => (404, ""),
    });

    [Fact]
    public async Task Basalt_is_asked_only_for_a_model_it_has_loaded()
    {
        var ai = new AiClient(Basalt("loaded"));
        var settings = new AiSettings("http://localhost:8080/v1");
        Assert.Equal("qwen4", await ai.ResolveModelAsync(settings, default));
        var idle = new AiClient(Basalt("unloaded"));
        Assert.Equal(409, (await Assert.ThrowsAsync<LabException>(() => idle.ResolveModelAsync(settings, default))).Status);
    }

    private static readonly AiSettings Online = new("https://api.openai.com/v1", "gpt-test", ApiKey: "sk-online");

    [Fact]
    public async Task An_online_service_gets_only_fields_it_knows()
    {
        var server = new Server(request => (200, Piece("""{"content":"Hi."}""") + "data: [DONE]\n\n"));
        var ai = new AiClient(server);
        var model = await ai.ResolveModelAsync(Online, default);
        await foreach (var _ in ai.StreamAsync(Online, model, [new("user", "Hello")], default, think: false)) { }
        // Nothing is asked about loaded models, and nothing but the question itself is sent.
        var sent = Assert.Single(server.Requests);
        Assert.Equal("https://api.openai.com/v1/chat/completions", sent.Url);
        Assert.Contains("\"max_completion_tokens\":2000", sent.Body);
        foreach (var field in new[] { "max_tokens\"", "temperature", "reasoning_effort", "enable_thinking" }) Assert.DoesNotContain(field, sent.Body);
    }

    [Theory]
    [InlineData("", "sk-online")]
    [InlineData("gpt-test", "")]
    public async Task An_online_service_needs_a_key_and_a_chosen_model(string model, string key)
    {
        var server = new Server(_ => (200, "{}"));
        var settings = Online with { Model = model, ApiKey = key };
        await Assert.ThrowsAsync<LabException>(() => new AiClient(server).ResolveModelAsync(settings, default));
        Assert.Empty(server.Requests);
    }

    [Fact]
    public async Task Looking_for_servers_sends_no_key()
    {
        var server = new Server(request => request.RequestUri!.Port switch
        {
            1234 => (200, """{"data":[{"id":"m"}]}"""),
            8888 => (401, ""),
            _ => null,
        });
        var found = await ServerCheck.FindAsync(new AiClient(server), default);
        Assert.Equal([("LM Studio", false), ("Unsloth", true)], found.Select(f => (f.Name, f.NeedsKey)));
        Assert.All(server.Requests, r => Assert.Null(r.Auth));
    }

    [Fact]
    public void The_key_is_sealed_on_disk_and_a_bare_address_gets_its_path()
    {
        var folder = Directory.CreateTempSubdirectory("veyralabs-key-").FullName;
        var store = new Store(Path.Combine(folder, "test.db"));
        store.SaveAiSettings(Settings);
        Assert.Equal("sk-unsloth-abc", store.AiSettings().ApiKey);
        if (OperatingSystem.IsWindows()) Assert.DoesNotContain("sk-unsloth-abc", KeyVault.Seal(Settings.ApiKey));
        // A key an older version wrote as it was is still read.
        Assert.Equal("sk-old", KeyVault.Open("sk-old"));
        Assert.DoesNotContain("sk-unsloth-abc", Settings.ToString());
        Assert.Equal("http://localhost:8888/v1", new AiSettings("http://localhost:8888/").Validated().Endpoint);
    }

    [Fact]
    public void A_removed_key_is_gone_from_the_files_too()
    {
        var folder = Directory.CreateTempSubdirectory("veyralabs-key-").FullName;
        var store = new Store(Path.Combine(folder, "test.db"));
        bool Holds(string text) => Directory.GetFiles(folder).Any(f => File.ReadAllBytes(f).AsSpan().IndexOf(System.Text.Encoding.UTF8.GetBytes(text)) >= 0);

        // The model's name is written as it is on every system, so it shows what is left of an older save.
        store.SaveAiSettings(Settings with { Model = "left-behind", ApiKey = "sk-removed" });
        Assert.True(Holds("left-behind"));
        store.SaveAiSettings(Settings with { Model = "", ApiKey = "" });
        Assert.False(Holds("left-behind") || Holds("sk-removed"));
    }
}
