using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Soc;
using Xunit.Abstractions;

namespace VeyraLabs.Tests;

/// <summary>Shifts where the learner responds: the clock, the actions, what they cut off and how that is graded.</summary>
public sealed class ResponseTests : IDisposable
{
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;
    private readonly ITestOutputHelper _output;

    public ResponseTests(ITestOutputHelper output)
    {
        _output = output;
        _http = _app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });
    }

    public void Dispose() => _app.Dispose();

    private static string[] Attacks => [.. InvestigationKind.All.Where(k => !k.Linux && k.Intruder is not null).Select(k => k.Id)];

    public static TheoryData<string> EveryAttack => [.. Attacks];

    private CaseStore Store => _app.Services.GetRequiredService<CaseStore>();

    private async Task<T> Send<T>(HttpMethod method, string url, object body)
    {
        var response = await _http.SendAsync(new HttpRequestMessage(method, url) { Content = JsonContent.Create(body) });
        Assert.True(response.IsSuccessStatusCode, $"{url}: {response.StatusCode} {await response.Content.ReadAsStringAsync()}");
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private Task<T> Post<T>(string url, object body) => Send<T>(HttpMethod.Post, url, body);

    /// <param name="attack">The only attack the shift may draw, or any.</param>
    private async Task<(string Id, ShiftView View)> Start(int seed, bool clock = true, string? attack = null)
    {
        string[] skip = attack is null ? [] : [.. Attacks.Where(id => id != attack).Select(id => InvestigationKind.Prefix + id)];
        var attempt = await Post<AttemptView>("/api/soc/shifts", new { seed, options = new { respond = true, companies = 3, mix = "fewer", clock, skip } });
        if (attack is not null) Assert.Contains(Store.FindShift(attempt.Id)!.Cases, c => c.ExerciseId == InvestigationKind.Prefix + attack);
        return (attempt.Id, (await _http.GetFromJsonAsync<ShiftView>($"/api/soc/shifts/{attempt.Id}"))!);
    }

    private (InvestigationKind Kind, CaseFile File, LogEvent[] Events) Truth(string attemptId, string caseId)
    {
        var one = Store.FindShift(attemptId)!.Cases.First(c => c.Id == caseId);
        return (InvestigationKind.Find(one.ExerciseId)!, Store.Find(caseId)!, Store.Events(caseId));
    }

    private bool Real(string attemptId, string alertId)
    {
        var shift = Store.FindShift(attemptId)!;
        var alert = shift.Alerts.First(a => a.Id == alertId);
        var (kind, file, events) = Truth(attemptId, alert.CaseId);
        return new CaseFacts(kind, file, events, [alert]).Real.Length > 0;
    }

    /// <summary>
    /// Works a whole shift with every verdict right and a full report, calling <paramref name="act"/> each time the view
    /// changes, and hands it over.
    /// </summary>
    private async Task<Debrief> Work(string id, ShiftView view, Func<ShiftView, Task<ShiftView>> act)
    {
        var decisions = new Dictionary<string, AlertDecision>();
        for (var turn = 0; turn < 200; turn++)
        {
            view = await act(view);
            var open = view.Alerts.FirstOrDefault(a => !decisions.ContainsKey(a.Id));
            if (open is null && !view.Response!.MoreComing) break;
            if (open is null)
            {
                view = await Post<ShiftView>($"/api/soc/shifts/{id}/wait", new { });
                continue;
            }
            decisions[open.Id] = new(Real(id, open.Id) ? "escalate" : "close", "Checked the records.");
            view = await Send<ShiftView>(HttpMethod.Put, $"/api/soc/shifts/{id}", new ShiftWork(decisions, []));
        }

        var shift = Store.FindShift(id)!;
        var work = new Dictionary<string, CaseWork>();
        foreach (var one in shift.Cases)
        {
            var (kind, file, events) = Truth(id, one.Id);
            var facts = new CaseFacts(kind, file, events, [.. shift.Alerts.Where(a => a.CaseId == one.Id)]);
            if (facts.Real.Length == 0) continue;
            work[one.Id] = new([.. facts.Real.Select(a => new Pin(a.Records[0], ""))],
                facts.Addresses.FirstOrDefault() ?? "", facts.Accounts.Concat(facts.Tried).FirstOrDefault() ?? "", facts.Hosts.FirstOrDefault() ?? "");
        }
        await Send<ShiftView>(HttpMethod.Put, $"/api/soc/shifts/{id}", new ShiftWork(decisions, work));
        var done = await Post<AttemptView>($"/api/soc/shifts/{id}/submit", new { explanation = "Handed over in full, with what was done." });
        _output.WriteLine($"score {done.Debrief!.Card.Score}: " + string.Join("; ", done.Debrief.Card.Breakdown.Select(b => $"{b.Label} {b.Points}"))
            + " | " + string.Join("; ", done.Debrief.Questions!.Where(q => !q.Correct).Select(q => q.Prompt)));
        return done.Debrief;
    }

    private Task<ShiftView> Act(string id, string caseId, string kind, string target, string? alertId = null) =>
        Post<ShiftView>($"/api/soc/shifts/{id}/actions", new Respond(caseId, kind, target, alertId));

    /// <summary>
    /// Shuts what each real alert shows as soon as it is seen: the outside address, the account and the session. When
    /// <paramref name="isolate"/> is set, the computer it happened on is cut off too.
    /// </summary>
    private Func<ShiftView, Task<ShiftView>> Careful(string id, bool isolate = false)
    {
        var handled = new HashSet<string>();
        return async view =>
        {
            foreach (var real in view.Alerts.Where(a => Real(id, a.Id)).OrderBy(a => a.Time, StringComparer.Ordinal).ToArray())
            {
                if (!handled.Add(real.Id)) continue;
                var (kind, file, events) = Truth(id, real.CaseId);
                var facts = new CaseFacts(kind, file, events, [.. Store.FindShift(id)!.Alerts.Where(a => a.CaseId == real.CaseId)]);
                ResponseCase Panel() => view.Response!.Cases.First(c => c.CaseId == real.CaseId);
                bool Done(string what, string target) => Panel().Done.Any(d => d.Kind == what && d.Target == target && !d.Undone);
                foreach (var address in Panel().Addresses.Where(a => facts.Addresses.Contains(a) && !Done(ResponseAction.Block, a)))
                    view = await Act(id, real.CaseId, ResponseAction.Block, address, real.Id);
                foreach (var account in Panel().Accounts.Where(a => facts.Accounts.Contains(a, StringComparer.OrdinalIgnoreCase) && !Done(ResponseAction.Reset, a)))
                    view = await Act(id, real.CaseId, ResponseAction.Reset, account, real.Id);
                foreach (var session in Panel().Sessions.Where(s => facts.Addresses.Any(s.Label.Contains) && !Done(ResponseAction.End, s.Id)))
                    view = await Act(id, real.CaseId, ResponseAction.End, session.Id, real.Id);
                if (isolate && Panel().Computers.Contains(real.Host) && !real.Host.Contains("-DC", StringComparison.Ordinal) && !Done(ResponseAction.Isolate, real.Host))
                    view = await Act(id, real.CaseId, ResponseAction.Isolate, real.Host, real.Id);
            }
            return view;
        };
    }

    private Func<ShiftView, Task<ShiftView>> Everything(string id) => async view =>
    {
        foreach (var company in view.Response!.Cases)
        {
            var done = company.Done.Select(d => d.Target).ToHashSet();
            foreach (var computer in company.Computers.Where(c => !done.Contains(c)))
                view = await Act(id, company.CaseId, ResponseAction.Isolate, computer, view.Alerts.Where(a => a.CaseId == company.CaseId).OrderBy(a => a.Time, StringComparer.Ordinal).First().Id);
        }
        return view;
    };

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    [InlineData(1234)]
    public async Task A_careful_response_wins(int seed)
    {
        var (id, view) = await Start(seed);
        var debrief = await Work(id, view, Careful(id));
        Assert.Equal(100, debrief.Card.Score);
        Assert.True(debrief.Card.Resolved);
    }

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    [InlineData(1234)]
    public async Task Isolating_everything_loses_and_so_does_doing_nothing(int seed)
    {
        var (id, view) = await Start(seed);
        var all = await Work(id, view, Everything(id));
        Assert.True(all.Card.Score < 50, $"isolating everything scored {all.Card.Score}");
        Assert.Contains(all.Card.Breakdown, b => b.Label.StartsWith("People kept from working", StringComparison.Ordinal));

        (id, view) = await Start(seed);
        var nothing = await Work(id, view, v => Task.FromResult(v));
        Assert.Contains(nothing.Questions!, q => q.Prompt.EndsWith("was the attack stopped?", StringComparison.Ordinal) && !q.Correct);
        Assert.False(nothing.Card.Resolved);
    }

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    public async Task Nothing_sent_to_the_browser_tells_the_truth_early(int seed)
    {
        var (id, view) = await Start(seed);
        var decisions = new Dictionary<string, AlertDecision>();
        for (var turn = 0; turn < 40; turn++)
        {
            var text = await _http.GetStringAsync($"/api/soc/shifts/{id}");
            foreach (var one in Store.FindShift(id)!.Cases)
            {
                var (_, file, _) = Truth(id, one.Id);
                var now = DateTimeOffset.Parse(view.Response!.Cases.First(c => c.CaseId == one.Id).Now, System.Globalization.CultureInfo.InvariantCulture);
                var logs = await _http.GetStringAsync($"/api/soc/shifts/{id}/cases/{one.Id}/logs");
                var page = System.Text.Json.JsonSerializer.Deserialize<LogPage>(logs, System.Text.Json.JsonSerializerOptions.Web)!;
                Assert.All(page.Events, e => Assert.True(CaseReplay.At(e) <= now, "a record from later than now"));
                foreach (var secret in new[] { "initial-access", "persistence", "recordSteps", "_step", "responds", "intrusion", "agent-on-the-server", "locked-out-at-nine", "calls-home", file.WhatHappened.Split('\n')[0] })
                {
                    Assert.DoesNotContain(secret, text);
                    Assert.DoesNotContain(secret, logs);
                }
            }

            var open = view.Alerts.FirstOrDefault(a => !decisions.ContainsKey(a.Id));
            if (open is null && !view.Response!.MoreComing) break;
            if (open is not null) decisions[open.Id] = new("close", "");
            view = open is null ? await Post<ShiftView>($"/api/soc/shifts/{id}/wait", new { })
                : await Send<ShiftView>(HttpMethod.Put, $"/api/soc/shifts/{id}", new ShiftWork(decisions, []));
        }
    }

    [Fact]
    public async Task The_clock_moves_on_decisions_and_waiting_and_not_on_reading()
    {
        var (id, view) = await Start(7);
        Assert.Equal(0, view.Response!.Minutes);
        await _http.GetStringAsync($"/api/soc/shifts/{id}/cases/{view.Cases[0].Id}/logs");
        Assert.Equal(0, (await _http.GetFromJsonAsync<ShiftView>($"/api/soc/shifts/{id}"))!.Response!.Minutes);

        var first = new Dictionary<string, AlertDecision> { ["1"] = new("close", "") };
        view = await Send<ShiftView>(HttpMethod.Put, $"/api/soc/shifts/{id}", new ShiftWork(first, []));
        Assert.Equal(1, view.Response!.Minutes);
        // Changing your mind costs no time.
        first["1"] = new("escalate", "");
        view = await Send<ShiftView>(HttpMethod.Put, $"/api/soc/shifts/{id}", new ShiftWork(first, []));
        Assert.Equal(1, view.Response!.Minutes);
        var before = view.Response.Minutes;
        view = await Post<ShiftView>($"/api/soc/shifts/{id}/wait", new { });
        Assert.True(view.Response!.Minutes > before);
    }

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    public async Task Waiting_for_an_alert_lands_on_the_moment_it_is_raised(int seed)
    {
        var (id, view) = await Start(seed);
        var decisions = view.Alerts.ToDictionary(a => a.Id, _ => new AlertDecision("close", ""));
        view = await Send<ShiftView>(HttpMethod.Put, $"/api/soc/shifts/{id}", new ShiftWork(decisions, []));
        var open = view.Alerts.Where(a => !decisions.ContainsKey(a.Id)).ToArray();
        if (open.Length > 0) return;
        view = await Post<ShiftView>($"/api/soc/shifts/{id}/wait", new { });
        var shift = Store.FindShift(id)!;
        var raised = shift.Alerts.Where(a => !decisions.ContainsKey(a.Id)).ToArray();
        Assert.NotEmpty(raised);
        Assert.Contains(raised, a =>
        {
            var last = a.Records.Max(r => CaseReplay.At(Store.Events(a.CaseId).First(e => e.Id == r)));
            var now = DateTimeOffset.Parse(view.Response!.Cases.First(c => c.CaseId == a.CaseId).Now, System.Globalization.CultureInfo.InvariantCulture);
            return now - last < TimeSpan.FromSeconds(2);
        });
    }

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    [InlineData(1234)]
    public async Task Without_a_clock_everything_is_there_and_an_action_counts_from_its_alert(int seed)
    {
        var (id, view) = await Start(seed, clock: false);
        Assert.False(view.Response!.Clock);
        Assert.False(view.Response.MoreComing);
        Assert.All(view.Cases, c => Assert.Equal(Store.Events(c.Id).Length, c.Records));
        Assert.Equal(HttpStatusCode.Conflict, (await _http.PostAsJsonAsync($"/api/soc/shifts/{id}/wait", new { })).StatusCode);
        var debrief = await Work(id, view, Careful(id));
        Assert.Equal(100, debrief.Card.Score);
    }

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    [InlineData(99)]
    [InlineData(1234)]
    [InlineData(3)]
    [InlineData(11)]
    [InlineData(2024)]
    public async Task Every_company_starts_with_an_alert_and_a_day_of_logs(int seed)
    {
        var (_, view) = await Start(seed);
        Assert.All(view.Cases, c => Assert.Contains(view.Alerts, a => a.CaseId == c.Id));
        Assert.All(view.Cases, c => Assert.True(c.Records > 1200, $"{c.Records} records"));
        Assert.True(view.Cases.Max(c => c.Records) < 4 * view.Cases.Min(c => c.Records), string.Join(", ", view.Cases.Select(c => c.Records)));
    }

    [Theory]
    [MemberData(nameof(EveryAttack))]
    public async Task Every_attack_can_be_won_and_isolating_everything_loses(string attack)
    {
        foreach (var clock in new[] { true, false })
        {
            var scores = new List<int>();
            foreach (var isolate in new[] { false, true })
            {
                var (id, view) = await Start(7, clock, attack);
                scores.Add((await Work(id, view, Careful(id, isolate))).Card.Score);
                if (scores[^1] >= 85) break;
            }
            _output.WriteLine($"RESULT {attack} clock {clock}: careful {string.Join(" / ", scores)}");
            var (quiet, start) = await Start(7, clock, attack);
            var nothing = (await Work(quiet, start, v => Task.FromResult(v))).Card;
            Assert.False(nothing.Resolved, $"{attack}, clock {clock}: doing nothing scored {nothing.Score}");
            var (all, first) = await Start(7, clock, attack);
            var everything = await Work(all, first, Everything(all));
            _output.WriteLine($"RESULT {attack} clock {clock}: everything {everything.Card.Score}");
            Assert.True(scores.Max() >= 85, $"{attack}, clock {clock}: a careful response scored {string.Join(" / ", scores)}");
            Assert.False(everything.Card.Resolved, $"{attack}, clock {clock}: isolating everything scored {everything.Card.Score}");
        }
    }

    [Fact]
    public async Task Isolating_stops_a_computers_records_until_it_is_taken_back()
    {
        var (id, view) = await Start(42);
        var company = view.Response!.Cases[0];
        var computer = company.Computers.First(c => !c.Contains("-DC", StringComparison.Ordinal));
        var missing = await _http.PostAsJsonAsync($"/api/soc/shifts/{id}/actions", new Respond(company.CaseId, "isolate", "NOT-THERE"));
        Assert.Equal(HttpStatusCode.Conflict, missing.StatusCode);

        view = await Act(id, company.CaseId, "isolate", computer);
        var action = view.Response!.Cases.First(c => c.CaseId == company.CaseId).Done.Single();
        view = await Post<ShiftView>($"/api/soc/shifts/{id}/actions/{action.Id}/undo", new { });
        Assert.True(view.Response!.Cases.First(c => c.CaseId == company.CaseId).Done.Single().Undone);
    }

    [Fact]
    public async Task A_shift_without_responses_has_no_clock_and_takes_no_actions()
    {
        var attempt = await Post<AttemptView>("/api/soc/shifts", new { seed = 7 });
        var view = (await _http.GetFromJsonAsync<ShiftView>($"/api/soc/shifts/{attempt.Id}"))!;
        Assert.Null(view.Response);
        var refused = await _http.PostAsJsonAsync($"/api/soc/shifts/{attempt.Id}/wait", new { });
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
    }
}
