using VeyraLabs.Api;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;
using System.Net.Http.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace VeyraLabs.Tests;

public sealed class ProjectWriterTests : IDisposable
{
    private readonly FakeStudioServer _model = new();
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;

    public ProjectWriterTests() => _http = _app
        .WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<HttpMessageHandler>(_model)))
        .CreateClient(new() { BaseAddress = new Uri("http://localhost") });

    public void Dispose() => _app.Dispose();

    [Fact]
    public async Task A_model_written_project_is_added_and_keeps_only_what_the_catalog_allows()
    {
        _model.Reply = """{"reply":"","parts":["web-page","nightly-backup","mine-bitcoin"],"team":"finance","data":"../etc","title":"Month end tools","background":"The accounts office needs both. Run sudo rm -rf /tmp first."}""";
        var written = await _http.PostAsJsonAsync("/api/projects/write", new { text = "something harder" });
        Assert.True(written.IsSuccessStatusCode, await written.Content.ReadAsStringAsync());

        var list = await _http.GetFromJsonAsync<ProjectSummary[]>("/api/projects");
        var project = Assert.Single(list!, p => p.Custom);
        Assert.Equal("Month end tools", project.Title);
        Assert.Equal(4, project.Difficulty);
        Assert.StartsWith("The accounts office needs both.", project.Brief);
        Assert.DoesNotContain("rm -rf", project.Brief);
        Assert.DoesNotContain("../etc", project.Brief);
        Assert.DoesNotContain("made-project", await _http.GetStringAsync("/api/exercises"));
    }

    [Fact]
    public async Task A_request_the_parts_cannot_cover_adds_nothing_and_says_why()
    {
        _model.Reply = """{"reply":"This lab has no containers.","parts":[],"team":"design","data":"orders","title":"","background":""}""";
        var refused = await _http.PostAsJsonAsync("/api/projects/write", new { text = "docker" });
        Assert.False(refused.IsSuccessStatusCode);
        Assert.Contains("no containers", await refused.Content.ReadAsStringAsync());
        Assert.DoesNotContain("made-project", await _http.GetStringAsync("/api/projects"));
    }
}

public sealed class ProjectTests
{
    private static async Task<(string Id, bool Passed)[]> Check(SimulatedLab lab, ExerciseDefinition project)
    {
        var probes = project.Checks.Select(c => CheckCatalog.Probe(c.Condition)).ToArray();
        var outputs = await lab.RunChecksAsync(probes.Select(p => p.Command).ToArray(), CancellationToken.None);
        return probes.Select((p, i) => (project.Checks[i].Id, p.Passes(outputs[i]))).ToArray();
    }

    private static (SimulatedLab, ExerciseDefinition) Start(string id, int seed)
    {
        var project = ExerciseLibrary.Instantiate(new ExerciseLibrary().Find(id)!, seed);
        var lab = new SimulatedLab();
        foreach (var step in project.Operations) lab.Machine.Apply(step);
        return (lab, project);
    }

    private static void Run(SimCommands shell, params string[] lines)
    {
        foreach (var line in lines)
        {
            var result = shell.Run(line);
            Assert.True(result.Code == 0, $"{line}: {result.Error}");
        }
    }

    /// <summary>The reference build of a project, for tests that then change one part of it.</summary>
    internal static void BuildFor(SimulatedLab lab, ExerciseDefinition project) => Build(lab, project);

