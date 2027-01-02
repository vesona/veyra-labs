using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using VeyraLabs.Api;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Labs.Provisioning;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.RealTools;

namespace VeyraLabs.Tests;

public sealed class RealToolsTests : IDisposable
{
    private const string Id = "rhcsa-two-machines";
    private const string Key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExample veyralabs-lab-key";

    private readonly string _data = Path.Combine(Path.GetTempPath(), "veyralabs-real-" + Guid.NewGuid().ToString("n"));
    private readonly FakeHost _host = new();
    private readonly FakeMachines _machines = new();

    public RealToolsTests()
    {
        Directory.CreateDirectory(Path.Combine(_data, "ssh"));
        File.WriteAllText(KeyPath, "private");
        File.WriteAllText(KeyPath + ".pub", Key + "\n");
    }

    public void Dispose() => TestFolder.Remove(_data);

    private string KeyPath => Path.Combine(_data, "ssh", "veyralabs_ed25519");
    private string VmFolder => Path.Combine(_data, "vms");
    private static RealExercise Exercise => RealExercise.Get(Id);

    private PcCheck Pc => new(_machines, _host, _ => "/usr/bin/ssh-keygen");
    private static RockyKit Kit(string folder = "unused") => new(new RockyImage(new Published(), folder));

    private RealLabs Real()
    {
        var store = new Store(Path.Combine(_data, "veyralabs.db"));
        var labs = new VmwareLabs(_machines, _machines, store, _ => true);
        var image = new UbuntuImage(new Published(), Path.Combine(_data, "images"));
        var provisioner = new Provisioner(labs, _machines, _host, image, null!, store, _ => true, _data, KeyPath);
        provisioner.Save(new(false, VmFolder, new VmLimits(1, 0, 5, 0)));
        return new RealLabs([Kit(Path.Combine(_data, "images")), Routers], provisioner, Pc, labs, _machines, _host, _machines, _data, KeyPath)
        {
            PollInterval = TimeSpan.Zero,
            SetupPolls = 5,
        };
    }

    private string OwnDisc()
    {
        var path = Path.Combine(_data, "rocky.iso");
        File.WriteAllText(path, "rocky");
        return path;
    }

    [Fact]
    public void Every_real_exercise_has_a_kit_and_every_task_a_name()
    {
        Assert.All(RealExercise.All, e => Assert.Contains(e.Kit, new[] { "rocky" }.Concat(LinuxKit.Folders())));
        var tasks = Kit().Tasks;
        Assert.Equal(23, tasks.Length);
        Assert.All(tasks, t =>
        {
            Assert.NotEmpty(t.Title);
            Assert.NotEmpty(t.Area);
        });
        Assert.False(tasks.Single(t => t.Id == "tools-jobs").Restart);
        Assert.Contains(tasks, t => t.Restart);
    }

    [Fact]
    public void The_install_disc_holds_the_key_and_the_whole_kit()
    {
        var disc = Kit().Disc("servera", Key);
        Assert.Equal("CD001", Encoding.ASCII.GetString(disc, 16 * 2048 + 1, 5));
        Assert.Equal("OEMDRV", Encoding.ASCII.GetString(disc, 16 * 2048 + 40, 32).Trim());

        var script = Encoding.UTF8.GetString(disc, 25 * 2048, disc.Length - 25 * 2048).TrimEnd('\0');
        Assert.Contains($"sshkey --username=student \"{Key}\"", script);
        Assert.Contains("install.sh servera --yes", script);
        // The minimal disc lacks it, and the installer stops to ask about a package it cannot find.
        Assert.DoesNotContain("open-vm-tools", script[script.IndexOf("%packages")..script.IndexOf("%end", script.IndexOf("%packages"))]);
        Assert.DoesNotContain("@", script.Split('\n').First(l => l.StartsWith("sshkey")).Replace("veyralabs", ""));
        Assert.DoesNotContain("@ROLE@", script);
        Assert.DoesNotContain("@KIT@", script);
        Assert.DoesNotContain("\r", script);

        // Every file of the kit is written out whole, with nothing a minimal server lacks.
        var files = Regex.Matches(script, "base64 -d > /root/rhcsa-kit/(\\S+) <<'KIT'\n(.*?)\nKIT\n", RegexOptions.Singleline)
            .ToDictionary(m => m.Groups[1].Value, m => Encoding.UTF8.GetString(Convert.FromBase64String(m.Groups[2].Value)));
        Assert.StartsWith("#!/bin/bash", files["install.sh"]);
        Assert.Contains("rhcsa", files.Keys);
        Assert.Contains("serverb/setup-serverb.sh", files.Keys);
        Assert.Equal(Kit().Tasks.Length, files.Keys.Count(f => f.StartsWith("exercises/", StringComparison.Ordinal)));
        Assert.DoesNotContain("tar x", script);
    }

