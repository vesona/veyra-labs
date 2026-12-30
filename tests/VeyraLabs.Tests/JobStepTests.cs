using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class JobStepTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("veyralabs-steps-").FullName;
    private readonly Store _store;
    private readonly AttemptService _attempts;

    public JobStepTests()
    {
        _store = new Store(Path.Combine(_directory, "steps.sqlite"));
        _attempts = new AttemptService(_store, new ExerciseLibrary(), new VmwareLabs(null!, null!, _store, _ => false));
    }

    public void Dispose() => Directory.Delete(_directory, true);

    private async Task<string> Start(string exercise) => (await _attempts.StartAsync(exercise, null, 1, false)).Id;

    private async Task Type(string id, params string[] commands)
    {
        using var terminal = await _attempts.Terminal(id).OpenTerminalAsync(120, 30, _ => { }, () => { }, CancellationToken.None);
        foreach (var command in commands) terminal.Write(command + "\r");
    }

    private async Task<Debrief> Submit(string id) => (await _attempts.SubmitAsync(id, "The service was stopped and could not read its settings.")).Debrief!;

    [Fact]
    public async Task The_review_says_what_each_command_caused()
    {
        var id = await Start("inventory-offline");
        await Type(id, "systemctl status veyra-inventory", "sudo chgrp veyrasvc /etc/veyralab/inventory.conf",
            "sudo chmod 640 /etc/veyralab/inventory.conf", "sudo systemctl enable --now veyra-inventory");

        var debrief = await Submit(id);

        Assert.Equal(1, debrief.Looked);
        Assert.Equal(3, debrief.Steps.Length);
        Assert.Contains(debrief.Steps[0].Changes, c => c.StartsWith("Owner of /etc/veyralab/inventory.conf", StringComparison.Ordinal));
        Assert.Contains("veyra-inventory started", debrief.Steps[2].Changes);
        Assert.Contains("veyra-inventory now starts at boot", debrief.Steps[2].Changes);
        Assert.NotEmpty(debrief.Steps[2].Fixed);
        Assert.All(debrief.Steps, s => Assert.Empty(s.Broke));
        Assert.NotEmpty(debrief.Solution);
        // They move into the result, so a second review reads the same.
        Assert.Empty(_store.Steps(id));
    }

    [Fact]
    public async Task A_command_that_breaks_a_check_says_so()
    {
        var id = await Start("inventory-offline");
        await Type(id, "sudo chmod 644 /etc/veyralab/inventory.conf");

        var step = Assert.Single((await Submit(id)).Steps);

        Assert.NotEmpty(step.Broke);
    }

    [Fact]
    public async Task A_new_user_is_named_and_the_account_files_are_not()
    {
        var id = await Start("inventory-offline");
        await Type(id, "sudo useradd sam");

        var step = Assert.Single((await Submit(id)).Steps);

        Assert.Contains("New user sam", step.Changes);
        Assert.DoesNotContain(step.Changes, c => c.Contains("/etc/passwd", StringComparison.Ordinal));
    }

    [Fact]
    public void A_run_of_a_script_is_told_against_the_runs_before_it()
    {
        CheckOutcome Case(string label, bool passed) => new(label, label, passed, false);

        var first = JobSteps.Run([], [Case("a", true), Case("b", false)]);
        var second = JobSteps.Run([first], [Case("a", false), Case("b", true)]);

        Assert.Equal(["a"], first.Fixed);
        Assert.Equal(["b"], second.Fixed);
        Assert.Equal(["a"], second.Broke);
    }

    [Fact]
    public void A_search_is_kept_once_however_it_was_typed_and_says_what_it_turned_up()
    {
        var record = new LogEvent("r1", "2026-01-05T10:00:00Z", "Security", "PC-01", 4625, "A sign-in failed", []);
        var file = new CaseFile("", "", "", "UTC", "", 1, "", [], [new("q1", "Which?", "text", [], [], "x", "", ["r1"])]);
        void Search(string text) => SearchSteps.Keep(_store, "a", file, new(null, "PC-01", null, text, null, 0), new LogPage(1, [record], [], [], 0));

        Search("sign");
        Search("sign-in");
        Search("sign-in");
        Search("other");

        var steps = _store.Steps("a");
        Assert.Equal(["PC-01 · “sign-in”", "PC-01 · “other”"], steps.Select(s => s.Did));
        Assert.Equal(["Showed the evidence for question 1"], steps[0].Fixed);
        Assert.Empty(steps[1].Fixed);
        Assert.Contains("PC-01 and event ID 4625", SearchSteps.WayTo([record], record));
    }

    [Fact]
    public async Task A_server_is_untouched_until_something_on_it_changes()
    {
        var id = await Start("inventory-offline");
        Assert.True(_attempts.Get(id).Untouched);
        await Type(id, "systemctl status veyra-inventory");
        Assert.True(_attempts.Get(id).Untouched);
        await Type(id, "sudo chgrp veyrasvc /etc/veyralab/inventory.conf");
        Assert.False(_attempts.Get(id).Untouched);
    }

    public static TheoryData<string> PracticeTasks() =>
        [.. new ExerciseLibrary().BuiltIn.Where(e => e.Id.StartsWith("rhcsa-", StringComparison.Ordinal) && e.Exam is null).Select(e => e.Id)];

    // "Check my work" once told people who had solved a task that nothing on the server had changed.
    [Theory]
    [MemberData(nameof(PracticeTasks))]
    public async Task The_answer_of_an_RHCSA_task_counts_as_a_change(string exercise)
    {
        var attempt = await _attempts.StartAsync(exercise, null, 1, false);
        await Type(attempt.Id, ExerciseLibrary.Instantiate(new ExerciseLibrary().Find(exercise)!, attempt.Seed).Solution);

        Assert.False(_attempts.Get(attempt.Id).Untouched);
    }

    [Fact]
    public async Task Looking_around_on_either_practice_server_is_no_change()
    {
        var id = await Start("rhcsa-network-ssh-broken");
        await Type(id, "id", "sudo cat /etc/shadow", "ls -Z /var/www", "ssh student@serverb hostname", "student");

        Assert.True(_attempts.Get(id).Untouched, string.Join("; ", _store.Steps(id).SelectMany(s => s.Changes)));
    }

    [Fact]
    public async Task Changes_to_groups_passwords_and_the_second_server_are_named()
    {
        var id = await Start("rhcsa-network-ssh-broken");
        await Type(id, "sudo groupadd paint", "sudo groupmod -g 4100 paint", "sudo chage -M 40 student", "ssh student@serverb touch /tmp/note", "student");

        Assert.Equal(["New group paint", "Changed the group paint", "Changed the password settings of student", "On serverb: New file /tmp/note"],
            _store.Steps(id).SelectMany(s => s.Changes).Where(c => !c.Contains("known_hosts", StringComparison.Ordinal) && !c.Contains(".ssh", StringComparison.Ordinal)));
    }

    [Fact]
    public async Task Starting_over_drops_the_steps_of_the_server_that_is_gone()
    {
        var id = await Start("inventory-offline");
        await Type(id, "sudo systemctl enable veyra-inventory");

        await _attempts.ResetAsync(id, confirmed: false);

        Assert.Empty(_store.Steps(id));
    }

    [Fact]
    public async Task On_a_Rocky_server_the_changes_are_told_in_words()
    {
        var id = await Start("rhcsa-users-new-colleague");
        await Type(id, "sudo useradd probe", "sudo systemctl stop chronyd", "sudo firewall-cmd --add-service=http", "sudo setenforce 0",
            "sudo swapoff -a", "sudo kill -9 99999", "sudo nmcli con down enp1s0", "sudo mkdir -p /srv/a/b", "sudo hostnamectl set-hostname probe.lab.example",
            "sudo tuned-adm profile powersave", "sudo sysctl -w vm.swappiness=5", "echo true | at now + 1 hour", "sudo setsebool httpd_enable_homedirs on");
        var steps = (await Submit(id)).Steps;

        Assert.Equal("New user probe", steps[0].Changes[0]);
        Assert.Contains("New folder /home/probe", steps[0].Changes);
        Assert.Contains("chronyd.service stopped", steps[1].Changes);
        Assert.Contains("The running firewall changed", steps[2].Changes);
        Assert.Equal(["The running SELinux settings changed"], steps[3].Changes);
        Assert.DoesNotContain(steps.SelectMany(s => s.Changes), c => c.Contains("veyra", StringComparison.Ordinal));
    }
}
