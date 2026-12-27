using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api;

public sealed record SignInState(bool SignedIn, string CodeFile);
public sealed record SignInRequest(string? Code);

[JsonSerializable(typeof(SignInState))]
[JsonSerializable(typeof(SignInRequest))]
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
public sealed partial class SignInJson : JsonSerializerContext;

/// <summary>
/// Other accounts on this computer can reach the app's address, so a browser first shows that it belongs to whoever
/// runs the app. Opening the app does that by itself, with a ticket that works once. Otherwise the code is pasted from a
/// file only that account can read. Either way the browser keeps a cookie, and is not asked again.
/// </summary>
public sealed class SignIn(string dataDirectory)
{
    private readonly ScriptKey _code = new(Path.Combine(dataDirectory, "sign-in-code.txt"));
    private readonly Lock _gate = new();
    private (string Ticket, DateTimeOffset Until)? _ticket;

    /// <summary>Makes the file, so it is there when a page says where to find it.</summary>
    public void Ready() => _code.Read();

    // Cookies are shared by every port of a host, so each port has its own name.
    private static string Cookie(HttpContext context) => $"veyralabs-{context.Request.Host.Port ?? 80}";

    public bool Allows(HttpContext context) => _code.Matches(context.Request.Cookies[Cookie(context)]);

    /// <summary>The address to open in a browser. The ticket in it lasts two minutes and works once.</summary>
    public string Open(string address)
    {
        var ticket = RandomNumberGenerator.GetHexString(32, lowercase: true);
        lock (_gate) _ticket = (ticket, DateTimeOffset.UtcNow.AddMinutes(2));
        return $"{address.TrimEnd('/')}/api/signin?ticket={ticket}";
    }

    private bool Redeem(string ticket)
    {
        lock (_gate)
        {
            if (_ticket is not { } open || open.Ticket != ticket || open.Until < DateTimeOffset.UtcNow) return false;
            _ticket = null;
            return true;
        }
    }

    private void Remember(HttpContext context) => context.Response.Cookies.Append(Cookie(context), _code.Read(), new CookieOptions
    {
        HttpOnly = true, SameSite = SameSiteMode.Strict, Path = "/", MaxAge = TimeSpan.FromDays(365),
    });

    /// <summary>Lets a second start of the app check that what answers on the port can read the code too.</summary>
    public string Proof(string nonce) => Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(_code.Read()), Encoding.UTF8.GetBytes(nonce)));

    public void Map(WebApplication app)
    {
        app.MapGet("/api/signin", (HttpContext context, string? ticket) =>
        {
            if (ticket is null) return Results.Json(new SignInState(Allows(context), _code.Path), SignInJson.Default.SignInState);
            if (Redeem(ticket)) Remember(context);
            return Results.Redirect("/");
        });
        app.MapPost("/api/signin", (HttpContext context, SignInRequest request) =>
        {
            if (!_code.Matches(request.Code)) return Results.Json(new ApiError($"That is not the code. It is in {_code.Path}"), Program.AppJson.Default.ApiError, statusCode: 403);
            Remember(context);
            return Results.NoContent();
        });
    }
}
