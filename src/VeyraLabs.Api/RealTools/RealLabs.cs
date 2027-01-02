using System.Net;
using System.Text.Json;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Labs;
using VeyraLabs.Api.Labs.Provisioning;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.RealTools;

/// <summary>What the app remembers about one exercise's machines.</summary>
/// <param name="Vmx">The machines the app made itself, in the order of the exercise. Empty when set up by hand.</param>
/// <param name="Address">Where the machine to work on is, when it was set up by hand.</param>
/// <param name="Fingerprint">How that machine proves who it is. Null until the app has signed in to it.</param>
/// <param name="Finished">While <paramref name="Building"/>: the machines that are done, by name. A next try uses them again.</param>
public sealed record RealState(string[] Vmx, string Address = "", string? Fingerprint = null, string[]? Passed = null, bool Building = false,
    Dictionary<string, string>? Finished = null)
{
    [System.Text.Json.Serialization.JsonIgnore] public bool Ready => Fingerprint is not null && !Building;
}

/// <summary>A task, and whether it has been passed here.</summary>
public sealed record RealTaskView(string Id, string Title, string Area, bool Restart, bool Passed);

/// <param name="Setup">"none", "building", "interrupted" or "ready".</param>
/// <param name="WorkOn">The machine the learner works on.</param>
/// <param name="KeyCommand">For machines made without this app's disc: lets the app sign in. Empty until there is a key.</param>
public sealed record RealView(RealExercise Exercise, RealTaskView[] Tasks, PcReport Pc, string Setup, bool Made,
    string[] Machines, string Address, string VmFolder, bool SystemDiscHere, string KeyCommand, string WorkOn, GuestSoftware[] Software);

