using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api;
using VeyraLabs.Api.Ai;

namespace VeyraLabs.Tests;

/// <summary>Token numbers, how hard Claude thinks, and how much of a long chat goes along.</summary>
public sealed class TokenTests
{
    private static readonly AiSettings Claude = new("https://api.anthropic.com/v1", "claude-opus-5-6", ApiKey: "sk-ant-secret");
    private static readonly AiSettings Local = new("http://localhost:1234/v1", "m");

    private sealed class Stand(params (int Status, string Body)[] answers) : HttpMessageHandler
    {
        public List<JsonNode> Sent { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            // What a server can do is asked for without a body, and this one says nothing about it.
            if (request.Content is null) return new(HttpStatusCode.NotFound);
            Sent.Add(JsonNode.Parse(await request.Content.ReadAsStringAsync(cancel))!);
            var (status, text) = answers[Math.Min(Sent.Count, answers.Length) - 1];
            return new((HttpStatusCode)status) { RequestMessage = request, Content = new StringContent(text, Encoding.UTF8) };
        }
    }

    private static async Task<TokenUsage?> Stream(AiClient ai, AiSettings settings, bool think = true)
    {
        TokenUsage? used = null;
        await foreach (var _ in ai.StreamAsync(settings, settings.Model, [new("user", "hi")], default, think, u => used = u)) { }
        return used;
    }

    private const string Words = "data: {\"choices\":[{\"delta\":{\"content\":\"hello\"}}]}\n\n";

    [Fact]
    public async Task Claude_numbers_add_the_cache_to_what_was_sent()
    {
        var stand = new Stand((200, """
            data: {"type":"message_start","message":{"usage":{"input_tokens":20,"cache_creation_input_tokens":300,"cache_read_input_tokens":1000,"output_tokens":1}}}
            data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"hi"}}
            data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":55}}
            data: {"type":"message_stop"}
            """));
        var ai = new AiClient(stand);
        Assert.Equal(new TokenUsage(true, 1320, 1000, 55), await Stream(ai, Claude));
        Assert.Equal(new TokenTotal(1, 0, 1320, 1000, 55), ai.Total);
    }

    [Fact]
    public async Task A_local_server_is_asked_for_its_numbers()
    {
        var stand = new Stand((200, Words + """
            data: {"choices":[],"usage":{"prompt_tokens":900,"completion_tokens":40,"prompt_tokens_details":{"cached_tokens":600}}}
            data: [DONE]
            """));
        Assert.Equal(new TokenUsage(true, 900, 600, 40), await Stream(new AiClient(stand), Local));
        Assert.True(Assert.Single(stand.Sent)["stream_options"]!["include_usage"]!.GetValue<bool>());
    }

    [Fact]
    public async Task A_server_that_refuses_the_request_for_numbers_still_answers_and_says_nothing_about_them()
    {
        var stand = new Stand((400, """{"error":"unknown field stream_options"}"""), (200, Words + "data: [DONE]\n\n"));
        var ai = new AiClient(stand);
        Assert.Equal(new TokenUsage(false, 0, 0, 0), await Stream(ai, Local));
        Assert.Null(stand.Sent[1]["stream_options"]);
        Assert.Equal(new TokenTotal(1, 1, 0, 0, 0), ai.Total);
    }

    [Theory]
    [InlineData("default", true, 2000, "medium")]
    [InlineData("default", false, 2000, "low")]
    [InlineData("high", true, 2000, "high")]
    [InlineData("high", false, 2000, "low")]
    [InlineData("low", true, 2000, "low")]
    [InlineData("high", true, 400, "low")]
    [InlineData("off", true, 2000, "medium")]
    public async Task Claude_thinks_as_hard_as_the_learner_chose(string chosen, bool think, int longest, string sent)
    {
        var stand = new Stand((200, "data: {\"type\":\"message_stop\"}\n\n"));
        await Stream(new AiClient(stand), Claude with { Thinking = chosen, MaxTokens = longest }, think);
        Assert.Equal(sent, Assert.Single(stand.Sent)["output_config"]!["effort"]!.GetValue<string>());
    }

