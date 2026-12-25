using VeyraLabs.Api;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class ScriptGateTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory().FullName;

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        Directory.Delete(_folder, recursive: true);
    }

    [Fact]
    public async Task No_script_reaches_this_computer_without_the_code_and_a_yes()
    {
        var store = new Store(Path.Combine(_folder, "test.db"));
        var attempts = new AttemptService(store, new ExerciseLibrary(), new VmwareLabs(null!, null!, store, _ => false));
        var id = (await attempts.StartAsync("script-big-files", null, 1, false)).Id;
        var run = new ScriptRequest("'x'", "./Get-BigFiles.ps1");

        // No key, as when other computers can reach the app.
        Assert.DoesNotContain(attempts.Projects(), p => p.Id == "script-big-files");
        Assert.False((await attempts.ReadScriptAsync(id)).Available);
        await Assert.ThrowsAsync<LabException>(() => attempts.AllowScriptsAsync(id, "anything"));
        await Assert.ThrowsAsync<LabException>(() => attempts.RunScriptAsync(id, run, "anything"));

        attempts.Key = new ScriptKey(Path.Combine(_folder, "script-code.txt"));
        var code = attempts.Key.Read();
        Assert.Equal(code, File.ReadAllText(attempts.Key.Path).Trim());
        if (!OperatingSystem.IsWindows()) Assert.Equal(UnixFileMode.UserRead | UnixFileMode.UserWrite, File.GetUnixFileMode(attempts.Key.Path));

        // Without the code nothing is allowed, and the page is never given it.
        await Assert.ThrowsAsync<LabException>(() => attempts.AllowScriptsAsync(id, null));
        await Assert.ThrowsAsync<LabException>(() => attempts.AllowScriptsAsync(id, "wrong"));
        Assert.DoesNotContain(code, (await attempts.ReadScriptAsync(id)).ToString());
        await Assert.ThrowsAsync<LabException>(() => attempts.RunScriptAsync(id, run, code));

        Assert.True((await attempts.AllowScriptsAsync(id, code)).Allowed);
        // Allowed by one does not mean open to anyone: every run, check and submit carries the code.
        await Assert.ThrowsAsync<LabException>(() => attempts.RunScriptAsync(id, run));
        await Assert.ThrowsAsync<LabException>(() => attempts.CheckProgressAsync(id));
        await Assert.ThrowsAsync<LabException>(() => attempts.SubmitAsync(id, "I wrote a script that lists big files."));
        // A run takes the script that is on screen, never only the saved one.
        await Assert.ThrowsAsync<LabException>(() => attempts.RunScriptAsync(id, run with { Text = null }, code));
        if (PowerShellRunner.Find() is null) return;
        Assert.Equal("x\n", (await attempts.RunScriptAsync(id, run, code)).Output);
        Assert.False((await attempts.SubmitAsync(id, "I wrote a script that lists big files.", code)).Debrief!.Card!.Resolved);
    }
}