/// <summary>
/// Sets up the machines of a real exercise, by hand or for the learner, and starts and checks its tasks on them.
/// It only ever starts, stops, changes or snapshots a VM it made itself, and it deletes none that installed or may have.
/// </summary>
public sealed class RealLabs(IEnumerable<IRealKit> kits, Provisioner settings, PcCheck pc, VmwareLabs labs, IVmrun vmrun,
    IVmHost host, ISshConnector ssh, string dataDirectory, string keyPath)
{
    public TimeSpan PollInterval { get; init; } = TimeSpan.FromSeconds(5);
    /// <summary>Half an hour: a full install, then packages over the network.</summary>
    public int SetupPolls { get; init; } = 360;

    private readonly SemaphoreSlim _busy = new(1, 1);
    private volatile string _building = "";
    private readonly object _file = new();

    private string StatePath => Path.Combine(dataDirectory, "real-tools.json");

    public IRealKit Kit(RealExercise exercise) => kits.First(k => k.Id == exercise.Kit);

    private Dictionary<string, RealState> All()
    {
        try
        {
            if (File.Exists(StatePath))
                return JsonSerializer.Deserialize(File.ReadAllText(StatePath), RealToolsJson.Default.DictionaryStringRealState) ?? [];
        }
        catch (Exception e) when (e is JsonException or IOException) { }
        return [];
    }

    public RealState? State(string id) => All().GetValueOrDefault(id);

    private void Save(string id, RealState? state)
    {
        lock (_file)
        {
            var all = All();
            if (state is null) all.Remove(id);
            else all[id] = state;
            Directory.CreateDirectory(dataDirectory);
            File.WriteAllText(StatePath + ".new", JsonSerializer.Serialize(all, RealToolsJson.Default.DictionaryStringRealState));
            File.Move(StatePath + ".new", StatePath, overwrite: true);
        }
    }

    /// <summary>The machines the learner set up and connected themselves.</summary>
    public IEnumerable<ConnectedMachine> Connected() =>
        All().Where(s => s.Value.Vmx is not { Length: > 0 } && s.Value.Address is { Length: > 0 })
            .Select(s => new ConnectedMachine(RealExercise.All.FirstOrDefault(e => e.Id == s.Key)?.Title ?? s.Key, s.Value.Address));

    public RealView View(string id)
    {
        var exercise = RealExercise.Get(id);
        var kit = Kit(exercise);
        var state = State(id);
        var chosen = settings.Settings();
        var setup = _building == id ? "building" : state is null ? "none" : state.Building ? "interrupted" : state.Ready ? "ready" : "none";
        var passed = state?.Passed ?? [];
        return new(exercise,
            [.. kit.Tasks.Select(t => new RealTaskView(t.Id, t.Title, t.Area, t.Restart, passed.Contains(t.Id)))],
            pc.Check(exercise, chosen.Folder!, chosen.Limits!, kit.System.Ready),
            setup, state?.Vmx.Length > 0, state?.Vmx ?? [], state?.Address ?? "", chosen.Folder!, kit.System.Ready,
            File.Exists(keyPath + ".pub")
                ? $"""ssh {kit.User}@ADDRESS "mkdir -m 700 -p .ssh; echo '{File.ReadAllText(keyPath + ".pub").Trim()}' >> .ssh/authorized_keys; chmod 600 .ssh/authorized_keys" """.Trim()
                : "",
            kit.WorkOn, exercise.Programs);
    }

    private async Task<string> PublicKeyAsync(CancellationToken cancel)
    {
        if (!File.Exists(keyPath)) await LabApi.MakeKeyAsync(keyPath, cancel);
        return (await File.ReadAllTextAsync(keyPath + ".pub", cancel)).Trim();
    }

    /// <summary>The install disc of one machine, for someone who makes it by hand.</summary>
    public async Task<byte[]> DiscAsync(string id, string machine, CancellationToken cancel)
    {
        var exercise = RealExercise.Get(id);
        if (exercise.Machines.All(m => m.Name != machine)) throw new LabException("Unknown machine.", 404);
        return Kit(exercise).Disc(machine, await PublicKeyAsync(cancel));
    }

    // One thing at a time: a second click must not start a second build, or run two checks over each other.
    private async Task<T> AloneAsync<T>(Func<Task<T>> work)
    {
        if (!await _busy.WaitAsync(0)) throw new LabException("Wait for what is already running to finish.", 409);
        try { return await work(); }
        finally { _busy.Release(); }
    }

    /// <param name="systemDisc">The system's install image, when the learner already has it. Empty downloads it.</param>
    public Task<RealView> CreateAsync(string id, bool overrideLimits, string? systemDisc, CancellationToken cancel) => AloneAsync(async () =>
    {
        var exercise = RealExercise.Get(id);
        var kit = Kit(exercise);
        var chosen = settings.Settings();
        var state = State(id);
        if (state is { Building: false, Vmx.Length: > 0 }) throw new LabException("These machines are already made.", 409);

        var own = LocalPaths.Require((systemDisc ?? "").Trim().Trim('"'));
        if (own.Length > 0 && (!Path.IsPathFullyQualified(own) || !own.EndsWith(".iso", StringComparison.OrdinalIgnoreCase) || !File.Exists(own)))
            throw new LabException("Give the full path of the install disc, a file that ends in .iso.");

        var report = pc.Check(exercise, chosen.Folder!, chosen.Limits!, own.Length > 0 || kit.System.Ready);
        if (report.Blocker.Length > 0) throw new LabException(report.Blocker, 409);
        if (!overrideLimits && report.Warning.Length > 0) throw new LabException(report.Warning, VmPolicy.LimitStatus);

        _building = id;
        try
        {
            var key = await PublicKeyAsync(cancel);
            using var activity = labs.Activity.Begin("Getting ready to make the machines.");
            if (own.Length == 0)
            {
                await kit.System.DownloadAsync(percent => labs.Activity.Step($"Downloading the install disc: {percent}%."), cancel);
                labs.Activity.Step("Checking the install disc.");
                await kit.System.VerifyAsync(cancel);
                own = kit.System.FilePath;
                // A download takes a while, and other programs may have taken the room meanwhile.
                report = pc.Check(exercise, chosen.Folder!, chosen.Limits!, hasSystemDisc: true);
                if (report.Blocker.Length > 0) throw new LabException(report.Blocker, 409);
            }
            await BuildAsync(exercise, kit, chosen.Folder!, own, key, state, cancel);
        }
        finally { _building = ""; }
        return View(id);
    });

    private async Task BuildAsync(RealExercise exercise, IRealKit kit, string root, string systemDisc, string key, RealState? before, CancellationToken cancel)
    {
        var passed = before?.Passed;
        var finished = (before?.Finished ?? []).Where(f => File.Exists(f.Value) && MachineFile.Segment(f.Value) is not null).ToDictionary();
        // Names and folders nobody has: an earlier VM, finished or not, is left as it is. They are made at once, so that
        // what is deleted after a failure is never a folder someone else made in the meantime.
        var folders = exercise.Machines.Select(machine =>
        {
            if (finished.TryGetValue(machine.Name, out var done)) return (machine, Name: "", Folder: "", Vmx: done);
            var name = $"veyra-{kit.Id}-{machine.Name}";
            var free = name;
            for (var i = 2; Directory.Exists(Path.Combine(root, free)); i++) free = $"{name}-{i}";
            Directory.CreateDirectory(Path.Combine(root, free));
            return (machine, Name: free, Folder: Path.Combine(root, free), Vmx: Path.Combine(root, free, free + ".vmx"));
        }).ToArray();
        var segment = finished.Values.Select(MachineFile.Segment).FirstOrDefault() ?? MachineFile.NewSegment();
        var vmx = folders.Select(f => f.Vmx).ToArray();
        // Written first, so that machines left by an app that closed half way are known.
        var fingerprint = before?.Fingerprint;
        void SaveProgress(string[] machines) => Save(exercise.Id, new(machines, Fingerprint: fingerprint, Passed: passed, Building: true, Finished: finished));
        SaveProgress(vmx);
        // A machine that installed, or may have. It is kept, also when what comes after its installation fails.
        string? keep = null;
        try
        {
            foreach (var (machine, name, folder, file) in folders.Where(f => !finished.ContainsKey(f.machine.Name)))
            {
                labs.Activity.Step($"Making {machine.Name}: {machine.Cpus} processors, {machine.MemoryMb} MB memory.");
                for (var i = 0; i < machine.DisksGb.Length; i++)
                    await host.CreateDiskAsync(Path.Combine(folder, MachineFile.Disk(i)), machine.DisksGb[i], cancel);
                var disc = Path.Combine(folder, "kit.iso");
                await File.WriteAllBytesAsync(disc, kit.Disc(machine.Name, key), cancel);
                MachineFile.Write(file, name, kit.GuestOs, machine, systemDisc, disc, segment);
                MadeFiles.Add(dataDirectory, file);

                labs.Activity.Step($"Installing {machine.Name}. This takes about a quarter of an hour.");
                await vmrun.RunAsync(cancel, "start", file, "nogui");
                ISshConnection connection;
                try { connection = await WaitForSetupAsync(kit, machine.Name, file, cancel); }
                catch (UnreachedException) { keep = file; throw; }
                keep = file;
                using (connection)
                {
                    if (machine.Name == kit.WorkOn) fingerprint = connection.Fingerprint;
                    labs.Activity.Step($"Shutting {machine.Name} down for its first snapshot.");
                    await kit.PowerOffAsync(connection, cancel);
                }
                await WaitAsync(async () => !await labs.IsRunningAsync(file, cancel), $"{machine.Name} did not shut down.", cancel);
                MachineFile.RemoveDiscs(file);
                File.Delete(disc);
                await vmrun.RunAsync(cancel, "snapshot", file, VmwareLabs.Snapshot);
                keep = null;
                finished[machine.Name] = file;
                SaveProgress(vmx);
            }
        }
        catch (Exception e)
        {
            string[] kept = [.. finished.Values, .. keep is null ? Array.Empty<string>() : [keep]];
            await DiscardAsync(folders.Where(f => !kept.Contains(f.Vmx)).Select(f => (f.Vmx, f.Folder)));
            // Shown with the setup. A next try uses the finished ones and makes the others anew.
            if (kept.Length > 0) SaveProgress(kept);
            else Save(exercise.Id, passed is null ? null : new([], Passed: passed));
            if (keep is null || e is not LabException) throw;
            throw new LabException($"{e.Message} {Path.GetFileNameWithoutExtension(keep)} was kept. Look at it in VMware.");
        }
        Save(exercise.Id, new(vmx, Fingerprint: fingerprint, Passed: passed));
    }

    /// <summary>Signs in to a new machine once it is ready. Unless its own last word is that it is not, giving up on it is
    /// an <see cref="UnreachedException"/>: it may have installed.</summary>
    private async Task<ISshConnection> WaitForSetupAsync(IRealKit kit, string name, string vmx, CancellationToken cancel)
    {
        var last = "";
        var unfinished = false;
        for (var i = 0; i < SetupPolls; i++)
        {
            await Task.Delay(PollInterval, cancel);
            try
            {
                if (!await labs.IsRunningAsync(vmx, cancel))
                {
                    last = "It turned itself off.";
                    break;
                }
                var address = await vmrun.AddressAsync(vmx, Private, cancel);
                var connection = await ssh.ConnectAsync(new(address.ToString(), 22, kit.User, keyPath, null), cancel);
                unfinished = (await connection.RunAsync(kit.Ready, cancel)).ExitCode != 0;
                if (!unfinished) return connection;
                connection.Dispose();
                last = "It is still installing its packages. Check this computer's internet connection.";
            }
            catch (LabException e) { (last, unfinished) = (e.Message, false); }
        }
        var message = $"{name} did not finish setting itself up in time. {last}";
        throw unfinished ? new LabException(message) : new UnreachedException(message);
    }

    private async Task WaitAsync(Func<Task<bool>> done, string failed, CancellationToken cancel)
    {
        for (var i = 0; i < SetupPolls; i++)
        {
            if (await done()) return;
            await Task.Delay(PollInterval, cancel);
        }
        throw new LabException(failed);
    }

    // Only for folders this build made, so nothing of the learner's is in them.
    private async Task DiscardAsync(IEnumerable<(string Vmx, string Folder)> made)
    {
        foreach (var (vmx, folder) in made)
        {
            if (!Directory.Exists(folder)) continue;
            try { await vmrun.RunAsync(CancellationToken.None, "stop", vmx, "hard"); }
            catch (LabException) { } // it may never have started
            try { Directory.Delete(folder, recursive: true); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }

    /// <summary>A private IPv4 address: the app signs in to practice machines, never to something out on the internet.</summary>
    public static bool Private(IPAddress address) =>
        address.GetAddressBytes() is [var a, var b, _, _] && (a == 10 || (a == 172 && b is >= 16 and <= 31) || (a == 192 && b == 168));

    /// <summary>Signs in to a machine the learner set up, and remembers it.</summary>
    public Task<RealView> ConnectAsync(string id, string? address, CancellationToken cancel) => AloneAsync(async () =>
    {
        var exercise = RealExercise.Get(id);
        var kit = Kit(exercise);
        var state = State(id);
        if (state is { Vmx.Length: > 0, Building: false }) throw new LabException("The app made machines for this. Forget them first.", 409);
        if (!IPAddress.TryParse((address ?? "").Trim(), out var at) || !Private(at))
            throw new LabException("Give the machine's address on your own network, such as 192.168.40.128.");
        if (!File.Exists(keyPath)) throw new LabException("Make the install disc or the key first, so the machine has something to accept.", 409);
        using var connection = await ssh.ConnectAsync(new(at.ToString(), 22, kit.User, keyPath, null), cancel);
        if ((await connection.RunAsync(kit.Ready, cancel)).ExitCode != 0)
            throw new LabException("That machine has not finished its setup. Wait for the line that starts with Done, then try again.", 409);
        Save(id, new([], at.ToString(), connection.Fingerprint, state?.Passed));
        return View(id);
    });

    /// <summary>Forgets the machines. Nothing on the computer is deleted or changed.</summary>
    public Task<RealView> ForgetAsync(string id) => AloneAsync(() =>
    {
        var state = State(RealExercise.Get(id).Id);
        if (state is not null) Save(id, state.Passed is null ? null : new([], Passed: state.Passed));
        return Task.FromResult(View(id));
    });

    private (RealExercise, IRealKit, RealState) Ready(string id)
    {
        var exercise = RealExercise.Get(id);
        var state = State(id);
        return state is { Ready: true } ? (exercise, Kit(exercise), state) : throw new LabException(exercise.Machines.Length == 1 ? "Set up the machine first." : "Set up the machines first.", 409);
    }

    /// <summary>Starts the machines the app made. The one to work on opens in its own window, for its console.</summary>
    public Task<RealView> PowerOnAsync(string id, bool overrideLimits, CancellationToken cancel) => AloneAsync(async () =>
    {
        var (exercise, kit, state) = Ready(id);
        if (state.Vmx.Length == 0) throw new LabException("Start your machines in the program you made them with.", 409);
        var off = new List<(RealMachine Machine, string Vmx)>();
        foreach (var (machine, vmx) in exercise.Machines.Zip(state.Vmx))
        {
            if (!File.Exists(vmx)) throw new LabException($"{machine.Name} is no longer at {vmx}. Forget the machines, then make them again.", 409);
            if (!await labs.IsRunningAsync(vmx, cancel)) off.Add((machine, vmx));
        }
        if (off.Count > 0)
        {
            var room = pc.Memory(off.Sum(m => m.Machine.MemoryMb), settings.Settings().Limits!, off.Count > 1);
            if (room.Blocker.Length > 0) throw new LabException(room.Blocker, 409);
            if (!overrideLimits && room.Warning.Length > 0) throw new LabException(room.Warning, VmPolicy.LimitStatus);
        }
        foreach (var (machine, vmx) in off)
            await vmrun.RunAsync(cancel, "start", vmx, machine.Name == kit.WorkOn ? "gui" : "nogui");
        return View(id);
    });

    /// <summary>The machine to work on is off. Only noticed for one the app made.</summary>
    private sealed class OffException(string machine) : LabException($"{machine} is off. Start it first.", 409);

    private async Task<(ISshConnection, string Address)> WorkAsync(RealExercise exercise, IRealKit kit, RealState state, CancellationToken cancel)
    {
        // A machine the app made may have a new address after each start; its host key shows it is the same one.
        var at = state.Address;
        if (state.Vmx.Length > 0)
        {
            var vmx = state.Vmx[Array.FindIndex(exercise.Machines, m => m.Name == kit.WorkOn)];
            if (!await labs.IsRunningAsync(vmx, cancel)) throw new OffException(kit.WorkOn);
            at = (await vmrun.AddressAsync(vmx, Private, cancel)).ToString();
        }
        return (await ssh.ConnectAsync(new(at, 22, kit.User, keyPath, state.Fingerprint), cancel), at);
    }

    /// <summary>Which of the exercise's programs the machine has. It only reads, so it need not wait its turn.</summary>
    public async Task<SoftwareReport> SoftwareAsync(string id, CancellationToken cancel)
    {
        var (exercise, kit, state) = Ready(id);
        try
        {
            var (machine, address) = await WorkAsync(exercise, kit, state, cancel);
            using var connection = machine;
            return await LookAsync(exercise, kit, connection, address, cancel);
        }
        catch (OffException) { return new([], false, "", "", Off: true); }
    }

    /// <summary>Installs what the machine lacks. It runs on the machine by itself: ask <see cref="SoftwareAsync"/> how far it is.</summary>
    public Task<SoftwareReport> InstallAsync(string id, CancellationToken cancel) => AloneAsync(async () =>
    {
        var (exercise, kit, state) = Ready(id);
        var (machine, address) = await WorkAsync(exercise, kit, state, cancel);
        using var connection = machine;
        var before = await LookAsync(exercise, kit, connection, address, cancel);
        GuestSoftware[] missing = [.. before.Lines.Where(l => !l.Have).Select(l => l.Program)];
        if (before.Installing || missing.Length == 0) return before;
        var ran = await kit.RootAsync(connection, GuestSetup.InstallScript(missing), cancel);
        if (ran.ExitCode != 0) throw new LabException($"The installation could not be started.{LabException.Said("The machine", $"{ran.Output}\n{ran.Error}".Trim())}", 502);
        return before with { Installing = true, Problem = "" };
    });

    private static async Task<SoftwareReport> LookAsync(RealExercise exercise, IRealKit kit, ISshConnection connection, string address, CancellationToken cancel)
    {
        var ran = await kit.RootAsync(connection, GuestSetup.StatusScript(exercise.Programs), cancel);
        if (ran.ExitCode != 0) throw new LabException($"The machine could not be checked.{LabException.Said("The machine", $"{ran.Output}\n{ran.Error}".Trim())}", 502);
        return GuestSetup.Read(exercise.Programs, ran.Output, $"ssh {kit.User}@{address}");
    }

    public Task<RealResult> StartTaskAsync(string id, string task, CancellationToken cancel) => AloneAsync(async () =>
    {
        var (exercise, kit, state) = Ready(id);
        var (machine, _) = await WorkAsync(exercise, kit, state, cancel);
        using var connection = machine;
        return await kit.StartAsync(connection, task, cancel);
    });

    public Task<RealResult> CheckAsync(string id, string task, CancellationToken cancel) => AloneAsync(async () =>
    {
        var (exercise, kit, state) = Ready(id);
        var (machine, _) = await WorkAsync(exercise, kit, state, cancel);
        using var connection = machine;
        var result = await kit.CheckAsync(connection, task, cancel);
        if (result.Passed) Save(id, state with { Passed = [.. (state.Passed ?? []).Append(task).Distinct()] });
        return result;
    });

    public Task<RealView> RestartAsync(string id, CancellationToken cancel) => AloneAsync(async () =>
    {
        var (exercise, kit, state) = Ready(id);
        var (machine, _) = await WorkAsync(exercise, kit, state, cancel);
        using var connection = machine;
        await kit.RestartAsync(connection, cancel);
        return View(id);
    });
}