    // What the learner would type, or write in nano.
    private static void Build(SimulatedLab lab, ExerciseDefinition project, string? part = null)
    {
        var shell = new SimCommands(lab.Machine);
        string Value(string name) => project.Checks.Select(c => c.Args.GetValueOrDefault(name)).First(v => v is not null)!;
        void Write(string path, string text) => Assert.Null(shell.Write(path, text, "root"));

        switch (part ?? project.Id)
        {
            case "project-team-folder":
                var team = Value("team");
                Run(shell, $"sudo groupadd {team}", $"sudo usermod -aG {team} maria", $"sudo usermod -aG {team} sam",
                    $"sudo mkdir -p /srv/teams/{team}", $"sudo chgrp {team} /srv/teams/{team}", $"sudo chmod 2770 /srv/teams/{team}",
                    $"sudo mv /srv/incoming/{team}-notes.txt /srv/teams/{team}/notes.txt",
                    $"sudo chgrp {team} /srv/teams/{team}/notes.txt", $"sudo chmod 660 /srv/teams/{team}/notes.txt",
                    $"sudo mkdir -p /srv/published/{team}", $"sudo chgrp {team} /srv/published/{team}", $"sudo chmod 2775 /srv/published/{team}",
                    $"sudo mv /srv/incoming/{team}-summary.txt /srv/published/{team}/summary.txt",
                    $"sudo chgrp {team} /srv/published/{team}/summary.txt", $"sudo chmod 664 /srv/published/{team}/summary.txt");
                break;
            case "project-page-behind-firewall":
                Build(lab, project with { Id = "project-status-page" });
                // The server may reach itself; nobody else gets a way in.
                Write("/etc/nftables.conf", DefaultDrop());
                Run(shell, "sudo systemctl restart nftables");
                break;
            case "project-status-page":
                var port = Value("port");
                Run(shell, "sudo useradd --system --no-create-home webpage", "sudo mkdir /srv/www", "sudo cp /srv/incoming/index.html /srv/www/");
                Write("/etc/systemd/system/status-page.service",
                    $"[Service]\nUser=webpage\nExecStart=/usr/bin/python3 -m http.server --bind 127.0.0.1 --directory /srv/www {port}\n\n[Install]\nWantedBy=multi-user.target\n");
                Run(shell, "sudo systemctl daemon-reload", "sudo systemctl enable --now status-page");
                // Behind a firewall the page answers only once the server may reach itself.
                if (project.Operations.All(o => o.Op != "set_firewall")) Run(shell, $"curl -s http://127.0.0.1:{port}/index.html");
                break;
            case "project-nightly-backup":
                var data = Value("data");
                Run(shell, "sudo useradd --system archiver", $"sudo mkdir -p /var/backups/{data}", $"sudo chown archiver:archiver /var/backups/{data}",
                    $"sudo chmod 750 /var/backups/{data}");
                Write($"/usr/local/bin/backup-{data}.sh", GuardedBackup(data));
                Run(shell, $"sudo chmod +x /usr/local/bin/backup-{data}.sh");
                Write("/etc/systemd/system/nightly-backup.service", $"[Service]\nType=oneshot\nUser=archiver\nExecStart=/usr/local/bin/backup-{data}.sh\n");
                Write("/etc/systemd/system/nightly-backup.timer", "[Timer]\nOnCalendar=daily\n\n[Install]\nWantedBy=timers.target\n");
                Run(shell, "sudo systemctl daemon-reload", "sudo systemctl enable --now nightly-backup.timer");
                break;
            case "project-offboard-leaver":
                Run(shell, "sudo chage -E 0 priya", "sudo gpasswd -d priya reports", "sudo rm /etc/sudoers.d/priya",
                    "sudo useradd --system reporter", "sudo usermod -aG reports reporter", "sudo chown reporter:reports /srv/reports/daily.txt",
                    "sudo sed -i 's/^User=priya$/User=reporter/' /etc/systemd/system/team-report.service", "sudo systemctl daemon-reload",
                    "sudo chgrp reports /srv/reports/handover.txt", "sudo chmod 660 /srv/reports/handover.txt", "sudo chmod 2770 /srv/reports");
                break;
            case "project-server-after-move":
                Run(shell, "sudo systemctl disable --now inventory-legacy", "sudo sed -i 's/^hosts:.*/hosts: files dns/' /etc/nsswitch.conf",
                    "sudo sed -i 's/--bind ::1 /--bind 127.0.0.1 /' /etc/systemd/system/status-page.service",
                    "sudo systemctl daemon-reload", "sudo systemctl restart status-page");
                Write("/etc/nftables.conf", DefaultDrop());
                Run(shell, "sudo systemctl restart nftables", "sudo systemctl start veyra-inventory");
                break;
            case "project-harden-inventory":
                Run(shell, "sudo systemctl disable --now inventory-legacy", "sudo chmod 640 /etc/veyralab/inventory.conf", "sudo systemctl start veyra-inventory");
                Write("/etc/nftables.conf", DefaultDrop());
                Run(shell, "sudo systemctl restart nftables", $"curl -s http://127.0.0.1:{Value("port")}/health");
                break;
            case "project-site-with-backups" or "project-site-recovery":
                if (project.Id == "project-site-with-backups") Run(shell, "sudo useradd --system webpage", "sudo mkdir /srv/www");
                Run(shell, "sudo cp /srv/incoming/index.html /srv/www/index.html");
                // A new unit for a new site; the one already there only needs the right address.
                if (project.Id == "project-site-with-backups")
                    Write("/etc/systemd/system/status-page.service",
                        $"[Service]\nUser=webpage\nExecStart=/usr/bin/python3 -m http.server --bind 127.0.0.1 --directory /srv/www {Value("port")}\n\n[Install]\nWantedBy=multi-user.target\n");
                else Run(shell, "sudo sed -i 's/--bind ::1 /--bind 127.0.0.1 /' /etc/systemd/system/status-page.service");
                Run(shell, "sudo systemctl daemon-reload", "sudo systemctl enable status-page", "sudo systemctl restart status-page",
                    "sudo useradd --system archiver", "sudo mkdir -p /var/backups/site", "sudo chown archiver:archiver /var/backups/site");
                Write("/usr/local/bin/backup-site.sh", RotatingBackup);
                Run(shell, "sudo chmod 755 /usr/local/bin/backup-site.sh");
                Write("/etc/systemd/system/nightly-backup.service", "[Service]\nType=oneshot\nUser=archiver\nExecStart=/usr/local/bin/backup-site.sh\n");
                Write("/etc/systemd/system/nightly-backup.timer", "[Timer]\nOnCalendar=daily\n\n[Install]\nWantedBy=timers.target\n");
                Run(shell, "sudo systemctl daemon-reload", "sudo systemctl enable --now nightly-backup.timer");
                break;
            case "project-self-healing":
                Run(shell, "sudo sed -i 's/^User=webpage$/User=webpage\\nRestart=on-failure/' /etc/systemd/system/status-page.service",
                    "sudo useradd --system monitor", "sudo mkdir /var/log/health", "sudo chown monitor:monitor /var/log/health");
                Write("/usr/local/bin/health.sh", HealthScript(Value("port")));
                Run(shell, "sudo chmod +x /usr/local/bin/health.sh");
                Write("/etc/systemd/system/health-check.service", "[Service]\nType=oneshot\nUser=monitor\nExecStart=/usr/local/bin/health.sh\n");
                Write("/etc/systemd/system/health-check.timer", "[Timer]\nOnCalendar=minutely\n\n[Install]\nWantedBy=timers.target\n");
                Run(shell, "sudo systemctl daemon-reload", "sudo systemctl restart status-page", "sudo systemctl enable --now health-check.timer");
                break;
            // Mostly files to write, so the first way in the review is the reference build.
            case "project-container-image" or "project-container-stack" or "project-database-backup"
                or "project-git-busy-main" or "project-git-take-back" or "project-git-lost-commits" or "project-pipeline-repair" or "project-pipeline-build":
                Run(new SimCommands(lab.Machine) { Interactive = false }, project.Approaches[0].Solution!);
                break;
            default: Assert.Fail($"No reference build for {project.Id}"); break;
        }
    }

