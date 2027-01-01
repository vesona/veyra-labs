using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace VeyraLabs.Api.Data;

// The saved simulated servers, packed as SavedMachine describes. sim_states is where versions up to 0.6.7 kept them as
// plain text. A row there is newer than a packed one, so it is read first.
public sealed partial class Store
{
    // A server that packs to more than this against every base becomes a base of its own. One that shares a base packs to
    // a few dozen KB at most, and one compared with an unrelated base stays well above.
    private const int FarFromBase = 40 * 1024;

    // Only the newest are tried, so that saving stays quick however many there are.
    private const int BasesTried = 3;

    // Bases never change, so each is unpacked once.
    private readonly ConcurrentDictionary<long, byte[]> _bases = new();

    // A base is chosen and then written down. Nothing may remove it in between.
    private readonly Lock _sims = new();

    public void SaveSim(string attemptId, SimState state, bool wait = true)
    {
        var machine = JsonSerializer.SerializeToUtf8Bytes(state, AppJson.Default.SimState);
        lock (_sims)
        {
            var (basis, packed) = PackAgainstBase(attemptId, machine);
            Write(attemptId, basis, machine.Length, packed, wait);
        }
    }

    private void Write(string attemptId, long basis, int length, byte[] packed, bool wait) => Execute(wait, """
        INSERT INTO sim_saves VALUES($a,$b,$n,$d) ON CONFLICT(attempt_id) DO UPDATE SET base_id=$b, length=$n, data=$d;
        DELETE FROM sim_states WHERE attempt_id=$a
        """, [("$a", attemptId), ("$b", basis), ("$n", length), ("$d", packed)]);

    // An attempt keeps the base it started with. A new one takes the closest of the newest, or starts a base.
    private (long Base, byte[] Packed) PackAgainstBase(string attemptId, byte[] machine)
    {
        var own = Query("SELECT base_id FROM sim_saves WHERE attempt_id=$a", r => r.GetInt64(0), ("$a", attemptId));
        if (own.Count > 0) return (own[0], SavedMachine.Pack(machine, Base(own[0])));

        foreach (var id in Query("SELECT id FROM sim_bases ORDER BY id DESC LIMIT $n", r => r.GetInt64(0), ("$n", BasesTried)))
        {
            var close = SavedMachine.Pack(machine, Base(id));
            if (close.Length <= FarFromBase) return (id, close);
        }
        var added = Query("INSERT INTO sim_bases(length, data) VALUES($n,$d) RETURNING id", r => r.GetInt64(0),
            ("$n", machine.Length), ("$d", SavedMachine.Pack(machine)))[0];
        _bases[added] = machine;
        return (added, SavedMachine.Pack(machine, machine));
    }

    private byte[] Base(long id) => _bases.GetOrAdd(id, key => Query("SELECT data, length FROM sim_bases WHERE id=$i",
        r => SavedMachine.Unpack((byte[])r[0], r.GetInt32(1)), ("$i", key))[0]);

    public SimState? FindSim(string attemptId)
    {
        var plain = Query("SELECT json FROM sim_states WHERE attempt_id=$a",
            r => JsonSerializer.Deserialize(r.GetString(0), AppJson.Default.SimState), ("$a", attemptId)).FirstOrDefault();
        if (plain is not null) return plain;
        lock (_sims)
        {
            return PackedMachine(attemptId) is { } machine ? JsonSerializer.Deserialize(machine, AppJson.Default.SimState) : null;
        }
    }

    private byte[]? PackedMachine(string attemptId) => Query("SELECT base_id, length, data FROM sim_saves WHERE attempt_id=$a",
        r => SavedMachine.Unpack((byte[])r[2], r.GetInt32(1), Base(r.GetInt64(0))), ("$a", attemptId)).FirstOrDefault();

    public HashSet<string> SimIds() => [.. Query("SELECT attempt_id FROM sim_saves UNION SELECT attempt_id FROM sim_states", r => r.GetString(0))];

    public void DeleteSim(string attemptId) => Execute(
        "DELETE FROM sim_saves WHERE attempt_id=$a; DELETE FROM sim_states WHERE attempt_id=$a", ("$a", attemptId));

    /// <summary>
    /// Packs the servers an earlier version saved. Each is unpacked again and compared byte for byte before its plain copy
    /// is removed, and one that cannot be packed stays as it was. The file is then written anew, so that it shrinks too.
    /// </summary>
    public void PackEarlierSims()
    {
        var packed = 0;
        lock (_sims)
        {
            foreach (var id in Query("SELECT attempt_id FROM sim_states", r => r.GetString(0)))
            {
                try
                {
                    var text = Query("SELECT json FROM sim_states WHERE attempt_id=$a", r => r.GetString(0), ("$a", id))[0];
                    var machine = System.Text.Encoding.UTF8.GetBytes(text);
                    var (basis, data) = PackAgainstBase(id, machine);
                    if (!SavedMachine.Unpack(data, machine.Length, Base(basis)).AsSpan().SequenceEqual(machine)) continue;
                    Write(id, basis, machine.Length, data, wait: true);
                    packed++;
                }
                catch (Exception e) when (e is InvalidDataException or IOException or SqliteException)
                {
                    // The plain copy is still there and still read.
                }
            }
        }
        if (packed == 0) return;
        try { Compact(); }
        catch (SqliteException) { /* The room is used again by later saves. */ }
    }

    /// <summary>Removes the bases no saved server needs, after history was deleted.</summary>
    public void DropUnusedBases()
    {
        lock (_sims)
        {
            Execute("DELETE FROM sim_bases WHERE id NOT IN (SELECT base_id FROM sim_saves)");
            _bases.Clear();
        }
    }
}
