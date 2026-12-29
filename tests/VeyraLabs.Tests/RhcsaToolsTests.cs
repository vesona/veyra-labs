using System.Text;
using VeyraLabs.Api;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Tests;

/// <summary>The tools, files, scripts and SSH tasks of the RHCSA practice server, and what they need from it.</summary>
public sealed class RhcsaToolsTests
{
    private static readonly ExerciseLibrary Library = new() { Chosen = () => "rocky" };

    // By what sets a task up, since other areas name their tasks "rhcsa-files-" too.
    private static bool Mine(ExerciseDefinition task) => task.Operations.Any(o => o.Op.StartsWith("rhcsa_tools_", StringComparison.Ordinal))
        // The guided first tasks of this area start from the plain server.
        || task.Id is "rhcsa-files-first-link" or "rhcsa-files-first-shared-folder" or "rhcsa-scripts-first-script" or "rhcsa-tools-first-archive" or "rhcsa-tools-first-find";

    // The mock exams have tests of their own.
    public static TheoryData<string> Tasks() => [.. Library.All.Where(d => Mine(d) && d.Exam is null).Select(d => d.Id)];

    private static SimulatedLab Start(ExerciseDefinition exercise)
    {
        var lab = new SimulatedLab();
        foreach (var step in exercise.Operations) lab.Machine.Apply(step);
        return lab;
    }

    private static async Task<(CheckSpec Check, bool Passed)[]> Grade(SimulatedLab lab, ExerciseDefinition exercise)
    {
        var catalog = OperatingSystems.Get("rocky").Catalog;
        var probes = exercise.Checks.Select(c => catalog.Probe(c.Condition)).ToArray();
        var outputs = await lab.RunChecksAsync(probes.Select(p => p.Command).ToArray(), CancellationToken.None);
        return exercise.Checks.Select((c, i) => (c, probes[i].Passes(outputs[i]))).ToArray();
    }

    // Lines are typed one after another; one that follows a question answers it.
    private static void Type(SimCommands shell, IEnumerable<string> lines)
    {
        foreach (var line in lines)
        {
            var result = shell.Waiting is null ? shell.Run(line) : shell.Answer(line);
            // find says 1 when a folder refused it, even with the refusal sent to a file.
            var refused = line.Contains("find /srv/configs", StringComparison.Ordinal) && result.Error.Length == 0;
            Assert.True(result.Code == 0 || refused, $"{line}: {result.Error}{result.Output}");
        }
        Assert.Null(shell.Waiting);
    }

    private static ExerciseDefinition TaskNamed(string id) => ExerciseLibrary.Instantiate(Library.Find(id)!, 0);

    [Fact]
    public void The_area_has_its_tasks() => Assert.Equal(23, Tasks().Count);

    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task Each_starts_unsolved_and_its_solution_solves_it(string id)
    {
        var exercise = TaskNamed(id);
        var lab = Start(exercise);
        var before = await Grade(lab, exercise);
        Assert.Contains(before, c => !c.Check.Collateral && !c.Passed);
        Assert.All(before.Where(c => c.Check.Collateral), c => Assert.True(c.Passed, c.Check.Id));
        Assert.All(before.Where(c => !c.Check.Collateral), c => Assert.False(c.Passed, c.Check.Id));

        // Through a save and a load, as the app does.
        var reloaded = new SimulatedLab();
        reloaded.Machine.Import(lab.Machine.Export());
        Type(new SimCommands(reloaded.Machine), exercise.Solution);
        Assert.All(await Grade(reloaded, exercise), c => Assert.True(c.Passed, c.Check.Id));
        var again = new SimulatedLab();
        again.Machine.Import(reloaded.Machine.Export());
        Assert.All(await Grade(again, exercise), c => Assert.True(c.Passed, "after a second load: " + c.Check.Id));
    }

    [Fact]
    public void Every_check_has_a_script_for_a_real_machine()
    {
        var catalog = OperatingSystems.Get("rocky").Catalog;
        foreach (var definition in Library.All.Where(Mine))
        {
            var exercise = ExerciseLibrary.Instantiate(definition, 2);
            Assert.All(exercise.Operations.Where(o => o.Op != "rhcsa_server"), step => Assert.NotEmpty(catalog.ToScript(step)));
            // An argument left unfilled would still stand in braces.
            Assert.All(exercise.Checks, check => Assert.DoesNotMatch(@"\{(path|kind|source|target|of|user|host)\}", catalog.Probe(check.Condition).Command));
        }
    }

