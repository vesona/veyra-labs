using System.Net;
using System.Text;
using VeyraLabs.Api;
using VeyraLabs.Api.Ai;

namespace VeyraLabs.Tests;

/// <summary>Connecting by itself: it uses what is loaded or was chosen, asks where it would have to guess, and never loads.</summary>
public sealed class ConnectTests
{
    private sealed class Models(string list) : HttpMessageHandler
    {
        public List<string> Asked { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            lock (Asked) Asked.Add($"{request.Method} {request.RequestUri!.AbsolutePath}");
            var found = request.RequestUri!.AbsolutePath == "/v1/models";
            return Task.FromResult(new HttpResponseMessage(found ? HttpStatusCode.OK : HttpStatusCode.NotFound)
                { RequestMessage = request, Content = new StringContent(found ? list : "", Encoding.UTF8) });
        }
    }

    private static readonly AiSettings Local = new("http://localhost:8080/v1");

    private static async Task<(ServerReport Report, Models Server)> Connect(string list, AiSettings settings)
    {
        var server = new Models(list);
        var report = await ServerCheck.ConnectAsync(new AiClient(server), settings, default);
        // Nothing but questions about the models: no load, and no message that could make a server load one.
        Assert.All(server.Asked, a => Assert.StartsWith("GET ", a));
        return (report, server);
    }

    [Fact]
    public async Task The_loaded_model_is_used_and_an_unloaded_one_never()
    {
        var marked = """{"data":[{"id":"waiting","loaded":false},{"id":"qwen4","loaded":true}]}""";
        var (report, _) = await Connect(marked, Local);
        Assert.Equal((true, "Connected. Using qwen4."), (report.Ok, report.Message));

        var (idle, _) = await Connect(marked.Replace("true", "false"), Local);
        Assert.Equal("no-model", idle.Problem);

        // A choice made by hand wins, and says so when that model is not loaded.
        var (chosen, _) = await Connect(marked, Local with { Model = "waiting" });
        Assert.Equal("no-model", chosen.Problem);
        Assert.Contains("waiting is not loaded", chosen.Message);
    }

    [Fact]
    public async Task A_server_that_does_not_say_what_is_loaded_is_not_guessed_at()
    {
        var two = """{"data":[{"id":"first"},{"id":"second"}]}""";
        var (report, _) = await Connect(two, Local);
        Assert.Equal("choose", report.Problem);
        var server = new Models(two);
        await Assert.ThrowsAsync<LabException>(() => new AiClient(server).ResolveModelAsync(Local, default));
        Assert.Equal("second", await new AiClient(server).ResolveModelAsync(Local with { Model = "second" }, default));

        var (only, _) = await Connect("""{"data":[{"id":"only"}]}""", Local);
        Assert.Equal((true, "Connected. Using only."), (only.Ok, only.Message));
    }

    [Fact]
    public async Task An_online_service_connects_only_with_a_model_chosen_before()
    {
        var online = new AiSettings("https://api.openai.com/v1", ApiKey: "sk-test");
        var list = """{"data":[{"id":"gpt-test"}]}""";
        Assert.Equal("choose", (await Connect(list, online)).Report.Problem);
        Assert.True((await Connect(list, online with { Model = "gpt-test" })).Report.Ok);

        var (keyless, server) = await Connect(list, online with { ApiKey = "" });
        Assert.Equal("key", keyless.Problem);
        Assert.Empty(server.Asked);
    }
}
