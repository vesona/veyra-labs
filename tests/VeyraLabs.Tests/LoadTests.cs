using System.Net;
using System.Text;
using VeyraLabs.Api;
using VeyraLabs.Api.Ai;

namespace VeyraLabs.Tests;

/// <summary>Loading and unloading on servers other than LM Studio, as Unsloth, Basalt and llama.cpp take it.</summary>
public sealed class LoadTests
{
    private const string Marked = """{"data":[{"id":"on-disk","loaded":false},{"id":"in-memory","loaded":true}]}""";

    private sealed class Server(Func<string, (int Status, string Body)?> posted) : HttpMessageHandler
    {
        public List<string> Posts { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            var path = request.RequestUri!.AbsolutePath;
            var (status, body) = (404, "");
            if (request.Method == HttpMethod.Post)
            {
                Posts.Add($"{path} {await request.Content!.ReadAsStringAsync(cancel)}");
                (status, body) = posted(path) ?? (404, "");
            }
            else if (path == "/v1/models") (status, body) = (200, Marked);
            return new((HttpStatusCode)status) { RequestMessage = request, Content = new StringContent(body, Encoding.UTF8) };
        }
    }

    private static readonly AiSettings Settings = new("http://localhost:8888/v1", ApiKey: "sk-unsloth-abc");

    [Fact]
    public async Task A_press_loads_and_unloads_at_the_address_the_three_servers_share()
    {
        var server = new Server(_ => (200, """ {"success":true}"""));
        var ai = new AiClient(server);
        await ai.LoadModelAsync(Settings, "on-disk");
        await ai.UnloadModelAsync(Settings, "in-memory");
        Assert.Equal(["""/models/load {"model":"on-disk"}""", """/models/unload {"model":"in-memory"}"""], server.Posts);
        Assert.True((await ai.ReportedModelsAsync(Settings, default))!.Value.Loads);
    }

    [Fact]
    public async Task An_older_Unsloth_is_asked_under_its_other_address()
    {
        var server = new Server(path => path == "/api/inference/load" ? (200, "{}") : null);
        await new AiClient(server).LoadModelAsync(Settings, "on-disk");
        Assert.Equal("""/api/inference/load {"model_path":"on-disk"}""", server.Posts[^1]);
    }

    [Theory]
    [InlineData(403, """{"detail":"This API key is inference only: it can chat"}""", "full access key")]
    [InlineData(409, """{"detail":"A chat is still generating"}""", "A chat is still generating")]
    [InlineData(200, """   {"_deferred_error":{"status_code":500,"detail":"Out of memory with sk-unsloth-abc"}}""", "Out of memory")]
    public async Task A_refusal_is_said_in_words_without_the_key(int status, string body, string expected)
    {
        var ai = new AiClient(new Server(_ => (status, body)));
        var error = await Assert.ThrowsAnyAsync<LabException>(() => ai.LoadModelAsync(Settings, "on-disk"));
        Assert.Contains(expected, error.Message);
        Assert.DoesNotContain("sk-unsloth-abc", error.Message);
    }

    private sealed class Keyed : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized) { RequestMessage = request, Content = new StringContent("") });
    }

    [Fact]
    public async Task A_server_that_still_needs_a_key_says_so_first()
    {
        var error = await Assert.ThrowsAnyAsync<LabException>(() => new AiClient(new Keyed()).ListModelsAsync(Settings with { ApiKey = "" }, default));
        Assert.Contains("asks for a key", error.Message);
    }
}
