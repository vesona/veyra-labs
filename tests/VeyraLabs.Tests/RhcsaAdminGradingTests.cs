using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Tests;

// Ways of answering that the grading once got wrong, in both directions: a valid one was refused, or an
// incomplete one passed. "failing" lists the checks that must not pass, and is empty for a valid way.
public sealed class RhcsaAdminGradingTests
{
    private static readonly ExerciseLibrary Library = new() { Chosen = () => "rocky" };

    private const string Sysops = "sudo groupadd sysops; sudo usermod -aG sysops rafael";
    private const string Ssh = "; sudo systemctl reload sshd";

    public static TheoryData<string, string[], string> Ways => new()
    {
        { "rhcsa-deploy-at", ["sudo systemctl enable --now atd", "sudo at -f /usr/local/bin/{name} 23:00"], "" },
        { "rhcsa-deploy-at", ["sudo systemctl enable --now atd", "sudo sh -c 'at 23:00 < /usr/local/bin/{name}'"], "" },
        { "rhcsa-deploy-at", ["sudo systemctl enable --now atd", "echo /bin/true | sudo at 23:00"], "queued" },

        { "rhcsa-users-sudo-commands", ["echo 'theo ALL=(root) NOPASSWD: /usr/sbin/useradd, PASSWD: /usr/bin/passwd' | sudo tee /etc/sudoers.d/theo", "sudo chmod 0440 /etc/sudoers.d/theo"], "passwd" },
        { "rhcsa-users-sudo-commands", ["printf 'theo ALL=(root) NOPASSWD: /usr/sbin/useradd\\ntheo ALL=(root) NOPASSWD: /usr/bin/passwd\\n' | sudo tee /etc/sudoers.d/theo", "sudo chmod 0440 /etc/sudoers.d/theo"], "" },

        { "rhcsa-users-sudo-group", [Sysops, "echo 'rafael ALL=(ALL) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/rafael", "sudo chmod 0440 /etc/sudoers.d/rafael"], "everyone" },
        { "rhcsa-users-sudo-group", [Sysops, "echo '%sysops ALL=(ALL) NOPASSWD: ALL' | sudo tee -a /etc/sudoers"], "sudoers" },

        { "rhcsa-software-update", ["sudo dnf update -y"], "others" },
        { "rhcsa-software-update", ["sudo dnf upgrade -y expat"], "" },

        { "rhcsa-users-leavers", ["sudo usermod -s /sbin/nologin julia", "sudo userdel -r marco"], "" },
        { "rhcsa-users-leavers", ["sudo userdel -r marco"], "locked" },

        { "rhcsa-systems-renice", ["sudo renice -n {nice} -p $(pgrep -f /usr/local/bin/{name})", "ps -o pid,ni -p $(pgrep -f /usr/local/bin/{name}) | sudo tee /root/priority.txt"], "" },
        { "rhcsa-systems-renice", ["ps -o pid,ni -p $(pgrep -f /usr/local/bin/{name}) | sudo tee /root/priority.txt"], "report" },

        { "rhcsa-security-ssh-root", ["ssh student@serverb", "yes", "student", "echo 'AllowUsers student' | sudo tee /etc/ssh/sshd_config.d/01-users.conf" + Ssh, "exit"], "" },
        { "rhcsa-security-ssh-root", ["ssh student@serverb", "yes", "student", "echo 'AllowUsers student root' | sudo tee /etc/ssh/sshd_config.d/01-users.conf" + Ssh, "exit"], "root" },
    };

    [Theory]
    [MemberData(nameof(Ways))]
    public async Task A_way_of_answering_is_graded_for_what_it_does(string id, string[] lines, string failing)
    {
        var picked = Library.Find(id)!;
        picked = picked with { Variables = picked.Variables.ToDictionary(v => v.Key, v => new[] { v.Value[0] }) };
        var exercise = ExerciseLibrary.Instantiate(picked, 0);
        var lab = new SimulatedLab();
        foreach (var step in exercise.Operations) lab.Machine.Apply(step);
        var shell = new SimCommands(lab.Machine);
        foreach (var line in lines)
        {
            var filled = picked.Variables.Aggregate(line, (text, v) => text.Replace("{" + v.Key + "}", v.Value[0]));
            _ = shell.Waiting is null ? shell.Run(filled) : shell.Answer(filled);
        }
        var probes = exercise.Checks.Select(c => Veyra.Labs.Environments.RockyCatalog.Instance.Probe(c.Condition)).ToList();
        var output = await lab.RunChecksAsync([.. probes.Select(p => p.Command)], CancellationToken.None);
        Assert.Equal(failing, string.Join(" ", exercise.Checks.Where((_, i) => !probes[i].Passes(output[i])).Select(c => c.Id)));
    }
}
