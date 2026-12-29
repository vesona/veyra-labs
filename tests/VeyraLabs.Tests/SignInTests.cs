using System.Net;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api;

namespace VeyraLabs.Tests;

internal static class NoSignInByDefault
{
    // The other tests call the app as its own page would after signing in. SignInTests turns it back on.
    // Some of them also start the app again on the same data, as a restart would, while the first is still up.
    [ModuleInitializer]
    internal static void Set()
    {
        Environment.SetEnvironmentVariable("SignIn", "false");
        Environment.SetEnvironmentVariable("OneCopy", "false");
    }
}

public sealed class TicketTests
{
    [Fact]
    public async Task A_ticket_written_by_a_second_start_signs_a_browser_in_once_and_a_proof_is_not_a_ticket()
    {
        using var app = new AppFactory();
        var on = app.WithWebHostBuilder(b => b.UseSetting("SignIn", "true"));
        var http = on.CreateClient(new() { BaseAddress = new Uri("http://localhost"), AllowAutoRedirect = false, HandleCookies = false });
        var second = new SignIn(app.Data);
        var address = new Uri(second.Open("http://localhost")).PathAndQuery;

        Assert.True((await http.GetAsync(address)).Headers.Contains("Set-Cookie"));
        Assert.False((await http.GetAsync(address)).Headers.Contains("Set-Cookie"));

        var forged = $"{DateTimeOffset.UtcNow.AddMinutes(2).ToUnixTimeSeconds()}.1";
        Assert.False((await http.GetAsync($"/api/signin?ticket={forged}.{second.OldProof("ticket:" + forged)}")).Headers.Contains("Set-Cookie"));
    }
}

public sealed class CallerAccountTests
{
    // As Linux lists them: the app listening and holding its end (user 1000), a browser of user 1000 over IPv4 and IPv6,
    // user 1001 over IPv4, from 127.0.0.2 and over an IPv6 socket to an IPv4 address, and a closed connection of user 1001.
    private static readonly string[] Connections =
    [
        "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode",
        "   0: 0100007F:143C 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 101 1 0000000000000000 100 0 0 10 0",
        "   1: 0100007F:143C 0100007F:C351 01 00000000:00000000 00:00000000 00000000  1000        0 102 1 0000000000000000 20 4 30 10 -1",
        "   2: 0100007F:C350 0100007F:143C 01 00000000:00000000 00:00000000 00000000  1000        0 103 1 0000000000000000 20 4 30 10 -1",
        "   3: 0100007F:C351 0100007F:143C 01 00000000:00000000 00:00000000 00000000  1001        0 104 1 0000000000000000 20 4 30 10 -1",
        "   4: 0200007F:C350 0100007F:143C 01 00000000:00000000 00:00000000 00000000  1001        0 105 1 0000000000000000 20 4 30 10 -1",
        "   5: 0100007F:C352 0100007F:143C 06 00000000:00000000 03:00000A2B 00000000     0        0 0 3 0000000000000000",
        "   0: 00000000000000000000000001000000:C353 00000000000000000000000001000000:143C 01 00000000:00000000 00:00000000 00000000  1000        0 106 1 0000000000000000 20 4 30 10 -1",
        "   1: 0000000000000000FFFF00000100007F:C354 0000000000000000FFFF00000100007F:143C 01 00000000:00000000 00:00000000 00000000  1001        0 107 1 0000000000000000 20 4 30 10 -1",
    ];

