using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using VeyraLabs.Api;
using VeyraLabs.Api.Ai;

namespace VeyraLabs.Tests;

/// <summary>Claude's own API, against a stand-in that answers as its documentation says it does.</summary>
public sealed class ClaudeTests
{
    private static readonly AiSettings Claude = new("https://api.anthropic.com/v1", "claude-opus-5-6", ApiKey: "sk-ant-secret");

    private sealed class Stand(params (int Status, string Body)[] answers) : HttpMessageHandler
    {
        public List<(string Url, JsonNode? Body, Dictionary<string, string> Headers)> Sent { get; } = [];
        public string RetryAfter = "";

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            var body = request.Content is null ? null : JsonNode.Parse(await request.Content.ReadAsStringAsync(cancel));
            Sent.Add((request.RequestUri!.ToString(), body, request.Headers.ToDictionary(h => h.Key.ToLowerInvariant(), h => string.Join(",", h.Value))));
            var (status, text) = answers[Math.Min(Sent.Count, answers.Length) - 1];
            var response = new HttpResponseMessage((HttpStatusCode)status) { RequestMessage = request, Content = new StringContent(text, Encoding.UTF8) };
            if (RetryAfter.Length > 0) response.Headers.Add("retry-after", RetryAfter);
            return response;
        }
    }

    private static string Events(string stop, params string[] words) =>
        "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{}}\n\n"
        + "data: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"thinking_delta\",\"thinking\":\"secret plan\"}}\n\n"
        + string.Concat(words.Select(w => $"data: {{\"type\":\"content_block_delta\",\"delta\":{{\"type\":\"text_delta\",\"text\":\"{w}\"}}}}\n\n"))
        + $"data: {{\"type\":\"message_delta\",\"delta\":{{\"stop_reason\":\"{stop}\"}}}}\n\ndata: {{\"type\":\"message_stop\"}}\n\n";

    private static async Task<string> Ask(Stand stand, ChatMessage[]? messages = null, AiSettings? settings = null)
    {
        var words = new StringBuilder();
        await foreach (var piece in new AiClient(stand).StreamAsync(settings ?? Claude, "claude-opus-5-6",
            messages ?? [new("system", "Teach."), new("user", "hi")], default)) words.Append(piece);
        return words.ToString();
    }

    private static bool Cached(JsonNode? block) => block?["cache_control"]?["type"]?.GetValue<string>() == "ephemeral";

    [Fact]
    public async Task A_question_goes_in_claudes_own_form()
    {
        var stand = new Stand((200, Events("end_turn", "Use ", "stat.")));
        Assert.Equal("Use stat.", await Ask(stand, [new("system", "Teach."), new("assistant", "stray"), new("user", "first"),
            new("assistant", "answer"), new("user", "second")]));

        var (url, body, headers) = Assert.Single(stand.Sent);
        Assert.Equal("https://api.anthropic.com/v1/messages", url);
        Assert.Equal(("sk-ant-secret", "2026-10-21"), (headers["x-api-key"], headers["anthropic-version"]));
        Assert.False(headers.ContainsKey("authorization"));
        Assert.Equal("server-side-fallback-2026-07-01", headers["anthropic-beta"]);
        Assert.Equal("default", body!["fallbacks"]!.GetValue<string>());
        Assert.Equal("medium", body["output_config"]!["effort"]!.GetValue<string>());
        Assert.Equal(16000, body["max_tokens"]!.GetValue<int>());
        foreach (var field in new[] { "temperature", "thinking", "max_completion_tokens" }) Assert.Null(body[field]);
        // The instructions and the turns before the newest question are what may be cached.
        Assert.True(Cached(body["system"]![0]));
        var turns = body["messages"]!.AsArray();
        Assert.Equal(["user", "assistant", "user"], turns.Select(t => t!["role"]!.GetValue<string>()));
        Assert.Equal([false, true, false], turns.Select(t => Cached(t!["content"]![0])));
    }

    [Fact]
    public async Task A_json_job_sends_a_schema_claude_accepts()
    {
        var schema = JsonNode.Parse("""
            {"type":"object","properties":{"score":{"type":"integer","minimum":0,"maximum":4},
             "names":{"type":"array","minItems":3,"maxItems":5,"items":{"type":"string","maxLength":9}}}}
            """)!.AsObject();
        var stand = new Stand((200, """{"content":[{"type":"thinking","thinking":""},{"type":"text","text":"{\"score\":3}"}],"stop_reason":"end_turn"}"""));
        using var json = await new AiClient(stand).CompleteJsonAsync(Claude with { MaxTokens = 400 }, "claude-haiku-4-5",
            [new("system", "Grade."), new("user", "text")], "grade", schema, default);
        Assert.Equal(3, json.RootElement.GetProperty("score").GetInt32());

        var body = Assert.Single(stand.Sent).Body!;
        var sent = body["output_config"]!["format"]!["schema"]!.ToJsonString();
        Assert.Contains("\"additionalProperties\":false", sent);
        foreach (var limit in new[] { "minimum", "maximum", "minItems", "maxItems" }) Assert.DoesNotContain(limit, sent);
        // An older model takes neither effort nor a hand-over, and a single question is not worth caching.
        Assert.Null(body["output_config"]!["effort"]);
        Assert.Null(body["fallbacks"]);
        Assert.False(Cached(body["system"]![0]));
        Assert.Equal(4000, body["max_tokens"]!.GetValue<int>());
        // The caller's own schema is left as it was.
        Assert.Contains("maximum", schema.ToJsonString());
    }

    [Theory]
    [InlineData(401, "authentication_error", "did not accept the key")]
    [InlineData(402, "billing_error", "billing problem")]
    [InlineData(429, "rate_limit_error", "Wait 30 seconds")]
    [InlineData(529, "overloaded_error", "busy")]
    [InlineData(400, "invalid_request_error", "credit balance is too low")]
    [InlineData(404, "not_found_error", "Choose another")]
    public async Task A_refusal_is_said_in_plain_words_without_the_key(int status, string type, string expected)
    {
        var said = status == 400 ? "Your credit balance is too low." : "no sk-ant-secret";
        var stand = new Stand((status, $"{{\"type\":\"error\",\"error\":{{\"type\":\"{type}\",\"message\":\"{said}\"}}}}"))
        { RetryAfter = status == 429 ? "30" : "" };
        var error = await Assert.ThrowsAsync<AiServerException>(() => Ask(stand));
        Assert.Contains(expected, error.Message);
        Assert.DoesNotContain("sk-ant-secret", error.Message);
        Assert.Equal(status, error.Answered);
    }

    [Theory]
    [InlineData("refusal", "declined")]
    [InlineData("max_tokens", "thinking")]
    public async Task An_answer_that_never_came_says_why(string stop, string expected) =>
        Assert.Contains(expected, (await Assert.ThrowsAnyAsync<LabException>(() => Ask(new Stand((200, Events(stop)))))).Message);

    [Fact]
    public async Task A_broken_stream_is_not_passed_off_as_whole()
    {
        var whole = Events("end_turn", "Half");
        var cut = new Stand((200, whole[..whole.IndexOf("data: {\"type\":\"message_delta", StringComparison.Ordinal)]));
        Assert.Contains("cut off", (await Assert.ThrowsAsync<LabException>(() => Ask(cut))).Message);
        var busy = new Stand((200, "data: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\",\"message\":\"Overloaded\"}}\n\n"));
        Assert.Contains("busy", (await Assert.ThrowsAsync<AiServerException>(() => Ask(busy))).Message);
    }

    [Fact]
    public async Task Testing_the_connection_lists_models_with_claudes_headers()
    {
        var stand = new Stand((200, """{"data":[{"id":"claude-opus-5-6"},{"id":"claude-sonnet-5-6"}]}"""));
        var report = await ServerCheck.RunAsync(new AiClient(stand), Claude, default);
        Assert.Equal((true, "Connected to Anthropic."), (report.Ok, report.Message));
        Assert.All(stand.Sent, r => Assert.Equal(("https://api.anthropic.com/v1/models?limit=100", "sk-ant-secret"), (r.Url, r.Headers["x-api-key"])));
    }
}
