using VeyraLabs.Api.Labs.Provisioning;
using System.Text.Json.Serialization;
using VeyraLabs.Api.Data;

namespace VeyraLabs.Api.Labs.Vmware;

public sealed record VmState(string Id, string Name, bool Running, int OpenProblems, string Problem, DateTimeOffset? ShutsDownAt = null,
    bool Found = true, bool Baseline = false, string[]? Networks = null);
public sealed record SandboxInfo(bool Container, string Blocker);

[JsonSerializable(typeof(VmState[]))]
[JsonSerializable(typeof(SandboxInfo))]
[JsonSerializable(typeof(VmIdleSettings))]
[JsonSerializable(typeof(VmDisk[]))]
[JsonSerializable(typeof(RemoveSaveRequest))]
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
public sealed partial class VmJson : JsonSerializerContext;

/// <param name="Kind">"baseline", "save" (an unfinished problem the app saved) or "yours".</param>
/// <param name="Leftover">A save whose problem is over, which can be removed.</param>
public sealed record SnapshotInfo(string Name, string Kind, DateTimeOffset? Made, bool Leftover);

/// <param name="SnapshotBytes">The part of <c>Bytes</c> that is there because of snapshots.</param>
public sealed record VmDisk(string Id, long Bytes, long SnapshotBytes, SnapshotInfo[] Snapshots);

public sealed record RemoveSaveRequest(string Name, bool Confirmed);

/// <summary>The registered VMs as the top bar shows them.</summary>
public static class VmApi
{
    public static void MapVms(this RouteGroupBuilder api)
    {
        api.MapGet("/vms", async (Store store, VmwareLabs labs, IdleShutdown idle, CancellationToken cancel) =>
        {
            var open = store.Attempts().Where(a => a.Status == "active" && a.LabId is not null).ToLookup(a => a.LabId!);
            var registered = store.Labs().ToArray();
            string[] running = [];
            var problem = "";
            try { if (registered.Length > 0) running = await labs.RunningAsync(cancel); }
            catch (LabException e) { problem = e.Message; }
            return registered.Select(lab => new VmState(lab.Id, lab.Name, running.Any(on => VmwareLabs.SameFile(on, lab.VmxPath)),
                open[lab.Id].Count(), problem, idle.ShutsDownAt(lab.Id), File.Exists(lab.VmxPath), VmwareLabs.HasBaseline(lab.VmxPath),
                VmFiles.Networks(lab.VmxPath))).ToArray();
        });
        // Apart from /vms, which the top bar asks often: this reads the files of every VM.
        api.MapGet("/vms/files", (Store store, Provisioner vms) =>
        {
            var open = store.Attempts().Where(a => a.Status is "active" or "paused" && a.SaveName.Length > 0).Select(a => a.SaveName).ToHashSet();
            return store.Labs().Select(lab =>
            {
                var (total, kept) = VmFiles.Measure(lab.VmxPath, vms.Settings().Folder!);
                return new VmDisk(lab.Id, total, kept, [.. VmFiles.Snapshots(lab.VmxPath).Select(s => Describe(s, open))]);
            }).ToArray();
        });
        api.MapPost("/vms/{id}/remove-save", async (string id, RemoveSaveRequest r, Store store, VmwareLabs labs) =>
        {
            if (store.Attempts().Any(a => a.SaveName == r.Name && a.Status is "active" or "paused"))
                throw new LabException("That saved problem is still open. Finish it or give it up first.", 409);
            // Only a save of the app's own gets past this: never the baseline or a snapshot of yours.
            await labs.DeleteSaveAsync(Find(store, id), r.Name, r.Confirmed, CancellationToken.None);
            foreach (var over in store.Attempts().Where(a => a.SaveName == r.Name).ToList())
                store.SaveAttempt(over with { SaveName = "", SavedAt = null });
            return Results.NoContent();
        });
        api.MapGet("/vms/idle", (Store store) => store.VmIdle());
        api.MapPut("/vms/idle", (VmIdleSettings next, Store store) =>
        {
            store.SaveVmIdle(next.Validated());
            return next;
        });
        // Asking to keep it on is itself use: the request restarts the wait.
        api.MapPost("/vms/{id}/keep", (string id, Store store) =>
        {
            Find(store, id);
            return Results.NoContent();
        });
        api.MapGet("/vms/{id}/sandbox", async (string id, Store store, VmwareLabs labs, CancellationToken cancel) =>
        {
            var (container, blocker) = await labs.SandboxAsync(Find(store, id), cancel);
            return new SandboxInfo(container, blocker);
        });
        // Not tied to the request: closing the page must not leave a VM half started or half stopped.
        api.MapPost("/vms/{id}/start", async (string id, ConfirmRequest r, Store store, VmwareLabs labs) =>
        {
            await labs.StartVmAsync(Find(store, id), r.Confirmed, CancellationToken.None);
            return Results.NoContent();
        });
        api.MapPost("/vms/{id}/shutdown", async (string id, ConfirmRequest r, Store store, VmwareLabs labs) =>
        {
            await labs.ShutDownVmAsync(Find(store, id), r.Confirmed, CancellationToken.None);
            return Results.NoContent();
        });
        api.MapPost("/vms/{id}/sandbox-reset", async (string id, ConfirmRequest r, Store store, VmwareLabs labs) =>
        {
            await labs.ResetSandboxAsync(Find(store, id), r.Confirmed, CancellationToken.None);
            return Results.NoContent();
        });
    }

    public static SnapshotInfo Describe(VmSnapshot snapshot, IReadOnlySet<string> openSaves)
    {
        var kind = snapshot.Name is VmwareLabs.Snapshot or VmwareLabs.ContainerSnapshot ? "baseline"
            : snapshot.Name.StartsWith(VmwareLabs.SavePrefix, StringComparison.Ordinal) ? "save" : "yours";
        return new(snapshot.Name, kind, snapshot.Made, kind == "save" && !openSaves.Contains(snapshot.Name));
    }

    public static LabRecord Find(Store store, string id) =>
        store.Labs().FirstOrDefault(l => l.Id == id) ?? throw new LabException("Unknown lab.", 404);
}
