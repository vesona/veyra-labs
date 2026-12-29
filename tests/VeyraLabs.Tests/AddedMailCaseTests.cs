using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Soc;
using Xunit.Abstractions;

namespace VeyraLabs.Tests;

/// <summary>The cloud email cases in the alert queue, played with right and wrong responses.</summary>
public sealed class AddedMailCaseTests : IDisposable
{
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;
    private readonly ITestOutputHelper _output;

    public AddedMailCaseTests(ITestOutputHelper output)
    {
        _output = output;
        _http = _app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });
    }

    public void Dispose() => _app.Dispose();

    private async Task<T> Send<T>(HttpMethod method, string url, object body)
    {
        var response = await _http.SendAsync(new HttpRequestMessage(method, url) { Content = JsonContent.Create(body) });
        Assert.True(response.IsSuccessStatusCode, $"{url}: {response.StatusCode} {await response.Content.ReadAsStringAsync()}");
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    /// <summary>
    /// A shift without a clock holding the wanted case, every verdict right. Each action is taken on the wanted company
    /// from its earliest alert, or its latest when the name starts with "late-".
    /// </summary>
    private async Task<Debrief> Play(string wanted, int seed, params string[] respond)
    {
        var store = _app.Services.GetRequiredService<CaseStore>();
        var kind = InvestigationKind.All.Single(k => k.Id == wanted);
        var skip = InvestigationKind.All.Where(k => !k.Linux && k.Id != wanted && (k.Intruder is null) == (kind.Intruder is null))
            .Select(k => k.ExerciseId).ToArray();
        var attempt = await Send<AttemptView>(HttpMethod.Post, "/api/soc/shifts",
            new { seed, options = new { respond = true, companies = 3, mix = "fewer", clock = false, skip } });
        var shift = store.FindShift(attempt.Id)!;
        var company = shift.Cases.First(c => c.ExerciseId == kind.ExerciseId);

        var decisions = new Dictionary<string, AlertDecision>();
        var work = new Dictionary<string, CaseWork>();
        foreach (var one in shift.Cases)
        {
            var mine = shift.Alerts.Where(a => a.CaseId == one.Id).ToArray();
            var facts = new CaseFacts(InvestigationKind.Find(one.ExerciseId)!, store.Find(one.Id)!, store.Events(one.Id), mine);
            foreach (var alert in mine) decisions[alert.Id] = new(facts.Real.Contains(alert) ? "escalate" : "close", "Checked.");
            if (facts.Real.Length > 0)
                work[one.Id] = new([.. facts.Real.Select(a => new Pin(a.Records[0], ""))],
                    facts.Addresses.FirstOrDefault() ?? "", facts.Accounts.FirstOrDefault() ?? "", facts.Real[0].Host);
        }
        var view = await Send<ShiftView>(HttpMethod.Put, $"/api/soc/shifts/{attempt.Id}", new ShiftWork(decisions, work));

        var events = store.Events(company.Id);
        var truth = new CaseFacts(kind, store.Find(company.Id)!, events, [.. shift.Alerts.Where(a => a.CaseId == company.Id)]);
        var alerts = shift.Alerts.Where(a => a.CaseId == company.Id).OrderBy(a => a.Time, StringComparer.Ordinal).ToArray();
        var panel = view.Response!.Cases.First(c => c.CaseId == company.Id);
        // Any other attacked company in the shift is handled, so that the score speaks for the wanted one.
        foreach (var one in shift.Cases.Where(c => c.Id != company.Id))
        {
            var facts = new CaseFacts(InvestigationKind.Find(one.ExerciseId)!, store.Find(one.Id)!, store.Events(one.Id),
                [.. shift.Alerts.Where(a => a.CaseId == one.Id)]);
            if (facts.Real.Length == 0) continue;
            var other = view.Response!.Cases.First(c => c.CaseId == one.Id);
            var first = shift.Alerts.Where(a => a.CaseId == one.Id).OrderBy(a => a.Time, StringComparer.Ordinal).First().Id;
            foreach (var (action, target) in new[] { "block", "reset", "end", "rule" }.SelectMany(w => Actions(w, other, facts)).ToArray())
                view = await Send<ShiftView>(HttpMethod.Post, $"/api/soc/shifts/{attempt.Id}/actions", new Respond(one.Id, action, target, first));
        }

        foreach (var what in respond)
        {
            var late = what.StartsWith("late-", StringComparison.Ordinal);
            var name = late ? what[5..] : what;
            // "block-first" is only the address the first alert names, which is all anyone knows at that point.
            var actions = name == "block-first"
                ? [.. Actions("block", panel, truth).Where(x => alerts[0].Summary.Contains(x.Target))]
                : Actions(name, panel, truth);
            Assert.True(actions.Count > 0, $"nothing to do for {what}");
            foreach (var (action, target) in actions)
                view = await Send<ShiftView>(HttpMethod.Post, $"/api/soc/shifts/{attempt.Id}/actions",
                    new Respond(company.Id, action, target, (late ? alerts[^1] : alerts[0]).Id));
        }

        var done = await Send<AttemptView>(HttpMethod.Post, $"/api/soc/shifts/{attempt.Id}/submit", new { explanation = "Handed over in full, with what was done." });
        var card = done.Debrief!.Card;
        _output.WriteLine($"{wanted} seed {seed} [{string.Join(",", respond)}]: {card.Score} resolved={card.Resolved}; "
            + string.Join("; ", card.Breakdown.Select(b => $"{b.Label} {b.Points}")) + " | "
            + string.Join("; ", done.Debrief.Questions!.Where(q => !q.Correct).Select(q => q.Prompt))
            + " | alerts: " + string.Join("; ", alerts.Select(a => $"{a.Rule}: {a.Summary}")));
        return done.Debrief;
    }

    private static List<(string Kind, string Target)> Actions(string what, ResponseCase panel, CaseFacts truth) => what switch
    {
        "block" => [.. panel.Addresses.Where(truth.Addresses.Contains).Select(a => (ResponseAction.Block, a))],
        "reset" => [.. panel.Accounts.Where(a => truth.Accounts.Contains(a, StringComparer.OrdinalIgnoreCase)).Select(a => (ResponseAction.Reset, a))],
        "end" => [.. panel.Sessions.Where(s => truth.Addresses.Any(s.Label.Contains)).Select(s => (ResponseAction.End, s.Id))],
        "rule" => [.. panel.Rules.Select(r => (ResponseAction.Rule, r.Id))],
        _ => throw new ArgumentException(what),
    };

    /// <summary>Every other attacked company is handled properly, so a "no" here is about the wanted one.</summary>
    private static bool Stopped(Debrief d) =>
        d.Questions!.Where(q => q.Prompt.EndsWith("was the attack stopped?", StringComparison.Ordinal)).All(q => q.Correct);

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    public async Task A_taken_mailbox_needs_the_rule_removed(int seed)
    {
        Assert.Equal(100, (await Play("mail-that-goes-elsewhere", seed, "block", "reset")).Card.Score);
        // Acting late still stops it, though what already happened counts against the score.
        Assert.True(Stopped(await Play("mail-that-goes-elsewhere", seed, "late-rule", "late-end", "late-reset")));
        Assert.True(Stopped(await Play("mail-that-goes-elsewhere", seed, "late-rule", "late-block")));
        Assert.True(Stopped(await Play("mail-that-goes-elsewhere", seed, "block")));
        Assert.False(Stopped(await Play("mail-that-goes-elsewhere", seed, "late-reset", "late-end")));
        Assert.False(Stopped(await Play("mail-that-goes-elsewhere", seed)));
    }

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    public async Task A_rule_made_for_work_is_left_alone(int seed)
    {
        var quiet = await Play("invoices-to-the-bookkeeper", seed);
        Assert.Equal(100, quiet.Card.Score);
        Assert.True((await Play("invoices-to-the-bookkeeper", seed, "rule")).Card.Score < 100);
    }

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    public async Task A_known_password_is_changed_and_the_tries_blocked(int seed)
    {
        Assert.True(Stopped(await Play("one-password-was-right", seed, "block", "reset")));
        Assert.True(Stopped(await Play("one-password-was-right", seed, "block-first", "reset")));
        Assert.True(Stopped(await Play("one-password-was-right", seed, "block")));
        Assert.False(Stopped(await Play("one-password-was-right", seed, "block-first")));
        Assert.False(Stopped(await Play("one-password-was-right", seed, "reset")));
        Assert.False(Stopped(await Play("one-password-was-right", seed)));
    }
}
