using VeyraLabs.Api;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Tests;

public sealed class RhcsaSoftwareTests
{
    private static readonly ExerciseLibrary Library = new() { Chosen = () => "rocky" };

    public static TheoryData<string> Tasks() => [.. Library.All.Where(d => d.Id.StartsWith("rhcsa-software-", StringComparison.Ordinal)).Select(d => d.Id)];

    private static (ExerciseDefinition Exercise, SimulatedLab Lab) Start(string id)
    {
        var exercise = ExerciseLibrary.Instantiate(Library.Find(id)!, 1);
        var lab = new SimulatedLab();
        foreach (var step in exercise.Operations) lab.Machine.Apply(step);
        return (exercise, lab);
    }

    private static async Task<Dictionary<string, bool>> Check(SimulatedLab lab, ExerciseDefinition exercise)
    {
        var catalog = OperatingSystems.Get("rocky").Catalog;
        var probes = exercise.Checks.Select(c => catalog.Probe(c.Condition)).ToArray();
        var outputs = await lab.RunChecksAsync(probes.Select(p => p.Command).ToArray(), CancellationToken.None);
        return probes.Select((p, i) => (exercise.Checks[i].Id, p.Passes(outputs[i]))).ToDictionary();
    }

    private static void Type(SimCommands shell, IEnumerable<string> lines)
    {
        foreach (var line in lines)
        {
            var result = shell.Run(line);
            Assert.True(result.Code == 0, line + ": " + result.Output + result.Error);
        }
    }

    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task Starts_unsolved_and_its_solution_solves_it(string id)
    {
        var (exercise, lab) = Start(id);
        var catalog = OperatingSystems.Get("rocky").Catalog;
        Assert.All(exercise.Operations, step => catalog.ToScript(step));
        var before = await Check(lab, exercise);
        Assert.All(exercise.Checks, c => Assert.True(c.Collateral == before[c.Id], "before: " + c.Id));
        // A saved and reloaded machine behaves the same.
        var reloaded = new SimulatedLab();
        reloaded.Machine.Import(lab.Machine.Export());
        Type(new SimCommands(reloaded.Machine), exercise.Solution);
        Assert.All(await Check(reloaded, exercise), c => Assert.True(c.Value, "after: " + c.Key));
    }

    [Theory]
    [InlineData("install-remove", "sudo dnf -y install tree zsh|sudo rpm -e nmap-ncat")]
    [InlineData("local-repo", "sudo dnf config-manager --add-repo file:///mnt/disc/BaseOS|sudo dnf config-manager --add-repo file:///mnt/disc/AppStream|sudo rpm --import /etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-10|sudo yum install zsh wget -y")]
    [InlineData("web-repo", "sudo dnf config-manager --add-repo http://repo.lab.example.com/rocky/BaseOS|sudo dnf config-manager --add-repo http://repo.lab.example.com/rocky/AppStream|sudo rpm --import http://repo.lab.example.com/RPM-GPG-KEY-Rocky-10|sudo dnf install -y tmux bind-utils")]
    [InlineData("local-rpm", "sudo rpm -ivh /opt/packages/*.rpm")]
    [InlineData("update", "sudo dnf upgrade -y expat")]
    [InlineData("group", "sudo dnf install -y @\"Security Tools\"")]
    [InlineData("flatpak-system", "sudo dnf install flatpak -y|sudo flatpak remote-add --if-not-exists lab http://repo.lab.example.com/flatpak/lab.flatpakrepo|sudo flatpak install -y org.example.Notes")]
    [InlineData("flatpak-cleanup", "sudo flatpak remote-delete --force oldapps|sudo flatpak uninstall -y --all")]
    public async Task Another_way_also_passes(string name, string lines)
    {
        var (exercise, lab) = Start("rhcsa-software-" + name);
        Type(new SimCommands(lab.Machine), lines.Split('|'));
        Assert.All(await Check(lab, exercise), c => Assert.True(c.Value, c.Key));
    }

    [Theory]
    // Used once from the command line, so no repository is left behind.
    [InlineData("local-repo", "sudo dnf -y --repofrompath=a,file:///mnt/disc/BaseOS --repofrompath=b,file:///mnt/disc/AppStream --repo=a --repo=b --nogpgcheck install zsh wget", "baseos")]
    [InlineData("local-repo", "sudo dnf config-manager --add-repo file:///mnt/disc/BaseOS|sudo dnf config-manager --add-repo file:///mnt/disc/AppStream|sudo dnf -y --nogpgcheck install zsh wget", "appstream")]
    [InlineData("find-command", "sudo dnf install -y lsof", "dig")]
    [InlineData("flatpak-user", "sudo flatpak remote-add --no-gpg-verify personal http://repo.lab.example.com/flatpak|sudo flatpak install -y personal org.example.Calculator", "app")]
    [InlineData("flatpak-cleanup", "sudo flatpak uninstall -y org.example.Timer|sudo flatpak remote-delete --force oldapps", "runtime")]
    [InlineData("new-developer", "sudo useradd noa", "account")]
    public async Task A_wrong_way_is_refused(string name, string lines, string fails)
    {
        var (exercise, lab) = Start("rhcsa-software-" + name);
        Type(new SimCommands(lab.Machine), lines.Split('|'));
        Assert.False((await Check(lab, exercise))[fails]);
    }

    [Fact]
    public async Task At_a_terminal_dnf_asks_before_it_installs_and_takes_the_answer_from_the_next_line()
    {
        var (_, lab) = Start("rhcsa-software-find-command");
        var screen = new System.Text.StringBuilder();
        using var terminal = await lab.OpenTerminalAsync(100, 40, text => screen.Append(text), () => { }, CancellationToken.None);
        string Typed(string line)
        {
            screen.Clear();
            terminal.Write(line + "\r");
            return screen.ToString();
        }
        Assert.EndsWith("Is this ok [y/N]: ", Typed("sudo dnf install tree"));
        Assert.Contains("Operation aborted", Typed("n"));
        Typed("sudo dnf install tree");
        // The first install from a signed repository also asks about its key.
        Assert.Contains("Importing GPG key", Typed("y"));
        Assert.Contains("Complete!", Typed("y"));
        Assert.Contains("tree-2.1.0-8.el10.x86_64", Typed("rpm -q tree"));
        Typed("sudo dnf history undo -y last");
        Assert.Contains("package tree is not installed", Typed("rpm -q tree"));
    }

    [Fact]
    public void Removing_a_server_takes_its_unused_dependencies_and_protected_packages_stay()
    {
        var (_, lab) = Start("rhcsa-software-find-command");
        var shell = new SimCommands(lab.Machine);
        Type(shell, ["sudo dnf install -y httpd", "systemctl cat httpd", "sudo dnf remove -y httpd"]);
        Assert.Equal(1, shell.Run("rpm -q httpd-core").Code);
        Assert.Contains("protected packages", shell.Run("sudo dnf remove -y systemd").Error);
    }
}