    public static TheoryData<string, string[]> OtherWays() => new()
    {
        { "rhcsa-tools-redirect", ["cd /srv/configs; find /srv/configs -type f -name '*.conf' 2>~/conf-errors.txt | sort > ~/conf-list.txt; echo 'search done' | tee -a ~/audit.txt"] },
        { "rhcsa-tools-grep-logs", ["awk '$3 == \"ERROR\" || $3 == \"CRITICAL\"' /var/log/orders/app.log > errors.log", "grep -v '^#' /etc/orders/orders.conf | grep -v '^$' > settings.txt", "grep -i jdoe /var/log/orders/app.log | wc -l > jdoe-count.txt"] },
        { "rhcsa-tools-find-files", ["sudo -i", "mkdir /root/mlopez-files", "for f in $(find /srv/projects -user mlopez -type f); do cp -a $f /root/mlopez-files/; done",
            "find /srv/projects -type f -size +10k > /root/large-files.txt", "find /srv/projects -name '*.tmp' -mtime +30 -exec rm {} +", "exit"] },
        { "rhcsa-tools-archives", ["sudo -i", "mkdir /root/backup /root/restore", "cd /srv", "tar cjf /root/backup/webapp.tar.bz2 webapp", "tar --create --gzip --file=/root/backup/ssh-config.tar.gz -C /etc ssh",
            "cd /root/restore", "tar xvf /root/old-release.tar.xz release/conf/settings.ini", "exit"] },
        { "rhcsa-files-links", ["sudo rm /opt/shop/current", "cd /opt/shop", "sudo ln -s ../../srv/data/releases/2027.01 current", "sudo ln /srv/data/prices.csv /root/prices-keep.csv", "cd", "ln -s /srv/data shop-data"] },
        { "rhcsa-files-team-folder", ["sudo -i", "groupadd editors", "gpasswd -a amira editors", "gpasswd -a bogdan editors", "mkdir /srv/editors", "chown :editors /srv/editors", "chmod u=rwx,g=rwxs,o=,+t /srv/editors", "exit"] },
        { "rhcsa-security-ssh-keys", ["ssh-keygen -t rsa -b 4096", "/home/student/.ssh/backup", "", "", "ssh-copy-id -i .ssh/backup serverb", "yes", "student",
            "printf 'Host vault\\nHostname serverb\\nIdentityFile ~/.ssh/backup\\n' > .ssh/config"] },
        { "rhcsa-security-ssh-copy", ["rsync -a /srv/reports/ serverb:reports/", "yes", "student", "rsync -av serverb:/srv/stock/inventory.txt incoming/", "student"] },
        { "rhcsa-security-ssh-root", ["ssh root@localhost", "yes", "redhat", "redhat", "redhat"] },
        { "rhcsa-tools-nightly-backup", ["sudo -i", "useradd -s /sbin/nologin webbackup", "mkdir -p /var/backups/web", "chown webbackup /var/backups/web", "chmod 700 /var/backups/web",
            "printf '#!/bin/sh\\ncd /srv/webapp\\ntar -czf /var/backups/web/web.tar.gz .\\nlogger web-backup-complete\\n' > /usr/local/bin/backup-web", "chmod +x /usr/local/bin/backup-web",
            "printf '[Service]\\nType=oneshot\\nUser=webbackup\\nExecStart=/usr/local/bin/backup-web\\n' > /etc/systemd/system/backup-web.service",
            "printf '[Timer]\\nOnCalendar=*-*-* 02:00\\n[Install]\\nWantedBy=timers.target\\n' > /etc/systemd/system/backup-web.timer",
            "systemctl enable --now backup-web.timer"] },
    };

    [Theory]
    [MemberData(nameof(OtherWays))]
    public async Task Another_way_passes_too(string id, string[] lines)
    {
        var exercise = TaskNamed(id);
        var lab = Start(exercise);
        if (id == "rhcsa-security-ssh-root")
        {
            // Root's password login is refused to begin with; this way edits the main file on serverb instead of a drop-in.
            var shell = new SimCommands(lab.Machine);
            foreach (var line in lines) _ = shell.Waiting is null ? shell.Run(line) : shell.Answer(line);
            Type(shell, ["ssh serverb", "yes", "student", "sudo sed -i 's/^#PermitRootLogin prohibit-password/PermitRootLogin no/' /etc/ssh/sshd_config", "sudo systemctl restart sshd", "exit"]);
        }
        else Type(new SimCommands(lab.Machine), lines);
        Assert.All(await Grade(lab, exercise), c => Assert.True(c.Passed, c.Check.Id));
    }

