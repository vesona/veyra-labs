using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using VeyraLabs.Api;
using Xunit;

namespace VeyraLabs.Tests;

public class SecondCopyTests
{
    private static int PortOf(TcpListener listener) => ((IPEndPoint)listener.LocalEndpoint).Port;

    private static async Task<(bool Stops, string Said, string? Opened)> Try(int port)
    {
        var said = new StringBuilder();
        string? opened = null;
        var stops = await SecondCopy.StopsHereAsync($"http://127.0.0.1:{port}", line => said.AppendLine(line), url => opened = url);
        return (stops, said.ToString(), opened);
    }

    /// <summary>Answers one request with this body.</summary>
    private static async Task Answer(TcpListener listener, string body)
    {
        using var client = await listener.AcceptTcpClientAsync();
        var stream = client.GetStream();
        _ = await stream.ReadAsync(new byte[4096]);
        await stream.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 200 OK\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n{body}"));
    }

    [Fact]
    public async Task The_running_copy_is_asked_where_nothing_goes_to_the_internet()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var asked = Task.Run(async () =>
        {
            using var client = await listener.AcceptTcpClientAsync();
            var stream = client.GetStream();
            var request = new byte[4096];
            var read = await stream.ReadAsync(request);
            const string body = """{"current":"0.5.0"}""";
            await stream.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 200 OK\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n{body}"));
            return Encoding.ASCII.GetString(request, 0, read);
        });
        await Try(PortOf(listener));
        Assert.StartsWith("GET /api/running ", await asked);
    }

    [Fact]
    public async Task A_free_port_starts_as_usual()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = PortOf(listener);
        listener.Stop();
        Assert.False((await Try(port)).Stops);
    }

    [Fact]
    public async Task A_program_that_cannot_show_it_is_yours_is_not_opened()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var answering = Answer(listener, """{"current":"0.6.2"}""");
        string? opened = null;
        var stops = await SecondCopy.StopsHereAsync($"http://127.0.0.1:{PortOf(listener)}", _ => { }, url => opened = url, (nonce, port) => "expected");
        await answering;
        Assert.True(stops);
        Assert.Null(opened);
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(1, false)]
    public async Task A_running_copy_is_opened_only_when_its_proof_is_for_this_port(int away, bool opened)
    {
        var signIn = new SignIn(Directory.CreateTempSubdirectory("veyralabs-proof-").FullName);
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        await using var app = builder.Build();
        // One port away, it passes on what the real app answers there.
        app.MapGet("/api/running", (HttpContext context) =>
        {
            context.Response.Headers[SecondCopy.ProofHeader] = signIn.Proof(context.Request.Headers["X-Nonce"].ToString(), context.Connection.LocalPort + away);
            context.Response.Headers["X-Proof"] = signIn.OldProof(context.Request.Headers["X-Nonce"].ToString());
            return Results.Text("""{"current":"1.0.0"}""", "application/json");
        });
        await app.StartAsync();

        var open = new List<string>();
        Assert.True(await SecondCopy.StopsHereAsync(app.Urls.Single(), _ => { }, open.Add, signIn.Proof));
        Assert.Equal(opened, open.Count == 1);
        // The old proof signs any question, and must not be a way to get the new one.
        foreach (var asked in new[] { "5180:x", "for port 5180:x", " for port 5180:x" })
            Assert.NotEqual(signIn.Proof("x", 5180), signIn.OldProof(asked));
    }

    [Theory]
    [InlineData("""{"current":"0.4.0"}""", "Veyra Labs 0.4.0 is already running", true)]
    [InlineData("<p>another program", "Another program is using port", false)]
    public async Task A_taken_port_is_explained_and_only_Veyra_Labs_is_opened(string body, string expected, bool opens)
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var answering = Answer(listener, body);
        var (stops, said, opened) = await Try(PortOf(listener));
        await answering;
        Assert.True(stops);
        Assert.Contains(expected, said);
        Assert.Equal(opens, opened is not null);
    }
}
