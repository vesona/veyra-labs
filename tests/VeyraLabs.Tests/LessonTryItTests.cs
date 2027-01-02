using System.Text.RegularExpressions;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Learning;

namespace VeyraLabs.Tests;

/// <summary>
/// Runs every "Try it" of the Rocky Linux lessons, in order, on the lesson's own practice server and compares what it
/// prints with what the lesson shows. Dates, numbers, IDs, spacing and line order may differ. Every word the lesson
/// shows must be there. The differences already known are in TryItDiffers.txt, so that the list can only get shorter.
/// </summary>
[Collection("Lesson machines")]
public partial class LessonTryItTests
{
    [Fact]
    public void The_practice_server_prints_what_the_lesson_shows()
    {
        SimSqlite.Engine ??= new VeyraLabs.Api.Services.Sql.SandboxSqlite();
        var differs = LessonLibrary.All.Where(l => l.Os == OperatingSystems.Rocky).SelectMany(Differences).ToHashSet();
        var path = Path.Combine(AppContext.BaseDirectory, "TryItDiffers.txt");
        var known = File.ReadAllLines(path).Where(l => l.Length > 0 && !l.StartsWith('#')).ToHashSet();

        var added = differs.Except(known).Order().ToArray();
        Assert.True(added.Length == 0, "Now prints something else than the lesson shows. Fix the lesson or the practice server:\n" + string.Join('\n', added));
        var gone = known.Except(differs).Order().ToArray();
        Assert.True(gone.Length == 0, "Matches now. Remove from TryItDiffers.txt:\n" + string.Join('\n', gone));
    }

    /// <summary>The one way shown for each exercise works on a fresh practice server, so the exercise can be done there.
    /// One that opens an editor is left out, as only a person at the keyboard can do it.</summary>
    [Fact]
    public void Exercises_can_be_done_on_the_practice_server()
    {
        SimSqlite.Engine ??= new VeyraLabs.Api.Services.Sql.SandboxSqlite();
        var broken = new List<string>();
        foreach (var lesson in LessonLibrary.All.Where(l => !l.OwnPc))
            foreach (var (part, index) in lesson.Parts.Select((p, i) => (p, i)).Where(p => p.p.Exercise is not null))
            {
                var exercise = part.Exercise!;
                var command = exercise.Command!;
                var lines = Longer().IsMatch(command) ? [command] : command.Split('\n');
                if (lines.Any(l => l.StartsWith("nano ", StringComparison.Ordinal) || l.StartsWith("vim ", StringComparison.Ordinal))) continue;
                if (LessonMachines.View(lesson) is not { } view) { broken.Add($"{lesson.Id}: no practice server"); continue; }
                // The learner types this by hand, so it uses the practice server's own names.
                if (view.Names.Keys.FirstOrDefault(n => command.Contains(n, StringComparison.Ordinal)) is { } said)
                    broken.Add($"{lesson.Id}: {exercise.Task}: uses the lesson's name {said}");
                LessonMachines.Forget(lesson.Id);
                var shell = new SimCommands(LessonMachines.Open(lesson.Id).Machine) { Interactive = false };
                if (view.Root) shell.Run("sudo -i");
                // The learner has followed the steps up to here, and may use what they made.
                foreach (var (_, line) in Typed(lesson.Parts.Take(index + 1))) shell.Run(line);
                // A real server's ls puts a name with a space in quotes; the practice server does not.
                var there = Words(string.Concat(lines.Select(l => shell.Run(l)).Select(r => r.Output + r.Error)).Replace("'", "")).ToHashSet();
                var missing = Words(exercise.Output!.Replace("'", "")).Where(w => !there.Contains(w)).ToArray();
                if (missing.Length > 0) broken.Add($"{lesson.Id}: {exercise.Task}: not printed: {string.Join(' ', missing)}");
                LessonMachines.Forget(lesson.Id);
            }
        Assert.True(broken.Count == 0, string.Join('\n', broken));
    }

