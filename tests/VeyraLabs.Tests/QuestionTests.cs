using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class QuestionTests : IDisposable
{
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;

    public QuestionTests() => _http = _app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });

    public void Dispose() => _app.Dispose();

    private Task<QuestionSet> Set(string category = "") => _http.GetFromJsonAsync<QuestionSet>($"/api/questions?category={category}")!;

    private async Task<AnswerResult> Answer(string id, string choice)
    {
        var response = await _http.PostAsJsonAsync("/api/questions/answer", new AnswerRequest(id, choice));
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<AnswerResult>())!;
    }

    [Fact]
    public async Task A_new_Rocky_learner_starts_with_the_first_study_day()
    {
        _app.Services.GetRequiredService<ExerciseLibrary>().Chosen = () => OperatingSystems.Rocky;
        var first = (await Set()).Questions;
        Assert.All(first, q => Assert.Equal(1, QuestionBank.All.Single(x => x.Id == q.Id).Day));
    }

    [Fact]
    public async Task The_mix_keeps_to_lessons_passed_and_a_lesson_has_its_own_questions()
    {
        _app.Services.GetRequiredService<ExerciseLibrary>().Chosen = () => OperatingSystems.Rocky;
        _app.Services.GetRequiredService<Store>().SavePreferences("{\"questionsPerSet\":15}");
        var lessons = RhcsaStudy.Plan.Days[0].Lessons!;
        string LessonOf(QuestionView q) => QuestionBank.All.Single(x => x.Id == q.Id).Lesson;

        Assert.All((await Set()).Questions, q => Assert.Equal(lessons[0], LessonOf(q)));
        _app.Services.GetRequiredService<Store>().AddLessonRun(new(lessons[2], 4, 4, DateTimeOffset.UtcNow));
        Assert.All((await Set()).Questions, q => Assert.Equal(lessons[2], LessonOf(q)));
        var own = (await Set("lesson:" + lessons[1])).Questions;
        Assert.NotEmpty(own);
        Assert.All(own, q => Assert.Equal(lessons[1], LessonOf(q)));
    }

    [Fact]
    public void Every_lesson_a_question_names_exists_and_every_planned_one_has_questions()
    {
        var named = QuestionBank.All.Select(q => q.Lesson).Where(l => l.Length > 0).ToHashSet();
        Assert.All(named, id => Assert.NotNull(LessonLibrary.Find(id)));
        Assert.All(RhcsaStudy.Plan.Days.SelectMany(d => d.Lessons ?? []), id => Assert.Contains(id, named));
    }

    [Fact]
    public async Task On_the_RHCSA_plan_missed_ones_come_first_then_the_day_s_new_ones_then_reviews()
    {
        _app.Services.GetRequiredService<ExerciseLibrary>().Chosen = () => OperatingSystems.Rocky;
        var store = _app.Services.GetRequiredService<Store>();
        foreach (var lesson in RhcsaStudy.Plan.Days.Take(2).SelectMany(d => d.Lessons!))
            store.AddLessonRun(new(lesson, 4, 4, DateTimeOffset.UtcNow));
        void Answered(Question q, bool right, int daysAgo) => store.AddQuestionAnswer(new(q.Id, q.Skill, q.Difficulty, right,
            DateTimeOffset.UtcNow.AddDays(-daysAgo), q.Prompt, right ? q.Answer : q.Wrong[0], q.Answer, "built-in"));

        var first = QuestionBank.All.Where(q => q.Day == 1).ToArray();
        var second = QuestionBank.All.Where(q => q.Day == 2).ToArray();
        var (missed, known, shaky) = (first[0], first[1], first[2]);
        Answered(missed, false, 1);
        Answered(known, true, 90);
        Answered(known, true, 80);
        Answered(shaky, true, 80);
        // All but three of the first day and three of the second are answered and not yet due.
        foreach (var q in first.Skip(6).Concat(second.Skip(3))) Answered(q, true, 0);

        store.SavePreferences("{\"questionsPerSet\":15}");
        var order = (await Set()).Questions.Select(q => q.Id).ToArray();
        Assert.Equal(missed.Id, order[0]);
        Assert.Equal(second.Take(3).Select(q => q.Id).Order(), order[1..4].Order());
        Assert.Equal(first[3..6].Select(q => q.Id).Order(), order[4..7].Order());
        Assert.Equal([shaky.Id, known.Id], order[7..9]);
    }

    [Fact]
    public void Bank_questions_are_well_formed()
    {
        Assert.Equal(QuestionBank.All.Length, QuestionBank.All.Select(q => q.Id).Distinct().Count());
        foreach (var q in QuestionBank.All)
        {
            Assert.Equal(4, q.Wrong.Append(q.Answer).Distinct().Count());
            Assert.True(q.Hint.Length > 0 && !q.Hint.Contains(q.Answer, StringComparison.OrdinalIgnoreCase), q.Id);
            Assert.InRange(q.Difficulty, 1, 3);
        }
        Assert.True(QuestionBank.All.Length >= 150);
    }

    [Fact]
    public void Every_picture_belongs_to_a_question_and_only_a_walk_shows_before_the_answer()
    {
        Assert.All(QuestionBank.Pictures, picture => Assert.Contains(QuestionBank.All, q => q.Id == picture.Key && q.Picture == picture.Value));
        Assert.All(QuestionBank.Pictures.Values, spec => Assert.Matches(@"^(path \S+ \S+|new \S+ \S+|mode [0-7]{3,4}|flow .+ (->|-x) .+)$", spec));
        Assert.All(QuestionBank.All, q => Assert.True(q.Opening.Length == 0 || q.Opening == string.Join(' ', q.Picture.Split(' ')[..2]) && q.Picture.StartsWith("path ", StringComparison.Ordinal), q.Id));
    }

    [Fact]
    public void Command_questions_are_credited()
    {
        Assert.True(QuestionBank.All.Count(q => q.Id.StartsWith("bank.tldr-")) >= 40);
        using var stream = typeof(QuestionBank).Assembly.GetManifestResourceStream("questions-commands.txt")!;
        var header = new StreamReader(stream).ReadToEnd();
        Assert.Contains("tldr-pages", header);
        Assert.Contains("CC BY 4.0", header);
    }

    [Fact]
    public async Task Due_reviews_are_counted_without_marking_anything_as_shown()
    {
        var q = QuestionBank.All.Single(x => x.Id == "bank.iana-dns-port");
        var store = _app.Services.GetRequiredService<Store>();
        Assert.Equal(0, (await _http.GetFromJsonAsync<DueQuestions>("/api/questions/due"))!.Due);
        store.AddQuestionAnswer(new(q.Id, q.Skill, q.Difficulty, false, DateTimeOffset.UtcNow, q.Prompt, q.Wrong[0], q.Answer, "built-in"));
        Assert.Equal(1, (await _http.GetFromJsonAsync<DueQuestions>("/api/questions/due"))!.Due);
        Assert.Empty(store.ShownQuestions());
    }

    [Fact]
    public void The_schedule_agrees_with_the_reference_implementation()
    {
        // py-fsrs, tests/test_basic.py, test_memo_state: one miss, then five right answers.
        var at = new DateTimeOffset(2022, 11, 29, 12, 30, 0, TimeSpan.Zero);
        Memory? memory = null;
        foreach (var (correct, days) in new[] { (false, 0), (true, 0), (true, 1), (true, 3), (true, 8), (true, 21) })
            memory = ReviewSchedule.After(memory, correct, false, at = at.AddDays(days));
        Assert.Equal(53.62691, memory!.Stability, 1e-4);
        Assert.Equal(6.3574867, memory.Difficulty, 1e-4);
    }

    [Fact]
    public void Right_answers_space_reviews_out_and_a_miss_brings_one_back()
    {
        var at = DateTimeOffset.UnixEpoch;
        var first = ReviewSchedule.After(null, true, false, at);
        var second = ReviewSchedule.After(first, true, false, first.Due);
        Assert.True(second.Due - second.LastSeen > first.Due - first.LastSeen);
        // A hint counts for less.
        Assert.True(ReviewSchedule.After(first, true, true, first.Due).Due < second.Due);
        var missed = ReviewSchedule.After(second, false, false, second.Due);
        Assert.Equal((second.Due, true), (missed.Due, missed.Missed));
        Assert.True(missed.Stability < second.Stability);
    }

    [Fact]
    public async Task Reviews_that_are_due_come_first()
    {
        var store = _app.Services.GetRequiredService<Store>();
        var old = QuestionBank.All.Where(q => q.Skill == "storage").Take(2).ToArray();
        // One answered long ago, so it is due, and one just now, so it is not.
        foreach (var (q, at) in new[] { (old[0], DateTimeOffset.UtcNow.AddDays(-60)), (old[1], DateTimeOffset.UtcNow) })
            store.AddQuestionAnswer(new(q.Id, q.Skill, q.Difficulty, true, at, q.Prompt, q.Answer, q.Answer, "built-in"));

        var set = await Set("storage");
        Assert.Equal(1, set.Due);
        Assert.Equal((old[0].Id, "Due for review"), (set.Questions[0].Id, set.Questions[0].Reason));
        Assert.DoesNotContain(set.Questions, q => q.Id == old[1].Id);
    }

    [Fact]
    public void Every_built_in_problem_has_a_recall_question()
    {
        foreach (var definition in new ExerciseLibrary().All)
        {
            var q = QuestionBank.Recall("a", ExerciseLibrary.Instantiate(definition, 3), new Random(1));
            Assert.True(q is not null && q.Wrong.Length == 3 && !q.Wrong.Contains(q.Answer), definition.Id);
        }
    }

    [Fact]
    public async Task A_new_learner_gets_questions_and_answers_count()
    {
        var set = await Set("systemd");
        Assert.Equal(QuestionService.SetSize, set.Questions.Length);
        Assert.Equal(0, set.FromHistory);
        var asked = set.Questions[0];
        var right = QuestionBank.All.Single(q => q.Id == asked.Id).Answer;

        var first = await Answer(asked.Id, right);
        Assert.True(first.Correct && first.After >= first.Before);
        // The same question again teaches nothing more.
        var again = await Answer(asked.Id, right);
        Assert.Equal(first.After, again.After);

        var dashboard = (await _http.GetFromJsonAsync<Dashboard>("/api/dashboard"))!;
        var skill = Assert.Single(dashboard.Skills);
        Assert.Equal((2, 2, 0), (skill.Questions, skill.QuestionsRight, skill.Attempts));
    }

    [Fact]
    public async Task Without_history_general_questions_take_turns()
    {
        var seen = new HashSet<string>();
        var total = QuestionBank.All.Count(q => q.Os == OperatingSystems.Linux);
        // Every question comes up once before any comes round again, also in the history topic.
        for (var i = 0; i < total / QuestionService.SetSize; i++)
            foreach (var q in (await Set(i == 0 ? QuestionService.History : "")).Questions)
                Assert.True(seen.Add(q.Id), q.Id);
        Assert.Equal(total / QuestionService.SetSize * QuestionService.SetSize, seen.Count);
    }

    [Fact]
    public void A_skill_is_the_share_of_everything_that_practises_it()
    {
        var library = new ExerciseLibrary();
        var bank = QuestionBank.All.Where(q => q.Skill == "storage" && q.Os == library.Os).ToArray();
        QuestionAnswer Answered(Question q, bool correct, bool hinted = false) =>
            new(q.Id, q.Skill, q.Difficulty, correct, DateTimeOffset.UtcNow, q.Prompt, "", q.Answer, "built-in", hinted);
        SkillState After(params QuestionAnswer[] answers) => Scoring.Skills([], library, answers).Single();
        var points = Scoring.Totals(library).Points;
        double OutOf(double earned) => Math.Floor(10000 * earned / points + 1e-9) / 100;

        var all = After([.. bank.Select(q => Answered(q, true))]);
        // Everything in one topic is still only that topic's share of the whole.
        Assert.Equal((OutOf(bank.Length), bank.Length, bank.Length), (all.Proficiency, all.Known, all.Bank));
        Assert.True(all.Proficiency < 10 && all.Proficiency < all.Ceiling); // its tasks and lessons are still to do
        Assert.Equal(OutOf(1), After(Answered(bank[0], true)).Proficiency);
        Assert.Equal(OutOf(0.5), After(Answered(bank[0], true, hinted: true)).Proficiency);
        Assert.Equal(OutOf(bank.Length), Scoring.Overall([], library, bank.Select(q => Answered(q, true))));
        // Answering it again adds nothing, and getting it wrong takes it back.
        Assert.Equal(OutOf(1), After(Answered(bank[0], true), Answered(bank[0], true)).Proficiency);
        Assert.Equal(0, After(Answered(bank[0], true), Answered(bank[0], false)).Proficiency);
    }

    [Theory]
    [InlineData("bank.iana-ntp-port", "Clock synchronisation with NTP")]
    [InlineData("bank.win-new-disk", "Initialise it and create a partition")]
    public void A_reworded_question_answered_in_0_4_0_keeps_its_point(string original, string answerThen)
    {
        var question = QuestionBank.All.Single(q => q.Id == original);
        var reworded = new QuestionAnswer("model.reworded", question.Skill, question.Difficulty, true, DateTimeOffset.UtcNow,
            "Asked another way", "", answerThen, "model");
        var library = new ExerciseLibrary();
        library.Chosen = () => question.Os;

        Assert.Equal(1, Scoring.Skills([], library, [reworded]).Single(s => s.Skill == question.Skill).Known);
    }

    [Fact]
    public async Task A_hinted_answer_is_recorded()
    {
        var shown = (await Set("storage")).Questions;
        foreach (var (asked, hinted) in new[] { (shown[0], false), (shown[0], true) })
        {
            Assert.NotEmpty(asked.Hint);
            var response = await _http.PostAsJsonAsync("/api/questions/answer",
                new AnswerRequest(asked.Id, QuestionBank.All.Single(q => q.Id == asked.Id).Answer, hinted));
            response.EnsureSuccessStatusCode();
        }
        var answered = (await _http.GetFromJsonAsync<QuestionAnswer[]>("/api/questions/answers"))!;
        Assert.Equal([true, false], answered.Select(a => a.Hinted));
    }

    [Fact]
    public async Task Writing_questions_by_itself_is_off_until_switched_on()
    {
        // Never the real model server: nothing listens here.
        (await _http.PutAsJsonAsync("/api/ai/settings", new AiRequest("http://127.0.0.1:9/v1", "", 0.2, 2000, 30))).EnsureSuccessStatusCode();
        Assert.False((await Set()).Writing);
        (await _http.PutAsJsonAsync("/api/questions/writing", new WritingSetting(true))).EnsureSuccessStatusCode();
        Assert.Equal((true, WritingSetting.Default), ((await Set()).Writing, (await Set()).Every));
        (await _http.PutAsJsonAsync("/api/questions/writing", new WritingSetting(true, 240))).EnsureSuccessStatusCode();
        Assert.Equal(240, (await Set()).Every);
        var odd = await _http.PutAsJsonAsync("/api/questions/writing", new WritingSetting(true, 1));
        Assert.Equal(HttpStatusCode.BadRequest, odd.StatusCode);
    }

    [Fact]
    public async Task Questions_are_counted_by_topic()
    {
        var asked = (await Set("storage")).Questions[0];
        await Answer(asked.Id, QuestionBank.All.Single(q => q.Id == asked.Id).Answer);

        var counts = (await _http.GetFromJsonAsync<QuestionCount[]>("/api/questions/summary"))!;
        var storage = counts.Single(c => c.Id == "storage");
        Assert.Equal((1, 1, 1), (storage.Answered, storage.Right, storage.Tried));
        Assert.Equal(QuestionBank.All.Count(q => q.Skill == "storage" && q.Os == OperatingSystems.Linux), storage.Total);
        var state = (await _http.GetFromJsonAsync<SkillSummaryState>("/api/skills/summary"))!;
        Assert.True(state.HasResults && state.Summary is null);
    }

    [Fact]
    public void A_skill_summary_is_held_short()
    {
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(new
        {
            strengths = new[] { "a", "b", "c", "d" },
            improvements = new[] { new string('x', 400), "" },
        }));
        var summary = SkillSummaries.Read(json.RootElement, DateTimeOffset.UtcNow, 1)!;
        Assert.Equal(SkillSummaries.Points, summary.Strengths.Length);
        Assert.Equal(SkillSummaries.PointLength, Assert.Single(summary.Improvements).Length);
    }

    [Fact]
    public async Task Questions_that_would_answer_an_open_problem_are_held_back()
    {
        var before = await Set("users-groups");
        var started = await _http.PostAsJsonAsync("/api/attempts", new { exerciseId = "share-new-files", seed = 7 });
        started.EnsureSuccessStatusCode();

        var during = await Set("users-groups");
        Assert.True(during.Held > 0);
        Assert.True(during.Categories.Single(c => c.Id == "users-groups").Count < before.Categories.Single(c => c.Id == "users-groups").Count);
        Assert.DoesNotContain(during.Questions, q => q.Id == "bank.setgid");
        var refused = await _http.PostAsJsonAsync("/api/questions/answer", new AnswerRequest("bank.setgid", "New files in it take the directory's group"));
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
    }

    [Fact]
    public async Task A_fault_no_question_is_marked_with_keeps_its_whole_skill_quiet()
    {
        var started = await _http.PostAsJsonAsync("/api/attempts", new { exerciseId = "disk-no-inodes", seed = 7 });
        started.EnsureSuccessStatusCode();

        var during = await Set("systemd");
        Assert.Equal(0, during.Categories.FirstOrDefault(c => c.Id == "systemd")?.Count ?? 0);
    }

    [Fact]
    public async Task A_submitted_problem_brings_questions_about_it()
    {
        var started = await _http.PostAsJsonAsync("/api/attempts", new { exerciseId = "share-new-files", seed = 7 });
        var id = (await started.Content.ReadFromJsonAsync<AttemptView>())!.Id;
        (await _http.PostAsJsonAsync($"/api/attempts/{id}/submit", new { text = "I am not sure what caused this one yet." })).EnsureSuccessStatusCode();

        // The recall question shares its place with the bank's questions about the same fault, picked partly at random.
        // Answering those right leaves it the only one still ready, if it has not come sooner.
        var set = await Set(QuestionService.History);
        for (var i = 0; i < QuestionBank.All.Length && !set.Questions.Any(q => q.Id == $"recall.{id}"); i++)
        {
            foreach (var q in set.Questions)
                await Answer(q.Id, QuestionBank.All.Single(b => b.Id == q.Id).Answer);
            set = await Set(QuestionService.History);
        }
        Assert.Contains(set.Questions, q => q.Id == $"recall.{id}" && q.Reason.Contains("not resolved"));
    }

    [Theory]
    [InlineData("A team folder is shared by three people. What should be set so new files belong to the team?", true)]
    [InlineData("New files in it take the directory's group. Is that what setgid does in a team folder?", false)]
    [InlineData("A team folder is shared by three people and new files matter.", false)]
    public void Only_sound_model_situations_are_kept(string prompt, bool kept)
    {
        var fact = QuestionBank.All.Single(q => q.Id == "bank.setgid");
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(new { question = prompt }));
        var read = QuestionService.Read(json.RootElement, fact);
        Assert.Equal(kept, read is not null);
        if (read is not null) Assert.Equal((fact.Answer, fact.Wrong), (read.Answer, read.Wrong));
    }
}
