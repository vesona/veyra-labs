using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Veyra.Labs;
using Veyra.Labs.Simulated;
using VeyraLabs.Api;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Services;
using Xunit.Abstractions;

namespace VeyraLabs.Tests;

// Both use the same practice machines, so they take turns.
[Collection("Lesson machines")]
public sealed partial class LessonTests : IDisposable
{
    private readonly AppFactory _app = new();
    private readonly HttpClient _http;

    private readonly ITestOutputHelper _output;

    public LessonTests(ITestOutputHelper output)
    {
        _output = output;
        _http = _app.CreateClient(new() { BaseAddress = new Uri("http://localhost") });
    }

    public void Dispose() => _app.Dispose();

    [Fact]
    public void Practice_machines_are_ready_for_their_lessons()
    {
        // A machine whose setup fails throws while it is made, so looking at each one also tries the setups.
        SimSqlite.Engine ??= new VeyraLabs.Api.Services.Sql.SandboxSqlite();
        var machines = LessonLibrary.All.ToDictionary(l => l, LessonMachines.View);
        Assert.All(machines.Where(m => m.Key.Id.StartsWith("rhcsa-", StringComparison.Ordinal)), m => Assert.True(m.Value is not null, m.Key.Id));
        Assert.All(machines.Where(m => m.Key.Os == OperatingSystems.Windows), m => Assert.Null(m.Value));
        // Its page asks about commands by their place in the lesson.
        Assert.All(machines.Where(m => m.Value is not null), m => Assert.Equal(m.Key.Parts.Select(p => p.Walk?.Length ?? 0), m.Value!.Works.Select(w => w.Length)));
        // A name of its own is there for something the lesson says.
        Assert.All(machines.Where(m => m.Value is not null), m => Assert.All(m.Value!.Names.Keys,
            name => Assert.Contains(m.Key.Parts, p => (p.Walk ?? []).Any(s => (s.Command + s.Output).Contains(name, StringComparison.Ordinal)))));

        var volumes = LessonMachines.View(LessonLibrary.Find("rhcsa-volumes")!)!;
        Assert.Contains(volumes.Works, part => part.Contains(true));
        // Keys typed inside a program are never offered for the prompt.
        Assert.All(machines.Where(m => m.Value is not null), m => Assert.All(m.Key.Parts.Zip(m.Value!.Works), p => Assert.All((p.First.Walk ?? []).Zip(p.Second), s => Assert.False(s.First.Where is not null && s.Second))));
    }

    // A learner may press any "Try it". One that only works after the examples above it says so, and no other does.
    [Fact]
    public void A_command_that_needs_the_ones_above_says_so()
    {
        SimSqlite.Engine ??= new VeyraLabs.Api.Services.Sql.SandboxSqlite();
        List<string> wrong = [];
        foreach (var lesson in LessonLibrary.All)
        {
            if (LessonMachines.View(lesson) is not { } view) continue;
            SimCommands Fresh()
            {
                LessonMachines.Forget(lesson.Id);
                var shell = new SimCommands(LessonMachines.Open(lesson.Id).Machine) { Interactive = false };
                if (view.Root) shell.Run("sudo -i");
                return shell;
            }
            var steps = lesson.Parts.Zip(view.Works).SelectMany(p => (p.First.Walk ?? []).Zip(p.Second)).Where(p => p.Second).Select(p => p.First).ToArray();
            var inOrder = Fresh();
            var whole = steps.Select(s => Typed(inOrder, s.Command, view.Names)).ToArray();
            foreach (var (step, after) in steps.Zip(whole))
            {
                var alone = Typed(Fresh(), step.Command, view.Names);
                var needs = after.Code == 0 && alone.Code != 0 || Missing(alone.Said) && !Missing(after.Said);
                if (needs != step.Builds) wrong.Add($"{lesson.Id}: \"{step.Command}\" {(needs ? "needs the commands above it. Give it \"builds\": true." : "works by itself. Remove its \"builds\".")}");
            }
            LessonMachines.Forget(lesson.Id);
        }
        Assert.True(wrong.Count == 0, string.Join("\n", wrong));