    /// <summary>A learner who types every step of a lesson and reaches every goal, in order, sees what the lesson says. An
    /// editor takes the whole screen, so its line is not run.</summary>
    [Fact]
    public void Every_step_and_goal_can_be_done_on_the_practice_server()
    {
        SimSqlite.Engine ??= new VeyraLabs.Api.Services.Sql.SandboxSqlite();
        var broken = new List<string>();
        // One with "none" is typed on a real machine of its own, so its output is copied from there.
        foreach (var lesson in LessonLibrary.All.Where(l => !l.OwnPc && !l.LogSearch && l.Machine?.None != true && LessonMachines.Typed(l)))
        {
            if (LessonMachines.View(lesson) is not { } view) { broken.Add($"{lesson.Id}: no practice server"); continue; }
            LessonMachines.Forget(lesson.Id);
            var shell = new SimCommands(LessonMachines.Open(lesson.Id).Machine) { Interactive = false };
            if (view.Root) shell.Run("sudo -i");
            // A lesson in the standard shape shows whole lines, so that the learner can compare. The names that ls sets
            // beside each other come one on a line here.
            var standard = lesson.Parts.Any(p => p.List is not null);
            void Whole(string name, string expected, string said)
            {
                static string[] Lines(string text) => [.. text.Replace("'", "").Split('\n').Select(l => string.Join(' ', Words(l))).Where(l => l.Length > 0)];
                var (shown, printed) = (Lines(expected), Lines(said));
                if (shown.FirstOrDefault(l => printed.OrderByDescending(p => p.Length).Aggregate(l, (rest, p) => rest.Replace(p, "")).Trim().Length > 0) is { } part) broken.Add($"{lesson.Id}: {name}: shows a part of a line: {part}\n{said}");
            }
            void Run(string line, string expected)
            {
                var result = shell.Run(line);
                var said = NoCommitIds(line, result.Output + result.Error);
                expected = NoCommitIds(line, expected);
                var there = Words(said.Replace("'", "")).ToHashSet();
                var missing = Words(expected.Replace("'", "")).Where(w => !there.Contains(w)).ToArray();
                if (missing.Length > 0) broken.Add($"{lesson.Id}: {line}: not printed: {string.Join(' ', missing)}\n{said}");
                else if (standard) Whole(line, expected, said);
                if (said.Contains("command not found", StringComparison.Ordinal)) broken.Add($"{lesson.Id}: {line}: {said}");
            }
            // The lines of a question or a goal are typed one after the other, and what is expected may come from any of them.
            void Together(string name, string command, string expected)
            {
                var said = new System.Text.StringBuilder();
                foreach (var line in LessonMachines.Lines(command.Split('\n')))
                {
                    var result = shell.Run(line);
                    said.Append(result.Output).Append(result.Error).Append('\n');
                }
                if (GitCommand().IsMatch(command)) (expected, said) = (NoCommitIds(command, expected), new(NoCommitIds(command, said.ToString())));
                var there = Words(said.ToString().Replace("'", "")).ToHashSet();
                var missing = Words(expected.Replace("'", "")).Where(w => !there.Contains(w)).ToArray();
                if (missing.Length > 0) broken.Add($"{lesson.Id}: {name}: not printed: {string.Join(' ', missing)}\n{said}");
                else if (standard) Whole(name, expected, said.ToString());
            }
            foreach (var part in lesson.Parts)
            {
                foreach (var (step, line) in Typed([part])) Run(line, step.Output ?? "");
                // A question is checked only where the practice server can answer it, which the page tells the learner.
                foreach (var (ask, n) in (part.Walk ?? []).Select((w, n) => (w, n)))
                    if (view.Works[Array.IndexOf(lesson.Parts, part)][n]) Together(ask.Command, ask.Command, ask.Output);
                foreach (var goal in (part.Goals ?? []).Where(g => g.Command is not null)) Together(goal.Task, goal.Command!, goal.Output!);
            }
            LessonMachines.Forget(lesson.Id);
        }
        Assert.True(broken.Count == 0, string.Join('\n', broken));
    }

    /// <summary>"Try another": each other version of a goal works on a new server, and after the goal itself.</summary>
    [Fact]
    public void Every_other_version_of_a_goal_can_be_done()
    {
        SimSqlite.Engine ??= new VeyraLabs.Api.Services.Sql.SandboxSqlite();
        var broken = new List<string>();
        foreach (var lesson in LessonLibrary.All)
            foreach (var goal in lesson.Parts.SelectMany(p => p.Goals ?? []).Where(g => g.Others is not null))
            {
                if (LessonMachines.View(lesson) is not { } view) { broken.Add($"{lesson.Id}: no practice server"); continue; }
                foreach (var version in goal.Others!) Do([version], fresh: true);
                // A learner may press "Try another" with the earlier ones done on the same machine.
                Do(goal.Versions(), fresh: false);

                void Do(Exercise[] versions, bool fresh)
                {
                    LessonMachines.Forget(lesson.Id);
                    var shell = new SimCommands(LessonMachines.Open(lesson.Id).Machine) { Interactive = false };
                    if (view.Root) shell.Run("sudo -i");
                    foreach (var version in versions)
                    {
                        var said = string.Join('\n', LessonMachines.Lines(version.Command!.Split('\n')).Select(line => shell.Run(line)).Select(r => r.Output + r.Error));
                        // The first wording builds on the lesson so far, and has its own checks.
                        if (version == goal) continue;
                        // On a used machine the words may differ, but nothing new may get in the way.
                        var expected = fresh ? version.Output! : said;
                        var there = Words(said.Replace("'", "")).ToHashSet();
                        var missing = fresh ? Words(expected.Replace("'", "")).Where(w => !there.Contains(w)).ToArray()
                            : InTheWay().Matches(said).Select(m => m.Value).Where(m => !InTheWay().IsMatch(version.Output!)).ToArray();
                        if (missing.Length > 0) broken.Add($"{lesson.Id}: {version.Task}{(fresh ? ": not printed: " : ": in the way after the ones before: ")}{string.Join(' ', missing)}\n{said}");
                    }
                    LessonMachines.Forget(lesson.Id);
                }
            }
        Assert.True(broken.Count == 0, string.Join('\n', broken.Distinct()));
    }