    [Theory]
    [InlineData(6, 8, 0)]
    [InlineData(8, 8, 0)]
    [InlineData(10, 8, 4)]
    [InlineData(12, 8, 4)]
    [InlineData(14, 8, 8)]
    [InlineData(16, 10, 8)]
    [InlineData(6, 4, 2)]
    public void A_long_chat_keeps_the_same_start_for_a_while_and_never_sends_more_than_before(int length, int most, int from)
    {
        var kept = Helper.Recent(Enumerable.Range(0, length).ToArray(), most).ToArray();
        Assert.Equal(from, kept[0]);
        Assert.True(kept.Length <= most);
        Assert.Equal(length - 1, kept[^1]);
    }

    [Fact]
    public async Task The_page_gets_the_numbers_of_its_own_answer_and_the_total()
    {
        var stand = new Stand((200, Words + "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":70,\"completion_tokens\":5}}\n\ndata: [DONE]\n\n"));
        var model = new Lists("""{"data":[{"id":"m"}]}""", stand);
        using var app = new AppFactory();
        var http = app.WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<HttpMessageHandler>(model)))
            .CreateClient(new() { BaseAddress = new Uri("http://localhost") });

        var answer = await http.PostAsJsonAsync("/api/helper/chat", new { mode = "ask", question = "What is a unit file?", turn = "one" });
        Assert.Equal("hello", await answer.Content.ReadAsStringAsync());

        var mine = JsonNode.Parse(await http.GetStringAsync("/api/ai/usage?turn=one"))!;
        Assert.Equal(70, mine["turn"]!["sent"]!.GetValue<int>());
        Assert.Equal(1, mine["total"]!["requests"]!.GetValue<int>());
        Assert.Null(JsonNode.Parse(await http.GetStringAsync("/api/ai/usage?turn=another"))!["turn"]);

        // The choice is a setting like the others, and saving the server's own form keeps it.
        var changed = await http.PostAsJsonAsync("/api/settings/apply", new { changes = new { aiThinking = "high" } });
        Assert.True(changed.IsSuccessStatusCode, await changed.Content.ReadAsStringAsync());
        await http.PutAsJsonAsync("/api/ai/settings", new { endpoint = "http://localhost:1234/v1", model = "m", temperature = 0.2, maxTokens = 2000, timeoutSeconds = 30 });
        Assert.Equal("high", JsonNode.Parse(await http.GetStringAsync("/api/ai/settings"))!["thinking"]!.GetValue<string>());
    }

    [Theory]
    [InlineData("off", """{"models":[{"key":"m","type":"llm","capabilities":{"reasoning":{"allowed_options":["off","on"]}}}]}""", "none")]
    [InlineData("high", """{"models":[{"key":"m","type":"llm","capabilities":{"reasoning":{"allowed_options":["off","low","medium","high"]}}}]}""", "high")]
    [InlineData("high", """{"models":[{"key":"m","type":"llm","capabilities":{"reasoning":{"allowed_options":["off","on"]}}}]}""", null)]
    [InlineData("low", """{"data":[{"id":"m","reasoning":{"supported_efforts":["xhigh","high","low","none"],"default_effort":"high"}}]}""", "low")]
    [InlineData("medium", """{"data":[{"id":"m","reasoning":{"supported_efforts":["xhigh","high","low","none"]}}]}""", null)]
    [InlineData("off", """{"data":[{"id":"m","reasoning":{"supported_efforts":["xhigh","high","low","none"]}}]}""", "none")]
    [InlineData("off", """{"data":[{"id":"m"}]}""", null)]
    [InlineData("default", """{"data":[{"id":"m","reasoning":{"supported_efforts":["high","low","none"]}}]}""", null)]
    public async Task A_local_model_is_asked_only_for_what_it_offers(string chosen, string models, string? sent)
    {
        var stand = new Stand((200, Words + "data: [DONE]\n\n"));
        await Stream(new AiClient(new Lists(models, stand)), Local with { Thinking = chosen });
        Assert.Equal(sent, Assert.Single(stand.Sent)["reasoning_effort"]?.GetValue<string>());
    }

    [Theory]
    [InlineData("https://api.openai.com/v1", "gpt-5.5", "low,medium,high")]
    [InlineData("https://api.openai.com/v1", "gpt-4.1", "")]
    [InlineData("https://generativelanguage.googleapis.com/v1beta/openai", "models/gemini-2.5-flash", "off,low,medium,high")]
    [InlineData("https://generativelanguage.googleapis.com/v1beta/openai", "gemini-4-carbon", "low,medium,high")]
    [InlineData("https://api.anthropic.com/v1", "claude-opus-5-6", "low,medium,high")]
    [InlineData("https://api.anthropic.com/v1", "claude-haiku-4-5", "")]
    public async Task An_online_model_offers_what_its_service_documents(string at, string model, string choices)
    {
        var can = await new AiClient(new Stand((200, ""))).CapabilitiesAsync(new(at, model), model, default);
        Assert.Equal(choices, string.Join(',', can.Choices!));
    }

    [Fact]
    public async Task A_model_that_refuses_the_choice_still_answers()
    {
        var stand = new Stand((400, "{}"), (200, Words + "data: [DONE]\n\n"));
        var cloud = new AiSettings("https://api.openai.com/v1", "gpt-5.5", ApiKey: "k", Thinking: "high");
        await Stream(new AiClient(stand), cloud);
        Assert.Equal("high", stand.Sent[0]["reasoning_effort"]!.GetValue<string>());
        Assert.Null(stand.Sent[1]["reasoning_effort"]);
    }

    [Fact]
    public void A_small_model_is_sent_less_of_a_chat()
    {
        var chat = Enumerable.Range(0, 12).Select(i => new string('x', 100)).ToArray();
        Assert.Equal(8, Helper.Recent(chat, 8, m => m.Length).Count());
        Assert.Equal(4, Helper.Recent(chat, 8, m => m.Length, 500).Count());
        Assert.Empty(Helper.Recent(chat, 8, m => m.Length, 0));
    }

    [Fact]
    public async Task Clearing_a_chat_takes_its_words_out_of_the_problem()
    {
        var model = new Lists("""{"data":[{"id":"m"}]}""", new Stand((200, Words + "data: [DONE]\n\n")));
        using var app = new AppFactory();
        var http = app.WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<HttpMessageHandler>(model)))
            .CreateClient(new() { BaseAddress = new Uri("http://localhost") });
        var attempt = JsonNode.Parse(await (await http.PostAsJsonAsync("/api/attempts", new { exerciseId = "inventory-offline", seed = 1 })).Content.ReadAsStringAsync())!;
        var id = attempt["id"]!.GetValue<string>();

        var history = Enumerable.Range(1, 12).Select(i => new { role = i % 2 == 1 ? "user" : "assistant", content = $"turn {i}" });
        var answer = await http.PostAsJsonAsync("/api/helper/chat", new { mode = "ask", question = "zebra question", attemptId = id, history });
        Assert.Equal("4", answer.Headers.GetValues("X-Partner-Left-Out").Single());
        await answer.Content.ReadAsStringAsync();
        Assert.Contains("zebra question", await http.GetStringAsync($"/api/attempts/{id}"));

        Assert.Equal(System.Net.HttpStatusCode.NoContent, (await http.PostAsJsonAsync("/api/helper/forget", new { attemptId = id })).StatusCode);
        var after = await http.GetStringAsync($"/api/attempts/{id}");
        Assert.DoesNotContain("zebra question", after);
        Assert.Contains("Asked the lab partner", after);
    }

    // A server with this model list, and no other way of describing its models.
    private sealed class Lists(string models, HttpMessageHandler next) : DelegatingHandler(next)
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            var path = request.RequestUri!.AbsolutePath;
            var studio = models.StartsWith("{\"models\"", StringComparison.Ordinal);
            if (request.Method != HttpMethod.Get) return base.SendAsync(request, cancel);
            return Task.FromResult(path == (studio ? "/api/v1/models" : "/v1/models")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(models) }
                : new HttpResponseMessage(HttpStatusCode.NotFound));
        }
    }
}
