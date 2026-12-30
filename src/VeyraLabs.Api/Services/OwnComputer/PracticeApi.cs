using System.Diagnostics;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

/// <summary>
/// A small web API for one run of a script. It listens on this computer only, on a free port, wants a token made for
/// this run, and is gone when the run ends. It holds one collection: GET lists it page by page, and where the task
/// allows changes POST adds an item and PATCH changes one. Troubles from the exercise happen at fixed requests, so a run is the
/// same every time.
/// </summary>
public sealed class PracticeApi : IAsyncDisposable
{
    // No answer comes for this long, then the connection is closed. A script should have given up well before.
    private static readonly TimeSpan Silence = TimeSpan.FromSeconds(12);
    // A clock on the other side may be a little ahead.
    private static readonly TimeSpan Early = TimeSpan.FromMilliseconds(100);
    private const long LargestBody = 100_000;

    private readonly WebApplication _app;
    private readonly ApiSpec _spec;
    private readonly Lock _gate = new();
    private readonly List<JsonObject> _items;
    private readonly List<string> _wrong = [];
    // A page is asked for by a code and not a number, as in many real APIs, so the only way on is the address given.
    private readonly Dictionary<string, int> _pages = [];
    private readonly CancellationTokenSource _ended = new();
    private int _requests, _writes, _changes, _nextId;
    private long _waitFrom;
    private TimeSpan _wait;

    public string Token { get; } = "tok_" + RandomNumberGenerator.GetString("abcdefghjkmnpqrstuvwxyz23456789", 24);
    public string Address { get; private set; } = "";

    /// <summary>What the script finds in its environment.</summary>
    public Dictionary<string, string> Variables => new() { ["API_URL"] = Address, ["API_TOKEN"] = Token };

    private PracticeApi(ApiSpec spec)
    {
        _spec = spec;
        _items = [.. spec.Items.Select(i => (JsonObject)i.DeepClone())];
        foreach (var item in _items) item.TryAdd("id", ++_nextId);
        var builder = WebApplication.CreateEmptyBuilder(new());
        builder.WebHost.UseKestrelCore().ConfigureKestrel(k =>
        {
            k.AddServerHeader = false;
            k.Limits.MaxRequestBodySize = LargestBody;
            k.Listen(IPAddress.Loopback, 0);
        });
        _app = builder.Build();
        _app.Run(AnswerAsync);
    }

    public static async Task<PracticeApi> StartAsync(ApiSpec spec)
    {
        var api = new PracticeApi(spec);
        await api._app.StartAsync();
        api.Address = api._app.Urls.First();
        return api;
    }

    public async ValueTask DisposeAsync()
    {
        await _ended.CancelAsync();
        await _app.DisposeAsync();
        _ended.Dispose();
    }