    /// <summary>The steps of these parts that are typed at the prompt, each with the line the shell gets. The lines of a
    /// here document are typed one by one and run together. An editor is left out.</summary>
    private static IEnumerable<(DoStep Step, string Line)> Typed(IEnumerable<LessonPart> parts)
    {
        var steps = parts.SelectMany(p => p.Steps ?? []).Where(s => s.Type is not null);
        // A here document belongs to the step that ends it.
        var typed = new Queue<DoStep>(steps);
        DoStep? last = null;
        IEnumerable<string> All() { while (typed.TryDequeue(out last)) yield return last.Type!; }
        foreach (var line in LessonMachines.Lines(All())) yield return (last!, line);
    }

    private static IEnumerable<string> Differences(Lesson lesson)
    {
        if (LessonMachines.View(lesson) is not { } view) yield break;
        string Here(string text) => view.Names.Aggregate(text, (t, n) => t.Replace(n.Key, n.Value, StringComparison.Ordinal));
        LessonMachines.Forget(lesson.Id);
        var shell = new SimCommands(LessonMachines.Open(lesson.Id).Machine) { Interactive = false };
        if (view.Root) shell.Run("sudo -i");
        var at = 0;
        foreach (var (step, works, part) in lesson.Parts.Zip(view.Works).SelectMany((p, n) => (p.First.Walk ?? []).Zip(p.Second, (w, ok) => (w, ok, n))))
        {
            for (; at <= part; at++) foreach (var line in LessonMachines.TypedLines(lesson.Parts[at])) shell.Run(line);
            if (!works) continue;
            var command = Here(step.Command);
            var lines = Longer().IsMatch(command) || command.Count(c => c == '\'') % 2 == 1 ? [command] : command.Split('\n');
            var said = string.Concat(lines.Select(l => shell.Run(l)).Select(r => r.Output + r.Error));
            var there = Words(said).ToHashSet();
            if (!Words(Here(step.Output)).All(there.Contains)) yield return $"{lesson.Id}: {step.Command.Replace("\n", " ; ")}";
        }
        LessonMachines.Forget(lesson.Id);
    }

    /// <summary>A Git commit id holds the time of the commit, so it differs on every run.</summary>
    private static string NoCommitIds(string command, string text) => GitCommand().IsMatch(command) ? CommitId().Replace(text, "id") : text;

    [GeneratedRegex("File exists|already exists|is busy|already in use")]
    private static partial Regex InTheWay();

    [GeneratedRegex(@"(^|&& |\n)git ")]
    private static partial Regex GitCommand();

    [GeneratedRegex(@"\b[0-9a-f]{7,40}\b")]
    private static partial Regex CommitId();

    private static IEnumerable<string> Words(string text) =>
        Number().Replace(Id().Replace(Day().Replace(Left().Replace(Ago().Replace(text, "0ms ago"), "From now: later"), "day"), "id"), "0")
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Select(w => w.TrimEnd('/', '@', '*'));

    [GeneratedRegex(@"\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b")]
    private static partial Regex Day();

    /// <summary>How long until a timer runs is in days, hours or minutes, depending on when the test runs.</summary>
    [GeneratedRegex("From now: .+ left")]
    private static partial Regex Left();

    /// <summary>A service started just now: "560ms ago", or "1s ago" when the second turned in between.</summary>
    [GeneratedRegex(@"\b\d+m?s ago\b")]
    private static partial Regex Ago();

    [GeneratedRegex("[0-9a-f]{8}-[0-9a-f-]{13,}|[0-9a-f]{32}")]
    private static partial Regex Id();

    [GeneratedRegex(@"\d+(\.\d+)?[KMGTi]*")]
    private static partial Regex Number();

    [GeneratedRegex(@"<<|\\\n|\n\s|^(?:for|while|if|case) ", RegexOptions.Multiline)]
    private static partial Regex Longer();
}
