using System.Text;
using VeyraLabs.Api;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Tests;

/// <summary>The users and groups tasks of the RHCSA practice server, and the commands they are solved with.</summary>
public sealed class RhcsaAccountsTests
{
    private static ExerciseLibrary Library() => new() { Chosen = () => "rocky" };

    public static TheoryData<string> Tasks() => [.. Library().All.Select(d => d.Id).Where(id => id.StartsWith("rhcsa-users-", StringComparison.Ordinal))];

    private static async Task<bool[]> Check(SimulatedLab lab, ExerciseDefinition exercise)
    {
        var probes = exercise.Checks.Select(c => OperatingSystems.Get("rocky").Catalog.Probe(c.Condition)).ToArray();
        var outputs = await lab.RunChecksAsync(probes.Select(p => p.Command).ToArray(), CancellationToken.None);
        return probes.Select((p, i) => p.Passes(outputs[i])).ToArray();
    }

    private static (SimulatedLab Lab, ExerciseDefinition Exercise) Start(string id, int seed = 0)
    {
        var exercise = ExerciseLibrary.Instantiate(Library().Find(id)!, seed);
        var lab = new SimulatedLab();
        foreach (var step in exercise.Operations) lab.Machine.Apply(step);
        return (lab, exercise);
    }

    private static SimCommands.Result Run(SimCommands shell, string line)
    {
        var result = shell.Run(line);
        Assert.True(result.Code == 0, line + ": " + result.Output + result.Error);
        return result;
    }

    private static async Task<string[]> Failing(SimulatedLab lab, ExerciseDefinition exercise) =>
        [.. exercise.Checks.Zip(await Check(lab, exercise)).Where(c => !c.Second).Select(c => c.First.Id)];

    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task Each_starts_unsolved_and_its_solution_solves_it(string id)
    {
        for (var seed = 1; seed <= 4; seed++)
        {
            var (lab, exercise) = Start(id, seed);
            var before = await Check(lab, exercise);
            Assert.Contains(exercise.Checks.Zip(before), c => !c.First.Collateral && !c.Second);
            Assert.All(exercise.Checks.Zip(before), c => Assert.True(!c.First.Collateral || c.Second, c.First.Id));

            var reloaded = new SimulatedLab();
            reloaded.Machine.Import(lab.Machine.Export());
            var shell = new SimCommands(reloaded.Machine);
            foreach (var line in exercise.Solution) Run(shell, line);
            Assert.Empty(await Failing(reloaded, exercise));
            // The checks of a real machine can be built too.
            Assert.All(exercise.Operations.Where(o => o.Op != "rhcsa_server"), step => Assert.NotEmpty(OperatingSystems.Get("rocky").Catalog.ToScript(step)));
        }
    }

    public static TheoryData<string, string[]> OtherWays() => new()
    {
        { "rhcsa-users-handover", ["sudo -i", "gpasswd -a daniel releases", "chown root:releases /srv/releases", "chmod u=rwx,g=rwxs,o= /srv/releases", "chown daniel /srv/releases/release.log", "echo '30 1 * * mon-fri daniel /usr/local/bin/release-report' > /etc/cron.d/release", "crontab -r -u priya", "chage -E 0 priya"] },
        { "rhcsa-users-new-colleague", ["sudo -i", "groupadd --gid=4200 design", "adduser mira", "usermod -c 'New designer' -a -G design mira", "printf 'mira:Harbor-Lamp-41\\n' | chpasswd"] },
        { "rhcsa-users-password-aging", ["sudo passwd -n 2 -x {max} -w 10 -i 5 kenji"] },
        { "rhcsa-users-sudo-group", ["sudo -i", "groupadd sysops", "gpasswd -a rafael sysops", "echo '%sysops ALL = (ALL:ALL) NOPASSWD: ALL' > /etc/sudoers.d/90-ops", "chmod 440 /etc/sudoers.d/90-ops"] },
        { "rhcsa-users-sudo-commands", ["sudo -i", "echo 'Cmnd_Alias HELP = /usr/sbin/useradd, /usr/bin/passwd' > /etc/sudoers.d/help", "echo 'theo ALL=NOPASSWD: HELP' >> /etc/sudoers.d/help", "chmod 0440 /etc/sudoers.d/help"] },
        { "rhcsa-users-private-files", ["sudo su - farah -c \"echo 'umask u=rwx,g=,o=' >> ~/.bash_profile\""] },
        { "rhcsa-users-shared-umask", ["sudo sed -i 's/^UMASK.*/UMASK 027/' /etc/login.defs"] },
        { "rhcsa-users-cannot-log-in", ["sudo passwd -u gabriel", "sudo usermod -e '' -s /bin/sh gabriel"] },
        { "rhcsa-users-leavers", ["sudo chage -E 0 julia", "sudo userdel --remove marco"] },
        { "rhcsa-users-rename", ["sudo -i", "usermod -l patricia pat", "usermod -u 2600 patricia", "usermod -m -d /home/patricia patricia", "gpasswd -a patricia docs"] },
    };