    public static TheoryData<string, string, string[]> WrongAnswers() => new()
    {
        { "rhcsa-tools-redirect", "list", ["find /srv/configs -name '*.conf' &> conf-list.txt"] },
        { "rhcsa-tools-redirect", "audit", ["echo 'search done' > audit.txt"] },
        { "rhcsa-tools-grep-logs", "errors", ["grep -E 'ERROR|CRITICAL' /var/log/orders/app.log > errors.log"] },
        { "rhcsa-tools-grep-logs", "count", ["grep -c jdoe /var/log/orders/app.log > jdoe-count.txt"] },
        { "rhcsa-tools-find-files", "copies", ["sudo mkdir /root/mlopez-files", "sudo find /srv/projects -user mlopez -type f -exec cp {} /root/mlopez-files/ \\;"] },
        { "rhcsa-tools-archives", "web", ["sudo mkdir /root/backup", "sudo tar -czf /root/backup/webapp.tar.bz2 /srv/webapp"] },
        { "rhcsa-files-links", "hard", ["sudo cp /srv/data/prices.csv /root/prices-keep.csv"] },
        { "rhcsa-files-team-folder", "sticky", ["sudo groupadd editors", "sudo mkdir /srv/editors", "sudo chgrp editors /srv/editors", "sudo chmod 2770 /srv/editors", "sudo usermod -aG editors amira", "sudo usermod -aG editors bogdan"] },
        { "rhcsa-files-report-permissions", "safe", ["sudo chmod -R 777 /opt/reports /etc/reports /var/lib/reports"] },
        // A passphrase means something still has to be typed.
        { "rhcsa-security-ssh-keys", "login", ["ssh-keygen -f .ssh/backup -N secretphrase", "ssh-copy-id -i .ssh/backup serverb", "yes", "student",
            "printf 'Host vault\\nHostname serverb\\nIdentityFile ~/.ssh/backup\\n' > .ssh/config"] },
        { "rhcsa-security-ssh-copy", "sent", ["scp -r /srv/reports serverb:/home/student/", "yes", "student"] },
        // The default is not enough: root could still log in with a key.
        { "rhcsa-security-ssh-root", "root", ["ssh serverb", "yes", "student", "echo 'PermitRootLogin prohibit-password' | sudo tee /etc/ssh/sshd_config.d/01-r.conf", "sudo systemctl reload sshd", "exit"] },
        { "rhcsa-scripts-path-type", "usage", ["printf '#!/bin/bash\\nif [ -d \"$1\" ]; then echo directory; elif [ -e \"$1\" ]; then echo file; else echo missing; fi\\n' | sudo tee /usr/local/bin/pathinfo", "sudo chmod +x /usr/local/bin/pathinfo"] },
        { "rhcsa-scripts-check-users", "users", ["printf '#!/bin/bash\\necho \"root: present\"\\n' | sudo tee /usr/local/bin/check-users", "sudo chmod +x /usr/local/bin/check-users"] },
        { "rhcsa-scripts-sysreport", "report", ["printf '#!/bin/bash\\necho \"host: servera\" > /root/sysreport.txt\\n' | sudo tee /usr/local/bin/sysreport", "sudo chmod +x /usr/local/bin/sysreport"] },
    };

    [Theory]
    [MemberData(nameof(WrongAnswers))]
    public async Task A_wrong_answer_is_refused(string id, string fails, string[] lines)
    {
        var exercise = TaskNamed(id);
        var lab = Start(exercise);
        var shell = new SimCommands(lab.Machine);
        foreach (var line in lines) _ = shell.Waiting is null ? shell.Run(line) : shell.Answer(line);
        Assert.False((await Grade(lab, exercise)).Single(c => c.Check.Id == fails).Passed);
    }

    private static SimulatedLab Server()
    {
        var lab = new SimulatedLab();
        lab.Machine.Apply(new StepSpec { Op = "rhcsa_server" });
        return lab;
    }

    [Fact]
    public void Ssh_asks_for_the_host_key_and_the_password_and_exit_comes_back()
    {
        var shell = new SimCommands(Server().Machine);
        shell.Run("ssh student@serverb");
        Assert.Contains("authenticity of host 'serverb", shell.Waiting);
        shell.Answer("yes");
        Assert.Equal("student@serverb's password: ", shell.Waiting);
        Assert.True(shell.Secret);
        Assert.Contains("Permission denied, please try again.", shell.Answer("wrong").Error);
        shell.Answer("student");
        Assert.StartsWith("serverb", shell.Run("hostname").Output);
        Assert.Contains("Connection to serverb closed.", shell.Run("exit").Output);
        Assert.Equal("servera.lab.example\n", shell.Run("hostname").Output);
    }

