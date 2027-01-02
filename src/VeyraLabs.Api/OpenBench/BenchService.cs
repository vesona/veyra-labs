using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;
using System.Text.RegularExpressions;
using Veyra.Labs.Bench;
using Veyra.Labs.Simulated;

namespace VeyraLabs.Api.OpenBench;

/// <summary>
/// The one bench of this computer: the rack in memory, its marks, and the setups saved in the data folder. What is in the
/// rack is written down every few seconds and each mark as it is made, so closing the app loses neither. What reaches what
/// is the engine's business.
/// </summary>
public sealed partial class BenchService : IDisposable
{
    public const int MostMarks = 12, MostSetups = 50;
    /// <summary>How often closing the app tries to save the rack.</summary>
    private const int LastTries = 20;
    /// <summary>The folder inside the data folder where the bench keeps its files.</summary>
    public const string FolderName = "bench";
    private const string Ending = ".json.gz";

    private readonly Lock _gate = new();
    private readonly string _folder;
    private readonly List<(int Number, BenchStoredMark Kept)> _marks = [];
    private readonly Timer _saver;
    private SimBench _bench;
    private volatile bool _dirty;
    private int _epoch, _markNumber;
    private string? _name;

    // The setup the rack came from or was saved as, kept for the next start.
    private string? Name
    {
        get => _name;
        set
        {
            _name = value;
            try
            {
                if (value is null) File.Delete(NameFile);
                else
                {
                    Directory.CreateDirectory(_folder);
                    File.WriteAllText(NameFile, value);
                }
            }
            // Only the label is lost when the disk refuses it.
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }
    private string NameFile => Path.Combine(_folder, "name.txt");

    public BenchService(string dataDirectory)
    {
        _folder = Path.Combine(dataDirectory, FolderName);
        _bench = New();
        // A rack that cannot be read any more is left on disk under another name, and an empty one takes its place.
        var now = Path.Combine(_folder, "now" + Ending);
        if (File.Exists(now))
        {
            try { _bench.Import(Read(now, BenchJson.Default.BenchState)); }
            catch (Exception e) when (e is IOException or JsonException or InvalidDataException)
            {
                File.Move(now, now + ".unreadable", overwrite: true);
                _bench = New();
            }
        }
        ReadMarks();
        if (File.Exists(NameFile)) _name = File.ReadAllText(NameFile);
        _saver = new Timer(_ => Keep(), null, TimeSpan.FromSeconds(3), TimeSpan.FromSeconds(3));
    }

    private SimBench New() => new() { Changed = () => _dirty = true };

    public SimulatedLab? Machine(string id) => _bench.Machine(id);

    public BenchView View(long after)
    {
        lock (_gate)
        {
            var nodes = _bench.Nodes;
            return new(_epoch, Name, nodes, _bench.Cables,
                nodes.Where(n => n.Kind == BenchKind.Switch).ToDictionary(n => n.Id, n => _bench.Switch(n.Id)!),
                nodes.Where(n => n.Kind == BenchKind.Router).ToDictionary(n => n.Id, n => _bench.Router(n.Id)!),
                _bench.Addresses(), [.. nodes.Where(n => BenchKind.IsMachine(n.Kind)).Select(n => Glance(n.Id))], _bench.Lines(after),
                [.. _marks.Select(m => new BenchMark(Id(m.Number), m.Kept.At, m.Kept.Label, m.Kept.Own))], Setups(), SimBench.Password);
        }
    }

    // The few lights and bars the front of a machine has room for.
    private BenchFront Glance(string id)
    {
        var desk = Look(id);
        var lights = desk.Units.Where(u => u.Name.EndsWith(".service", StringComparison.Ordinal) && u.Active is "active" or "failed")
            .OrderByDescending(u => u.Active == "failed").ThenByDescending(u => Telling.Contains(Short(u.Name)))
            .Take(5).Select(u => new BenchLight(Short(u.Name), u.Active == "failed")).ToArray();
        return new(id, lights, [.. desk.Disks.Where(d => d.Kib > 0 && !d.Folder.StartsWith("/dev", StringComparison.Ordinal) && !d.Folder.StartsWith("/run", StringComparison.Ordinal)).Take(3).Select(d => new BenchBar(d.Folder, (int)(d.UsedKib * 100 / d.Kib)))]);
    }

    private static readonly string[] Telling = ["nginx", "apache2", "httpd", "ssh", "sshd", "postgresql", "docker", "firewalld", "cron", "crond"];
    private static string Short(string unit) => unit.EndsWith(".service", StringComparison.Ordinal) ? unit[..^8] : unit;

    private DeskMachine Look(string id) => new SimCommands(Lab(id).Machine) { Interactive = false }.Desk();

    private SimulatedLab Lab(string id) => _bench.Machine(id) ?? throw new LabException("That machine is not in the rack.", 404);

    public BenchInside Inside(string id)
    {
        lock (_gate)
        {
            // Compared with the last mark the person made, and otherwise with the oldest one there is.
            var own = _marks.FindLastIndex(m => m.Kept.Own);
            var at = own >= 0 ? own : _marks.Count > 0 ? 0 : -1;
            return new(Look(id), at < 0 ? [] : [.. _bench.ChangedSince(id, _marks[at].Kept.State).Select(c => new BenchChange(c.Path, c.Change))],
                at < 0 ? null : _marks[at].Kept.Label);
        }
    }

    public string Log(string id, string unit)
    {
        if (!UnitName().IsMatch(unit)) throw new LabException("That is not a service.");
        var result = new SimCommands(Lab(id).Machine) { Interactive = false }.Run($"sudo journalctl -u {unit} -n 60 --no-pager");
        return (result.Output + result.Error).TrimEnd();
    }

    [GeneratedRegex(@"\A[\w@.-]{1,80}\z")]
    private static partial Regex UnitName();

    // Changes. Each one says in plain words why it could not be done.

    private void Change(Func<bool> change, string refusal)
    {
        lock (_gate)
        {
            if (!change()) throw new LabException(refusal, 409);
            _dirty = true;
        }
    }

    public void Add(string kind) => Change(() => _bench.Add(kind) is not null,
        BenchKind.IsMachine(kind) ? $"The rack holds {SimBench.MostMachines} machines. Take one out first." : "There is already one in the rack.");
    // A machine goes with its files, so how things were is kept first.
    public void Remove(string id)
    {
        lock (_gate)
        {
            if (_bench.Nodes.All(n => n.Id != id)) throw new LabException("That is not in the rack.", 409);
            Note($"Before taking out {id}", own: false);
            _bench.Remove(id);
            _dirty = true;
        }
    }
    public void Plug(BenchEnd a, BenchEnd b) => Change(() => _bench.Plug(a, b) is not null, "That cable cannot go there. One of the ports is already taken.");
    public void Unplug(string cable) => Change(() => _bench.Unplug(cable), "That cable is already out.");
    public void Configure(string id, SwitchSettings settings) => Change(() => _bench.Configure(id, settings), "The switch cannot take those settings.");
    public void Configure(string id, RouterSettings settings) => Change(() => _bench.Configure(id, settings), "The router cannot take those settings.");

    public void Ask(string from, string to) => Change(() => _bench.Ask(from, to), "Both machines have to be in the rack.");

    public void Mark(string? label)
    {
        lock (_gate)
        {
            if (_bench.Nodes.Length == 0) throw new LabException("The rack is empty. There is nothing to mark yet.", 409);
            label = label?.Trim();
            Note(string.IsNullOrEmpty(label) ? $"Mark {_marks.Count(m => m.Kept.Own) + 1}" : label[..Math.Min(label.Length, 40)], own: true);
        }
    }

    // The oldest mark the app made itself goes first, and a mark of the person's only when there is no other.
    private void Note(string label, bool own)
    {
        var mark = (Number: ++_markNumber, Kept: new BenchStoredMark(DateTime.Now, label, own, _bench.Export()));
        _marks.Add(mark);
        // Without room on the disk the mark still holds until the app closes.
        try { Write(PathOfMark(mark.Number), mark.Kept, BenchJson.Default.BenchStoredMark); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        if (_marks.Count <= MostMarks) return;
        var spare = _marks.FindIndex(m => !m.Kept.Own);
        var gone = spare >= 0 && spare < _marks.Count - 1 ? spare : 0;
        File.Delete(PathOfMark(_marks[gone].Number));
        _marks.RemoveAt(gone);
    }

    private static string Id(int number) => $"m{number}";
    private string PathOfMark(int number) => Path.Combine(_folder, "marks", Id(number) + Ending);

    // A mark that cannot be read any more is left where it is and not shown.
    private void ReadMarks()
    {
        var folder = new DirectoryInfo(Path.Combine(_folder, "marks"));
        if (!folder.Exists) return;
        foreach (var file in folder.GetFiles("m*" + Ending))
        {
            if (!int.TryParse(file.Name[1..^Ending.Length], out var number)) continue;
            _markNumber = Math.Max(_markNumber, number);
            try { _marks.Add((number, Read(file.FullName, BenchJson.Default.BenchStoredMark))); }
            catch (Exception e) when (e is IOException or JsonException or InvalidDataException) { }
        }
        _marks.Sort((a, b) => a.Number.CompareTo(b.Number));
    }

    public void Rewind(string mark)
    {
        lock (_gate)
        {
            var found = _marks.FindIndex(m => Id(m.Number) == mark);
            if (found < 0) throw new LabException("That mark is gone.", 404);
            var kept = _marks[found].Kept;
            Note("Before going back", own: false);
            Put(kept.State);
        }
    }

    public void Clear()
    {
        lock (_gate)
        {
            if (_bench.Nodes.Length == 0) return;
            Note("Before clearing the rack", own: false);
            Name = null;
            Put(new(SimBench.Version, [], [], [], [], []));
        }
    }

    // Machines put back are new ones, so the page is told to open its terminals again.
    private void Put(BenchState state)
    {
        _bench.Import(state);
        _epoch++;
        _dirty = true;
    }

    // Saved setups.

    [GeneratedRegex(@"\A[\p{L}\p{N}][\p{L}\p{N} _-]{0,39}\z")]
    private static partial Regex SetupName();

    private string PathOf(string name) => SetupName().IsMatch(name.Trim()) ? Path.Combine(_folder, "setups", name.Trim() + Ending)
        : throw new LabException("Give the setup a name of up to 40 letters, numbers, spaces and dashes.");

    private BenchSetup[] Setups()
    {
        var folder = new DirectoryInfo(Path.Combine(_folder, "setups"));
        return folder.Exists ? [.. folder.GetFiles("*" + Ending).OrderByDescending(f => f.LastWriteTimeUtc)
            .Select(f => new BenchSetup(f.Name[..^Ending.Length], f.LastWriteTime))] : [];
    }

    public void Save(string name)
    {
        lock (_gate)
        {
            var path = PathOf(name);
            if (_bench.Nodes.Length == 0) throw new LabException("The rack is empty. There is nothing to save yet.", 409);
            if (!File.Exists(path) && Setups().Length >= MostSetups) throw new LabException($"There are {MostSetups} saved setups. Delete one first.", 409);
            Write(path, _bench.Export(), BenchJson.Default.BenchState);
            Name = name.Trim();
        }
    }

    public void Open(string name)
    {
        lock (_gate)
        {
            var path = PathOf(name);
            if (!File.Exists(path)) throw new LabException("That setup is gone.", 404);
            BenchState state;
            try { state = Read(path, BenchJson.Default.BenchState); }
            catch (Exception e) when (e is IOException or JsonException or InvalidDataException) { throw new LabException("That setup cannot be read.", 409); }
            if (_bench.Nodes.Length > 0) Note($"Before opening {name.Trim()}", own: false);
            Put(state);
            Name = name.Trim();
        }
    }

    public void Delete(string name)
    {
        lock (_gate)
        {
            File.Delete(PathOf(name));
            if (Name == name.Trim()) Name = null;
        }
    }

    /// <summary>Empties the rack and deletes everything the bench has written, for "Delete data".</summary>
    public void Forget()
    {
        lock (_gate)
        {
            _marks.Clear();
            _name = null;
            _bench = New();
            _epoch++;
            _dirty = false;
            if (Directory.Exists(_folder)) Directory.Delete(_folder, recursive: true);
        }
    }

    private void Keep()
    {
        lock (_gate)
        {
            if (!_dirty) return;
            _dirty = false;
            // A full or locked disk must not stop the app. The next change tries again.
            try { Write(Path.Combine(_folder, "now" + Ending), _bench.Export(), BenchJson.Default.BenchState); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { _dirty = true; }
        }
    }

    private static T Read<T>(string path, JsonTypeInfo<T> shape)
    {
        using var zip = new GZipStream(File.OpenRead(path), CompressionMode.Decompress);
        return JsonSerializer.Deserialize(zip, shape) ?? throw new InvalidDataException("The file is empty.");
    }

    private static void Write<T>(string path, T content, JsonTypeInfo<T> shape)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var half = path + ".tmp";
        using (var zip = new GZipStream(File.Create(half), CompressionLevel.Fastest))
            JsonSerializer.Serialize(zip, content, shape);
        File.Move(half, path, overwrite: true);
    }

    public void Dispose()
    {
        _saver.Dispose();
        // There is no next change to try again with. A scanner on Windows can hold the file for a moment.
        for (var tries = 1; tries <= LastTries; tries++)
        {
            Keep();
            if (!_dirty) return;
            Thread.Sleep(50);
        }
    }
}
