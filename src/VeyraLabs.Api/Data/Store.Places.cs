using System.Text.Json;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Data;

// The state of a simulated server and of the night office racks.
public sealed partial class Store
{
    public void SaveSim(string attemptId, SimState state, bool wait = true) => Execute(wait,
        "INSERT INTO sim_states VALUES($a,$j) ON CONFLICT(attempt_id) DO UPDATE SET json=$j",
        [("$a", attemptId), ("$j", JsonSerializer.Serialize(state, AppJson.Default.SimState))]);

    public SimState? FindSim(string attemptId) => Query("SELECT json FROM sim_states WHERE attempt_id=$a",
        r => JsonSerializer.Deserialize(r.GetString(0), AppJson.Default.SimState), ("$a", attemptId)).FirstOrDefault();

    public RackState? FindRack(string server) => Query("SELECT json FROM night_racks WHERE server=$s",
        r => JsonSerializer.Deserialize(r.GetString(0), AppJson.Default.RackState), ("$s", server)).FirstOrDefault();

    public void SaveRack(string server, RackState state) => Execute(
        "INSERT INTO night_racks VALUES($s,$j) ON CONFLICT(server) DO UPDATE SET json=$j",
        ("$s", server), ("$j", JsonSerializer.Serialize(state, AppJson.Default.RackState)));

    public void DeleteRack(string server) => Execute("DELETE FROM night_racks WHERE server=$s", ("$s", server));

    public void DeleteSim(string attemptId) => Execute("DELETE FROM sim_states WHERE attempt_id=$a", ("$a", attemptId));
}
