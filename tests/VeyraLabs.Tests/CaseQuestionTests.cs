using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Soc;

namespace VeyraLabs.Tests;

/// <summary>The questions on the cases must need the records, and what a learner is told afterwards must say what they show.</summary>
public sealed class CaseQuestionTests
{
    private const string Escalate = "Should this be escalated";

    [Fact]
    public void Whether_to_escalate_is_asked_of_harmless_and_attacked_cases_alike()
    {
        var source = new VeyraAdapter();
        var asked = new List<(bool Attack, string Answer)>();
        foreach (var kind in InvestigationKind.All.Where(k => !k.Linux && k.Id != TwoServers.Id))
            foreach (var question in source.Generate(kind, 101, CancellationToken.None).File.Questions.Where(q => q.Type == "singleChoice"))
            {
                Assert.Contains(question.Options, o => o.Id == question.Answer);
                if (!question.Prompt.StartsWith(Escalate, StringComparison.Ordinal)) continue;
                // Two ways to say yes and two to say no: the verdict alone is not enough to be right.
                Assert.Equal(2, question.Options.Count(o => o.Text.StartsWith("Yes:", StringComparison.Ordinal)));
                Assert.Equal(2, question.Options.Count(o => o.Text.StartsWith("No:", StringComparison.Ordinal)));
                asked.Add((kind.Intruder is not null, question.Options.First(o => o.Id == question.Answer).Text[..3]));
            }
        // So being asked says nothing about the answer.
        Assert.Contains(asked, a => a is (true, "Yes"));
        Assert.Contains(asked, a => a is (false, "No:"));
        Assert.DoesNotContain(asked, a => a.Attack != (a.Answer == "Yes"));
    }

    [Fact]
    public void Every_alert_rule_says_what_it_does_not_show() =>
        Assert.Equal(DetectionRules.Hints.Keys.Order(), DetectionRules.Limits.Keys.Order());

    [Fact]
    public void Blocking_an_address_no_attack_used_is_said_afterwards()
    {
        var update = new LogEvent("r1", "2026-03-02T10:00:00Z", "firewall.pfsense", "FW", 0, "pass",
            [new("sourceAddress", "10.0.0.5"), new("destinationAddress", "203.0.113.9")]);
        var file = new CaseFile("", "Contoso", "contoso.test", "UTC", "2026-03-02T00:00:00Z", 1, "", [], []);
        var kind = InvestigationKind.Find("veyra.calls-for-updates")!;
        var block = new ResponseAction(1, "c", ResponseAction.Block, "203.0.113.9", DateTimeOffset.Parse("2026-03-02T09:00:00Z"));

        var outcome = ResponseGrading.Case(new ShiftCase("c", kind.ExerciseId), file, [update], new CaseFacts(kind, file, [update], []),
            ["r1"], [block], alerted: null);

        Assert.Contains("you blocked 203.0.113.9, which no attack used. That also stopped ordinary traffic: 1 record", outcome.Story);
        Assert.Equal(0, outcome.PeopleStopped);
    }
}
