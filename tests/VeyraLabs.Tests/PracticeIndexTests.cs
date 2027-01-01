using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using VeyraLabs.Api;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Learning;

namespace VeyraLabs.Tests;

public sealed class PracticeIndexTests : IDisposable
{
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;

    public PracticeIndexTests() => _http = _app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });

    public void Dispose() => _app.Dispose();

    private async Task<PracticeView> View() =>
        (await _http.GetFromJsonAsync("/api/practice", PracticeJson.Default.PracticeView))!;

    [Fact]
    public void Every_skill_and_category_belongs_to_a_topic()
    {
        var work = new ExerciseLibrary().Offering;
        // A category may be left out when it names no topic, as "RHCSA" does. Its skills then place it.
        var skills = work.SelectMany(d => d.Skills).Concat(PlaceJobs.All.SelectMany(j => j.Skills)).Concat(LessonLibrary.All.Select(l => l.Skill))
            .Concat(InvestigationKind.All.SelectMany(k => k.Skills)).Concat(work.Select(d => d.Category).Where(c => c != "RHCSA"));
        var missing = skills.Distinct().Where(s => !SkillAreas.Knows(s)).Order().ToArray();
        Assert.True(missing.Length == 0, "Each skill is a row under Progress, so use one of Learning/SkillAreas.cs if it covers the work. Only a topic of its own "
            + $"goes into a list there. Not known: {string.Join(", ", missing)}");
        var names = SkillAreas.All.SelectMany(a => a.Names).ToArray();
        Assert.Equal(names.Length, names.Distinct().Count());
    }

    [Theory]
    [InlineData("rhcsa-deploy-at", "rocky")]
    [InlineData("project-win-file-server", "windows")]
    [InlineData("bank.rocky-mode", "rocky")]
    [InlineData("gone", null)]
    public async Task A_piece_of_work_names_the_system_it_belongs_to(string id, string? os) =>
        Assert.Equal(os, (await _http.GetFromJsonAsync($"/api/practice/system?id={id}", PracticeJson.Default.ItsSystem))!.Os);

    [Fact]
    public async Task One_list_holds_every_kind_of_work_and_only_topics_that_have_some()
    {
        var view = await View();
        foreach (var kind in (string[])["fix", "build", "shift", "investigate", "drill", "read"])
            Assert.Contains(view.Items, i => i.Kind == kind);
        foreach (var os in OperatingSystems.Ids) Assert.Contains(view.Items, i => i.Os == os);
        Assert.All(view.Items, i => Assert.NotEmpty(i.Areas));
        Assert.All(view.Topics, t => Assert.Contains(view.Items, i => i.Areas.Contains(t.Id)));
        Assert.Equal(view.Items.Length, view.Items.Select(i => (i.From, i.Id)).Distinct().Count());
        // Only a job is named by the page.
        Assert.All(view.Items, i => Assert.Equal(i.From == "job", i.Title.Length == 0));
    }

    [Fact]
    public async Task What_needs_a_virtual_machine_says_so_everywhere_and_does_not_start_without_one()
    {
        var item = (await View()).Items.First(i => i.Os == "windows" && i.From == "ticket");
        Assert.Equal(Needs.Vm, item.Needs);
        var refused = await _http.PostAsJsonAsync("/api/attempts", new { exerciseId = item.Id });
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);

        var listed = await _http.GetFromJsonAsync<JsonElement>("/api/exercises");
        Assert.All(listed.EnumerateArray(), e => Assert.Equal(JsonValueKind.Null, e.GetProperty("needs").ValueKind));
    }

    [Fact]
    public void Needs_is_checked_when_content_is_read()
    {
        var some = new ExerciseLibrary().All.First(d => !d.Simulated);
        ExerciseLibrary.Validate(some with { Needs = Needs.Vm });
        ExerciseLibrary.Validate(some with { Needs = Needs.Ai });
        Assert.Equal(Needs.Vm, Needs.Of(some with { Needs = Needs.Vm }));
        Assert.Null(Needs.Of(some));
        Assert.Throws<InvalidDataException>(() => ExerciseLibrary.Validate(some with { Needs = "gpu" }));
        Assert.Throws<InvalidDataException>(() => ExerciseLibrary.Validate(some with { Needs = Needs.Vm, Simulated = true }));
    }
}
