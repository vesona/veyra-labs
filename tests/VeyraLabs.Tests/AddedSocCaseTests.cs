using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Soc;
using Xunit.Abstractions;

namespace VeyraLabs.Tests;

/// <summary>Cases in the alert queue, played with a right response, another right one and wrong ones.</summary>
public sealed class AddedSocCaseTests : IDisposable
{
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;
    private readonly ITestOutputHelper _output;

    public AddedSocCaseTests(ITestOutputHelper output)
    {
        _output = output;
        _http = _app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });
    }

    public void Dispose() => _app.Dispose();

    private CaseStore Store => _app.Services.GetRequiredService<CaseStore>();

    private async Task<T> Send<T>(HttpMethod method, string url, object body)
    {
        var response = await _http.SendAsync(new HttpRequestMessage(method, url) { Content = JsonContent.Create(body) });
        Assert.True(response.IsSuccessStatusCode, $"{url}: {response.StatusCode} {await response.Content.ReadAsStringAsync()}");
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    /// <summary>
    /// A shift of three companies with one of them attacked, holding the wanted case. It has no clock, so every record is
    /// there and an action counts from the alert it was taken on. Every verdict and report is right; only the response
    /// differs.
    /// </summary>
    private async Task<(Debrief Debrief, SocAlert[] Alerts)> Play(string wanted, int seed, params string[] respond)
    {
        var kind = InvestigationKind.All.Single(k => k.Id == wanted);
        var skip = InvestigationKind.All.Where(k => !k.Linux && k.Id != wanted && (k.Intruder is null) == (kind.Intruder is null))
            .Select(k => k.ExerciseId).ToArray();
        var attempt = await Send<AttemptView>(HttpMethod.Post, "/api/soc/shifts",
            new { seed, options = new { respond = true, companies = 3, mix = "fewer", clock = false, skip } });
        var shift = Store.FindShift(attempt.Id)!;
        var company = shift.Cases.First(c => c.ExerciseId == kind.ExerciseId);
        var alerts = shift.Alerts.Where(a => a.CaseId == company.Id).ToArray();
        Assert.NotEmpty(alerts);

        var decisions = new Dictionary<string, AlertDecision>();
        var work = new Dictionary<string, CaseWork>();
        foreach (var one in shift.Cases)
        {
            var events = Store.Events(one.Id);
            var mine = shift.Alerts.Where(a => a.CaseId == one.Id).ToArray();
            var facts = new CaseFacts(InvestigationKind.Find(one.ExerciseId)!, Store.Find(one.Id)!, events, mine);
            foreach (var alert in mine) decisions[alert.Id] = new(facts.Real.Contains(alert) ? "escalate" : "close", "Checked.");
            if (facts.Real.Length > 0)
                work[one.Id] = new([.. facts.Real.Select(a => new Pin(a.Records[0], ""))],
                    facts.Addresses.FirstOrDefault() ?? "", facts.Accounts.FirstOrDefault() ?? "", facts.Hosts.FirstOrDefault() ?? "");
        }
        var view = await Send<ShiftView>(HttpMethod.Put, $"/api/soc/shifts/{attempt.Id}", new ShiftWork(decisions, work));

        // The attacked company is handled properly, unless it is the one being tried.
        foreach (var one in shift.Cases)
        {
            var facts = new CaseFacts(InvestigationKind.Find(one.ExerciseId)!, Store.Find(one.Id)!, Store.Events(one.Id),
                [.. shift.Alerts.Where(a => a.CaseId == one.Id)]);
            var panel = view.Response!.Cases.First(c => c.CaseId == one.Id);
            var alert = shift.Alerts.Where(a => a.CaseId == one.Id).OrderBy(a => a.Time, StringComparer.Ordinal).First().Id;
            List<(string Kind, string Target)> actions = [];
            if (one.Id != company.Id)
            {
                if (facts.Real.Length == 0) continue;
                actions.AddRange(panel.Addresses.Where(facts.Addresses.Contains).Select(a => (ResponseAction.Block, a)));
                actions.AddRange(panel.Accounts.Where(a => facts.Accounts.Contains(a, StringComparer.OrdinalIgnoreCase)).Select(a => (ResponseAction.Reset, a)));
                actions.AddRange(panel.Sessions.Where(s => facts.Addresses.Any(s.Label.Contains)).Select(s => (ResponseAction.End, s.Id)));
            }
            else
            {
                var host = alerts[0].Host;
                var events = Store.Events(one.Id);
                foreach (var what in respond)
                    switch (what)
                    {
                        case "block": actions.AddRange(panel.Addresses.Where(facts.Addresses.Contains).Select(a => (ResponseAction.Block, a))); break;
                        case "isolate-server":
                            actions.AddRange(events.Where(e => e.EventId == 4625).Select(e => e.Host).Distinct().Where(panel.Computers.Contains)
                                .Select(h => (ResponseAction.Isolate, h)));
                            break;
                        case "isolate-all": actions.AddRange(panel.Computers.Select(c => (ResponseAction.Isolate, c))); break;
                        case "reset-locked":
                            actions.AddRange(events.Where(e => e.EventId == 4740).Select(CaseReplay.Person).OfType<string>().Distinct()
                                .Where(panel.Accounts.Contains).Select(a => (ResponseAction.Reset, a)));
                            break;
                        default: throw new ArgumentException(what);
                    }
                Assert.True(respond.Length == 0 || actions.Count > 0, $"nothing to do for {string.Join(", ", respond)} at {host}");
            }
            foreach (var (action, target) in actions)
                view = await Send<ShiftView>(HttpMethod.Post, $"/api/soc/shifts/{attempt.Id}/actions", new Respond(one.Id, action, target, alert));
        }

        var done = await Send<AttemptView>(HttpMethod.Post, $"/api/soc/shifts/{attempt.Id}/submit", new { explanation = "Handed over in full, with what was done." });
        var card = done.Debrief!.Card;
        _output.WriteLine($"{wanted} seed {seed} [{string.Join(",", respond)}]: {card.Score} resolved={card.Resolved}; "
            + string.Join("; ", card.Breakdown.Select(b => $"{b.Label} {b.Points}")) + " | "
            + string.Join("; ", done.Debrief.Questions!.Where(q => !q.Correct).Select(q => q.Prompt))
            + " | alerts: " + string.Join("; ", alerts.Select(a => $"{a.Rule}: {a.Summary}")));
        return (done.Debrief, alerts);
    }

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    public async Task Outside_lockouts_are_stopped_by_shutting_the_way_in(int seed)
    {
        var (block, alerts) = await Play("locked-out-from-outside", seed, "block");
        Assert.Contains(alerts, a => a.Rule == "repeated-lockouts");
        Assert.True(block.Card.Resolved);
        // The report names the computer that was guessed at, not the domain controller that wrote the lockout.
        var lockout = alerts.First(a => a.Rule == "repeated-lockouts");
        Assert.DoesNotContain(block.Questions!, q => q.Prompt.EndsWith("the computer affected", StringComparison.Ordinal) && q.Answer == lockout.Host);
        // Cutting the server off stops it too, and costs the people who work on it.
        var (isolate, _) = await Play("locked-out-from-outside", seed, "isolate-server");
        Assert.All(isolate.Questions!.Where(q => q.Prompt.EndsWith("was the attack stopped?", StringComparison.Ordinal)), q => Assert.True(q.Correct, q.Prompt));
        Assert.True(isolate.Card.Score <= block.Card.Score);
        var (nothing, _) = await Play("locked-out-from-outside", seed);
        Assert.False(nothing.Card.Resolved);
        // A new password does not stop someone guessing.
        await Play("locked-out-from-outside", seed, "reset-locked");
    }

    [Theory]
    [InlineData("domain-admin-for-a-reason", "domain-admin-added")]
    [InlineData("tickets-every-morning", "ticket-burst")]
    public async Task Harmless_work_is_left_alone(string id, string rule)
    {
        foreach (var seed in new[] { 7, 42 })
        {
            var (quiet, alerts) = await Play(id, seed);
            Assert.Contains(alerts, a => a.Rule == rule);
            Assert.True(quiet.Card.Resolved);
            Assert.Equal(100, quiet.Card.Score);
            var (all, _) = await Play(id, seed, "isolate-all");
            Assert.True(all.Card.Score < quiet.Card.Score);
        }
    }
}