    private static LinuxKit Routers => new("routers", new RockyImage(new Published(), "unused"));

    [Fact]
    public void A_kit_made_of_content_has_its_tasks_and_sends_all_its_files()
    {
        var task = Assert.Single(Routers.Tasks);
        Assert.Equal(("networking", false), (task.Area, task.Restart));

        var script = Routers.Script("check", task.Id);
        var files = Regex.Matches(script, "base64 -d > /opt/veyra/routers/kit/(\\S+) <<'KIT'\n(.*?)\nKIT\n", RegexOptions.Singleline)
            .ToDictionary(m => m.Groups[1].Value, m => Encoding.UTF8.GetString(Convert.FromBase64String(m.Groups[2].Value)));
        Assert.Contains("run.sh", files.Keys);
        Assert.Contains("net/net.clab.yml", files.Keys);
        Assert.EndsWith($"run.sh check {task.Id}\n", script);
        Assert.DoesNotContain("\r", script);
        Assert.All(files.Values, f => Assert.DoesNotContain("\r", f));

        // The image the network is built from is the one the app installs.
        var image = Regex.Match(files[$"exercises/{task.Id}.sh"], "^FRR_IMAGE=(\\S+)$", RegexOptions.Multiline).Groups[1].Value;
        Assert.Contains(GuestSoftware.Get("frr").Install, c => c.EndsWith(image, StringComparison.Ordinal));
    }

    [Fact]
    public void The_disc_of_a_plain_server_holds_the_key_and_nothing_left_to_fill_in()
    {
        var disc = Routers.Disc("netlab", Key);
        var script = Encoding.UTF8.GetString(disc, 25 * 2048, disc.Length - 25 * 2048).TrimEnd('\0');
        Assert.Contains($"sshkey --username=student \"{Key}\"", script);
        Assert.Contains("--hostname=netlab", script);
        Assert.DoesNotContain("@NAME@", script);
        Assert.DoesNotContain("\r", script);
        Assert.Throws<LabException>(() => Routers.Disc("netlab", "ssh-ed25519 AAAA\"\n%post\nrm -rf /"));
    }

    [Fact]
    public void Each_kit_made_of_content_names_its_own_machine()
    {
        var containers = new LinuxKit("containers", new RockyImage(new Published(), "unused"));
        Assert.Equal(("netlab", "containerhost"), (Routers.WorkOn, containers.WorkOn));
        Assert.True(Assert.Single(containers.Tasks).Restart);
    }

    [Fact]
    public void What_the_machine_has_is_read_from_its_answer()
    {
        var programs = RealExercise.Get("real-routers").Programs;
        Assert.Equal(["docker", "containerlab", "frr"], programs.Select(p => p.Id));

        var some = GuestSetup.Read(programs, "have docker 29.1.0\nmissing containerlab\nmissing frr\nfailed\nno space left\n", "ssh x");
        Assert.Equal([true, false, false], some.Lines.Select(l => l.Have));
        Assert.Equal("29.1.0", some.Lines[0].Version);
        Assert.Equal("no space left", some.Problem);
        Assert.False(some.Installing);
        Assert.True(GuestSetup.Read(programs, "installing\nmissing docker\n", "").Installing);

        var script = GuestSetup.InstallScript(some.Lines.Where(l => !l.Have).Select(l => l.Program));
        Assert.DoesNotContain("dnf-plugins-core", script);
        Assert.Contains("docker pull", script);
        Assert.DoesNotContain("\r", script);
    }

