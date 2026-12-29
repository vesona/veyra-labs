using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Soc;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>What the investigation texts say, checked against the records the cases are made of.</summary>
public class CaseRecordsTests
{
    private static readonly int[] Seeds = [1, 2, 3, 7, 42, 101, 1234, 9001];

    private static string Value(LogEvent e, string field) => DetectionRules.Value(e, field) ?? "";

    private static GeneratedCase Make(string id, int seed) =>
        new VeyraAdapter().Generate(InvestigationKind.All.First(k => k.Id == id), seed, CancellationToken.None);

    private static LogEvent Evidence(GeneratedCase made, string question) =>
        made.Events.Single(e => e.Id == Assert.Single(made.File.Questions.Single(q => q.Id == question).Evidence));

    [Fact]
    public void Nobody_works_from_home_and_at_their_desk_on_the_same_day()
    {
        foreach (var kind in InvestigationKind.All.Where(k => !k.Linux && k.Id != TwoServers.Id))
        foreach (var seed in Seeds)
        {
            var made = Make(kind.Id, seed);
            var harmless = made.Events.Where(e => e.EventId == 4624 && !(made.File.MaliciousRecords ?? []).Contains(e.Id)).ToArray();
            var fromHome = harmless.Where(e => Value(e, "LogonType") == "10" && !Value(e, "IpAddress").StartsWith("10.", StringComparison.Ordinal))
                .Select(e => (Value(e, "TargetUserName"), e.Time[..10])).ToHashSet();
            var atDesk = harmless.Where(e => Value(e, "LogonType") == "2").Select(e => (Value(e, "TargetUserName"), e.Time[..10]));

            Assert.DoesNotContain(atDesk, fromHome.Contains);
        }
    }

    [Fact]
    public void Somebody_always_signs_in_from_home_on_the_day_of_the_unlock()
    {
        foreach (var seed in Seeds)
        {
            var made = Make("locked-out-at-nine", seed);
            var remote = Assert.Single(made.Events, e => e.EventId == 4624 && Value(e, "LogonType") == "10" && !Value(e, "IpAddress").StartsWith("10.", StringComparison.Ordinal));
            var unlock = Assert.Single(made.Events, e => e.EventId == 4767);
            Assert.Equal(remote.Id, Evidence(made, "q-verdict").Id);
            Assert.Equal(unlock.Time[..10], remote.Time[..10]);
            Assert.True(string.CompareOrdinal(remote.Time, unlock.Time) < 0);
            var who = Value(remote, "TargetUserName");
            Assert.NotEqual(who, Value(unlock, "TargetUserName"));
            // At home, so not at the desk, and nobody guessed at the password from outside.
            Assert.DoesNotContain(made.Events, e => e.EventId == 4624 && e.Time[..10] == remote.Time[..10] && Value(e, "LogonType") == "2" && Value(e, "TargetUserName") == who);
            Assert.DoesNotContain(made.Events, e => e.EventId == 4625 && Value(e, "IpAddress") == Value(remote, "IpAddress"));
            Assert.Null(made.File.MaliciousRecords);
        }
    }

    [Theory]
    [InlineData("service-that-calls-home")]
    [InlineData("the-whole-break-in")]
    public void The_lookups_begin_after_the_install_and_outlast_the_session(string id)
    {
        foreach (var seed in Seeds)
        {
            var made = Make(id, seed);
            var installed = Assert.Single(made.Events, e => e.EventId == 7045);
            var lookups = made.Events.Where(e => e.Source.StartsWith("dns", StringComparison.Ordinal) && Value(e, "query").Contains("winhealth-status", StringComparison.Ordinal)).ToArray();
            var ended = made.Events.First(e => e.EventId == 24 && string.CompareOrdinal(e.Time, installed.Time) > 0);
            Assert.True(string.CompareOrdinal(lookups[0].Time, installed.Time) > 0);
            Assert.True(string.CompareOrdinal(lookups[^1].Time, ended.Time) > 0, $"{id} seed {seed}");
        }
    }

    [Fact]
    public void The_evidence_shown_is_the_record_the_question_is_about()
    {
        foreach (var seed in Seeds)
        {
            var net = Evidence(Make("commands-without-arguments", seed), "q-net");
            Assert.EndsWith(@"\net.exe", Value(net, "NewProcessName"), StringComparison.Ordinal);
            Assert.Equal("", Value(net, "CommandLine"));
            Assert.StartsWith("schtasks /create", Value(Evidence(Make("intruder-stays", seed), "q-persistence"), "CommandLine"), StringComparison.Ordinal);
        }
    }
}
