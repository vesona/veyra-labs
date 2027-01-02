using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Logs;

namespace VeyraLabs.Tests;

public sealed class LogSearchTests : IDisposable
{
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;

    public LogSearchTests() => _http = _app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });

    public void Dispose() => _app.Dispose();

    private static string[] Rows(string query) =>
        [.. Kql.Run(query, LogTables.Lesson).Rows.Select(r => string.Join(" ", r.Values.Select(Kql.Text)))];

    /// <summary>For tools/kql-compare: with VEYRALABS_KQL_COMPARE set to a file, writes the tables and what every query gives here.</summary>
    [Fact]
    public void Queries_can_be_written_out_for_the_real_engine()
    {
        var path = Environment.GetEnvironmentVariable("VEYRALABS_KQL_COMPARE");
        if (string.IsNullOrEmpty(path)) return;
        var source = _app.Services.GetRequiredService<IInvestigationSource>();
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(root.FullName, "AGENTS.md"))) root = root.Parent!;
        var probes = File.ReadAllText(Path.Combine(root.FullName, "tools", "kql-compare", "queries.kql")).ReplaceLineEndings("\n")
            .Split("\n\n", StringSplitOptions.RemoveEmptyEntries).Select(q => q.Trim()).Where(q => !q.Split('\n').All(l => l.StartsWith("//", StringComparison.Ordinal)));
        var lesson = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Learning", "Content", "log-queries.lesson.json")))!;
        var taught = lesson["parts"]!.AsArray().SelectMany(p => new[] { "steps", "walk", "goals" }.SelectMany(k => p![k]?.AsArray().ToArray() ?? []))
            .Select(i => (string)(i!["type"] ?? i["command"])!);
        var exercises = LogExercises.Searches.Select(e => e.OneWay).Concat(LogExercises.Rules.Select(e => e.OneWay)).ToArray();

        System.Text.Json.Nodes.JsonObject Table(string name, LogTable table, IEnumerable<string> queries) => new()
        {
            ["name"] = name,
            ["table"] = table.Name,
            ["columns"] = new System.Text.Json.Nodes.JsonArray([.. (table.Name == LogTables.Syslog ? LogTables.SyslogColumns : LogTables.Columns).Select(c => new System.Text.Json.Nodes.JsonArray(c.Name, c.Type))]),
            ["rows"] = Strings(table.Rows.Select(r => r.Select(v => v is DateTime t ? t.ToString("o") : Kql.Text(v)))),
            ["cases"] = new System.Text.Json.Nodes.JsonArray([.. queries.Select(q => Case(q, table))]),
        };
        static System.Text.Json.Nodes.JsonArray Strings(IEnumerable<IEnumerable<string>> rows) =>
            new([.. rows.Select(r => new System.Text.Json.Nodes.JsonArray([.. r.Select(v => (System.Text.Json.Nodes.JsonNode)v)]))]);
        static System.Text.Json.Nodes.JsonObject Case(string query, LogTable table)
        {
            try
            {
                var result = Kql.Run(query, table);
                return new() { ["query"] = query, ["columns"] = new System.Text.Json.Nodes.JsonArray([.. result.Columns.Select(c => (System.Text.Json.Nodes.JsonNode)c)]), ["rows"] = Strings(result.Rows.Select(r => r.Values.Select(Kql.Text))) };
            }
            catch (KqlException e) { return new() { ["query"] = query, ["error"] = e.Message }; }
        }

        var linuxTaught = new[] { "password-guessing", "account-takeover" }
            .Select(id => System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Learning", "Content", id + ".lesson.json")))!)
            .SelectMany(linux => linux["parts"]!.AsArray()).SelectMany(p => new[] { "steps", "walk", "goals" }.SelectMany(k => p![k]?.AsArray().ToArray() ?? []))
            .Select(i => (string?)(i!["type"] ?? i["command"])).OfType<string>();
        var all = probes.Concat(taught).Concat(linuxTaught).ToArray();
        bool Linux(string q) => q.StartsWith(LogTables.Syslog, StringComparison.Ordinal);
        var tables = new System.Text.Json.Nodes.JsonArray(Table("lesson", LogTables.Lesson, all.Where(q => !Linux(q)).Concat(exercises)),
            Table("linux lesson", LogTables.SyslogLesson, all.Where(Linux)),
            Table("linux week", LogTables.FromSsh(SshDays.Make(4127).Lines), [ServerRules.Guessing.Rule.OneWay]),
            Table("linux accounts week", LogTables.FromSsh(AccountDays.Make(4127).Lines), [ServerRules.Accounts.Rule.OneWay]));
        foreach (var seed in new[] { 4127, 6011, 9583 })
            tables.Add(Table($"days {seed}", LogTables.From(source.GenerateDays("failed-logons", seed).Events), exercises));
        File.WriteAllText(path, new System.Text.Json.Nodes.JsonObject { ["tables"] = tables }.ToJsonString());
    }

    /// <summary>A result as the lesson shows it: columns lined up with spaces.</summary>
    internal static string Printed(string query)
    {
        var result = Kql.Run(query, Kql.TableOf(query) == LogTables.Syslog ? LogTables.SyslogLesson : LogTables.Lesson);
        string[][] lines = [result.Columns, .. result.Rows.Select(r => r.Values.Select(Kql.Text).ToArray())];
        var widths = result.Columns.Select((_, i) => lines.Max(l => l[i].Length)).ToArray();
        var text = lines.Select(l => string.Join("  ", l.Select((v, i) => v.PadRight(widths[i]))).TrimEnd()).ToList();
        if (result.Rows.Length == 0) text.Add("(no rows)");
        return string.Join('\n', text);
    }

    [Theory]
    [InlineData("log-queries", 20)]
    [InlineData("password-guessing", 10)]
    [InlineData("account-takeover", 4)]
    public void The_lesson_shows_what_its_queries_print(string id, int atLeast)
    {
        var lesson = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Learning", "Content", id + ".lesson.json")))!;
        var checkedOutputs = 0;
        foreach (var part in lesson["parts"]!.AsArray())
        {
            foreach (var kind in new[] { "steps", "walk", "goals" })
            {
                foreach (var item in part![kind]?.AsArray() ?? [])
                {
                    // Records to read and judgments have no query.
                    if ((string?)(item!["type"] ?? item["command"]) is not { } query) continue;
                    Assert.Equal(Printed(query), (string)item["output"]!);
                    checkedOutputs++;
                }
            }
        }
        Assert.True(checkedOutputs > atLeast);
    }

    [Theory]
    // Text: == is case-sensitive, =~ is not; has matches whole terms and contains any part.
    [InlineData("SecurityEvent | where TargetUserName == \"TOM\" | count", "0")]
    [InlineData("SecurityEvent | where TargetUserName =~ \"TOM\" | count", "3")]
    [InlineData("SecurityEvent | where Computer has \"pine\" and Computer !has \"pin\" and Computer contains \"PIN\" | count", "16")]
    [InlineData("SecurityEvent | where Account has \"svc\" | count", "4")]
    [InlineData("SecurityEvent | where TargetUserName in (\"tom\", \"WEI\") | count", "3")]
    [InlineData("SecurityEvent | where TargetUserName in~ (\"tom\", \"WEI\") | count", "5")]
    [InlineData("SecurityEvent | where Account == @\"PINE\\tom\" | count", "3")]
    // and binds tighter than or.
    [InlineData("SecurityEvent | where EventID == 4624 or EventID == 4625 and TargetUserName == \"tom\" | count", "7")]
    // Times.
    [InlineData("SecurityEvent | where TimeGenerated between (datetime(2027-03-08 09:00) .. 1h) | count", "4")]
    [InlineData("SecurityEvent | where TimeGenerated > ago(1h) | count", "1")]
    [InlineData("SecurityEvent | where ipv4_is_private(IpAddress) == false | count", "6")]
    // Text is read as a number beside a number, and an empty value differs from any value.
    [InlineData("SecurityEvent | where EventID == \"4625\" | count", "11")]
    [InlineData("SecurityEvent | extend n = 1 / 0 | where n != 1 | count", "16")]
    // A remainder is never below zero.
    [InlineData("SecurityEvent | take 1 | extend x = -7 % 3 | project x", "2")]
    public void A_query_means_what_it_means_in_KQL(string query, string count) => Assert.Equal([count], Rows(query));

    [Fact]
    public void Summarize_and_sort_name_and_order_columns_as_KQL_does()
    {
        var result = Kql.Run("SecurityEvent | where EventID == 4625 | summarize count(), dcount(TargetUserName), max(TimeGenerated) by IpAddress | sort by count_", LogTables.Lesson);
        Assert.Equal(["IpAddress", "count_", "dcount_TargetUserName", "max_TimeGenerated"], result.Columns);
        // Sorting is from high to low unless asc is written.
        Assert.Equal([5L, 4L, 1L, 1L], result.Rows.Select(r => (long)r.Values[1]!));
        Assert.Equal(["00:15:01"], Rows("SecurityEvent | where TargetUserName == \"svc-print\" | summarize a = min(TimeGenerated), b = max(TimeGenerated) | project b - a"));
        // No rows to count still gives one row, and none when grouped.
        Assert.Equal(["0"], Rows("SecurityEvent | where EventID == 1 | summarize count()"));
        Assert.Empty(Rows("SecurityEvent | where EventID == 1 | summarize count() by Computer"));
    }

    [Theory]
    [InlineData("securityevent", "case-sensitive")]
    [InlineData("SecurityEvent | where eventid == 4625", "write EventID")]
    [InlineData("SecurityEvent | where EventID = 4625", "use ==")]
    [InlineData("SecurityEvent | where EventID > \"4624\"", "cannot be compared")]
    [InlineData("SecurityEvent | join (SecurityEvent) on IpAddress", "real KQL")]
    [InlineData("SecurityEvent | where Account == \"PINE\\sam\"", "backslash")]
    [InlineData("SecurityEvent | summarize percentile(LogonType, 50)", "takes only")]
    [InlineData("SecurityEvent | where Computer matches regex \"a\"", "real KQL")]
    [InlineData("SecurityEvent | where strlen(Computer) > 1", "not run here")]
    [InlineData("SecurityEvent where EventID == 4625", "Expected |")]
    [InlineData("SecurityEvent | where ((((((((((((((((((((((((((((((((((((((((((((true))))))))))))))))))))))))))))))))))))))))))))", "brackets")]
    public void What_cannot_run_says_why(string query, string part) =>
        Assert.Contains(part, Assert.Throws<KqlException>(() => Kql.Run(query, LogTables.Lesson)).Message);

    [Fact]
    public void Every_exercise_can_be_passed_on_any_days()
    {
        var source = _app.Services.GetRequiredService<IInvestigationSource>();
        foreach (var seed in Enumerable.Range(1, 25).Append(4127).Append(6011).Append(9583))
        {
            var days = source.GenerateDays("failed-logons", seed);
            var table = LogTables.From(days.Events);
            foreach (var search in LogExercises.Searches)
            {
                var answer = Kql.Run(search.OneWay, table);
                Assert.True(answer.Rows.Length > 0 && LogService.Compare(search, answer, answer).Passed, $"{search.Id} on {seed}");
                Assert.False(LogService.Compare(search, Kql.Run("SecurityEvent", table), answer).Passed, $"{search.Id} passes with no work on {seed}");
            }
            foreach (var rule in LogExercises.Rules)
            {
                var judged = LogService.Judge(rule, Kql.Run(rule.OneWay, table), table, days);
                Assert.True(judged.Attacks - judged.Caught <= rule.MaxMissed && judged.FalseAlarms <= rule.MaxFalse && judged.Alerts <= rule.MaxAlerts,
                    $"{rule.Id} on {seed}: caught {judged.Caught} of {judged.Attacks}, {judged.FalseAlarms} false, {judged.Alerts} alerts");
                // A rule that alerts on every address with a failure is too noisy.
                var lazy = LogService.Judge(rule, Kql.Run("SecurityEvent | where EventID == 4625 | summarize count() by IpAddress", table), table, days);
                Assert.True(lazy.FalseAlarms > rule.MaxFalse || lazy.Alerts > rule.MaxAlerts, $"{rule.Id} passes with no thought on {seed}");
            }
        }
    }

    [Fact]
    public async Task A_result_passes_whatever_query_made_it_and_is_remembered()
    {
        var wrong = await Run("SecurityEvent | where EventID == 4624", "failed");
        Assert.False(wrong.Passed);
        Assert.Null(wrong.OneWay);

        var right = await Run("SecurityEvent | where EventID != 4624 | project TimeGenerated, IpAddress", "failed");
        Assert.True(right.Passed);
        Assert.NotNull(right.OneWay);

        var other = await Run("SecurityEvent | summarize n = countif(EventID == 4625) by Source = IpAddress | where n > 0 | sort by n desc", "per-address");
        Assert.True(other.Passed, other.Message);

        var list = await _http.GetFromJsonAsync<LogList>("/api/soc/logs");
        Assert.Equal(["failed", "per-address"], list!.Tasks.Where(t => t.Solved).Select(t => t.Id));
    }

    [Fact]
    public async Task A_rule_must_say_who_each_alert_is_about()
    {
        foreach (var query in new[] { "SecurityEvent | summarize count()", "SecurityEvent | summarize IpAddress = max(IpAddress)" })
        {
            var answer = await _http.PostAsJsonAsync("/api/soc/logs/run", new RunLogQuery(query, "all-four"));
            Assert.Equal(HttpStatusCode.BadRequest, answer.StatusCode);
        }
    }

    private static bool Meets(LogRule rule, RuleResult r) => r.Attacks - r.Caught <= rule.MaxMissed && r.FalseAlarms <= rule.MaxFalse && r.Alerts <= rule.MaxAlerts;

    private static RuleResult Judged(ServerRule server, string query, int seed)
    {
        var (days, lines) = server.Week(seed);
        var table = LogTables.FromSsh(lines);
        var message = Array.IndexOf(table.Columns, "SyslogMessage");
        return LogService.Judge(server.Rule, Kql.Run(query, table), table, days, row => server.Who((string)row[message]!), server.Column, server.Several);
    }

    [Fact]
    public void A_servers_rule_can_be_passed_on_any_week()
    {
        foreach (var server in ServerRules.All)
        {
            foreach (var seed in Enumerable.Range(1, 200).Append(4127).Append(9583))
            {
                var right = Judged(server, server.Rule.OneWay, seed);
                Assert.True(Meets(server.Rule, right), $"{server.Rule.Id} on {seed}: caught {right.Caught} of {right.Attacks}, {right.FalseAlarms} false, {right.Alerts} alerts");
            }
        }
    }

    [Fact]
    public void A_servers_rule_cannot_be_passed_without_thought()
    {
        var failed = "Syslog | where SyslogMessage startswith \"Failed password\" | extend IpAddress = extract(@\"from (\\S+) port\", 1, SyslogMessage)";
        var sudo = "Syslog | where ProcessName == \"sudo\" | extend User = extract(@\"^\\s*(\\S+) :\", 1, SyslogMessage)";
        foreach (var seed in new[] { 4127, 9583 })
        {
            // Any failure, and any number of failures counted over the whole week, raise false alarms.
            Assert.False(Meets(ServerRules.Guessing.Rule, Judged(ServerRules.Guessing, failed + " | summarize count() by IpAddress", seed)), $"any failure passes on {seed}");
            Assert.False(Meets(ServerRules.Guessing.Rule, Judged(ServerRules.Guessing, failed + " | summarize n = count() by IpAddress | where n >= 5", seed)), $"a whole week passes on {seed}");
            // Nor any use of sudo, nor any use by somebody who is no administrator, nor any change to accounts by anybody.
            foreach (var lazy in new[] { sudo, sudo + " | where User !in (\"you\", \"marta\")", sudo + " | where SyslogMessage has \"useradd\" or SyslogMessage has \"bash\" or SyslogMessage has \"passwd\"" })
                Assert.False(Meets(ServerRules.Accounts.Rule, Judged(ServerRules.Accounts, lazy + " | summarize count() by User", seed)), $"{lazy} passes on {seed}");
        }
    }

    [Fact]
    public async Task The_accounts_rule_has_to_see_what_the_learner_did()
    {
        static SshLine Sudo(string user, string command) => new("2027-01-04T18:21:00Z", "app-1", null, $"{user,8} : TTY=pts/0 ; PWD=/home/{user} ; USER=root ; COMMAND={command}", "sudo");
        var rule = ServerRules.Accounts.Rule;
        async Task<LogQueryResult> Send(string query, SshLine[] lines)
        {
            var answer = await _http.PostAsJsonAsync("/api/soc/logs/run", new RunLogQuery(query, rule.Id, lines));
            Assert.True(answer.IsSuccessStatusCode, await answer.Content.ReadAsStringAsync());
            return (await answer.Content.ReadFromJsonAsync<LogQueryResult>())!;
        }
        SshLine[] calm = [Sudo("devin", "/usr/bin/systemctl restart tracker"), Sudo("you", "/usr/sbin/useradd nils")];
        // A name no made-up week has, so that leaving it out changes nothing there.
        SshLine[] tried = [.. calm, Sudo("omar", "/usr/sbin/useradd -m helper")];

        Assert.Contains("cannot be judged", (await Send(rule.OneWay, calm)).Message);
        Assert.Contains("what you did", (await Send(rule.OneWay + " | where User != \"omar\"", tried)).Message);
        var right = await Send(rule.OneWay, tried);
        Assert.True(right.Passed, right.Message);
        Assert.Equal(1, right.Total);
        Assert.True((await _http.GetFromJsonAsync<LogList>("/api/soc/logs"))!.Servers.Single(t => t.Id == rule.Id).Solved);
    }

    [Fact]
    public async Task The_servers_rule_also_has_to_see_what_the_learner_did()
    {
        static SshLine Line(int second, string what) => new($"2027-01-04T18:21:{second:00}Z", "files-1", 2001, $"{what} for scans from 198.51.100.23 port 51000 ssh2");
        async Task<LogQueryResult> Send(string query, SshLine[] lines)
        {
            var answer = await _http.PostAsJsonAsync("/api/soc/logs/run", new RunLogQuery(query, ServerRules.Guessing.Rule.Id, lines));
            Assert.True(answer.IsSuccessStatusCode, await answer.Content.ReadAsStringAsync());
            return (await answer.Content.ReadFromJsonAsync<LogQueryResult>())!;
        }
        SshLine[] many = [.. Enumerable.Range(1, 6).Select(i => Line(i, "Failed password")), Line(9, "Accepted password")];

        var looking = await Send("Syslog", many);
        Assert.False(looking.Passed);
        Assert.Equal(7, looking.Total);
        Assert.Null(looking.Rule);
        Assert.Contains("fewer than", (await Send(ServerRules.Guessing.Rule.OneWay, many[5..])).Message);
        Assert.Contains("what you did", (await Send(ServerRules.Guessing.Rule.OneWay + " | where IpAddress != \"198.51.100.23\"", many)).Message);
        Assert.Null((await Send("Syslog | project IpAddress = \"x\" | take 0", many)).OneWay);

        var right = await Send(ServerRules.Guessing.Rule.OneWay, many);
        Assert.True(right.Passed, right.Message);
        Assert.Equal(1, right.Total);
        Assert.True((await _http.GetFromJsonAsync<LogList>("/api/soc/logs"))!.Servers.Single(t => t.Id == ServerRules.Guessing.Rule.Id).Solved);
    }

    [Theory]
    [InlineData("extract(\"for (\\\\S+) from\", 1, SyslogMessage)", "deploy")]
    [InlineData("extract(@\"port (\\d+)\", 0, SyslogMessage)", "port 50122")]
    [InlineData("extract(@\"nothing (\\d+)\", 1, SyslogMessage)", "")]
    [InlineData("extract(@\"port (\\d+)\", 5, SyslogMessage)", "")]
    public void Extract_gives_one_group_of_the_match(string call, string value) =>
        Assert.Equal(value, Kql.Text(Kql.Run($"Syslog | take 1 | project v = {call}", LogTables.SyslogLesson).Rows[0].Values[0]));

    private async Task<LogQueryResult> Run(string query, string exercise)
    {
        var answer = await _http.PostAsJsonAsync("/api/soc/logs/run", new RunLogQuery(query, exercise));
        Assert.True(answer.IsSuccessStatusCode, await answer.Content.ReadAsStringAsync());
        return (await answer.Content.ReadFromJsonAsync<LogQueryResult>())!;
    }
}