    [Theory]
    [MemberData(nameof(OtherWays))]
    public async Task Another_way_passes_too(string id, string[] lines)
    {
        var (lab, exercise) = Start(id);
        var max = exercise.Checks.FirstOrDefault(c => c.Id == "max")?.Args.GetValueOrDefault("value") ?? "";
        var shell = new SimCommands(lab.Machine);
        foreach (var line in lines) Run(shell, line.Replace("{max}", max));
        Assert.Empty(await Failing(lab, exercise));
    }

    [Theory]
    // The second -G takes away what the first gave, and finance is lost without -a.
    [InlineData("rhcsa-users-rename", "finance", "sudo usermod -l patricia -d /home/patricia -m -u 2600 -G docs pat")]
    // Without -m the files stay behind.
    [InlineData("rhcsa-users-rename", "files", "sudo usermod -l patricia -d /home/patricia -u 2600 -aG docs pat")]
    // A umask typed at the prompt is gone at the next login.
    [InlineData("rhcsa-users-private-files", "farah", "sudo su - farah -c 'umask 077'")]
    // A dot in the name makes sudo pass the file by.
    [InlineData("rhcsa-users-sudo-group", "sudo", "sudo groupadd sysops; sudo usermod -aG sysops rafael; echo '%sysops ALL=(ALL) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/sysops.conf")]
    [InlineData("rhcsa-users-sudo-group", "sudoers", "sudo groupadd sysops; sudo usermod -aG sysops rafael; echo '%sysops ALL=(ALL) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/sysops; sudo chmod 666 /etc/sudoers.d/sysops")]
    [InlineData("rhcsa-users-sudo-commands", "shell", "echo 'theo ALL=(ALL) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/theo")]
    [InlineData("rhcsa-users-new-colleague", "password", "sudo groupadd -g 4200 design; sudo useradd -c 'New designer' -G design -p Harbor-Lamp-41 mira")]
    [InlineData("rhcsa-users-defaults", "max", "sudo useradd hana; sudo sed -i 's/^PASS_MAX_DAYS.*/PASS_MAX_DAYS 90/' /etc/login.defs")]
    [InlineData("rhcsa-users-contractor", "change", "sudo useradd lena; sudo chage -d 0 lena; echo First-Day-311 | sudo passwd --stdin lena")]
    [InlineData("rhcsa-users-cannot-log-in", "login", "sudo usermod -U gabriel; sudo chage -E -1 gabriel")]
    [InlineData("rhcsa-users-leavers", "gone", "sudo usermod -L julia; sudo userdel marco")]
    // Without -a daniel loses finance.
    [InlineData("rhcsa-users-handover", "finance", "sudo usermod -G releases daniel")]
    public async Task A_wrong_answer_is_refused(string id, string fails, string line)
    {
        var (lab, exercise) = Start(id);
        new SimCommands(lab.Machine).Run(line);
        Assert.Contains(fails, await Failing(lab, exercise));
    }

    private static SimCommands Server()
    {
        var lab = new SimulatedLab();
        lab.Machine.Apply(new StepSpec { Op = "rhcsa_server" });
        return new SimCommands(lab.Machine);
    }

