#if UPDATE_REHEARSAL
using System.Net;

namespace VeyraLabs.Api.Services.Updating;

/// <summary>
/// Only in a build made with -p:UpdateRehearsal=true (tools/update-rehearsal.mjs), never in a release. GitHub is played
/// by a folder that holds a release, and a throwaway key is trusted, so a whole update can be tried without publishing.
/// </summary>
public static class Rehearsal
{
    private const string Folder = "VEYRALABS_REHEARSAL";

    public static void Use(IServiceCollection services, InstallSetup real)
    {
        var folder = Environment.GetEnvironmentVariable(Folder) ?? throw new InvalidOperationException($"Set {Folder}.");
        // A version that is told to fail does so after passing the version check, as a real fault might.
        if (Environment.GetEnvironmentVariable(Folder + "_BROKEN") == Updates.Here().Current) Environment.Exit(3);
        services.AddSingleton<HttpMessageHandler>(new FolderAsGitHub(folder));
        services.AddSingleton(new InstallSetup
        {
            Program = real.Program,
            DataDirectory = real.DataDirectory,
            FailedVersion = real.FailedVersion,
            Keys = [File.ReadAllText(Path.Combine(folder, "public-key.txt")).Trim()],
        });
    }

    private sealed class FolderAsGitHub(string folder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            const string project = "https://github.com/vesona/veyra-labs/releases";
            var url = request.RequestUri!;
            var version = File.ReadAllText(Path.Combine(folder, "version.txt")).Trim();
            HttpContent? content = null;
            if (url.Host == "api.github.com" && url.AbsolutePath.EndsWith("/releases", StringComparison.Ordinal))
            {
                var assets = string.Join(",", Directory.GetFiles(folder, "VeyraLabs-*").Select(Path.GetFileName)
                    .Select(n => $$"""{"name":"{{n}}","browser_download_url":"{{project}}/download/v{{version}}/{{n}}"}"""));
                content = new StringContent($$"""[{"tag_name":"v{{version}}","html_url":"{{project}}/tag/v{{version}}","assets":[{{assets}}]}]""");
            }
            else if (url.Host == "api.github.com")
                content = new StringContent($$"""{"id":{{Updates.Project}},"full_name":"vesona/veyra-labs"}""");
            else if (File.Exists(Path.Combine(folder, url.Segments[^1])))
            {
                var file = File.ReadAllBytes(Path.Combine(folder, url.Segments[^1]));
                content = new ByteArrayContent(file);
                content.Headers.ContentLength = file.Length;
            }
            return Task.FromResult(new HttpResponseMessage(content is null ? HttpStatusCode.NotFound : HttpStatusCode.OK) { Content = content ?? new StringContent("") });
        }
    }
}
#endif
