using System.Text.Json.Serialization;
using VeyraLabs.Api.Labs.Provisioning;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.RealTools;

public sealed record RealCreate(bool Confirmed = false, bool OverrideLimits = false, string? SystemDisc = null);
public sealed record RealConnect(string? Address);
public sealed record RealPower(bool OverrideLimits = false);
public sealed record RealInstall(bool Confirmed = false);

[JsonSerializable(typeof(RealExercise))]
[JsonSerializable(typeof(RealView))]
[JsonSerializable(typeof(GuestSoftware))]
[JsonSerializable(typeof(SoftwareReport))]
[JsonSerializable(typeof(RealInstall))]
[JsonSerializable(typeof(RealResult))]
[JsonSerializable(typeof(RealCreate))]
[JsonSerializable(typeof(RealConnect))]
[JsonSerializable(typeof(RealPower))]
[JsonSerializable(typeof(Dictionary<string, RealState>))]
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, ReadCommentHandling = System.Text.Json.JsonCommentHandling.Skip)]
public sealed partial class RealToolsJson : JsonSerializerContext;

public static class RealToolsApi
{
    public static void AddRealTools(this IServiceCollection services, string dataDirectory, string keyPath)
    {
        services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, RealToolsJson.Default));
        // Its own handler, as the download follows the maker's redirects.
        services.AddSingleton(p => new RockyImage(new SocketsHttpHandler(), Path.Combine(dataDirectory, "images"),
            () => p.GetRequiredService<Provisioner>().Settings().ImageFolder, path => Data.MadeFiles.Add(dataDirectory, path)));
        services.AddSingleton<IRealKit, RockyKit>();
        foreach (var folder in LinuxKit.Folders())
            services.AddSingleton<IRealKit>(p => new LinuxKit(folder, p.GetRequiredService<RockyImage>()));
        services.AddSingleton(p => new PcCheck(p.GetRequiredService<IVmrun>(), p.GetRequiredService<IVmHost>(), name => Programs.Find(name)));
        services.AddSingleton(p => new RealLabs(p.GetServices<IRealKit>(), p.GetRequiredService<Provisioner>(), p.GetRequiredService<PcCheck>(),
            p.GetRequiredService<VmwareLabs>(), p.GetRequiredService<IVmrun>(), p.GetRequiredService<IVmHost>(),
            p.GetRequiredService<ISshConnector>(), dataDirectory, keyPath));
    }

    public static void MapRealTools(this RouteGroupBuilder api)
    {
        api.MapGet("/real/{id}", (string id, RealLabs real) => real.View(id));
        api.MapGet("/real/{id}/disc/{machine}", async (string id, string machine, RealLabs real, CancellationToken cancel) =>
            Results.File(await real.DiscAsync(id, machine, cancel), "application/octet-stream", $"{id}-{machine}.iso"));
        // Not tied to the request: closing the page must not leave a VM half built.
        api.MapPost("/real/{id}/create", (string id, RealCreate r, RealLabs real) => r.Confirmed
            ? real.CreateAsync(id, r.OverrideLimits, r.SystemDisc, CancellationToken.None)
            : throw new LabException("Creating machines needs your explicit approval."));
        api.MapPost("/real/{id}/connect", (string id, RealConnect r, RealLabs real, CancellationToken cancel) => real.ConnectAsync(id, r.Address, cancel));
        api.MapDelete("/real/{id}", (string id, RealLabs real) => real.ForgetAsync(id));
        api.MapPost("/real/{id}/power", (string id, RealPower r, RealLabs real) => real.PowerOnAsync(id, r.OverrideLimits, CancellationToken.None));
        api.MapGet("/real/{id}/software", (string id, RealLabs real, CancellationToken cancel) => real.SoftwareAsync(id, cancel));
        api.MapPost("/real/{id}/software", (string id, RealInstall r, RealLabs real) => r.Confirmed
            ? real.InstallAsync(id, CancellationToken.None)
            : throw new LabException("Installing needs your explicit approval."));
        api.MapPost("/real/{id}/restart", (string id, RealLabs real) => real.RestartAsync(id, CancellationToken.None));
        api.MapPost("/real/{id}/tasks/{task}/start", (string id, string task, RealLabs real) => real.StartTaskAsync(id, task, CancellationToken.None));
        api.MapPost("/real/{id}/tasks/{task}/check", (string id, string task, RealLabs real) => real.CheckAsync(id, task, CancellationToken.None));
    }
}
