using System.Formats.Tar;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using VeyraLabs.Api;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Services.Updating;

namespace VeyraLabs.Tests;

/// <summary>"Update now": what is accepted as genuine, and that nothing is replaced when something is wrong.</summary>
public sealed class UpdaterTests : IDisposable
{
    private const string Version = "99.0.0";
    private static readonly string Ending = OperatingSystem.IsWindows() ? "-win-x64.zip" : "-linux-x64.tar.gz";
    private static readonly string Name = $"VeyraLabs-{Version}{Ending}";
    private readonly string _root = Path.Combine(Path.GetTempPath(), "veyralabs-updater-" + Guid.NewGuid().ToString("n"));
    // Made for each run and never written down.
    private readonly ECDsa _key = ECDsa.Create(ECCurve.NamedCurves.nistP256);

    private string PublicKey => Convert.ToBase64String(_key.ExportSubjectPublicKeyInfo());
    private byte[] Sign(byte[] sums) => Encoding.ASCII.GetBytes(Convert.ToBase64String(_key.SignData(sums, HashAlgorithmName.SHA256)) + "\n");
    private static byte[] Sums(byte[] download, string name) => Encoding.UTF8.GetBytes($"{Convert.ToHexStringLower(SHA256.HashData(download))}  {name}\n");

