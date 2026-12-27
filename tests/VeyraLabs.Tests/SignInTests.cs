using System.Net;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using Microsoft.AspNetCore.Hosting;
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
        (await http.PostAsJsonAsync("/api/signin", new SignInRequest(code))).EnsureSuccessStatusCode();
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