    [Fact]
    public async Task Software_is_installed_only_where_it_is_missing_and_the_password_stays_off_the_command_line()
    {
        var real = Real();
        await real.ConnectAsync("real-routers", "192.168.40.128", CancellationToken.None);
        _machines.Commands.Clear();
        _machines.CheckAnswer = new(0, "have docker 29.1.0\nmissing containerlab\nmissing frr\n", "");
        _machines.Inputs.Clear();

        var report = await real.InstallAsync("real-routers", CancellationToken.None);
        Assert.True(report.Installing);
        Assert.Equal("ssh student@192.168.40.128", report.SignIn);
        Assert.All(_machines.Commands, c => Assert.Equal("sudo -k -S -p '' bash -s", c));
        Assert.Equal(2, _machines.Inputs.Count); // a look, then the installation
        Assert.All(_machines.Inputs, i => Assert.StartsWith("student\n", i));
        Assert.Contains("docker pull", _machines.Inputs[1]);
        Assert.DoesNotContain("docker-ce.repo", _machines.Inputs[1]);
    }

    [Fact]
    public void A_task_is_shown_without_the_commands_the_buttons_replace() => Assert.Equal("Find it.",
        RockyKit.Tidy("Preparing...\n\n== A title (tools-jobs) ==\n\nFind it.\n\nWhen you are done, run: sudo rhcsa check tools-jobs\n"));

    [Fact]
    public void A_key_that_could_change_the_install_script_is_refused() =>
        Assert.Throws<LabException>(() => Kit().Disc("servera", "ssh-ed25519 AAAA\"\n%post\nrm -rf /"));

    [Fact]
    public void The_computer_is_checked_before_anything_is_made()
    {
        var limits = new VmLimits();
        var fine = Pc.Check(Exercise, VmFolder, limits, hasSystemDisc: false);
        Assert.Equal("", fine.Blocker);
        Assert.Equal("", fine.Warning);
        Assert.All(fine.Lines, l => Assert.True(l.Ok, l.Label));

        _host.FreeMb = 5000; // the machines fit, but the learner keeps 4.8 GB free
        var tight = Pc.Check(Exercise, VmFolder, limits, false);
        Assert.Equal("", tight.Blocker);
        Assert.Contains("past your memory limit of 4.8 GB kept free", tight.Warning);

        _host.FreeMb = 3000;
        Assert.Contains("Close some programs", Pc.Check(Exercise, VmFolder, limits, false).Blocker);

        _host.FreeMb = 20000;
        _host.DiskFreeMb = 8000;
        Assert.Contains("Free some space", Pc.Check(Exercise, VmFolder, limits, false).Blocker);

        _machines.Installed = false;
        var none = Pc.Check(Exercise, "", limits, false);
        Assert.Contains("VMware Workstation was not found", none.Blocker);
        Assert.Contains(none.Lines, l => !l.Ok && l.Link is not null);
    }

    [Fact]
    public async Task The_app_makes_the_machines_and_grades_on_them()
    {
        var real = Real();
        Assert.Equal("none", real.View(Id).Setup);

        var view = await real.CreateAsync(Id, false, OwnDisc(), CancellationToken.None);
        Assert.Equal("ready", view.Setup);
        Assert.True(view.Made);
        Assert.Equal([20, 20, 5, 5], _host.Disks);
        Assert.Equal(2, _machines.Snapshots);
        Assert.All(view.Machines, vmx =>
        {
            var settings = File.ReadAllText(vmx);
            Assert.Contains("ethernet1.connectionType = \"pvn\"", settings);
            Assert.DoesNotContain("cdrom-image", settings); // the discs are out once installed
        });
        var segments = view.Machines.Select(v => File.ReadAllLines(v).Single(l => l.StartsWith("ethernet1.pvnID"))).Distinct();
        Assert.Single(segments);
        Assert.Contains(_machines.Commands, c => c.EndsWith("systemctl poweroff"));

        // They were shut down for the snapshot. That is said, instead of that they have no address.
        Assert.True((await real.SoftwareAsync(Id, CancellationToken.None)).Off);
        var off = await Assert.ThrowsAnyAsync<LabException>(() => real.CheckAsync(Id, "tools-jobs", CancellationToken.None));
        Assert.Equal("servera is off. Start it first.", off.Message);

        await real.PowerOnAsync(Id, false, CancellationToken.None);
        Assert.False((await real.SoftwareAsync(Id, CancellationToken.None)).Off);
        Assert.Equal(["nogui", "gui"], _machines.Starts.TakeLast(2));

        // Machines that are on need no more room.
        _host.FreeMb = 600;
        await real.PowerOnAsync(Id, false, CancellationToken.None);
        _host.FreeMb = new FakeHost().FreeMb;

        _machines.CheckAnswer = new(1, "ok  the job is running\nNO  it has ended\n\nNOT YET: 1 of 2 checks failed.\n", "");
        var failed = await real.CheckAsync(Id, "tools-jobs", CancellationToken.None);
        Assert.False(failed.Passed);
        Assert.Equal([new("the job is running", true), new("it has ended", false)], failed.Checks);
        Assert.StartsWith("NOT YET", failed.Text);

        _machines.CheckAnswer = new(0, "ok  the job is running\n\nPASS in 2 min 3 s\n", "");
        Assert.True((await real.CheckAsync(Id, "tools-jobs", CancellationToken.None)).Passed);
        Assert.True(real.View(Id).Tasks.Single(t => t.Id == "tools-jobs").Passed);
        Assert.Contains("sudo -S -p '' rhcsa check tools-jobs", _machines.Commands);

        // A task name is never put in a command unless the kit has it.
        await Assert.ThrowsAsync<LabException>(() => real.CheckAsync(Id, "x; reboot", CancellationToken.None));

        // Forgetting deletes nothing, and what was passed is kept.
        var forgotten = await real.ForgetAsync(Id);
        Assert.Equal("none", forgotten.Setup);
        Assert.All(view.Machines, vmx => Assert.True(File.Exists(vmx)));
        Assert.Contains(forgotten.Tasks, t => t.Passed);

        // Made again, they go beside the earlier ones.
        var again = await real.CreateAsync(Id, false, OwnDisc(), CancellationToken.None);
        Assert.All(again.Machines, vmx => Assert.DoesNotContain(vmx, view.Machines));
    }