    [Fact]
    public void Only_a_list_signed_by_the_key_and_naming_this_download_counts()
    {
        var sums = Sums([1, 2, 3], Name);
        var signature = Sign(sums);
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData([1, 2, 3])), ReleaseCheck.SignedChecksum(sums, signature, Name, [PublicKey]));

        using var other = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var stranger = Convert.ToBase64String(other.ExportSubjectPublicKeyInfo());
        // A second key is a spare: either one will do.
        ReleaseCheck.SignedChecksum(sums, signature, Name, [stranger, PublicKey]);
        Assert.Throws<LabException>(() => ReleaseCheck.SignedChecksum(sums, signature, Name, [stranger]));
        Assert.Throws<LabException>(() => ReleaseCheck.SignedChecksum(sums, signature, Name, []));
        Assert.Throws<LabException>(() => ReleaseCheck.SignedChecksum(Sums([9], Name), signature, Name, [PublicKey]));
        Assert.Throws<LabException>(() => ReleaseCheck.SignedChecksum(sums, "not a signature"u8.ToArray(), Name, [PublicKey]));
        // An older release's list, properly signed, offered as the newer one.
        var older = Sums([1, 2, 3], $"VeyraLabs-0.1.0{Ending}");
        Assert.Throws<LabException>(() => ReleaseCheck.SignedChecksum(older, Sign(older), Name, [PublicKey]));
        var twice = sums.Concat(Sums([9], Name)).ToArray();
        Assert.Throws<LabException>(() => ReleaseCheck.SignedChecksum(twice, Sign(twice), Name, [PublicKey]));
    }

    [Theory]
    [InlineData("http://github.com/x")]
    [InlineData("https://example.com/x")]
    [InlineData("https://github.com.example.com/x")]
    [InlineData("https://github.com:8443/x")]
    public async Task A_download_never_leaves_GitHub(string redirect)
    {
        var handler = new Answers(url => url.AbsolutePath == "/start"
            ? new HttpResponseMessage(HttpStatusCode.Found) { Headers = { Location = new Uri(redirect) } }
            : throw new InvalidOperationException("It was fetched."));
        using var client = new HttpClient(handler);
        await Assert.ThrowsAsync<LabException>(() => Download.BytesAsync(client, new Uri("https://github.com/start"), 100, default));
    }

    [Theory]
    [InlineData(10, 4)]   // Cut off part of the way.
    [InlineData(500, 500)] // Longer than it may be.
    public async Task A_short_or_oversized_download_is_refused(int promised, int sent)
    {
        using var client = new HttpClient(new Answers(_ =>
        {
            var content = new StreamContent(new MemoryStream(new byte[sent]));
            content.Headers.ContentLength = promised;
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = content };
        }));
        await Assert.ThrowsAsync<LabException>(() => Download.BytesAsync(client, new Uri("https://github.com/x"), 100, default));
    }

    [Theory]
    [InlineData(".zip", '/')]
    [InlineData(".zip", '\\')]
    [InlineData(".tar.gz", '/')]
    public void Only_the_program_and_its_license_texts_come_out_of_an_archive(string kind, char separator)
    {
        var files = Installed();
        var program = kind == ".zip" ? "VeyraLabs.Api.exe" : "VeyraLabs.Api";
        var archive = Archive(kind, ($"VeyraLabs-{Version}{separator}{program}", "new"), ($"VeyraLabs-{Version}{separator}LICENSE", "text"),
            ($"VeyraLabs-{Version}/../../escaped", "bad"), ("../escaped", "bad"), ("other.exe", "bad"));
        var texts = Path.Combine(_root, "texts");

        files.Unpack(new MemoryStream(archive), "download" + kind, Version, texts);

        Assert.Equal("new", File.ReadAllText(files.Next));
        Assert.Equal("text", File.ReadAllText(Path.Combine(texts, "LICENSE")));
        Assert.Empty(Directory.GetFiles(_root, "escaped", SearchOption.AllDirectories));
        Assert.Equal("old", File.ReadAllText(files.Program));
        Assert.Throws<LabException>(() => files.Unpack(new MemoryStream(Archive(kind, ("other", "x"))), "download" + kind, Version, texts));
    }

    [Fact]
    public void A_swap_keeps_the_old_program_can_be_undone_and_leaves_things_alone_when_it_fails()
    {
        var files = Installed();
        // There is nothing to move into place: the program must still be there afterwards.
        Assert.ThrowsAny<IOException>(files.Swap);
        Assert.Equal("old", File.ReadAllText(files.Program));

        File.WriteAllText(files.Next, "new");
        files.Swap();
        Assert.Equal("new", File.ReadAllText(files.Program));
        Assert.Equal("old", File.ReadAllText(files.Previous));

        files.GoBack();
        Assert.Equal("old", File.ReadAllText(files.Program));
        files.Tidy();
        Assert.Equal([files.Program], Directory.GetFiles(Path.GetDirectoryName(files.Program)!));
    }

    [Fact]
    public void Dropping_the_previous_program_removes_only_that()
    {
        var files = Installed();
        File.WriteAllText(files.Next, "new");
        files.Swap();

        files.DropPrevious();
        files.DropPrevious(); // Nothing there is not a fault.

        Assert.False(File.Exists(files.Previous));
        Assert.Equal("new", File.ReadAllText(files.Program));
    }

    [Fact]
    public async Task A_genuine_release_takes_the_programs_place_and_asks_for_a_restart()
    {
        var world = World();
        var database = Path.Combine(world.Data, "veyralabs.db");
        new Store(database).SaveAiSettings(new() { ApiKey = "sk-kept", Model = "my-model" });
        world.Updater.Start(new(Version, true));
        await world.Updater.Work;

        Assert.Equal("restarting", world.Updater.State().Stage);
        Assert.Equal("new", File.ReadAllText(world.Files.Program));
        Assert.Equal("old", File.ReadAllText(world.Files.Previous));
        Assert.True(world.Life.Stopped);
        Assert.NotNull(world.Updater.Swapped);
        // The copy of the learner's work is made without the AI settings, which are still there in the real one.
        Assert.DoesNotContain("my-model", File.ReadAllText(Path.Combine(world.Data, Updater.CopyName)));
        Assert.Equal("sk-kept", new Store(database).AiSettings().ApiKey);
    }

    [Theory]
    [InlineData("tampered")]
    [InlineData("cut off")]
    [InlineData("not signed")]
    [InlineData("no signature")]
    [InlineData("does not run")]
    [InlineData("wrong version")]
    public async Task Nothing_is_replaced_when_something_is_wrong(string fault)
    {
        var world = World(fault);
        world.Updater.Start(new(Version, true));
        await world.Updater.Work;

        var state = world.Updater.State();
        Assert.Equal("failed", state.Stage);
        Assert.False(string.IsNullOrEmpty(state.Message));
        Assert.Equal("old", File.ReadAllText(world.Files.Program));
        Assert.False(File.Exists(world.Files.Next));
        Assert.False(File.Exists(world.Files.Previous));
        Assert.False(world.Life.Stopped);
        Assert.Null(world.Updater.Swapped);
    }

    [Fact]
    public void It_takes_a_confirmation_a_key_and_a_downloaded_copy()
    {
        var world = World();
        Assert.Throws<LabException>(() => world.Updater.Start(new(Version, false)));
        Assert.False(World(keys: []).Updater.State().Available);
        Assert.False(World(fromSource: true).Updater.State().Available);
        Assert.Throws<LabException>(() => World(keys: []).Updater.Start(new(Version, true)));
    }

    private ProgramFiles Installed()
    {
        var folder = Path.Combine(_root, Guid.NewGuid().ToString("n"), "app");
        Directory.CreateDirectory(folder);
        var program = Path.Combine(folder, OperatingSystem.IsWindows() ? "VeyraLabs.Api.exe" : "VeyraLabs.Api");
        File.WriteAllText(program, "old");
        return new ProgramFiles(program);
    }

    private static byte[] Archive(string kind, params (string Name, string Text)[] entries)
    {
        var made = new MemoryStream();
        if (kind == ".zip")
        {
            using var zip = new ZipArchive(made, ZipArchiveMode.Create, leaveOpen: true);
            foreach (var (name, text) in entries)
            {
                using var to = zip.CreateEntry(name).Open();
                to.Write(Encoding.UTF8.GetBytes(text));
            }
        }
        else
        {
            using var gzip = new GZipStream(made, CompressionMode.Compress, leaveOpen: true);
            using var tar = new TarWriter(gzip);
            foreach (var (name, text) in entries)
                tar.WriteEntry(new PaxTarEntry(TarEntryType.RegularFile, name) { DataStream = new MemoryStream(Encoding.UTF8.GetBytes(text)) });
        }
        return made.ToArray();
    }

    private (Updater Updater, ProgramFiles Files, Lifetime Life, string Data) World(string fault = "", string[]? keys = null, bool fromSource = false)
    {
        var files = Installed();
        var data = Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(files.Program))!, "data");
        var kind = OperatingSystem.IsWindows() ? ".zip" : ".tar.gz";
        var program = OperatingSystem.IsWindows() ? "VeyraLabs.Api.exe" : "VeyraLabs.Api";
        var download = Archive(kind, ($"VeyraLabs-{Version}/{program}", "new"));
        var sums = Sums(download, Name);
        var signature = Sign(fault == "not signed" ? [0] : sums);
        if (fault == "tampered") download = [.. download, 0];
        if (fault == "cut off") download = download[..(download.Length / 2)];

        const string releases = "https://github.com/vesona/veyra-labs/releases";
        var handler = new Answers(url =>
        {
            byte[]? body = url.Segments[^1] switch
            {
                "veyra-labs" => Encoding.UTF8.GetBytes($$"""{"id":{{Updates.Project}},"full_name":"vesona/veyra-labs"}"""),
                "releases" => Encoding.UTF8.GetBytes($$"""[{"tag_name":"v{{Version}}","html_url":"{{releases}}/tag/v{{Version}}","assets":[{"name":"{{Name}}","browser_download_url":"{{releases}}/download/v{{Version}}/{{Name}}"}]}]"""),
                ReleaseCheck.Sums => sums,
                ReleaseCheck.Signature => fault == "no signature" ? null : signature,
                _ => download,
            };
            return body is null ? new HttpResponseMessage(HttpStatusCode.NotFound) : new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(body) };
        });
        var store = new Store(Path.Combine(data, "veyralabs.db"));
        var life = new Lifetime();
        var setup = new InstallSetup
        {
            Program = fromSource ? null : files.Program,
            DataDirectory = data,
            Keys = keys ?? [PublicKey],
            VersionOf = (_, _) => Task.FromResult(fault switch { "does not run" => null, "wrong version" => "98.0.0", _ => Version }),
        };
        var updater = new Updater(setup, new Updates(store, handler, NullLogger<Updates>.Instance), handler, new JobLog(store), life, NullLogger<Updater>.Instance);
        return (updater, files, life, data);
    }

    private sealed class Answers(Func<Uri, HttpResponseMessage> answer) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel) =>
            Task.FromResult(answer(request.RequestUri!));
    }

    private sealed class Lifetime : IHostApplicationLifetime
    {
        public bool Stopped;
        public CancellationToken ApplicationStarted => default;
        public CancellationToken ApplicationStopping => default;
        public CancellationToken ApplicationStopped => default;
        public void StopApplication() => Stopped = true;
    }

    public void Dispose()
    {
        _key.Dispose();
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        if (Directory.Exists(_root)) Directory.Delete(_root, true);
    }
}
