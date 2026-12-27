using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Data;

// Real VMs and the long jobs run on them.
public sealed partial class Store
{
    /// <summary>Keeps a finished job. Only the newest two hundred are kept.</summary>
    public void SaveJob(Services.Job j)
    {
        Execute("INSERT OR REPLACE INTO jobs VALUES($id,$t,$d,$s,$a,$e,$x)", ("$id", j.Id), ("$t", j.Title), ("$d", j.Detail),
            ("$s", j.Step), ("$a", Text(j.StartedAt)), ("$e", Text(j.EndedAt!.Value)), ("$x", j.Error));
        Execute("DELETE FROM jobs WHERE id NOT IN (SELECT id FROM jobs ORDER BY ended_at DESC LIMIT 200)");
    }

    public List<Services.Job> Jobs(int count) => Query("SELECT * FROM jobs ORDER BY ended_at DESC LIMIT $n",
        r => new Services.Job(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), Time(r.GetString(4)), Time(r.GetString(5)), r.GetString(6)), ("$n", count));

    public void SaveLab(LabRecord l)
    {
        Execute("INSERT INTO labs VALUES($id,$name,$vmx,$host,$port,$user,$key,$fp,$mid,$uuid,$at)",
            ("$id", l.Id), ("$name", l.Name), ("$vmx", l.VmxPath), ("$host", l.Host), ("$port", l.Port), ("$user", l.User),
            ("$key", l.KeyPath), ("$fp", l.Fingerprint), ("$mid", l.MachineId), ("$uuid", l.BiosUuid), ("$at", Text(l.RegisteredAt)));
        if (l.Os != OperatingSystems.Linux) Execute("INSERT OR REPLACE INTO lab_systems VALUES($id,$os)", ("$id", l.Id), ("$os", l.Os));
    }

    public void DeleteLab(string id) => Execute("DELETE FROM labs WHERE id=$id; DELETE FROM lab_systems WHERE lab_id=$id", ("$id", id));

    public List<LabRecord> Labs() => Query("SELECT labs.*, IFNULL(s.os, 'linux') FROM labs LEFT JOIN lab_systems s ON s.lab_id = labs.id ORDER BY registered_at", r => new LabRecord(
        r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetInt32(4), r.GetString(5), r.GetString(6),
        r.GetString(7), r.GetString(8), r.GetString(9), Time(r.GetString(10))) { Os = r.GetString(11) });
}