    [Fact]
    public async Task A_machine_whose_tools_VMware_calls_stopped_is_still_found()
    {
        var real = Real();
        _machines.ToolsCalledStopped = true;
        Assert.Equal("ready", (await real.CreateAsync(Id, false, OwnDisc(), CancellationToken.None)).Setup);
    }

    [Fact]
    public async Task An_address_the_caller_cannot_use_does_not_count()
    {
        await _machines.RunAsync(CancellationToken.None, "start", "servera.vmx", "nogui");
        Assert.Equal("192.168.40.130", (await _machines.AddressAsync("servera.vmx", RealLabs.Private, CancellationToken.None)).ToString());
        await Assert.ThrowsAsync<LabException>(() => _machines.AddressAsync("servera.vmx", _ => false, CancellationToken.None));

        // Without VMware, the reason is said instead of a guess about the machine.
        _machines.Installed = false;
        _machines.Trouble = "no address";
        var error = await Assert.ThrowsAsync<LabException>(() => _machines.AddressAsync("servera.vmx", _ => true, CancellationToken.None));
        Assert.Contains("Tools are not running", error.Message);
    }

    [Fact]
    public async Task A_build_that_fails_removes_only_what_it_made()
    {
        var mine = Path.Combine(VmFolder, "veyra-rocky-serverb");
        Directory.CreateDirectory(mine);
        File.WriteAllText(Path.Combine(mine, "keep.txt"), "mine");
        _machines.NeverReady = "servera";

        var real = Real();
        var error = await Assert.ThrowsAsync<LabException>(() => real.CreateAsync(Id, false, OwnDisc(), CancellationToken.None));
        Assert.Contains("servera", error.Message);
        Assert.True(File.Exists(Path.Combine(mine, "keep.txt")));

        // The first machine had finished. It stays, and the next try only makes the other one, on the same network.
        var serverb = Path.Combine(VmFolder, "veyra-rocky-serverb-2");
        Assert.Equal([mine, serverb], Directory.GetDirectories(VmFolder).Order());
        Assert.Equal("interrupted", real.View(Id).Setup);

        _machines.NeverReady = "none";
        var starts = _machines.Starts.Count;
        var view = await real.CreateAsync(Id, false, OwnDisc(), CancellationToken.None);
        Assert.Equal("ready", view.Setup);
        Assert.Equal(starts + 1, _machines.Starts.Count);
        Assert.Equal([serverb, Path.Combine(VmFolder, "veyra-rocky-servera")], view.Machines.Select(Path.GetDirectoryName));
        Assert.Single(view.Machines.Select(MachineFile.Segment).Distinct());
    }

