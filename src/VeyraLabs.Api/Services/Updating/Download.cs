using System.Net;

namespace VeyraLabs.Api.Services.Updating;

/// <summary>Fetches one file of a release over https, from GitHub only, and never more than it is allowed to be.</summary>
public static class Download
{
    // GitHub sends a download on to one of its own file servers.
    private static readonly string[] Hosts = ["github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"];
    private const int MostRedirects = 5;

    public static async Task<byte[]> BytesAsync(HttpClient client, Uri from, int limit, CancellationToken cancel)
    {
        var held = new MemoryStream();
        await ToAsync(client, from, held, limit, null, cancel);
        return held.ToArray();
    }

    /// <param name="percent">Told how far the download is, when GitHub says how long the file is.</param>
    public static async Task ToAsync(HttpClient client, Uri from, Stream to, long limit, Action<int>? percent, CancellationToken cancel)
    {
        using var response = await FollowAsync(client, from, cancel);
        var expected = response.Content.Headers.ContentLength;
        if (expected > limit) throw TooLarge();
        await using var content = await response.Content.ReadAsStreamAsync(cancel);
        var buffer = new byte[81920];
        long total = 0;
        int read;
        while ((read = await content.ReadAsync(buffer, cancel)) > 0)
        {
            total += read;
            if (total > limit) throw TooLarge();
            await to.WriteAsync(buffer.AsMemory(0, read), cancel);
            if (expected > 0) percent?.Invoke((int)(total * 100 / expected.Value));
        }
        if (expected is not null && total != expected)
            throw new LabException("The download stopped part of the way, so nothing was installed. Try again.", 502);
    }

    private static async Task<HttpResponseMessage> FollowAsync(HttpClient client, Uri from, CancellationToken cancel)
    {
        for (var redirects = 0; redirects <= MostRedirects; redirects++)
        {
            if (from.Scheme != Uri.UriSchemeHttps || !from.IsDefaultPort || !Hosts.Contains(from.Host))
                throw new LabException("The download led away from GitHub, so it was not fetched.", 502);
            using var request = new HttpRequestMessage(HttpMethod.Get, from);
            request.Headers.UserAgent.ParseAdd("VeyraLabs");
            var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancel);
            if (response.StatusCode == HttpStatusCode.OK) return response;
            var next = response.Headers.Location;
            var status = (int)response.StatusCode;
            response.Dispose();
            if (status is < 300 or >= 400 || next is null)
                throw new LabException(status == 404 ? "This release has no signed download, so it cannot be installed from here."
                    : $"GitHub could not send the download ({status}). Try again later.", 502);
            from = new Uri(from, next);
        }
        throw new LabException("GitHub redirected too many times. Try again later.", 502);
    }

    private static LabException TooLarge() => new("The download is much larger than a release should be, so it was stopped.", 502);
}
