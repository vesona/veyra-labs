using System.Net;
using System.Text.RegularExpressions;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Drills;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public class DrillTests
{
    [Fact]
    public void Every_drill_can_be_made_and_its_own_answers_are_right()
    {
        Assert.Equal(Drills.All.Length, Drills.All.Select(k => k.Id).Distinct().Count());
        foreach (var kind in Drills.All)
            for (var seed = 1; seed <= 500; seed++)
            {
                var drill = kind.Make(new Random(seed));
                Assert.NotEmpty(drill.Fields);
                Assert.NotEmpty(drill.Explanation);
                Assert.All(drill.Fields, f =>
                {
                    Assert.True(Drills.Matches(f, f.Answer), $"{kind.Id} {seed}: {f.Answer}");
                    if (f.Kind == "choice") Assert.Contains(f.Answer, f.Choices!);
                });
                var again = kind.Make(new Random(seed));
                Assert.Equal(drill.Prompt + drill.Output, again.Prompt + again.Output);
            }
    }

    [Theory]
    [InlineData("ipv4", "10.0.0.1", " 10.0.0.1 ", true)]
    [InlineData("ipv4", "10.0.0.1", "10.1", false)]
    [InlineData("number", "24", "/24", true)]
    [InlineData("number", "24", "25", false)]
    [InlineData("text", "host.example.com", "Host.Example.com.", true)]
    [InlineData("mode", "rw-r-----", "-rw-r-----", true)]
    [InlineData("mode", "rwsr-xr-x", "rwSr-xr-x", false)]
    public void Answers_are_compared_exactly(string kind, string answer, string given, bool right) =>
        Assert.Equal(right, Drills.Matches(new("x", answer, kind), given));

    // As ls -l and chmod show them on a real system.
    [Theory]
    [InlineData("640", "rw-r-----")]
    [InlineData("4755", "rwsr-xr-x")]
    [InlineData("2640", "rw-r-S---")]
    [InlineData("1776", "rwxrwxrwT")]
    public void Modes_are_written_as_ls_writes_them(string mode, string letters) =>
        Assert.Equal(letters, PermissionDrills.Letters(Convert.ToInt32(mode, 8)));

    [Theory]
    [InlineData("644", "u+x", "744")]
    [InlineData("664", "go-w", "644")]
    [InlineData("777", "o=r", "774")]
    [InlineData("600", "a+r", "644")]
    public void A_symbolic_change_does_what_chmod_does(string start, string change, string end) =>
        Assert.Equal(end, PermissionDrills.Digits(PermissionDrills.Change(Convert.ToInt32(start, 8), change)));

    // 666 minus 033 would be 633. umask removes bits, so a new file gets 644.
    [Theory]
    [InlineData("022", "644", "755")]
    [InlineData("033", "644", "744")]
    [InlineData("027", "640", "750")]
    public void Umask_removes_bits_and_does_not_subtract(string umask, string file, string directory)
    {
        var bits = Convert.ToInt32(umask, 8);
        Assert.Equal((file, directory), (PermissionDrills.Digits(PermissionDrills.Created(bits, false)), PermissionDrills.Digits(PermissionDrills.Created(bits, true))));
    }

    [Theory]
    [InlineData(0, 0x00000000u)]
    [InlineData(24, 0xFFFFFF00u)]
    [InlineData(31, 0xFFFFFFFEu)]
    [InlineData(32, 0xFFFFFFFFu)]
    public void Subnet_mask_handles_edge_prefixes(int prefix, uint expected) =>
        Assert.Equal(expected, SubnetDrills.Mask(prefix));

    // As tcpdump prints it without -S: the answer to a SYN acknowledges its sequence number plus one,
    // and the lines after the handshake count from 1.
    [Fact]
    public void Handshake_captures_acknowledge_as_tcpdump_does()
    {
        var answered = 0;
        foreach (var kind in Drills.All)
            for (var seed = 1; seed <= 200; seed++)
            {
                var output = kind.Make(new Random(seed)).Output ?? "";
                var reply = Regex.Match(output, @"Flags \[(?:S\.|R\.)\].*?ack (\d+)");
                if (!reply.Success) continue;
                answered++;
                var syn = long.Parse(Regex.Match(output, @"Flags \[S\], seq (\d+)").Groups[1].Value);
                Assert.Equal(syn + 1, long.Parse(reply.Groups[1].Value));
                Assert.All(Regex.Matches(output, @"Flags \[\.\], ack (\d+)"), m => Assert.Equal("1", m.Groups[1].Value));
            }
        Assert.True(answered > 0);
    }

    // SPOILERS: these work the routing drills out again from what the learner sees.
    // SPOILERS: these read each capture again and reach the answer on their own.
    [Fact]
    public void Capture_drills_agree_with_what_the_capture_shows()
    {
        var byId = Drills.All.ToDictionary(k => k.Id);
        var seen = new HashSet<string>();
        for (var seed = 1; seed <= 1000; seed++)
        {
            var dns = byId["capture-dns"].Make(new Random(seed));
            var meaning = dns.Output.Contains("NXDomain") ? 1 : dns.Output.Contains("ServFail") ? 2 : dns.Output.Contains(" 1/0/0 A ") ? 0 : 3;
            Check(dns, meaning, Regex.Match(dns.Output, @"> (\S+)\.53: ").Groups[1].Value);

            var ping = byId["capture-ping"].Make(new Random(seed));
            var far = !ping.Output.Contains(" is-at ") ? 0 : ping.Output.Contains("echo reply") ? 2 : 1;
            Check(ping, far, Regex.Match(ping.Output, @"who-has (\S+) tell").Groups[1].Value);

            var icmp = byId["capture-icmp"].Make(new Random(seed));
            var said = icmp.Output.Contains("udp port") ? 0 : icmp.Output.Contains("ICMP net ") ? 1 : icmp.Output.Contains("admin prohibited") ? 2 : 3;
            Check(icmp, said, Regex.Match(icmp.Output, @" IP (\S+) > ").Groups[1].Value);
        }
        // Every outcome of every kind comes up.
        Assert.Equal(11, seen.Count);

        void Check(Drill drill, int meaning, string address)
        {
            var (first, second) = (drill.Fields[0], drill.Fields[1]);
            seen.Add(first.Answer);
            Assert.Equal(first.Choices![meaning], first.Answer);
            Assert.Equal(address, second.Answer);
            Assert.True(Drills.Matches(first, first.Answer.ToUpperInvariant()));
            Assert.True(Drills.Matches(second, $" {address} "));
            Assert.False(Drills.Matches(first, first.Choices[(meaning + 1) % first.Choices.Length]));
        }
    }

    [Fact]
    public void Routing_drills_agree_with_independent_working()
    {
        static bool Covers(string route, uint address)
        {
            if (route == "default") return true;
            var parts = route.Split('/');
            var mask = Mask64(int.Parse(parts[1]));
            return (address & mask) == (ToUInt(parts[0]) & mask);
        }
        var byId = Drills.All.ToDictionary(k => k.Id);
        for (var seed = 1; seed <= 1000; seed++)
        {
            var longest = byId["route-longest"].Make(new Random(seed));
            var target = ToUInt(Regex.Match(longest.Prompt, @"\d+\.\d+\.\d+\.\d+").Value);
            var best = Regex.Matches(longest.Output, @"^(\S+) via (\S+)", RegexOptions.Multiline)
                .Where(m => Covers(m.Groups[1].Value, target))
                .OrderByDescending(m => m.Groups[1].Value == "default" ? 0 : int.Parse(m.Groups[1].Value.Split('/')[1]))
                .First().Groups[2].Value;
            Assert.Equal(best, longest.Fields[0].Answer);

            var metric = byId["route-metric"].Make(new Random(seed));
            var lowest = Regex.Matches(metric.Output, @"via (\S+) .*metric (\d+)").MinBy(m => int.Parse(m.Groups[2].Value))!;
            Assert.Equal(lowest.Groups[1].Value, metric.Fields[0].Answer);

            var arp = byId["route-arp"].Make(new Random(seed));
            var own = Regex.Match(arp.Output, @"UP\s+(\S+)/(\d+)");
            var to = Regex.Match(arp.Prompt, @"\d+\.\d+\.\d+\.\d+").Value;
            var via = Regex.Match(arp.Output, @"default via (\S+)").Groups[1].Value;
            var mask = Mask64(int.Parse(own.Groups[2].Value));
            var near = (ToUInt(to) & mask) == (ToUInt(own.Groups[1].Value) & mask);
            Assert.Equal(near ? to : via, arp.Fields[0].Answer);
            Assert.NotEqual(own.Groups[1].Value, to);
            Assert.NotEqual(via, to);
            // Written another way it is still right; the other candidate is not.
            Assert.True(Drills.Matches(arp.Fields[0], $" {arp.Fields[0].Answer} "));
            Assert.False(Drills.Matches(arp.Fields[0], near ? via : to));
        }
    }

    private static uint ToUInt(string ip)
    {
        var bytes = IPAddress.Parse(ip).GetAddressBytes();
        return ((uint)bytes[0] << 24) | ((uint)bytes[1] << 16) | ((uint)bytes[2] << 8) | bytes[3];
    }

    private static ulong Mask64(int prefix) => prefix == 0 ? 0UL : (0xFFFFFFFFUL << (32 - prefix)) & 0xFFFFFFFFUL;

    [Fact]
    public void Independent_math_agrees_on_over_1000_subnet_drills_per_kind()
    {
        var byId = SubnetDrills.All.ToDictionary(k => k.Id);
        for (var seed = 1; seed <= 1000; seed++)
        {
            // network-broadcast
            var nb = byId["subnet-network-broadcast"].Make(new Random(seed));
            var mNb = Regex.Match(nb.Prompt, @"(\d+\.\d+\.\d+\.\d+)/(\d+)");
            Assert.True(mNb.Success);
            var ipNb = (ulong)ToUInt(mNb.Groups[1].Value);
            var pNb = int.Parse(mNb.Groups[2].Value);
            var maskNb = Mask64(pNb);
            var netNb = ipNb & maskNb;
            var bcastNb = netNb | (~maskNb & 0xFFFFFFFFUL);
            Assert.Equal(netNb, ToUInt(nb.Fields[0].Answer));
            Assert.Equal(bcastNb, ToUInt(nb.Fields[1].Answer));

            // host-range
            var hr = byId["subnet-host-range"].Make(new Random(seed));
            var mHr = Regex.Match(hr.Prompt, @"(\d+\.\d+\.\d+\.\d+)/(\d+)");
            Assert.True(mHr.Success);
            var ipHr = (ulong)ToUInt(mHr.Groups[1].Value);
            var pHr = int.Parse(mHr.Groups[2].Value);
            var maskHr = Mask64(pHr);
            var netHr = ipHr & maskHr;
            var bcastHr = netHr | (~maskHr & 0xFFFFFFFFUL);
            var usable = (1UL << (32 - pHr)) - 2;
            Assert.Equal(netHr + 1, ToUInt(hr.Fields[0].Answer));
            Assert.Equal(bcastHr - 1, ToUInt(hr.Fields[1].Answer));
            Assert.Equal(usable.ToString(), hr.Fields[2].Answer);

            // mask-prefix
            var mp = byId["subnet-mask-prefix"].Make(new Random(seed));
            var mPrefix = Regex.Match(mp.Prompt, @"/(\d+)");
            if (mPrefix.Success)
            {
                var p = int.Parse(mPrefix.Groups[1].Value);
                Assert.Equal(Mask64(p), ToUInt(mp.Fields[0].Answer));
            }
            else
            {
                var mMask = Regex.Match(mp.Prompt, @"(\d+\.\d+\.\d+\.\d+)");
                Assert.True(mMask.Success);
                var p = int.Parse(mp.Fields[0].Answer);
                Assert.Equal(Mask64(p), ToUInt(mMask.Groups[1].Value));
            }

            // same-subnet
            var ss = byId["subnet-same-subnet"].Make(new Random(seed));
            var mSs = Regex.Match(ss.Prompt, @"/(\d+).*?(\d+\.\d+\.\d+\.\d+).*?(\d+\.\d+\.\d+\.\d+)");
            Assert.True(mSs.Success);
            var pSs = int.Parse(mSs.Groups[1].Value);
            var a1 = (ulong)ToUInt(mSs.Groups[2].Value);
            var a2 = (ulong)ToUInt(mSs.Groups[3].Value);
            var same = (a1 & Mask64(pSs)) == (a2 & Mask64(pSs));
            Assert.Equal(same ? "Yes" : "No", ss.Fields[0].Answer);

            // smallest-prefix
            var sp = byId["subnet-smallest-prefix"].Make(new Random(seed));
            var mSp = Regex.Match(sp.Prompt, @"hold (\d+) usable hosts");
            Assert.True(mSp.Success);
            var need = ulong.Parse(mSp.Groups[1].Value);
            var ansP = int.Parse(sp.Fields[0].Answer);
            Assert.True(((1UL << (32 - ansP)) - 2) >= need);
            Assert.True(ansP == 30 || ((1UL << (32 - (ansP + 1))) - 2) < need);

            // split
            var spl = byId["subnet-split"].Make(new Random(seed));
            var mSpl = Regex.Match(spl.Prompt, @"Split (\d+\.\d+\.\d+\.\d+)/(\d+) into (\d+) equal subnets.*subnet (\d+)");
            Assert.True(mSpl.Success);
            var baseNet = (ulong)ToUInt(mSpl.Groups[1].Value);
            var baseP = int.Parse(mSpl.Groups[2].Value);
            var count = int.Parse(mSpl.Groups[3].Value);
            var idx = int.Parse(mSpl.Groups[4].Value);
            var extra = (int)Math.Log2(count);
            var newP = baseP + extra;
            var blockSize = 1UL << (32 - newP);
            Assert.Equal(newP.ToString(), spl.Fields[0].Answer);
            Assert.Equal(baseNet + (ulong)(idx - 1) * blockSize, ToUInt(spl.Fields[1].Answer));
        }
    }

    [Fact]
    public void Drill_results_save_and_count_toward_networking_skill()
    {
        var path = Path.Combine(Path.GetTempPath(), Path.GetRandomFileName() + ".db");
        try
        {
            var store = new Store(path);
            var library = new ExerciseLibrary();
            var kind = Drills.All.First(k => k.Id == "subnet-mask-prefix");
            var drill = kind.Make(new Random(42));
            var right = Drills.Grade(new(kind.Id, 42, drill.Fields.Select(f => f.Answer).ToArray()), store, library);
            Assert.True(right.Correct);
            Assert.Equal("networking", right.Skill);
            Assert.True(right.After >= right.Before);

            var skill = Scoring.Skills(store.Attempts(), library, store.QuestionAnswers(), store.LessonRuns()).Single(s => s.Skill == "networking");
            Assert.Equal(1, skill.Questions);
            Assert.Equal(1, skill.QuestionsRight);
            Assert.Equal(1, skill.Known);
            Assert.Equal(0, skill.Solved);

            var saved = Assert.Single(store.QuestionAnswers());
            Assert.Equal("drill", saved.Source);
            Assert.Equal($"drill.{kind.Id}.42", saved.QuestionId);

            // A second distinct drill kind adds another point. The displayed score is that share of all content,
            // so with enough content two points still round down to 0.0: count what is known instead.
            var kind2 = Drills.All.First(k => k.Id == "subnet-split");
            var drill2 = kind2.Make(new Random(7));
            var right2 = Drills.Grade(new(kind2.Id, 7, drill2.Fields.Select(f => f.Answer).ToArray()), store, library);
            Assert.True(right2.Correct);
            Assert.Equal(2, Scoring.Skills(store.Attempts(), library, store.QuestionAnswers(), store.LessonRuns()).Single(s => s.Skill == "networking").Known);

            // Missing the same drills later takes their points back, matching question scoring.
            var wrong = Drills.Grade(new(kind.Id, 42, drill.Fields.Select(_ => "0").ToArray()), store, library);
            Assert.False(wrong.Correct);
            var wrong2 = Drills.Grade(new(kind2.Id, 7, drill2.Fields.Select(_ => "0").ToArray()), store, library);
            Assert.False(wrong2.Correct);
            Assert.Equal(0, wrong2.After);
            var afterSkill = Scoring.Skills(store.Attempts(), library, store.QuestionAnswers(), store.LessonRuns()).Single(s => s.Skill == "networking");
            Assert.Equal(0, afterSkill.Known);
        }
        finally
        {
            File.Delete(path);
        }
    }
}