    [Fact]
    public void A_key_that_others_can_read_or_an_open_authorized_keys_is_not_used()
    {
        var shell = new SimCommands(Server().Machine);
        Type(shell, ["ssh-keygen -N '' -f .ssh/id_ed25519", "ssh-copy-id serverb", "yes", "student", "ssh serverb true"]);
        shell.Run("chmod 644 .ssh/id_ed25519");
        Assert.Contains("UNPROTECTED PRIVATE KEY FILE", shell.Run("ssh -o BatchMode=yes serverb true").Error);
        shell.Run("chmod 600 .ssh/id_ed25519");
        shell.Run("ssh serverb 'chmod 666 .ssh/authorized_keys'");
        Assert.Contains("Permission denied (publickey", shell.Run("ssh -o BatchMode=yes serverb true").Error);
    }

    [Fact]
    public void A_broken_sshd_configuration_stops_the_service_with_the_reason()
    {
        var shell = new SimCommands(Server().Machine);
        shell.Run("echo 'PermitRootLogin maybe' | sudo tee /etc/ssh/sshd_config.d/01-x.conf");
        Assert.Contains("unsupported option \"maybe\"", shell.Run("sudo sshd -t").Error);
        Assert.NotEqual(0, shell.Run("sudo systemctl restart sshd").Code);
        Assert.Contains("Connection refused", shell.Run("ssh localhost true").Error);
    }

    [Fact]
    public void Archives_links_and_documents_behave_as_on_Rocky()
    {
        var shell = new SimCommands(Server().Machine);
        shell.Run("mkdir d; echo one > d/a");
        Assert.Equal("d/\nd/a\n", shell.Run("tar -cvJf d.tar.xz d").Output);
        Assert.Equal("d.tar.xz: XZ compressed data, checksum CRC64\n", shell.Run("file d.tar.xz").Output);
        Assert.Contains("not in gzip format", shell.Run("tar -tzf d.tar.xz").Error);
        shell.Run("gzip d/a");
        Assert.Equal("one\n", shell.Run("zcat d/a.gz").Output);
        shell.Run("gunzip d/a.gz; ln d/a b");
        Assert.Equal(shell.Run("stat -c %i b").Output, shell.Run("stat -c %i d/a").Output);
        Assert.Contains("Links: 2", shell.Run("stat b").Output);
        Assert.Contains("passwd (5)", shell.Run("man -k passw").Output);
        Assert.Contains("nothing appropriate", shell.Run("apropos zzz").Error);
        Assert.Contains("-z, --gzip", shell.Run("tar --help").Output);
    }

    [Fact]
    public void Vim_inserts_edits_and_saves()
    {
        var lab = Server();
        var screen = new StringBuilder();
        using var terminal = new SimTerminal(lab.Machine, 100, 30, t => screen.Append(t), () => { });
        terminal.Write("vim notes.txt\r");
        terminal.Write("i");
        terminal.Write("first line\rsecond line\rthird");
        terminal.Write("\x1b");
        terminal.Write(":wq\r");
        var shell = new SimCommands(lab.Machine);
        Assert.Equal("first line\nsecond line\nthird\n", shell.Run("cat notes.txt").Output);
        // Cut the first line, put it last, change a word, undo and redo, then search and replace.
        terminal.Write("vi notes.txt\r");
        terminal.Write("ddGp");
        terminal.Write("ggcw2nd");
        terminal.Write("\x1b");
        terminal.Write("u\x12");
        terminal.Write(":%s/line/row/g\r");
        terminal.Write("ZZ");
        Assert.Equal("2nd row\nthird\nfirst row\n", shell.Run("cat notes.txt").Output);
        terminal.Write("vi notes.txt\r");
        terminal.Write("dd:q\r");
        Assert.Contains("E37: No write since last change", screen.ToString());
        terminal.Write(":q!\r");
        Assert.Equal("2nd row\nthird\nfirst row\n", shell.Run("cat notes.txt").Output);
        terminal.Write("vim /etc/hosts\r");
        terminal.Write("x:wq\r");
        Assert.Contains("'readonly' option is set", screen.ToString());
    }

    [Fact]
    public void A_password_is_not_shown_in_the_terminal()
    {
        var lab = Server();
        var screen = new StringBuilder();
        using var terminal = new SimTerminal(lab.Machine, 100, 30, t => screen.Append(t), () => { });
        terminal.Write("ssh serverb\r");
        terminal.Write("yes\r");
        screen.Clear();
        terminal.Write("student\r");
        Assert.DoesNotContain("student\r\n", screen.ToString());
        Assert.Contains("[student@serverb ~]$ ", screen.ToString());
    }
}
