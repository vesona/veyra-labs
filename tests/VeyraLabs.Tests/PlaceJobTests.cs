using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class PlaceJobTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("veyralabs-jobs-").FullName;

    public void Dispose() => Directory.Delete(_directory, true);

    // Every job in the places list that is done by hand.
    [Theory]
    [InlineData("warehouse-outage", "linux")]
    [InlineData("warehouse-bench", "linux")]
    [InlineData("warehouse-ups", "linux")]
    [InlineData("secops-access", "linux")]
    [InlineData("secops-bay-box", "linux")]
    [InlineData("secops-beacon", "linux")]
    [InlineData("secops-scan", "linux")]
    [InlineData("hall-drive", "linux")]
    [InlineData("hall-power", "linux")]
    [InlineData("hall-shift", "linux")]
    [InlineData("new-starter", "windows")]
    [InlineData("clinic-network", "windows")]
    [InlineData("clinic-backup", "windows")]
    [InlineData("winserver-starters", "windows")]
    [InlineData("winserver-leaver", "windows")]
    [InlineData("winserver-hr-share", "windows")]
    [InlineData("winserver-dhcp", "windows")]
    [InlineData("winserver-dns", "windows")]
    [InlineData("winserver-policy", "windows")]
    [InlineData("winserver-backup", "windows")]
    [InlineData("winserver-sign-in", "windows")]
    [InlineData("winserver-cannot-save", "windows")]
    [InlineData("winserver-time", "windows")]
    [InlineData("winserver-firewall", "windows")]
    [InlineData("cloud-role", "linux")]
    [InlineData("cloud-brochures", "windows")]
    [InlineData("cloud-network", "linux")]
    [InlineData("cloud-repair", "rocky")]
    [InlineData("networks-floors", "linux")]
    [InlineData("networks-spare", "linux")]
    [InlineData("networks-edge", "linux")]
    [InlineData("cloud-audit", "linux")]
    [InlineData("cloud-secrets", "linux")]
    [InlineData("networks-rules", "linux")]
    [InlineData("networks-publish", "windows")]
    [InlineData("networks-tunnel", "rocky")]
    [InlineData("networks-ring", "linux")]
    [InlineData("networks-providers", "linux")]
    [InlineData("security-patch", "linux")]
    [InlineData("security-mail", "windows")]
    [InlineData("security-unpatched", "linux")]
    [InlineData("security-bounces", "rocky")]
    [InlineData("security-guessing", "linux")]
    [InlineData("security-leaver", "linux")]
    [InlineData("win-share-cannot-save", "windows")]
    [InlineData("win-account-blocked", "windows")]
    public void A_solved_job_adds_to_each_of_its_skills_once(string job, string os)
    {
        var store = new Store(Path.Combine(_directory, "db.sqlite"));
        var library = new ExerciseLibrary { Chosen = () => os };
        SkillState[] Now() => Scoring.Skills([], library, lessons: store.LessonRuns());

        PlaceJobs.Solved(store, job);
        var first = Now();
        PlaceJobs.Solved(store, job);

        Assert.NotEmpty(first);
        Assert.All(first, skill => Assert.True(skill.Proficiency > 0, skill.Skill));
        Assert.Equal(first.Select(s => s.Proficiency), Now().Select(s => s.Proficiency));
    }

    [Fact]
    public void A_scored_job_counts_its_best_score_and_a_failed_go_halves_it()
    {
        var store = new Store(Path.Combine(_directory, "db.sqlite"));
        var library = new ExerciseLibrary { Chosen = () => "linux" };
        double Networking(int score)
        {
            PlaceJobs.Solved(store, "noc-shift", score);
            return Scoring.Skills([], library, lessons: store.LessonRuns()).Single(s => s.Skill == "networking").Proficiency;
        }

        Assert.Equal(0, Networking(40));
        var good = Networking(80);
        Assert.True(good > 0);
        var best = Networking(100);
        Assert.True(best > good);
        Assert.Equal(best, Networking(75));
        Assert.True(Networking(10) < best);
    }

    [Theory]
    [InlineData("noc-flapping")]
    [InlineData("noc-blackhole")]
    [InlineData("noc-newname")]
    [InlineData("noc-dark")]
    public void Each_incident_counts_for_networking_once_it_is_passed(string job)
    {
        var store = new Store(Path.Combine(_directory, "db.sqlite"));
        var library = new ExerciseLibrary { Chosen = () => "windows" };
        double Networking(int score)
        {
            PlaceJobs.Solved(store, job, score);
            return Scoring.Skills([], library, lessons: store.LessonRuns()).Single(s => s.Skill == "networking").Proficiency;
        }

        Assert.Equal(0, Networking(40));
        Assert.True(Networking(90) > 0);
    }

    [Fact]
    public void A_job_marked_as_a_problem_is_not_counted_here()
    {
        var store = new Store(Path.Combine(_directory, "db.sqlite"));
        PlaceJobs.Solved(store, "web-wrong-address");
        Assert.Empty(store.LessonRuns());
    }
}
