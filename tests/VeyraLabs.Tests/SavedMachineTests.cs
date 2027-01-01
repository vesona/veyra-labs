using System.Text.Json;
using Microsoft.Data.Sqlite;
using VeyraLabs.Api;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Services;
using SimState = Veyra.Labs.Simulated.SimState;

namespace VeyraLabs.Tests;

public sealed class SavedMachineTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("veyralabs-sims-").FullName;
    private readonly ExerciseLibrary _library = new();

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        Directory.Delete(_directory, true);
    }

    private string Database => Path.Combine(_directory, "veyralabs.db");

    private AttemptService Service(Store store) => new(store, _library, new VmwareLabs(null!, null!, store, _ => false));

    private async Task<List<string>> Start(Store store, int many)
    {
        var attempts = Service(store);
        var ids = new List<string>();
        foreach (var exercise in _library.Offering.Where(e => e.Os == "rocky" && Needs.Of(e) != Needs.Vm && e.Exam is null && e.Script is null)
                     .OrderBy(e => e.Id, StringComparer.Ordinal).Take(many))
        {
            var id = (await attempts.StartAsync(exercise.Id, null, 1, false)).Id;
            using var terminal = await attempts.Terminal(id).OpenTerminalAsync(120, 30, _ => { }, () => { }, CancellationToken.None);
            terminal.Write("echo a note > notes.txt\r");
            ids.Add(id);
        }
        return ids;
    }

    private static string Json(SimState state) => JsonSerializer.Serialize(state, AppJson.Default.SimState);

    private long Count(string sql)
    {
        using var db = new SqliteConnection($"Data Source={Database};Pooling=False");
        db.Open();
        using var command = db.CreateCommand();
        command.CommandText = sql;
        return Convert.ToInt64(command.ExecuteScalar());
    }

    // As versions up to 0.6.7 wrote them.
    private void SaveAsBefore(string id, string json)
    {
        using var db = new SqliteConnection($"Data Source={Database};Pooling=False");
        db.Open();
        using var command = db.CreateCommand();
        command.CommandText = "DELETE FROM sim_saves WHERE attempt_id=$a; INSERT INTO sim_states VALUES($a,$j)";
        command.Parameters.AddWithValue("$a", id);
        command.Parameters.AddWithValue("$j", json);
        command.ExecuteNonQuery();
    }

    [Fact]
    public async Task Servers_saved_by_an_earlier_version_are_packed_and_open_as_they_were_left()
    {
        var store = new Store(Database);
        var ids = await Start(store, 6);
        var saved = ids.ToDictionary(id => id, id => Json(store.FindSim(id)!));
        foreach (var (id, json) in saved) SaveAsBefore(id, json);
        Count("DELETE FROM sim_bases");
        store.Compact();
        var before = new FileInfo(Database).Length;

        var upgraded = new Store(Database);
        Service(upgraded).CloseOrphans();

        Assert.Equal(0, Count("SELECT COUNT(*) FROM sim_states"));
        Assert.All(ids, id => Assert.Equal(saved[id], Json(upgraded.FindSim(id)!)));
        Assert.All(ids, id => Assert.Equal("active", upgraded.FindAttempt(id)!.Status));
        Assert.True(new FileInfo(Database).Length < before / 5, $"{before} became {new FileInfo(Database).Length}");
    }

    [Fact]
    public async Task Each_further_server_takes_little_room()
    {
        var store = new Store(Database);
        var ids = await Start(store, 30);

        Assert.Equal(1, Count("SELECT COUNT(*) FROM sim_bases"));
        Assert.True(Count("SELECT MAX(LENGTH(data)) FROM sim_saves") < 40 * 1024);
        Assert.True(Count("SELECT SUM(LENGTH(data)) FROM sim_saves") < 30 * 20 * 1024);
        // Saving again keeps the same base and gives back the same server.
        var state = store.FindSim(ids[0])!;
        store.SaveSim(ids[0], state);
        Assert.Equal(Json(state), Json(new Store(Database).FindSim(ids[0])!));
    }

    [Fact]
    public async Task Deleting_saved_servers_also_removes_the_base_they_were_compared_with()
    {
        var store = new Store(Database);
        var ids = await Start(store, 2);

        store.DeleteSim(ids[0]);
        store.DropUnusedBases();
        Assert.NotNull(store.FindSim(ids[1]));
        store.DeleteSim(ids[1]);
        store.DropUnusedBases();

        Assert.Equal(0, Count("SELECT COUNT(*) FROM sim_bases"));
        Assert.NotNull(store.FindSim((await Start(store, 1))[0]));
    }

    [Fact]
    public void A_server_takes_hardly_any_room_against_itself()
    {
        var machine = new byte[100_000];
        new Random(1).NextBytes(machine);

        var packed = SavedMachine.Pack(machine, machine);

        Assert.True(packed.Length < 1000, $"{packed.Length}");
        Assert.Equal(machine, SavedMachine.Unpack(packed, machine.Length, machine.ToArray()));
    }

    [Fact]
    public void A_damaged_server_is_noticed()
    {
        var packed = SavedMachine.Pack("the server as it was left, and as it was left"u8.ToArray());
        packed[^6] ^= 1;

        Assert.Throws<InvalidDataException>(() => SavedMachine.Unpack(packed, 45));
    }
}