    [Theory]
    [InlineData("no address")]
    [InlineData("no address after the restart")]
    [InlineData("no sign-in")]
    [InlineData("does not shut down")]
    [InlineData("no snapshot")]
    public async Task A_machine_that_may_have_installed_is_never_deleted(string trouble)
    {
        _machines.Trouble = trouble;
        var real = Real();
        var error = await Assert.ThrowsAsync<LabException>(() => real.CreateAsync(Id, false, OwnDisc(), CancellationToken.None));
        Assert.Contains("veyra-rocky-servera was kept", error.Message);

        var view = real.View(Id);
        Assert.Equal("interrupted", view.Setup);
        Assert.Equal(2, view.Machines.Length);
        Assert.All(view.Machines, vmx => Assert.True(File.Exists(vmx)));

        // A look at it shows that it works, so its address is enough to go on with it.
        _machines.Trouble = "";
        Assert.Equal("ready", (await real.ConnectAsync(Id, "192.168.40.130", CancellationToken.None)).Setup);
    }

    [Fact]
    public async Task A_limit_stops_the_build_until_the_learner_allows_it()
    {
        _host.FreeMb = 4700;
        var real = Real();
        var error = await Assert.ThrowsAsync<LabException>(() => real.CreateAsync(Id, false, OwnDisc(), CancellationToken.None));
        Assert.Equal(VmPolicy.LimitStatus, error.Status);
        Assert.Empty(_host.Disks);
        Assert.Equal("ready", (await real.CreateAsync(Id, true, OwnDisc(), CancellationToken.None)).Setup);
    }

    [Fact]
    public async Task Machines_start_only_when_their_memory_is_free()
    {
        var real = Real();
        await real.CreateAsync(Id, false, OwnDisc(), CancellationToken.None);
        var before = _machines.Starts.Count;

        _host.FreeMb = 4000;
        var full = await Assert.ThrowsAsync<LabException>(() => real.PowerOnAsync(Id, true, CancellationToken.None));
        Assert.Contains("Close some programs first", full.Message);

        _host.FreeMb = 4700;
        var limit = await Assert.ThrowsAsync<LabException>(() => real.PowerOnAsync(Id, false, CancellationToken.None));
        Assert.Equal(VmPolicy.LimitStatus, limit.Status);
        Assert.Equal(before, _machines.Starts.Count);

        await real.PowerOnAsync(Id, true, CancellationToken.None);
        Assert.Equal(before + 2, _machines.Starts.Count);
    }

    [Fact]
    public async Task A_hand_made_machine_is_reached_only_on_your_own_network()
    {
        var real = Real();
        foreach (var address in (string[])["8.8.8.8", "127.0.0.1", "example.com", ""])
            await Assert.ThrowsAsync<LabException>(() => real.ConnectAsync(Id, address, CancellationToken.None));
        Assert.Empty(_machines.Commands);

        var view = await real.ConnectAsync(Id, "192.168.40.128", CancellationToken.None);
        Assert.Equal("ready", view.Setup);
        Assert.False(view.Made);
        Assert.Contains(Key, view.KeyCommand);
        // The app starts and changes no machine it did not make.
        await Assert.ThrowsAsync<LabException>(() => real.PowerOnAsync(Id, false, CancellationToken.None));
        Assert.Empty(_machines.Starts);
    }

