using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Learning;

namespace VeyraLabs.Tests;

public sealed class JobAdTests : IDisposable
{
    private readonly string _data = Path.Combine(Path.GetTempPath(), "veyralabs-jobad-" + Guid.NewGuid().ToString("n"));

    private static string[] Found(string ad) => [.. JobAds.Match(ad).Keys.Order()];

    [Fact]
    public void Words_are_found_whole_in_any_case_and_the_longer_one_wins()
    {
        Assert.Equal(["dns", "linux"], Found("LINUX servers, dns."));
        Assert.Equal(["windows-server"], Found("Windows  Server 2022"));
        Assert.Equal(["microsoft-365"], Found("Azure AD"));
        Assert.Equal(["azure"], Found("Azure"));
        Assert.Equal(["programming"], Found("C#, C++ and .NET"));
        Assert.Equal(["active-directory"], Found("AD and GPOs"));
        // Messy ads write small letters and spaces.
        Assert.Equal(["cloud", "pipelines", "ssh"], Found("aws, CI / CD and ssh"));
        // Inside other words, and short words written small, are not skills.
        Assert.Empty(Found("We are a digital company with a glad team, an ad and a nat."));
    }

    [Fact]
    public void Every_need_names_skills_and_lessons_the_app_really_has()
    {
        Assert.Equal(JobAdWords.All.Length, JobAdWords.All.Select(n => n.Id).Distinct().Count());
        Assert.All(JobAdWords.All.SelectMany(n => n.Skills), skill => Assert.True(SkillAreas.Knows(skill), skill));
        Assert.All(JobAdWords.All.SelectMany(n => n.Lessons), id => Assert.NotNull(LessonLibrary.Find(id)));
    }

    [Fact]
    public void A_model_adds_only_words_that_are_in_the_ad()
    {
        const string ad = "You will look after our Linux fleet and keep the lights on. Some forklift driving.";
        var found = JobAds.Match(ad);
        var names = new Dictionary<string, string>();
        using var answer = JsonDocument.Parse("""
            {"asks":[
              {"quote":"keep the lights on","id":"services","name":""},
              {"quote":"forklift driving","id":"other","name":"Forklift driving"},
              {"quote":"Kubernetes experience","id":"kubernetes","name":""},
              {"quote":"our Linux fleet","id":"other","name":"Fleet"}
            ]}
            """);
        JobAds.Add(ad, answer.RootElement, found, names);

        Assert.Equal(["ai:forklift driving", "linux", "services"], found.Keys.Order());
        Assert.True(found["services"].Single().ByModel);
        Assert.Equal("Forklift driving", names["ai:forklift driving"]);
    }

    [Fact]
    public async Task The_report_rests_on_solved_work_and_says_what_is_not_taught()
    {
        const string ad = """
            IT Technician
            You must know Linux, DNS, Wi-Fi and Kubernetes.

            Nice to have:
            - SELinux

            Requirements:
            We use Docker daily. Ansible is a bonus.
            """;
        using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.UseSetting("VEYRALABS_DATA", _data));
        var http = app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });

        var rows = await Rows(http, ad);
        Assert.Equal("missing", rows["linux"].Status);
        Assert.Equal("missing", rows["dns"].Status);
        Assert.Equal("read", rows["wireless"].Status);
        Assert.Equal("none", rows["kubernetes"].Status);
        Assert.True(rows["selinux"].Extra);
        Assert.False(rows["linux"].Extra);
        Assert.False(rows["containers"].Extra);
        Assert.True(rows["ansible"].Extra);
        Assert.NotEmpty(rows["dns"].Next);
        // The ad names Linux only, so no Windows lesson comes first.
        Assert.DoesNotContain(rows["dns"].Next.Take(1), i => i.Id.StartsWith("windows-", StringComparison.Ordinal));
        // A ticket offered under a skill would give its cause away.
        Assert.DoesNotContain(rows.Values.SelectMany(r => r.Next), i => i.From == "ticket");
        Assert.DoesNotContain(rows.Values, r => r.Status == "shown");
        // Lessons passed are reading, not solved work.
        var store = app.Services.GetService(typeof(Store)) as Store;
        store!.AddLessonRun(new("support-wifi", 5, 5, DateTimeOffset.UtcNow));
        store.AddLessonRun(new(PlaceJobs.Prefix + "winserver-dns", 100, 100, DateTimeOffset.UtcNow));

        rows = await Rows(http, ad);
        Assert.Equal("read", rows["wireless"].Status);
        Assert.Equal("shown", rows["dns"].Status);
        Assert.Contains(rows["dns"].Proof, i => i.Id == "winserver-dns");

        Assert.Equal(HttpStatusCode.BadRequest, (await http.PostAsJsonAsync("/api/jobad", new { ad = " " })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await http.PostAsJsonAsync("/api/jobad", new { ad = new string('a', JobAds.MaximumLength + 1) })).StatusCode);
    }

    [Fact]
    public async Task A_task_passed_on_a_real_machine_counts_for_its_topic_and_shows_as_solved_in_its_lesson()
    {
        Directory.CreateDirectory(_data);
        using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.UseSetting("VEYRALABS_DATA", _data));
        var http = app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });
        async Task<bool> Solved() =>
            (await http.GetFromJsonAsync<JsonElement>("/api/lessons/docker-and-podman")).GetProperty("real")[0].GetProperty("solved").GetBoolean();
        Assert.Equal("missing", (await Rows(http, "Docker"))["containers"].Status);
        Assert.False(await Solved());

        await File.WriteAllTextAsync(Path.Combine(_data, "real-tools.json"), """{"docker-podman":{"vmx":[],"passed":["stays-up"]}}""");

        Assert.Equal("shown", (await Rows(http, "Docker"))["containers"].Status);
        Assert.True(await Solved());
    }

    [Fact]
    public async Task The_ad_is_not_sent_to_another_computer_without_a_yes()
    {
        using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.UseSetting("VEYRALABS_DATA", _data));
        var http = app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });
        var store = (Store)app.Services.GetService(typeof(Store))!;
        store.SaveAiSettings(new(Endpoint: "http://192.0.2.1:1234/v1"));

        var refused = await http.PostAsJsonAsync("/api/jobad", new { ad = "Linux", useModel = true });

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains("not on this computer", await refused.Content.ReadAsStringAsync());
        // A yes given for one server does not count for another.
        var other = await http.PostAsJsonAsync("/api/jobad", new { ad = "Linux", useModel = true, allowServer = "http://192.0.2.9:1234" });
        Assert.Equal(HttpStatusCode.Conflict, other.StatusCode);
    }

    private static async Task<Dictionary<string, JobRow>> Rows(HttpClient http, string ad)
    {
        var answer = await http.PostAsJsonAsync("/api/jobad", new { ad });
        answer.EnsureSuccessStatusCode();
        var report = await answer.Content.ReadFromJsonAsync(JobAdJson.Default.JobReport);
        return report!.Rows.ToDictionary(r => r.Id);
    }

    public void Dispose() => TestFolder.Remove(_data);
}
