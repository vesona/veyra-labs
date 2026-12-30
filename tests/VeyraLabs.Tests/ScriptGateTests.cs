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
        if (ScriptProgram.PowerShell.Find() is null) return;
        Assert.Equal("x\n", (await attempts.RunScriptAsync(id, run, code)).Output);
        Assert.False((await attempts.SubmitAsync(id, "I wrote a script that lists big files.", code)).Debrief!.Card!.Resolved);
    }

    [Fact]
    public void A_code_from_before_the_app_was_started_again_does_not_work()
    {
        var path = Path.Combine(_folder, "script-code.txt");
        var before = new ScriptKey(path).Read();
        var key = new ScriptKey(path).Renewed();
        Assert.False(key.Matches(before));
        Assert.True(key.Matches(File.ReadAllText(path)));
    }

    [Fact]
    public async Task A_script_changed_by_someone_without_the_code_is_not_graded()
    {
        var store = new Store(Path.Combine(_folder, "test.db"));
        var attempts = new AttemptService(store, new ExerciseLibrary(), new VmwareLabs(null!, null!, store, _ => false))
        {
            Key = new ScriptKey(Path.Combine(_folder, "script-code.txt")),
        };
        var code = attempts.Key.Read();
        var id = (await attempts.StartAsync("script-big-files", null, 1, false)).Id;
        await attempts.AllowScriptsAsync(id, code);
        var mark = Path.Combine(_folder, "ran.txt");
        await attempts.RunScriptAsync(id, new ScriptRequest($"Set-Content -LiteralPath '{mark}' -Value ran\n"));

        await Assert.ThrowsAsync<LabException>(() => attempts.CheckProgressAsync(id, code));
        await Assert.ThrowsAsync<LabException>(() => attempts.SubmitAsync(id, "I wrote a script that lists big files.", code));
        Assert.False(File.Exists(mark));

        // Once it has been read with the code it is on screen, and is graded.
        await attempts.ReadScriptAsync(id, code);
        if (ScriptProgram.PowerShell.Find() is null) return;
        await attempts.CheckProgressAsync(id, code);
        Assert.True(File.Exists(mark));
    }

    // Saving needs no code, so everything that reads an attempt must be sure never to run what was saved.
    [Fact]
    public async Task Looking_at_a_task_never_runs_its_script()
    {
        var store = new Store(Path.Combine(_folder, "test.db"));
        var attempts = new AttemptService(store, new ExerciseLibrary(), new VmwareLabs(null!, null!, store, _ => false))
        {
            Key = new ScriptKey(Path.Combine(_folder, "script-code.txt")),
        };
        var id = (await attempts.StartAsync("script-big-files", null, 1, false)).Id;
        // All the script does is leave a file behind, which shows that it ran.
        var mark = Path.Combine(_folder, "ran.txt");
        await attempts.RunScriptAsync(id, new ScriptRequest($"Set-Content -LiteralPath '{mark}' -Value ran\n"));

        Assert.False((await attempts.HealthAsync(id)).Healthy);
        Assert.False((await attempts.LeaveAsync(id)).Healthy);
        await Assert.ThrowsAsync<LabException>(() => attempts.CheckProgressAsync(id));
        await Assert.ThrowsAsync<LabException>(() => attempts.SubmitAsync(id, "I wrote a script that lists big files."));
        Assert.False(File.Exists(mark));
    }
}
