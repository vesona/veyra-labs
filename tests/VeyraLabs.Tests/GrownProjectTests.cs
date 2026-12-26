using Veyra.Labs.Simulated;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

/// <summary>Open projects from an earlier version can still be finished.</summary>
public sealed class GrownProjectTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("veyralabs-upgrade-").FullName;
    private readonly ExerciseLibrary _library = new();
    private readonly Store _store;

    public GrownProjectTests() => _store = new Store(Path.Combine(_directory, "old.sqlite"));

    public void Dispose() => Directory.Delete(_directory, true);

    private AttemptService Attempts() => new(_store, _library, new VmwareLabs(null!, null!, _store, _ => false));

    [Theory]
    [InlineData("project-team-folder", "ls /srv/incoming", "-notes.txt")]
    [InlineData("project-offboard-leaver", "sudo ls /etc/sudoers.d", "priya")]
    public async Task An_open_project_from_before_it_grew_gets_the_new_files_and_keeps_the_work(string project, string look, string added)
    {
        var id = (await Attempts().StartAsync(project, null, 1, false)).Id;

        // The server as version 1 set it up, with some of the learner's own work on it.
        var old = new SimulatedLab();
        var definition = ExerciseLibrary.Instantiate(_library.Find(project)!, 1);
        foreach (var step in definition.Operations.Where(o => o.Op is "install_team" or "install_shared_folder" or "set_folder_access"))
            old.Machine.Apply(step);
        Assert.Equal(0, new SimCommands(old.Machine).Run("sudo groupadd mine").Code);
        _store.SaveSim(id, old.Machine.Export());
        _store.SetExerciseVersion(id, 1);

        Attempts().CloseOrphans();
        Attempts().CloseOrphans(); // a second start adds nothing

        var now = new SimulatedLab();
        now.Machine.Import(_store.FindSim(id)!);
        var shell = new SimCommands(now.Machine);
        Assert.Contains(added, shell.Run(look).Output);
        Assert.Equal(0, shell.Run("getent group mine").Code);
        Assert.Equal(definition.Version, _store.FindAttempt(id)!.ExerciseVersion);
        Assert.Single(_store.Events(id), e => e.Action == "Updated");
    }
}