    [Theory]
    [InlineData("127.0.0.1", 50000, "1000")]
    [InlineData("127.0.0.1", 50001, "1001")]
    [InlineData("127.0.0.2", 50000, "1001")]
    [InlineData("::1", 50003, "1000")]
    [InlineData("127.0.0.1", 50004, "1001")]
    // A closed connection is listed under root, and must not pass for it. The last one is not listed at all.
    [InlineData("127.0.0.1", 50002, null)]
    [InlineData("127.0.0.1", 50009, null)]
    public void Linux_says_which_account_is_calling(string address, int port, string? user)
    {
        var caller = IPAddress.Parse(address);
        var app = caller.Equals(IPAddress.IPv6Loopback) ? caller : IPAddress.Loopback;
        Assert.Equal(user, CallerAccount.Owner(Connections, new(caller, port), new(app, 5180)));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task This_accounts_own_connection_is_recognized_and_a_cookie_of_another_account_is_not_taken(bool plainIPv4)
    {
        var folder = Directory.CreateTempSubdirectory("veyralabs-account-").FullName;
        var signIn = new SignIn(folder);
        signIn.Ready();
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        await using var app = builder.Build();
        app.MapGet("/who", (HttpContext context) => CallerAccount.Of(context) == CallerAccount.Mine ? "mine" : "another");
        app.MapGet("/in", (HttpContext context) => signIn.Allows(context) ? "in" : "out");
        // Stands in for a caller of another account, which a test cannot be.
        app.MapGet("/other", (HttpContext context) =>
        {
            context.Features.Get<Microsoft.AspNetCore.Connections.Features.IConnectionItemsFeature>()!.Items[typeof(CallerAccount)] = "1001";
            return signIn.Allows(context) ? "in" : "out";
        });
        signIn.Map(app);
        await app.StartAsync();
        var address = app.Urls.Single();

        // A program's usual socket reaches an IPv4 address in the longer IPv6 form. A browser's does not.
        using var handler = new SocketsHttpHandler();
        if (plainIPv4) handler.ConnectCallback = async (to, cancel) =>
        {
            var socket = new System.Net.Sockets.Socket(System.Net.Sockets.AddressFamily.InterNetwork, System.Net.Sockets.SocketType.Stream, System.Net.Sockets.ProtocolType.Tcp);
            await socket.ConnectAsync(to.DnsEndPoint, cancel);
            return new System.Net.Sockets.NetworkStream(socket, ownsSocket: true);
        };
        using var http = new HttpClient(handler) { BaseAddress = new Uri(address) };
        Assert.Equal("mine", await http.GetStringAsync("/who"));
        Assert.Equal("out", await http.GetStringAsync("/in"));
        (await http.PostAsJsonAsync("/api/signin", new SignInRequest(File.ReadAllText(Path.Combine(folder, "sign-in-code.txt"))))).EnsureSuccessStatusCode();
        Assert.Equal("in", await http.GetStringAsync("/in"));
        Assert.Equal("out", await http.GetStringAsync("/other"));
    }

    [Fact]
    public void The_account_the_app_acts_as_is_read_from_its_status() =>
        Assert.Equal("1000", CallerAccount.Me(["Name:\tVeyraLabs.Api", "Uid:\t0\t1000\t0\t1000", "Gid:\t1000\t1000\t1000\t1000"]));
}

public sealed class OneCopyTests
{
    [Fact]
    public void A_second_copy_on_the_same_data_does_not_start()
    {
        using var app = new AppFactory();
        var first = app.WithWebHostBuilder(b => b.UseSetting("OneCopy", "true"));
        first.CreateClient().Dispose();
        using var second = app.WithWebHostBuilder(b => b.UseSetting("OneCopy", "true"));
        Assert.ThrowsAny<InvalidOperationException>(() => second.CreateClient());
    }
}

public sealed class SignInTests : IDisposable
{
    private readonly AppFactory _app = new();

    public void Dispose() => _app.Dispose();

    [Fact]
    public async Task The_app_answers_only_a_browser_that_has_the_code()
    {
        var app = _app.WithWebHostBuilder(b => b.UseSetting("SignIn", "true"));
        var http = app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });

        Assert.Equal(HttpStatusCode.Unauthorized, (await http.GetAsync("/api/dashboard")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await http.PostAsync("/hubs/terminal/negotiate?negotiateVersion=1", null)).StatusCode);
        Assert.False((await http.GetFromJsonAsync<SignInState>("/api/signin"))!.SignedIn);
        Assert.Equal(HttpStatusCode.Forbidden, (await http.PostAsJsonAsync("/api/signin", new SignInRequest("wrong"))).StatusCode);

        var code = File.ReadAllText(Path.Combine(_app.Data, "sign-in-code.txt")).Trim();
        var signedIn = await http.PostAsJsonAsync("/api/signin", new SignInRequest(code));
        signedIn.EnsureSuccessStatusCode();
        Assert.DoesNotContain(code, Assert.Single(signedIn.Headers.GetValues("Set-Cookie")), StringComparison.Ordinal);
        (await http.GetAsync("/api/dashboard")).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task A_ticket_signs_one_browser_in_once()
    {
        var app = _app.WithWebHostBuilder(b => b.UseSetting("SignIn", "true"));
        var options = new WebApplicationFactoryClientOptions { BaseAddress = new Uri("http://localhost"), AllowAutoRedirect = false };
        var (first, second) = (app.CreateClient(options), app.CreateClient(options));
        var address = app.Services.GetRequiredService<SignIn>().Open("http://localhost");

        await first.GetAsync(address);
        await second.GetAsync(address);

        (await first.GetAsync("/api/dashboard")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Unauthorized, (await second.GetAsync("/api/dashboard")).StatusCode);
    }
}
