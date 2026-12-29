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
    /// <summary>Tickets already used, with the time each runs out. After that it is refused anyway, so it is forgotten.</summary>
    private readonly Dictionary<string, long> _used = [];

    /// <summary>Makes the file, so it is there when a page says where to find it.</summary>
    public void Ready() => _code.Read();

    // Cookies are shared by every port of a host, so each port has its own name.
    private static string Cookie(HttpContext context) => $"veyralabs-{context.Request.Host.Port ?? 80}";

    public bool Allows(HttpContext context) => context.Request.Cookies[Cookie(context)] is { } kept
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(kept), Encoding.UTF8.GetBytes(CookieValue(context)));

    // Made from the code, so the browser never holds the code itself, which also signs tickets. It belongs to the account
    // that signed in: a browser gives it to anything on localhost, and another account must not be able to use it.
    private string CookieValue(HttpContext context) => Sign("cookie:1" + CallerAccount.Of(context));

    /// <summary>
    /// The address to open in a browser. The ticket in it lasts two minutes and works once. It is signed with the code,
    /// so a second start of the app can write one that the running copy accepts.
    /// </summary>
    public string Open(string address)
    {
        var payload = $"{DateTimeOffset.UtcNow.AddMinutes(2).ToUnixTimeSeconds()}.{RandomNumberGenerator.GetHexString(32, lowercase: true)}";
        return $"{address.TrimEnd('/')}/api/signin?ticket={payload}.{Sign("ticket:" + payload)}";
    }

    private bool Redeem(string ticket)
    {
        var at = ticket.LastIndexOf('.');
        if (at < 0) return false;
        var payload = ticket[..at];
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(ticket[(at + 1)..]), Encoding.UTF8.GetBytes(Sign("ticket:" + payload)))
            || !long.TryParse(payload.Split('.')[0], out var until) || until < DateTimeOffset.UtcNow.ToUnixTimeSeconds())
            return false;
        lock (_used)
        {
            foreach (var old in _used.Where(u => u.Value < DateTimeOffset.UtcNow.ToUnixTimeSeconds()).ToArray()) _used.Remove(old.Key);
            return _used.TryAdd(payload, until);
        }
    }

    private string Sign(string text) => Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(_code.Read()), Encoding.UTF8.GetBytes(text)));

    private void Remember(HttpContext context) => context.Response.Cookies.Append(Cookie(context), CookieValue(context), new CookieOptions
    {
        HttpOnly = true, SameSite = SameSiteMode.Strict, Path = "/", MaxAge = TimeSpan.FromDays(365),
    });

    /// <summary>Lets a second start of the app check that what answers on the port can read the code too.</summary>
    // Anyone may ask for this, so what it signs must never pass for a ticket.
    // The port is part of it, or a program on the usual port could fetch the answer from the real app on another one.
    // It starts unlike the old one, which signs whatever it is asked and could otherwise be made to say this.
    public string Proof(string nonce, int port) => Sign($"proof for port {port}:{nonce}");

    /// <summary>What copies up to 0.6.5 ask for, which they do while updating to this one.</summary>
    public string OldProof(string nonce) => Sign("proof:" + nonce);

    public void Map(WebApplication app)
    {
        app.MapGet("/api/signin", (HttpContext context, string? ticket) =>
        {
            if (ticket is null) return Results.Json(new SignInState(Allows(context), _code.Path), SignInJson.Default.SignInState);
            // Another account that saw the ticket is turned away before it is used up, so it still works for its owner.
            if (CallerAccount.MayUseTicket(context) && Redeem(ticket)) Remember(context);
            return Results.Redirect("/");
        });
        app.MapPost("/api/signin", (HttpContext context, SignInRequest request) =>
        {
            if (!_code.Matches(request.Code)) return Results.Json(new ApiError($"That is not the code. It is in {_code.Path}"), AppJson.Default.ApiError, statusCode: 403);
            Remember(context);
            return Results.NoContent();
        });
    }
}