    private async Task AnswerAsync(HttpContext http)
    {
        var request = http.Request;
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(request.Headers.Authorization.ToString()), Encoding.UTF8.GetBytes($"Bearer {Token}")))
        {
            Complain("A request came without the token, or with a wrong one.");
            await SayAsync(http, 401, Error("Send the token in the header: Authorization: Bearer TOKEN"));
            return;
        }
        var changing = request.Method is not ("GET" or "HEAD");
        JsonNode? body = null;
        if (changing)
        {
            try { body = await JsonNode.ParseAsync(request.Body, cancellationToken: http.RequestAborted); }
            catch (JsonException) { }
        }

        ApiTrouble? trouble;
        (int Status, JsonNode? Body) answer = default;
        lock (_gate)
        {
            _requests++;
            if (changing) _writes++;
            if (_wait > TimeSpan.Zero && Stopwatch.GetElapsedTime(_waitFrom) + Early < _wait)
                Complain($"The API answered “wait {_wait.TotalSeconds:0} s” and was asked again sooner.");
            _wait = TimeSpan.Zero;
            trouble = _spec.Troubles.FirstOrDefault(t => (!t.Writes || changing) && Number(t) is var n && (n == t.Request || t.Always && n > t.Request));
            if (trouble is { After: > 0 })
            {
                _wait = TimeSpan.FromSeconds(trouble.After);
                _waitFrom = Stopwatch.GetTimestamp();
            }
            if (trouble is null or { Done: true }) answer = changing ? Change(request, body) : List(request);
        }

        if (trouble is { Status: 0 })
        {
            // Told apart from a script that gave up, which closes the connection itself.
            using var either = CancellationTokenSource.CreateLinkedTokenSource(http.RequestAborted, _ended.Token);
            try
            {
                await Task.Delay(Silence, either.Token);
                Complain($"One request got no answer, and the script was still waiting after {Silence.TotalSeconds:0} seconds.");
            }
            catch (OperationCanceledException) { }
            http.Abort();
        }
        else if (trouble is not null)
        {
            if (trouble.After > 0) http.Response.Headers.RetryAfter = trouble.After.ToString(System.Globalization.CultureInfo.InvariantCulture);
            await SayAsync(http, trouble.Status, Error(trouble.Status == 429 ? "Too many requests" : "The API could not answer"));
        }
        else await SayAsync(http, answer.Status, answer.Body);

        int Number(ApiTrouble t) => t.Writes ? _writes : _requests;
    }

    private (int, JsonNode?) List(HttpRequest request)
    {
        if (request.Path.Value != "/" + _spec.Collection) return (404, Error($"There is no {request.Path}. The list is /{_spec.Collection}."));
        var from = 0;
        if (request.Query["cursor"].ToString() is { Length: > 0 } cursor && !_pages.TryGetValue(cursor, out from))
            return (400, Error("That cursor is not one the API gave out."));
        var page = _items.Skip(from).Take(_spec.PageSize).Select(i => (JsonNode)i.DeepClone()).ToArray();
        string? next = null;
        if (from + page.Length < _items.Count)
        {
            var code = RandomNumberGenerator.GetHexString(16, lowercase: true);
            _pages[code] = from + page.Length;
            next = $"/{_spec.Collection}?cursor={code}";
        }
        return (200, new JsonObject { ["items"] = new JsonArray(page), ["next"] = next });
    }

    private (int, JsonNode?) Change(HttpRequest request, JsonNode? body)
    {
        if (!_spec.Writes) return (405, Error("This API can only be read."));
        if (body is not JsonObject fields || fields.ContainsKey("id")) return (400, Error("Send a JSON object, without an id."));
        var path = request.Path.Value ?? "";
        if (request.Method == "POST" && path == "/" + _spec.Collection)
        {
            var made = (JsonObject)fields.DeepClone();
            foreach (var (name, value) in _spec.New ?? []) made.TryAdd(name, value?.DeepClone());
            made["id"] = ++_nextId;
            _items.Add(made);
            _changes++;
            return (201, made.DeepClone());
        }
        if (request.Method != "PATCH") return (405, Error($"Use POST /{_spec.Collection} or PATCH /{_spec.Collection}/ID."));
        var item = _items.FirstOrDefault(i => path == $"/{_spec.Collection}/{i["id"]}");
        if (item is null) return (404, Error($"There is nothing at {path}."));
        foreach (var (name, value) in fields) item[name] = value?.DeepClone();
        _changes++;
        return (200, item.DeepClone());
    }

    private static JsonObject Error(string text) => new() { ["error"] = text };

    private static Task SayAsync(HttpContext http, int status, JsonNode? body)
    {
        http.Response.StatusCode = status;
        http.Response.ContentType = "application/json";
        return http.Response.WriteAsync(body?.ToJsonString() ?? "");
    }

    private void Complain(string what)
    {
        lock (_gate)
            if (!_wrong.Contains(what)) _wrong.Add(what);
    }

    /// <summary>What was wrong with how the script used the API, a line each.</summary>
    public string Complaints()
    {
        lock (_gate) return string.Join('\n', _wrong);
    }

    /// <summary>What was wrong with how the script used the API and with what it left there, a line each.</summary>
    public string Wrong()
    {
        lock (_gate)
        {
            var wrong = new List<string>(_wrong);
            if (_requests == 0 && _wrong.Count == 0) wrong.Add("The API got no request.");
            if (_spec.MostRequests is { } most && _requests > most) wrong.Add($"The API got {_requests} requests. {most} are enough.");
            if (_spec.MostChanges is { } changes && _changes > changes) wrong.Add($"The script made {_changes} changes. {changes} are enough.");
            if (_spec.Left is { } left)
            {
                // Without the ids, which the API gives out in the order it is asked.
                static string[] Plain(IEnumerable<JsonObject> items) => [.. items.Select(i => string.Join(", ", i.Where(f => f.Key != "id")
                    .OrderBy(f => f.Key, StringComparer.Ordinal).Select(f => $"{f.Key} {f.Value?.ToJsonString() ?? "null"}"))).Order(StringComparer.Ordinal)];
                var (found, expected) = (Plain(_items).ToList(), Plain(left).ToList());
                foreach (var same in Plain(left)) if (found.Remove(same)) expected.Remove(same);
                if (found.Count > 0) wrong.Add($"The API now holds, and should not:\n{string.Join('\n', found)}");
                if (expected.Count > 0) wrong.Add($"The API should hold, and does not:\n{string.Join('\n', expected)}");
            }
            return string.Join('\n', wrong);
        }
    }
}