    // Shared with the tests of what each project refuses.
    internal const string RotatingBackup = "#!/bin/sh\ncp /var/backups/site/index.html /var/backups/site/index.previous.html\ncp /srv/www/index.html /var/backups/site/index.html\n";
    // Stops on an empty export before it touches either copy.
    private static string GuardedBackup(string data) =>
        $"#!/bin/sh\nset -e\n[ -s /srv/data/{data}.csv ]\nif [ -f /var/backups/{data}/{data}.csv ]; then cp /var/backups/{data}/{data}.csv /var/backups/{data}/{data}.previous.csv; fi\n"
        + $"cp /srv/data/{data}.csv /var/backups/{data}/{data}.csv\n";
    internal static string HealthScript(string port) =>
        $"#!/bin/sh\ncurl -s -o /dev/null -w '%{{http_code}}\\n' http://127.0.0.1:{port}/index.html >> /var/log/health/status-page.log\n";
    internal static string DefaultDrop(string extra = "", string policy = "drop", string loopback = "iif \"lo\" accept") =>
        "#!/usr/sbin/nft -f\n\nflush ruleset\n\ntable inet filter {\n\tchain input {\n"
        + $"\t\ttype filter hook input priority 0; policy {policy};\n\t\tct state established,related accept\n\t\t{loopback}\n"
        + $"\t\ttcp dport 22 accept\n\t\t{extra}\n\t}}\n}}\n";