        static bool Missing(string said) => said.Contains("no such", StringComparison.OrdinalIgnoreCase);
    }

    private static (int Code, string Said) Typed(SimCommands shell, string command, Dictionary<string, string> names)
    {
        command = names.Aggregate(command, (t, n) => t.Replace(n.Key, n.Value, StringComparison.Ordinal));
        var oneCommand = command.Contains("<<") || command.Contains("\\\n") || command.Contains("\n ") || command.StartsWith("for ", StringComparison.Ordinal);
        var results = (oneCommand ? [command] : command.Split('\n')).Select(l => shell.Run(l)).ToArray();
        return (results[^1].Code, string.Concat(results.Select(r => r.Output + r.Error)));
    }

    [Fact]
    public void A_command_with_no_Try_it_says_why()
    {
        SimSqlite.Engine ??= new VeyraLabs.Api.Services.Sql.SandboxSqlite();
        List<string> wrong = [];
        foreach (var lesson in LessonLibrary.All)
        {
            if (LessonMachines.View(lesson) is not { } machine) continue;
            foreach (var (step, works) in lesson.Parts.Zip(machine.Works).SelectMany(p => (p.First.Walk ?? []).Zip(p.Second)))
            {
                if (step.Where is null && !works && string.IsNullOrWhiteSpace(step.NoTry)) wrong.Add($"{lesson.Id}: \"{step.Command}\" does not work on the practice machine. Fix its setup, or say why in \"noTry\".");
                if (works && step.NoTry is not null) wrong.Add($"{lesson.Id}: \"{step.Command}\" works now. Remove its \"noTry\".");
            }
        }
        Assert.True(wrong.Count == 0, string.Join("\n", wrong));
    }

    [Fact]
    public void No_command_to_try_or_copy_holds_a_placeholder() => Assert.All(LessonLibrary.All.SelectMany(l => l.Parts).SelectMany(p => p.Walk ?? []),
        step => Assert.DoesNotMatch("<[a-z][a-z-]*>", step.Where is null ? step.Command : ""));

    [Fact]
    public void A_step_says_what_to_do_and_holds_no_placeholder() => Assert.All(LessonLibrary.All, lesson =>
        Assert.All(lesson.Parts.SelectMany(p => p.Steps ?? []), step =>
        {
            Assert.True(new[] { step.Type, step.Do, step.Name }.Count(s => s is not null) == 1, $"{lesson.Id}: a step has one of \"type\", \"do\" and \"name\": {step.Type} {step.Do} {step.Name}");
            Assert.True(step.Name is null || step.Output is not null, $"{lesson.Id}: \"{step.Name}\" has no record in \"output\"");
            Assert.DoesNotMatch("<[a-z][a-z-]*>", step.Type ?? "");
        }));

    [Fact]
    public void A_goal_is_reached_at_the_prompt_or_has_an_answer() => Assert.All(LessonLibrary.All, lesson =>
    {
        Assert.All(lesson.Parts.SelectMany(p => p.Goals ?? []).SelectMany(g => g.Versions()), goal =>
        {
            Assert.True(goal.Command is null != goal.Answer is null, $"{lesson.Id}: a goal has either \"command\" or \"answer\": {goal.Task}");
            Assert.True(goal.Command is null == goal.Output is null, $"{lesson.Id}: \"command\" and \"output\" go together: {goal.Task}");
            Assert.True(goal.Working is null || goal.Answer is not null, $"{lesson.Id}: \"working\" goes with \"answer\": {goal.Task}");
        });
        // Only Windows lessons send the learner to their own PC.
        Assert.True(!lesson.OwnPc || lesson.Os == OperatingSystems.Windows, lesson.Id);
            // The simulated server stands beside the same lessons: its commands only read.
            Assert.True(!lesson.PracticeServer || lesson.OwnPc, lesson.Id);
        Assert.All(lesson.Parts.Select(p => p.Exercise).OfType<Exercise>(), e => Assert.True(e is { Command: not null, Output: not null }, $"{lesson.Id}: {e.Task}"));
    });

    /// <summary>How many examples a part shows: a file typed at the prompt with "&lt;&lt;EOF" is one, with its lines, and so is a record to read.</summary>
    private static int Examples(DoStep[] steps)
    {
        var (count, end) = (0, "");
        foreach (var line in steps.Select(s => s.Type ?? s.Name).OfType<string>())
        {
            if (end.Length > 0) { if (line == end) end = ""; continue; }
            count++;
            end = Regex.Match(line, @"(?<!<)<<-?\s*['""]?(\w+)").Groups[1].Value;
        }
        return count;
    }

    /// <summary>The standard in docs/agents/lesson.md, for lessons written to it: those with a "list".</summary>
    [Fact]
    public void A_lesson_in_the_standard_shape_has_few_examples_and_ends_with_mixed_practice() => Assert.All(
        LessonLibrary.All.Where(l => l.Parts.Any(p => p.List is not null)), lesson =>
        {
            Assert.All(lesson.Parts, part => Assert.True(Examples(part.Steps ?? []) <= 4, $"{lesson.Id}, {part.Title}: more examples than a file and three"));
            var last = lesson.Parts[^1];
            Assert.True(last is { Title: "Mixed practice", Goals.Length: > 0, Steps: null, Walk: null, List: null }, $"{lesson.Id}: ends with \"Mixed practice\", goals only");
            Assert.All(last.Goals!.SelectMany(g => g.Versions()).Where(g => g.Command is not null), goal => Assert.DoesNotMatch($"`(-|{Regex.Escape(goal.Command!.Split(' ')[0])}(?![\\w-]))", goal.Task));
        });

    /// <summary>A goal shows its answer, so "Check yourself" must not ask the same again. Small words do not count.</summary>
    [Fact]
    public void No_goal_asks_a_question_of_check_yourself()
    {
        var repeats = from lesson in LessonLibrary.All
                      from goal in lesson.Parts.SelectMany(p => p.Goals ?? []).SelectMany(g => g.Versions())
                      from check in lesson.Checks
                      where Math.Max(Alike(goal.Task, check.Prompt), Alike($"{goal.Record} {goal.Task}", check.Prompt)) >= 0.55
                      select $"{lesson.Id}, question \"{check.Id}\": {goal.Task}";
        Assert.Empty(repeats.Distinct());
    }

    private static readonly HashSet<string> SmallWords = [.. ("a an the is are of to in on and or it its you your what which who how do does did "
        + "that this with for by from at be has have not no").Split(' ')];

    /// <summary>How many words two texts share, from 0 to 1.</summary>
    private static double Alike(string a, string b)
    {
        var (one, two) = (Words(a), Words(b));
        var shared = one.Sum(w => Math.Min(w.Value, two.GetValueOrDefault(w.Key)));
        return 2.0 * shared / Math.Max(1, one.Values.Sum() + two.Values.Sum());

        static Dictionary<string, int> Words(string text) => Regex.Matches(text.ToLowerInvariant(), "[a-z0-9$%./:_-]+")
            .Select(m => m.Value.Trim('.')).Where(w => w.Length > 0 && !SmallWords.Contains(w)).CountBy(w => w).ToDictionary();
    }

    /// <summary>The most pieces of code one paragraph may hold, and the most words. Past that it is a wall of text that a
    /// beginner skips: make a list of it ("- `-i`: ignore capitals"), or teach one piece at a time.</summary>
    private const int CodePiecesInParagraph = 3, WordsInParagraph = 60;

    /// <summary>Holds for lessons rewritten into steps. The other lessons are only listed: that list is what is left to do.</summary>
    [Fact]
    public void No_paragraph_is_a_wall_of_text()
    {
        var held = new List<string>();
        foreach (var lesson in LessonLibrary.All)
        {
            var walls = (from part in lesson.Parts
                         from said in part.Said()
                         // A list is read a line at a time, so its lines do not count.
                         let paragraph = string.Join(' ', said.Split('\n').Where(line => !line.StartsWith("- ", StringComparison.Ordinal)))
                         let code = Regex.Count(paragraph, "`[^`]+`")
                         let words = paragraph.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length
                         where code > CodePiecesInParagraph || words > WordsInParagraph
                         select $"{lesson.Id}, {part.Title}: {code} code, {words} words: {paragraph[..Math.Min(50, paragraph.Length)]}").ToList();
            if (lesson.Parts.Any(p => p.Steps is not null || p.Goals is not null)) held.AddRange(walls);
            else foreach (var wall in walls) _output.WriteLine(wall);
        }
        Assert.True(held.Count == 0, string.Join('\n', held));
    }

    /// <summary>A question with a hint has been gone over, so it is held to this: a command in it has been shown by then.</summary>
    [Fact]
    public void A_question_asks_about_no_command_that_was_not_taught()
    {
        static IEnumerable<string> Quoted(string text) => Regex.Matches(text, "`([^`]+)`").Select(m => m.Groups[1].Value.Split(' ')[0]);
        HashSet<string> commands = [.. LessonLibrary.All.SelectMany(l => l.Parts).SelectMany(p => p.Walk ?? []).Where(s => s.Where is null)
            .Select(s => s.Command.Split(' ', '\n')[0])
            .Concat(LessonLibrary.All.SelectMany(l => l.Parts).SelectMany(p => p.Steps ?? []).Select(s => s.Type?.Split(' ')[0]).OfType<string>()).Where(c => Regex.IsMatch(c, "^[a-z][a-z0-9_-]+$")), "rm", "mv", "cp"];
        // In a question it is the value of a setting.
        commands.Remove("yes");
        List<string> wrong = [];
        foreach (var lesson in LessonLibrary.All)
        {
            var taught = string.Join('\n', LessonLibrary.All.Where(l => l.Os == lesson.Os && l.Order <= lesson.Order).SelectMany(l => l.Parts)
                .SelectMany(p => p.Said().Except(p.More ?? []).Concat((p.Walk ?? []).Select(s => s.Command)).Concat((p.Steps ?? []).Select(s => s.Type).OfType<string>()).Concat((p.Goals ?? []).SelectMany(g => g.Versions()).Select(g => g.Command).OfType<string>())));
            foreach (var check in lesson.Checks.Where(c => c.Hint is not null))
                wrong.AddRange(new[] { check.Prompt, check.Answer }.Concat(check.Wrong).SelectMany(Quoted).Distinct()
                    .Where(c => commands.Contains(c) && !Regex.IsMatch(taught, $@"(?<![\w-]){c}(?![\w-])"))
                    .Select(c => $"{lesson.Id}, question {check.Id}: `{c}` is taught neither here nor in an earlier lesson."));
        }
        Assert.True(wrong.Count == 0, string.Join("\n", wrong));
    }

    [Fact]
    public void A_practice_machine_keeps_its_state_until_a_fresh_one_is_asked_for()
    {
        var lab = LessonMachines.Open("rhcsa-links");
        lab.Machine.Put("/home/student/mine.txt", "mine\n", "student", "student", "644");
        Assert.Same(lab, LessonMachines.Open("rhcsa-links"));
        LessonMachines.Forget("rhcsa-links");
        Assert.False(LessonMachines.Open("rhcsa-links").Machine.Files.ContainsKey("/home/student/mine.txt"));
        Assert.Throws<LabException>(() => LessonMachines.Open("no-such-lesson"));
    }

    [Fact]
    public void A_pitfall_says_all_three_things_and_names_only_a_task_of_its_lesson() =>
        Assert.All(LessonLibrary.All, lesson => Assert.All(lesson.Pitfalls, pitfall =>
        {
            Assert.All(new[] { pitfall.Wrong, pitfall.Notice, pitfall.Avoid }, text => Assert.False(string.IsNullOrWhiteSpace(text), lesson.Id));
            Assert.True(pitfall.Task is null || lesson.Practice.Contains(pitfall.Task), $"{lesson.Id}: {pitfall.Task}");
            // A mock exam and a broken server are there to be worked out.
            Assert.DoesNotContain("exam", pitfall.Task ?? "");
        }));

    /// <summary>"Before you start" sends the reader back, never ahead: to a lesson its study plan has had by then.</summary>
    [Fact]
    public void What_a_lesson_relies_on_comes_earlier_in_the_study_plan()
    {
        var plans = new[] { RhcsaStudy.Plan, LinuxStudy.Plan }.Select(p => p.Days.SelectMany(d => d.Lessons ?? []).ToList()).ToArray();
        Assert.All(LessonLibrary.All, lesson => Assert.All(lesson.Before ?? [], prior =>
        {
            var studied = plans.FirstOrDefault(p => p.Contains(lesson.Id)) ?? [];
            var at = studied.IndexOf(lesson.Id);
            var taught = studied.IndexOf(prior.Lesson);
            Assert.True(LessonLibrary.Find(prior.Lesson) is not null && taught >= 0 && taught < at, $"{lesson.Id}: {prior.Lesson}");
            Assert.False(string.IsNullOrWhiteSpace(prior.Need), lesson.Id);
            Assert.DoesNotContain("/learn/", prior.Need);
        }));
    }

    [Fact]
    public void Every_lesson_is_complete_and_points_at_things_that_exist()
    {
        var library = new ExerciseLibrary();
        var lessons = LessonLibrary.All;
        Assert.NotEmpty(lessons);
        Assert.Equal(lessons.Length, lessons.Select(l => l.Id).Distinct().Count());
        var earlier = new HashSet<string>();
        foreach (var lesson in lessons)
        {
            // A lesson only builds on ones before it, so there is always a place to start.
            Assert.All(lesson.After, id => Assert.Contains(id, earlier));
            earlier.Add(lesson.Id);
            // Without a difficulty a lesson would come before the very first one on the path.
            Assert.InRange(lesson.Difficulty, 1, 4);
            Assert.True(lesson.Minutes > 0, lesson.Id);
            Assert.NotEmpty(lesson.Parts);
            Assert.All(lesson.Parts, p => Assert.True(p.Demo is null or "permissions" or "service" or "resolver" or "ports", $"{lesson.Id}: {p.Demo}"));
            Assert.All(lesson.Parts, p => Assert.True(p.Figure is null or "prompt" or "command" or "volumes" or "links" or "umask" or "special-bits" or "boot"
                or "selinux-labels" or "firewall-rules" or "autofs", $"{lesson.Id}: {p.Figure}"));
            Assert.NotEmpty(lesson.Checks);
            Assert.All(lesson.Checks, c => Assert.Equal(4, c.Wrong.Append(c.Answer).Distinct().Count()));
            // The two basics lessons come before any problem. Two log lessons and the overview lessons have no practice that fits yet.
            // Every other lesson must offer something to try.
            if (lesson.Id is not ("first-commands" or "rhcsa-first-commands" or "ip-basics" or "linux-cleared-logs" or "linux-missing-evidence"
                or "computer-hardware" or "virtual-machines" or "cloud-basics"
                or "network-services" or "switching" or "keeping-systems-running" or "security-basics" or "macs" or "phones" or "hardware-faults" or "data-and-automation"
                or "windows-updates-recovery" or "windows-cloud-accounts"
                or "file-access-lists" or "open-file-limits" or "windows-pc-slow" or "windows-pc-repair")) Assert.True(lesson.Drills || lesson.LogSearch || lesson.Practice.Length + lesson.Investigations.Length + lesson.Jobs.Length + lesson.Real.Length > 0, lesson.Id);
            Assert.All(lesson.Real, id => Assert.Contains(VeyraLabs.Api.RealTools.RealExercise.All, e => e.Id == id));
            Assert.All(lesson.Investigations, id => Assert.NotNull(VeyraLabs.Api.Investigations.InvestigationKind.Find("veyra." + id)));
            Assert.All(lesson.Jobs, id => Assert.Contains(PlaceJobs.All, j => j.Id == id));
            Assert.All(lesson.Practice, id => Assert.NotNull(library.Find(id)));
        }
    }

    private async Task<LessonResult> Check(Lesson lesson, bool allRight)
    {
        var choices = lesson.Checks.Select((c, i) => allRight || i > 0 ? c.Answer : c.Wrong[0]).ToArray();
        var response = await _http.PostAsJsonAsync($"/api/lessons/{lesson.Id}/check", new CheckRequest(choices));
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<LessonResult>())!;
    }

    private async Task<LessonList> List() => (await _http.GetFromJsonAsync<LessonList>("/api/lessons"))!;

    /// <summary>Every text file with content that is built into the app.</summary>
    private static string[] Texts()
    {
        var assembly = typeof(Lesson).Assembly;
        return [.. assembly.GetManifestResourceNames().Where(n => n.EndsWith(".json", StringComparison.Ordinal)).Select(n =>
        {
            using var reader = new StreamReader(assembly.GetManifestResourceStream(n)!);
            return reader.ReadToEnd();
        })];
    }

    [Fact]
    public void Every_lesson_named_in_a_text_is_a_link_to_a_lesson_that_exists()
    {
        foreach (var text in Texts())
        {
            Assert.All(LessonService.LessonLink().Matches(text), m => Assert.True(LessonLibrary.Find(m.Groups[2].Value) is not null, m.Value));
            // No link is written in a way the app would show as plain characters.
            Assert.DoesNotContain("](/learn/", LessonService.Plain(text));
        }

        // "the SSH lesson covers that" without a link sends the reader searching. "This lesson" and "a lesson" name none.
        foreach (var lesson in LessonLibrary.All)
            Assert.All(lesson.Parts.SelectMany(p => p.Said().Concat((p.Walk ?? []).Select(w => w.Note))).Concat(lesson.Checks.Select(c => c.Why)).Where(t => t is not null), text =>
            {
                // A title in quotes names one too.
                Assert.DoesNotContain(LessonLibrary.All, l => text.Contains($"\"{l.Title}\""));
                Assert.False(NamesALesson().IsMatch(Linked().Replace(text, "")), $"{lesson.Id}: {text}");
            });
    }

    [GeneratedRegex(@"\b(?!(the )?later lessons)(the|its own|next|later) ((?!(last|this|each|every)\b)[\w-]+ ){0,3}lessons?\b(?! but one)|\bthe lesson (on|about|"")", RegexOptions.IgnoreCase)]
    private static partial Regex NamesALesson();

    [GeneratedRegex(@"(the lesson )?\[[^\]]+\]\(/learn/[\w-]+\)", RegexOptions.IgnoreCase)]
    private static partial Regex Linked();

    [Fact]
    public void A_mock_exam_names_no_lesson_in_its_task() =>
        Assert.All(new ExerciseLibrary().All.Where(e => e.Id.StartsWith("rhcsa-exam-", StringComparison.Ordinal)), e => Assert.DoesNotContain("/learn/", e.Ticket));

    [Fact]
    public async Task Passing_a_check_completes_the_lesson_and_moves_the_suggestion_on()
    {
        var first = LessonLibrary.All[0];
        Assert.Equal(first.Id, (await List()).Next!.Id);
        var sent = await _http.GetStringAsync($"/api/lessons/{first.Id}");
        Assert.DoesNotContain(first.Checks[0].Why, sent); // nothing about the answers before they are given

        var missed = await Check(first, allRight: false);
        Assert.Equal(first.Checks.Length - 1, missed.Right);
        Assert.Equal(missed.Before, missed.After);
        var list = await List();
        Assert.False(list.Lessons[0].Completed);
        Assert.Equal(first.Id, list.Next!.Id);

        var passed = await Check(first, allRight: true);
        // A later go earns half a point, which can be under the 0.1 the score is shown to.
        Assert.True(passed.After >= passed.Before);
        list = await List();
        Assert.True(list.Lessons[0].Completed);
        Assert.NotEqual(first.Id, list.Next!.Id);
    }

    [Fact]
    public void A_first_time_pass_is_worth_more_than_a_later_one_and_is_earned_once()
    {
        var library = new ExerciseLibrary();
        var lesson = LessonLibrary.All[0];
        var total = lesson.Checks.Length;
        LessonRun Run(int right, int minute) => new(lesson.Id, right, total, new DateTimeOffset(2026, 1, 1, 0, minute, 0, TimeSpan.Zero));
        SkillState After(params LessonRun[] runs) => Scoring.Skills([], library, null, runs).Single();
        var points = Scoring.Totals(library).Points;
        double OutOf(double p) => Math.Floor(10000 * p / points + 1e-9) / 100;

        Assert.Equal(OutOf(Scoring.LessonPoints), After(Run(total, 1)).Proficiency);
        Assert.Equal(OutOf(Scoring.LessonPoints), After(Run(total, 1), Run(0, 2), Run(total, 3)).Proficiency);
        Assert.Equal(OutOf(Scoring.LessonPoints / 2.0), After(Run(0, 1), Run(total, 2), Run(total, 3)).Proficiency);
        var state = After(Run(total, 1));
        Assert.Equal(1, state.Read);
        Assert.Equal(0, state.Solved);
    }

    [Fact]
    public async Task A_check_needs_a_shown_choice_for_every_question()
    {
        var lesson = LessonLibrary.All[0];
        var response = await _http.PostAsJsonAsync($"/api/lessons/{lesson.Id}/check", new CheckRequest(["made up"]));
        Assert.False(response.IsSuccessStatusCode);
        Assert.False((await List()).Lessons[0].Tried);
    }
}
