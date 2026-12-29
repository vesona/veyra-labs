using VeyraLabs.Api;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Tests;

/// <summary>The tasks about processes, logs, scheduling and time, on the simulated practice server.</summary>
public sealed class RhcsaSystemTests
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset At = new(2027, 1, 5, 9, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => At;
    }

    private static ExerciseLibrary Library() => new() { Chosen = () => "rocky" };

    public static TheoryData<string> Tasks() => [.. Library().All.Select(d => d.Id)
        .Where(id => (id.StartsWith("rhcsa-systems-", StringComparison.Ordinal) || id.StartsWith("rhcsa-deploy-", StringComparison.Ordinal)) && Mine(id))];

    private static bool Mine(string id) => id is not ("rhcsa-systems-boot-target" or "rhcsa-systems-root-password" or "rhcsa-systems-bootloader") && (Library().Find(id)!.Operations.All(o => o.Op.StartsWith("rhcsa_system_", StringComparison.Ordinal) || o.Op == "rhcsa_server")
        || id is "rhcsa-deploy-broken-report" or "rhcsa-systems-contractor-cleanup");

    private static (SimulatedLab Lab, ExerciseDefinition Exercise, Clock Time) Start(string id, int seed = 1)
    {
        var exercise = ExerciseLibrary.Instantiate(Library().Find(id)!, seed);
        var time = new Clock();
        var lab = new SimulatedLab(time);
        foreach (var step in exercise.Operations) lab.Machine.Apply(step);
        return (lab, exercise, time);
    }

    private static async Task<Dictionary<string, bool>> Check(SimulatedLab lab, ExerciseDefinition exercise)
    {
        var probes = exercise.Checks.Select(c => OperatingSystems.Get("rocky").Catalog.Probe(c.Condition)).ToArray();
        var outputs = await lab.RunChecksAsync(probes.Select(p => p.Command).ToArray(), CancellationToken.None);
        return exercise.Checks.Select((c, i) => (c.Id, probes[i].Passes(outputs[i]))).ToDictionary(x => x.Id, x => x.Item2);
    }

    private static void Run(SimulatedLab lab, IEnumerable<string> lines)
    {
        var shell = new SimCommands(lab.Machine);
        foreach (var line in lines)
        {
            var result = shell.Run(line);
            Assert.True(result.Code == 0, line + ": " + result.Error);
        }
    }

    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task Each_starts_unsolved_and_its_solution_solves_it(string id)
    {
        for (var seed = 1; seed <= 4; seed++)
        {
            var (lab, exercise, time) = Start(id, seed);
            var before = await Check(lab, exercise);
            Assert.Contains(exercise.Checks, c => !c.Collateral && !before[c.Id]);
            Assert.All(exercise.Checks.Where(c => c.Collateral), c => Assert.True(before[c.Id], c.Id));

            var reloaded = new SimulatedLab(time);
            reloaded.Machine.Import(lab.Machine.Export());
            Run(reloaded, exercise.Solution);
            time.At = time.At.AddMinutes(3);
            Assert.All(await Check(reloaded, exercise), c => Assert.True(c.Value, id + " " + c.Key));
            foreach (var step in exercise.Operations) Assert.NotNull(OperatingSystems.Get("rocky").Catalog.ToScript(step));
        }
    }

    [Theory]
    [InlineData("rhcsa-systems-cpu-hog", "sudo systemctl stop {name}.service; sudo systemctl disable {name}; echo {name} | sudo tee /root/hog.txt")]
    [InlineData("rhcsa-systems-signal", "sudo kill -s SIGUSR1 $(pidof {name})")]
    [InlineData("rhcsa-systems-signal", "sudo killall -USR1 {name}")]
    [InlineData("rhcsa-systems-stubborn", "sudo sed -i /{name}/d /var/spool/cron/{user}; sudo killall -9 -u {user}")]
    [InlineData("rhcsa-systems-priority", "sudo sed -i 's/^ExecStart=/Nice=10\\nExecStart=/' /etc/systemd/system/{name}.service; sudo systemctl daemon-reload; sudo systemctl restart {name}")]
    [InlineData("rhcsa-systems-renice", "sudo renice {nice} $(pgrep -f {name}) | sudo tee /root/priority.txt")]
    [InlineData("rhcsa-systems-tuned", "sudo systemctl start tuned; sudo systemctl enable tuned; sudo tuned-adm auto_profile")]
    [InlineData("rhcsa-systems-journal-keep", "sudo sed -i '/^Storage=/d' /etc/systemd/journald.conf; sudo systemctl restart systemd-journald; sudo journalctl --flush")]
    [InlineData("rhcsa-systems-journal-errors", "sudo journalctl -b -p 3 --no-pager | sudo tee /root/errors.txt")]
    [InlineData("rhcsa-systems-journal-errors", "sudo grep error /var/log/messages | sudo tee /root/errors.txt")]
    [InlineData("rhcsa-deploy-cron", "echo '30 2 * * mon-fri /usr/local/bin/{name}' | sudo tee /etc/cron.d/{name}; echo '30 2 * * mon-fri {user} /usr/local/bin/{name}' | sudo tee /etc/cron.d/{name}")]
    [InlineData("rhcsa-deploy-at", "sudo systemctl enable atd; sudo systemctl start atd; sudo at -f /usr/local/bin/{name} 11pm; echo 'sh /usr/local/bin/{name}' | sudo at 23:00 today")]
    [InlineData("rhcsa-deploy-timer", "printf '[Service]\\nType=oneshot\\nExecStart=/usr/local/bin/{name}\\n' | sudo tee /etc/systemd/system/x.service; printf '[Timer]\\nOnBootSec=1min\\nOnUnitActiveSec=10min\\n[Install]\\nWantedBy=timers.target\\n' | sudo tee /etc/systemd/system/x.timer; sudo systemctl enable --now x.timer")]
    [InlineData("rhcsa-deploy-time", "printf 'server {server} iburst\\ndriftfile /var/lib/chrony/drift\\n' | sudo tee /etc/chrony.conf; sudo systemctl enable --now chronyd; sudo ln -sf /usr/share/zoneinfo/{zone} /etc/localtime")]
    [InlineData("rhcsa-deploy-cron-access", "printf 'felix\\nmarco\\nstudent\\n' | sudo tee /etc/cron.deny; printf '15 6 * * * /usr/local/bin/{name}\\n' | sudo crontab -u {user} -")]
    [InlineData("rhcsa-deploy-broken-report", "sudo crontab -u mara -r; echo '15 4 * * 0 /usr/bin/find /tmp -name \"*.tmp\" -delete' | sudo crontab -u mara -; echo '20 5 * * * mara bash /usr/local/bin/sales-report' | sudo tee /etc/cron.d/sales; sudo chown mara /var/log/sales; sudo systemctl enable crond; sudo systemctl start crond")]
    [InlineData("rhcsa-systems-contractor-cleanup", "sudo crontab -u rowan -r; sudo atrm 1; sudo pkill -9 -f sync-cache; sudo usermod -s /sbin/nologin rowan; sudo usermod -G developers rowan; sudo rm /etc/sudoers.d/rowan")]
    public async Task Another_valid_way_also_passes(string id, string command)
    {
        var (lab, exercise, _) = Start(id);
        var line = Filled(command, id);
        // One way has a command in the middle that only prints, and changes nothing.
        new SimCommands(lab.Machine).Run(line);
        var after = await Check(lab, exercise);
        Assert.All(after, c => Assert.True(c.Value, id + " " + c.Key + " after " + line));
    }

    [Theory]
    [InlineData("rhcsa-systems-cpu-hog", "sudo pkill -9 -f {name}; echo {name} | sudo tee /root/hog.txt", "off")]
    [InlineData("rhcsa-systems-cpu-hog", "sudo systemctl stop {name}", "off")]
    [InlineData("rhcsa-systems-signal", "sudo systemctl restart {name}", "report")]
    [InlineData("rhcsa-systems-stubborn", "sudo pkill -9 -f {name}", "gone")]
    [InlineData("rhcsa-systems-priority", "sudo renice 10 $(pgrep -f {name})", "nice")]
    [InlineData("rhcsa-systems-tuned", "sudo systemctl start tuned; sudo tuned-adm profile virtual-guest", "profile")]
    [InlineData("rhcsa-systems-journal-keep", "sudo journalctl --flush", "kept")]
    [InlineData("rhcsa-systems-journal-errors", "sudo journalctl -u {name} | sudo tee /root/errors.txt", "only")]
    [InlineData("rhcsa-deploy-cron", "echo '30 2 * * * /usr/local/bin/{name}' | sudo crontab -u {user} -", "job")]
    [InlineData("rhcsa-deploy-at", "echo /usr/local/bin/{name} | sudo at 23:00", "queued")]
    [InlineData("rhcsa-deploy-timer", "printf '[Service]\\nType=oneshot\\nExecStart=/usr/local/bin/{name}\\n' | sudo tee /etc/systemd/system/{name}.service; printf '[Timer]\\nOnCalendar=*:0/10\\n[Install]\\nWantedBy=timers.target\\n' | sudo tee /etc/systemd/system/{name}.timer; sudo systemctl start {name}.timer", "timer")]
    [InlineData("rhcsa-deploy-time", "sudo sed -i 's/^pool .*/server {server} iburst/' /etc/chrony.conf; sudo systemctl start chronyd", "source")]
    [InlineData("rhcsa-deploy-cron-access", "echo {other} | sudo tee /etc/cron.deny", "student")]
    [InlineData("rhcsa-deploy-broken-report", "sudo chmod 777 /var/log/sales", "folder")]
    [InlineData("rhcsa-systems-contractor-cleanup", "sudo pkill -9 -u rowan; sudo usermod -L rowan", "stopped")]
    [InlineData("rhcsa-systems-contractor-cleanup", "sudo usermod -G '' rowan", "developers")]
    public async Task A_wrong_or_temporary_answer_is_refused(string id, string command, string fails)
    {
        var (lab, exercise, _) = Start(id);
        new SimCommands(lab.Machine).Run(Filled(command, id));
        Assert.False((await Check(lab, exercise))[fails]);
    }

    // The values the first seed picked, read back from the filled-in solution.
    private static string Filled(string command, string id)
    {
        var definition = Library().Find(id)!;
        var exercise = ExerciseLibrary.Instantiate(definition, 1);
        foreach (var (name, choices) in definition.Variables)
        {
            var all = string.Join('\n', exercise.Ticket, string.Join('\n', exercise.Solution), string.Join('\n', exercise.Checks.SelectMany(c => c.Condition.Args.Values)));
            command = command.Replace("{" + name + "}", choices.First(c => all.Contains(c, StringComparison.Ordinal)), StringComparison.Ordinal);
        }
        return command;
    }

    [Fact]
    public void Jobs_and_priorities_behave_as_the_shell_shows_them()
    {
        var lab = new SimulatedLab(new Clock());
        lab.Machine.Apply(new() { Op = "rhcsa_server" });
        var shell = new SimCommands(lab.Machine);
        Assert.StartsWith("[1] ", shell.Run("sleep 600 &").Output);
        Assert.StartsWith("[2] ", shell.Run("nice -n 5 sleep 500 &").Output);
        Assert.Contains("Running", shell.Run("jobs").Output);
        Assert.Contains("  5 sleep 500", shell.Run("ps -o pid,ni,cmd -C sleep").Output);
        shell.Run("kill -STOP %1");
        Assert.Contains("Stopped", shell.Run("jobs").Output);
        shell.Run("bg %1");
        Assert.Contains("old priority 5, new priority 15", shell.Run("renice -n 15 -p $(pgrep -f 'sleep 500')").Output);
        Assert.Contains("Permission denied", shell.Run("renice -n 2 -p $(pgrep -f 'sleep 500')").Error);
        Assert.Contains("Terminated", shell.Run("kill %2").Output);
        Assert.Contains("virtual-guest", shell.Run("tuned-adm active").Output);
        Assert.Contains("PID USER", shell.Run("top -b -n 1").Output);
        Assert.Contains("crond", shell.Run("ps -ef").Output);
    }

    [Fact]
    public void Jobs_run_when_their_time_comes_and_the_journal_is_lost_unless_kept()
    {
        var time = new Clock();
        var lab = new SimulatedLab(time);
        lab.Machine.Apply(new() { Op = "rhcsa_server" });
        // Rocky 10 keeps the journal, so this server is first set to hold it in memory only.
        lab.Machine.Apply(new() { Op = "rhcsa_system_volatile_journal" });
        var shell = new SimCommands(lab.Machine);
        shell.Run("echo '*/5 * * * * date >> /tmp/cron.log' | crontab -");
        shell.Run("echo 'echo hello > /tmp/at.log' | at now + 2 minutes");
        Assert.Contains("a student", shell.Run("atq").Output);
        time.At = time.At.AddMinutes(11);
        Assert.Equal(2, shell.Run("cat /tmp/cron.log").Output.Split('\n', StringSplitOptions.RemoveEmptyEntries).Length);
        Assert.Equal("hello\n", shell.Run("cat /tmp/at.log").Output);
        Assert.Contains("CMD", shell.Run("sudo grep CMD /var/log/cron").Output);
        Assert.Contains("no persistent journal", shell.Run("journalctl -b -1").Error);
        shell.Run("sudo sed -i 's/volatile/persistent/' /etc/systemd/journald.conf; sudo systemctl restart systemd-journald; sudo journalctl --flush; logger before-restart");
        shell.Run("sudo reboot");
        Assert.Contains("before-restart", shell.Run("journalctl -b -1").Output);
        Assert.DoesNotContain("before-restart", shell.Run("journalctl -b").Output);
        Assert.Equal("Normalized form: Mon..Fri *-*-* 09:00:00", shell.Run("systemd-analyze calendar 'Mon..Fri *-*-* 09:00:00'").Output.Split('\n')[0]);
    }

    [Fact]
    public void A_crontab_and_an_at_job_can_be_typed_at_the_terminal()
    {
        var lab = new SimulatedLab(new Clock());
        lab.Machine.Apply(new() { Op = "rhcsa_server" });
        var shown = new System.Text.StringBuilder();
        var terminal = new SimTerminal(lab.Machine, 100, 30, t => shown.Append(t), () => { });
        terminal.Write("at 23:00\recho hi\r\x04");
        Assert.Contains("job 1 at", shown.ToString());
        terminal.Write("crontab -e\r\x1b[B1 2 * * * true\x0f\x18");
        Assert.Contains("1 2 * * * true", new SimCommands(lab.Machine).Run("crontab -l").Output);
    }
}