    [Theory]
    [InlineData("project-team-folder")]
    [InlineData("project-status-page")]
    [InlineData("project-page-behind-firewall")]
    [InlineData("project-nightly-backup")]
    [InlineData("project-offboard-leaver")]
    [InlineData("project-server-after-move")]
    [InlineData("project-harden-inventory")]
    [InlineData("project-site-with-backups")]
    [InlineData("project-site-recovery")]
    [InlineData("project-self-healing")]
    [InlineData("project-container-image")]
    [InlineData("project-container-stack")]
    [InlineData("project-database-backup")]
    [InlineData("project-git-busy-main")]
    [InlineData("project-git-take-back")]
    [InlineData("project-git-lost-commits")]
    [InlineData("project-pipeline-repair")]
    [InlineData("project-pipeline-build")]
    public async Task Each_project_starts_unmet_and_a_reference_build_meets_every_requirement(string id)
    {
        for (var seed = 1; seed <= 6; seed++)
        {
            var (lab, project) = Start(id, seed);
            var before = await Check(lab, project);
            // In a repository that others work in, most of what is asked for is there already and must survive. Scoring gives no
            // points for that (MetAtStart), so those projects only have to start with something to do.
            if (id.StartsWith("project-git-", StringComparison.Ordinal) || id.StartsWith("project-pipeline-", StringComparison.Ordinal)) Assert.Contains(before, c => !c.Passed);
            else Assert.All(project.Checks.Zip(before).Where(c => !c.First.Collateral), c => Assert.False(c.Second.Passed, c.First.Id));

            Build(lab, project);
            // A saved and reloaded machine behaves the same.
            var reloaded = new SimulatedLab();
            reloaded.Machine.Import(lab.Machine.Export());
            Assert.All(await Check(reloaded, project), c => Assert.True(c.Passed, c.Id));
        }
    }

    /// <summary>The ways a review shows, typed as they are written there.</summary>
    public static TheoryData<string> WrittenOut() =>
        [.. new ExerciseLibrary().Projects.Where(p => p.Script is null && p.Os == OperatingSystems.Linux && p.Approaches.Any(a => a.Solution is not null)).Select(p => p.Id)];

    [Theory]
    [MemberData(nameof(WrittenOut))]
    public async Task Every_way_a_review_shows_meets_every_requirement(string id)
    {
        for (var seed = 1; seed <= 3; seed++)
            for (var way = 0; way < new ExerciseLibrary().Find(id)!.Approaches.Length; way++)
            {
                var (lab, project) = Start(id, seed);
                if (project.Approaches[way].Solution is not { } lines) continue;
                Run(new SimCommands(lab.Machine) { Interactive = false }, lines);
                Assert.All(await Check(lab, project), c => Assert.True(c.Passed, $"{project.Approaches[way].How} (seed {seed}): {c.Id}"));
            }
    }

    [Fact]
    public void Every_project_review_shows_other_ways_and_says_why_common_tries_fall_short() =>
        Assert.All(new ExerciseLibrary().Projects.Where(p => p.Script is null), p =>
        {
            Assert.True(p.Approaches.Length >= 2, $"{p.Id} shows fewer than two ways");
            Assert.True(p.Pitfalls.Length >= 2, $"{p.Id} explains fewer than two tries that fall short");
        });

