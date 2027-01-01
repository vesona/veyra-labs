using System.Text.Json;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Data;

// The night office racks.
public sealed partial class Store
{
    public RackState? FindRack(string server) => Query("SELECT json FROM night_racks WHERE server=$s",
        r => JsonSerializer.Deserialize(r.GetString(0), AppJson.Default.RackState), ("$s", server)).FirstOrDefault();

    public void SaveRack(string server, RackState state) => Execute(
        "INSERT INTO night_racks VALUES($s,$j) ON CONFLICT(server) DO UPDATE SET json=$j",
        ("$s", server), ("$j", JsonSerializer.Serialize(state, AppJson.Default.RackState)));

    public void DeleteRack(string server) => Execute("DELETE FROM night_racks WHERE server=$s", ("$s", server));
}