    [Fact]
    public async Task The_exercise_is_in_find_practice_and_its_disc_can_be_downloaded()
    {
        using var app = new AppFactory();
        var http = app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });
        var listed = await http.GetFromJsonAsync("/api/practice", PracticeJson.Default.PracticeView);
        var item = Assert.Single(listed!.Items, i => i.From == "machines" && i.Id == Id);
        Assert.Equal(("vm", $"/real/{Id}", "rocky"), (item.Needs, item.To, item.Os));

        var view = await http.GetFromJsonAsync($"/api/real/{Id}", RealToolsJson.Default.RealView);
        Assert.Equal(23, view!.Tasks.Length);
        Assert.Equal(HttpStatusCode.BadRequest, (await http.PostAsJsonAsync($"/api/real/{Id}/create", new { confirmed = false })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync($"/api/real/{Id}/disc/other")).StatusCode);
    }

    private sealed class Published : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            var sum = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes("an iso")));
            var text = request.RequestUri!.AbsolutePath.EndsWith("CHECKSUM")
                ? $"# {RockyImage.FileName}: 6 bytes\nSHA256 ({RockyImage.FileName}) = {sum}\n"
                : "an iso";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(text) });
        }
    }

    [Fact]
    public async Task The_system_image_is_checked_against_the_published_checksum()
    {
        var image = new RockyImage(new Published(), Path.Combine(_data, "images"));
        await image.DownloadAsync(_ => { }, CancellationToken.None);
        await image.VerifyAsync(CancellationToken.None);
        Assert.Equal("an iso", File.ReadAllText(image.FilePath));
    }

    private sealed class FakeHost : IVmHost
    {
        public long FreeMb = 20000, DiskFreeMb = 800_000;
        public List<int> Disks { get; } = [];
        public HostMemory Memory() => new(32768, FreeMb);
        public int Processors => 16;
        public HostDisk Disk(string folder) => new(1_000_000, DiskFreeMb);
        public string DefaultVmFolder => Path.GetTempPath();
        public string? MissingTool => null;
        public bool CanMakeDisks => true;
        public Task ImportAsync(string ova, string vmx, CancellationToken cancel) => throw new NotSupportedException();
        public Task GrowDiskAsync(string vmdk, int gigabytes, CancellationToken cancel) => throw new NotSupportedException();

        public Task CreateDiskAsync(string vmdk, int gigabytes, CancellationToken cancel)
        {
            Disks.Add(gigabytes);
            File.WriteAllText(vmdk, "disk");
            return Task.CompletedTask;
        }
    }

    /// <summary>VMware and the machines in one: a started machine runs until it is told to power off.</summary>
    private sealed class FakeMachines : IVmrun, ISshConnector, ISshConnection
    {
        private readonly List<string> _running = [];
        private string _latest = "";
        public bool Installed = true;
        public bool ToolsCalledStopped;
        public string NeverReady = "none";
        /// <summary>What goes wrong with servera, after serverb went well.</summary>
        public string Trouble = "";
        private bool Has(string trouble) => Trouble.StartsWith(trouble, StringComparison.Ordinal) && _latest.Contains("servera");
        private int _looks;
        public int Snapshots;
        public List<string> Starts { get; } = [];
        public List<string> Commands { get; } = [];
        public List<string> Inputs { get; } = [];
        public SshResult CheckAnswer = new(0, "", "");
        public bool Available => Installed;
        public string Fingerprint => "SHA256:fake";

        public Task<string> RunAsync(CancellationToken cancel, params string[] args)
        {
            var output = "";
            switch (args[0])
            {
                case "start":
                    Starts.Add(args[2]);
                    _latest = args[1];
                    if (!_running.Contains(_latest)) _running.Add(_latest);
                    break;
                case "stop": _running.Remove(args[1]); break;
                case "list": output = $"Total running VMs: {_running.Count}\n{string.Join('\n', _running)}\n"; break;
                case "getGuestIPAddress" or "readVariable" when Has("no address") && !(Trouble.EndsWith("restart") && _looks++ == 0):
                    throw new LabException("The VMware Tools are not running.");
                case "snapshot" when Has("no snapshot"): throw new LabException("The disk is full.");
                case "getGuestIPAddress" when ToolsCalledStopped: throw new LabException("The VMware Tools are not running.");
                case "getGuestIPAddress" or "readVariable": output = "192.168.40.130\n"; break;
                case "snapshot": Snapshots++; break;
            }
            return Task.FromResult(output);
        }

        public Task<ISshConnection> ConnectAsync(SshTarget target, CancellationToken cancel) =>
            Has("no sign-in") ? throw new LabException("The machine did not answer.") : Task.FromResult<ISshConnection>(this);

        public Task<SshResult> RunAsync(string command, CancellationToken cancel, string? input = null)
        {
            Commands.Add(command);
            if (input is not null) Inputs.Add(input);
            if (command.StartsWith("sudo -k")) return Task.FromResult(CheckAnswer);
            if (command.EndsWith("systemctl poweroff") && !Has("does not shut down")) _running.Remove(_latest);
            if (command.StartsWith("test -f /etc/veyra-lab.conf")) return Result(0);
            if (command.StartsWith("test -f /etc/rhcsa-kit.conf")) return Result(_latest.Contains(NeverReady) || Has("no address after") ? 1 : 0);
            return Task.FromResult(command.Contains("rhcsa check") ? CheckAnswer : new SshResult(0, "", ""));
        }

        private static Task<SshResult> Result(int code) => Task.FromResult(new SshResult(code, "", ""));
        public ITerminalSession OpenShell(int columns, int rows, Action<string> output, Action closed) => throw new NotSupportedException();
        public void Dispose() { }
    }
}