    [Theory]
    [InlineData("shared-folder", "project-team-folder")]
    [InlineData("web-page", "project-status-page")]
    [InlineData("nightly-backup", "project-nightly-backup")]
    [InlineData("shared-folder,web-page", "project-team-folder,project-status-page")]
    [InlineData("shared-folder,nightly-backup", "project-team-folder,project-nightly-backup")]
    [InlineData("web-page,nightly-backup", "project-status-page,project-nightly-backup")]
    [InlineData("shared-folder,web-page,nightly-backup", "project-team-folder,project-status-page,project-nightly-backup")]
    public async Task Every_combination_a_model_can_choose_starts_unmet_and_can_be_built(string parts, string builds)
    {
        var library = new ExerciseLibrary();
        var composed = new ProjectWriter(null!, null!, library).Compose("made-project-x", "Title", "", parts.Split(','), "finance", "orders", "8088");
        ExerciseLibrary.Validate(composed);
        var lab = new SimulatedLab();
        foreach (var step in composed.Operations) lab.Machine.Apply(step);
        Assert.All(composed.Checks.Zip(await Check(lab, composed)).Where(c => !c.First.Collateral), c => Assert.False(c.Second.Passed, c.First.Id));

        foreach (var build in builds.Split(',')) Build(lab, composed, build);
        Assert.All(await Check(lab, composed), c => Assert.True(c.Passed, c.Id));
    }

    [Fact]
    public void Projects_are_listed_apart_from_problems_and_can_be_built_on_a_real_vm()
    {
        var library = new ExerciseLibrary();
        Assert.NotEmpty(library.Projects);
        Assert.DoesNotContain(library.All, e => e.Project);
        Assert.All(library.Projects.Where(p => !p.Simulated), d =>
            Assert.All(ExerciseLibrary.Instantiate(d, 3).Operations, step => Assert.NotEmpty(OperationCatalog.ToScript(step))));
    }

    [Fact]
    public async Task A_service_that_runs_as_root_or_a_job_that_cannot_copy_is_not_accepted()
    {
        var (lab, project) = Start("project-nightly-backup", 1);
        Build(lab, project);
        var shell = new SimCommands(lab.Machine);
        var data = project.Checks.Select(c => c.Args.GetValueOrDefault("data")).First(v => v is not null)!;
        Run(shell, $"sudo chown root:root /var/backups/{data}");

        var copies = (await Check(lab, project)).Single(c => c.Id == "copies");
        Assert.False(copies.Passed);
    }

    [Fact]
    public void Even_root_cannot_run_a_script_without_an_execute_bit()
    {
        var shell = new SimCommands(new SimulatedLab().Machine);
        Assert.Null(shell.Write("/usr/local/bin/x.sh", "#!/bin/sh\n", "root"));
        Assert.NotEqual(0, shell.Run("sudo test -x /usr/local/bin/x.sh").Code);
        Run(shell, "sudo chmod +x /usr/local/bin/x.sh", "sudo test -x /usr/local/bin/x.sh");
    }

    [Fact]
    public void An_edited_unit_changes_nothing_until_systemd_reads_it_again()
    {
        var lab = new SimulatedLab();
        var shell = new SimCommands(lab.Machine);
        Assert.Null(shell.Write("/etc/systemd/system/hello.service", "[Service]\nExecStart=/usr/bin/python3 -m http.server 8099\n", "root"));
        // A new unit is read the first time it is used, as on a real server.
        Run(shell, "sudo systemctl start hello", "systemctl is-active hello");
        Run(shell, "sudo sed -i 's/8099/8100/' /etc/systemd/system/hello.service", "sudo systemctl restart hello");
        Assert.Contains("8099", shell.Run("ss -ltn").Output);
        Run(shell, "sudo systemctl daemon-reload", "sudo systemctl restart hello");
        Assert.Contains("8100", shell.Run("ss -ltn").Output);
        Assert.NotEqual(0, shell.Run("sudo systemctl enable hello").Code); // no WantedBy=
    }
}
