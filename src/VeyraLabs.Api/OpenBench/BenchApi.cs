using System.Text.Json.Serialization;
using Veyra.Labs.Bench;
using Veyra.Labs.Simulated;

namespace VeyraLabs.Api.OpenBench;

public sealed record BenchLight(string Name, bool Failed);
public sealed record BenchBar(string Folder, int Percent);
/// <summary>What the front of a machine shows.</summary>
public sealed record BenchFront(string Id, BenchLight[] Lights, BenchBar[] Disks);
public sealed record BenchMark(string Id, DateTime At, string Label, bool Own);
public sealed record BenchSetup(string Name, DateTime At);
/// <summary>A mark as it is written down: the whole rack as it then was.</summary>
public sealed record BenchStoredMark(DateTime At, string Label, bool Own, BenchState State);
public sealed record BenchView(int Epoch, string? Name, BenchNode[] Nodes, BenchCable[] Cables,
    Dictionary<string, SwitchSettings> Switches, Dictionary<string, RouterSettings> Routers, BenchAddress[] Addresses,
    BenchFront[] Fronts, BenchExchange[] Lines, BenchMark[] Marks, BenchSetup[] Setups, string Password);
public sealed record BenchChange(string Path, string Change);
/// <summary>A machine pulled out of the rack, and what is new in it since the mark named <c>Since</c>.</summary>
public sealed record BenchInside(DeskMachine Desk, BenchChange[] Changed, string? Since);
public sealed record BenchLog(string Text);

public sealed record BenchKindRequest(string Kind);
public sealed record BenchIdRequest(string Id);
public sealed record BenchPlugRequest(BenchEnd A, BenchEnd B);
public sealed record BenchSwitchRequest(string Id, SwitchSettings Settings);
public sealed record BenchRouterRequest(string Id, RouterSettings Settings);
public sealed record BenchAskRequest(string From, string To);
public sealed record BenchNameRequest(string Name);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(BenchView))]
[JsonSerializable(typeof(BenchInside))]
[JsonSerializable(typeof(BenchLog))]
[JsonSerializable(typeof(BenchState))]
[JsonSerializable(typeof(BenchStoredMark))]
[JsonSerializable(typeof(BenchKindRequest))]
[JsonSerializable(typeof(BenchIdRequest))]
[JsonSerializable(typeof(BenchPlugRequest))]
[JsonSerializable(typeof(BenchSwitchRequest))]
[JsonSerializable(typeof(BenchRouterRequest))]
[JsonSerializable(typeof(BenchAskRequest))]
[JsonSerializable(typeof(BenchNameRequest))]
public sealed partial class BenchJson : JsonSerializerContext;

public static class BenchApi
{
    /// <summary>The open bench. Every change answers with the rack as it then stands.</summary>
    public static void MapBench(this RouteGroupBuilder api)
    {
        api.MapGet("/bench", (BenchService bench, long after = 0) => bench.View(after));
        api.MapGet("/bench/machines/{id}", (string id, BenchService bench) => bench.Inside(id));
        api.MapGet("/bench/machines/{id}/log", (string id, string unit, BenchService bench) => new BenchLog(bench.Log(id, unit)));
        api.MapPost("/bench/add", (BenchKindRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Add(r.Kind)));
        api.MapPost("/bench/remove", (BenchIdRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Remove(r.Id)));
        api.MapPost("/bench/plug", (BenchPlugRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Plug(r.A, r.B)));
        api.MapPost("/bench/unplug", (BenchIdRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Unplug(r.Id)));
        api.MapPost("/bench/switch", (BenchSwitchRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Configure(r.Id, r.Settings)));
        api.MapPost("/bench/router", (BenchRouterRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Configure(r.Id, r.Settings)));
        api.MapPost("/bench/ask", (BenchAskRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Ask(r.From, r.To)));
        api.MapPost("/bench/mark", (BenchNameRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Mark(r.Name)));
        api.MapPost("/bench/rewind", (BenchIdRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Rewind(r.Id)));
        api.MapPost("/bench/clear", (BenchService bench, long after = 0) => Then(bench, after, bench.Clear));
        api.MapPost("/bench/save", (BenchNameRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Save(r.Name)));
        api.MapPost("/bench/open", (BenchNameRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Open(r.Name)));
        api.MapPost("/bench/delete", (BenchNameRequest r, BenchService bench, long after = 0) => Then(bench, after, () => bench.Delete(r.Name)));
    }

    private static BenchView Then(BenchService bench, long after, Action change)
    {
        change();
        return bench.View(after);
    }
}
