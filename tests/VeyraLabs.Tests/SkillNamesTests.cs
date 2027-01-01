using System.Net.Http.Json;
using System.Text.Json;
using VeyraLabs.Api;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Drills;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

/// <summary>One topic is one row under Progress, so it has one name in every task, lesson and question.</summary>
public sealed class SkillNamesTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("veyralabs-names-").FullName;
    private Store NewStore() => new(Path.Combine(_directory, "db.sqlite"));

    public void Dispose() => Directory.Delete(_directory, true);

    /// <summary>Names that share a word and still are two topics. Say why before adding a pair.</summary>
    private static readonly HashSet<(string, string)> Different =
    [
        ("processes", "boot process"), // running programs, and how a machine starts
        ("systemd", "systemd timers"), // services, and work that runs at a set time
        ("shell", "shell scripts"), // commands you type, and programs you write
        ("shell", "shells"), // the same, and the shell an account starts with
    ];

    /// <summary>Every skill that content names, with one place that does.</summary>
    private static (string Name, string Where)[] InUse()
    {
        var library = new ExerciseLibrary();
        return [.. library.All.Concat(library.ComingSoon).SelectMany(d => d.Skills.Concat(Families.Skills(d)).Select(s => (s, d.Id)))
            .Concat(LessonLibrary.All.Select(l => (l.Skill, $"lesson {l.Id}")))
            .Concat(QuestionBank.All.Select(q => (q.Skill, $"question {q.Id}")))
            .Concat(Drills.All.Select(d => (d.Skill, $"drill {d.Id}")))
            .Concat(PlaceJobs.All.SelectMany(j => j.Skills.Select(s => (s, $"job {j.Id}"))))
            .Concat(InvestigationKind.All.Append(InvestigationKind.Shift).SelectMany(k => k.Skills.Select(s => (s, $"investigation {k.Id}"))))
            .Concat(FaultCatalog.All.SelectMany(f => f.Skills.Select(s => (s, $"fault {f.Id}"))))
            .Concat(SkillAreas.All.SelectMany(a => a.Names.Where(n => char.IsLower(n[0])).Select(n => (n, "SkillAreas.cs"))))
            .DistinctBy(n => n.Item1)];
    }

    // "Scheduled", "schedule" and "scheduling" are one word here. What a name is about counts, not the system it is for.
    private static string[] Words(string name) =>
        [.. name.ToLowerInvariant().Split(' ', '-').Where(w => w is not ("windows" or "linux" or "cloud" or "management" or "and")).Select(w =>
        {
            if (w.EndsWith("ies", StringComparison.Ordinal)) w = w[..^3] + "y";
            foreach (var end in (string[])["ing", "es", "ed", "s", "e"])
                if (w.Length - end.Length > 2 && w.EndsWith(end, StringComparison.Ordinal) && !w.EndsWith("ss", StringComparison.Ordinal)) { w = w[..^end.Length]; break; }
            return w.Length > 3 && w[^1] == w[^2] && w[^1] != 's' ? w[..^1] : w;
        })];

    private static string Side(string name) => name.Split('-')[0] is "windows" or "cloud" ? name.Split('-')[0] : "";

    /// <summary>The topic in use that already covers a name, or null when it is one of its own.</summary>
    private static string? CoveredBy(string name, IEnumerable<string> inUse)
    {
        if (SkillNames.Now(name) is var now && now != name) return now;
        bool Alike(string other) => Side(other) == Side(name) && Words(name).Intersect(Words(other)).Any()
            && !Different.Contains((name, other.Replace('-', ' '))) && !Different.Contains((other, name.Replace('-', ' ')));
        return inUse.FirstOrDefault(other => other != name && Alike(other))
            ?? SkillNames.Joined.Where(j => j.Key != name && j.Value.Any(Alike)).Select(j => j.Key).FirstOrDefault();
    }

    [Fact]
    public void One_topic_has_one_name()
    {
        var used = InUse();
        var names = used.Select(u => u.Name).ToArray();
        var wrong = used.Select(u => (u.Name, u.Where, Use: CoveredBy(u.Name, names))).Where(u => u.Use is not null)
            .Select(u => $"\"{u.Name}\" ({u.Where}): use \"{u.Use}\"")
            .Concat(used.Where(u => SkillNames.Dropped.Contains(u.Name)).Select(u => $"\"{u.Name}\" ({u.Where}): name what it is about instead")).ToArray();
        Assert.True(wrong.Length == 0, "Each skill is a row under Progress, and these are about a topic that has one already:\n" + string.Join('\n', wrong)
            + "\nPut a narrower word in \"keywords\" to find a task by it. If it really is another topic, add the pair to Different in SkillNamesTests.cs and say why.");
    }

    [Theory]
    [InlineData("disk-usage", "storage")]
    [InlineData("cron-jobs", "scheduling")]
    [InlineData("user-management", "users-groups")]
    [InlineData("log-files", "log-analysis")]
    [InlineData("scheduled tasks", "scheduling")]
    [InlineData("package updates", "packages")]
    [InlineData("windows-permission", "windows-permissions")]
    [InlineData("dnf", "packages")]
    [InlineData("kubernetes", null)]
    public void A_new_name_for_a_topic_that_has_one_is_noticed(string name, string? use) =>
        Assert.Equal(use, CoveredBy(name, InUse().Select(u => u.Name)));

    [Fact]
    public void The_list_of_old_names_leads_to_names_in_use()
    {
        var names = InUse().Select(u => u.Name).ToHashSet();
        Assert.All(SkillNames.Joined.Keys.Concat(SkillNames.AskedUnder.Keys), now => Assert.Contains(now, names));
        Assert.All(SkillNames.Joined.Keys, now => Assert.Equal(now, SkillNames.Now(now)));
        Assert.Equal(["storage", "lvm"], SkillNames.Now(["disk-space", "filesystems", "lvm", "troubleshooting"]));
        Assert.Equal(["troubleshooting"], SkillNames.Now(["troubleshooting"]));
    }

    [Fact]
    public void Answers_saved_under_old_names_count_in_the_joined_row()
    {
        var store = NewStore();
        var rocky = new ExerciseLibrary { Chosen = () => OperatingSystems.Rocky };
        var (known, reworded) = (QuestionBank.All.First(q => q.Skill == "packages" && q.Rhcsa), QuestionBank.All.Last(q => q.Skill == "packages" && q.Rhcsa));
        // This one was asked under Shell and is about scripts.
        var script = QuestionBank.All.First(q => q.Skill == "scripting" && q.Rhcsa);
        void Save(string id, string skill, Question q) =>
            store.AddQuestionAnswer(new(id, skill, q.Difficulty, true, DateTimeOffset.UtcNow, q.Prompt, q.Answer, q.Answer, "Built in"));
        Save(known.Id, "dnf", known);
        Save("model.1", "dnf", reworded); // a model's rewording is known by its topic and answer only
        Save(script.Id, "shell", script);
        Save("model.2", "shell", script with { Id = "model.2" });

        Assert.Equal(["packages", "packages", "scripting", "shell"], store.QuestionAnswers().Select(a => a.Skill));
        var rows = Scoring.Skills([], rocky, store.QuestionAnswers(), [], Scoring.Rhcsa);
        Assert.Equal(["packages", "scripting"], rows.Select(s => s.Skill).Order());
        Assert.Equal((2, 2), rows.Where(s => s.Skill == "packages").Select(s => (s.QuestionsRight, s.Known)).Single());
        // The same question twice: known once.
        Assert.Equal((2, 1), rows.Where(s => s.Skill == "scripting").Select(s => (s.QuestionsRight, s.Known)).Single());
    }

    [Fact]
    public void A_rewording_earns_for_its_question_wherever_that_was_asked_then()
    {
        var rocky = new ExerciseLibrary { Chosen = () => OperatingSystems.Rocky };
        foreach (var (now, before) in SkillNames.AskedUnder)
            foreach (var old in before)
            {
                var taken = QuestionBank.All.Where(q => q.Skill == old).Select(q => q.Answer).ToHashSet();
                var q = QuestionBank.All.First(q => q.Skill == now && q.Rhcsa && !taken.Contains(q.Answer));
                var answer = new QuestionAnswer("model.1", old, q.Difficulty, true, DateTimeOffset.UtcNow, q.Prompt, q.Answer, q.Answer, "Written by your model");
                var row = Assert.Single(Scoring.Skills([], rocky, [answer], [], Scoring.Rhcsa));
                Assert.Equal((now, 1), (row.Skill, row.Known));
            }
    }

    [Fact]
    public void A_problem_and_a_result_saved_with_old_names_say_the_new_ones()
    {
        var library = new ExerciseLibrary();
        var made = library.All.First(d => !d.Project) with { Id = "made-before", Skills = ["services", "systemd", "logs", "troubleshooting"] };
        library.AddCustom(made);
        Assert.Equal(["systemd", "log-analysis"], library.Find("made-before")!.Skills);

        var store = NewStore();
        var debrief = new Debrief(new ScoreCard(true, 100, 50, [], []), "", [], ["disk-space", "filesystems"], []);
        store.SaveAttempt(new AttemptRecord { Id = "a1", ExerciseId = library.All.First().Id, ExerciseVersion = 1, Seed = 1, Status = "completed", Resolved = true, Score = 100,
            StartedAt = DateTimeOffset.UtcNow, EndedAt = DateTimeOffset.UtcNow, ResultJson = JsonSerializer.Serialize(debrief, AppJson.Default.Debrief) });
        Assert.Equal(["storage"], new AttemptService(store, library, null!).Get("a1").Debrief!.Skills);
    }

    [Fact]
    public async Task A_topic_remembered_by_its_old_name_opens_the_joined_one()
    {
        using var app = new AppFactory();
        using var http = app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });
        var set = (await http.GetFromJsonAsync("/api/questions?category=disk-space", QuestionJson.Default.QuestionSet))!;
        Assert.Equal("storage", set.Topic);
        Assert.NotEmpty(set.Questions);
        Assert.All(set.Questions, q => Assert.Equal("storage", q.Category));
    }
}