    [Fact]
    public void The_account_files_are_the_accounts()
    {
        var shell = Server();
        Run(shell, "sudo useradd alice");
        Assert.Contains("alice:x:1001:1001::/home/alice:/bin/bash", Run(shell, "cat /etc/passwd").Output);
        Assert.Equal("uid=1001(alice) gid=1001(alice) groups=1001(alice)\n", Run(shell, "id alice").Output);
        Assert.Contains("alice:!:", Run(shell, "sudo grep alice /etc/shadow").Output);
        Assert.Equal("useradd: user 'alice' already exists\n", shell.Run("sudo useradd alice").Error);
        Assert.Contains("Permission denied", shell.Run("cat /etc/shadow").Error);
        Run(shell, "echo 'bruno:x:1500:100::/home/bruno:/bin/bash' | sudo tee -a /etc/passwd");
        Assert.Equal("bruno : users\n", Run(shell, "groups bruno").Output);
        Run(shell, "sudo groupadd -g 3000 admins");
        Run(shell, "sudo usermod -aG admins,wheel alice");
        Assert.Equal("alice : alice wheel admins\n", Run(shell, "groups alice").Output);
        Assert.Equal("groupdel: cannot remove the primary group of user 'alice'\n", shell.Run("sudo groupdel alice").Error);
        Run(shell, "sudo userdel -r alice");
        Assert.DoesNotContain("alice", Run(shell, "cat /etc/group").Output);
    }

    [Fact]
    public void Passwords_su_and_sudo_ask_as_the_real_ones_do()
    {
        var shell = Server();
        Run(shell, "sudo useradd alice");
        Assert.Contains("passwd: password updated successfully", Run(shell, "printf 'Tq9-vLm2x\\nTq9-vLm2x\\n' | sudo passwd alice").Output);
        Assert.Equal(10, shell.Run("printf 'one-two-33\\nother-44-x\\n' | sudo passwd alice").Code);
        Assert.Contains("Authentication failure", shell.Run("echo wrong | su alice -c id").Error);
        Assert.Contains("uid=1001(alice)", Run(shell, "echo Tq9-vLm2x | su - alice -c id").Output);
        Assert.Contains("alice is not in the sudoers file.", shell.Run("echo Tq9-vLm2x | su - alice -c 'echo Tq9-vLm2x | sudo -S id'").Error);
        Run(shell, "echo 'alice ALL=(ALL) /usr/bin/id' | sudo tee /etc/sudoers.d/alice");
        Assert.Contains("uid=0(root)", Run(shell, "echo Tq9-vLm2x | su - alice -c 'echo Tq9-vLm2x | sudo -S id'").Output);
        Assert.Contains("is not allowed to execute '/bin/whoami' as root", shell.Run("echo Tq9-vLm2x | su - alice -c 'echo Tq9-vLm2x | sudo -S whoami'").Error);
        Assert.Contains("(ALL) /usr/bin/id", Run(shell, "sudo sudo -l -U alice").Output);
        Run(shell, "sudo chage -d 0 alice");
        Assert.Contains("password must be changed", Run(shell, "sudo chage -l alice").Output);
        Run(shell, "sudo su - alice");
        Assert.Equal("alice", shell.User);
        Assert.Equal("/home/alice\n", Run(shell, "pwd").Output);
        Assert.Equal("0022\n", Run(shell, "umask").Output);
        Run(shell, "umask 027");
        Run(shell, "touch f; mkdir d");
        // The dot says that the file has an SELinux context, as on a real server.
        Assert.Matches("-rw-r-----\\. .* f\\n", Run(shell, "ls -l").Output);
        Assert.Matches("drwxr-x---\\. .* d\\n", Run(shell, "ls -l").Output);
        Run(shell, "exit");
        Assert.Equal("student", shell.User);
        Assert.Equal("0022\n", Run(shell, "umask").Output);
    }

    [Fact]
    public void A_terminal_asks_for_a_password_without_showing_it()
    {
        var lab = new SimulatedLab();
        lab.Machine.Apply(new StepSpec { Op = "rhcsa_server" });
        var screen = new StringBuilder();
        var terminal = new SimTerminal(lab.Machine, 100, 30, s => screen.Append(s), () => { });
        terminal.Write("sudo useradd alice\r");
        terminal.Write("sudo passwd alice\r");
        Assert.EndsWith("New password: ", screen.ToString());
        terminal.Write("Tq9-vLm2x\r");
        Assert.EndsWith("Retype new password: ", screen.ToString());
        terminal.Write("Tq9-vLm2x\r");
        Assert.Contains("password updated successfully", screen.ToString());
        Assert.DoesNotContain("Tq9-vLm2x", screen.ToString());
        screen.Clear();
        terminal.Write("sudo visudo -f /etc/sudoers.d/alice\r");
        terminal.Write("ialice ALL=(ALL) ALL\x1b:wq\r");
        Assert.Contains("alice ALL=(ALL) ALL", lab.Machine.Files["/etc/sudoers.d/alice"].Content);
    }
}
